import { getSupabaseBrowser } from '@/lib/supabase/browser';
import { getDeviceKey } from '@/lib/devices';

/**
 * Web Push no navegador do gestor.
 *
 * Fluxo: permissão (só após gesto) → assinatura do navegador
 * (pushManager.subscribe com a chave pública VAPID) → salva em
 * public.push_subscriptions (RLS: só as próprias). Vários aparelhos por
 * usuário: cada navegador/aparelho tem sua linha (endpoint único).
 *
 * No iPhone, push só existe com o app adicionado à Tela de Início
 * (iOS 16.4+) e aberto pelo ícone — no Safari solto a API nem aparece.
 */

export class PushSetupError extends Error {
  readonly code = 'PUSH_SQL_PENDING';
}

export const PUSH_SQL_PENDING_MESSAGE =
  'Falta rodar o SQL único (portal + push) no Supabase: a tabela de '
  + 'assinaturas de notificação ainda não existe. Rode o arquivo uma vez '
  + 'no SQL Editor e volte aqui — o resto do sistema não é afetado.';

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === '42P01'
    || error.code === 'PGRST205'
    || /push_subscriptions/i.test(error.message ?? '');
}

export function isPushSupported(): boolean {
  return typeof window !== 'undefined'
    && 'serviceWorker' in navigator
    && typeof PushManager !== 'undefined'
    && typeof Notification !== 'undefined';
}

export function isIOS(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent)
    // iPad moderno se apresenta como Mac, mas tem toque.
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

/** App aberto pelo ícone da tela inicial (standalone), não pelo Safari. */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export interface PushDeviceState {
  supported: boolean;
  ios: boolean;
  standalone: boolean;
  permission: NotificationPermission | 'unsupported';
  /** Endpoint da assinatura deste aparelho, se já assinado. */
  endpoint: string | null;
  /** Tabela ainda não existe (SQL não rodado). */
  sqlPending: boolean;
  /** Quantos aparelhos do usuário estão registrados (null = não deu pra saber). */
  deviceCount: number | null;
}

export async function readPushDeviceState(): Promise<PushDeviceState> {
  const base: PushDeviceState = {
    supported: isPushSupported(),
    ios: isIOS(),
    standalone: isStandalone(),
    permission: isPushSupported() ? Notification.permission : 'unsupported',
    endpoint: null,
    sqlPending: false,
    deviceCount: null,
  };
  if (base.supported) {
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      base.endpoint = subscription?.endpoint ?? null;
    } catch { /* sem registro ainda: estado segue sem assinatura */ }
  }
  try {
    // GET (não HEAD): em erro, o corpo com o código PGRST205/42P01 precisa
    // chegar — resposta HEAD descarta o corpo e o estado "SQL pendente"
    // nunca seria detectado.
    const { count, error } = await getSupabaseBrowser()
      .from('push_subscriptions')
      .select('id', { count: 'exact' })
      .limit(1);
    if (error) {
      if (isMissingTableError(error)) base.sqlPending = true;
    } else {
      base.deviceCount = count ?? 0;
    }
  } catch { /* contagem é informativa */ }
  return base;
}

function vapidPublicKey(): string {
  const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!key) {
    throw new Error(
      'A chave pública de notificações (NEXT_PUBLIC_VAPID_PUBLIC_KEY) não '
      + 'está configurada na Vercel. Cadastre as variáveis de push e faça redeploy.',
    );
  }
  return key;
}

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const normalized = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(normalized);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

async function saveSubscription(ownerId: string, subscription: PushSubscription): Promise<void> {
  const json = subscription.toJSON();
  const p256dh = json.keys?.p256dh;
  const auth = json.keys?.auth;
  if (!json.endpoint || !p256dh || !auth) {
    throw new Error('O navegador não entregou a assinatura completa. Tente de novo.');
  }
  // Preserva o "pausado" escolhido na lista de aparelhos: a sincronização
  // silenciosa não pode reativar sozinha um aparelho pausado pelo gestor.
  // (O estado mora em keys.paused — sem coluna nova, sem SQL novo; o
  // disparo e o teste leem e respeitam.)
  let paused = false;
  try {
    const { data: existing } = await getSupabaseBrowser()
      .from('push_subscriptions')
      .select('keys')
      .eq('endpoint', json.endpoint)
      .maybeSingle();
    paused = (existing?.keys as { paused?: boolean } | null)?.paused === true;
  } catch { /* sem linha ainda: segue ativo */ }
  const row = {
    owner_id: ownerId,
    endpoint: json.endpoint,
    keys: paused ? { p256dh, auth, paused: true } : { p256dh, auth },
    user_agent: navigator.userAgent.slice(0, 300),
    updated_at: new Date().toISOString(),
  };
  // Vínculo com o aparelho/sessão (coluna device_key do SQL de aparelhos).
  // Antes desse SQL, a coluna não existe: tenta com vínculo e, se o banco
  // recusar a coluna, salva sem — o push nunca quebra por causa disso.
  let { error } = await getSupabaseBrowser()
    .from('push_subscriptions')
    .upsert({ ...row, device_key: getDeviceKey() }, { onConflict: 'endpoint' });
  if (error && (error.code === 'PGRST204' || error.code === '42703'
    || /device_key/i.test(error.message ?? ''))) {
    ({ error } = await getSupabaseBrowser()
      .from('push_subscriptions')
      .upsert(row, { onConflict: 'endpoint' }));
  }
  if (error) {
    if (isMissingTableError(error)) throw new PushSetupError(PUSH_SQL_PENDING_MESSAGE);
    throw new Error(`Não consegui salvar este aparelho: ${error.message}`);
  }
}

