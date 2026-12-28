import {
  encryptSecret, exchangeCodeForLongLivedToken, friendlyMetaError,
  listAuthorizedAssets, readMetaEnv, verifyState,
} from '@/lib/metaMetrics';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Retorno do OAuth da Meta. Aqui NÃO há sessão do gestor (a sessão vive no
 * navegador), então nada é gravado no banco nesta rota: os ativos
 * autorizados + tokens são criptografados num blob de uso único (10 min)
 * guardado em sessionStorage, e o gestor logado conclui em /complete.
 * Token em claro nunca aparece em URL, página ou log.
 */

function page(script: string, message: string): Response {
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Conectando a Meta…</title>
<style>body{font-family:system-ui,sans-serif;background:#11114e;color:#fff;display:grid;place-items:center;min-height:100dvh;margin:0;padding:24px;text-align:center}</style>
</head><body><p>${message}</p><script>${script}</script></body></html>`;
  return new Response(html, {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function backToManager(error?: string): Response {
  const target = error
    ? `/gestor?view=metricas&meta_error=${encodeURIComponent(error)}`
    : '/gestor?view=metricas&meta_connected=1';
  // O erro também fica em sessionStorage antes do redirect: se o
  // parâmetro da URL se perder numa remontagem, o banner persistente
  // da tela ainda mostra o motivo (leitura única, sem duplicar).
  const store = error
    ? `try{sessionStorage.setItem('ecossistema-meta-error',${JSON.stringify(error)});}catch(e){}`
    : '';
  return page(`${store}location.replace(${JSON.stringify(target)});`, 'Voltando pro Ecossistema…');
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code') ?? '';
  const state = url.searchParams.get('state') ?? '';
  const oauthError = url.searchParams.get('error_description') ?? url.searchParams.get('error') ?? '';

  const env = readMetaEnv();
  if (!env) return backToManager('O app da Meta ainda não foi configurado na Vercel.');
  if (oauthError) return backToManager(`A Meta não concluiu a autorização: ${oauthError}`);
  if (!code) return backToManager('A Meta não devolveu o código de autorização. Tente conectar de novo.');

  const verified = verifyState(state, env.appSecret);
  if (!verified) return backToManager('A autorização expirou ou não confere. Tente conectar de novo.');

  try {
    const { accessToken } = await exchangeCodeForLongLivedToken(env, code);
    const assets = await listAuthorizedAssets(accessToken);
    if (assets.length === 0) {
      return backToManager(
        'Nenhuma Página/Instagram profissional veio autorizado. Se as contas são dos clientes '
        + '(portfólios empresariais), confira a configuração do Login for Business '
        + '(META_CONFIG_ID na Vercel) e, ao conectar, escolha o portfólio e os ativos do cliente. '
        + 'Conta profissional ligada a uma Página do Facebook também precisa estar marcada no menuzinho da Meta.',
      );
    }
    const blob = encryptSecret(JSON.stringify({
      uid: verified.uid,
      exp: Date.now() + 10 * 60 * 1000,
      assets,
    }), env.encryptionKey);
    return page(
      `try{sessionStorage.setItem('ecossistema-meta-pending',${JSON.stringify(blob)});}catch(e){}`
      + `location.replace('/gestor?view=metricas&meta_connected=1');`,
      'Autorização recebida. Voltando pro Ecossistema…',
    );
  } catch (err) {
    return backToManager(friendlyMetaError(err));
  }
}
