import * as webpush from 'web-push';

/**
 * Envio de Web Push no servidor (rotas /api/push/*).
 *
 * Chaves VAPID: a pública vai pro navegador (NEXT_PUBLIC_VAPID_PUBLIC_KEY);
 * a privada (VAPID_PRIVATE_KEY) e o segredo do dispatch
 * (PUSH_DISPATCH_SECRET) vivem SÓ nas variáveis de ambiente da Vercel —
 * nunca no repositório, nunca no navegador. Sem service_role: o banco é
 * acessado por RPCs security definer que conferem o segredo (dispatch)
 * ou pela sessão do próprio usuário (teste).
 */

export interface PushSubscriptionRow {
  endpoint: string;
  keys: { p256dh: string; auth: string; paused?: boolean };
}

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
}

export function isPushServerConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
    && process.env.VAPID_PRIVATE_KEY
    && process.env.VAPID_SUBJECT,
  );
}

let vapidReady = false;
function ensureVapid(): void {
  if (vapidReady) return;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) {
    throw new Error('PUSH_NOT_CONFIGURED');
  }
  webpush.setVapidDetails(subject, publicKey, privateKey);
  vapidReady = true;
}

export interface PushSendSummary {
  sent: number;
  failed: number;
  /** Endpoints mortos (404/410): assinatura cancelada/expirada, apagar do banco. */
  deadEndpoints: string[];
}

export async function sendPushToSubscriptions(
  subscriptions: PushSubscriptionRow[],
  payload: PushPayload,
): Promise<PushSendSummary> {
  ensureVapid();
  const summary: PushSendSummary = { sent: 0, failed: 0, deadEndpoints: [] };
  const body = JSON.stringify(payload);
  await Promise.all(subscriptions.map(async (subscription) => {
    try {
      await webpush.sendNotification(
        { endpoint: subscription.endpoint, keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth } },
        body,
        { TTL: 24 * 60 * 60, urgency: 'high' },
      );
      summary.sent += 1;
    } catch (err) {
      const statusCode = (err as { statusCode?: number })?.statusCode;
      if (statusCode === 404 || statusCode === 410) {
        summary.deadEndpoints.push(subscription.endpoint);
      } else {
        summary.failed += 1;
      }
    }
  }));
  return summary;
}
