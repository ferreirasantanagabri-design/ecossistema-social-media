import { isMissingMetricsTable, METRICS_SQL_MESSAGE, metricsJson, requireManager } from '@/lib/metricsServer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Vincula/desvincula um ativo autorizado a um cliente, ou desconecta. */
export async function POST(request: Request) {
  const auth = await requireManager(request);
  if ('response' in auth) return auth.response;
  let body: { connectionId?: unknown; clientId?: unknown; disconnect?: unknown };
  try { body = await request.json(); } catch { body = {}; }
  const connectionId = typeof body.connectionId === 'string' ? body.connectionId : '';
  if (!connectionId) {
    return metricsJson({ ok: false, error: 'BAD_REQUEST', message: 'Conexão não informada.' }, 400);
  }

  if (body.disconnect === true) {
    const { error } = await auth.supabase.from('metrics_connections')
      .delete().eq('id', connectionId).eq('owner_id', auth.userId);
    if (error) {
      if (isMissingMetricsTable(error)) {
        return metricsJson({ ok: false, error: 'METRICS_SQL_PENDING', message: METRICS_SQL_MESSAGE }, 503);
      }
      return metricsJson({ ok: false, error: 'DELETE_FAILED', message: 'Não consegui desconectar. Tente de novo.' }, 502);
    }
    return metricsJson({ ok: true, disconnected: true });
  }

  const clientId = typeof body.clientId === 'string' && body.clientId ? body.clientId : null;
  const { error } = await auth.supabase.from('metrics_connections')
    .update({ client_id: clientId, updated_at: new Date().toISOString() })
    .eq('id', connectionId).eq('owner_id', auth.userId);
  if (error) {
    if (isMissingMetricsTable(error)) {
      return metricsJson({ ok: false, error: 'METRICS_SQL_PENDING', message: METRICS_SQL_MESSAGE }, 503);
    }
    return metricsJson({ ok: false, error: 'SAVE_FAILED', message: 'Não consegui vincular. Tente de novo.' }, 502);
  }
  // Snapshots já gravados acompanham o vínculo pro dashboard recortar certo.
  await auth.supabase.from('metrics_snapshots')
    .update({ client_id: clientId }).eq('connection_id', connectionId).eq('owner_id', auth.userId);
  return metricsJson({ ok: true });
}
