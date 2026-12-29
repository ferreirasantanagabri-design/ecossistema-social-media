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
 * Integridade (logo Semalo sumiu da arte, 16/12/2026 — duas rodadas):
 * 1) Só reescreve escada comprovadamente do mesmo asset: entradas
 *    consecutivas SCREEN -> SCREEN_2X -> SCREEN_3X a no máximo 1200
 *    caracteres por passo (medido: 478–607 dentro da escada; assets
 *    diferentes ficam a ≥2900), proporção idêntica (≤0,5%), mesmo
 *    tipo/formato de URL e, em image-resize, mesmo uri: (o asset).
 *    Teto SCREEN_3X: nunca PRINT/ORIGINAL.
 * 2) Troca SÓ a URL, nunca width/height: os metadados da entrada
 *    SCREEN ficam os originais. Inflar as dimensões faz o player
 *    recalcular recorte/escala do elemento com base num tamanho que
 *    não é o da entrada — em elemento com transparência/recorte
 *    (logo dentro de forma) o recorte cai na região vazia e o
 *    elemento some, mesmo com o arquivo carregando. O navegador
 *    reduz o arquivo maior para a caixa do elemento: nítido igual.
 * 3) Ganho mínimo: só reescreve se a maior variante for ≥1,4x a
 *    largura SCREEN (≥2x em PNG, formato típico de logo/gráfico com
 *    transparência). Escada curta = elemento pequeno/logo ou fonte
 *    limitada: ganho de qualidade irrelevante, risco não vale.
 * 4) A rota valida cada URL reescrita no servidor (resposta de
 *    imagem) antes de servir; sem validação, o elemento fica com o
 *    arquivo original do Canva.
 * 5) Rede de segurança no aparelho: o shim pré-carrega cada URL
 *    reescrita; se falhar, restaura a URL original em <img>, <image>
 *    de SVG e background-image daquele elemento. Nunca fica vazio.
 * 6) Causa real da logo Semalo sumida (provada no design real,
 *    16/12/2026): o elemento é um "blueprint" cuja definição o
 *    player busca em /_ajax/documents/{id}/resources relativo à
 *    origem do embed — fora do canva.com dava 404 e o elemento nem
 *    era criado, com ou sem reescrita (o embed direto hospedado
 *    fora do Canva perde o mesmo elemento). O proxy desse endpoint
 *    mora em src/app/api/canva-ajax/[...path]/route.ts (rewrite
 *    /_ajax/* em next.config.mjs). Não remover.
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
export function unescapeCanvaUrl(url: string): string {
  return url.replace(/\\u0026/gi, '&').replace(/\\\//g, '/');
}

export type CanvaLadderPlan = {
  /** offset da entrada no HTML -> entrada da maior variante. */
  replacements: Map<number, Entry>;
  /** URLs (desescapadas) que a rota deve validar antes de servir. */
  candidates: string[];
  /** URL reescrita -> URL original do elemento (fallback por elemento). */
  fallbacks: Record<string, string>;
};

export function planCanvaLadder(html: string, maxTier: 2 | 3 = 3): CanvaLadderPlan {
  const entries: Entry[] = [];
  for (const m of html.matchAll(ENTRY_RE)) {
    entries.push({
      index: m.index, url: m[1], expiry: m[2],
      w: Number(m[3]), h: Number(m[4]), quality: m[5],
    });
  }
  const replacements = new Map<number, Entry>();
  const fallbacks: Record<string, string> = {};
  const candidates = new Set<string>();

  for (let i = 0; i < entries.length; i += 1) {
    const screen = entries[i];
    if (screen.quality !== 'SCREEN') continue;
    const twoX = entries[i + 1];
    if (!twoX || twoX.quality !== 'SCREEN_2X' || !sameAssetLadderStep(screen, twoX, 2.15)) continue;
    const threeX = entries[i + 2];
    // Mobile (maxTier 2): para em SCREEN_2X — foto ~2x a variante que
    // o iPhone receberia, com ~55% menos pixels para baixar/decodificar
    // que a 3X (portal travado no vídeo do Gabriel, 16/12). Desktop: 3X.
    const best = maxTier === 3 && threeX && threeX.quality === 'SCREEN_3X' && sameAssetLadderStep(screen, threeX, 3.2, twoX)
      && threeX.w >= twoX.w
      ? threeX
      : twoX;
    // Ganho mínimo: escada curta (logo/elemento pequeno/fonte
    // limitada) não compensa o risco — elemento intocado.
    const minGain = urlKind(screen.url) === 'resize:PNG' ? 2 : 1.4;
    if (best.w < screen.w * minGain) continue;
    replacements.set(screen.index, best);
    if (best !== twoX && best.w > twoX.w * minGain) replacements.set(twoX.index, best);
    const bestUrl = unescapeCanvaUrl(best.url);
    candidates.add(bestUrl);
    fallbacks[bestUrl] = unescapeCanvaUrl(screen.url);
  }
  return { replacements, candidates: [...candidates], fallbacks };
}

