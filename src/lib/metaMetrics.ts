import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Métricas Meta (Instagram profissional + Página do Facebook) — só servidor.
 * Token de acesso NUNCA vai pro navegador nem pra log: no banco ele fica
 * criptografado AES-256-GCM com METRICS_ENCRYPTION_KEY (env da Vercel).
 * Métrica que a API não entregar fica null e a tela diz que não veio —
 * nunca inventar número.
 */

// v21.0 sai em 2027-01-21; v25.0 é suportada e já conhece
// /me/assigned_pages e /me/assigned_instagram_accounts.
export const META_GRAPH_VERSION = 'v25.0';
export const META_SCOPES = [
  'pages_show_list',
  'pages_read_engagement',
  'read_insights',
  'instagram_basic',
  'instagram_manage_insights',
].join(',');

export interface MetaEnv {
  appId: string;
  appSecret: string;
  redirectUri: string;
  encryptionKey: string;
  /** Facebook Login for Business: ID da configuração (não é segredo). */
  configId: string | null;
}

export function metaEnvStatus(env: NodeJS.ProcessEnv = process.env): {
  configured: boolean;
  missing: string[];
  redirectUri: string | null;
  configIdPresent: boolean;
} {
  const names = ['META_APP_ID', 'META_APP_SECRET', 'META_REDIRECT_URI', 'METRICS_ENCRYPTION_KEY'] as const;
  const missing = names.filter((n) => !env[n]?.trim());
  return {
    configured: missing.length === 0,
    missing: [...missing],
    redirectUri: env.META_REDIRECT_URI?.trim() || null,
    // META_CONFIG_ID é opcional no código, mas é o que libera escolher
    // portfólio/ativos de cliente no Login for Business.
    configIdPresent: Boolean(env.META_CONFIG_ID?.trim()),
  };
}

export function readMetaEnv(env: NodeJS.ProcessEnv = process.env): MetaEnv | null {
  const status = metaEnvStatus(env);
  if (!status.configured) return null;
  return {
    appId: env.META_APP_ID!.trim(),
    appSecret: env.META_APP_SECRET!.trim(),
    redirectUri: env.META_REDIRECT_URI!.trim(),
    encryptionKey: env.METRICS_ENCRYPTION_KEY!.trim(),
    configId: env.META_CONFIG_ID?.trim() || null,
  };
}

/* ---------------- OAuth: URL + state assinado (anti-CSRF) ---------------- */

function b64url(buf: Buffer): string {
  return buf.toString('base64url');
}

export function signState(payload: { uid: string }, secret: string, now = Date.now()): string {
  const body = b64url(Buffer.from(JSON.stringify({
    uid: payload.uid,
    exp: now + 10 * 60 * 1000,
    nonce: randomBytes(12).toString('hex'),
  }), 'utf8'));
  const sig = b64url(createHmac('sha256', secret).update(body).digest());
  return `${body}.${sig}`;
}

export function verifyState(state: string, secret: string, now = Date.now()): { uid: string } | null {
  const [body, sig] = (state ?? '').split('.');
  if (!body || !sig) return null;
  const expected = createHmac('sha256', secret).update(body).digest();
  let given: Buffer;
  try { given = Buffer.from(sig, 'base64url'); } catch { return null; }
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as { uid?: string; exp?: number };
    if (!parsed.uid || !parsed.exp || parsed.exp < now) return null;
    return { uid: parsed.uid };
  } catch { return null; }
}

export function buildMetaOAuthUrl(env: MetaEnv, state: string): string {
  const url = new URL(`https://www.facebook.com/${META_GRAPH_VERSION}/dialog/oauth`);
  url.searchParams.set('client_id', env.appId);
  url.searchParams.set('redirect_uri', env.redirectUri);
  url.searchParams.set('state', state);
  if (env.configId) {
    // Facebook Login for Business: as permissões/ativos vêm da
    // configuração criada no app. A Meta rejeita `scope` neste fluxo,
    // então ele NÃO é enviado quando há config_id.
    url.searchParams.set('config_id', env.configId);
    url.searchParams.set('override_default_response_type', 'true');
  } else {
    url.searchParams.set('scope', META_SCOPES);
  }
  url.searchParams.set('response_type', 'code');
  // Reautorização explícita: o menuzinho de permissões aparece de novo
  // pra ele conferir/ajustar o que está liberando.
  url.searchParams.set('auth_type', 'rerequest');
  return url.toString();
}

