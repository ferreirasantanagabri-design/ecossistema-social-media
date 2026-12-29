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

import {
  filterMetaConnections,
  parseInsightsTotal,
  summarizeUnavailable,
  syncFacebookPageAsset,
  syncInstagramAsset,
} from './metaMetrics.ts';

test('parse total_value e resumo curto de unavailable', () => {
  assert.deepEqual(
    parseInsightsTotal({ data: [{ name: 'views', total_value: { value: 123 } }, { name: 'reach' }] }),
    { views: 123 },
  );
  assert.equal(
    summarizeUnavailable('views: A Meta recusou (#100) metric_type=total_value'),
    'Visualizações: a Meta não entregou nesta conta',
  );
  assert.equal(
    summarizeUnavailable('page_impressions: erro cru gigante'),
    'Visualizações: a Meta não entregou nesta conta',
  );
});

test('filtro dashboard: cliente em foco × rede', () => {
  const conns = [
    { id: '1', client_id: 'west', asset_type: 'instagram' },
    { id: '2', client_id: 'west', asset_type: 'facebook_page' },
    { id: '3', client_id: 'big', asset_type: 'instagram' },
    { id: '4', client_id: null, asset_type: 'instagram' },
  ];
  assert.deepEqual(filterMetaConnections(conns, 'west', 'instagram').map((c) => c.id), ['1']);
  assert.deepEqual(filterMetaConnections(conns, 'all', 'facebook_page').map((c) => c.id), ['2']);
  assert.equal(filterMetaConnections(conns, 'all', 'all').length, 4);
});