/**
 * Ativa o push NESTE aparelho. Deve ser chamado de um gesto do usuário
 * (clique/toque): é aqui que o navegador mostra o pedido de permissão.
 */
export async function activatePushOnThisDevice(ownerId: string): Promise<void> {
  if (!isPushSupported()) {
    throw new Error('Este navegador não suporta notificações push.');
  }
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error(
      permission === 'denied'
        ? 'Permissão negada. Reative nas configurações do aparelho/navegador e tente de novo.'
        : 'Permissão não concedida. Toque em ativar e aceite o pedido do navegador.',
    );
  }
  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      // A lib de tipos pede BufferSource; o Uint8Array recém-criado serve.
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey()) as BufferSource,
    });
  }
  await saveSubscription(ownerId, subscription);
}

/** Desativa neste aparelho: apaga a linha no banco e cancela a assinatura. */
export async function deactivatePushOnThisDevice(): Promise<void> {
  if (!isPushSupported()) return;
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();
  if (subscription) {
    const { error } = await getSupabaseBrowser()
      .from('push_subscriptions')
      .delete()
      .eq('endpoint', subscription.endpoint);
    if (error && !isMissingTableError(error)) {
      throw new Error(`Não consegui remover este aparelho: ${error.message}`);
    }
    await subscription.unsubscribe();
  }
}

/**
 * Sincronização silenciosa ao abrir o painel: se a permissão já foi
 * concedida e existe assinatura, garante que ela está salva no banco
 * (cobre rotação de endpoint e SQL rodado depois da ativação).
 * Nunca pede permissão e nunca quebra o painel.
 */
export async function syncPushSubscriptionSilently(ownerId: string): Promise<void> {
  try {
    if (!ownerId || !isPushSupported() || Notification.permission !== 'granted') return;
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (subscription) await saveSubscription(ownerId, subscription);
  } catch { /* silencioso de propósito */ }
}

export interface PushTestResult {
  sent: number;
  total: number;
  failed: number;
  /** Assinaturas expiradas que o servidor já removeu da lista. */
  dead: number;
  /** Resumo honesto do servidor (ex.: por que um aparelho não recebeu). */
  message: string;
}

/** Pede ao servidor uma notificação de teste só pras assinaturas do usuário. */
export async function sendPushTest(endpoint?: string): Promise<PushTestResult> {
  const { data } = await getSupabaseBrowser().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Faça login para enviar a notificação de teste.');
  let response: Response;
  try {
    response = await fetch('/api/push/test', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(endpoint ? { endpoint } : {}),
      // Sem teto, um serviço de push travado deixava o botão girando pra sempre.
      signal: AbortSignal.timeout(25_000),
    });
  } catch {
    throw new Error('O teste demorou demais e foi cancelado. Confira a conexão '
      + 'e tente de novo — se repetir, desative e ative o push neste aparelho.');
  }
  const body = await response.json().catch(() => ({})) as {
    ok?: boolean; sent?: number; total?: number; failed?: number;
    dead?: number; error?: string; message?: string;
  };
  if (!response.ok || !body.ok) {
    if (body.error === 'PUSH_SQL_PENDING') throw new PushSetupError(PUSH_SQL_PENDING_MESSAGE);
    throw new Error(body.message || 'Não consegui enviar a notificação de teste.');
  }
  return {
    sent: body.sent ?? 0,
    total: body.total ?? 0,
    failed: body.failed ?? 0,
    dead: body.dead ?? 0,
    message: body.message ?? '',
  };
}


/* ---------- aparelhos registrados (Configurações → Notificações push) ---------- */

