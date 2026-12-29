import { NextResponse } from 'next/server';
import { applyCanvaLadder, canvaEmbedShim, planCanvaLadder } from '@/lib/canvaEmbed';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Embed do Canva em qualidade máxima também no celular.
 *
 * Diagnóstico medido no player real (16/12/2026): o player é DOM/SVG e
 * cada foto tem uma escada de variantes no bootstrap (SCREEN,
 * SCREEN_2X, SCREEN_3X). Com UA de desktop ele baixa SCREEN_3X; com UA
 * de iPhone/Android ele PARA em SCREEN — mesmo com viewport gigante
 * (supersampling 8x) e DPR 3. É esse teto que deixava a foto macia no
 * celular enquanto texto/vetor (renderizados na hora) ficavam ótimos.
 * Não dá para falsificar o UA num iframe cross-origin, então esta rota
 * busca o HTML do embed no servidor e reescreve a escada: as entradas
 * SCREEN/SCREEN_2X passam a apontar para a MAIOR variante da mesma
 * foto (URL assinada original do Canva, sem editar parâmetro nenhum).
 * O player continua escolhendo "SCREEN" no mobile — mas recebe o
 * arquivo SCREEN_3X, igual ao desktop. A reescrita só acontece em
 * escadas comprovadamente do mesmo asset (ver lib/canvaEmbed.ts):
 * integridade da arte acima da qualidade — nenhum elemento some.
 *
 * Origem isolada: o cliente carrega esta rota pelo domínio
 * ecossistema-social-media-embed.vercel.app (mesmo projeto, origem
 * separada da do gestor/portal), com sandbox allow-same-origin — o
 * player precisa disso para o upgrade progressivo de qualidade, e
 * mesmo assim não enxerga DOM/localStorage da página mãe.
 * Se esta rota falhar, o preview volta sozinho para o embed direto
 * do Canva (qualidade antiga, nunca tela quebrada).
 *
 * Segurança (anti-SSRF): host e caminho fixos, ID/token validados por
 * regex estrita, corpo limitado, timeout. Rota pública (portal sem
 * login), devolve só o embed público do design informado.
 */
const ID_RE = /^[A-Za-z0-9_-]{6,64}$/;
const MAX_BODY = 4_000_000;
const TIMEOUT_MS = 10_000;

/* Cache em memória da instância (2 min): em CDN miss, o segundo
   cliente/card com o mesmo design não paga de novo a busca do HTML
   + validação das fotos. Era 10 min + CDN 30 min/SWR 1 h: Gabriel
   editava o design no Canva, reaplicava o link e a preview seguia
   mostrando o estado anterior (foto da moldura "sumida", placeholder
   céu/grama — 29/12/2026). Cache curto + editor com f= fresco
   (abaixo) fazem a arte atual aparecer ao reabrir. */
const embedCache = new Map<string, { html: string; at: number }>();
const EMBED_CACHE_MS = 2 * 60 * 1000;
/* f= (editor, token por abertura/design): busca fresca no Canva,
   sem CDN/navegador; o cache em memória de 30 s só deduplica a
   rajada do pool de páginas do mesmo editor. */
const FRESH_CACHE_MS = 30 * 1000;
const FRESH_RE = /^[A-Za-z0-9_-]{1,32}$/;

