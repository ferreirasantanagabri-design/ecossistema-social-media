import { decryptSecret, encryptSecret, readMetaEnv, type MetaAsset } from '@/lib/metaMetrics';
import { isMissingMetricsTable, METRICS_SQL_MESSAGE, metricsJson, requireManager } from '@/lib/metricsServer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Conclui a conexão com o gestor logado: decifra o blob do callback,
 * confere que é do mesmo usuário e grava cada ativo autorizado com o
 * token da Página criptografado (AES-GCM). Reconectar atualiza o token
 * sem apagar o vínculo com o cliente.
 */
export async function POST(request: Request) {
  const auth = await requireManager(request);
  if ('response' in auth) return auth.response;
  const env = readMetaEnv();
  if (!env) {
    return metricsJson({ ok: false, error: 'META_NOT_CONFIGURED', message: 'O app da Meta ainda não foi configurado na Vercel.' }, 503);
  }
  let blob = '';
  try {
    const body = await request.json() as { blob?: unknown };
    if (typeof body.blob === 'string') blob = body.blob;
  } catch { /* sem corpo */ }
  const plain = blob ? decryptSecret(blob, env.encryptionKey) : null;
  if (!plain) {
    return metricsJson({ ok: false, error: 'PENDING_INVALID', message: 'A autorização pendente expirou. Clique em Conectar Meta de novo.' }, 400);
  }
  let parsed: { uid?: string; exp?: number; assets?: MetaAsset[] };
  try { parsed = JSON.parse(plain); } catch {
    return metricsJson({ ok: false, error: 'PENDING_INVALID', message: 'A autorização pendente expirou. Clique em Conectar Meta de novo.' }, 400);
  }
  if (parsed.uid !== auth.userId || !parsed.exp || parsed.exp < Date.now() || !Array.isArray(parsed.assets)) {
    return metricsJson({ ok: false, error: 'PENDING_INVALID', message: 'A autorização pendente expirou. Clique em Conectar Meta de novo.' }, 400);
  }

  let saved = 0;
  for (const asset of parsed.assets) {
    const { error } = await auth.supabase.from('metrics_connections').upsert({
      owner_id: auth.userId,
      provider: 'meta',
      asset_type: asset.assetType,
      asset_id: asset.assetId,
      asset_name: asset.assetName,
      asset_handle: asset.assetHandle,
      page_id: asset.pageId,
      token_encrypted: encryptSecret(asset.pageAccessToken, env.encryptionKey),
      status: 'connected',
      last_error: null,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'owner_id,provider,asset_type,asset_id' });
    if (error) {
      if (isMissingMetricsTable(error)) {
        return metricsJson({ ok: false, error: 'METRICS_SQL_PENDING', message: METRICS_SQL_MESSAGE }, 503);
      }
      console.error('[metrics/complete] gravação falhou:', error.code ?? 'sem código');
      return metricsJson({ ok: false, error: 'SAVE_FAILED', message: 'Não consegui gravar a conexão. Tente de novo.' }, 502);
    }
    saved += 1;
  }
  if (saved === 0) {
    return metricsJson({
      ok: false,
      error: 'NO_ASSETS_SAVED',
      message: 'A autorização voltou da Meta, mas nenhuma conta veio nela pra salvar. '
        + 'Clique em Conectar Meta de novo e confira se Página/Instagram foram '
        + 'selecionados no menuzinho da Meta.',
    }, 400);
  }
  return metricsJson({ ok: true, saved });
}