export interface PushDevice {
  id: string;
  endpoint: string;
  userAgent: string | null;
  createdAt: string;
  updatedAt: string;
  /** Pausado pelo gestor: continua registrado, mas não recebe push. */
  paused: boolean;
  /** Aparelho/sessão de onde a assinatura veio (null = anterior ao vínculo). */
  deviceKey: string | null;
}

export async function listPushDevices(): Promise<PushDevice[]> {
  // device_key só existe depois do SQL de aparelhos: se a coluna faltar,
  // lista sem vínculo em vez de quebrar a tela.
  let { data, error } = await getSupabaseBrowser()
    .from('push_subscriptions')
    .select('id, endpoint, user_agent, created_at, updated_at, keys, device_key')
    .order('created_at', { ascending: true });
  if (error && (error.code === 'PGRST204' || error.code === '42703'
    || /device_key/i.test(error.message ?? ''))) {
    ({ data, error } = await getSupabaseBrowser()
      .from('push_subscriptions')
      .select('id, endpoint, user_agent, created_at, updated_at, keys')
      .order('created_at', { ascending: true }) as typeof data extends never ? never : { data: typeof data; error: typeof error });
  }
  if (error) {
    if (isMissingTableError(error)) throw new PushSetupError(PUSH_SQL_PENDING_MESSAGE);
    throw new Error(`Não consegui listar os aparelhos: ${error.message}`);
  }
  return (data ?? []).map((row) => ({
    id: row.id as string,
    endpoint: row.endpoint as string,
    userAgent: (row.user_agent as string | null) ?? null,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
    paused: (row.keys as { paused?: boolean } | null)?.paused === true,
    deviceKey: ((row as { device_key?: string | null }).device_key) ?? null,
  }));
}

/** Pausa/retoma um aparelho registrado (vale pra qualquer aparelho da conta). */
export async function setPushDevicePaused(deviceId: string, paused: boolean): Promise<void> {
  const supabase = getSupabaseBrowser();
  const { data, error: readError } = await supabase
    .from('push_subscriptions')
    .select('keys')
    .eq('id', deviceId)
    .maybeSingle();
  if (readError || !data) {
    throw new Error('Não encontrei esse aparelho. Atualize a lista e tente de novo.');
  }
  const keys = { ...(data.keys as Record<string, unknown>), paused };
  const { error } = await supabase
    .from('push_subscriptions')
    .update({ keys })
    .eq('id', deviceId);
  if (error) throw new Error(`Não consegui ${paused ? 'pausar' : 'retomar'} o aparelho: ${error.message}`);
}

/**
 * Desconecta um aparelho: apaga a assinatura. Se for o aparelho atual,
 * cancela também a assinatura local do navegador.
 */
export async function removePushDevice(device: PushDevice, isCurrent: boolean): Promise<void> {
  const { error } = await getSupabaseBrowser()
    .from('push_subscriptions')
    .delete()
    .eq('id', device.id);
  if (error && !isMissingTableError(error)) {
    throw new Error(`Não consegui desconectar o aparelho: ${error.message}`);
  }
  if (isCurrent && isPushSupported()) {
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription && subscription.endpoint === device.endpoint) {
        await subscription.unsubscribe();
      }
    } catch { /* linha já apagada; assinatura local órfã não recebe nada */ }
  }
}

export interface PushDeviceDescription {
  kind: 'phone' | 'tablet' | 'desktop';
  name: string;
}

/** Nome amigável a partir do user-agent salvo na ativação. */
export function describePushDevice(userAgent: string | null): PushDeviceDescription {
  const ua = userAgent ?? '';
  const browser = /edg\//i.test(ua) ? 'Edge'
    : /firefox|fxios/i.test(ua) ? 'Firefox'
    : /crios|chrome|chromium/i.test(ua) ? 'Chrome'
    : /safari/i.test(ua) ? 'Safari'
    : 'Navegador';
  if (/iphone/i.test(ua)) return { kind: 'phone', name: `iPhone · ${browser}` };
  if (/ipad/i.test(ua)) return { kind: 'tablet', name: `iPad · ${browser}` };
  if (/android/i.test(ua)) {
    const model = ua.match(/;\s*([^;)]+?)\s+build\//i)?.[1]?.trim();
    const tablet = !/mobile/i.test(ua);
    return {
      kind: tablet ? 'tablet' : 'phone',
      name: `${model && model.length <= 28 ? model : 'Android'} · ${browser}`,
    };
  }
  if (/windows/i.test(ua)) return { kind: 'desktop', name: `Computador Windows · ${browser}` };
  if (/macintosh|mac os/i.test(ua)) return { kind: 'desktop', name: `Mac · ${browser}` };
  if (/linux/i.test(ua)) return { kind: 'desktop', name: `Computador Linux · ${browser}` };
  return { kind: 'desktop', name: `Aparelho · ${browser}` };
}
