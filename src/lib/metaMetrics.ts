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
  subcode: number | null;
  status: number | null;
  constructor(message: string, code: number | null, subcode: number | null = null, status: number | null = null) {
    super(message);
    this.code = code;
    this.subcode = subcode;
    this.status = status;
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
    | { error?: { message?: string; code?: number; error_subcode?: number } } & Record<string, unknown>
    | null;
  if (!res.ok || body?.error) {
    // Mensagem da Meta sem token/URL: só o texto do erro e os códigos.
    throw new MetaApiError(
      body?.error?.message ?? `Graph API respondeu ${res.status}.`,
      body?.error?.code ?? null,
      body?.error?.error_subcode ?? null,
      res.status,
    );
  }
  return body as T;
}

/** Erro de permissão vira orientação honesta, sem culpar o usuário. */
export function friendlyMetaError(err: unknown): string {
  if (err instanceof MetaApiError) {
    // Mensagem da Meta vem com URLs de documentação — nunca despejar
    // na tela; o resumo em português é o que o gestor precisa.
    const clean = err.message.replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim();
    if (err.code === 190) return 'A autorização da Meta expirou ou foi revogada. Reconecte a conta em Clientes → Contas conectadas.';
    if (/pages_read_user_content/.test(err.message)) {
      return 'A Meta não liberou a leitura dos posts recentes da Página com as permissões atuais (falta pages_read_user_content). Isso é da Página do Facebook, não dos insights do Instagram.';
    }
    if (err.code === 200 || err.code === 10 || /permission/i.test(err.message)) {
      return `A Meta não liberou esta métrica com as permissões atuais (${clean}). Confira as permissões do app e reconecte.`;
    }
    if (err.code === 100) return `A Meta recusou a métrica pedida (${clean}). Ela pode não existir pra este tipo de conta.`;
    return `A Meta respondeu com erro: ${clean}`;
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
    total_value?: {
      value?: number;
      breakdowns?: Array<{ results?: Array<{ dimension_values?: string[]; value?: number }> }>;
    };
  }>;
}

/** Rótulo curto em português de cada métrica, pra tela não despejar erro cru. */
export const META_METRIC_LABELS: Record<string, string> = {
  reach: 'Alcance',
  views: 'Visualizações',
  total_interactions: 'Interações',
  profile_links_taps: 'Toques nos links do perfil',
  profile_views: 'Visitas ao perfil (conta)',
  profile_visits: 'Visitas ao perfil por publicação',
  follows: 'Novos seguidores por publicação',
  profile_activity: 'Toques no link da bio por publicação',
  follower_count: 'Histórico de seguidores',
  page_fans: 'Seguidores',
  page_total_media_view_unique: 'Alcance',
  page_media_view: 'Visualizações',
  page_views_total: 'Visualizações da Página',
  page_post_engagements: 'Engajamento',
  page_follows: 'Seguidores',
  page_impressions_unique: 'Alcance',
  page_impressions: 'Visualizações',
  'posts recentes': 'Posts recentes',
  saved: 'Salvamentos por publicação',
  post_total_media_view_unique: 'Alcance por publicação',
  post_media_view: 'Visualizações por publicação',
};

/**
 * Resume um item de unavailable (novo ou antigo, com erro cru da Meta)
 * numa frase curta. O detalhe técnico continua no item original, que a
 * tela mostra só no title/tooltip.
 */
export function summarizeUnavailable(item: string): string {
  const clean = item.split(' — detalhe:')[0];
  const metric = clean.split(':')[0]?.trim() ?? '';
  const label = META_METRIC_LABELS[metric];
  if (label) return `${label}: a Meta não entregou nesta conta`;
  if (/não entregou nesta conta/.test(clean)) return clean;
  return clean.length > 90 ? `${clean.slice(0, 90)}…` : clean;
}

/** Filtro do dashboard: Cliente em foco × rede, recortando tudo junto. */
export function filterMetaConnections<T extends { client_id: string | null; asset_type: string }>(
  connections: T[], focusClientId: string, network: string,
): T[] {
  return connections.filter((c) =>
    (focusClientId === 'all' || c.client_id === focusClientId)
    && (network === 'all' || c.asset_type === network));
}

/** Parse de metric_type=total_value: um número agregado por métrica. */
export function parseInsightsTotal(body: InsightsResponse): Record<string, number> {
  const out: Record<string, number> = {};
  for (const metric of body.data ?? []) {
    if (typeof metric.total_value?.value === 'number') {
      out[metric.name] = metric.total_value.value;
    }
  }
  return out;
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
  daily: Record<string, {
    reach?: number; views?: number; engagement?: number; followers?: number;
    profileVisits?: number; newFollowers?: number; profileLinksTaps?: number; reposts?: number;
  }>;
  posts: SyncedPost[];
  /** Audiência da conta (só gestor; nunca portal/PDF do cliente). */
  audience?: AudienceData | null;
  /** Métricas que a API não entregou, com o motivo honesto. */
  unavailable: string[];
}

/** Uma fatia de audiência entregue pela Meta (rótulo já em português). */
export interface AudienceSlice { label: string; value: number }
export interface AudienceBreakdowns {
  age: AudienceSlice[];
  gender: AudienceSlice[];
  city: AudienceSlice[];
  country: AudienceSlice[];
}
/**
 * Audiência (Gabriel, 2026-12-29 — focada no interno/gestor, fora do
 * portal e do PDF do cliente): Instagram entrega idade, gênero,
 * cidade e país de seguidores e de quem engajou (top 45 da Meta;
 * conta com menos de 100 seguidores/engajamentos pode vir vazia) e
 * alcance/visualizações de seguidores x não seguidores (follow_type,
 * últimos 30 dias). Facebook Página: a Meta removeu idade/gênero em
 * 2025 — só seguidores por cidade e país (page_follows_city/country).
 * O que não vier fica vazio com o motivo em `notes`, nunca inventado.
 */
export interface AudienceData {
  /** Dia da leitura (YYYY-MM-DD). */
  date: string;
  followers: AudienceBreakdowns;
  engaged: AudienceBreakdowns;
  /** Quem visualizou/foi alcançado pelo conteúdo da conta (30 dias,
   * reached_audience_demographics — Gabriel, 29/12 print Audience). */
  reached?: AudienceBreakdowns;
  /** Seguidores x não seguidores (Instagram, últimos 30 dias). */
  followType: {
    reachFollowers: number | null;
    reachNonFollowers: number | null;
    reachUnknown: number | null;
    viewsFollowers: number | null;
    viewsNonFollowers: number | null;
    viewsUnknown: number | null;
  } | null;
  /** Motivos concretos do que a Meta não entregou (sem token). */
  notes: string[];
}
export const emptyAudienceBreakdowns = (): AudienceBreakdowns => ({
  age: [], gender: [], city: [], country: [],
});

/** Extras diários da conta guardados sem SQL novo: marcador no jsonb
 * unavailable do snapshot; tela decodifica/filtra, SQL do portal expõe. */
export interface DailyExtra {
  profileVisits?: number; newFollowers?: number; profileLinksTaps?: number; reposts?: number;
  /** Audiência da conta, só no snapshot do dia da leitura (gestor). */
  audience?: AudienceData | null;
}
export const DAILY_EXTRA_MARKER = '__DAILY_EXTRA__';
export const DAILY_EXTRA_VERSION = 7;
export function encodeDailyExtra(unavailable: string[], extra: DailyExtra): string[] {
  const clean = unavailable.filter((i) => !i.startsWith(DAILY_EXTRA_MARKER));
  // Marcador SEMPRE gravado (com versão), mesmo se a Meta recusou os
  // três extras: é assim que a tela sabe que o sync novo já rodou e
  // não fica ressincronizando a cada abertura (West, 2026-12-29).
  return [...clean, DAILY_EXTRA_MARKER + JSON.stringify({ v: DAILY_EXTRA_VERSION, ...extra })];
}
export function decodeDailyExtra(unavailable: string[] | null | undefined): {
  extra: DailyExtra; clean: string[];
} {
  const list = unavailable ?? [];
  const item = list.find((i) => i.startsWith(DAILY_EXTRA_MARKER));
  let extra: DailyExtra = {};
  if (item) {
    try {
      const parsed = JSON.parse(item.slice(DAILY_EXTRA_MARKER.length)) as DailyExtra;
      extra = {
        profileVisits: typeof parsed.profileVisits === 'number' ? parsed.profileVisits : undefined,
        newFollowers: typeof parsed.newFollowers === 'number' ? parsed.newFollowers : undefined,
        profileLinksTaps: typeof parsed.profileLinksTaps === 'number' ? parsed.profileLinksTaps : undefined,
        reposts: typeof parsed.reposts === 'number' ? parsed.reposts : undefined,
        audience: parsed.audience && typeof parsed.audience === 'object'
          ? parsed.audience : undefined,
      };
    } catch { extra = {}; }
  }
  return { extra, clean: list.filter((i) => !i.startsWith(DAILY_EXTRA_MARKER)) };
}

