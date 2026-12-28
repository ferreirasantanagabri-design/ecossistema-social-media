// Testes unitários das métricas Meta (sem rede, fetch mockado).
// Rodar: npm run test:meta
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildMetaOAuthUrl,
  dedupeMetaAssets,
  exchangeCodeForLongLivedToken,
  listAuthorizedAssets,
  metaEnvStatus,
  parseAssignedInstagramAccounts,
  parseAssignedPages,
  storeMetaOAuthError,
  takeMetaOAuthError,
} from './metaMetrics.ts';

const baseEnv = {
  appId: 'app-123',
  appSecret: 'segredo-de-teste',
  redirectUri: 'https://exemplo.vercel.app/api/metrics/meta/callback',
  encryptionKey: 'chave-de-teste',
  configId: null,
};

test('URL com META_CONFIG_ID usa config_id e NÃO usa scope', () => {
  const url = new URL(buildMetaOAuthUrl({ ...baseEnv, configId: 'cfg-999' }, 'state-abc'));
  assert.equal(url.searchParams.get('config_id'), 'cfg-999');
  assert.equal(url.searchParams.has('scope'), false);
  assert.equal(url.searchParams.get('state'), 'state-abc');
  assert.equal(url.searchParams.get('response_type'), 'code');
  assert.equal(url.searchParams.get('client_id'), 'app-123');
  assert.equal(url.searchParams.get('redirect_uri'), baseEnv.redirectUri);
});

test('URL sem META_CONFIG_ID mantém scope clássico', () => {
  const url = new URL(buildMetaOAuthUrl(baseEnv, 'state-abc'));
  assert.equal(url.searchParams.has('config_id'), false);
  const scope = url.searchParams.get('scope') ?? '';
  for (const permission of [
    'pages_show_list', 'pages_read_engagement', 'read_insights',
    'instagram_basic', 'instagram_manage_insights',
  ]) {
    assert.ok(scope.split(',').includes(permission), `scope sem ${permission}`);
  }
  assert.equal(url.searchParams.get('response_type'), 'code');
});

test('metaEnvStatus informa configIdPresent sem expor valor', () => {
  const withConfig = metaEnvStatus({
    META_APP_ID: 'a', META_APP_SECRET: 'b', META_REDIRECT_URI: 'c',
    METRICS_ENCRYPTION_KEY: 'd', META_CONFIG_ID: 'cfg-999',
  });
  assert.equal(withConfig.configured, true);
  assert.equal(withConfig.configIdPresent, true);
  assert.equal(JSON.stringify(withConfig).includes('cfg-999'), false);

  const withoutConfig = metaEnvStatus({
    META_APP_ID: 'a', META_APP_SECRET: 'b', META_REDIRECT_URI: 'c',
    METRICS_ENCRYPTION_KEY: 'd',
  });
  assert.equal(withoutConfig.configured, true);
  assert.equal(withoutConfig.configIdPresent, false);
});

test('parse assigned_pages: token próprio manda, sem token usa o recebido', () => {
  const assets = parseAssignedPages({
    data: [
      {
        id: 'page-1', name: 'West Garden', access_token: 'page-token-1',
        followers_count: 1000,
        instagram_business_account: { id: 'ig-1', username: 'westgardencg', followers_count: 900 },
      },
      { id: 'page-2', name: 'Big Merchandising', fan_count: 500 },
    ],
  }, 'user-token');
  assert.equal(assets.length, 3);
  const page1 = assets.find((a) => a.assetId === 'page-1');
  assert.equal(page1.pageAccessToken, 'page-token-1');
  const ig1 = assets.find((a) => a.assetId === 'ig-1');
  assert.equal(ig1.assetHandle, '@westgardencg');
  assert.equal(ig1.pageAccessToken, 'page-token-1');
  assert.equal(ig1.pageId, 'page-1');
  const page2 = assets.find((a) => a.assetId === 'page-2');
  assert.equal(page2.pageAccessToken, 'user-token');
  assert.equal(page2.followers, 500);
});

