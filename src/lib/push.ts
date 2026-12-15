import { getSupabaseBrowser } from '@/lib/supabase/browser';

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
  const { error } = await getSupabaseBrowser()
    .from('push_subscriptions')
    .upsert({
      owner_id: ownerId,
      endpoint: json.endpoint,
      keys: { p256dh, auth },
      user_agent: navigator.userAgent.slice(0, 300),
      updated_at: new Date().toISOString(),
    }, { onConflict: 'endpoint' });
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
}

/** Pede ao servidor uma notificação de teste só pras assinaturas do usuário. */
export async function sendPushTest(): Promise<PushTestResult> {
  const { data } = await getSupabaseBrowser().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Faça login para enviar a notificação de teste.');
  const response = await fetch('/api/push/test', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  const body = await response.json().catch(() => ({})) as {
    ok?: boolean; sent?: number; total?: number; error?: string; message?: string;
  };
  if (!response.ok || !body.ok) {
    if (body.error === 'PUSH_SQL_PENDING') throw new PushSetupError(PUSH_SQL_PENDING_MESSAGE);
    throw new Error(body.message || 'Não consegui enviar a notificação de teste.');
  }
  return { sent: body.sent ?? 0, total: body.total ?? 0 };
}
