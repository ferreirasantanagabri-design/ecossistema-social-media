/**
 * Plano de sincronização manual das métricas.
 *
 * Gabriel, 2026-12-29: o sync juntava TODAS as contas numa requisição
 * só, sequencial no servidor, e estourava os 60s da Vercel
 * (logs: "Vercel Runtime Timeout Error: Task timed out after 60
 * seconds" em POST /api/metrics/meta/sync). A resposta de timeout não
 * é JSON, o cliente lia body vazio e mostrava o genérico
 * "A sincronização não retornou contas.".
 *
 * Correção definitiva: uma requisição por conexão, TODAS as conexões
 * do gestor (Cliente em foco é recorte de tela, nunca filtro de sync),
 * e cada resposta vira resultado concreto — inclusive timeout/HTTP.
 */

export interface SyncPlanConnection {
  id: string;
  asset_name: string;
  client_id: string | null;
}

export interface SyncAccountResult {
  connectionId: string;
  assetName: string;
  ok: boolean;
  message?: string;
}

/** Todas as conexões do gestor, sem filtrar pelo Cliente em foco. */
export function buildSyncPlan<T extends SyncPlanConnection>(
  connections: T[],
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  focusClientId?: string,
): T[] {
  return [...connections];
}

/**
 * Interpreta a resposta de UMA conta. Erro de leitura/timeout/HTTP
 * aparece com motivo concreto, nunca "não retornou contas" mudo.
 */
export function interpretSyncResponse(
  connection: SyncPlanConnection,
  status: number,
  body: Record<string, unknown>,
): SyncAccountResult {
  const results = Array.isArray(body.results)
    ? body.results as Array<{ ok?: unknown; message?: unknown }>
    : [];
  const first = results[0];
  if (first) {
    return {
      connectionId: connection.id,
      assetName: connection.asset_name,
      ok: first.ok === true,
      message: typeof first.message === 'string' ? first.message : undefined,
    };
  }
  if (typeof body.message === 'string' && body.message) {
    return {
      connectionId: connection.id,
      assetName: connection.asset_name,
      ok: false,
      message: body.message,
    };
  }
  const detail = status === 504 || status === 408
    ? 'o servidor demorou demais e a sincronização desta conta foi interrompida (timeout)'
    : status >= 500
      ? 'o servidor respondeu com erro interno'
      : status === 401 || status === 403
        ? 'sessão sem permissão — faça login de novo'
        : 'resposta inesperada do servidor';
  return {
    connectionId: connection.id,
    assetName: connection.asset_name,
    ok: false,
    message: `HTTP ${status}: ${detail}. Tente sincronizar de novo; `
      + 'se repetir, o motivo fica registrado aqui.',
  };
}

export interface AutoSyncConnection {
  id: string;
  asset_type?: string;
  last_sync_at: string | null;
}
export interface AutoSyncSnapshot {
  connection_id: string;
  snapshot_date: string;
  unavailable?: string[] | null;
}
export interface AutoSyncPost {
  connection_id: string;
  caption: string | null;
  media_type: string | null;
}

/**
 * Backfill automático ao abrir Métricas (Gabriel, 2026-12-29: West
 * Garden sincronizada às 12:00, antes da feature de visitas/link da
 * bio, abriu às 13:12 com tudo "—"). Sincroniza sem clique quando:
 * qualquer conta nunca sincronizou ou passou de 10 min (por conta,
 * nunca pelo sync mais recente de outra), ou o snapshot mais recente
 * de um Instagram não tem o marcador de extras diários (sync anterior
 * à feature), ou um post recente não tem as chaves novas no JSON de
 * insights. Sync novo sempre grava marcador/chaves (mesmo com recusa
 * da Meta), então não ressincroniza a cada abertura. Cliente novo:
 * primeira abertura já traz tudo.
 */
export function needsAutoSync(
  connections: AutoSyncConnection[],
  snapshots: AutoSyncSnapshot[],
  posts: AutoSyncPost[],
  now = Date.now(),
): boolean {
  if (!connections.length) return false;
  for (const conn of connections) {
    const last = conn.last_sync_at ? new Date(conn.last_sync_at).getTime() : 0;
    if (!last || now - last > 10 * 60 * 1000) return true;
    const own = snapshots
      .filter((s) => s.connection_id === conn.id)
      .sort((a, b) => b.snapshot_date.localeCompare(a.snapshot_date));
    if (!own.length) return true;
    // Marcador atual (v5 — Gabriel, 2026-12-29): sync anterior à
    // correção do breakdown de views da conta (follower_type) e da
    // audiência por post ressincroniza ao abrir, qualquer rede.
    const markerItem = (own[0].unavailable ?? [])
      .find((i) => i.startsWith('__DAILY_EXTRA__'));
    if (!markerItem) return true;
    try {
      const parsed = JSON.parse(markerItem.slice('__DAILY_EXTRA__'.length));
      if ((parsed.v ?? 0) < 5 || !('audience' in parsed)) return true;
    } catch { return true; }
    if (conn.asset_type !== 'instagram') continue;
    const ownPosts = posts.filter((post) =>
      post.connection_id === conn.id && post.media_type !== 'STORY');
    const stalePost = ownPosts.some((post) => {
      const marker = '\n__POST_INSIGHTS__';
      const idx = post.caption?.indexOf(marker) ?? -1;
      if (!post.caption || idx < 0) return false;
      try {
        const parsed = JSON.parse(post.caption.slice(idx + marker.length));
        return !('profileVisits' in parsed) || !('bioLinkClicks' in parsed)
          || !('reposts' in parsed) || !('audience' in parsed)
          || (parsed.audience?.v ?? 0) < 2;
      } catch { return true; }
    });
    if (stalePost) return true;
  }
  return false;
}