export interface StoryInsights {
  reach: number | null;
  views: number | null;
  replies: number | null;
  tapsForward: number | null;
  tapsBack: number | null;
  exits: number | null;
  profileVisits: number | null;
  follows: number | null;
}

/**
 * Insights de Story guardados na tabela metrics_posts sem SQL novo:
 * media_type='STORY' e o JSON dos insights no caption com marcador.
 * A tela decodifica; ranking de posts ignora STORY.
 */
export const STORY_INSIGHTS_PREFIX = '__STORY_INSIGHTS__';
export function encodeStoryInsights(insights: StoryInsights): string {
  return STORY_INSIGHTS_PREFIX + JSON.stringify(insights);
}
export function decodeStoryInsights(caption: string | null): StoryInsights | null {
  if (!caption?.startsWith(STORY_INSIGHTS_PREFIX)) return null;
  try {
    const parsed = JSON.parse(caption.slice(STORY_INSIGHTS_PREFIX.length)) as StoryInsights;
    return {
      reach: parsed.reach ?? null, views: parsed.views ?? null,
      replies: parsed.replies ?? null, tapsForward: parsed.tapsForward ?? null,
      tapsBack: parsed.tapsBack ?? null, exits: parsed.exits ?? null,
      profileVisits: parsed.profileVisits ?? null, follows: parsed.follows ?? null,
    };
  } catch { return null; }
}

/** Audiência de UMA publicação (Gabriel, 29/12 — modo Audiência só
 * no interno): seguidores x não seguidores de alcance/visualizações
 * e demografia de quem foi alcançado, do que a Meta entregar por
 * mídia; vazio/null honesto quando não entregar. */
/** Audiência micro do post importada do app (Post insights > Audience):
 * a API oficial não entrega idade/gênero/país por mídia; Gabriel cola os
 * % do print e ficam rotulados como importados, nunca inventados. */
export interface ManualPostAudience {
  date: string;
  followersPct: number | null;
  nonFollowersPct: number | null;
  age: AudienceSlice[];
  gender: AudienceSlice[];
  city: AudienceSlice[];
  country: AudienceSlice[];
}
export interface PostAudience {
  /** Versão da leitura de audiência do post (backfill forçado). */
  v?: number;
  reachFollowers: number | null;
  reachNonFollowers: number | null;
  reachUnknown: number | null;
  viewsFollowers: number | null;
  viewsNonFollowers: number | null;
  viewsUnknown: number | null;
  age: AudienceSlice[];
  gender: AudienceSlice[];
  city: AudienceSlice[];
  country: AudienceSlice[];
  manual?: ManualPostAudience | null;
}
export interface PostInsights {
  reach: number | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saved: number | null;
  totalInteractions: number | null;
  profileVisits: number | null;
  follows: number | null;
  bioLinkClicks: number | null;
  reposts: number | null;
  audience?: PostAudience | null;
}

/**
 * Insights por publicação guardados sem SQL novo: JSON com marcador no
 * fim do caption de metrics_posts (mesmo padrão dos Stories). A tela
 * decodifica e mostra a legenda limpa; post antigo sem marcador segue
 * valendo só com curtidas/comentários/compartilhamentos.
 */
export const POST_INSIGHTS_MARKER = '\n__POST_INSIGHTS__';
export function encodePostCaption(caption: string | null, insights?: PostInsights): string | null {
  if (!insights) return caption;
  return `${caption ?? ''}${POST_INSIGHTS_MARKER}${JSON.stringify(insights)}`;
}
export function decodePostCaption(caption: string | null): {
  caption: string | null; insights: PostInsights | null;
} {
  if (!caption) return { caption, insights: null };
  const idx = caption.indexOf(POST_INSIGHTS_MARKER);
  if (idx < 0) return { caption, insights: null };
  try {
    const parsed = JSON.parse(caption.slice(idx + POST_INSIGHTS_MARKER.length)) as PostInsights;
    return {
      caption: caption.slice(0, idx) || null,
      insights: {
        reach: parsed.reach ?? null, views: parsed.views ?? null,
        likes: parsed.likes ?? null, comments: parsed.comments ?? null,
        shares: parsed.shares ?? null, saved: parsed.saved ?? null,
        totalInteractions: parsed.totalInteractions ?? null,
        profileVisits: parsed.profileVisits ?? null,
        follows: parsed.follows ?? null,
        bioLinkClicks: parsed.bioLinkClicks ?? null,
        reposts: parsed.reposts ?? null,
        audience: parsed.audience && typeof parsed.audience === 'object'
          ? parsed.audience : null,
      },
    };
  } catch { return { caption, insights: null }; }
}

export interface SyncedPost {
  externalId: string;
  caption: string | null;
  permalink: string | null;
  mediaType: string | null;
  mediaProductType?: string | null;
  thumbnailUrl: string | null;
  publishedAt: string | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  /** Só pra Story (media_type='STORY'). */
  storyInsights?: StoryInsights;
  /** Insights da publicação (reach/views/saved/total...), quando entregues. */
  postInsights?: PostInsights;
}

function mergeSeries(
  daily: AssetSyncResult['daily'],
  series: DailyPoint[] | undefined,
  field: 'reach' | 'views' | 'engagement' | 'followers'
    | 'profileVisits' | 'newFollowers' | 'profileLinksTaps' | 'reposts',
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
  metricType?: 'time_series' | 'total_value',
): Promise<Record<string, DailyPoint[]>> {
  const merged: Record<string, DailyPoint[]> = {};
  // Uma métrica por chamada: se a Meta recusar uma (permissão/tipo de
  // conta), as outras continuam — e a recusada entra em unavailable
  // resumida, com o detalhe técnico guardado depois do separador.
  for (const metric of metrics) {
    try {
      const params: Record<string, string> = {
        metric,
        period: 'day',
        since: String(since),
        until: String(until),
        access_token: token,
      };
      if (metricType) params.metric_type = metricType;
      const body = await graphGet<InsightsResponse>(path, params, fetchFn);
      Object.assign(merged, parseInsightsSeries(body));
    } catch (err) {
      unavailable.push(
        `${summarizeUnavailable(`${metric}:`)} — detalhe: ${friendlyMetaError(err)}`,
      );
    }
  }
  return merged;
}

/**
 * Métricas do Instagram que só existem como total_value (views,
 * total_interactions): um total por dia, janela de 1 dia por chamada,
 * concorrência limitada. Dia recusado não derruba os outros; a métrica
 * só entra em unavailable se nenhum dia vier.
 */
async function insightsTotalValueDaily(
  path: string,
  metric: string,
  token: string,
  days: number,
  fetchFn: FetchFn,
  unavailable: string[],
  now: Date,
): Promise<DailyPoint[]> {
  const points: DailyPoint[] = [];
  let lastError: unknown = null;
  // Primeiro UMA chamada do período inteiro (period=day): 30 chamadas
  // por métrica ajudavam a estourar os 60s da Vercel (2026-12-29).
  // Se a Meta devolver a série diária, acabou; se devolver só o total
  // agregado ou nada, cai pro um-total-por-dia abaixo.
  try {
    const start = new Date(now);
    start.setUTCHours(0, 0, 0, 0);
    start.setUTCDate(start.getUTCDate() - (days - 1));
    const body = await graphGet<InsightsResponse>(path, {
      metric,
      period: 'day',
      metric_type: 'total_value',
      since: String(Math.floor(start.getTime() / 1000)),
      until: String(Math.floor(now.getTime() / 1000)),
      access_token: token,
    }, fetchFn);
    const series = parseInsightsSeries(body)[metric] ?? [];
    if (series.length > 1) {
      return series.sort((a, b) => a.date.localeCompare(b.date));
    }
  } catch { /* cai pro diário */ }
  const jobs = Array.from({ length: days }, (_, i) => days - 1 - i);
  const concurrency = 8;
  for (let start = 0; start < jobs.length; start += concurrency) {
    const batch = jobs.slice(start, start + concurrency);
    const settled = await Promise.allSettled(batch.map(async (daysAgo) => {
      const dayStart = new Date(now);
      dayStart.setUTCHours(0, 0, 0, 0);
      dayStart.setUTCDate(dayStart.getUTCDate() - daysAgo);
      const since = Math.floor(dayStart.getTime() / 1000);
      const body = await graphGet<InsightsResponse>(path, {
        metric,
        period: 'day',
        metric_type: 'total_value',
        since: String(since),
        until: String(since + 24 * 3600),
        access_token: token,
      }, fetchFn);
      const total = parseInsightsTotal(body)[metric];
      return total === undefined
        ? null
        : { date: dayStart.toISOString().slice(0, 10), value: total };
    }));
    for (const result of settled) {
      if (result.status === 'fulfilled' && result.value) points.push(result.value);
      else if (result.status === 'rejected') lastError = result.reason;
    }
  }
  if (points.length === 0) {
    unavailable.push(lastError !== null
      ? `${summarizeUnavailable(`${metric}:`)} — detalhe: ${friendlyMetaError(lastError)}`
      : `${summarizeUnavailable(`${metric}:`)} — detalhe: a Meta respondeu `
        + 'sem entregar nenhum dia desta métrica (data vazio).');
  }
  return points.sort((a, b) => a.date.localeCompare(b.date));
}