function failure(status: number, error: string) {
  return NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const id = params.get('id') ?? '';
  const token = params.get('token') ?? '';
  // m=1 só vem do mobile: variante equilibrada + shim rápido.
  // Sem o parâmetro (desktop), a resposta é a de antes.
  const mobile = params.get('m') === '1';
  const fresh = params.get('f') ?? '';
  if (!ID_RE.test(id) || (token && !ID_RE.test(token)) || (fresh && !FRESH_RE.test(fresh))) {
    return failure(400, 'CANVA_EMBED_INVALID');
  }

  const cacheKey = `${id}/${token}/${mobile ? 'm' : 'd'}${fresh ? `/f:${fresh}` : ''}`;
  const hit = embedCache.get(cacheKey);
  if (hit && Date.now() - hit.at < (fresh ? FRESH_CACHE_MS : EMBED_CACHE_MS)) {
    return new NextResponse(hit.html, { headers: embedHeaders(mobile, Boolean(fresh)) });
  }

  const target = `https://www.canva.com/design/${id}${token ? `/${token}` : ''}/view?embed`;
  let response: Response;
  try {
    response = await fetch(target, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    });
  } catch {
    return failure(502, 'CANVA_EMBED_FAILED');
  }
  if (!response.ok || !response.body) return failure(502, 'CANVA_EMBED_FAILED');

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY) { await reader.cancel().catch(() => undefined); return failure(502, 'CANVA_EMBED_FAILED'); }
    chunks.push(value);
  }
  let html = Buffer.concat(chunks).toString('utf8');
  // Página de navegador não suportado / bloqueio: não serve, cliente
  // cai para o embed direto.
  if (!html.includes('static.canva.com/web/') || html.includes('UnsupportedPage')) {
    return failure(502, 'CANVA_EMBED_FAILED');
  }
  // Valida cada URL reescrita antes de servir: só entra a maior
  // variante se ela responder imagem de verdade. Qualquer dúvida
  // (timeout, erro, tipo estranho) mantém o arquivo original do
  // elemento — integridade da arte acima da qualidade.
  const plan = planCanvaLadder(html, mobile ? 2 : 3);
  const approved = new Set<string>();
  await Promise.all(plan.candidates.slice(0, mobile ? 24 : 40).map(async (url) => {
    try {
      const check = await fetch(url, {
        headers: { Range: 'bytes=0-1023' },
        signal: AbortSignal.timeout(mobile ? 1200 : 1800),
        cache: 'no-store',
      });
      const type = check.headers.get('content-type') ?? '';
      await check.body?.cancel().catch(() => undefined);
      if ((check.status === 200 || check.status === 206) && type.startsWith('image/')) {
        approved.add(url);
      }
    } catch { /* sem validação: elemento fica com o original */ }
  }));
  const upgraded = applyCanvaLadder(html, plan, approved);
  html = upgraded.html;
  const shim = canvaEmbedShim(upgraded.fallbacks, mobile);
  // Injeta antes do ÚLTIMO </body>: o primeiro costuma estar dentro de
  // uma string do bootstrap (template de erro do Canva) e injetar ali
  // quebra o script de dados do player — elementos da arte somem.
  const bodyClose = html.lastIndexOf('</body>');
  html = bodyClose >= 0
    ? html.slice(0, bodyClose) + shim + html.slice(bodyClose)
    : html + shim;

  embedCache.set(cacheKey, { html, at: Date.now() });
  if (embedCache.size > 60) {
    const oldest = embedCache.keys().next().value;
    if (oldest) embedCache.delete(oldest);
  }
  return new NextResponse(html, { headers: embedHeaders(mobile, Boolean(fresh)) });
}

function embedHeaders(mobile: boolean, fresh = false): Record<string, string> {
  return {
      'Content-Type': 'text/html; charset=utf-8',
      // Cache curto de propósito (era 30 min + SWR 1 h): design
      // editado no Canva precisa aparecer ao reabrir o post/link —
      // estado velho em cache mostrava a moldura sem a foto nova.
      // Editor (f=) nem cacheia: sempre o design atual.
      'Cache-Control': fresh
        ? 'no-store'
        : 'public, max-age=120, s-maxage=120, stale-while-revalidate=300',
      // Só o nosso site (e dev local) pode embutir esta rota.
      'Content-Security-Policy': [
        "default-src https: data: blob: 'unsafe-inline' 'unsafe-eval'",
        // O player busca /_ajax/... na própria origem do embed
        // (proxy em api/canva-ajax): 'self' libera isso também em
        // dev http, onde o default-src https: bloquearia.
        "connect-src https: 'self'",
        "frame-ancestors 'self' https://ecossistema-social-media.vercel.app http://localhost:* http://127.0.0.1:*",
        "base-uri 'none'",
      ].join('; '),
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
  };
}