test('parse assigned_instagram_accounts direto pelo id', () => {
  const assets = parseAssignedInstagramAccounts({
    data: [
      { id: 'ig-9', username: 'bigmerchandisingoficial', name: 'Big', followers_count: 1234, media_count: 56 },
      { id: 'ig-10', username: 'semnome' },
    ],
  }, 'user-token');
  assert.equal(assets.length, 2);
  assert.equal(assets[0].assetHandle, '@bigmerchandisingoficial');
  assert.equal(assets[0].followers, 1234);
  assert.equal(assets[0].pageId, null);
  assert.equal(assets[0].pageAccessToken, 'user-token');
  assert.equal(assets[1].assetName, 'semnome');
});

test('dedupe prefere token próprio de Página sobre o token recebido', () => {
  const deduped = dedupeMetaAssets([
    {
      assetType: 'instagram', assetId: 'ig-1', assetName: 'westgardencg',
      assetHandle: '@westgardencg', pageId: null,
      pageAccessToken: 'user-token', followers: null,
    },
    {
      assetType: 'instagram', assetId: 'ig-1', assetName: 'West Garden',
      assetHandle: null, pageId: 'page-1',
      pageAccessToken: 'page-token-1', followers: 900,
    },
    {
      assetType: 'facebook_page', assetId: 'page-1', assetName: 'West Garden',
      assetHandle: null, pageId: 'page-1',
      pageAccessToken: 'page-token-1', followers: 1000,
    },
  ], 'user-token');
  assert.equal(deduped.length, 2);
  const ig = deduped.find((a) => a.assetType === 'instagram');
  assert.equal(ig.pageAccessToken, 'page-token-1');
  assert.equal(ig.assetHandle, '@westgardencg');
  assert.equal(ig.followers, 900);
});

function mockFetch(routes) {
  return async (url) => {
    const parsed = new URL(url);
    const path = parsed.pathname.replace(/^\/v[\d.]+\//, '');
    const handler = routes[path];
    if (!handler) {
      return {
        ok: false, status: 404,
        json: async () => ({ error: { message: `sem rota ${path}`, code: 100 } }),
      };
    }
    const body = typeof handler === 'function' ? handler(parsed) : handler;
    if (body?.__error) {
      return {
        ok: false, status: 400,
        json: async () => ({ error: { message: body.__error, code: body.__code ?? 200 } }),
      };
    }
    return { ok: true, status: 200, json: async () => body };
  };
}

test('listAuthorizedAssets junta as três fontes com dedupe', async () => {
  const fetchFn = mockFetch({
    'me/accounts': {
      data: [{
        id: 'page-1', name: 'West Garden', access_token: 'page-token-1',
        instagram_business_account: { id: 'ig-1', username: 'westgardencg', followers_count: 900 },
      }],
    },
    'me/assigned_pages': {
      data: [
        { id: 'page-1', name: 'West Garden' },
        { id: 'page-2', name: 'Big Merchandising', access_token: 'page-token-2' },
      ],
    },
    'me/assigned_instagram_accounts': {
      data: [
        { id: 'ig-1', username: 'westgardencg' },
        { id: 'ig-2', username: 'bigmerchandisingoficial', followers_count: 1234 },
      ],
    },
    'ig-2': { id: 'ig-2', username: 'bigmerchandisingoficial', name: 'Big Merchandising', followers_count: 1234, media_count: 56 },
  });
  const assets = await listAuthorizedAssets('user-token', fetchFn);
  const keys = assets.map((a) => `${a.assetType}:${a.assetId}`).sort();
  assert.deepEqual(keys, [
    'facebook_page:page-1', 'facebook_page:page-2',
    'instagram:ig-1', 'instagram:ig-2',
  ]);
  const ig1 = assets.find((a) => a.assetId === 'ig-1');
  assert.equal(ig1.pageAccessToken, 'page-token-1');
  const page2 = assets.find((a) => a.assetId === 'page-2');
  assert.equal(page2.pageAccessToken, 'page-token-2');
  const ig2 = assets.find((a) => a.assetId === 'ig-2');
  assert.equal(ig2.assetName, 'Big Merchandising');
  assert.equal(ig2.followers, 1234);
});

test('endpoint recusado não derruba os demais', async () => {
  const fetchFn = mockFetch({
    'me/accounts': { __error: 'permissão negada', __code: 200 },
    'me/assigned_pages': { __error: 'campo inválido', __code: 100 },
    'me/assigned_instagram_accounts': {
      data: [{ id: 'ig-7', username: 'cliente', name: 'Cliente', followers_count: 42 }],
    },
  });
  const assets = await listAuthorizedAssets('user-token', fetchFn);
  assert.equal(assets.length, 1);
  assert.equal(assets[0].assetId, 'ig-7');
  assert.equal(assets[0].pageAccessToken, 'user-token');
});

test('todas as fontes recusadas propagam o erro', async () => {
  const fetchFn = mockFetch({
    'me/accounts': { __error: 'token inválido', __code: 190 },
    'me/assigned_pages': { __error: 'token inválido', __code: 190 },
    'me/assigned_instagram_accounts': { __error: 'token inválido', __code: 190 },
  });
  await assert.rejects(() => listAuthorizedAssets('user-token', fetchFn), /token inválido/);
});

test('config_id: token do sistema usado direto, SEM fb_exchange_token', async () => {
  const calls = [];
  const fetchFn = async (url) => {
    calls.push(new URL(url));
    return { ok: true, status: 200, json: async () => ({ access_token: 'system-token' }) };
  };
  const result = await exchangeCodeForLongLivedToken(
    { ...baseEnv, configId: 'cfg-999' }, 'code-1', fetchFn,
  );
  assert.equal(result.accessToken, 'system-token');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].searchParams.get('code'), 'code-1');
  assert.equal(calls.some((u) => u.searchParams.get('grant_type') === 'fb_exchange_token'), false);
});