/**
 * Tenta as métricas em ordem e fica com a primeira série entregue —
 * pra nomes que mudaram entre versões da Graph (page_follows/page_fans)
 * sem poluir unavailable com a tentativa que falhou. Só entra em
 * unavailable se nenhuma entregar.
 */
async function insightsFirstOf(
  path: string,
  metrics: string[],
  token: string,
  since: number,
  until: number,
  fetchFn: FetchFn,
  unavailable: string[],
): Promise<DailyPoint[]> {
  let lastError: unknown = null;
  for (const metric of metrics) {
    try {
      const body = await graphGet<InsightsResponse>(path, {
        metric, period: 'day',
        since: String(since), until: String(until),
        access_token: token,
      }, fetchFn);
      const points = parseInsightsSeries(body)[metric] ?? [];
      if (points.length) return points;
    } catch (err) { lastError = err; }
  }
  if (lastError !== null) {
    unavailable.push(
      `${summarizeUnavailable(`${metrics[0]}:`)} — detalhe: ${friendlyMetaError(lastError)}`,
    );
  }
  return [];
}

/**
 * Reconstrói o total de seguidores de cada dia a partir da série
 * follower_count (novos seguidores por dia, últimos 30 dias) e do
 * total atual do perfil: total(dia) = total atual − novos depois
 * daquele dia. Só números entregues pela Meta, sem inventar.
 */
export function reconstructFollowersHistory(
  currentTotal: number | null, newPerDay: DailyPoint[] | undefined,
): DailyPoint[] {
  if (currentTotal === null || !newPerDay?.length) return [];
  const sorted = [...newPerDay].sort((a, b) => a.date.localeCompare(b.date));
  let after = 0;
  const out: DailyPoint[] = [];
  for (let i = sorted.length - 1; i >= 0; i -= 1) {
    out.unshift({ date: sorted[i].date, value: Math.max(0, currentTotal - after) });
    after += sorted[i].value;
  }
  return out;
}

function readInsightValue(body: InsightsResponse, name: string): number | null {
  const metric = (body.data ?? []).find((m) => m.name === name);
  const value = metric?.values?.[0]?.value ?? metric?.total_value?.value;
  return typeof value === 'number' ? value : null;
}

/** Toques no link da bio: profile_activity breakdown=action_type. */
export function readBioLinkClicks(body: InsightsResponse): number | null {
  const metric = (body.data ?? []).find((m) => m.name === 'profile_activity');
  // Formatos reais da Graph: breakdowns em total_value, results com
  // dimension_values (caixa pode variar) e values como objeto/array.
  const walk = (node: unknown): number | null => {
    if (!node || typeof node !== 'object') return null;
    if (Array.isArray(node)) {
      for (const item of node) { const v = walk(item); if (v !== null) return v; }
      return null;
    }
    const obj = node as Record<string, unknown>;
    for (const [key, value] of Object.entries(obj)) {
      if (key.toUpperCase() === 'BIO_LINK_CLICKED' && typeof value === 'number') return value;
    }
    const dims = obj.dimension_values;
    if (Array.isArray(dims)
      && dims.some((d) => String(d).toUpperCase() === 'BIO_LINK_CLICKED')
      && typeof obj.value === 'number') return obj.value;
    for (const value of Object.values(obj)) {
      const v = walk(value); if (v !== null) return v;
    }
    return null;
  };
  return walk(metric?.total_value) ?? walk(metric?.values);
}

/**
 * Diagnóstico concreto de uma tentativa de insights por publicação:
 * endpoint, métricas pedidas, qual token (só o rótulo, nunca o valor)
 * e o que a Meta respondeu — código/subcódigo/status/mensagem ou as
 * métricas entregues. É a evidência que a tela mostra copiável quando
 * o alcance não vem (West Garden, 2026-12-29: "coisas concretas").
 */
export interface PostInsightsAttempt {
  endpoint: string;
  metrics: string[];
  /** Parâmetros além de metric (ex.: metric_type=total_value), sem token. */
  params?: string;
  tokenLabel: string;
  ok: boolean;
  delivered: string[];
  code: number | null;
  subcode: number | null;
  status: number | null;
  message: string | null;
}

function attemptFromError(
  endpoint: string, metrics: string[], tokenLabel: string, err: unknown,
): PostInsightsAttempt {
  return {
    endpoint, metrics, tokenLabel, ok: false, delivered: [],
    code: err instanceof MetaApiError ? err.code : null,
    subcode: err instanceof MetaApiError ? err.subcode : null,
    status: err instanceof MetaApiError ? err.status : null,
    message: err instanceof Error ? err.message : 'erro desconhecido',
  };
}

export function formatPostInsightsAttempt(a: PostInsightsAttempt): string {
  const base = `GET ${a.endpoint} metric=${a.metrics.join(',')}${a.params ? ` ${a.params}` : ''} token=${a.tokenLabel}`;
  if (a.ok) {
    return `${base} -> OK, entregou: ${a.delivered.length ? a.delivered.join(',') : 'nenhuma métrica (data vazio)'}`;
  }
  const codes = [
    a.status !== null ? `HTTP ${a.status}` : null,
    a.code !== null ? `código ${a.code}` : null,
    a.subcode !== null ? `subcódigo ${a.subcode}` : null,
  ].filter(Boolean).join(', ');
  return `${base} -> ERRO${codes ? ` (${codes})` : ''}: ${a.message ?? 'sem mensagem'}`;
}

/**
 * Insights de UMA publicação, com evidência de cada tentativa:
 * 1) conjunto completo; 2) se o conjunto falhar OU voltar sem as
 * métricas centrais (alcance/visualizações) — inclusive HTTP 200 com
 * data vazio, que antes era aceito em silêncio — tenta métrica a
 * métrica as que faltam, conjunto mínimo incluído (reach sozinho).
 */
