import {
  decodeDailyExtra, decodePostCaption, decryptSecret, encodeDailyExtra,
  encodePostCaption, friendlyMetaError, readMetaEnv,
  syncFacebookPageAsset, syncInstagramAsset, type AssetSyncResult,
} from '@/lib/metaMetrics';
import { isMissingMetricsTable, METRICS_SQL_MESSAGE, metricsJson, requireManager } from '@/lib/metricsServer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Sincroniza as conexões Meta do gestor: perfil + insights diários (30d)
 * + posts recentes. Grava snapshot datado por dia (upsert), posts e —
 * quando o ativo está vinculado a um cliente — o mês atual na tabela
 * metrics que o portal do cliente já lê. Métrica não entregue fica
 * null e o motivo vai em unavailable/last_error, sem inventar número.
 */
export async function POST(request: Request) {
  const auth = await requireManager(request);
  if ('response' in auth) return auth.response;
  const env = readMetaEnv();
  if (!env) {
    return metricsJson({ ok: false, error: 'META_NOT_CONFIGURED', message: 'O app da Meta ainda não foi configurado na Vercel.' }, 503);
  }
  let onlyId = '';
  try {
    const body = await request.json() as { connectionId?: unknown };
    if (typeof body.connectionId === 'string') onlyId = body.connectionId;
  } catch { /* sincroniza todas */ }

  let query = auth.supabase.from('metrics_connections')
    .select('id, asset_type, asset_id, asset_name, client_id, token_encrypted')
    .eq('owner_id', auth.userId);
  if (onlyId) query = query.eq('id', onlyId);
  const { data: connections, error } = await query;
  if (error) {
    if (isMissingMetricsTable(error)) {
      return metricsJson({ ok: false, error: 'METRICS_SQL_PENDING', message: METRICS_SQL_MESSAGE }, 503);
    }
    return metricsJson({ ok: false, error: 'READ_FAILED', message: `Não consegui ler as conexões (${error.code ?? 'sem código'}: ${error.message}).` }, 502);
  }
  if (!connections || connections.length === 0) {
    return metricsJson({ ok: false, error: 'NO_CONNECTION', message: onlyId ? 'A conta pedida não foi encontrada nas suas conexões. Recarregue a tela e sincronize de novo.' : 'Nenhuma conta conectada ainda. Conecte a Meta dentro do cadastro do cliente.' }, 400);
  }

  const today = new Date().toISOString().slice(0, 10);
  const results: Array<{ connectionId: string; assetName: string; ok: boolean; message?: string; unavailable?: string[] }> = [];

  // Contas em paralelo (3 por vez): sequencial estourava os 60s da
  // Vercel com várias contas (logs 2026-12-29). O cliente também pede
  // uma conta por requisição; isto protege quem pedir todas juntas.
  const syncOne = async (conn: (typeof connections)[number]) => {
    const token = decryptSecret(conn.token_encrypted ?? '', env.encryptionKey);
    if (!token) {
      results.push({ connectionId: conn.id, assetName: conn.asset_name, ok: false, message: 'Token ilegível (chave de criptografia mudou?). Reconecte a conta.' });
      return;
    }
    try {
      // Token alternativo: conta irmã do mesmo cliente (IG ligado a
      // Página guarda token da Página; IG atribuído direto guarda
      // token do sistema). Se o principal não entregar alcance por
      // publicação, o sync tenta o da irmã antes de declarar recusa.
      const sibling = conn.client_id
        ? connections.find((c) => c.id !== conn.id
          && c.client_id === conn.client_id
          && c.asset_type !== conn.asset_type)
        : undefined;
      const altToken = sibling
        ? decryptSecret(sibling.token_encrypted ?? '', env.encryptionKey)
        : null;
      const synced: AssetSyncResult = conn.asset_type === 'instagram'
        ? await syncInstagramAsset(conn.asset_id, token, undefined, new Date(), { altToken })
        : await syncFacebookPageAsset(conn.asset_id, token, undefined, new Date(), { altToken });
      // Motivo por conta: o dashboard mostra de qual conta é cada recusa.
      synced.unavailable = synced.unavailable.map((item) =>
        item.startsWith('Insights por publicação')
          ? item.replace('Insights por publicação', `Insights por publicação (${conn.asset_name})`)
          : item);

      // Snapshot de hoje carrega seguidores/seguidos/posts atuais; dias
      // anteriores recebem as métricas diárias e o histórico de
      // seguidores que a API entregou. Leitura já gravada nunca é
      // apagada por um sync novo: campo que a Meta não entregou desta
      // vez preserva o valor anterior daquele dia.
      const dates = new Set<string>([...Object.keys(synced.daily), today]);
      const { data: existingSnaps } = await auth.supabase.from('metrics_snapshots')
        .select('snapshot_date, followers, following, posts_count, reach, views, engagement, unavailable')
        .eq('connection_id', conn.id)
        .in('snapshot_date', [...dates]);
      const existingByDate = new Map(
        (existingSnaps ?? []).map((row) => [row.snapshot_date as string, row]),
      );
      const snapshotRows = [...dates].map((date) => {
        const day = synced.daily[date] ?? {};
        const prev = existingByDate.get(date);
        // Extras da conta (visitas/novos seguidores/links do perfil) no
        // marcador do unavailable, sem SQL novo; leitura antiga preservada.
        const prevExtra = decodeDailyExtra(
          (prev?.unavailable as string[] | undefined) ?? [],
        );
        // Audiência (só gestor): sempre a leitura mais recente desta
        // sincronização (Gabriel, 2026-12-29: dado antigo é
        // irrelevante) — se a Meta não entregou desta vez, grava a
        // leitura vazia de hoje e a tela mostra o estado honesto
        // curto, sem preservar leitura anterior nem histórico.
        const extra = {
          profileVisits: day.profileVisits ?? prevExtra.extra.profileVisits,
          newFollowers: day.newFollowers ?? prevExtra.extra.newFollowers,
          profileLinksTaps: day.profileLinksTaps ?? prevExtra.extra.profileLinksTaps,
          reposts: day.reposts ?? prevExtra.extra.reposts,
          audience: date === today ? (synced.audience ?? null) : null,
        };
        return {
          owner_id: auth.userId,
          connection_id: conn.id,
          client_id: conn.client_id,
          snapshot_date: date,
          followers: date === today
            ? (synced.followers ?? prev?.followers ?? null)
            : (day.followers ?? prev?.followers ?? null),
          following: date === today
            ? (synced.following ?? prev?.following ?? null)
            : (prev?.following ?? null),
          posts_count: date === today
            ? (synced.postsCount ?? prev?.posts_count ?? null)
            : (prev?.posts_count ?? null),
          reach: day.reach ?? prev?.reach ?? null,
          views: day.views ?? prev?.views ?? null,
          engagement: day.engagement ?? prev?.engagement ?? null,
          unavailable: encodeDailyExtra(
            date === today ? synced.unavailable : prevExtra.clean, extra,
          ),
          captured_at: new Date().toISOString(),
        };
      });
      const { error: snapError } = await auth.supabase.from('metrics_snapshots')
        .upsert(snapshotRows, { onConflict: 'connection_id,snapshot_date' });
      if (snapError && isMissingMetricsTable(snapError)) {
        throw new Error(METRICS_SQL_MESSAGE);
      }

      if (synced.posts.length) {
        // Audiência micro importada do app nunca é apagada pelo sync:
        // lê o manual guardado e recoloca no JSON novo do post.
        const { data: existingPosts } = await auth.supabase.from('metrics_posts')
          .select('external_id, caption')
          .eq('connection_id', conn.id)
          .in('external_id', synced.posts.map((post) => post.externalId));
        const manualByExternal = new Map((existingPosts ?? []).map((row) => [
          row.external_id as string,
          decodePostCaption(row.caption as string | null).insights?.audience?.manual ?? null,
        ]));
        for (const post of synced.posts) {
          const manual = manualByExternal.get(post.externalId);
          if (manual && post.postInsights) {
            post.postInsights = {
              ...post.postInsights,
              audience: {
                v: post.postInsights.audience?.v ?? 2,
                reachFollowers: post.postInsights.audience?.reachFollowers ?? null,
                reachNonFollowers: post.postInsights.audience?.reachNonFollowers ?? null,
                reachUnknown: post.postInsights.audience?.reachUnknown ?? null,
                viewsFollowers: post.postInsights.audience?.viewsFollowers ?? null,
                viewsNonFollowers: post.postInsights.audience?.viewsNonFollowers ?? null,
                viewsUnknown: post.postInsights.audience?.viewsUnknown ?? null,
                age: post.postInsights.audience?.age ?? [],
                gender: post.postInsights.audience?.gender ?? [],
                city: post.postInsights.audience?.city ?? [],
                country: post.postInsights.audience?.country ?? [],
                manual,
              },
            };
          }
        }
        await auth.supabase.from('metrics_posts').upsert(synced.posts.map((post) => ({
          owner_id: auth.userId,
          connection_id: conn.id,
          external_id: post.externalId,
          caption: encodePostCaption(post.caption, post.postInsights),
          permalink: post.permalink,
          media_type: post.mediaType,
          thumbnail_url: post.thumbnailUrl,
          published_at: post.publishedAt,
          likes: post.likes,
          comments: post.comments,
          shares: post.shares,
          updated_at: new Date().toISOString(),
        })), { onConflict: 'connection_id,external_id' });
      }

      // Portal do cliente: mês atual na tabela metrics (reach/engagement
      // somados dos dias sincronizados do mês; followers = leitura atual).
      // Cliques/leads manuais existentes são preservados.
      if (conn.client_id) {
        const monthStart = `${today.slice(0, 7)}-01`;
        const monthDaily = Object.entries(synced.daily)
          .filter(([date]) => date >= monthStart)
          .map(([, v]) => v);
        const reach = monthDaily.reduce((acc, v) => acc + (v.reach ?? 0), 0);
        const engagement = monthDaily.reduce((acc, v) => acc + (v.engagement ?? 0), 0);
        const { data: existing } = await auth.supabase.from('metrics')
          .select('clicks, leads, reach, engagement, followers')
          .eq('client_id', conn.client_id).eq('month', monthStart).maybeSingle();
        await auth.supabase.from('metrics').upsert({
          owner_id: auth.userId,
          client_id: conn.client_id,
          month: monthStart,
          reach: monthDaily.length ? reach : (existing?.reach ?? 0),
          engagement: monthDaily.length ? engagement : (existing?.engagement ?? 0),
          followers: synced.followers ?? existing?.followers ?? 0,
          clicks: existing?.clicks ?? 0,
          leads: existing?.leads ?? 0,
        }, { onConflict: 'client_id,month' });
      }

      await auth.supabase.from('metrics_connections').update({
        status: 'connected',
        last_sync_at: new Date().toISOString(),
        last_error: synced.unavailable.length ? synced.unavailable.join(' · ') : null,
        updated_at: new Date().toISOString(),
      }).eq('id', conn.id);

      results.push({
        connectionId: conn.id, assetName: conn.asset_name, ok: true,
        unavailable: synced.unavailable,
      });
    } catch (err) {
      const message = friendlyMetaError(err);
      await auth.supabase.from('metrics_connections').update({
        status: 'error',
        last_error: message,
        updated_at: new Date().toISOString(),
      }).eq('id', conn.id);
      results.push({ connectionId: conn.id, assetName: conn.asset_name, ok: false, message });
    }
  };
  for (let i = 0; i < connections.length; i += 3) {
    await Promise.all(connections.slice(i, i + 3).map(syncOne));
  }

  return metricsJson({ ok: results.some((r) => r.ok), results, syncedAt: new Date().toISOString() });
}
