import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getSupabaseServer } from '@/lib/supabase/server';
import {
  isPushServerConfigured, sendPushToSubscriptions,
  type PushSubscriptionRow,
} from '@/lib/pushServer';
import { buildPushPayload } from '@/lib/pushFormat';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Disparo automático do push de aprovação/ajuste.
 *
 * Quem chama: trigger no Supabase (pg_net) quando o cliente aprova ou
 * pede ajuste pelo link público e a linha entra em `activity`. O trigger
 * manda o segredo forte no header Authorization; aqui ele é conferido
 * contra PUSH_DISPATCH_SECRET (env da Vercel) e de novo dentro do banco,
 * na RPC security definer claim_push_dispatch — sem service_role.
 *
 * Idempotência: a RPC "reivindica" o evento (push_claimed_at) de forma
 * atômica e, ao final, finish_push_dispatch marca push_dispatched_at.
 * Chamada repetida do mesmo evento não duplica notificação; evento
 * reivindicado e não finalizado volta a ficar disponível em 5 minutos
 * e é varrido no próximo disparo (janela de 24h).
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function secretMatches(provided: string, expected: string): boolean {
  const a = createHash('sha256').update(provided).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

interface ClaimedEvent {
  activity_id: string;
  event: string;
  client_id: string | null;
  post_id: string | null;
  client_name: string | null;
  post_title: string | null;
  detail: string | null;
  subscriptions: PushSubscriptionRow[];
}

export async function POST(request: Request) {
  const header = request.headers.get('authorization') ?? '';
  const provided = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!provided) return json({ ok: false, error: 'UNAUTHORIZED' }, 401);

  const expected = process.env.PUSH_DISPATCH_SECRET;
  if (!expected) return json({ ok: false, error: 'PUSH_NOT_CONFIGURED' }, 503);
  if (!secretMatches(provided, expected)) {
    return json({ ok: false, error: 'UNAUTHORIZED' }, 401);
  }
  if (!isPushServerConfigured()) {
    return json({ ok: false, error: 'PUSH_NOT_CONFIGURED' }, 503);
  }

  let activityId = '';
  try {
    const body = await request.json() as { activity_id?: unknown };
    activityId = typeof body.activity_id === 'string' ? body.activity_id : '';
  } catch { /* corpo inválido cai na validação abaixo */ }
  if (!UUID_RE.test(activityId)) return json({ ok: false, error: 'ACTIVITY_ID_INVALID' }, 400);

  const supabase = getSupabaseServer();
  const { data, error } = await supabase.rpc('claim_push_dispatch', {
    p_secret: expected,
    p_activity_id: activityId,
  });
  if (error) {
    const message = error.message ?? '';
    if (/PUSH_SECRET_MISMATCH/i.test(message)) {
      // Segredo da Vercel ≠ segredo gravado pelo SQL: avisa sem vazar valor.
      console.error('[push/dispatch] segredo divergente entre Vercel e banco');
      return json({ ok: false, error: 'PUSH_SECRET_DIVERGENT' }, 409);
    }
    if (error.code === 'PGRST202' || /claim_push_dispatch/i.test(message)) {
      return json({ ok: false, error: 'PUSH_SQL_PENDING' }, 503);
    }
    console.error('[push/dispatch] claim falhou:', error.code ?? 'sem código');
    return json({ ok: false, error: 'CLAIM_FAILED' }, 502);
  }

  const claim = (data ?? {}) as { status?: string; events?: ClaimedEvent[] };
  const events = Array.isArray(claim.events) ? claim.events : [];
  if (events.length === 0) {
    return json({ ok: true, status: claim.status ?? 'nothing', claimed: 0, sent: 0 });
  }

  const claimedIds = events.map((event) => event.activity_id);
  try {
    let sent = 0;
    let failed = 0;
    const deadEndpoints: string[] = [];
    for (const event of events) {
      // Aparelho pausado na lista de Configurações não recebe push.
      const subscriptions = (Array.isArray(event.subscriptions) ? event.subscriptions : [])
        .filter((sub) => sub.keys?.paused !== true);
      if (subscriptions.length === 0) continue;
      const summary = await sendPushToSubscriptions(subscriptions, buildPushPayload(event));
      sent += summary.sent;
      failed += summary.failed;
      deadEndpoints.push(...summary.deadEndpoints);
    }
    /* Não consome o evento sem entregar (30/12): falha transitória ou
       nenhum aparelho alcançável libera a reivindicação pra varredura
       do próximo disparo tentar de novo (janela de 24h), em vez de
       marcar despachado e perder o push pra sempre. */
    if (sent === 0 && (failed > 0 || deadEndpoints.length === 0)) {
      await supabase.rpc('fail_push_dispatch', {
        p_secret: expected,
        p_activity_ids: claimedIds,
      }).then(() => undefined, () => undefined);
      console.error('[push/dispatch] nada entregue; evento liberado pra nova tentativa');
      return json({ ok: false, error: 'NOT_DELIVERED', claimed: events.length, sent, failed }, 502);
    }
    const { error: finishError } = await supabase.rpc('finish_push_dispatch', {
      p_secret: expected,
      p_activity_ids: claimedIds,
      p_dead_endpoints: [...new Set(deadEndpoints)],
    });
    if (finishError) {
      // Push já saiu; sem finalizar, o evento expira a reivindicação em
      // 5 min e pode ser varrido de novo — duplicação rara e limitada.
      console.error('[push/dispatch] finish falhou:', finishError.code ?? 'sem código');
    }
    return json({
      ok: true,
      status: 'dispatched',
      claimed: events.length,
      sent,
      failed,
      dead: new Set(deadEndpoints).size,
    });
  } catch (err) {
    console.error('[push/dispatch] envio falhou:', err instanceof Error ? err.message : 'erro');
    // Libera a reivindicação pra um próximo disparo tentar de novo.
    await supabase.rpc('fail_push_dispatch', {
      p_secret: expected,
      p_activity_ids: claimedIds,
    }).then(() => undefined, () => undefined);
    return json({ ok: false, error: 'SEND_FAILED' }, 502);
  }
}