export async function fetchPostInsights(
  postId: string,
  wanted: Array<[string, Exclude<keyof PostInsights, 'audience'>]>,
  token: string,
  fetchFn: FetchFn,
  tokenLabel = 'principal',
  isolated: Array<[string, Exclude<keyof PostInsights, 'audience'>]> = [],
): Promise<{
  insights: PostInsights | null; error: unknown; coreError: unknown;
  isolatedError: unknown; profileError: unknown; bioError: unknown;
  audienceError: unknown; attempts: PostInsightsAttempt[];
}> {
  const insights: PostInsights = {
    reach: null, views: null, likes: null, comments: null,
    shares: null, saved: null, totalInteractions: null,
    profileVisits: null, follows: null, bioLinkClicks: null, reposts: null,
    audience: null,
  };
  const attempts: PostInsightsAttempt[] = [];
  const endpoint = `/${postId}/insights`;
  let lastError: unknown = null;
  let coreError: unknown = null;
  let isolatedError: unknown = null;
  let profileError: unknown = null;
  let bioError: unknown = null;
  let audienceError: unknown = null;
  const coreFields: Array<Exclude<keyof PostInsights, 'audience'>> = ['reach', 'views'];
  const coreMissing = () => wanted.some(
    ([, field]) => coreFields.includes(field) && insights[field] === null,
  );
  try {
    const body = await graphGet<InsightsResponse>(`${postId}/insights`, {
      metric: wanted.map(([name]) => name).join(','),
      access_token: token,
    }, fetchFn);
    const delivered: string[] = [];
    for (const [name, field] of wanted) {
      insights[field] = readInsightValue(body, name);
      if (insights[field] !== null) delivered.push(name);
    }
    attempts.push({
      endpoint, metrics: wanted.map(([n]) => n), tokenLabel, ok: true,
      delivered, code: null, subcode: null, status: 200, message: null,
    });
  } catch (err) {
    lastError = err;
    attempts.push(attemptFromError(endpoint, wanted.map(([n]) => n), tokenLabel, err));
  }
  if (coreMissing() || !Object.values(insights).some((v) => v !== null)) {
    for (const [name, field] of wanted) {
      if (insights[field] !== null) continue;
      try {
        const body = await graphGet<InsightsResponse>(`${postId}/insights`, {
          metric: name, access_token: token,
        }, fetchFn);
        insights[field] = readInsightValue(body, name);
        attempts.push({
          endpoint, metrics: [name], tokenLabel, ok: true,
          delivered: insights[field] !== null ? [name] : [],
          code: null, subcode: null, status: 200, message: null,
        });
      } catch (e) {
        lastError = e;
        if (coreFields.includes(field)) coreError = e;
        attempts.push(attemptFromError(endpoint, [name], tokenLabel, e));
      }
    }
  }
  // Visualizações por publicação: sequência isolada de variantes
  // válidas da Graph v25, primeira que entregar número vence —
  // views simples, views com metric_type=total_value (formato das
  // métricas de conta) e total_views agregado (IG+FB+impulsionado,
  // o número do app). Cada tentativa entra no diagnóstico com
  // parâmetros/HTTP/código/mensagem ou valor, sem token.
  for (const [name, field] of isolated) {
    if (insights[field] !== null) continue;
    const variants: Array<{ metric: string; extra?: Record<string, string> }> =
      field === 'views'
        ? [
            { metric: 'views' },
            { metric: 'views', extra: { metric_type: 'total_value' } },
            { metric: 'total_views' },
            { metric: 'total_views', extra: { metric_type: 'total_value' } },
          ]
        : field === 'bioLinkClicks'
          ? [
              { metric: 'profile_activity', extra: { breakdown: 'action_type' } },
              { metric: 'profile_activity', extra: { breakdown: 'action_type', metric_type: 'total_value' } },
              { metric: 'profile_activity', extra: { breakdown: 'action_type', period: 'lifetime' } },
              { metric: 'profile_activity', extra: { breakdown: 'action_type', metric_type: 'total_value', period: 'lifetime' } },
              { metric: 'profile_activity' },
            ]
          : field === 'reposts'
            ? [{ metric: 'reposts' }, { metric: 'repost_count' }]
            : [{ metric: name }];
    for (const variant of variants) {
      if (insights[field] !== null) break;
      const paramsLabel = variant.extra
        ? Object.entries(variant.extra).map(([k, v]) => `${k}=${v}`).join('&')
        : undefined;
      try {
        const body = await graphGet<InsightsResponse>(`${postId}/insights`, {
          metric: variant.metric, ...(variant.extra ?? {}), access_token: token,
        }, fetchFn);
        insights[field] = field === 'bioLinkClicks'
          ? readBioLinkClicks(body) : readInsightValue(body, variant.metric);
        attempts.push({
          endpoint, metrics: [variant.metric], params: paramsLabel, tokenLabel, ok: true,
          delivered: insights[field] !== null ? [`${variant.metric}=${insights[field]}`] : [],
          code: null, subcode: null, status: 200, message: null,
        });
        if (insights[field] === null) {
          const empty = new MetaApiError(
            `A Meta respondeu sem entregar ${variant.metric} (data vazio).`, null, null, 200,
          );
          if (field === 'views' && isolatedError === null) isolatedError = empty;
          if (field !== 'views' && profileError === null) profileError = empty;
          if (field === 'bioLinkClicks' && bioError === null) bioError = empty;
        }
      } catch (e) {
        if (field === 'views' && isolatedError === null) isolatedError = e;
        if (field !== 'views' && profileError === null) profileError = e;
        if (field === 'bioLinkClicks' && bioError === null) bioError = e;
        attempts.push({
          ...attemptFromError(endpoint, [variant.metric], tokenLabel, e),
          params: paramsLabel,
        });
      }
    }
  }
  // Audiência da publicação (só Instagram — isolated presente).
  // Auditoria Graph vigente (2026-12-29): follow_type (reach) e
  // follower_type (views) são breakdowns DOCUMENTADOS de CONTA
  // (GET /{ig-id}/insights, period=day, metric_type=total_value);
  // demografia documentada é follower/engaged_audience_demographics
  // de conta (period=lifetime + timeframe + breakdown + total_value).
  // A lista de métricas de MÍDIA não inclui demografia nem split por
  // seguidor — mesmo assim tentamos na mídia, isolado e em sequência,
  // com os parâmetros exatos e variantes, registrando cada tentativa
  // no diagnóstico (sem token): se a Meta entregar um dia, entra
  // sozinho pra todo cliente. Recusa/vazio fica null/[] honesto.
  if (isolated.length) {
    const record = (
      metrics: string[], params: Record<string, string>,
      ok: boolean, delivered: string[], err?: unknown,
    ) => {
      const paramsLabel = Object.entries(params)
        .map(([k, v]) => `${k}=${v}`).join('&');
      attempts.push(ok
        ? { endpoint, metrics, params: paramsLabel, tokenLabel, ok: true,
            delivered, code: null, subcode: null, status: 200, message: null }
        : { ...attemptFromError(endpoint, metrics, tokenLabel, err),
            params: paramsLabel });
      if (!ok && audienceError === null) audienceError = err;
      if (ok && !delivered.length && audienceError === null) {
        audienceError = new MetaApiError(
          `A Meta respondeu sem entregar audiência da publicação (${metrics.join(',')}).`,
          null, null, 200,
        );
      }
    };
    const split = async (metric: 'reach' | 'views') => {
      const breakdowns = metric === 'reach'
        ? ['follow_type', 'follower_type'] : ['follower_type', 'follow_type'];
      for (const breakdown of breakdowns) {
        for (const extra of [
          { metric_type: 'total_value', period: 'lifetime' },
          { metric_type: 'total_value', period: 'day' },
          { metric_type: 'total_value' },
          {},
        ] as Array<Record<string, string>>) {
          const params = { breakdown, ...extra };
          try {
            const body = await graphGet<InsightsResponse>(`${postId}/insights`, {
              metric, ...params, access_token: token,
            }, fetchFn);
            const slices = parseAudienceBreakdown(body, metric, 'gender');
            const pick = (name: string) =>
              slices.find((x) => x.label.toUpperCase() === name)?.value ?? null;
            const found = pick('FOLLOWER') !== null || pick('NON_FOLLOWER') !== null;
            record([metric], params, true,
              found ? [`${metric}:${breakdown}`] : []);
            if (found) {
              return {
                followers: pick('FOLLOWER'), nonFollowers: pick('NON_FOLLOWER'),
                unknown: pick('UNKNOWN'),
              };
            }
          } catch (e) { record([metric], params, false, [], e); }
        }
      }
      return { followers: null, nonFollowers: null, unknown: null };
    };
    const demo = async (kind: keyof AudienceBreakdowns) => {
      // Automático (Gabriel, 29/12 — nada de importar manual): além de
      // reached_audience_demographics em todos os timeframes, tenta os
      // outros nomes demográficos na mídia (engaged/follower/audience)
      // e breakdown combinado idade+gênero quando o kind é age/gender.
      // Cada tentativa entra no diagnóstico com a resposta exata.
      const attemptsList: Array<{ metric: string; params: Record<string, string> }> = [
        ...([{ timeframe: 'this_month' }, { timeframe: 'last_30_days' },
          { timeframe: 'this_week' }, {}] as Array<Record<string, string>>).map((extra) => ({
          metric: 'reached_audience_demographics',
          params: { period: 'lifetime', ...extra, breakdown: kind, metric_type: 'total_value' },
        })),
        ...['engaged_audience_demographics', 'follower_demographics',
          'audience_demographics'].map((metric) => ({
          metric,
          params: { period: 'lifetime', timeframe: 'this_month', breakdown: kind, metric_type: 'total_value' },
        })),
        ...(kind === 'age' || kind === 'gender' ? [{
          metric: 'reached_audience_demographics',
          params: { period: 'lifetime', timeframe: 'this_month', breakdown: 'age,gender', metric_type: 'total_value' },
        }] : []),
      ];
      for (const { metric, params } of attemptsList) {
        try {
          const body = await graphGet<InsightsResponse>(`${postId}/insights`, {
            metric, ...params, access_token: token,
          }, fetchFn);
          const slices = parseAudienceBreakdown(body, metric, kind);
          record([metric], params, true,
            slices.length ? [`${metric}:${kind}`] : []);
          if (slices.length) return slices;
        } catch (e) {
          record([metric], params, false, [], e);
        }
      }
      return [] as AudienceSlice[];
    };
    const [reachSplit, viewsSplit, age, gender, city, country] = await Promise.all([
      split('reach'), split('views'),
      demo('age'), demo('gender'), demo('city'), demo('country'),
    ]);
    insights.audience = {
      v: 3,
      reachFollowers: reachSplit.followers,
      reachNonFollowers: reachSplit.nonFollowers,
      reachUnknown: reachSplit.unknown,
      viewsFollowers: viewsSplit.followers,
      viewsNonFollowers: viewsSplit.nonFollowers,
      viewsUnknown: viewsSplit.unknown,
      age, gender, city, country,
    };
  }
  const any = Object.entries(insights)
    .some(([k, v]) => k !== 'audience' && v !== null);
  const core = insights.reach !== null || insights.views !== null;
  return {
    insights: any ? insights : null,
    error: any ? null : lastError,
    coreError: core ? null : (coreError ?? lastError),
    isolatedError: insights.views !== null ? null : isolatedError,
    profileError: (insights.profileVisits !== null || insights.follows !== null
      || insights.bioLinkClicks !== null) ? null : profileError,
    bioError: insights.bioLinkClicks !== null ? null : bioError,
    audienceError: insights.audience && (
      insights.audience.reachFollowers !== null
      || insights.audience.viewsFollowers !== null
      || insights.audience.age.length) ? null : audienceError,
    attempts,
  };
}

