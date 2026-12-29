import { NextResponse } from 'next/server';
import { canvaResourcesQuery } from '@/lib/canvaEmbed';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Proxy dos endpoints internos que o player do Canva chama relativos
 * à origem do embed (/_ajax/...), via rewrite em next.config.mjs.
 *
 * Diagnóstico no design real (16/12/2026, logo Semalo sumida): alguns
 * elementos são "blueprints" (componentes) cuja definição NÃO vem no
 * HTML do embed — o player busca em
 *   GET /_ajax/documents/{id}/resources?extension={token}&blueprints=…
 * relativo à origem onde o embed está hospedado. No canva.com isso
 * responde 200 e o elemento aparece; na nossa origem de embed dava
 * 404 e o player simplesmente não criava o elemento (a área branca
 * ficava vazia), mesmo com o arquivo da logo íntegro no bootstrap.
 * Não era a reescrita de variantes: o embed direto servido fora do
 * canva.com perde o mesmo elemento. Provado isolando os endpoints:
 * só o proxy do resources traz o elemento de volta.
 *
 * Segurança (anti-SSRF): host fixo www.canva.com, somente três GETs
 * conhecidos (resources do documento, ae/time, csrf3/ae), ID/token
 * validados por regex estrita e query reconstruída repassando todos
 * os parâmetros do player re-encodados (canvaResourcesQuery — a
 * allowlist antiga descartava parâmetro novo e recusava blueprints
 * longo, e a foto da moldura sumia: Gabriel, 29/12/2026). POST de
 * telemetria do player (createBatch) é
 * respondido localmente e nunca encaminhado. Sem cookies nos dois
 * sentidos: a resposta do Canva não carrega Set-Cookie para o
 * cliente e nada do cliente vai para o Canva além do ID/token do
 * design público que ele já está vendo.
 */
const ID_RE = /^[A-Za-z0-9_-]{6,64}$/;
// Design com muitas molduras/fotos: a definição dos elementos passa
// fácil de 2 MB — teto antigo derrubava a resposta inteira (502) e
// a foto da moldura virava placeholder. 10 MB barra só o absurdo.
const MAX_BODY = 10_000_000;
const TIMEOUT_MS = 10_000;
const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function failure(status: number) {
  return NextResponse.json(
    { error: 'CANVA_AJAX_FAILED' },
    { status, headers: { 'Cache-Control': 'no-store' } },
  );
}

async function proxyGet(target: string, cacheControl: string) {
  let response: Response;
  try {
    response = await fetch(target, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json, text/javascript, */*' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    });
  } catch {
    return failure(502);
  }
  if (!response.ok || !response.body) return failure(502);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY) { await reader.cancel().catch(() => undefined); return failure(502); }
    chunks.push(value);
  }
  return new NextResponse(Buffer.concat(chunks), {
    headers: {
      'Content-Type': response.headers.get('content-type') ?? 'application/json; charset=utf-8',
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
  });
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const { path } = await params;
  const joined = path.join('/');

  if (joined === 'ae/time' || joined === 'csrf3/ae') {
    // Handshake de relógio/CSRF do player: sem ele ele fica
    // re-tentando em loop. Resposta é pública e efêmera.
    return proxyGet(`https://www.canva.com/_ajax/${joined}`, 'no-store');
  }

  if (path.length === 3 && path[0] === 'documents' && path[2] === 'resources' && ID_RE.test(path[1])) {
    const query = canvaResourcesQuery(new URL(request.url).searchParams);
    if (!query) return failure(400);
    // Cache bem curto: design editado no Canva (foto nova na moldura)
    // tem que aparecer ao reabrir — definição velha em cache mostrava
    // o placeholder. URLs assinadas também expiram em poucas horas.
    return proxyGet(
      `https://www.canva.com/_ajax/documents/${path[1]}/resources?${query.toString()}`,
      'public, max-age=60, s-maxage=60, stale-while-revalidate=120',
    );
  }

  return failure(404);
}

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const { path } = await params;
  // Telemetria do player: responde localmente, nunca encaminha.
  if (path.join('/') === 'ae/v2/createBatch') {
    return NextResponse.json({}, { headers: { 'Cache-Control': 'no-store' } });
  }
  return failure(404);
}
