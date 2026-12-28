import { buildMetaOAuthUrl, metaEnvStatus, readMetaEnv, signState } from '@/lib/metaMetrics';
import { metricsJson, requireManager } from '@/lib/metricsServer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Devolve a URL oficial de autorização da Meta (menuzinho de permissões). */
export async function POST(request: Request) {
  const auth = await requireManager(request);
  if ('response' in auth) return auth.response;
  const env = readMetaEnv();
  if (!env) {
    return metricsJson({
      ok: false,
      error: 'META_NOT_CONFIGURED',
      missing: metaEnvStatus().missing,
      message: 'O app da Meta ainda não foi configurado na Vercel. Siga o passo a passo em Métricas → Conectar contas.',
    }, 503);
  }
  const state = signState({ uid: auth.userId }, env.appSecret);
  return metricsJson({ ok: true, url: buildMetaOAuthUrl(env, state) });
}