/**
 * Métricas de insights por tipo de mídia do Instagram (Graph v25):
 * "views" é o nome vigente de visualizações em TODOS os formatos
 * (foto, carrossel, Stories e Reels — "impressions"/"plays" foram
 * aposentadas). Mesmo assim, pra foto/carrossel ela NÃO entra no
 * conjunto principal: pedir junto já derrubou a chamada inteira em
 * algumas contas (West Garden, 2026-12-29) e o Gabriel sentiu falta
 * das visualizações na Big no mesmo dia. Ela vai isolada, numa
 * chamada própria (instagramPostInsightIsolatedMetrics), depois do
 * alcance garantido. Vídeo/Reels mantém views no conjunto.
 */
export function instagramPostInsightMetrics(
  mediaType: string | null, mediaProductType?: string | null,
): Array<[string, Exclude<keyof PostInsights, 'audience'>]> {
  const base: Array<[string, Exclude<keyof PostInsights, 'audience'>]> = [
    ['reach', 'reach'], ['likes', 'likes'], ['comments', 'comments'],
    ['shares', 'shares'], ['saved', 'saved'],
    ['total_interactions', 'totalInteractions'],
  ];
  const isVideo = mediaType === 'VIDEO' || mediaProductType === 'REELS';
  // profile_visits/follows NUNCA no conjunto principal: no conjunto a
  // Meta pode responder 200 omitindo as duas, o fallback não rodava e
  // elas ficavam "—" mudas (West Garden, 2026-12-29). Vão isoladas
  // sempre, em qualquer formato (instagramPostInsightIsolatedMetrics).
  return isVideo
    ? [['reach', 'reach'], ['views', 'views'], ...base.slice(1)]
    : base;
}

/** Views isolada pra foto/carrossel: tenta sem derrubar o resto. */
export function instagramPostInsightIsolatedMetrics(
  mediaType: string | null, mediaProductType?: string | null,
): Array<[string, Exclude<keyof PostInsights, 'audience'>]> {
  const isVideo = mediaType === 'VIDEO' || mediaProductType === 'REELS';
  // Views isolada sempre (sequência de variantes); toques no link da
  // bio via profile_activity isolado; em vídeo/Reels, visitas ao
  // perfil e novos seguidores também isolados. Já entregue = pulado.
  void isVideo;
  return [['views', 'views'], ['profile_visits', 'profileVisits'],
    ['follows', 'follows'], ['profile_activity', 'bioLinkClicks'],
    ['reposts', 'reposts']];
}

function isPermissionError(err: unknown): boolean {
  return err instanceof MetaApiError
    && (err.code === 10 || err.code === 190 || err.code === 200
      || /permission/i.test(err.message));
}

/**
 * Insights por publicação com concorrência limitada (4 por vez).
 * Diferença Big × West que o código enxerga: ativo IG ligado a Página
 * guarda token da Página; IG atribuído direto guarda token do sistema.
 * Se o token principal não entregar alcance e houver token alternativo
 * (conta irmã do mesmo cliente), tenta de novo com ele antes de
 * declarar recusa. O resultado real por conta — posts tentados, quantos
 * com alcance e as tentativas do primeiro post que falhou — vai em
 * unavailable com detalhe copiável, sem token.
 */
