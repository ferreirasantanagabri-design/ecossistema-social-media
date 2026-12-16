/**
 * Reescrita da escada de variantes do embed do Canva (qualidade máxima
 * também no celular) com integridade da arte acima da qualidade.
 *
 * Diagnóstico medido no player real (16/12/2026): cada foto tem uma
 * escada de variantes no bootstrap (SCREEN, SCREEN_2X, SCREEN_3X).
 * Com UA de desktop o player baixa SCREEN_3X; com UA de iPhone/Android
 * ele PARA em SCREEN — mesmo com viewport gigante e DPR 3. A rota
 * /api/canva-embed busca o HTML no servidor e faz SCREEN/SCREEN_2X
 * apontarem para a maior variante DA MESMA foto.
 *
 * Correção de integridade (16/12/2026, logo Semalo sumiu da arte): a
 * primeira versão agrupava variantes por vizinhança (janela de 2000
 * caracteres) + proporção parecida e escolhia a MAIOR largura da
 * janela. Isso pode trocar o arquivo de um elemento pelo de OUTRO
 * elemento próximo de proporção semelhante — ex.: logo com escada
 * curta (ou variante única) perto de um banner/foto maior de mesma
 * proporção recebia o arquivo do vizinho e a área ficava vazia.
 * Nunca mais: só reescreve quando a escada é comprovadamente do mesmo
 * asset, pela estrutura medida no bootstrap real:
 * - entradas consecutivas SCREEN -> SCREEN_2X -> SCREEN_3X, cada passo
 *   a no máximo 1200 caracteres do anterior (medido: 478–607 dentro da
 *   escada; assets diferentes ficam a ≥2900);
 * - proporção idêntica (≤0,5%) e largura progredindo no máximo ~2x/3x
 *   (escada pode ser limitada pela fonte: 800 -> 829 -> 829);
 * - mesmo tipo de URL e formato (image-resize/format:PNG|JPG ou
 *   /v2/files/); em image-resize, o segmento uri: é o mesmo asset e
 *   precisa ser idêntico;
 * - teto SCREEN_3X: nunca PRINT/ORIGINAL (arquivo gigante pode nem
 *   carregar no celular e o elemento "some" esperando).
 * Fora desse padrão exato, o elemento fica intocado — qualidade menor
 * num elemento é aceitável, elemento sumido nunca.
 *
 * Rede de segurança por elemento: devolvemos também o mapa
 * URL-reescrita -> URL-original; o shim injetado no embed escuta erro
 * de carregamento de <img> e restaura o arquivo original daquele
 * elemento. Se a maior variante falhar por qualquer motivo, o
 * elemento volta ao arquivo que o Canva mandou — nunca fica vazio.
 */

type Entry = {
  index: number;
  url: string;
  expiry: string;
  w: number;
  h: number;
  quality: string;
};

const ENTRY_RE = /\{"url":"(https:\/\/media\.canva\.com\/[^"]+)","urlExpiry":(\d+),"width":(\d+),"height":(\d+),"quality":"(SCREEN|SCREEN_2X|SCREEN_3X)"/g;

/** Distância máxima entre degraus da mesma escada (medido: 478–607). */
const MAX_STEP_DISTANCE = 1200;

function uriSegment(url: string): string | null {
  const match = url.match(/\/uri:([^/]+)/);
  return match ? match[1] : null;
}

/** Tipo/formato do arquivo: 'resize:PNG', 'resize:JPG', 'files', … */
function urlKind(url: string): string {
  const resize = url.match(/\/image-resize\/format:([A-Za-z0-9]+)/);
  if (resize) return `resize:${resize[1].toUpperCase()}`;
  if (url.includes('/v2/files/')) return 'files';
  return 'other';
}

function sameAssetLadderStep(base: Entry, next: Entry, maxWidthFactor: number, stepFrom: Entry = base): boolean {
  if (next.index - stepFrom.index > MAX_STEP_DISTANCE) return false;
  if (next.w < base.w || next.w > base.w * maxWidthFactor) return false;
  const ratio = base.w / base.h;
  if (Math.abs(next.w / next.h - ratio) / ratio > 0.005) return false;
  if (urlKind(next.url) !== urlKind(base.url)) return false;
  // Em image-resize o uri: identifica o asset: precisa ser o mesmo.
  if (urlKind(base.url).startsWith('resize:') && uriSegment(next.url) !== uriSegment(base.url)) {
    return false;
  }
  return true;
}