test('clássico sem config_id: troca longa com fb_exchange_token', async () => {
  const calls = [];
  const fetchFn = async (url) => {
    const parsed = new URL(url);
    calls.push(parsed);
    const token = parsed.searchParams.get('grant_type') === 'fb_exchange_token'
      ? 'long-token' : 'short-token';
    return { ok: true, status: 200, json: async () => ({ access_token: token, expires_in: 5184000 }) };
  };
  const result = await exchangeCodeForLongLivedToken(baseEnv, 'code-1', fetchFn);
  assert.equal(result.accessToken, 'long-token');
  assert.equal(calls.length, 2);
  assert.equal(calls[1].searchParams.get('fb_exchange_token'), 'short-token');
});

test('assigned com campo recusado cai pro conjunto mínimo', async () => {
  const fetchFn = mockFetch({
    'me/accounts': { __error: 'sem páginas clássicas', __code: 200 },
    'me/assigned_pages': (url) => {
      const fields = url.searchParams.get('fields') ?? '';
      if (fields !== 'id,name' && fields !== 'id') {
        return { __error: `campo inválido: ${fields}`, __code: 100 };
      }
      return { data: [{ id: 'page-9', name: 'Cliente' }] };
    },
    'me/assigned_instagram_accounts': (url) => {
      const fields = url.searchParams.get('fields') ?? '';
      if (fields !== 'id,username' && fields !== 'id') {
        return { __error: `campo inválido: ${fields}`, __code: 100 };
      }
      return { data: [{ id: 'ig-9', username: 'clienteoficial' }] };
    },
    'ig-9': (url) => {
      const fields = url.searchParams.get('fields') ?? '';
      if (fields !== 'id,username') return { __error: 'campo inválido', __code: 100 };
      return { id: 'ig-9', username: 'clienteoficial' };
    },
  });
  const assets = await listAuthorizedAssets('system-token', fetchFn);
  const keys = assets.map((a) => `${a.assetType}:${a.assetId}`).sort();
  assert.deepEqual(keys, ['facebook_page:page-9', 'instagram:ig-9']);
  assert.equal(assets.find((a) => a.assetId === 'ig-9').assetHandle, '@clienteoficial');
  assert.equal(assets.find((a) => a.assetId === 'page-9').pageAccessToken, 'system-token');
});

test('banner: erro guardado é lido uma vez só, sem duplicar', () => {
  const map = new Map();
  const storage = {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, v),
    removeItem: (k) => map.delete(k),
  };
  storeMetaOAuthError(storage, 'nenhuma conta veio');
  assert.equal(takeMetaOAuthError(storage), 'nenhuma conta veio');
  // Remontagem/StrictMode: segunda leitura não repete o banner.
  assert.equal(takeMetaOAuthError(storage), '');
});