async function attachPostInsights(
  posts: SyncedPost[],
  wantedFor: (post: SyncedPost) => Array<[string, Exclude<keyof PostInsights, 'audience'>]>,
  token: string,
  fetchFn: FetchFn,
  unavailable: string[],
  altToken?: string | null,
  isolatedFor?: (post: SyncedPost) => Array<[string, Exclude<keyof PostInsights, 'audience'>]>,
) {
  if (!posts.length) return;
  const applyInsights = (post: SyncedPost, insights: PostInsights) => {
    const prev = post.postInsights;
    const merged: PostInsights = {
      reach: insights.reach ?? prev?.reach ?? null,
      views: insights.views ?? prev?.views ?? null,
      likes: insights.likes ?? prev?.likes ?? null,
      comments: insights.comments ?? prev?.comments ?? null,
      shares: insights.shares ?? prev?.shares ?? null,
      saved: insights.saved ?? prev?.saved ?? null,
      totalInteractions: insights.totalInteractions ?? prev?.totalInteractions ?? null,
      profileVisits: insights.profileVisits ?? prev?.profileVisits ?? null,
      follows: insights.follows ?? prev?.follows ?? null,
      bioLinkClicks: insights.bioLinkClicks ?? prev?.bioLinkClicks ?? null,
      reposts: insights.reposts ?? prev?.reposts ?? null,
      audience: insights.audience ?? prev?.audience ?? null,
    };
    post.postInsights = merged;
    if (merged.likes !== null) post.likes = merged.likes;
    if (merged.comments !== null) post.comments = merged.comments;
    if (merged.shares !== null) post.shares = merged.shares;
  };
  const hasCore = (post: SyncedPost) =>
    post.postInsights?.reach != null || post.postInsights?.views != null;

  let sampleAttempts: PostInsightsAttempt[] = [];
  let samplePost: SyncedPost | null = null;
  let lastCoreError: unknown = null;
  let viewsSampleAttempts: PostInsightsAttempt[] = [];
  let viewsSamplePost: SyncedPost | null = null;
  let lastViewsError: unknown = null;
  let lastProfileError: unknown = null;
  let lastBioError: unknown = null;
  let bioSampleAttempts: PostInsightsAttempt[] = [];
  let bioSamplePost: SyncedPost | null = null;
  let audienceSampleAttempts: PostInsightsAttempt[] = [];
  let audienceSamplePost: SyncedPost | null = null;
  let lastAudienceError: unknown = null;

  const runBatch = async (
    targets: SyncedPost[], useToken: string, tokenLabel: string,
  ) => {
    const concurrency = 4;
    for (let start = 0; start < targets.length; start += concurrency) {
      const batch = targets.slice(start, start + concurrency);
      const settled = await Promise.allSettled(batch.map((post) =>
        fetchPostInsights(
          post.externalId, wantedFor(post), useToken, fetchFn, tokenLabel,
          isolatedFor?.(post) ?? [],
        )));
      settled.forEach((result, i) => {
        const post = batch[i];
        if (result.status !== 'fulfilled') {
          lastCoreError = result.reason;
          if (!samplePost) {
            samplePost = post;
            sampleAttempts = [attemptFromError(
              `/${post.externalId}/insights`,
              wantedFor(post).map(([n]) => n), tokenLabel, result.reason,
            )];
          }
          return;
        }
        const { insights, coreError, isolatedError, profileError, bioError, audienceError, attempts } = result.value;
        if (profileError) lastProfileError = profileError;
        if (bioError) lastBioError = bioError;
        if (insights?.bioLinkClicks == null && bioError
          && (!bioSamplePost || bioSamplePost === post)) {
          bioSamplePost = post;
          const bioAttempts = attempts.filter((a) => a.metrics.includes('profile_activity'));
          bioSampleAttempts = tokenLabel === 'principal'
            ? bioAttempts : [...bioSampleAttempts, ...bioAttempts];
        }
        if (audienceError) lastAudienceError = audienceError;
        const audNow = insights?.audience;
        const hasPostAudience = Boolean(audNow && (
          audNow.reachFollowers !== null || audNow.reachNonFollowers !== null
          || audNow.viewsFollowers !== null || audNow.viewsNonFollowers !== null
          || audNow.age.length || audNow.gender.length));
        if (isolatedFor && !hasPostAudience
          && (!audienceSamplePost || audienceSamplePost === post)) {
          audienceSamplePost = post;
          const audAttempts = attempts.filter((a) =>
            a.metrics.some((m) => m.includes('demographics'))
            || (a.params ?? '').includes('follow'));
          audienceSampleAttempts = tokenLabel === 'principal'
            ? audAttempts : [...audienceSampleAttempts, ...audAttempts];
        }
        if (coreError) lastCoreError = coreError;
        if (insights) applyInsights(post, insights);
        if (post.postInsights?.views == null && isolatedError) {
          lastViewsError = isolatedError;
          if (!viewsSamplePost || viewsSamplePost === post) {
            viewsSamplePost = post;
            const viewsAttempts = attempts.filter((a) => a.metrics.some((m) => m === 'views' || m === 'total_views'));
            viewsSampleAttempts = tokenLabel === 'principal'
              ? viewsAttempts
              : [...viewsSampleAttempts, ...viewsAttempts];
          }
        }
        if (!hasCore(post) && (!samplePost || samplePost === post)) {
          samplePost = post;
          sampleAttempts = tokenLabel === 'principal'
            ? attempts
            : [...sampleAttempts, ...attempts];
        }
      });
    }
  };

  await runBatch(posts, token, 'principal');
  const missing = posts.filter((post) =>
    !hasCore(post) || post.postInsights?.views == null
    || (isolatedFor && (post.postInsights?.bioLinkClicks == null
      || post.postInsights?.reposts == null
      || !(post.postInsights?.audience?.reachFollowers != null
        || post.postInsights?.audience?.viewsFollowers != null
        || post.postInsights?.audience?.age?.length))));
  if (missing.length && altToken && altToken !== token) {
    await runBatch(missing, altToken, 'alternativo (conta irmã)');
  }

  const withCore = posts.filter(hasCore).length;
  if (withCore < posts.length) {
    const permission = lastCoreError !== null && isPermissionError(lastCoreError);
    const hint = permission
      ? ' Reconecte esta conta em Clientes → Contas conectadas pra renovar as permissões.'
      : '';
    const sampleRef = samplePost as SyncedPost | null;
    const sample = sampleRef
      ? ` Exemplo: post …${sampleRef.externalId.slice(-6)}`
        + ` (${sampleRef.mediaType ?? 'tipo ?'}/${sampleRef.mediaProductType ?? 'produto ?'}): `
        + sampleAttempts.map(formatPostInsightsAttempt).join(' | ')
      : '';
    unavailable.push(
      `Insights por publicação: ${withCore} de ${posts.length} posts com alcance/visualizações`
      + ` na última sincronização.${hint} — detalhe: posts tentados ${posts.length},`
      + ` com alcance ${withCore}.${sample}`,
    );
  }
  // Alcance veio, visualizações não: motivo só das visualizações,
  // resumido, sem poluir nem confundir com o diagnóstico de alcance.
  // Visitas/novos seguidores/link da bio: se nenhum post trouxe,
  // motivo resumido único — sem poluir e sem inventar atribuição.
  if (isolatedFor) {
    const withProfile = posts.filter((post) =>
      post.postInsights?.profileVisits != null
      || post.postInsights?.follows != null
      || post.postInsights?.bioLinkClicks != null).length;
    if (withProfile === 0) {
      const reason = lastProfileError ? ` ${friendlyMetaError(lastProfileError)}` : '';
      unavailable.push(
        'Visitas ao perfil, novos seguidores e toques no link da bio por '
        + 'publicação: a Meta não entregou nesta conta — detalhe: 0 de '
        + `${posts.length} posts com essas métricas na última sincronização.${reason}`,
      );
    }
  }
  if (isolatedFor) {
    const withBio = posts.filter((post) =>
      post.postInsights?.bioLinkClicks != null).length;
    if (withBio < posts.length) {
      const sampleRef = bioSamplePost as SyncedPost | null;
      const sample = sampleRef
        ? ` Exemplo: post …${sampleRef.externalId.slice(-6)}`
          + ` (${sampleRef.mediaType ?? 'tipo ?'}/${sampleRef.mediaProductType ?? 'produto ?'}): `
          + bioSampleAttempts.map(formatPostInsightsAttempt).join(' | ')
        : '';
      const reason = lastBioError ? ` ${friendlyMetaError(lastBioError)}` : '';
      unavailable.push(
        'Toques no link da bio por publicação: a Meta não entregou nesta '
        + `conta — detalhe: ${withBio} de ${posts.length} posts com esse `
        + `número na última sincronização.${reason}${sample}`,
      );
    }
  }
  if (isolatedFor) {
    const withReposts = posts.filter((post) =>
      post.postInsights?.reposts != null).length;
    if (withReposts < posts.length) {
      unavailable.push(
        'Reposts por publicação: a Meta não entregou nesta conta'
        + ` — detalhe: ${withReposts} de ${posts.length} posts com reposts`
        + ' na última sincronização.',
      );
    }
  }
  if (isolatedFor) {
    const withAudience = posts.filter((post) => {
      const a = post.postInsights?.audience;
      return a && (a.reachFollowers != null || a.reachNonFollowers != null
        || a.viewsFollowers != null || a.viewsNonFollowers != null
        || a.age.length || a.gender.length || a.city.length || a.country.length);
    }).length;
    if (withAudience < posts.length) {
      const sampleRef = audienceSamplePost as SyncedPost | null;
      const sample = sampleRef
        ? ` Exemplo: post …${sampleRef.externalId.slice(-6)}`
          + ` (${sampleRef.mediaType ?? 'tipo ?'}/${sampleRef.mediaProductType ?? 'produto ?'}): `
          + audienceSampleAttempts.map(formatPostInsightsAttempt).join(' | ')
        : '';
      const reason = lastAudienceError
        ? ` ${friendlyMetaError(lastAudienceError)}` : '';
      unavailable.push(
        'Audiência por publicação (seguidores x não seguidores e '
        + 'demografia da mídia): a Meta não entregou nesta conta'
        + ` — detalhe: ${withAudience} de ${posts.length} posts com `
        + `audiência da mídia na última sincronização.${reason}${sample}`,
      );
    }
  }
  const withViews = posts.filter((post) => post.postInsights?.views != null).length;
  if (withCore === posts.length && withViews < posts.length) {
    const permission = lastViewsError !== null && isPermissionError(lastViewsError);
    const hint = permission
      ? ' Reconecte esta conta em Clientes → Contas conectadas pra renovar as permissões.'
      : '';
    const sampleRef = viewsSamplePost as SyncedPost | null;
    const sample = sampleRef
      ? ` Exemplo: post …${sampleRef.externalId.slice(-6)}`
        + ` (${sampleRef.mediaType ?? 'tipo ?'}/${sampleRef.mediaProductType ?? 'produto ?'}): `
        + viewsSampleAttempts.map(formatPostInsightsAttempt).join(' | ')
      : '';
    const reason = lastViewsError ? ` ${friendlyMetaError(lastViewsError)}` : '';
    unavailable.push(
      `Visualizações por publicação: a Meta não entregou nesta conta`
      + ` — detalhe: ${withViews} de ${posts.length} posts com visualizações`
      + ` na última sincronização.${reason}${hint}${sample}`,
    );
  }
}

/* ---------------- Audiência (só gestor) ---------------- */

const GENDER_LABELS: Record<string, string> = {
  F: 'Feminino', M: 'Masculino', U: 'Não informado',
  female: 'Feminino', male: 'Masculino', unknown: 'Não informado',
};
function audienceLabel(raw: string, kind: keyof AudienceBreakdowns): string {
  const label = raw.trim();
  if (kind === 'gender') return GENDER_LABELS[label] ?? GENDER_LABELS[label.toLowerCase()] ?? label;
  if (kind === 'country' && /^[A-Za-z]{2}$/.test(label)) {
    try {
      return new Intl.DisplayNames(['pt-BR'], { type: 'region' })
        .of(label.toUpperCase()) ?? label.toUpperCase();
    } catch { return label.toUpperCase(); }
  }
  return label;
}

