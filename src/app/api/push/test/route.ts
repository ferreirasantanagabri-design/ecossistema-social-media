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
      message: onlyEndpoint
        ? 'Esse aparelho não está mais registrado para notificações. '
          + 'Ative de novo nele, em Configurações → Notificações push.'
        : all.length > 0
          ? 'Todos os aparelhos estão pausados. Retome um na lista abaixo '
            + 'ou teste um aparelho específico.'
          : 'Nenhum aparelho ativado ainda. Toque em “Ativar neste aparelho” primeiro.',
    }, 404);
  }

  const summary = await sendPushToSubscriptions(subscriptions, {
    title: 'Kaules Studio',
    body: 'Teste de notificação\n🔔 Push de teste — está funcionando.',
    url: '/gestor?view=configuracoes',
    tag: `ecossistema-teste-${Date.now()}`,
  });

  if (summary.deadEndpoints.length > 0) {
    await supabase.from('push_subscriptions')
      .delete()
      .in('endpoint', summary.deadEndpoints)
      .then(() => undefined, () => undefined);
  }

  // Erro honesto em português: o gestor precisa saber O QUE fazer, não
  // só que "não chegou". Assinatura morta já foi apagada acima.
  const dead = summary.deadEndpoints.length;
  const firstFailure = summary.failures.find(
    (failure) => !summary.deadEndpoints.includes(failure.endpoint),
  );
  let message = '';
  if (summary.sent > 0) {
    message = `Teste entregue ao serviço de push de ${summary.sent} aparelho(s). `
      + 'Olhe a tela de bloqueio/central de notificações.';
    if (dead > 0) {
      message += ` ${dead} assinatura(s) expirada(s) foi(ram) removida(s) da lista — `
        + 'ative de novo naquele aparelho se quiser voltar a receber.';
    } else if (summary.failed > 0) {
      message += ` ${summary.failed} aparelho(s) recusou(ram) o envio.`;
    }
  } else if (dead > 0 && summary.failed === 0) {
    message = 'A assinatura desse aparelho expirou (o navegador trocou ou '
      + 'cancelou o registro) e já foi removida da lista. Abra o Ecossistema '
      + 'nele e toque em “Ativar neste aparelho” para registrar de novo.';
  } else if (firstFailure?.statusCode === 401 || firstFailure?.statusCode === 403) {
    message = 'O serviço de push recusou a assinatura (chave de notificação '
      + 'divergente). Desative e ative de novo neste aparelho para gerar uma '
      + 'assinatura nova.';
  } else if (firstFailure?.statusCode === 429) {
    message = 'O serviço de push pediu para aguardar (limite de envios). '
      + 'Espere um minuto e teste de novo.';
  } else {
    message = 'O serviço de push não aceitou o envio'
      + (firstFailure?.statusCode ? ` (código ${firstFailure.statusCode})` : '')
      + '. Confira a conexão do aparelho, desative e ative de novo nele e '
      + 'teste outra vez.';
  }
  if (summary.sent === 0) {
    console.error('[push/test] nenhum envio aceito:', summary.failures
      .map((failure) => `${failure.statusCode}:${failure.detail}`).join(' | ').slice(0, 300));
    return json({
      ok: false, error: 'PUSH_SEND_FAILED', message,
      sent: 0, failed: summary.failed, total: subscriptions.length, dead,
    }, 502);
  }
  return json({
    ok: true,
    sent: summary.sent,
    failed: summary.failed,
    total: subscriptions.length,
    dead,
    message,
  });
}