/** URL como o navegador a enxerga (JSON do bootstrap escapa & como &). */
function unescapeUrl(url: string): string {
  return url.replace(/\\u0026/gi, '&').replace(/\\\//g, '/');
}

export type CanvaLadderResult = {
  html: string;
  /** URL reescrita -> URL original do elemento (fallback por elemento). */
  fallbacks: Record<string, string>;
  upgraded: number;
};

export function upgradeCanvaLadder(html: string): CanvaLadderResult {
  const entries: Entry[] = [];
  for (const m of html.matchAll(ENTRY_RE)) {
    entries.push({
      index: m.index, url: m[1], expiry: m[2],
      w: Number(m[3]), h: Number(m[4]), quality: m[5],
    });
  }
  const fallbacks: Record<string, string> = {};
  if (!entries.length) return { html, fallbacks, upgraded: 0 };

  // Decide, por entrada, qual arquivo ela passa a apontar. Só escadas
  // consecutivas e comprovadas do mesmo asset entram aqui.
  const replacement = new Map<number, Entry>();
  for (let i = 0; i < entries.length; i += 1) {
    const screen = entries[i];
    if (screen.quality !== 'SCREEN') continue;
    const twoX = entries[i + 1];
    if (!twoX || twoX.quality !== 'SCREEN_2X' || !sameAssetLadderStep(screen, twoX, 2.15)) continue;
    const threeX = entries[i + 2];
    const best = threeX && threeX.quality === 'SCREEN_3X' && sameAssetLadderStep(screen, threeX, 3.2, twoX)
      && threeX.w >= twoX.w
      ? threeX
      : twoX;
    if (best.w <= screen.w) continue; // escada limitada pela fonte: nada a ganhar
    replacement.set(screen.index, best);
    if (best !== twoX && best.w > twoX.w) replacement.set(twoX.index, best);
    // Se o arquivo maior falhar no aparelho, o elemento volta ao
    // arquivo original que o Canva mandou (nunca fica vazio).
    fallbacks[unescapeUrl(best.url)] = unescapeUrl(screen.url);
  }
  if (!replacement.size) return { html, fallbacks: {}, upgraded: 0 };

  let upgraded = 0;
  const out = html.replace(ENTRY_RE, (full, _url: string, expiry: string, _w: string, _h: string, quality: string, offset: number) => {
    const best = replacement.get(offset);
    if (!best) return full;
    upgraded += 1;
    return `{"url":"${best.url}","urlExpiry":${expiry},"width":${best.w},"height":${best.h},"quality":"${quality}"`;
  });
  return { html: out, fallbacks, upgraded };
}

/**
 * Shim injetado no embed:
 * 1) sinaliza "vivo"/"página renderizada" para o preview segurar a
 *    página atual e só fazer crossfade quando a próxima estiver
 *    pronta (sem piscar fundo vazio);
 * 2) fallback por elemento: se uma imagem reescrita falhar ao
 *    carregar, restaura a URL original daquele elemento.
 * Só postMessage para a página mãe, sem ler nada dela.
 */
export function canvaEmbedShim(fallbacks: Record<string, string>): string {
  const map = JSON.stringify(fallbacks).replace(/</g, '\\u003c');
  return `<script>(function(){function send(t){try{parent.postMessage({type:t},'*')}catch(e){}}send('ecossistema-canva-alive');var done=false;function ready(){if(done)return;done=true;send('ecossistema-canva-ready')}if(document.readyState==='complete')setTimeout(ready,350);else addEventListener('load',function(){setTimeout(ready,350)});setTimeout(ready,6000);var fb=${map};document.addEventListener('error',function(ev){var el=ev.target;if(!el||el.tagName!=='IMG')return;var orig=fb[el.src];if(!orig)return;delete fb[el.src];try{el.removeAttribute('srcset')}catch(e){}el.src=orig;},true);})();</script>`;
}