/**
 * Lê um breakdown demográfico da Meta nos formatos reais: Instagram
 * total_value.breakdowns[].results (dimension_values = [timeframe,
 * valor]) e Facebook values[].value como mapa {cidade: n}. Fatias
 * ordenadas da maior pra menor; cidade/país cortam no top 8 pra tela
 * (a Meta entrega top 45; o corte é só de exibição/armazenamento).
 */
export function parseAudienceBreakdown(
  body: InsightsResponse, metric: string, kind: keyof AudienceBreakdowns,
): AudienceSlice[] {
  const found = (body.data ?? []).find((m) => m.name === metric);
  if (!found) return [];
  const slices: AudienceSlice[] = [];
  for (const breakdown of found.total_value?.breakdowns ?? []) {
    for (const result of breakdown.results ?? []) {
      const dims = result.dimension_values ?? [];
      const raw = dims.length ? String(dims[dims.length - 1]) : '';
      if (raw && typeof result.value === 'number') {
        slices.push({ label: audienceLabel(raw, kind), value: result.value });
      }
    }
  }
  if (!slices.length) {
    for (const entry of found.values ?? []) {
      if (entry.value && typeof entry.value === 'object') {
        for (const [raw, value] of Object.entries(entry.value)) {
          if (typeof value === 'number') {
            slices.push({ label: audienceLabel(raw, kind), value });
          }
        }
      }
    }
  }
  const merged = new Map<string, number>();
  for (const slice of slices) {
    merged.set(slice.label, (merged.get(slice.label) ?? 0) + slice.value);
  }
  const sorted = [...merged.entries()]
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value);
  if (kind === 'age') {
    const order = ['13-17', '18-24', '25-34', '35-44', '45-54', '55-64', '65+'];
    sorted.sort((a, b) => order.indexOf(a.label) - order.indexOf(b.label));
    return sorted;
  }
  return kind === 'city' || kind === 'country' ? sorted.slice(0, 8) : sorted;
}

async function fetchInstagramAudience(
  assetId: string, token: string, fetchFn: FetchFn, now: Date,
): Promise<AudienceData> {
  const notes: string[] = [];
  const kinds: Array<keyof AudienceBreakdowns> = ['age', 'gender', 'city', 'country'];
  const demographic = async (
    metric: 'follower_demographics' | 'engaged_audience_demographics' | 'reached_audience_demographics',
    kind: keyof AudienceBreakdowns,
  ): Promise<AudienceSlice[]> => {
    try {
      const body = await graphGet<InsightsResponse>(`${assetId}/insights`, {
        metric, period: 'lifetime', timeframe: 'this_month',
        breakdown: kind, metric_type: 'total_value', access_token: token,
      }, fetchFn);
      const slices = parseAudienceBreakdown(body, metric, kind);
      if (!slices.length) {
        notes.push(metric === 'follower_demographics'
          ? 'Seguidores por ' + kind + ': a Meta respondeu sem entregar '
            + '(conta com menos de 100 seguidores não recebe demografia).'
          : metric === 'reached_audience_demographics'
            ? 'Quem visualizou por ' + kind + ': a Meta respondeu sem entregar '
              + '(menos de 100 contas alcançadas no mês não recebe demografia).'
            : 'Quem engajou por ' + kind + ': a Meta respondeu sem entregar '
              + '(menos de 100 engajamentos no mês não recebe demografia).');
      }
      return slices;
    } catch (err) {
      notes.push(`Audiência (${metric}/${kind}): ${friendlyMetaError(err)}`);
      return [];
    }
  };
  const followTypeMetric = async (metric: 'reach' | 'views') => {
    try {
      const until = Math.floor(now.getTime() / 1000);
      const body = await graphGet<InsightsResponse>(`${assetId}/insights`, {
        metric, period: 'day', metric_type: 'total_value',
        // Vigente: reach quebra por follow_type, views por
        // follower_type (antes views pedia follow_type e voltava vazio).
        breakdown: metric === 'reach' ? 'follow_type' : 'follower_type',
        since: String(until - 30 * 24 * 3600), until: String(until),
        access_token: token,
      }, fetchFn);
      const slices = parseAudienceBreakdown(body, metric, 'gender');
      const pick = (name: string) =>
        slices.find((s) => s.label.toUpperCase() === name)?.value ?? null;
      return {
        followers: pick('FOLLOWER'),
        nonFollowers: pick('NON_FOLLOWER'),
        unknown: pick('UNKNOWN'),
      };
    } catch (err) {
      notes.push(`Seguidores x não seguidores (${metric}): ${friendlyMetaError(err)}`);
      return { followers: null, nonFollowers: null, unknown: null };
    }
  };
  const [followersAge, followersGender, followersCity, followersCountry,
    engagedAge, engagedGender, engagedCity, engagedCountry,
    reachedAge, reachedGender, reachedCity, reachedCountry] = await Promise.all([
    ...kinds.map((kind) => demographic('follower_demographics', kind)),
    ...kinds.map((kind) => demographic('engaged_audience_demographics', kind)),
    ...kinds.map((kind) => demographic('reached_audience_demographics', kind)),
  ]);
  const [reachSplit, viewsSplit] = await Promise.all([
    followTypeMetric('reach'),
    followTypeMetric('views'),
  ]);
  return {
    date: now.toISOString().slice(0, 10),
    followers: {
      age: followersAge, gender: followersGender,
      city: followersCity, country: followersCountry,
    },
    engaged: {
      age: engagedAge, gender: engagedGender,
      city: engagedCity, country: engagedCountry,
    },
    reached: {
      age: reachedAge, gender: reachedGender,
      city: reachedCity, country: reachedCountry,
    },
    followType: {
      reachFollowers: reachSplit.followers,
      reachNonFollowers: reachSplit.nonFollowers,
      reachUnknown: reachSplit.unknown,
      viewsFollowers: viewsSplit.followers,
      viewsNonFollowers: viewsSplit.nonFollowers,
      viewsUnknown: viewsSplit.unknown,
    },
    notes: [...new Set(notes)],
  };
}

async function fetchFacebookAudience(
  assetId: string, token: string, fetchFn: FetchFn, now: Date,
): Promise<AudienceData> {
  const notes: string[] = [
    'Facebook: a Meta removeu idade e gênero da Página; só entrega '
    + 'seguidores por cidade e país.',
  ];
  const place = async (
    metric: 'page_follows_city' | 'page_follows_country',
    kind: 'city' | 'country',
  ): Promise<AudienceSlice[]> => {
    let lastError: unknown = null;
    for (const period of ['lifetime', 'day']) {
      try {
        const body = await graphGet<InsightsResponse>(`${assetId}/insights`, {
          metric, period, access_token: token,
        }, fetchFn);
        const slices = parseAudienceBreakdown(body, metric, kind);
        if (slices.length) return slices;
      } catch (err) { lastError = err; }
    }
    notes.push(lastError
      ? `Seguidores por ${kind === 'city' ? 'cidade' : 'país'}: ${friendlyMetaError(lastError)}`
      : `Seguidores por ${kind === 'city' ? 'cidade' : 'país'}: a Meta respondeu sem entregar.`);
    return [];
  };
  const [city, country] = await Promise.all([
    place('page_follows_city', 'city'),
    place('page_follows_country', 'country'),
  ]);
  return {
    date: now.toISOString().slice(0, 10),
    followers: { ...emptyAudienceBreakdowns(), city, country },
    engaged: emptyAudienceBreakdowns(),
    reached: emptyAudienceBreakdowns(),
    followType: null,
    notes,
  };
}