test('sync Instagram v25: reach série + views/interações total_value por dia', async () => {
  const calls = [];
  const fetchFn = async (url) => {
    const parsed = new URL(url);
    calls.push(parsed);
    const path = parsed.pathname.replace(/^\/v[\d.]+\//, '');
    let body;
    if (path === 'ig-1') body = { followers_count: 100, follows_count: 10, media_count: 5 };
    else if (path === 'ig-1/insights') {
      const metric = parsed.searchParams.get('metric');
      if (metric === 'reach') {
        assert.equal(parsed.searchParams.get('metric_type'), 'time_series');
        body = { data: [{ name: 'reach', values: [{ value: 50, end_time: '2026-12-28T07:00:00+0000' }] }] };
      } else if (metric === 'follower_count') {
        assert.equal(parsed.searchParams.get('metric_type'), 'time_series');
        body = { data: [{ name: 'follower_count', values: [
          { value: 4, end_time: '2026-12-26T07:00:00+0000' },
          { value: 6, end_time: '2026-12-27T07:00:00+0000' },
          { value: 10, end_time: '2026-12-28T07:00:00+0000' },
        ] }] };
      } else {
        assert.equal(parsed.searchParams.get('metric_type'), 'total_value');
        body = { data: [{ name: metric, total_value: { value: metric === 'views' ? 7 : 3 } }] };
      }
    } else if (path === 'ig-1/media') body = { data: [] };
    else if (path === 'ig-1/stories') body = { data: [] };
    else throw new Error(`rota inesperada ${path}`);
    return { ok: true, status: 200, json: async () => body };
  };
  const result = await syncInstagramAsset('ig-1', 'token', fetchFn, new Date('2026-12-28T12:00:00Z'));
  assert.equal(result.followers, 100);
  assert.equal(result.daily['2026-12-28'].reach, 50);
  assert.equal(result.daily['2026-12-28'].views, 7);
  assert.equal(result.daily['2026-12-28'].engagement, 3);
  // Histórico reconstruído: total atual 100 menos os novos depois do dia.
  assert.equal(result.daily['2026-12-28'].followers, 100);
  assert.equal(result.daily['2026-12-27'].followers, 90);
  assert.equal(result.daily['2026-12-26'].followers, 84);
  assert.equal(Object.keys(result.daily).length, 30);
  assert.deepEqual(result.unavailable, []);
  // 1 tentativa do período inteiro + 30 dias (mock só entrega total agregado).
  assert.equal(calls.filter((u) => u.searchParams.get('metric') === 'views' && !u.searchParams.get('breakdown')).length, 31);
});

test('sync Página v25: métricas vigentes, sem page_impressions', async () => {
  const metrics = [];
  const fetchFn = async (url) => {
    const parsed = new URL(url);
    const path = parsed.pathname.replace(/^\/v[\d.]+\//, '');
    let body;
    if (path === 'page-1') body = { followers_count: 200 };
    else if (path === 'page-1/insights') {
      const metric = parsed.searchParams.get('metric');
      metrics.push(metric);
      body = { data: [{ name: metric, values: [{ value: 11, end_time: '2026-12-28T07:00:00+0000' }] }] };
    } else if (path === 'page-1/posts') body = { data: [] };
    else throw new Error(`rota inesperada ${path}`);
    return { ok: true, status: 200, json: async () => body };
  };
  const result = await syncFacebookPageAsset('page-1', 'token', fetchFn, new Date('2026-12-28T12:00:00Z'));
  assert.deepEqual(metrics.sort(), ['page_follows', 'page_follows_city', 'page_follows_city', 'page_follows_country', 'page_follows_country', 'page_media_view', 'page_post_engagements', 'page_total_media_view_unique']);
  assert.equal(result.daily['2026-12-28'].reach, 11);
  assert.equal(result.daily['2026-12-28'].views, 11);
  assert.equal(result.daily['2026-12-28'].engagement, 11);
  assert.equal(result.daily['2026-12-28'].followers, 11); // série page_follows
  assert.deepEqual(result.unavailable, []);
});

test('métrica recusada vira unavailable curto, sem derrubar as outras', async () => {
  const fetchFn = async (url) => {
    const parsed = new URL(url);
    const path = parsed.pathname.replace(/^\/v[\d.]+\//, '');
    if (path === 'page-1') return { ok: true, status: 200, json: async () => ({ followers_count: 1 }) };
    if (path === 'page-1/posts') return { ok: true, status: 200, json: async () => ({ data: [] }) };
    const metric = parsed.searchParams.get('metric');
    if (metric === 'page_media_view') {
      return { ok: false, status: 400, json: async () => ({ error: { message: 'valid insights metric', code: 100 } }) };
    }
    return { ok: true, status: 200, json: async () => ({ data: [{ name: metric, values: [{ value: 2, end_time: '2026-12-28T07:00:00+0000' }] }] }) };
  };
  const result = await syncFacebookPageAsset('page-1', 'token', fetchFn, new Date('2026-12-28T12:00:00Z'));
  assert.equal(result.daily['2026-12-28'].reach, 2);
  assert.equal(result.unavailable.length, 1);
  assert.ok(result.unavailable[0].startsWith('Visualizações: a Meta não entregou nesta conta'));
});

/* ---- Dashboard sincronizado: cálculo puro (lib/metricsDashboard) ---- */
import { computeDashboard } from './metricsDashboard.ts';

const dashConns = [
  {
    id: 'ig-1', asset_type: 'instagram', asset_name: 'West Garden',
    asset_handle: '@westgardencg', client_id: 'cli-1', status: 'active',
    last_sync_at: '2026-12-28T15:00:00Z', last_error: null,
  },
  {
    id: 'pg-1', asset_type: 'facebook_page', asset_name: 'biel_raposin',
    asset_handle: null, client_id: null, status: 'active',
    last_sync_at: '2026-12-28T15:00:00Z', last_error: null,
  },
];
function snap(connection_id, snapshot_date, fields) {
  return {
    connection_id, snapshot_date, followers: null, posts_count: null,
    reach: null, views: null, engagement: null, unavailable: [], ...fields,
  };
}
// 7 dias atuais: 22–28/12; anterior: 15–21/12.
const dashSnaps = [
  snap('ig-1', '2026-12-15', { followers: 1000, posts_count: 40, reach: 100, views: 200, engagement: 10 }),
  snap('ig-1', '2026-12-21', { followers: 1010, posts_count: 42, reach: 100, views: 200, engagement: 10 }),
  snap('ig-1', '2026-12-22', { followers: 1020, posts_count: 43, reach: 150, views: 300, engagement: 30 }),
  snap('ig-1', '2026-12-28', {
    followers: 1100, posts_count: 46, reach: 150, views: 300, engagement: 30,
    unavailable: ['views: a Meta não entregou nesta conta'],
  }),
  snap('pg-1', '2026-12-28', { followers: 0, reach: 0, views: 0, engagement: 0 }),
];
const dashPosts = [
  {
    id: 'p1', connection_id: 'ig-1', caption: 'Post A', permalink: 'https://x/1',
    media_type: 'IMAGE', thumbnail_url: null, published_at: '2026-12-25T12:00:00Z',
    likes: 50, comments: 5, shares: 5,
  },
  {
    id: 'p2', connection_id: 'ig-1', caption: 'Post B', permalink: 'https://x/2',
    media_type: 'VIDEO', thumbnail_url: null, published_at: '2026-12-27T12:00:00Z',
    likes: 10, comments: null, shares: null,
  },
  {
    id: 'p3', connection_id: 'ig-1', caption: 'Fora do período', permalink: null,
    media_type: 'IMAGE', thumbnail_url: null, published_at: '2026-12-01T12:00:00Z',
    likes: 999, comments: 0, shares: 0,
  },
];
const dashNow = new Date('2026-12-28T18:00:00Z');

test('dashboard: KPIs com variação real vs período anterior', () => {
  const d = computeDashboard({
    connections: dashConns, snapshots: dashSnaps, posts: dashPosts,
    focusClientId: 'all', network: 'all', days: 7, now: dashNow,
  });
  assert.equal(d.range.start, '2026-12-22');
  assert.equal(d.range.prevStart, '2026-12-15');
  assert.equal(d.reach.value, 300);
  assert.equal(d.reach.deltaPct, 50); // 300 vs 200
  assert.equal(d.views.deltaPct, 50);
  assert.equal(d.engagement.value, 60);
  assert.equal(d.engagementRate.value, 20); // 60/300
  assert.equal(d.followers.value, 1100);
  assert.equal(d.followers.deltaAbs, 90); // 1100 - leitura de 21/12 (1010)
  assert.equal(d.postsInPeriod.value, 4); // posts_count 46 - 42
  assert.equal(d.daily.length, 7);
  assert.equal(d.daily[0].reach, 150);
  assert.equal(d.daily[1].reach, null); // dia sem leitura = buraco honesto
  assert.equal(d.daily[6].followers, 1100);
});

test('dashboard: filtro por cliente e por rede recorta tudo', () => {
  const byClient = computeDashboard({
    connections: dashConns, snapshots: dashSnaps, posts: dashPosts,
    focusClientId: 'cli-1', network: 'all', days: 7, now: dashNow,
  });
  assert.equal(byClient.scoped.length, 1);
  assert.equal(byClient.byAccount[0].conn.id, 'ig-1');
  const byNetwork = computeDashboard({
    connections: dashConns, snapshots: dashSnaps, posts: dashPosts,
    focusClientId: 'all', network: 'facebook_page', days: 7, now: dashNow,
  });
  assert.equal(byNetwork.scoped.length, 1);
  assert.equal(byNetwork.byAccount[0].empty, true); // página sem movimento
  assert.equal(byNetwork.reach.value, 0);
  assert.equal(byNetwork.reach.deltaPct, null); // sem base anterior
});

test('dashboard: sem base anterior não inventa variação', () => {
  const d = computeDashboard({
    connections: dashConns, snapshots: dashSnaps, posts: dashPosts,
    focusClientId: 'all', network: 'all', days: 90, now: dashNow,
  });
  assert.equal(d.reach.deltaPct, null);
  assert.equal(d.reach.deltaAbs, null);
});

test('dashboard: ranking por engajamento dentro do período', () => {
  const d = computeDashboard({
    connections: dashConns, snapshots: dashSnaps, posts: dashPosts,
    focusClientId: 'all', network: 'all', days: 7, now: dashNow,
  });
  assert.deepEqual(d.ranking.map((p) => p.id), ['p1', 'p2']);
  assert.equal(d.ranking[0].score, 60);
  assert.equal(d.ranking[1].score, 10);
  assert.ok(d.unavailable.length >= 1);
});

/* ---- Período personalizado (mini calendário) ---- */
import {
  calendarGrid, clampRangeToToday, isCurrentMonth, monthOfKey, pickRangeDate,
  presetRange, rangeDays, shiftCalendarMonth, snapshotsSince,
} from './metricsPeriod.ts';

test('período: presets 7/30/90 terminam hoje', () => {
  assert.deepEqual(presetRange(7, '2026-12-28'), { start: '2026-12-22', end: '2026-12-28' });
  assert.equal(rangeDays(presetRange(30, '2026-12-28')), 30);
  assert.equal(rangeDays(presetRange(90, '2026-12-28')), 90);
});

test('período: dois cliques selecionam início/fim, clique pra trás ordena', () => {
  let draft = { start: null, end: null };
  draft = pickRangeDate(draft, '2026-12-10');
  assert.deepEqual(draft, { start: '2026-12-10', end: null });
  draft = pickRangeDate(draft, '2026-12-20');
  assert.deepEqual(draft, { start: '2026-12-10', end: '2026-12-20' });
  draft = pickRangeDate(draft, '2026-11-01'); // recomeça
  draft = pickRangeDate(draft, '2026-10-15'); // pra trás: ordena
  assert.deepEqual(draft, { start: '2026-10-15', end: '2026-11-01' });
});

test('período: grade do calendário começa no domingo', () => {
  const grid = calendarGrid(2026, 11); // dezembro/2026, dia 1 = terça
  assert.equal(grid.length, 42);
  assert.equal(grid[0].key, '2026-11-29'); // domingo
  assert.equal(grid[0].inMonth, false);
  assert.equal(grid[2].key, '2026-12-01');
  assert.equal(grid[2].inMonth, true);
});

test('dashboard: período personalizado >90 dias recorta e compara', () => {
  const range = { start: '2026-09-01', end: '2026-12-28' };
  assert.ok(rangeDays(range) > 90);
  assert.equal(snapshotsSince(range), '2026-05-05');
  const d = computeDashboard({
    connections: dashConns, snapshots: dashSnaps, posts: dashPosts,
    focusClientId: 'all', network: 'all', range, now: dashNow,
  });
  assert.equal(d.range.start, '2026-09-01');
  assert.equal(d.range.days, rangeDays(range));
  assert.equal(d.daily.length, rangeDays(range));
  assert.equal(d.reach.value, 500); // tudo que há de leitura no recorte
});

test('período: cada mini calendário navega sozinho, sem passar do mês atual', () => {
  const today = '2026-12-28';
  let left = monthOfKey('2026-01-15');
  let right = monthOfKey('2026-06-15');
  left = shiftCalendarMonth(left, 1, today);
  assert.deepEqual(left, { year: 2026, month: 1 }); // fevereiro, só o esquerdo
  assert.deepEqual(right, { year: 2026, month: 5 }); // direito intacto
  right = shiftCalendarMonth(right, -2, today);
  assert.deepEqual(right, { year: 2026, month: 3 });
  // Navegação nunca passa do mês atual real.
  assert.deepEqual(shiftCalendarMonth({ year: 2026, month: 11 }, 1, today),
    { year: 2026, month: 11 });
  assert.deepEqual(shiftCalendarMonth({ year: 2026, month: 10 }, 5, today),
    { year: 2026, month: 11 });
  assert.equal(isCurrentMonth({ year: 2026, month: 11 }, today), true);
  assert.equal(isCurrentMonth({ year: 2026, month: 10 }, today), false);
});

test('período: dia futuro não seleciona e fim clampado em hoje', () => {
  const today = '2026-12-28';
  let draft = { start: null, end: null };
  draft = pickRangeDate(draft, '2026-12-29', today); // futuro: ignora
  assert.deepEqual(draft, { start: null, end: null });
  draft = pickRangeDate(draft, '2026-12-20', today);
  draft = pickRangeDate(draft, '2027-01-15', today); // futuro: ignora
  assert.deepEqual(draft, { start: '2026-12-20', end: null });
  draft = pickRangeDate(draft, today, today); // hoje pode
  assert.deepEqual(draft, { start: '2026-12-20', end: today });
  assert.deepEqual(clampRangeToToday({ start: '2026-12-01', end: '2027-02-01' }, today),
    { start: '2026-12-01', end: today });
  assert.deepEqual(clampRangeToToday({ start: '2027-01-10', end: '2027-01-20' }, today),
    { start: today, end: today });
  assert.deepEqual(clampRangeToToday({ start: '2026-12-20', end: '2026-12-10' }, today),
    { start: '2026-12-10', end: '2026-12-20' });
});

/* ---- Gráficos com dados concretos (Gabriel, 2026-12-28) ---- */
import { reconstructFollowersHistory } from './metaMetrics.ts';
import { summarizeSeries } from './metricsDashboard.ts';

test('histórico de seguidores: reconstrução a partir dos novos por dia', () => {
  assert.deepEqual(reconstructFollowersHistory(null, [{ date: '2026-12-28', value: 5 }]), []);
  assert.deepEqual(reconstructFollowersHistory(2164, []), []);
  assert.deepEqual(
    reconstructFollowersHistory(2164, [
      { date: '2026-12-27', value: 3 },
      { date: '2026-12-26', value: 2 },
      { date: '2026-12-28', value: 4 },
    ]),
    [
      { date: '2026-12-26', value: 2157 },
      { date: '2026-12-27', value: 2160 },
      { date: '2026-12-28', value: 2164 },
    ],
  );
});

test('sync Página: page_follows recusada cai pra page_fans sem unavailable', async () => {
  const fetchFn = async (url) => {
    const parsed = new URL(url);
    const path = parsed.pathname.replace(/^\/v[\d.]+\//, '');
    if (path === 'page-1') return { ok: true, status: 200, json: async () => ({ followers_count: 500 }) };
    if (path === 'page-1/posts') return { ok: true, status: 200, json: async () => ({ data: [] }) };
    const metric = parsed.searchParams.get('metric');
    if (metric === 'page_follows') {
      return { ok: false, status: 400, json: async () => ({ error: { message: 'valid insights metric', code: 100 } }) };
    }
    const value = metric === 'page_fans' ? 480 : 2;
    return { ok: true, status: 200, json: async () => ({ data: [{ name: metric, values: [{ value, end_time: '2026-12-27T07:00:00+0000' }] }] }) };
  };
  const result = await syncFacebookPageAsset('page-1', 'token', fetchFn, new Date('2026-12-28T12:00:00Z'));
  assert.equal(result.daily['2026-12-27'].followers, 480);
  assert.deepEqual(result.unavailable, []);
});

test('resumos concretos: total, média/dia e pico com data', () => {
  const daily = [
    { date: '2026-12-26', reach: 100, views: null, engagement: 0, followers: 2157 },
    { date: '2026-12-27', reach: null, views: 50, engagement: 30, followers: 2160 },
    { date: '2026-12-28', reach: 300, views: 150, engagement: 10, followers: 2164 },
  ];
  assert.deepEqual(summarizeSeries(daily, 'reach'), {
    total: 400, avgPerDay: 200, peak: 300, peakDate: '2026-12-28', readingDays: 2,
  });
  assert.deepEqual(summarizeSeries(daily, 'engagement'), {
    total: 40, avgPerDay: 40 / 3, peak: 30, peakDate: '2026-12-27', readingDays: 3,
  });
  const d = computeDashboard({
    connections: dashConns, snapshots: dashSnaps, posts: dashPosts,
    focusClientId: 'cli-1', network: 'all', days: 7, now: dashNow,
  });
  assert.equal(d.summaries.reach.total, 300);
  assert.equal(d.summaries.engagement.peak, 30);
  assert.equal(d.summaries.followers.readings, 2); // 22 e 28/12
  assert.equal(d.summaries.followers.start, 1020);
  assert.equal(d.summaries.followers.end, 1100);
  assert.equal(d.summaries.followers.delta, 90);
});

test('seguidores com 1 leitura só: resumo marca readings=1 (sem gráfico vazio)', () => {
  const snaps = [snap('ig-1', '2026-12-28', { followers: 2164, engagement: 12 })];
  const d = computeDashboard({
    connections: [dashConns[0]], snapshots: snaps, posts: [],
    focusClientId: 'all', network: 'all', days: 30, now: dashNow,
  });
  assert.equal(d.summaries.followers.readings, 1);
  assert.equal(d.summaries.followers.end, 2164);
  assert.equal(d.summaries.followers.delta, null);
  assert.equal(d.summaries.engagement.total, 12);
});

/* ---- Stories + PDF direto (Gabriel, 2026-12-28) ---- */
import { decodeStoryInsights, encodeStoryInsights } from './metaMetrics.ts';
import { buildMetricsPdf } from './metricsPdf.ts';

test('sync Stories: insights ativos guardados sem SQL novo', async () => {
  const fetchFn = async (url) => {
    const parsed = new URL(url);
    const path = parsed.pathname.replace(/^\/v[\d.]+\//, '');
    let body;
    if (path === 'ig-1') body = { followers_count: 2164, follows_count: 10, media_count: 5 };
    else if (path === 'ig-1/insights') {
      const metric = parsed.searchParams.get('metric');
      body = metric === 'follower_count'
        ? { data: [{ name: metric, values: [{ value: 4, end_time: '2026-12-28T07:00:00+0000' }] }] }
        : metric === 'reach'
          ? { data: [{ name: metric, values: [{ value: 900, end_time: '2026-12-28T07:00:00+0000' }] }] }
          : { data: [{ name: metric, total_value: { value: 100 } }] };
    } else if (path === 'ig-1/media') body = { data: [] };
    else if (path === 'ig-1/stories') {
      body = { data: [{
        id: 'story-1', media_type: 'IMAGE', permalink: 'https://instagram.com/stories/x/1',
        timestamp: '2026-12-28T14:00:00+0000', thumbnail_url: 'https://img/story.jpg',
      }] };
    } else if (path === 'story-1/insights') {
      const metrics = parsed.searchParams.get('metric').split(',');
      const values = { reach: 640, views: 812, replies: 9, taps_forward: 120, taps_back: 14, exits: 31, profile_visits: 25, follows: 3 };
      body = { data: metrics.map((name) => ({ name, values: [{ value: values[name] }] })) };
    } else throw new Error(`rota inesperada ${path}`);
    return { ok: true, status: 200, json: async () => body };
  };
  const result = await syncInstagramAsset('ig-1', 'token', fetchFn, new Date('2026-12-28T18:00:00Z'));
  const story = result.posts.find((post) => post.mediaType === 'STORY');
  assert.ok(story);
  assert.deepEqual(story.storyInsights, {
    reach: 640, views: 812, replies: 9, tapsForward: 120, tapsBack: 14, exits: 31, profileVisits: 25, follows: 3,
  });
  assert.deepEqual(decodeStoryInsights(story.caption), story.storyInsights);
  assert.equal(decodeStoryInsights('legenda normal'), null);
  assert.ok(encodeStoryInsights(story.storyInsights).startsWith('__STORY_INSIGHTS__'));

  // Dashboard: Stories no recorte, fora do ranking de posts.
  const d = computeDashboard({
    connections: [dashConns[0]],
    snapshots: [snap('ig-1', '2026-12-28', { followers: 2164, reach: 900, views: 100, engagement: 100 })],
    posts: [{
      id: 's1', connection_id: 'ig-1', caption: story.caption, permalink: story.permalink,
      media_type: 'STORY', thumbnail_url: story.thumbnailUrl,
      published_at: '2026-12-28T14:00:00Z', likes: null, comments: 9, shares: null,
    }],
    focusClientId: 'all', network: 'all', days: 30, now: dashNow,
  });
  assert.equal(d.stories.count, 1);
  assert.equal(d.stories.reach, 640);
  assert.equal(d.stories.items[0].exits, 31);
  assert.equal(d.ranking.length, 0);
});

test('PDF do relatório: A4 válido, com cliente/período/KPIs/Stories', () => {
  const d = computeDashboard({
    connections: dashConns, snapshots: dashSnaps,
    posts: [...dashPosts, {
      id: 's1', connection_id: 'ig-1',
      caption: encodeStoryInsights({ reach: 640, views: 812, replies: 9, tapsForward: 120, tapsBack: 14, exits: 31 }),
      permalink: null, media_type: 'STORY', thumbnail_url: null,
      published_at: '2026-12-28T14:00:00Z', likes: null, comments: 9, shares: null,
    }],
    focusClientId: 'all', network: 'all', days: 30, now: dashNow,
  });
  const bytes = buildMetricsPdf({
    clientName: 'Big Merchandising', clientColor: '#780002', logoBg: '#780002',
    networkLabel: 'Todas as redes', periodLabel: '30 dias',
    rangeLabel: '29/11/2026 a 28/12/2026',
    generatedAt: new Date('2026-12-28T16:40:00-04:00'),
    data: d,
    accountClientName: () => 'Big Merchandising',
  });
  const text = Buffer.from(bytes).toString('latin1');
  assert.ok(text.startsWith('%PDF-1.4'));
  assert.ok(text.includes('/MediaBox [0 0 595.28 841.89]'));
  assert.ok(text.includes('Big Merchandising'));
  assert.ok(text.includes('Stories'));
  assert.ok(text.includes('Posts em destaque'));
  assert.ok(text.trimEnd().endsWith('%%EOF'));
  assert.ok(bytes.length > 4000);
});

/* ---- Insights publicação a publicação + Stories (Gabriel, 2026-12-29) ---- */
import { decodePostCaption, encodePostCaption } from './metaMetrics.ts';

test('sync Instagram: insights por publicação e legenda limpa', async () => {
  const fetchFn = async (url) => {
    const parsed = new URL(url);
    const path = parsed.pathname.replace(/^\/v[\d.]+\//, '');
    let body;
    if (path === 'ig-1') body = { followers_count: 2164, follows_count: 10, media_count: 5 };
    else if (path === 'ig-1/insights') {
      const metric = parsed.searchParams.get('metric');
      body = { data: [{ name: metric, values: [{ value: 10, end_time: '2026-12-28T07:00:00+0000' }], total_value: { value: 10 } }] };
    } else if (path === 'ig-1/media') {
      body = { data: [{
        id: 'post-1', caption: 'Lançamento da semana', media_type: 'IMAGE',
        permalink: 'https://instagram.com/p/x', timestamp: '2026-12-27T14:00:00+0000',
        like_count: 40, comments_count: 5, thumbnail_url: 'https://img/p.jpg',
      }] };
    } else if (path === 'post-1/insights') {
      const metrics = parsed.searchParams.get('metric').split(',');
      const values = { reach: 1500, views: 2100, likes: 42, comments: 6, shares: 9, saved: 17, total_interactions: 74, profile_visits: 88, follows: 4, reposts: 7 };
      body = ['follow_type','follower_type'].includes(parsed.searchParams.get('breakdown'))
        ? { data: [{ name: metrics[0], total_value: { breakdowns: [{ results: [
            { dimension_values: ['FOLLOWER'], value: 900 },
            { dimension_values: ['NON_FOLLOWER'], value: 600 },
          ] }] } }] }
        : parsed.searchParams.get('metric') === 'reached_audience_demographics'
        ? { data: [{ name: 'reached_audience_demographics', total_value: { breakdowns: [{ results: [
            { dimension_values: ['this_month', parsed.searchParams.get('breakdown') === 'age' ? '25-34' : 'Campo Grande'], value: 300 },
          ] }] } }] }
        : parsed.searchParams.get('metric') === 'profile_activity'
        ? { data: [{ name: 'profile_activity', total_value: { breakdowns: [{ results: [
            { dimension_values: ['BIO_LINK_CLICKED'], value: 12 },
            { dimension_values: ['CALL'], value: 2 },
          ] }] } }] }
        : { data: metrics.map((name) => ({ name, values: [{ value: values[name] }] })) };
    } else if (path === 'ig-1/stories') body = { data: [] };
    else throw new Error(`rota inesperada ${path}`);
    return { ok: true, status: 200, json: async () => body };
  };
  const result = await syncInstagramAsset('ig-1', 'token', fetchFn, new Date('2026-12-28T18:00:00Z'));
  const post = result.posts.find((p) => p.externalId === 'post-1');
  // Foto (IMAGE): "views" vai isolada, numa chamada própria depois do
  // conjunto principal — entregue, guarda e exibe (Big, 2026-12-29).
  assert.deepEqual(post.postInsights, {
    reach: 1500, views: 2100, likes: 42, comments: 6, shares: 9, saved: 17,
    totalInteractions: 74, profileVisits: 88, follows: 4, bioLinkClicks: 12, reposts: 7,
    audience: {
      v: 3,
      reachFollowers: 900, reachNonFollowers: 600, reachUnknown: null,
      viewsFollowers: 900, viewsNonFollowers: 600, viewsUnknown: null,
      age: [{ label: '25-34', value: 300 }],
      gender: [{ label: 'Campo Grande', value: 300 }],
      city: [{ label: 'Campo Grande', value: 300 }],
      country: [{ label: 'Campo Grande', value: 300 }],
    },
  });
  assert.equal(post.likes, 42);
  assert.equal(post.shares, 9);
  const stored = encodePostCaption(post.caption, post.postInsights);
  assert.deepEqual(decodePostCaption(stored), {
    caption: 'Lançamento da semana', insights: post.postInsights,
  });
  // Dashboard: ranking ordena por interações reais e calcula a taxa.
  const d = computeDashboard({
    connections: [dashConns[0]],
    snapshots: [snap('ig-1', '2026-12-28', { followers: 2164 })],
    posts: [{
      id: 'p1', connection_id: 'ig-1', caption: stored, permalink: post.permalink,
      media_type: 'IMAGE', thumbnail_url: post.thumbnailUrl,
      published_at: '2026-12-27T14:00:00Z', likes: 42, comments: 6, shares: 9,
    }],
    focusClientId: 'all', network: 'all', days: 30, now: dashNow,
  });
  assert.equal(d.ranking[0].caption, 'Lançamento da semana');
  assert.equal(d.ranking[0].reach, 1500);
  assert.equal(d.ranking[0].views, 2100);
  assert.equal(d.ranking[0].saved, 17);
  assert.equal(d.ranking[0].score, 74);
  assert.equal(d.ranking[0].profileVisits, 88);
  assert.equal(d.ranking[0].follows, 4);
  assert.equal(d.ranking[0].bioLinkClicks, 12);
  assert.equal(d.bioLinkClicks.value, 12);
  assert.equal(d.ranking[0].reposts, 7);
  assert.equal(d.ranking[0].audience.reachFollowers, 900);
  assert.equal(d.ranking[0].audience.age[0].label, '25-34');
  assert.equal(d.reposts.value, 7);
  assert.ok(Math.abs(d.ranking[0].engagementRate - (74 / 1500) * 100) < 0.001);
  assert.ok(Math.abs(d.ranking[0].visitToFollowerRate - (4 / 88) * 100) < 0.001);
  assert.ok(Math.abs(d.ranking[0].reachToVisitRate - (88 / 1500) * 100) < 0.001);
  assert.ok(Math.abs(d.ranking[0].visitToBioLinkRate - (12 / 88) * 100) < 0.001);
  // Sem Story ativo: seção existe com count 0 (estado honesto na tela).
  assert.equal(d.stories.count, 0);
});

test('sync Página: alcance/visualizações por post; recusa não derruba', async () => {
  const fetchFn = async (url) => {
    const parsed = new URL(url);
    const path = parsed.pathname.replace(/^\/v[\d.]+\//, '');
    let body;
    if (path === 'page-1') body = { followers_count: 480 };
    else if (path === 'page-1/insights') {
      const metric = parsed.searchParams.get('metric');
      body = { data: [{ name: metric, values: [{ value: 3, end_time: '2026-12-28T07:00:00+0000' }] }] };
    } else if (path === 'page-1/posts') {
      body = { data: [{
        id: 'fb-1', message: 'Post da Página', created_time: '2026-12-27T14:00:00+0000',
        permalink_url: 'https://facebook.com/x', shares: { count: 2 },
        reactions: { summary: { total_count: 20 } },
        comments: { summary: { total_count: 3 } },
      }] };
    } else if (path === 'fb-1/insights') {
      const metrics = parsed.searchParams.get('metric').split(',');
      const values = { post_total_media_view_unique: 800, post_media_view: 1100 };
      body = { data: metrics.map((name) => ({ name, values: [{ value: values[name] }] })) };
    } else throw new Error(`rota inesperada ${path}`);
    return { ok: true, status: 200, json: async () => body };
  };
  const result = await syncFacebookPageAsset('page-1', 'token', fetchFn, new Date('2026-12-28T18:00:00Z'));
  assert.equal(result.posts[0].postInsights.reach, 800);
  assert.equal(result.posts[0].postInsights.views, 1100);
  assert.equal(result.posts[0].postInsights.saved, null);
});


/* ---- West Garden sem alcance por post (Gabriel, 2026-12-29) ---- */
import { friendlyMetaError, instagramPostInsightIsolatedMetrics, instagramPostInsightMetrics, MetaApiError } from './metaMetrics.ts';

test('métricas por tipo de mídia: views isolada em foto/carrossel, no conjunto em Reels', () => {
  const names = (list) => list.map(([name]) => name);
  assert.ok(!names(instagramPostInsightMetrics('IMAGE', 'FEED')).includes('views'));
  assert.ok(!names(instagramPostInsightMetrics('CAROUSEL_ALBUM', 'FEED')).includes('views'));
  assert.deepEqual(names(instagramPostInsightIsolatedMetrics('IMAGE', 'FEED')), ['views', 'profile_visits', 'follows', 'profile_activity', 'reposts']);
  assert.ok(!names(instagramPostInsightMetrics('IMAGE', 'FEED')).includes('profile_visits'));
  assert.deepEqual(names(instagramPostInsightIsolatedMetrics('CAROUSEL_ALBUM', 'FEED')), ['views', 'profile_visits', 'follows', 'profile_activity', 'reposts']);
  assert.ok(names(instagramPostInsightMetrics('VIDEO', 'REELS')).includes('views'));
  assert.deepEqual(names(instagramPostInsightIsolatedMetrics('VIDEO', 'REELS')), ['views', 'profile_visits', 'follows', 'profile_activity', 'reposts']);
  assert.ok(names(instagramPostInsightMetrics('CAROUSEL_ALBUM', 'FEED')).includes('reach'));
});

test('views recusada isolada não derruba alcance/salvamentos e vira unavailable só de visualizações', async () => {
  const fetchFn = westFetch(async (parsed) => {
    const metrics = parsed.searchParams.get('metric').split(',');
    if (metrics.length === 1 && metrics[0] === 'views') {
      return { ok: false, status: 400, json: async () => ({ error: { message: '(#100) metric views is not supported', code: 100 } }) };
    }
    const values = { reach: 406, likes: 29, comments: 1, shares: 2, saved: 7, total_interactions: 32 };
    return { ok: true, status: 200, json: async () => ({ data: metrics.map((name) => ({ name, values: [{ value: values[name] }] })) }) };
  });
  const result = await syncInstagramAsset('ig-west', 'token', fetchFn, new Date('2026-12-29T12:00:00Z'));
  const post = result.posts.find((p) => p.externalId === 'west-1');
  assert.equal(post.postInsights.reach, 406);
  assert.equal(post.postInsights.saved, 7);
  assert.equal(post.postInsights.views, null);
  assert.ok(!result.unavailable.some((u) => u.startsWith('Insights por publicação')), JSON.stringify(result.unavailable));
  const item = result.unavailable.find((u) => u.startsWith('Visualizações por publicação'));
  assert.ok(item, JSON.stringify(result.unavailable));
  assert.ok(item.includes('0 de 1 posts com visualizações'));
  assert.ok(item.includes('metric=views'));
});

test('erro #10 pages_read_user_content resumido em português, sem URL', () => {
  const err = new MetaApiError(
    "(#10) This endpoint requires the 'pages_read_user_content' permission. Refer to https://developers.facebook.com/docs/apps/review/login-permissions#manage-pages for details.",
    10, null, 400,
  );
  const msg = friendlyMetaError(err);
  assert.ok(msg.includes('posts recentes da Página'));
  assert.ok(msg.includes('não dos insights do Instagram'));
  assert.ok(!msg.includes('http'));
});

test('recusa de permissão no alcance aparece em unavailable mesmo com curtidas', async () => {
  const fetchFn = async (url) => {
    const parsed = new URL(url);
    const path = parsed.pathname.replace(/^\/v[\d.]+\//, '');
    if (path === 'ig-west') {
      return { ok: true, status: 200, json: async () => ({ followers_count: 2164, follows_count: 10, media_count: 5 }) };
    }
    if (path === 'ig-west/insights') {
      const metric = parsed.searchParams.get('metric');
      return { ok: true, status: 200, json: async () => ({ data: [{ name: metric, values: [{ value: 10, end_time: '2026-12-28T07:00:00+0000' }], total_value: { value: 10 } }] }) };
    }
    if (path === 'ig-west/media') {
      return { ok: true, status: 200, json: async () => ({ data: [{
        id: 'west-1', caption: 'Memórias do casal', media_type: 'CAROUSEL_ALBUM',
        media_product_type: 'FEED', permalink: 'https://instagram.com/p/w',
        timestamp: '2026-12-28T14:00:00+0000', like_count: 47, comments_count: 1,
        thumbnail_url: 'https://img/w.jpg',
      }] }) };
    }
    if (path === 'west-1/insights') {
      const metrics = parsed.searchParams.get('metric').split(',');
      // Conjunto recusado; um a um, só curtidas/comentários vêm e o
      // alcance é recusado por permissão (conta conectada antes).
      if (metrics.length > 1) {
        return { ok: false, status: 400, json: async () => ({ error: { message: '(#10) Application does not have permission for this action', code: 10 } }) };
      }
      const name = metrics[0];
      if (name === 'likes' || name === 'comments') {
        return { ok: true, status: 200, json: async () => ({ data: [{ name, values: [{ value: name === 'likes' ? 47 : 1 }] }] }) };
      }
      return { ok: false, status: 400, json: async () => ({ error: { message: '(#10) Application does not have permission for this action', code: 10 } }) };
    }
    if (path === 'ig-west/stories') {
      return { ok: true, status: 200, json: async () => ({ data: [] }) };
    }
    throw new Error(`rota inesperada ${path}`);
  };
  const result = await syncInstagramAsset('ig-west', 'token', fetchFn, new Date('2026-12-29T12:00:00Z'));
  const post = result.posts.find((p) => p.externalId === 'west-1');
  assert.equal(post.likes, 47);
  assert.equal(post.postInsights.reach, null);
  const item = result.unavailable.find((u) => u.startsWith('Insights por publicação'));
  assert.ok(item, `unavailable sem motivo: ${JSON.stringify(result.unavailable)}`);
  assert.ok(item.includes('Reconecte esta conta'));
});

/* ---- Diagnóstico concreto West Garden (Gabriel, 2026-12-29) ---- */

function westFetch(postInsightsHandler) {
  return async (url) => {
    const parsed = new URL(url);
    const path = parsed.pathname.replace(/^\/v[\d.]+\//, '');
    if (path === 'ig-west') {
      return { ok: true, status: 200, json: async () => ({ followers_count: 2164, follows_count: 10, media_count: 5 }) };
    }
    if (path === 'ig-west/insights') {
      const metric = parsed.searchParams.get('metric');
      return { ok: true, status: 200, json: async () => ({ data: [{ name: metric, values: [{ value: 10, end_time: '2026-12-28T07:00:00+0000' }], total_value: { value: 10 } }] }) };
    }
    if (path === 'ig-west/media') {
      return { ok: true, status: 200, json: async () => ({ data: [{
        id: 'west-1', caption: 'Memórias do casal', media_type: 'CAROUSEL_ALBUM',
        media_product_type: 'FEED', permalink: 'https://instagram.com/p/w',
        timestamp: '2026-12-28T14:00:00+0000', like_count: 47, comments_count: 1,
        thumbnail_url: 'https://img/w.jpg',
      }] }) };
    }
    if (path === 'west-1/insights') return postInsightsHandler(parsed);
    if (path === 'ig-west/stories') {
      return { ok: true, status: 200, json: async () => ({ data: [] }) };
    }
    throw new Error(`rota inesperada ${path}`);
  };
}

test('conjunto HTTP 200 com data vazio cai pra métrica a métrica', async () => {
  const fetchFn = westFetch(async (parsed) => {
    const metrics = parsed.searchParams.get('metric').split(',');
    if (metrics.length > 1) {
      return { ok: true, status: 200, json: async () => ({ data: [] }) };
    }
    const name = metrics[0];
    const values = { reach: 900, saved: 12, shares: 3, likes: 47, comments: 1, total_interactions: 63 };
    return { ok: true, status: 200, json: async () => ({ data: [{ name, values: [{ value: values[name] }] }] }) };
  });
  const result = await syncInstagramAsset('ig-west', 'token', fetchFn, new Date('2026-12-29T12:00:00Z'));
  const post = result.posts.find((p) => p.externalId === 'west-1');
  assert.equal(post.postInsights.reach, 900);
  assert.equal(post.postInsights.saved, 12);
  assert.ok(!result.unavailable.some((u) => u.startsWith('Insights por publicação')));
});

test('token principal recusado, token alternativo da conta irmã entrega', async () => {
  const fetchFn = westFetch(async (parsed) => {
    const token = parsed.searchParams.get('access_token');
    if (token !== 'token-pagina') {
      return { ok: false, status: 400, json: async () => ({ error: { message: '(#10) Application does not have permission for this action', code: 10, error_subcode: 2069032 } }) };
    }
    const metrics = parsed.searchParams.get('metric').split(',');
    return { ok: true, status: 200, json: async () => ({ data: metrics.map((name) => ({ name, values: [{ value: name === 'reach' ? 1234 : 5 }] })) }) };
  });
  const result = await syncInstagramAsset(
    'ig-west', 'token-sistema', fetchFn, new Date('2026-12-29T12:00:00Z'),
    { altToken: 'token-pagina' },
  );
  const post = result.posts.find((p) => p.externalId === 'west-1');
  assert.equal(post.postInsights.reach, 1234);
  assert.ok(!result.unavailable.some((u) => u.startsWith('Insights por publicação')));
});

test('sem alcance, unavailable traz diagnóstico concreto sem token', async () => {
  const fetchFn = westFetch(async () => ({
    ok: false, status: 400,
    json: async () => ({ error: { message: '(#10) Application does not have permission for this action', code: 10, error_subcode: 2069032 } }),
  }));
  const result = await syncInstagramAsset(
    'ig-west', 'token-secreto-x', fetchFn, new Date('2026-12-29T12:00:00Z'),
    { altToken: 'token-secreto-y' },
  );
  const item = result.unavailable.find((u) => u.startsWith('Insights por publicação'));
  assert.ok(item, JSON.stringify(result.unavailable));
  assert.ok(item.includes('0 de 1 posts com alcance'));
  assert.ok(item.includes('posts tentados 1, com alcance 0'));
  assert.ok(item.includes('GET /west-1/insights'));
  assert.ok(item.includes('metric=reach'));
  assert.ok(item.includes('HTTP 400'));
  assert.ok(item.includes('código 10'));
  assert.ok(item.includes('subcódigo 2069032'));
  assert.ok(item.includes('token=principal'));
  assert.ok(item.includes('token=alternativo (conta irmã)'));
  assert.ok(item.includes('Reconecte esta conta'));
  assert.ok(!item.includes('token-secreto'));
});

test('dashboard: post sem alcance sem motivo gravado gera diagnóstico concreto', () => {
  const d = computeDashboard({
    connections: dashConns, snapshots: dashSnaps, posts: dashPosts,
    focusClientId: 'cli-1', network: 'instagram', days: 7, now: dashNow,
  });
  const item = d.unavailable.find((u) => u.startsWith('Insights por publicação (West Garden)'));
  assert.ok(item, JSON.stringify(d.unavailable));
  assert.match(item, /Sincronizar agora/);
  assert.match(item, /Reconecte esta conta/);
});

test('dashboard: unavailable do snapshot mais recente fora do recorte não some', () => {
  const snaps = [...dashSnaps, snap('ig-1', '2026-12-29', {
    unavailable: ['Insights por publicação (West Garden): 0 de 2 posts — detalhe: HTTP 400 código 10'],
  })];
  const d = computeDashboard({
    connections: dashConns, snapshots: snaps, posts: dashPosts,
    focusClientId: 'cli-1', network: 'instagram', days: 7,
    range: { start: '2026-12-22', end: '2026-12-28' }, now: dashNow,
  });
  assert.ok(d.unavailable.some((u) => u.includes('HTTP 400')), JSON.stringify(d.unavailable));
});

test('views: variante metric_type=total_value entrega quando a simples volta vazia', async () => {
  const seen = [];
  const fetchFn = westFetch(async (parsed) => {
    const metrics = parsed.searchParams.get('metric').split(',');
    seen.push(`${metrics.join(',')}|${parsed.searchParams.get('metric_type') ?? ''}`);
    if (metrics[0] === 'views' && parsed.searchParams.get('metric_type') === 'total_value') {
      return { ok: true, status: 200, json: async () => ({ data: [{ name: 'views', total_value: { value: 512 } }] }) };
    }
    if (metrics[0] === 'views' || metrics[0] === 'total_views') {
      return { ok: true, status: 200, json: async () => ({ data: [] }) };
    }
    const values = { reach: 406, likes: 29, comments: 1, shares: 2, saved: 7, total_interactions: 32 };
    return { ok: true, status: 200, json: async () => ({ data: metrics.map((name) => ({ name, values: [{ value: values[name] }] })) }) };
  });
  const result = await syncInstagramAsset('ig-west', 'token', fetchFn, new Date('2026-12-29T12:00:00Z'));
  const post = result.posts.find((p) => p.externalId === 'west-1');
  assert.equal(post.postInsights.views, 512);
  assert.ok(seen.includes('views|'));
  assert.ok(seen.includes('views|total_value'));
  assert.ok(!result.unavailable.some((u) => u.startsWith('Visualizações por publicação')));
});

test('views: total_views entrega; todas recusadas geram diagnóstico com cada tentativa', async () => {
  const fetchFn = westFetch(async (parsed) => {
    const metrics = parsed.searchParams.get('metric').split(',');
    if (metrics[0] === 'total_views' && !parsed.searchParams.get('metric_type')) {
      return { ok: true, status: 200, json: async () => ({ data: [{ name: 'total_views', values: [{ value: 640 }] }] }) };
    }
    if (metrics[0] === 'views' || metrics[0] === 'total_views') {
      return { ok: false, status: 400, json: async () => ({ error: { message: '(#100) unsupported', code: 100, error_subcode: 33 } }) };
    }
    const values = { reach: 406, likes: 29, comments: 1, shares: 2, saved: 7, total_interactions: 32 };
    return { ok: true, status: 200, json: async () => ({ data: metrics.map((name) => ({ name, values: [{ value: values[name] }] })) }) };
  });
  const result = await syncInstagramAsset('ig-west', 'token', fetchFn, new Date('2026-12-29T12:00:00Z'));
  assert.equal(result.posts.find((p) => p.externalId === 'west-1').postInsights.views, 640);

  const fetchAllFail = westFetch(async (parsed) => {
    const metrics = parsed.searchParams.get('metric').split(',');
    if (metrics[0] === 'views' || metrics[0] === 'total_views') {
      return { ok: false, status: 400, json: async () => ({ error: { message: '(#100) unsupported', code: 100, error_subcode: 33 } }) };
    }
    const values = { reach: 406, likes: 29, comments: 1, shares: 2, saved: 7, total_interactions: 32 };
    return { ok: true, status: 200, json: async () => ({ data: metrics.map((name) => ({ name, values: [{ value: values[name] }] })) }) };
  });
  const failed = await syncInstagramAsset('ig-west', 'token', fetchAllFail, new Date('2026-12-29T12:00:00Z'));
  const item = failed.unavailable.find((u) => u.startsWith('Visualizações por publicação'));
  assert.ok(item, JSON.stringify(failed.unavailable));
  for (const frag of ['metric=views token', 'metric=views metric_type=total_value', 'metric=total_views token', 'metric=total_views metric_type=total_value', 'HTTP 400', 'código 100', 'subcódigo 33']) {
    assert.ok(item.includes(frag), `${frag} :: ${item}`);
  }
  assert.ok(!item.includes('access_token=token'));
});

test('cliente novo do zero: primeira sincronização já traz views por publicação, sem ajuste manual', async () => {
  // Conta recém-conectada, nenhum snapshot/post anterior: o sync padrão
  // (mesmo caminho de qualquer cliente novo ou existente, qualquer
  // formato) resolve views sozinho pela sequência de variantes.
  const fetchFn = westFetch(async (parsed) => {
    const metrics = parsed.searchParams.get('metric').split(',');
    if (metrics[0] === 'total_views') {
      return { ok: true, status: 200, json: async () => ({ data: [{ name: 'total_views', total_value: { value: 987 } }] }) };
    }
    if (metrics[0] === 'views') {
      return { ok: true, status: 200, json: async () => ({ data: [] }) };
    }
    const values = { reach: 700, likes: 50, comments: 4, shares: 3, saved: 11, total_interactions: 68 };
    return { ok: true, status: 200, json: async () => ({ data: metrics.map((name) => ({ name, values: [{ value: values[name] }] })) }) };
  });
  const result = await syncInstagramAsset('ig-west', 'token', fetchFn, new Date('2026-12-29T12:00:00Z'));
  const post = result.posts[0];
  assert.equal(post.postInsights.reach, 700);
  assert.equal(post.postInsights.views, 987);
  assert.ok(!result.unavailable.some((u) => u.startsWith('Visualizações por publicação')));
});

import { buildSyncPlan, interpretSyncResponse } from './metricsSyncPlan.ts';

test('sync manual com Cliente em foco sincroniza TODAS as contas, nunca só o foco', () => {
  const connections = [
    { id: 'c-big-ig', asset_name: 'bigmerchandisingoficial', client_id: 'big' },
    { id: 'c-big-page', asset_name: 'Big Merchandising', client_id: 'big' },
    { id: 'c-west-ig', asset_name: 'westgardencg', client_id: 'west' },
    { id: 'c-teste', asset_name: 'ferreirasantanagabri', client_id: null },
  ];
  const plan = buildSyncPlan(connections, 'big');
  assert.deepEqual(plan.map((c) => c.id), connections.map((c) => c.id));
});

test('timeout/erro de leitura do sync aparece concreto, nunca "não retornou contas"', () => {
  const conn = { id: 'c1', asset_name: 'Big Merchandising', client_id: 'big' };
  const timeout = interpretSyncResponse(conn, 504, {});
  assert.equal(timeout.ok, false);
  assert.match(timeout.message, /HTTP 504/);
  assert.match(timeout.message, /timeout/);
  assert.doesNotMatch(timeout.message, /não retornou contas/);
  const readFail = interpretSyncResponse(conn, 502, {
    ok: false, message: 'Não consegui ler as conexões (PGRST205: tabela ausente).',
  });
  assert.match(readFail.message, /PGRST205/);
  const ok = interpretSyncResponse(conn, 200, { results: [{ ok: true }] });
  assert.equal(ok.ok, true);
});


/* ---- Visitas ao perfil, novos seguidores, link da bio (Gabriel, 29/12) ---- */
import { decodeDailyExtra, encodeDailyExtra, readBioLinkClicks } from './metaMetrics.ts';

test('bio: profile_activity breakdown BIO_LINK_CLICKED; sem breakdown, null', () => {
  assert.equal(readBioLinkClicks({ data: [{ name: 'profile_activity',
    total_value: { breakdowns: [{ results: [
      { dimension_values: ['EMAIL'], value: 3 },
      { dimension_values: ['BIO_LINK_CLICKED'], value: 9 },
    ] }] } }] }), 9);
  assert.equal(readBioLinkClicks({ data: [] }), null);
});

test('extras da conta no marcador do snapshot, sem poluir unavailable', () => {
  const stored = encodeDailyExtra(['views: recusa'], { profileVisits: 40, newFollowers: 6 });
  const { extra, clean } = decodeDailyExtra(stored);
  assert.deepEqual(extra, { profileVisits: 40, newFollowers: 6, profileLinksTaps: undefined, reposts: undefined, audience: undefined });
  assert.deepEqual(clean, ['views: recusa']);
  // Marcador sempre gravado com versão: sync novo rodou mesmo com recusa.
  const empty = encodeDailyExtra(['x'], {});
  assert.equal(empty[0], 'x');
  assert.match(empty[1], /^__DAILY_EXTRA__\{"v":7\}$/);
});

test('dashboard: KPIs de perfil da conta; sem conta, soma das publicações rotulada', () => {
  const caption = encodePostCaption('post', {
    reach: 100, views: 200, likes: 5, comments: 1, shares: 0, saved: 2,
    totalInteractions: 8, profileVisits: 30, follows: 3, bioLinkClicks: 7,
  });
  const posts = [{ id: 'p1', connection_id: 'ig-1', caption, permalink: null,
    media_type: 'IMAGE', thumbnail_url: null, published_at: '2026-12-27T14:00:00Z',
    likes: 5, comments: 1, shares: 0 }];
  const withAccount = computeDashboard({
    connections: [dashConns[0]], posts,
    snapshots: [snap('ig-1', '2026-12-28', { followers: 2164,
      unavailable: encodeDailyExtra([], { profileVisits: 55, newFollowers: 9, profileLinksTaps: 4 }) })],
    focusClientId: 'all', network: 'all', days: 30, now: dashNow,
  });
  assert.equal(withAccount.profileVisits.value, 55);
  assert.equal(withAccount.profileVisitsSource, 'conta');
  assert.equal(withAccount.newFollowers.value, 9);
  assert.equal(withAccount.bioLinkClicks.value, 7);
  assert.equal(withAccount.profileLinksTaps.value, 4);
  assert.equal(withAccount.byAccount[0].bioLinkClicks, 7);
  assert.ok(!withAccount.unavailable.some((i) => i.includes('__DAILY_EXTRA__')));
  const postsOnly = computeDashboard({
    connections: [dashConns[0]], posts,
    snapshots: [snap('ig-1', '2026-12-28', { followers: 2164 })],
    focusClientId: 'all', network: 'all', days: 30, now: dashNow,
  });
  assert.equal(postsOnly.profileVisits.value, 30);
  assert.equal(postsOnly.profileVisitsSource, 'publicações');
  assert.equal(postsOnly.newFollowers.value, 3);
  assert.equal(postsOnly.profileLinksTaps.value, null);
});

test('sync Instagram: totais da conta e recusa de perfil resumida, sem derrubar', async () => {
  const fetchFn = async (url) => {
    const parsed = new URL(url);
    const path = parsed.pathname.replace(/^\/v[\d.]+\//, '');
    let body;
    if (path === 'ig-2') body = { followers_count: 900, follows_count: 1, media_count: 1 };
    else if (path === 'ig-2/insights') {
      const metric = parsed.searchParams.get('metric');
      if (metric === 'profile_views') {
        return { ok: false, status: 400, json: async () => ({ error: {
          message: '(#100) profile_views is not valid', code: 100 } }) };
      }
      const value = metric === 'profile_links_taps' ? 6 : metric === 'follower_count' ? 2 : 10;
      body = { data: [{ name: metric,
        values: [{ value, end_time: '2026-12-28T07:00:00+0000' }],
        total_value: { value } }] };
    } else if (path === 'ig-2/media') {
      body = { data: [{ id: 'post-2', caption: 'x', media_type: 'IMAGE',
        timestamp: '2026-12-27T14:00:00+0000', like_count: 1, comments_count: 0 }] };
    } else if (path === 'post-2/insights') {
      const metric = parsed.searchParams.get('metric');
      if (metric.includes('profile') || metric.includes('follows')) {
        return { ok: false, status: 400, json: async () => ({ error: {
          message: '(#100) metric not available', code: 100 } }) };
      }
      const values = { reach: 100, views: 150, likes: 1, comments: 0, shares: 0, saved: 0, total_interactions: 1 };
      body = { data: metric.split(',').map((name) => ({ name, values: [{ value: values[name] }] })) };
    } else if (path === 'ig-2/stories') body = { data: [] };
    else throw new Error(`rota inesperada ${path}`);
    return { ok: true, status: 200, json: async () => body };
  };
  const result = await syncInstagramAsset('ig-2', 'token', fetchFn, new Date('2026-12-28T18:00:00Z'));
  const day = Object.values(result.daily).find((d) => d.profileLinksTaps !== undefined);
  assert.equal(day.profileLinksTaps, 6);
  assert.equal(day.newFollowers, 2);
  assert.equal(day.profileVisits, undefined);
  const post = result.posts.find((p) => p.externalId === 'post-2');
  assert.equal(post.postInsights.reach, 100);
  assert.equal(post.postInsights.profileVisits, null);
  assert.equal(post.postInsights.bioLinkClicks, null);
  assert.ok(result.unavailable.some((i) => i.startsWith('Visitas ao perfil (conta)')));
  assert.ok(result.unavailable.some((i) => i.startsWith('Visitas ao perfil, novos seguidores')));
});


/* ---- Backfill definitivo métricas novas (West, 29/12 13:12) ---- */
import { needsAutoSync } from './metricsSyncPlan.ts';

test('backfill: sync anterior à feature ressincroniza ao abrir, por conta', () => {
  const now = new Date('2026-12-29T13:12:00-04:00').getTime();
  const west = { id: 'west', asset_type: 'instagram',
    last_sync_at: '2026-12-29T12:00:25-04:00' };
  const big = { id: 'big', asset_type: 'instagram',
    last_sync_at: '2026-12-29T13:10:00-04:00' };
  const snapsOld = [{ connection_id: 'west', snapshot_date: '2026-12-29', unavailable: [] },
    { connection_id: 'big', snapshot_date: '2026-12-29',
      unavailable: encodeDailyExtra([], { profileVisits: 3, audience: null }) }];
  // Outra conta sincronizada agora não segura o backfill da West.
  assert.equal(needsAutoSync([west, big], snapsOld, [], now), true);
  // Mesmo dentro de 10 min, sem marcador = sync anterior à feature.
  const westFresh = { ...west, last_sync_at: '2026-12-29T13:10:00-04:00' };
  assert.equal(needsAutoSync([westFresh], snapsOld, [], now), true);
  // Com marcador (mesmo vazio/recusado) e sync recente: não ressincroniza.
  const snapsNew = [{ connection_id: 'west', snapshot_date: '2026-12-29',
    unavailable: encodeDailyExtra(['Visitas ao perfil (conta): recusa'], { audience: null }) }];
  assert.equal(needsAutoSync([westFresh], snapsNew, [], now), false);
  // Cliente novo, nunca sincronizou: primeira abertura sincroniza.
  assert.equal(needsAutoSync(
    [{ id: 'novo', asset_type: 'instagram', last_sync_at: null }], [], [], now), true);
  // Post com JSON antigo sem as chaves novas também pede backfill.
  const stalePost = [{ connection_id: 'west', media_type: 'IMAGE',
    caption: 'x\n__POST_INSIGHTS__{"reach":10,"views":20}' }];
  assert.equal(needsAutoSync([westFresh], snapsNew, stalePost, now), true);
});

test('novos seguidores: variação líquida quando extra/publicações faltam', () => {
  const d = computeDashboard({
    connections: [dashConns[0]], posts: [],
    snapshots: [
      snap('ig-1', '2026-12-21', { followers: 194 }),
      snap('ig-1', '2026-12-28', { followers: 209, reach: 571, views: 2337 }),
    ],
    focusClientId: 'all', network: 'all', days: 30, now: dashNow,
  });
  assert.equal(d.followers.deltaAbs, 15);
  assert.equal(d.newFollowers.value, 15);
  assert.equal(d.newFollowersSource, 'variação');
  assert.equal(d.byAccount[0].newFollowers, 15);
  // Sem visitas/link e sem motivo gravado: diagnóstico concreto aparece.
  assert.ok(d.unavailable.some((i) => i.startsWith('Visitas ao perfil e toques')));
});

test('sync Instagram foto: profile_visits/follows isolados, conjunto não derruba', async () => {
  const seen = [];
  const fetchFn = async (url) => {
    const parsed = new URL(url);
    const path = parsed.pathname.replace(/^\/v[\d.]+\//, '');
    let body;
    if (path === 'ig-3') body = { followers_count: 209, follows_count: 10, media_count: 5 };
    else if (path === 'ig-3/insights') {
      const metric = parsed.searchParams.get('metric');
      body = { data: [{ name: metric,
        values: [{ value: 10, end_time: '2026-12-28T07:00:00+0000' }],
        total_value: { value: 10 } }] };
    } else if (path === 'ig-3/media') {
      body = { data: [{ id: 'post-3', caption: 'x', media_type: 'IMAGE',
        timestamp: '2026-12-28T14:00:00+0000', like_count: 52, comments_count: 5 }] };
    } else if (path === 'post-3/insights') {
      const metric = parsed.searchParams.get('metric');
      seen.push(metric);
      if (metric === 'profile_visits') {
        body = { data: [{ name: metric, values: [{ value: 41 }] }] };
      } else if (metric === 'follows') {
        body = { data: [{ name: metric, values: [{ value: 6 }] }] };
      } else if (metric === 'profile_activity') {
        body = { data: [{ name: metric, total_value: { breakdowns: [{ results: [
          { dimension_values: ['BIO_LINK_CLICKED'], value: 4 }] }] } }] };
      } else {
        const values = { reach: 232, views: 636, likes: 52, comments: 5,
          shares: 2, saved: 0, total_interactions: 63 };
        body = { data: metric.split(',').map((name) => ({ name, values: [{ value: values[name] }] })) };
      }
    } else if (path === 'ig-3/stories') body = { data: [] };
    else throw new Error(`rota inesperada ${path}`);
    return { ok: true, status: 200, json: async () => body };
  };
  const result = await syncInstagramAsset('ig-3', 'token', fetchFn, new Date('2026-12-29T17:00:00Z'));
  const post = result.posts.find((p) => p.externalId === 'post-3');
  assert.equal(post.postInsights.reach, 232);
  assert.equal(post.postInsights.profileVisits, 41);
  assert.equal(post.postInsights.follows, 6);
  assert.equal(post.postInsights.bioLinkClicks, 4);
  assert.ok(seen.includes('profile_visits') && seen.includes('follows'));
  assert.ok(!seen.some((m) => m.includes(',') && m.includes('profile_visits')));
});

test('bio: variantes profile_activity em sequência, diagnóstico sem token', async () => {
  const attempts = [];
  const fetchFn = async (url) => {
    const parsed = new URL(url);
    const path = parsed.pathname.replace(/^\/v[\d.]+\//, '');
    let body;
    if (path === 'ig-4') body = { followers_count: 209, follows_count: 10, media_count: 5 };
    else if (path === 'ig-4/insights') {
      const metric = parsed.searchParams.get('metric');
      body = { data: [{ name: metric, values: [{ value: 10, end_time: '2026-12-28T07:00:00+0000' }], total_value: { value: 10 } }] };
    } else if (path === 'ig-4/media') {
      body = { data: [{ id: 'post-4', caption: 'x', media_type: 'IMAGE', media_product_type: 'FEED', timestamp: '2026-12-28T14:00:00+0000', like_count: 1, comments_count: 0 }] };
    } else if (path === 'post-4/insights') {
      const metric = parsed.searchParams.get('metric');
      if (metric === 'profile_activity') {
        attempts.push(parsed.search);
        // 1ª variante vazia; metric_type=total_value entrega (caixa baixa).
        body = parsed.searchParams.get('metric_type') === 'total_value'
          ? { data: [{ name: metric, total_value: { breakdowns: [{ results: [{ dimension_values: ['bio_link_clicked'], value: 3 }] }] } }] }
          : { data: [] };
      } else {
        const values = { reach: 100, views: 200, likes: 1, comments: 0, shares: 0, saved: 0, total_interactions: 1, profile_visits: 5, follows: 1 };
        body = { data: metric.split(',').map((name) => ({ name, values: [{ value: values[name] }] })) };
      }
    } else if (path === 'ig-4/stories') body = { data: [] };
    else throw new Error(`rota inesperada ${path}`);
    return { ok: true, status: 200, json: async () => body };
  };
  const result = await syncInstagramAsset('ig-4', 'token-secreto', fetchFn, new Date('2026-12-29T17:00:00Z'));
  assert.equal(result.posts[0].postInsights.bioLinkClicks, 3);
  assert.equal(attempts.length, 2);
  assert.ok(!JSON.stringify(result.unavailable).includes('token-secreto'));
});

test('bio: sem entrega por post, KPI usa total da conta rotulado', () => {
  const caption = encodePostCaption('post', {
    reach: 100, views: 200, likes: 5, comments: 1, shares: 0, saved: 2,
    totalInteractions: 8, profileVisits: 30, follows: 3, bioLinkClicks: null,
  });
  const d = computeDashboard({
    connections: [dashConns[0]],
    posts: [{ id: 'p1', connection_id: 'ig-1', caption, permalink: null, media_type: 'IMAGE', thumbnail_url: null, published_at: '2026-12-27T14:00:00Z', likes: 5, comments: 1, shares: 0 }],
    snapshots: [snap('ig-1', '2026-12-28', { followers: 2164, unavailable: encodeDailyExtra([], { profileLinksTaps: 11 }) })],
    focusClientId: 'all', network: 'all', days: 30, now: dashNow,
  });
  assert.equal(d.bioLinkClicks.value, 11);
  assert.equal(d.bioLinkClicksSource, 'conta');
  assert.equal(d.byAccount[0].bioLinkClicks, 11);
  assert.equal(d.byAccount[0].bioLinkClicksSource, 'conta');
  assert.equal(d.ranking[0].bioLinkClicks, null);
});

/* ---- Audiência só do gestor (Gabriel, 2026-12-29) ---- */
import { parseAudienceBreakdown } from './metaMetrics.ts';

test('audiência: parse demográfico IG (breakdowns) e FB (mapa), rótulos pt-BR', () => {
  const ig = { data: [{ name: 'follower_demographics', total_value: { breakdowns: [{ results: [
    { dimension_values: ['this_month', '25-34'], value: 120 },
    { dimension_values: ['this_month', '18-24'], value: 80 },
  ] }] } }] };
  assert.deepEqual(parseAudienceBreakdown(ig, 'follower_demographics', 'age'), [
    { label: '18-24', value: 80 }, { label: '25-34', value: 120 },
  ]);
  const gender = { data: [{ name: 'follower_demographics', total_value: { breakdowns: [{ results: [
    { dimension_values: ['this_month', 'F'], value: 60 },
    { dimension_values: ['this_month', 'M'], value: 40 },
  ] }] } }] };
  assert.deepEqual(parseAudienceBreakdown(gender, 'follower_demographics', 'gender'), [
    { label: 'Feminino', value: 60 }, { label: 'Masculino', value: 40 },
  ]);
  const country = { data: [{ name: 'follower_demographics', total_value: { breakdowns: [{ results: [
    { dimension_values: ['this_month', 'BR'], value: 190 },
  ] }] } }] };
  assert.equal(parseAudienceBreakdown(country, 'follower_demographics', 'country')[0].label, 'Brasil');
  const fb = { data: [{ name: 'page_follows_city', values: [{ value: {
    'Campo Grande, Mato Grosso do Sul': 90, 'São Paulo, São Paulo': 12,
  } }] }] };
  assert.deepEqual(parseAudienceBreakdown(fb, 'page_follows_city', 'city'), [
    { label: 'Campo Grande, Mato Grosso do Sul', value: 90 },
    { label: 'São Paulo, São Paulo', value: 12 },
  ]);
  assert.deepEqual(parseAudienceBreakdown({ data: [] }, 'follower_demographics', 'age'), []);
});

test('audiência: sync Instagram traz demografia + seguidores x não seguidores', async () => {
  const fetchFn = async (url) => {
    const parsed = new URL(url);
    const path = parsed.pathname.replace(/^\/v[\d.]+\//, '');
    let body;
    if (path === 'ig-aud') body = { followers_count: 500, follows_count: 1, media_count: 1 };
    else if (path === 'ig-aud/insights') {
      const metric = parsed.searchParams.get('metric');
      const breakdown = parsed.searchParams.get('breakdown');
      if (metric === 'follower_demographics' || metric === 'engaged_audience_demographics' || metric === 'reached_audience_demographics') {
        assert.equal(parsed.searchParams.get('period'), 'lifetime');
        assert.equal(parsed.searchParams.get('timeframe'), 'this_month');
        assert.equal(parsed.searchParams.get('metric_type'), 'total_value');
        const values = { age: '25-34', gender: 'F', city: 'Campo Grande', country: 'BR' };
        body = { data: [{ name: metric, total_value: { breakdowns: [{ results: [
          { dimension_values: ['this_month', values[breakdown]], value: 42 },
        ] }] } }] };
      } else if (breakdown === 'follow_type' || breakdown === 'follower_type') {
        // Vigente: reach=follow_type, views=follower_type.
        assert.equal(breakdown, metric === 'reach' ? 'follow_type' : 'follower_type');
        assert.equal(parsed.searchParams.get('period'), 'day');
        assert.equal(parsed.searchParams.get('metric_type'), 'total_value');
        body = { data: [{ name: metric, total_value: { breakdowns: [{ results: [
          { dimension_values: ['FOLLOWER'], value: 70 },
          { dimension_values: ['NON_FOLLOWER'], value: 30 },
        ] }] } }] };
      } else {
        body = { data: [{ name: metric,
          values: [{ value: 10, end_time: '2026-12-28T07:00:00+0000' }],
          total_value: { value: 10 } }] };
      }
    } else if (path === 'ig-aud/media') body = { data: [] };
    else if (path === 'ig-aud/stories') body = { data: [] };
    else throw new Error(`rota inesperada ${path}`);
    return { ok: true, status: 200, json: async () => body };
  };
  const result = await syncInstagramAsset('ig-aud', 'token', fetchFn, new Date('2026-12-29T17:00:00Z'));
  assert.equal(result.audience.followers.age[0].label, '25-34');
  assert.equal(result.audience.followers.gender[0].label, 'Feminino');
  assert.equal(result.audience.followers.country[0].label, 'Brasil');
  assert.equal(result.audience.engaged.city[0].value, 42);
  assert.equal(result.audience.reached.age[0].label, '25-34');
  assert.equal(result.audience.reached.country[0].label, 'Brasil');
  assert.equal(result.audience.followType.reachFollowers, 70);
  assert.equal(result.audience.followType.viewsNonFollowers, 30);
  // Dashboard lê a audiência do marcador do snapshot mais recente.
  const d = computeDashboard({
    connections: [dashConns[0]], posts: [],
    snapshots: [snap('ig-1', '2026-12-29', { followers: 500,
      unavailable: encodeDailyExtra([], { audience: result.audience }) })],
    focusClientId: 'all', network: 'all', days: 30, now: dashNow,
  });
  assert.equal(d.audience[0].audience.followers.age[0].value, 42);
  assert.ok(!d.unavailable.some((i) => i.includes('__DAILY_EXTRA__')));
});

test('audiência: conta pequena sem demografia vira nota honesta, sem inventar', async () => {
  const fetchFn = async (url) => {
    const parsed = new URL(url);
    const path = parsed.pathname.replace(/^\/v[\d.]+\//, '');
    let body;
    if (path === 'ig-small') body = { followers_count: 40, follows_count: 1, media_count: 1 };
    else if (path === 'ig-small/insights') {
      const metric = parsed.searchParams.get('metric');
      body = metric.includes('demographics')
        ? { data: [{ name: metric, total_value: { breakdowns: [{ results: [] }] } }] }
        : { data: [{ name: metric,
            values: [{ value: 5, end_time: '2026-12-28T07:00:00+0000' }],
            total_value: { value: 5 } }] };
    } else if (path === 'ig-small/media') body = { data: [] };
    else if (path === 'ig-small/stories') body = { data: [] };
    else throw new Error(`rota inesperada ${path}`);
    return { ok: true, status: 200, json: async () => body };
  };
  const result = await syncInstagramAsset('ig-small', 'token', fetchFn, new Date('2026-12-29T17:00:00Z'));
  assert.deepEqual(result.audience.followers.age, []);
  assert.ok(result.audience.notes.some((n) => n.includes('menos de 100 seguidores')));
});

test('audiência: dado antigo é irrelevante — só o snapshot mais recente', () => {
  const oldAudience = {
    date: '2026-12-20',
    followers: { age: [{ label: '25-34', value: 42 }], gender: [], city: [], country: [] },
    engaged: { age: [], gender: [], city: [], country: [] },
    followType: null, notes: [],
  };
  const d = computeDashboard({
    connections: [dashConns[0]], posts: [],
    snapshots: [
      snap('ig-1', '2026-12-20', { followers: 500,
        unavailable: encodeDailyExtra([], { audience: oldAudience }) }),
      snap('ig-1', '2026-12-29', { followers: 510,
        unavailable: encodeDailyExtra([], { audience: null }) }),
    ],
    focusClientId: 'all', network: 'all', days: 30, now: dashNow,
  });
  assert.equal(d.audience[0].audience, null);
});

test('audiência do post: variantes isoladas até entregar + diagnóstico sem token', async () => {
  const seen = [];
  const fetchFn = async (url) => {
    const parsed = new URL(url);
    const path = parsed.pathname.replace(/^\/v[\d.]+\//, '');
    let body;
    if (path === 'ig-var') body = { followers_count: 900, follows_count: 1, media_count: 1 };
    else if (path === 'ig-var/insights') {
      const metric = parsed.searchParams.get('metric');
      body = { data: [{ name: metric, values: [{ value: 10, end_time: '2026-12-28T07:00:00+0000' }], total_value: { value: 10 } }] };
    } else if (path === 'ig-var/media') {
      body = { data: [{ id: 'post-var', caption: 'Post variante', media_type: 'IMAGE',
        permalink: 'https://instagram.com/p/y', timestamp: '2026-12-27T14:00:00+0000',
        like_count: 10, comments_count: 1 }] };
    } else if (path === 'post-var/insights') {
      const metric = parsed.searchParams.get('metric');
      const breakdown = parsed.searchParams.get('breakdown');
      const period = parsed.searchParams.get('period');
      const timeframe = parsed.searchParams.get('timeframe');
      seen.push(`${metric}|${breakdown}|${period}|${timeframe}|${parsed.searchParams.get('metric_type')}`);
      if (metric === 'reached_audience_demographics') {
        // Só entrega na variante last_30_days.
        body = timeframe === 'last_30_days'
          ? { data: [{ name: metric, total_value: { breakdowns: [{ results: [
              { dimension_values: ['last_30_days', breakdown === 'age' ? '35-44' : 'F'], value: 50 },
            ] }] } }] }
          : { data: [] };
      } else if (breakdown === 'follow_type' || breakdown === 'follower_type') {
        // Só entrega sem period (variante 3 da sequência).
        body = period === null
          ? { data: [{ name: metric, total_value: { breakdowns: [{ results: [
              { dimension_values: ['FOLLOWER'], value: 60 },
              { dimension_values: ['NON_FOLLOWER'], value: 40 },
            ] }] } }] }
          : { data: [] };
      } else if (metric === 'profile_activity') {
        body = { data: [{ name: metric, total_value: { breakdowns: [{ results: [
          { dimension_values: ['BIO_LINK_CLICKED'], value: 3 }] }] } }] };
      } else {
        const values = { reach: 100, views: 200, likes: 10, comments: 1, shares: 0,
          saved: 2, total_interactions: 13, profile_visits: 20, follows: 2, reposts: 0 };
        body = { data: metric.split(',').map((name) => ({ name, values: [{ value: values[name] }] })) };
      }
    } else if (path === 'ig-var/stories') body = { data: [] };
    else throw new Error(`rota inesperada ${path}`);
    return { ok: true, status: 200, json: async () => body };
  };
  const result = await syncInstagramAsset('ig-var', 'token-secreto', fetchFn, new Date('2026-12-29T17:00:00Z'));
  const post = result.posts[0];
  assert.equal(post.postInsights.audience.v, 3);
  assert.equal(post.postInsights.audience.reachFollowers, 60);
  assert.equal(post.postInsights.audience.viewsNonFollowers, 40);
  assert.equal(post.postInsights.audience.age[0].label, '35-44');
  assert.ok(seen.some((x) => x.startsWith('reach|follow_type|lifetime')));
  assert.ok(seen.some((x) => x.startsWith('views|follower_type|lifetime')));
  assert.ok(seen.some((x) => x.includes('reached_audience_demographics|age|lifetime|last_30_days')));
  assert.ok(!result.unavailable.join(' ').includes('token-secreto'));
});

test('audiência do post: recusa vira diagnóstico com tentativas, sem repetir conta', async () => {
  const fetchFn = async (url) => {
    const parsed = new URL(url);
    const path = parsed.pathname.replace(/^\/v[\d.]+\//, '');
    let body;
    if (path === 'ig-no') body = { followers_count: 900, follows_count: 1, media_count: 1 };
    else if (path === 'ig-no/insights') {
      const metric = parsed.searchParams.get('metric');
      body = { data: [{ name: metric, values: [{ value: 10, end_time: '2026-12-28T07:00:00+0000' }], total_value: { value: 10 } }] };
    } else if (path === 'ig-no/media') {
      body = { data: [{ id: 'post-no', caption: 'Sem audiência mídia', media_type: 'IMAGE',
        timestamp: '2026-12-27T14:00:00+0000', like_count: 5, comments_count: 0 }] };
    } else if (path === 'post-no/insights') {
      const metric = parsed.searchParams.get('metric');
      const breakdown = parsed.searchParams.get('breakdown');
      if (metric === 'reached_audience_demographics' || breakdown) {
        return { ok: false, status: 400, json: async () => ({ error: {
          message: '(#100) breakdown is not supported for this metric', code: 100 } }) };
      }
      if (metric === 'profile_activity') {
        body = { data: [{ name: metric, total_value: { breakdowns: [{ results: [
          { dimension_values: ['BIO_LINK_CLICKED'], value: 1 }] }] } }] };
      } else {
        const values = { reach: 265, views: 698, likes: 56, comments: 5, shares: 2,
          saved: 0, total_interactions: 68, profile_visits: 15, follows: 1, reposts: 5 };
        body = { data: metric.split(',').map((name) => ({ name, values: [{ value: values[name] }] })) };
      }
    } else if (path === 'ig-no/stories') body = { data: [] };
    else throw new Error(`rota inesperada ${path}`);
    return { ok: true, status: 200, json: async () => body };
  };
  const result = await syncInstagramAsset('ig-no', 'token', fetchFn, new Date('2026-12-29T17:00:00Z'));
  const aud = result.posts[0].postInsights.audience;
  assert.equal(aud.v, 3);
  assert.equal(aud.reachFollowers, null);
  assert.deepEqual(aud.age, []);
  const diag = result.unavailable.find((i) => i.startsWith('Audiência por publicação'));
  assert.ok(diag && diag.includes('0 de 1 posts'));
  assert.ok(diag.includes('breakdown=follow_type'));
  assert.ok(diag.includes('reached_audience_demographics'));
  assert.ok(diag.includes('código 100'));
  assert.ok(diag.includes('engaged_audience_demographics'));
  assert.ok(diag.includes('period=day'));
});


test('audiência micro importada do app: roundtrip no caption sem inventar', () => {
  const manual = {
    date: '2026-12-29', followersPct: 34.4, nonFollowersPct: 65.6,
    age: [{ label: '18-24', value: 56.3 }, { label: '25-34', value: 28.1 }],
    gender: [{ label: 'Feminino', value: 60 }], city: [],
    country: [{ label: 'Brasil', value: 98.5 }],
  };
  const encoded = encodePostCaption('legenda', {
    reach: 100, views: 200, likes: 1, comments: 0, shares: 0, saved: 0,
    totalInteractions: 1, profileVisits: null, follows: null,
    bioLinkClicks: null, reposts: null,
    audience: {
      v: 2, reachFollowers: null, reachNonFollowers: null, reachUnknown: null,
      viewsFollowers: null, viewsNonFollowers: null, viewsUnknown: null,
      age: [], gender: [], city: [], country: [], manual,
    },
  });
  const decoded = decodePostCaption(encoded);
  assert.equal(decoded.caption, 'legenda');
  assert.deepEqual(decoded.insights.audience.manual, manual);
});
