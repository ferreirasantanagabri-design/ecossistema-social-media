import { NextResponse } from 'next/server';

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
 * arquivo SCREEN_3X, igual ao desktop.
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

const ENTRY_RE = /\{"url":"(https:\/\/media\.canva\.com\/[^"]+)","urlExpiry":(\d+),"width":(\d+),"height":(\d+),"quality":"(SCREEN|SCREEN_2X|SCREEN_3X|PRINT|ORIGINAL)"/g;

/**
 * Reescreve a escada de variantes: SCREEN/2X -> maior variante da foto.
 * Cada variante é um arquivo distinto; elas vêm consecutivas no JSON
 * do bootstrap (SCREEN, SCREEN_2X, SCREEN_3X a ~450 caracteres uma da
 * outra, mesma proporção, largura 2x/3x). Agrupamos por vizinhança +
 * proporção idêntica — nunca troca a foto, só o arquivo da mesma foto.
 */
function upgradeCanvaLadder(html: string): string {
  type Entry = { index: number; url: string; w: number; h: number; quality: string };
  const entries: Entry[] = [];
  for (const m of html.matchAll(ENTRY_RE)) {
    entries.push({ index: m.index, url: m[1], w: Number(m[3]), h: Number(m[4]), quality: m[5] });
  }
  if (!entries.length) return html;
  return html.replace(ENTRY_RE, (full, url: string, expiry: string, w: string, h: string, quality: string, offset: number) => {
    if (quality !== 'SCREEN' && quality !== 'SCREEN_2X') return full;
    const width = Number(w);
    const ratio = width / Number(h);
    let best: Entry | null = null;
    for (const e of entries) {
      if (e.index <= offset || e.index > offset + 2000) continue;
      if (e.w <= width || Math.abs(e.w / e.h - ratio) / ratio > 0.02) continue;
      if (!best || e.w > best.w) best = e;
    }
    if (!best || best.url === url) return full;
    return `{"url":"${best.url}","urlExpiry":${expiry},"width":${best.w},"height":${best.h},"quality":"${quality}"`;
  });
}

/**
 * Sinal de "página renderizada" para o preview segurar a página atual
 * e só fazer crossfade quando a próxima estiver pronta (sem piscar
 * fundo vazio). Só postMessage para a página mãe, sem ler nada dela.
 */
const READY_SHIM = `<script>(function(){function send(t){try{parent.postMessage({type:t},'*')}catch(e){}}send('ecossistema-canva-alive');var done=false;function ready(){if(done)return;done=true;send('ecossistema-canva-ready')}if(document.readyState==='complete')setTimeout(ready,350);else addEventListener('load',function(){setTimeout(ready,350)});setTimeout(ready,6000);})();</script>`;

function failure(status: number, error: string) {
  return NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const id = params.get('id') ?? '';
  const token = params.get('token') ?? '';
  if (!ID_RE.test(id) || (token && !ID_RE.test(token))) return failure(400, 'CANVA_EMBED_INVALID');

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
  html = upgradeCanvaLadder(html);
  html = html.includes('</body>') ? html.replace('</body>', `${READY_SHIM}</body>`) : html + READY_SHIM;

  return new NextResponse(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      // URLs assinadas das fotos expiram em poucas horas; cache curto
      // acelera troca de página/fullscreen sem servir link vencido.
      'Cache-Control': 'public, max-age=300, s-maxage=600, stale-while-revalidate=1800',
      // Só o nosso site (e dev local) pode embutir esta rota.
      'Content-Security-Policy': [
        "default-src https: data: blob: 'unsafe-inline' 'unsafe-eval'",
        "frame-ancestors 'self' https://ecossistema-social-media.vercel.app http://localhost:* http://127.0.0.1:*",
        "base-uri 'none'",
      ].join('; '),
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
  });
}