export async function syncInstagramAsset(
  assetId: string, token: string, fetchFn: FetchFn = defaultFetch, now = new Date(),
  opts?: { altToken?: string | null },
): Promise<AssetSyncResult> {
  const unavailable: string[] = [];
  const profile = await graphGet<{
    followers_count?: number; follows_count?: number; media_count?: number;
  }>(assetId, { fields: 'followers_count,follows_count,media_count', access_token: token }, fetchFn);
  // Audiência em paralelo com o resto (só gestor).
  const audiencePromise = fetchInstagramAudience(assetId, token, fetchFn, now);

  const until = Math.floor(now.getTime() / 1000);
  const since = until - 30 * 24 * 3600;
  // Graph v25: reach é série diária; views e total_interactions só
  // existem com metric_type=total_value (um total por dia).
  // Conta: profile_links_taps (toques nos links/botões do perfil) e
  // profile_views (visitas ao perfil; aposentada em parte das contas —
  // tenta isolada e a recusa vira unavailable resumido, nunca número
  // inventado nem total de post disfarçado de conta). Novos seguidores
  // do dia vêm da série follower_count já buscada.
  const series = await insightsTolerant(
    `${assetId}/insights`,
    ['reach', 'follower_count'],
    token, since, until, fetchFn, unavailable, 'time_series',
  );
  const [viewsDaily, interactionsDaily, profileVisitsDaily, profileLinksDaily, repostsDaily] =
    await Promise.all([
      insightsTotalValueDaily(`${assetId}/insights`, 'views', token, 30, fetchFn, unavailable, now),
      insightsTotalValueDaily(`${assetId}/insights`, 'total_interactions', token, 30, fetchFn, unavailable, now),
      insightsTotalValueDaily(`${assetId}/insights`, 'profile_views', token, 30, fetchFn, unavailable, now),
      insightsTotalValueDaily(`${assetId}/insights`, 'profile_links_taps', token, 30, fetchFn, unavailable, now),
      insightsTotalValueDaily(`${assetId}/insights`, 'reposts', token, 30, fetchFn, unavailable, now),
    ]);
  const daily: AssetSyncResult['daily'] = {};
  mergeSeries(daily, series.reach, 'reach');
  mergeSeries(daily, viewsDaily, 'views');
  mergeSeries(daily, interactionsDaily, 'engagement');
  mergeSeries(daily, profileVisitsDaily, 'profileVisits');
  mergeSeries(daily, profileLinksDaily, 'profileLinksTaps');
  mergeSeries(daily, repostsDaily, 'reposts');
  mergeSeries(daily, series.follower_count, 'newFollowers');
  // Histórico de seguidores: follower_count traz os novos por dia;
  // o total de cada dia é reconstruído a partir do total atual.
  mergeSeries(
    daily,
    reconstructFollowersHistory(profile.followers_count ?? null, series.follower_count),
    'followers',
  );

  const posts: SyncedPost[] = [];
  try {
    const media = await graphGet<{
      data?: Array<{
        id: string; caption?: string; media_type?: string; media_product_type?: string; permalink?: string;
        timestamp?: string; like_count?: number; comments_count?: number;
        thumbnail_url?: string; media_url?: string;
      }>;
    }>(`${assetId}/media`, {
      fields: 'id,caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count,thumbnail_url,media_url',
      limit: '12',
      access_token: token,
    }, fetchFn);
    for (const m of media.data ?? []) {
      posts.push({
        externalId: m.id,
        caption: m.caption?.slice(0, 500) ?? null,
        permalink: m.permalink ?? null,
        mediaType: m.media_type ?? null,
        mediaProductType: m.media_product_type ?? null,
        thumbnailUrl: m.thumbnail_url ?? m.media_url ?? null,
        publishedAt: m.timestamp ?? null,
        likes: m.like_count ?? null,
        comments: m.comments_count ?? null,
        shares: null,
      });
    }
    // Insights publicação a publicação (Graph v25): alcance,
    // visualizações, curtidas, comentários, compartilhamentos,
    // salvamentos e interações totais de cada mídia recente.
    await attachPostInsights(
      posts,
      (post) => instagramPostInsightMetrics(post.mediaType, post.mediaProductType),
      token, fetchFn, unavailable, opts?.altToken,
      (post) => instagramPostInsightIsolatedMetrics(post.mediaType, post.mediaProductType),
    );
  } catch (err) {
    unavailable.push(`${summarizeUnavailable('posts recentes:')} — detalhe: ${friendlyMetaError(err)}`);
  }

  // Stories ativos/recentes: a Meta só entrega insight enquanto o
  // Story está ativo (expira em 24h); o que sincronizar fica guardado
  // em metrics_posts como media_type='STORY'. Métrica recusada fica
  // null, sem inventar; falha na lista vira unavailable resumido.
  try {
    const stories = await graphGet<{
      data?: Array<{
        id: string; media_type?: string; media_url?: string; permalink?: string;
        timestamp?: string; thumbnail_url?: string;
      }>;
    }>(`${assetId}/stories`, {
      fields: 'id,media_type,media_url,permalink,timestamp,thumbnail_url',
      access_token: token,
    }, fetchFn);
    const storyList = (stories.data ?? []).slice(0, 25);
    const syncStory = async (story: (typeof storyList)[number]) => {
      const insights: StoryInsights = {
        reach: null, views: null, replies: null,
        tapsForward: null, tapsBack: null, exits: null,
        profileVisits: null, follows: null,
      };
      const wanted: Array<[string, keyof StoryInsights]> = [
        ['reach', 'reach'], ['views', 'views'], ['replies', 'replies'],
        ['taps_forward', 'tapsForward'], ['taps_back', 'tapsBack'], ['exits', 'exits'],
        ['profile_visits', 'profileVisits'], ['follows', 'follows'],
      ];
      // Uma chamada com todas; se a Meta recusar o conjunto, tenta uma
      // a uma e guarda só o que ela entregar.
      const readMetric = (body: InsightsResponse, name: string): number | null => {
        const metric = (body.data ?? []).find((m) => m.name === name);
        const value = metric?.values?.[0]?.value ?? metric?.total_value?.value;
        return typeof value === 'number' ? value : null;
      };
      try {
        const body = await graphGet<InsightsResponse>(`${story.id}/insights`, {
          metric: wanted.map(([name]) => name).join(','),
          access_token: token,
        }, fetchFn);
        for (const [name, field] of wanted) insights[field] = readMetric(body, name);
      } catch {
        for (const [name, field] of wanted) {
          try {
            const body = await graphGet<InsightsResponse>(`${story.id}/insights`, {
              metric: name, access_token: token,
            }, fetchFn);
            insights[field] = readMetric(body, name);
          } catch { /* métrica não entregue neste Story */ }
        }
      }
      posts.push({
        externalId: story.id,
        caption: encodeStoryInsights(insights),
        permalink: story.permalink ?? null,
        mediaType: 'STORY',
        thumbnailUrl: story.thumbnail_url ?? story.media_url ?? null,
        publishedAt: story.timestamp ?? null,
        likes: null,
        comments: insights.replies,
        shares: null,
        storyInsights: insights,
      });
    };
    for (let i = 0; i < storyList.length; i += 4) {
      await Promise.all(storyList.slice(i, i + 4).map(syncStory));
    }
  } catch (err) {
    unavailable.push(`Stories: a Meta não entregou nesta conta — detalhe: ${friendlyMetaError(err)}`);
  }

  return {
    followers: profile.followers_count ?? null,
    following: profile.follows_count ?? null,
    postsCount: profile.media_count ?? null,
    daily,
    posts,
    audience: await audiencePromise,
    unavailable,
  };
}

export async function syncFacebookPageAsset(
  assetId: string, token: string, fetchFn: FetchFn = defaultFetch, now = new Date(),
  opts?: { altToken?: string | null },
): Promise<AssetSyncResult> {
  const unavailable: string[] = [];
  const profile = await graphGetWithFieldFallbacks<{
    followers_count?: number; fan_count?: number;
  }>(assetId, ['followers_count', 'fan_count'], token, fetchFn);
  const audiencePromise = fetchFacebookAudience(assetId, token, fetchFn, now);
  const until = Math.floor(now.getTime() / 1000);
  const since = until - 30 * 24 * 3600;
  // Graph v25: page_impressions/page_impressions_unique foram
  // aposentadas; vigentes são page_media_view (visualizações) e
  // page_total_media_view_unique (alcance). page_post_engagements segue.
  const series = await insightsTolerant(
    `${assetId}/insights`,
    ['page_total_media_view_unique', 'page_media_view', 'page_post_engagements'],
    token, since, until, fetchFn, unavailable,
  );
  const daily: AssetSyncResult['daily'] = {};
  mergeSeries(daily, series.page_total_media_view_unique, 'reach');
  mergeSeries(daily, series.page_media_view, 'views');
  mergeSeries(daily, series.page_post_engagements, 'engagement');
  // Histórico de seguidores da Página (total por dia, nome vigente
  // page_follows; page_fans nas contas/versões antigas).
  const followersHistory = await insightsFirstOf(
    `${assetId}/insights`, ['page_follows', 'page_fans'],
    token, since, until, fetchFn, unavailable,
  );
  mergeSeries(daily, followersHistory, 'followers');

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
    // Insights por post da Página (nomes vigentes Graph v25).
    await attachPostInsights(posts, () => [
      ['post_total_media_view_unique', 'reach'],
      ['post_media_view', 'views'],
    ], token, fetchFn, unavailable, opts?.altToken);
  } catch (err) {
    unavailable.push(`${summarizeUnavailable('posts recentes:')} — detalhe: ${friendlyMetaError(err)}`);
  }

  return {
    followers: profile.followers_count ?? profile.fan_count ?? null,
    following: null,
    postsCount: null,
    daily,
    posts,
    audience: await audiencePromise,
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
