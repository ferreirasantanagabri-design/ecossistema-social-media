import { metaEnvStatus } from '@/lib/metaMetrics';
import { isMissingMetricsTable, metricsJson, requireManager } from '@/lib/metricsServer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Estado das métricas pro gestor: configuração do app (só nomes que
 * faltam, nunca valores), conexões (sem token), snapshots e posts.
 */
export async function GET(request: Request) {
  const auth = await requireManager(request);
  if ('response' in auth) return auth.response;
  const envStatus = metaEnvStatus();

  const connections = await auth.supabase
    .from('metrics_connections')
    .select('id, provider, asset_type, asset_id, asset_name, asset_handle, client_id, status, last_sync_at, last_error, created_at')
    .eq('owner_id', auth.userId)
    .order('asset_type')
    .order('asset_name');
  if (connections.error) {
    if (isMissingMetricsTable(connections.error)) {
      return metricsJson({
        ok: true, configured: envStatus.configured, missing: envStatus.missing,
        redirectUri: envStatus.redirectUri, configIdPresent: envStatus.configIdPresent, sqlPending: true,
        connections: [], snapshots: [], posts: [],
      });
    }
    console.error('[metrics/status] leitura falhou:', connections.error.code ?? 'sem código');
    return metricsJson({ ok: false, error: 'READ_FAILED', message: 'Não consegui ler as conexões de métricas.' }, 502);
  }

  // 185 dias: período de 90 + período anterior de mesma duração
  // pra variação do dashboard ter base real dos dois lados.
  const since = new Date(Date.now() - 185 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  const [snapshots, posts] = await Promise.all([
    auth.supabase.from('metrics_snapshots')
      .select('id, connection_id, client_id, snapshot_date, followers, following, posts_count, reach, views, engagement, unavailable, captured_at')
      .eq('owner_id', auth.userId)
      .gte('snapshot_date', since)
      .order('snapshot_date', { ascending: true }),
    auth.supabase.from('metrics_posts')
      .select('id, connection_id, external_id, caption, permalink, media_type, thumbnail_url, published_at, likes, comments, shares')
      .eq('owner_id', auth.userId)
      .order('published_at', { ascending: false })
      .limit(60),
  ]);

  return metricsJson({
    ok: true,
    configured: envStatus.configured,
    missing: envStatus.missing,
    redirectUri: envStatus.redirectUri,
    configIdPresent: envStatus.configIdPresent,
    sqlPending: false,
    connections: connections.data ?? [],
    snapshots: snapshots.data ?? [],
    posts: posts.data ?? [],
  });
}
