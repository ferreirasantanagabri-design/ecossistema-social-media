import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import {
  isPushServerConfigured, sendPushToSubscriptions,
  type PushSubscriptionRow,
} from '@/lib/pushServer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Notificação de teste (Configurações → Notificações push).
 * Autenticada pela sessão do gestor: o token do Supabase vem no header,
 * o usuário é conferido e o envio vai SÓ pras assinaturas dele (RLS).
 * Assinaturas mortas (404/410) são apagadas aqui também.
 */

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  const header = request.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) {
    return json({ ok: false, error: 'UNAUTHORIZED', message: 'Faça login para enviar o teste.' }, 401);
  }
  if (!isPushServerConfigured()) {
    return json({
      ok: false,
      error: 'PUSH_NOT_CONFIGURED',
      message: 'As chaves de notificação (VAPID) ainda não estão configuradas na Vercel.',
    }, 503);
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    return json({ ok: false, error: 'SUPABASE_NOT_CONFIGURED', message: 'Supabase não configurado.' }, 503);
  }

  const supabase = createClient(url, anonKey, {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: userData, error: userError } = await supabase.auth.getUser(token);
  if (userError || !userData.user) {
    return json({ ok: false, error: 'UNAUTHORIZED', message: 'Sessão expirada. Faça login de novo.' }, 401);
  }

  const { data, error } = await supabase
    .from('push_subscriptions')
    .select('endpoint, keys')
    .eq('owner_id', userData.user.id);
  if (error) {
    if (error.code === '42P01' || error.code === 'PGRST205'
      || /push_subscriptions/i.test(error.message ?? '')) {
      return json({ ok: false, error: 'PUSH_SQL_PENDING' }, 503);
    }
    console.error('[push/test] leitura de assinaturas falhou:', error.code ?? 'sem código');
    return json({
      ok: false, error: 'READ_FAILED',
      message: 'Não consegui ler os aparelhos registrados. Tente de novo.',
    }, 502);
  }

  // Teste por aparelho: com endpoint no corpo, vai só pra ele (mesmo
  // pausado — foi pedido explícito). Sem endpoint, pula os pausados.
  let onlyEndpoint = '';
  try {
    const body = await request.json() as { endpoint?: unknown };
    if (typeof body.endpoint === 'string') onlyEndpoint = body.endpoint;
  } catch { /* sem corpo: teste geral */ }
  const all = (data ?? []) as PushSubscriptionRow[];
  const subscriptions = onlyEndpoint
    ? all.filter((sub) => sub.endpoint === onlyEndpoint)
    : all.filter((sub) => sub.keys?.paused !== true);
  if (subscriptions.length === 0) {
    return json({
      ok: false,
      error: 'NO_SUBSCRIPTION',
      message: 'Nenhum aparelho ativado ainda. Toque em “Ativar neste aparelho” primeiro.',
    }, 404);
  }

  const summary = await sendPushToSubscriptions(subscriptions, {
    title: 'Teste de notificação',
    body: '🔔 Push de teste do Ecossistema — está funcionando.',
    url: '/gestor?view=configuracoes',
    tag: `ecossistema-teste-${Date.now()}`,
  });

  if (summary.deadEndpoints.length > 0) {
    await supabase.from('push_subscriptions')
      .delete()
      .in('endpoint', summary.deadEndpoints)
      .then(() => undefined, () => undefined);
  }

  return json({
    ok: true,
    sent: summary.sent,
    failed: summary.failed,
    total: subscriptions.length,
    dead: summary.deadEndpoints.length,
  });
}