export type CanvaLadderResult = {
  html: string;
  fallbacks: Record<string, string>;
  upgraded: number;
};

/**
 * Aplica o plano trocando SÓ a URL das entradas aprovadas — width,
 * height, urlExpiry e quality originais intactos (ver integridade 2).
 * `approved` = URLs validadas pela rota; sem o conjunto, aplica tudo
 * (testes). Reescrita não aprovada mantém o arquivo original.
 */
export function applyCanvaLadder(
  html: string,
  plan: CanvaLadderPlan,
  approved?: ReadonlySet<string>,
): CanvaLadderResult {
  const fallbacks: Record<string, string> = {};
  if (!plan.replacements.size) return { html, fallbacks, upgraded: 0 };
  let upgraded = 0;
  const out = html.replace(
    ENTRY_RE,
    (full, _url: string, expiry: string, w: string, h: string, quality: string, offset: number) => {
      const best = plan.replacements.get(offset);
      if (!best) return full;
      const bestUrl = unescapeCanvaUrl(best.url);
      if (approved && !approved.has(bestUrl)) return full;
      upgraded += 1;
      fallbacks[bestUrl] = plan.fallbacks[bestUrl];
      return `{"url":"${best.url}","urlExpiry":${expiry},"width":${w},"height":${h},"quality":"${quality}"`;
    },
  );
  return { html: out, fallbacks, upgraded };
}

export function upgradeCanvaLadder(html: string): CanvaLadderResult {
  return applyCanvaLadder(html, planCanvaLadder(html));
}

/**
 * Shim injetado no embed:
 * 1) sinaliza "vivo"/"página renderizada" para o preview segurar a
 *    página atual e só fazer crossfade quando a próxima estiver
 *    pronta (sem piscar fundo vazio);
 * 2) fallback por elemento: pré-carrega cada URL reescrita; se
 *    falhar, restaura a URL original em <img>, <image> de SVG e
 *    background-image — varrendo de novo por alguns segundos para
 *    pegar nós que o player renderiza depois. Erro de <img>/<image>
 *    também dispara a restauração na hora.
 * Só postMessage para a página mãe, sem ler nada dela.
 */