/* ---------------- Criptografia AES-256-GCM ---------------- */

function keyBytes(raw: string): Buffer {
  const trimmed = raw.trim();
  // Aceita base64 de 32 bytes (openssl rand -base64 32), hex de 64 chars
  // ou qualquer frase forte (derivada via SHA-256).
  try {
    const fromB64 = Buffer.from(trimmed, 'base64');
    if (fromB64.length === 32 && fromB64.toString('base64').replace(/=+$/, '') === trimmed.replace(/=+$/, '')) {
      return fromB64;
    }
  } catch { /* segue pra derivação */ }
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) return Buffer.from(trimmed, 'hex');
  return createHash('sha256').update(trimmed).digest();
}

export function encryptSecret(plain: string, keyRaw: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyBytes(keyRaw), iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ['v1', b64url(iv), b64url(tag), b64url(data)].join('.');
}

export function decryptSecret(blob: string, keyRaw: string): string | null {
  const [version, iv, tag, data] = (blob ?? '').split('.');
  if (version !== 'v1' || !iv || !tag || !data) return null;
  try {
    const decipher = createDecipheriv('aes-256-gcm', keyBytes(keyRaw), Buffer.from(iv, 'base64url'));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([
      decipher.update(Buffer.from(data, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  } catch { return null; }
}

/* ---------------- Graph API (fetch injetável pra teste) ---------------- */

export type FetchFn = (url: string) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

const defaultFetch: FetchFn = async (url) => {
  const res = await fetch(url, { cache: 'no-store' });
  return { ok: res.ok, status: res.status, json: () => res.json() };
};

export class MetaApiError extends Error {
  code: number | null;
  constructor(message: string, code: number | null) {
    super(message);
    this.code = code;
  }
}

function graphUrl(path: string, params: Record<string, string>): string {
  const url = new URL(`https://graph.facebook.com/${META_GRAPH_VERSION}/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return url.toString();
}

async function graphGet<T>(path: string, params: Record<string, string>, fetchFn: FetchFn): Promise<T> {
  const res = await fetchFn(graphUrl(path, params));
  const body = (await res.json().catch(() => null)) as
    | { error?: { message?: string; code?: number } } & Record<string, unknown>
    | null;
  if (!res.ok || body?.error) {
    // Mensagem da Meta sem token/URL: só o texto do erro e o código.
    throw new MetaApiError(body?.error?.message ?? `Graph API respondeu ${res.status}.`, body?.error?.code ?? null);
  }
  return body as T;
}

/** Erro de permissão vira orientação honesta, sem culpar o usuário. */
export function friendlyMetaError(err: unknown): string {
  if (err instanceof MetaApiError) {
    if (err.code === 190) return 'A autorização da Meta expirou ou foi revogada. Reconecte a conta em Métricas → Conectar contas.';
    if (err.code === 200 || err.code === 10 || /permission/i.test(err.message)) {
      return `A Meta não liberou esta métrica com as permissões atuais (${err.message}). Confira as permissões do app e reconecte.`;
    }
    if (err.code === 100) return `A Meta recusou a métrica pedida (${err.message}). Ela pode não existir pra este tipo de conta.`;
    return `A Meta respondeu com erro: ${err.message}`;
  }
  return 'Não consegui falar com a Meta agora. Tente sincronizar de novo em instantes.';
}

export async function exchangeCodeForLongLivedToken(
  env: MetaEnv, code: string, fetchFn: FetchFn = defaultFetch,
): Promise<{ accessToken: string; expiresIn: number | null }> {
  const first = await graphGet<{ access_token: string; expires_in?: number }>('oauth/access_token', {
    client_id: env.appId,
    client_secret: env.appSecret,
    redirect_uri: env.redirectUri,
    code,
  }, fetchFn);
  if (env.configId) {
    // Login for Business: o code já devolve o token da configuração
    // (usuário do sistema/integração empresarial, expiração escolhida
    // na configuração — no teste real, Nunca). Passar esse token por
    // fb_exchange_token pode falhar e derrubar o callback inteiro,
    // então ele é usado direto, sem segunda troca.
    return { accessToken: first.access_token, expiresIn: first.expires_in ?? null };
  }
  // Login clássico: troca o token curto por um de longa duração.
  const long = await graphGet<{ access_token: string; expires_in?: number }>('oauth/access_token', {
    grant_type: 'fb_exchange_token',
    client_id: env.appId,
    client_secret: env.appSecret,
    fb_exchange_token: first.access_token,
  }, fetchFn);
  return { accessToken: long.access_token, expiresIn: long.expires_in ?? null };
}

export interface MetaAsset {
  assetType: 'instagram' | 'facebook_page';
  assetId: string;
  assetName: string;
  assetHandle: string | null;
  pageId: string | null;
  /** Token da Página (serve pra Página e pro Instagram ligado a ela). */
  pageAccessToken: string;
  followers: number | null;
}

interface AccountsResponse {
  data?: Array<{
    id: string;
    name?: string;
    access_token?: string;
    followers_count?: number;
    fan_count?: number;
    instagram_business_account?: {
      id: string;
      username?: string;
      name?: string;
      followers_count?: number;
    };
  }>;
}

export function parseAccounts(body: AccountsResponse): MetaAsset[] {
  const assets: MetaAsset[] = [];
  for (const page of body.data ?? []) {
    if (!page.id || !page.access_token) continue;
    assets.push({
      assetType: 'facebook_page',
      assetId: page.id,
      assetName: page.name ?? 'Página do Facebook',
      assetHandle: null,
      pageId: page.id,
      pageAccessToken: page.access_token,
      followers: page.followers_count ?? page.fan_count ?? null,
    });
    const ig = page.instagram_business_account;
    if (ig?.id) {
      assets.push({
        assetType: 'instagram',
        assetId: ig.id,
        assetName: ig.name ?? ig.username ?? 'Instagram',
        assetHandle: ig.username ? `@${ig.username}` : null,
        pageId: page.id,
        pageAccessToken: page.access_token,
        followers: ig.followers_count ?? null,
      });
    }
  }
  return assets;
}

interface AssignedInstagramResponse {
  data?: Array<{
    id: string;
    username?: string;
    name?: string;
    followers_count?: number;
    media_count?: number;
  }>;
}

/**
 * Páginas atribuídas ao token empresarial (portfólio do cliente).
 * Se a Página trouxer token próprio, ele manda; se não trouxer, guarda
 * o token recebido — as chamadas de insights/posts tentam com ele e a
 * Meta decide o que entrega (nada é inventado).
 */
export function parseAssignedPages(body: AccountsResponse, fallbackToken: string): MetaAsset[] {
  const assets: MetaAsset[] = [];
  for (const page of body.data ?? []) {
    if (!page.id) continue;
    const token = page.access_token || fallbackToken;
    assets.push({
      assetType: 'facebook_page',
      assetId: page.id,
      assetName: page.name ?? 'Página do Facebook',
      assetHandle: null,
      pageId: page.id,
      pageAccessToken: token,
      followers: page.followers_count ?? page.fan_count ?? null,
    });
    const ig = page.instagram_business_account;
    if (ig?.id) {
      assets.push({
        assetType: 'instagram',
        assetId: ig.id,
        assetName: ig.name ?? ig.username ?? 'Instagram',
        assetHandle: ig.username ? `@${ig.username}` : null,
        pageId: page.id,
        pageAccessToken: token,
        followers: ig.followers_count ?? null,
      });
    }
  }
  return assets;
}

/** Instagrams atribuídos ao token empresarial, direto pelo id. */
export function parseAssignedInstagramAccounts(
  body: AssignedInstagramResponse, fallbackToken: string,
): MetaAsset[] {
  const assets: MetaAsset[] = [];
  for (const ig of body.data ?? []) {
    if (!ig.id) continue;
    assets.push({
      assetType: 'instagram',
      assetId: ig.id,
      assetName: ig.name ?? ig.username ?? 'Instagram',
      assetHandle: ig.username ? `@${ig.username}` : null,
      pageId: null,
      pageAccessToken: fallbackToken,
      followers: ig.followers_count ?? null,
    });
  }
  return assets;
}

/** Deduplica por tipo+id, preferindo token próprio de Página. */
export function dedupeMetaAssets(assets: MetaAsset[], fallbackToken: string): MetaAsset[] {
  const byKey = new Map<string, MetaAsset>();
  for (const asset of assets) {
    const key = `${asset.assetType}:${asset.assetId}`;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, asset);
      continue;
    }
    const existingIsFallback = existing.pageAccessToken === fallbackToken;
    const incomingIsFallback = asset.pageAccessToken === fallbackToken;
    if (existingIsFallback && !incomingIsFallback) {
      byKey.set(key, {
        ...asset,
        assetName: asset.assetName || existing.assetName,
        assetHandle: asset.assetHandle ?? existing.assetHandle,
        pageId: asset.pageId ?? existing.pageId,
        followers: asset.followers ?? existing.followers,
      });
    } else {
      byKey.set(key, {
        ...existing,
        assetHandle: existing.assetHandle ?? asset.assetHandle,
        pageId: existing.pageId ?? asset.pageId,
        followers: existing.followers ?? asset.followers,
      });
    }
  }
  return [...byKey.values()];
}

/**
 * GET tolerante a campo recusado: tenta os campos ricos e, se a Meta
 * recusar, cai pra conjuntos menores antes de desistir do endpoint.
 */
async function graphGetWithFieldFallbacks<T>(
  path: string,
  fieldSets: string[],
  token: string,
  fetchFn: FetchFn,
): Promise<T> {
  let lastError: unknown = null;
  for (const fields of fieldSets) {
    try {
      return await graphGet<T>(path, {
        fields,
        ...(path.startsWith('me/') ? { limit: '100' } : {}),
        access_token: token,
      }, fetchFn);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
}

export async function listAuthorizedAssets(
  userToken: string, fetchFn: FetchFn = defaultFetch,
): Promise<MetaAsset[]> {
  // Três fontes, cada uma tolerante: login clássico (/me/accounts) e
  // token de integração empresarial (/me/assigned_*), que é onde moram
  // os ativos dos portfólios dos clientes. Endpoint recusado não
  // derruba os demais; só falha tudo se nenhuma fonte responder.
  const sources: Array<Promise<MetaAsset[]>> = [
    graphGetWithFieldFallbacks<AccountsResponse>('me/accounts', [
      'id,name,access_token,followers_count,fan_count,instagram_business_account{id,username,name,followers_count}',
      'id,name,access_token',
      'id,name',
    ], userToken, fetchFn).then((body) => parseAssignedPages(body, userToken)),
    graphGetWithFieldFallbacks<AccountsResponse>('me/assigned_pages', [
      'id,name,access_token,followers_count,fan_count,instagram_business_account{id,username,name,followers_count}',
      'id,name,access_token,followers_count,fan_count',
      'id,name',
      'id',
    ], userToken, fetchFn).then((body) => parseAssignedPages(body, userToken)),
    graphGetWithFieldFallbacks<AssignedInstagramResponse>('me/assigned_instagram_accounts', [
      'id,username,name,followers_count,media_count',
      'id,username,name',
      'id,username',
      'id',
    ], userToken, fetchFn).then((body) => parseAssignedInstagramAccounts(body, userToken)),
  ];

  const settled = await Promise.allSettled(sources);
  const assets: MetaAsset[] = [];
  let firstError: unknown = null;
  for (const result of settled) {
    if (result.status === 'fulfilled') assets.push(...result.value);
    else if (firstError === null) firstError = result.reason;
  }
  if (assets.length === 0 && firstError !== null
    && settled.every((result) => result.status === 'rejected')) {
    throw firstError;
  }

  const deduped = dedupeMetaAssets(assets, userToken);

  // Instagram atribuído sem nome/@/seguidores: busca o detalhe pelo id
  // (a sincronização de insights também é pelo id). Falha aqui não
  // derruba o ativo — ele entra com o que já veio.
  for (const asset of deduped) {
    if (asset.assetType !== 'instagram') continue;
    if (asset.pageId && asset.assetHandle && asset.followers !== null) continue;
    try {
      const detail = await graphGetWithFieldFallbacks<{
        username?: string; name?: string; followers_count?: number; media_count?: number;
      }>(asset.assetId, [
        'id,username,name,followers_count,media_count',
        'id,username,name',
        'id,username',
      ], asset.pageAccessToken, fetchFn);
      if (detail.username) asset.assetHandle = `@${detail.username}`;
      if (detail.name) asset.assetName = detail.name;
      else if (detail.username && asset.assetName === 'Instagram') asset.assetName = detail.username;
      if (detail.followers_count !== undefined) asset.followers = detail.followers_count;
    } catch { /* mantém o ativo como veio */ }
  }

  return deduped;
}

/* ---------------- Insights: série diária tolerante a métrica ausente ---------------- */

export interface DailyPoint { date: string; value: number }

interface InsightsResponse {
  data?: Array<{
    name: string;
    values?: Array<{ value?: number | Record<string, number>; end_time?: string }>;
  }>;
}

export function parseInsightsSeries(body: InsightsResponse): Record<string, DailyPoint[]> {
  const out: Record<string, DailyPoint[]> = {};
  for (const metric of body.data ?? []) {
    const points: DailyPoint[] = [];
    for (const v of metric.values ?? []) {
      if (typeof v.value !== 'number' || !v.end_time) continue;
      // end_time é o fim do dia medido; a data do ponto é o dia anterior
      // em UTC na prática da Meta — usa a data ISO como veio, sem inventar.
      points.push({ date: v.end_time.slice(0, 10), value: v.value });
    }
    out[metric.name] = points;
  }
  return out;
}

export interface AssetSyncResult {
  followers: number | null;
  following: number | null;
  postsCount: number | null;
  /** date -> métricas do dia (só o que a API entregou). */
  daily: Record<string, { reach?: number; views?: number; engagement?: number }>;
  posts: SyncedPost[];
  /** Métricas que a API não entregou, com o motivo honesto. */
  unavailable: string[];
}

export interface SyncedPost {
  externalId: string;
  caption: string | null;
  permalink: string | null;
  mediaType: string | null;
  thumbnailUrl: string | null;
  publishedAt: string | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
}

function mergeSeries(
  daily: AssetSyncResult['daily'],
  series: DailyPoint[] | undefined,
  field: 'reach' | 'views' | 'engagement',
) {
  for (const point of series ?? []) {
    daily[point.date] = { ...daily[point.date], [field]: point.value };
  }
}

async function insightsTolerant(
  path: string,
  metrics: string[],
  token: string,
  since: number,
  until: number,
  fetchFn: FetchFn,
  unavailable: string[],
): Promise<Record<string, DailyPoint[]>> {
  const merged: Record<string, DailyPoint[]> = {};
  // Uma métrica por chamada: se a Meta recusar uma (permissão/tipo de
  // conta), as outras continuam — e a recusada entra em unavailable.
  for (const metric of metrics) {
    try {
      const body = await graphGet<InsightsResponse>(path, {
        metric,
        period: 'day',
        since: String(since),
        until: String(until),
        access_token: token,
      }, fetchFn);
      Object.assign(merged, parseInsightsSeries(body));
    } catch (err) {
      unavailable.push(`${metric}: ${friendlyMetaError(err)}`);
    }
  }
  return merged;
}

export async function syncInstagramAsset(
  assetId: string, token: string, fetchFn: FetchFn = defaultFetch, now = new Date(),
): Promise<AssetSyncResult> {
  const unavailable: string[] = [];
  const profile = await graphGet<{
    followers_count?: number; follows_count?: number; media_count?: number;
  }>(assetId, { fields: 'followers_count,follows_count,media_count', access_token: token }, fetchFn);

  const until = Math.floor(now.getTime() / 1000);
  const since = until - 30 * 24 * 3600;
  const series = await insightsTolerant(
    `${assetId}/insights`,
    ['reach', 'views', 'total_interactions'],
    token, since, until, fetchFn, unavailable,
  );
  const daily: AssetSyncResult['daily'] = {};
  mergeSeries(daily, series.reach, 'reach');
  mergeSeries(daily, series.views, 'views');
  mergeSeries(daily, series.total_interactions, 'engagement');

  const posts: SyncedPost[] = [];
  try {
    const media = await graphGet<{
      data?: Array<{
        id: string; caption?: string; media_type?: string; permalink?: string;
        timestamp?: string; like_count?: number; comments_count?: number;
        thumbnail_url?: string; media_url?: string;
      }>;
    }>(`${assetId}/media`, {
      fields: 'id,caption,media_type,permalink,timestamp,like_count,comments_count,thumbnail_url,media_url',
      limit: '12',
      access_token: token,
    }, fetchFn);
    for (const m of media.data ?? []) {
      posts.push({
        externalId: m.id,
        caption: m.caption?.slice(0, 500) ?? null,
        permalink: m.permalink ?? null,
        mediaType: m.media_type ?? null,
        thumbnailUrl: m.thumbnail_url ?? m.media_url ?? null,
        publishedAt: m.timestamp ?? null,
        likes: m.like_count ?? null,
        comments: m.comments_count ?? null,
        shares: null,
      });
    }
  } catch (err) {
    unavailable.push(`posts recentes: ${friendlyMetaError(err)}`);
  }

  return {
    followers: profile.followers_count ?? null,
    following: profile.follows_count ?? null,
    postsCount: profile.media_count ?? null,
    daily,
    posts,
    unavailable,
  };
}

export async function syncFacebookPageAsset(
  assetId: string, token: string, fetchFn: FetchFn = defaultFetch, now = new Date(),
): Promise<AssetSyncResult> {
  const unavailable: string[] = [];
  const profile = await graphGet<{ followers_count?: number; fan_count?: number }>(
    assetId, { fields: 'followers_count,fan_count', access_token: token }, fetchFn,
  );
  const until = Math.floor(now.getTime() / 1000);
  const since = until - 30 * 24 * 3600;
  const series = await insightsTolerant(
    `${assetId}/insights`,
    ['page_impressions_unique', 'page_impressions', 'page_post_engagements'],
    token, since, until, fetchFn, unavailable,
  );
  const daily: AssetSyncResult['daily'] = {};
  mergeSeries(daily, series.page_impressions_unique, 'reach');
  mergeSeries(daily, series.page_impressions, 'views');
  mergeSeries(daily, series.page_post_engagements, 'engagement');

  const posts: SyncedPost[] = [];
  try {
    const feed = await graphGet<{
      data?: Array<{
        id: string; message?: string; created_time?: string; permalink_url?: string;
        shares?: { count?: number };
        reactions?: { summary?: { total_count?: number } };
        comments?: { summary?: { total_count?: number } };
        full_picture?: string;
      }>;
    }>(`${assetId}/posts`, {
      fields: 'id,message,created_time,permalink_url,full_picture,shares,reactions.summary(true),comments.summary(true)',
      limit: '12',
      access_token: token,
    }, fetchFn);
    for (const p of feed.data ?? []) {
      posts.push({
        externalId: p.id,
        caption: p.message?.slice(0, 500) ?? null,
        permalink: p.permalink_url ?? null,
        mediaType: 'POST',
        thumbnailUrl: p.full_picture ?? null,
        publishedAt: p.created_time ?? null,
        likes: p.reactions?.summary?.total_count ?? null,
        comments: p.comments?.summary?.total_count ?? null,
        shares: p.shares?.count ?? null,
      });
    }
  } catch (err) {
    unavailable.push(`posts recentes: ${friendlyMetaError(err)}`);
  }

  return {
    followers: profile.followers_count ?? profile.fan_count ?? null,
    following: null,
    postsCount: null,
    daily,
    posts,
    unavailable,
  };
}


/* ------------- Erro do OAuth guardado pra tela (banner) ------------- */

export const META_ERROR_STORAGE_KEY = 'ecossistema-meta-error';

/**
 * Guarda o erro da volta do OAuth antes do redirect e lê/limpa uma
 * única vez na tela: sobrevive a remontagem/StrictMode sem duplicar
 * (a segunda leitura já encontra a chave removida).
 */
export function storeMetaOAuthError(
  storage: Pick<Storage, 'setItem'>, message: string,
): void {
  try { storage.setItem(META_ERROR_STORAGE_KEY, message); } catch { /* sem storage */ }
}

export function takeMetaOAuthError(
  storage: Pick<Storage, 'getItem' | 'removeItem'>,
): string {
  try {
    const message = storage.getItem(META_ERROR_STORAGE_KEY) ?? '';
    if (message) storage.removeItem(META_ERROR_STORAGE_KEY);
    return message;
  } catch { return ''; }
}
