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