export function canvaEmbedShim(fallbacks: Record<string, string>, mobile = false): string {
  const map = JSON.stringify(fallbacks).replace(/</g, '\\u003c');
  // Mobile: ready assim que há conteúdo pintado (img/svg/canvas com
  // tamanho), sem esperar o window load das fotos gigantes — era o
  // "Carregando arte…" preso por ~10s. Sem probe de pré-carga das
  // URLs reescritas (download duplicado competindo com o player);
  // o listener de erro continua restaurando o original.
  const readyJs = mobile
    ? "var polls=0;function poll(){if(done)return;var el=document.querySelector('img,svg,canvas');if(el&&(el.clientWidth>40||el.getBoundingClientRect().width>40)){requestAnimationFrame(function(){setTimeout(ready,120)});return;}polls++;if(polls<25)setTimeout(poll,200);else ready();}if(document.readyState!=='loading')poll();else addEventListener('DOMContentLoaded',poll);setTimeout(ready,3500);"
    : "if(document.readyState==='complete')setTimeout(ready,350);else addEventListener('load',function(){setTimeout(ready,350)});setTimeout(ready,6000);";
  const probeJs = mobile ? '' : "Object.keys(fb).forEach(function(bad){var probe=new Image();probe.onerror=function(){arm(bad,fb[bad]);};probe.src=bad;});";
  return `<script>(function(){function send(t){try{parent.postMessage({type:t},'*')}catch(e){}}send('ecossistema-canva-alive');var done=false;function ready(){if(done)return;done=true;send('ecossistema-canva-ready')}${readyJs}var fb=${map};function restore(bad,orig){try{var imgs=document.querySelectorAll('img');for(var i=0;i<imgs.length;i++){if(imgs[i].src===bad){imgs[i].removeAttribute('srcset');imgs[i].src=orig;}}}catch(e){}try{var nodes=document.querySelectorAll('image');for(var j=0;j<nodes.length;j++){var href=nodes[j].getAttribute('href')||nodes[j].getAttribute('xlink:href');if(href===bad){nodes[j].setAttribute('href',orig);nodes[j].setAttribute('xlink:href',orig);}}}catch(e){}try{var styled=document.querySelectorAll('[style]');for(var k=0;k<styled.length;k++){var bg=styled[k].style&&styled[k].style.backgroundImage;if(bg&&bg.indexOf(bad)>=0){styled[k].style.backgroundImage=bg.split(bad).join(orig);}}}catch(e){}}function arm(bad,orig){var tries=0;function sweep(){restore(bad,orig);tries++;if(tries<12)setTimeout(sweep,800);}sweep();}${probeJs}document.addEventListener('error',function(ev){var el=ev.target;if(!el)return;var src=el.src||(el.getAttribute&&(el.getAttribute('href')||el.getAttribute('xlink:href')));if(src&&fb[src])arm(src,fb[src]);},true);})();</script>`;
}

/**
 * Query do GET /_ajax/documents/{id}/resources reconstruída para o
 * proxy (api/canva-ajax). Foto dentro de moldura sumindo e virando o
 * placeholder céu/grama (Gabriel, 29/12/2026, design "POV EM AÇÃO"):
 * a allowlist antiga DESCARTAVA parâmetro que o player passasse a
 * mandar e recusava (400) valor com mais de 512 caracteres — uma
 * lista `blueprints` longa num design com muitas molduras derrubava
 * a resposta inteira e o elemento nunca era criado. Host e caminho
 * do proxy são fixos (www.canva.com/_ajax/documents/{id}/resources)
 * e o `extension` (token do design público) continua validado por
 * regex estrita, então repassar TODOS os parâmetros do player —
 * re-encodados, sem caractere de controle, teto de tamanho — não
 * abre SSRF e nunca mais perde um parâmetro include/blueprints novo.
 * Retorna null quando a query é inválida (sem extension válido).
 */
const RESOURCE_EXTENSION_RE = /^[A-Za-z0-9_-]{6,64}$/;
const RESOURCE_KEY_RE = /^[A-Za-z0-9_-]{1,64}$/;
const RESOURCE_VALUE_MAX = 4096;

export function canvaResourcesQuery(incoming: URLSearchParams): URLSearchParams | null {
  const extension = incoming.get('extension');
  if (!extension || !RESOURCE_EXTENSION_RE.test(extension)) return null;
  const query = new URLSearchParams();
  for (const [key, value] of incoming.entries()) {
    if (!RESOURCE_KEY_RE.test(key)) return null;
    if (value.length > RESOURCE_VALUE_MAX) return null;
    // Sem caractere de controle: o valor é re-encodado pelo
    // URLSearchParams, então &, # etc. nunca quebram a query.
    if (/[\u0000-\u001f\u007f]/.test(value)) return null;
    if (key === 'extension') {
      if (!query.has('extension')) query.set('extension', extension);
      continue;
    }
    query.append(key, value);
  }
  return query;
}

/**
 * Nº de páginas do design no HTML do embed: o bootstrap traz uma
 * entrada de thumbnail por página ("page":N,"pageHash":...) — medido
 * em design real de 18 páginas (22/12/2026). Sem entradas, null
 * (link privado/falha: quem chama mantém o valor atual).
 */
export function countCanvaPages(html: string): number | null {
  let max = 0;
  for (const m of html.matchAll(/"page":(\d+),"pageHash":/g)) {
    max = Math.max(max, Number(m[1]));
  }
  return max >= 1 ? max : null;
}
