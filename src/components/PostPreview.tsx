'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Post } from '@/types/domain';
import {
  canvaEmbedUrl, isCarouselFormat, isVideoFormat, isVideoUrl, resolvePostMedia, visibleChecklist,
} from '@/lib/media';
import { networkIcon, networkShortLabel, parseNetworks } from '@/lib/networks';
import Icon from './icons';
import ClientLogo from './ClientLogo';
import { DEFAULT_PRESET, parsePostPreset } from '@/lib/presets';

export function formatDate(value: string | null): string {
  if (!value) return 'Sem data definida';
  const d = new Date(value);
  const day = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' }).format(d).replace('.', '');
  const time = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return `${day} · ${time}`;
}
export function formatDateFull(value: string | null): string {
  if (!value) return 'Sem data definida';
  return new Intl.DateTimeFormat('pt-BR', {
    weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(new Date(value)).replace(',', ' às');
}
export function formatDay(value: string | null): string {
  if (!value) return 'Sem data';
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' }).format(new Date(value));
}

const CANVA_HINT = 'Ative o compartilhamento ‘Qualquer pessoa com o link’ no Canva para visualizar aqui.';

type CanvaResolution =
  | { status: 'loading' }
  | { status: 'ready'; embedUrl: string }
  | { status: 'error' };

/** canva.link já resolvido nesta página: URL curta → embed (sem refetch). */
const canvaResolveCache = new Map<string, Promise<string>>();

function resolveCanvaShortLink(shortUrl: string): Promise<string> {
  const cached = canvaResolveCache.get(shortUrl);
  if (cached) return cached;
  try {
    const saved = sessionStorage.getItem(`canva-short:${shortUrl}`);
    if (saved && /^https:\/\/www\.canva\.com\/design\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)?\/view\?embed$/.test(saved)) {
      const ready = Promise.resolve(saved);
      canvaResolveCache.set(shortUrl, ready);
      return ready;
    }
  } catch { /* sem storage: resolve normal */ }
  const promise = fetch(`/api/resolve-canva?url=${encodeURIComponent(shortUrl)}`)
    .then(async (response) => {
      if (!response.ok) throw new Error('resolve failed');
      const data = await response.json() as { embedUrl?: unknown };
      const embedUrl = typeof data.embedUrl === 'string' ? data.embedUrl : '';
      // Só aceita embed do próprio Canva, mesmo vindo da nossa rota.
      if (!/^https:\/\/www\.canva\.com\/design\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)?\/view\?embed$/.test(embedUrl)) {
        throw new Error('embed inválido');
      }
      try { sessionStorage.setItem(`canva-short:${shortUrl}`, embedUrl); } catch { /* ok */ }
      return embedUrl;
    })
    .catch((error) => {
      canvaResolveCache.delete(shortUrl); // permite tentar de novo depois
      throw error;
    });
  canvaResolveCache.set(shortUrl, promise);
  return promise;
}
/* Proporção REAL da página do design (oEmbed via nossa rota):
   REGRA do Gabriel (22/12): nunca pode faltar nada que aparece no
   Canva normal. Com a proporção real, a arte entra INTEIRA
   (contain) dentro do preset/formato — se difere, sobra margem
   discreta, nunca corte. */
const canvaSizeCache = new Map<string, Promise<number | null>>();
function fetchCanvaDesignRatio(id: string, token: string | null): Promise<number | null> {
  const key = `${id}/${token ?? ''}`;
  const cached = canvaSizeCache.get(key);
  if (cached) return cached;
  try {
    const saved = Number(sessionStorage.getItem(`canva-ratio-v2:${key}`));
    if (saved > 0.2 && saved < 5) {
      const ready = Promise.resolve(saved);
      canvaSizeCache.set(key, ready);
      return ready;
    }
  } catch { /* sem storage: busca normal */ }
  const view = `https://www.canva.com/design/${id}${token ? `/${token}` : ''}/view`;
  const promise = fetch(`/api/resolve-canva?meta=1&url=${encodeURIComponent(view)}`)
    .then(async (r) => {
      if (!r.ok) return null;
      const d = await r.json() as { width?: unknown; height?: unknown };
      const w = Number(d.width); const h = Number(d.height);
      const ratio = w > 0 && h > 0 ? w / h : null;
      if (ratio) { try { sessionStorage.setItem(`canva-ratio-v2:${key}`, String(ratio)); } catch { /* ok */ } }
      return ratio;
    })
    .catch(() => null);
  canvaSizeCache.set(key, promise);
  return promise;
}
type CapCutResolution =
  | { status: 'loading' }
  | { status: 'ready'; videoUrl: string; posterUrl: string | null }
  | { status: 'error' };
const capcutResolveCache = new Map<string, Promise<{ videoUrl: string; posterUrl: string | null }>>();
function resolveCapCutLink(url: string) {
  const cached = capcutResolveCache.get(url);
  if (cached) return cached;
  const promise = fetch(`/api/resolve-capcut?url=${encodeURIComponent(url)}`)
    .then(async (response) => {
      if (!response.ok) throw new Error('resolve failed');
      const data = await response.json() as { videoUrl?: unknown; posterUrl?: unknown };
      const videoUrl = typeof data.videoUrl === 'string' ? data.videoUrl : '';
      if (!/^https:\/\//.test(videoUrl)) throw new Error('vídeo inválido');
      return { videoUrl, posterUrl: typeof data.posterUrl === 'string' ? data.posterUrl : null };
    })
    .catch((error) => { capcutResolveCache.delete(url); throw error; });
  capcutResolveCache.set(url, promise);
  return promise;
}
/* Preview inline sempre em arte limpa (decisão final do Gabriel,
   21/12 — "batido o martelo"): sem alternador, sem pílulas de rede,
   sem mockup/barras; só o conteúdo na proporção do formato. */
const ROTATE_MS = 5000;
const PAUSE_INTERACTION_MS = 8000;
const PAUSE_MANUAL_MS = 12000;

type Layout = 'instagram' | 'tiktok' | 'linkedin' | 'facebook' | 'shorts' | 'youtube';

function layoutFor(network: string): Layout {
  if (network === 'TikTok') return 'tiktok';
  if (network === 'LinkedIn') return 'linkedin';
  if (network === 'Facebook') return 'facebook';
  if (network === 'Shorts (YouTube)') return 'shorts'; // sempre vertical 9:16
  if (network === 'YouTube') return 'youtube'; // sempre player horizontal 16:9
  return 'instagram'; // Instagram e qualquer outra: modelo atual
}

/**
 * Preview unificado (editor, gestor e portal):
 * - Arte real Canva/imagens/vídeo ou cartão navy simulado sem arte.
 * - Feed/Carrossel 1080×1440 (3:4); Reels/Stories/Vídeo 9:16; YouTube
 *   horizontal 16:9. TikTok é sempre tela 9:16 com rail/legenda/áudio
 *   sobrepostos: arte 3:4 (post/carrossel/mini-carrossel) entra
 *   centralizada com barras pretas em cima e embaixo (letterbox),
 *   vídeo 9:16 preenche a tela toda, sem barras.
 * - Várias redes: alterna o layout do mockup a cada 5s (fade/slide),
 *   com pílulas no topo; hover, toque, carrossel, pin ou clique numa
 *   rede pausam a rotação para não atrapalhar a leitura.
 * - Carrossel (>1 página): dots, setas, swipe e selo “Carrossel • 1/5”.
 * - Pin de ajuste: toque parado marca o ponto; arrastar troca de página.
 */
/**
 * Pool de páginas do Canva: pré-carrega TODAS as páginas em iframes
 * vivos (escalonado, depois da atual, sem travar), segura a página
 * atual visível até a próxima renderizar e faz crossfade/slide suave
 * — sem piscar fundo vazio nem remontar o player a cada troca (era
 * ~1s de flash navy/branco + elementos em etapas; só vizinhas ainda
 * deixava a troca lenta quando o cliente pulava páginas). Página
 * montada nunca desmonta (keep-alive): voltar é instantâneo e nunca
 * cai em tela vazia. Teto de 20 páginas pré-carregadas; design maior
 * usa janela ampla de ±10 ao redor da atual. Sem quantidade de
 * páginas informada (exploração), janela de ±3 que cresce conforme o
 * cliente navega — não monta página que talvez nem exista.
 * O embed vem da nossa rota /api/canva-embed no domínio de embed
 * (origem isolada), que entrega as fotos na maior variante também no
 * celular; se ela falhar, volta sozinho para o embed direto do Canva.
 */
function canvaProxyUrl(id: string, token: string | null, mobile = false, freshToken?: string): string {
  // v= versiona a rota do embed: correção nova vale na hora, sem
  // depender de cache do navegador/CDN expirar (v=5: foto da moldura
  // sumindo por cache velho/proxy de recursos, 29/12/2026). m=1 (só
  // mobile): variante de foto equilibrada (SCREEN_2X) + shim de
  // ready rápido. f= (só editor): token por abertura/design — a
  // rota busca o design ATUAL no Canva, sem cache, pra foto recém-
  // colocada na moldura aparecer ao aplicar o link.
  const query = `id=${encodeURIComponent(id)}${token ? `&token=${encodeURIComponent(token)}` : ''}&v=5${mobile ? '&m=1' : ''}${freshToken ? `&f=${encodeURIComponent(freshToken)}` : ''}`;
  if (typeof window !== 'undefined'
    && window.location.hostname === 'ecossistema-social-media.vercel.app') {
    return `https://ecossistema-social-media-embed.vercel.app/api/canva-embed?${query}`;
  }
  return `/api/canva-embed?${query}`;
}

const CANVA_PRELOAD_ALL_MAX = 20;

function CanvaPool({ designId, token, page, maxPage, knownPages, suspended = false, onStatus, fresh = false }: {
  designId: string; token: string | null; page: number; maxPage: number;
  /** Quantidade de páginas informada: pré-carrega todas (até o teto). */
  knownPages: boolean;
  /** Editor: embed sempre fresco (design atual, sem cache velho). */
  fresh?: boolean;
  /** Mobile: avisa o pai se a arte carregou ou falhou de verdade
      (hint de compartilhamento só aparece em falha real). */
  onStatus?: (status: 'ready' | 'failed') => void;
  /** Pool inline com a tela cheia aberta: no mobile desmonta os
      iframes para não duplicar o custo de memória atrás do overlay. */
  suspended?: boolean;
}) {
  /* Mobile (Gabriel, 16/12 noite): pool de iframes — mesmo enxuto
     (atual+próxima) — com supersampling e fotos pesadas crashava o
     web app no iPhone ao arrastar páginas na tela cheia (tela apagava
     e recomeçava). Provado no design real dele: UM iframe só troca
     de página mudando só o hash da URL (#1 -> #2 -> #5), sem
     recarregar o player. Mobile = iframe único, página pelo hash,
     card fora da tela nem monta. Desktop mantém o pool amplo. */
  const [mobile, setMobile] = useState(false);
  const [mobileKnown, setMobileKnown] = useState(false);
  const [inView, setInView] = useState(false);
  const [everInView, setEverInView] = useState(false);
  const [docVisible, setDocVisible] = useState(true);
  const poolRef = useRef<HTMLDivElement>(null);
  // Token fresco do editor: nasce na abertura e renasce quando o
  // design/link troca — reaplicar o link busca o estado atual.
  const freshRef = useRef<{ key: string; token: string }>({ key: '', token: '' });
  const freshKey = `${designId}/${token ?? ''}`;
  if (fresh && freshRef.current.key !== freshKey) {
    freshRef.current = { key: freshKey, token: Date.now().toString(36) };
  }
  const freshToken = fresh ? freshRef.current.token : undefined;
  useEffect(() => {
    const query = window.matchMedia('(max-width: 767px)');
    const update = () => { setMobile(query.matches); setMobileKnown(true); };
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    const el = poolRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true); setEverInView(true); return undefined;
    }
    const observer = new IntersectionObserver((entries) => {
      const visibleNow = entries.some((e) => e.isIntersecting);
      setInView(visibleNow);
      if (visibleNow) setEverInView(true);
    }, { rootMargin: window.matchMedia('(max-width: 767px)').matches ? '120px' : '800px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const update = () => setDocVisible(!document.hidden);
    update();
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);
  const [ready, setReady] = useState<ReadonlySet<number>>(new Set());
  const [alive, setAlive] = useState(false);
  const [visible, setVisible] = useState(page);
  const [fallback, setFallback] = useState(false);
  const [direction, setDirection] = useState(1);
  const [mountedPages, setMountedPages] = useState<ReadonlySet<number>>(() => new Set([page]));
  const frames = useRef(new Map<number, HTMLIFrameElement>());
  const prevPage = useRef(page);

  // Design trocou (editor): pool nasce de novo na página atual.
  useEffect(() => {
    setReady(new Set()); setAlive(false); setVisible(page); setFallback(false);
    setMountedPages(new Set([page])); prevPage.current = page;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [designId, token]);

  // Páginas que devem estar montadas: todas (quantidade conhecida e
  // dentro do teto), janela ampla em design enorme, ou ±3 explorando.
  const preloadTargets = (() => {
    if (!mobile && knownPages && maxPage <= CANVA_PRELOAD_ALL_MAX) {
      return Array.from({ length: maxPage }, (_, i) => i + 1);
    }
    if (mobile) {
      // Mobile enxuto (16/12, vídeo do Gabriel: portal travado):
      // só a página atual + a próxima pré-carregada. ±1 mantinha 3
      // players vivos por card (× vários cards + tela cheia) e o
      // iPhone engasgava/recarregava. Voltar remonta sob demanda,
      // segurando a atual visível até renderizar (sem flash).
      return page < maxPage ? [page, page + 1] : [page];
    }
    const radius = knownPages ? 10 : 3;
    const targets: number[] = [];
    for (let p = Math.max(1, page - radius); p <= Math.min(maxPage, page + radius); p += 1) targets.push(p);
    return targets;
  })();
  // Ordem de pré-carga: da página atual para fora (vizinhas primeiro).
  const preloadQueue = [...preloadTargets].sort(
    (a, b) => Math.abs(a - page) - Math.abs(b - page) || a - b,
  );

  // Página alvo e vizinhas imediatas montam na hora ao navegar; o
  // restante entra escalonado depois que a atual renderizou, uma a
  // cada ~280ms, sem competir com o primeiro carregamento.
  useEffect(() => {
    if (mobile) return; // iframe único: sem pool para montar
    setMountedPages((current) => {
      const next = new Set(current);
      next.add(visible); next.add(page);
      // No mobile as vizinhas entram escalonadas (abaixo), não em
      // rajada junto da página alvo.
      if (!mobile) {
        if (page > 1) next.add(page - 1);
        if (page < maxPage) next.add(page + 1);
      }
      return next.size === current.size ? current : next;
    });
  }, [page, visible, maxPage, mobile]);


  useEffect(() => {
    if (mobile) return undefined; // iframe único: sem pré-carga
    if (!ready.has(visible)) return undefined;
    // Pré-carga pausa fora da tela ou com a aba oculta.
    if (!inView || !docVisible || (mobile && suspended)) return undefined;
    const pending = preloadQueue.filter((p) => !mountedPages.has(p));
    if (!pending.length) return undefined;
    const timer = window.setTimeout(() => {
      setMountedPages((current) => {
        if (current.has(pending[0])) return current;
        const next = new Set(current); next.add(pending[0]); return next;
      });
    }, mobile ? 1600 : 280);
    return () => window.clearTimeout(timer);
    // preloadQueue deriva de page/maxPage/knownPages a cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, visible, mountedPages, page, maxPage, knownPages, mobile, inView, docVisible, suspended]);

  useEffect(() => {
    if (page !== prevPage.current) {
      setDirection(page > prevPage.current ? 1 : -1);
      prevPage.current = page;
    }
  }, [page]);

  const markReady = useCallback((p: number) => {
    setReady((current) => {
      if (current.has(p)) return current;
      const next = new Set(current); next.add(p); return next;
    });
  }, []);

  // Sinal de renderização vindo do shim da nossa rota de embed.
  useEffect(() => {
    if (fallback) return undefined;
    const onMessage = (event: MessageEvent) => {
      const type = (event.data as { type?: unknown } | null)?.type;
      if (type !== 'ecossistema-canva-ready' && type !== 'ecossistema-canva-alive') return;
      for (const [p, frame] of frames.current) {
        if (frame.contentWindow && event.source === frame.contentWindow) {
          setAlive(true);
          if (type === 'ecossistema-canva-ready') markReady(p);
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [fallback, markReady]);

  // Rota de embed nem sinalizou vida: embed direto do Canva (nunca
  // quebra). Se sinalizou mas o load travou, mostra o que renderizou.
  useEffect(() => {
    // Mobile (iframe único): pronta = chave 0; desktop: página visível.
    const readyKey = mobile ? 0 : visible;
    if (fallback || ready.has(readyKey)) return undefined;
    const timer = window.setTimeout(() => {
      if (alive) markReady(readyKey);
      else { setFallback(true); setReady(new Set()); }
    }, mobile ? (alive ? 2800 : 6000) : (alive ? 10000 : 7000));
    return () => window.clearTimeout(timer);
  }, [fallback, ready, visible, alive, markReady, mobile]);

  // Mobile: status honesto pro pai — pronta, ou falha de verdade
  // (rota de embed e embed direto sem carregar). O hint de
  // compartilhamento só aparece nessa falha, nunca com arte na tela.
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [designId, token]);
  useEffect(() => {
    if (!mobile) return undefined;
    if (ready.has(0)) { onStatus?.('ready'); return undefined; }
    if (!fallback) return undefined;
    const timer = window.setTimeout(() => { setFailed(true); onStatus?.('failed'); }, 9000);
    return () => window.clearTimeout(timer);
  }, [mobile, ready, fallback, onStatus]);

  // Página alvo pronta -> crossfade para ela.
  useEffect(() => {
    if (ready.has(page) && visible !== page) setVisible(page);
  }, [ready, page, visible]);

  // Desktop: keep-alive, página montada nunca desmonta. Mobile:
  // iframe único (abaixo); card que nunca entrou na tela não monta.
  /* Desktop também: card longe da tela não monta pool de iframes
     competindo com a primeira arte (portal com vários posts).
     rootMargin de 800px pré-carrega antes de chegar na tela. */
  const gated = !mobileKnown || !everInView;
  const mounted = gated ? [] : [...mountedPages]
    .filter((p) => p >= 1 && p <= maxPage)
    .sort((a, b) => a - b);
  const firstLoading = mobile
    ? !ready.has(0) && !failed
    : !ready.has(visible) || gated;

  if (mobile) {
    // Iframe ÚNICO: trocar de página muda só o hash (#p) — o player
    // navega internamente sem recarregar (provado no design real:
    // #1 -> #2 -> #5 no mesmo iframe). Um player por card, sem pool,
    // sem remontar na tela cheia (mesmo elemento vira fixed por CSS).
    const src = fallback
      ? canvaEmbedUrl(designId, page, token)
      : `${canvaProxyUrl(designId, token, true, freshToken)}#${page}`;
    return (
      <div ref={poolRef} className="canva-pool">
        {!gated ? (
          <div className="canva-page is-visible" style={{ zIndex: 2 }}>
            <iframe
              ref={(el) => {
                if (el) frames.current.set(0, el);
                else frames.current.delete(0);
              }}
              className="art-embed"
              src={src}
              title={`Arte do Canva — página ${page}`}
              loading="eager"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              sandbox="allow-scripts allow-same-origin allow-popups allow-presentation"
              onLoad={() => {
                // Load do iframe = arte renderizada; não espera o
                // window load das fotos pesadas (skeleton preso).
                window.setTimeout(() => markReady(0), fallback ? 900 : 500);
              }}
            />
          </div>
        ) : null}
        {firstLoading ? (
          <span className="art-skeleton" role="status" aria-label="Carregando arte do Canva">
            <span className="art-skeleton-shimmer" />
            <span className="art-skeleton-label">Carregando arte…</span>
          </span>
        ) : null}
        {failed ? (
          <span className="art-skeleton" role="status">
            <span className="art-skeleton-label">
              Não consegui carregar a arte — confira o compartilhamento do Canva.
            </span>
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <div ref={poolRef} className="canva-pool">
      {mounted.map((p) => {
        const isVisible = p === visible;
        const src = fallback
          ? canvaEmbedUrl(designId, p, token)
          : `${canvaProxyUrl(designId, token, mobile, freshToken)}#${p}`;
        return (
          <div key={`${fallback ? 'direct' : 'proxy'}-${p}`}
            className={`canva-page${isVisible ? ' is-visible' : ''}`}
            style={{
              zIndex: isVisible ? 2 : 1,
              transform: isVisible ? 'translateX(0)' : `translateX(${direction * 22}px)`,
            }}
            aria-hidden={!isVisible}>
            <iframe
              ref={(el) => {
                if (el) frames.current.set(p, el);
                else frames.current.delete(p);
              }}
              className="art-embed"
              src={src}
              title={isVisible ? `Arte do Canva — página ${p}` : undefined}
              loading={isVisible ? 'eager' : 'lazy'}
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              sandbox="allow-scripts allow-same-origin allow-popups allow-presentation"
              onLoad={() => {
                // Embed direto não tem shim: load + folga de render.
                // Mobile: load do iframe = arte renderizada; não
                // espera o sinal do shim (que aguardava o window
                // load com as fotos gigantes — "Carregando arte…"
                // preso por ~10s no vídeo do Gabriel).
                if (fallback) window.setTimeout(() => markReady(p), 900);
                else if (mobile) window.setTimeout(() => markReady(p), 500);
              }}
            />
          </div>
        );
      })}
      {firstLoading ? (
        <span className="art-skeleton" role="status" aria-label="Carregando arte do Canva">
          <span className="art-skeleton-shimmer" />
          <span className="art-skeleton-label">Carregando arte…</span>
        </span>
      ) : null}
    </div>
  );
}

export default function PostPreview({
  post, clientName, handle, color, pin, pins, pinMode, onPin, onPinRemove, dateLabel, avatarUrl, avatarBg,
  variant = 'manager', pagesOverride, fullscreenActions, pageOverride, onPageChange,
}: {
  post: Post; clientName: string; handle?: string | null; color: string;
  dateLabel?: string; avatarUrl?: string | null; avatarBg?: string | null;
  pin?: { x: number; y: number } | null;
  /* page: página onde o ponto foi marcado — ele só aparece nela.
     label: número exibido; id+removable: ponto novo do cliente, que
     ele remove tocando no próprio pin. */
  pins?: Array<{ x: number; y: number; page?: number; resolved?: boolean;
    label?: number; id?: string; removable?: boolean }>;
  pinMode?: boolean;
  onPin?: (pin: { x: number; y: number; page: number }) => void;
  onPinRemove?: (id: string) => void;
  variant?: 'editor' | 'manager' | 'portal';
  pagesOverride?: number;
  /** Página controlada de fora (post com opções: página = opção).
      Sem isso, a página é interna como sempre. */
  pageOverride?: number;
  onPageChange?: (page: number) => void;
  /** Ações (aprovar/ajustar) exibidas no rodapé da tela cheia do portal. */
  fullscreenActions?: (close: () => void) => React.ReactNode;
}) {
  const networks = parseNetworks(post.network);
  const networksKey = networks.join('|');
  const media = resolvePostMedia(post.media_url, post.checklist, pagesOverride);
  const total = media.totalPages;
  const [internalPage, setInternalPage] = useState(1);
  const page = Math.min(Math.max(1, pageOverride ?? internalPage), Math.max(1, total));
  const setPage = (next: number | ((p: number) => number)) => {
    const value = typeof next === 'function' ? next(page) : next;
    const clamped = Math.min(Math.max(1, value), Math.max(1, total));
    setInternalPage(clamped);
    if (pageOverride !== undefined && clamped !== pageOverride) onPageChange?.(clamped);
  };
  const [broken, setBroken] = useState<Record<number, boolean>>({});
  const [dragX, setDragX] = useState(0);
  const [activeIdx, setActiveIdx] = useState(0);
  const [hover, setHover] = useState(false);
  const [pauseUntil, setPauseUntil] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [muted, setMuted] = useState(true);
  const [videoProgress, setVideoProgress] = useState(0);
  const [captionOpen, setCaptionOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  /* Mobile (≤767px): tela cheia REUSA o pool inline já carregado
     (a arte vira fixed por CSS) em vez de montar um segundo pool do
     zero — era o "Carregando arte…" de ~10s + reload no iPhone.
     Desktop mantém o overlay/pool próprios, intocado. */
  const [isMobile, setIsMobile] = useState(false);
  /* Mobile tela cheia (Gabriel, 22/12): TUDO preto ao redor da arte —
     inclusive a barra do navegador. O portal nasce na cor do cliente
     (html/theme-color) e o gestor no navy; ao abrir a tela cheia no
     celular, html/body e theme-color viram preto puro e restauram
     ao fechar. Desktop intocado. */
  useEffect(() => {
    if (!fullscreen || !isMobile) return;
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlBg = html.style.backgroundColor;
    const prevBodyBg = body.style.backgroundColor;
    html.style.backgroundColor = '#000';
    body.style.backgroundColor = '#000';
    const prevMeta = document.querySelector('meta[name="theme-color"]');
    const prevContent = prevMeta?.getAttribute('content') ?? null;
    let meta = prevMeta as HTMLMetaElement | null;
    if (meta) {
      const fresh = document.createElement('meta');
      fresh.name = 'theme-color';
      fresh.content = '#000000';
      meta.replaceWith(fresh);
      meta = fresh;
    }
    return () => {
      html.style.backgroundColor = prevHtmlBg;
      body.style.backgroundColor = prevBodyBg;
      if (meta && prevContent !== null) {
        const restored = document.createElement('meta');
        restored.name = 'theme-color';
        restored.content = prevContent;
        meta.replaceWith(restored);
      }
    };
  }, [fullscreen, isMobile]);
  const [artInView, setArtInView] = useState(true);
  useEffect(() => {
    const query = window.matchMedia('(max-width: 767px)');
    const update = () => setIsMobile(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  /* Supersampling do Canva pelo DPR REAL (JS): a media query
     min-resolution nem sempre dispara no Safari do iPhone, e o fator
     ficava em 2x numa tela DPR 3 — canvas menor que os pixels físicos
     e foto macia no preview/tela cheia. Fator = DPR + 1 (teto 4):
     iPhone DPR 3 -> 4x, retina DPR 2 -> 3x, desktop DPR 1 -> 2x. */
  const [canvaSs, setCanvaSs] = useState(2);
  useEffect(() => {
    const update = () => {
      const dpr = window.devicePixelRatio || 1;
      // Mobile: teto 3x (canvas 1:1 com os pixels físicos do iPhone;
      // a foto já vem na maior variante pela rota de embed). 4x em
      // vários iframes vivos pesava na memória e o iOS recarregava
      // o web app (Gabriel, 16/12).
      const mobileNow = window.matchMedia('(max-width: 767px)').matches;
      // Mobile: 2x CONSTANTE no preview e na tela cheia (canvas
      // ~780px + foto SCREEN_2X). Subir pra 3x ao abrir a tela cheia
      // redimensionava o viewport do player (canvas ~1170x2650),
      // relayout pesado, arte em branco e crash no iPhone. Sem
      // salto de fator, abrir/fechar não força o player a refazer
      // o canvas. Desktop: regra de antes.
      if (mobileNow) { setCanvaSs(2); return; }
      setCanvaSs(Math.min(4, Math.max(2, Math.ceil(dpr) + 1)));
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [fullscreen]);
  const canvaVars = {
    '--canva-ss': canvaSs,
    '--canva-scale': 1 / canvaSs,
  } as React.CSSProperties;
  const [canvaResolution, setCanvaResolution] = useState<CanvaResolution>({ status: 'loading' });
  const [canvaFailed, setCanvaFailed] = useState(false);
  const onCanvaStatus = useCallback((status: 'ready' | 'failed') => {
    setCanvaFailed(status === 'failed');
  }, []);
  const [capcutResolution, setCapcutResolution] = useState<CapCutResolution>({ status: 'loading' });
  const gesture = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const artRef = useRef<HTMLDivElement>(null);
  const fullscreenRef = useRef<HTMLDivElement>(null);
  const enteredNativeFullscreen = useRef(false);

  const closeFullscreen = useCallback(() => {
    setFullscreen(false);
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    if (doc.fullscreenElement) void doc.exitFullscreen().catch(() => { /* já saiu */ });
    else if (doc.webkitFullscreenElement) void doc.webkitExitFullscreen?.();
  }, []);

  const activeNetwork = networks[Math.min(activeIdx, networks.length - 1)] ?? 'Instagram';
  const layout = layoutFor(activeNetwork);
  // Stories tem chrome próprio por rede (progresso, avatar, responder) —
  // nunca o layout de feed. LinkedIn/YouTube/Shorts não têm Stories.
  const isStories = post.format === 'Stories';
  const storiesSupported = layout === 'instagram' || layout === 'facebook' || layout === 'tiktok';
  const verticalFormat = post.format === 'Reels' || post.format === 'Stories';
  // TikTok: a tela é sempre 9:16 com rail + legenda + áudio sobrepostos,
  // pra qualquer formato. Post/carrossel/mini-carrossel tem arte
  // 1080×1440 (3:4): ela entra centralizada na tela 9:16 com barras
  // pretas em cima e embaixo (letterbox), sem esticar nem cortar.
  // Vídeo 9:16 preenche tudo, sem barras.
  const photoFormat = post.format === 'Post' || isCarouselFormat(post.format);
  const tiktokLetterbox = layout === 'tiktok' && photoFormat;
  const ratioClass = isStories
    ? 'vertical'
    : layout === 'youtube'
    ? 'wide'
    : layout === 'tiktok' || layout === 'shorts' || verticalFormat
      ? 'vertical'
      : layout === 'linkedin' && post.format === 'Vídeo'
        ? 'ratio-43'
        : '';
  /* Tela cheia do PORTAL sem mockup (pedido do Gabriel, 21/12): arte
     limpa, maior possível na proporção do FORMATO (não da rede) —
     Stories/Reels 9:16 (sem a tela 9:19,5 nem chrome), post/carrossel
     3:4 mesmo no TikTok/Shorts (sem letterbox/rail), vídeo horizontal
     16:9 no YouTube e 4:3 no LinkedIn. Preview normal e gestor/editor
     seguem com o mockup fiel por rede, intocados. */
  const cleanFullscreen = fullscreen && variant === 'portal';
  /* Preview inline limpa (teste): arte na proporção do formato, sem
     mockup/barras. Tela cheia segue como já estava (portal limpa). */
  const cleanInline = !fullscreen;
  const cleanArt = cleanFullscreen || cleanInline;
  const cleanRatioClass = photoFormat
    ? ''
    : layout === 'youtube'
      ? 'wide'
      : layout === 'linkedin' && post.format === 'Vídeo'
        ? 'ratio-43'
        : 'vertical';
  /* Preset de dimensionamento interno (Gabriel, 22/12): a preview de
     post/carrossel usa as dimensões escolhidas no editor (padrão
     1080×1440). Interno: nenhum rótulo aparece pro cliente. */
  /* Cada post carrega o SEU preset (Gabriel, 22/12): moldura exata
     daquele dimensionamento em editor/gestor/portal/tela cheia, cada
     card independente numa rodada. Sem preset salvo vale o padrão
     1080×1440 — nunca a proporção genérica da classe CSS. */
  const postPreset = photoFormat
    ? (parsePostPreset(post.checklist) ?? DEFAULT_PRESET) : null;
  const presetRatio = postPreset ? postPreset.width / postPreset.height : null;
  const canvaArtStyle: React.CSSProperties = presetRatio && cleanArt
    ? { aspectRatio: `${presetRatio}` }
    : {};
  const isVideoPost = isVideoFormat(post.format) || media.kind === 'video' || media.kind === 'capcut'
    || media.urls.some((url) => isVideoUrl(url));
  const hasRealVideo = media.kind === 'video' || media.kind === 'capcut'
    || (media.kind === 'images' && media.urls.some((url) => isVideoUrl(url)));
  const showVideoOverlay = isVideoPost && !isStories && !hasRealVideo && media.kind !== 'invalid';
  const hasRealArt = media.kind === 'canva' || media.kind === 'images' || media.kind === 'video'
    || media.kind === 'capcut';
  // O Canva não expõe a quantidade de páginas do design. Se o gestor não
  // informou (total=1), as setas/swipe continuam liberados para navegar
  // pelas páginas do embed (#2, #3…) em vez de travar num beco sem saída:
  // era isso que fazia o cliente "não conseguir mexer" no preview.
  const canExploreCanva = media.kind === 'canva' && total <= 1;
  const maxPage = total > 1 ? total : canExploreCanva ? 20 : 1;
  const showArrows = maxPage > 1;
  const showBadge = !isStories && (total > 1 || isCarouselFormat(post.format));
  const allPins = pins ?? (pin ? [{ ...pin }] : []);
  const checklist = visibleChecklist(post.checklist);
  const displayHandle = handle || clientName;
  const atHandle = displayHandle.startsWith('@') ? displayHandle : `@${displayHandle.replace(/\s+/g, '').toLowerCase()}`;

  const pauseRotation = useCallback((ms: number) => {
    setPauseUntil((current) => Math.max(current, Date.now() + ms));
  }, []);

  // Link curto canva.link: resolve o redirect no servidor e só então
  // monta o iframe. Nunca cai no fallback de imagem quebrada.
  const canvaShortUrl = media.kind === 'canva' && media.canvaNeedsResolve
    ? media.canvaUrl : null;
  useEffect(() => {
    if (!canvaShortUrl) return undefined;
    let alive = true;
    setCanvaResolution({ status: 'loading' });
    // Debounce: colar/digitar no editor não dispara uma busca por tecla.
    const timer = window.setTimeout(() => {
      resolveCanvaShortLink(canvaShortUrl)
        .then((embedUrl) => { if (alive) setCanvaResolution({ status: 'ready', embedUrl }); })
        .catch(() => { if (alive) setCanvaResolution({ status: 'error' }); });
    }, 350);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [canvaShortUrl]);


  // CapCut: resolve o arquivo de vídeo no servidor e toca nativo
  // (autoplay mudo em loop + botão de som), nível Canva sem iframe.
  const capcutUrl = media.kind === 'capcut' ? media.capcutUrl : null;
  useEffect(() => {
    if (!capcutUrl) return undefined;
    let alive = true;
    setCapcutResolution({ status: 'loading' });
    const timer = window.setTimeout(() => {
      resolveCapCutLink(capcutUrl)
        .then((data) => { if (alive) setCapcutResolution({ status: 'ready', ...data }); })
        .catch(() => { if (alive) setCapcutResolution({ status: 'error' }); });
    }, 350);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [capcutUrl]);

  const canvaDesign = media.kind !== 'canva'
    ? null
    : media.canvaId
      ? { id: media.canvaId, token: media.canvaToken }
      : canvaResolution.status === 'ready'
        ? (() => {
            const m = /\/design\/([A-Za-z0-9_-]+)(?:\/([A-Za-z0-9_-]+))?\/view\?embed$/
              .exec(canvaResolution.embedUrl);
            return m ? { id: m[1], token: m[2] ?? null } : null;
          })()
        : null;

  /* Arte Canva INTEIRA sempre (regra do Gabriel): caixa contain da
     proporção real do design dentro da moldura (preset/formato).
     Design mais alto que a moldura -> caixa mais estreita; mais
     largo -> caixa mais baixa; margem discreta do fundo, sem corte
     em nenhuma borda, em editor/gestor/portal/tela cheia. */
  const [designRatio, setDesignRatio] = useState<number | null>(null);
  const canvaDesignKey = canvaDesign ? `${canvaDesign.id}/${canvaDesign.token ?? ''}` : null;
  useEffect(() => {
    /* CONFIA NO PRESET (Gabriel, 22/12): com preset estabelecido no
       post (incl. padrão dele), a detecção do Canva nem é consultada
       — ela devolveu 0,75 pra design 1080×1350 (0,80) e encolheu a
       arte dentro da moldura com faixas pretas topo/base. Detecção
       é só fallback de formato sem preset (Stories/Reels/vídeo). */
    if (!canvaDesign || presetRatio) { setDesignRatio(null); return undefined; }
    let alive = true;
    fetchCanvaDesignRatio(canvaDesign.id, canvaDesign.token)
      .then((ratio) => { if (alive) setDesignRatio(ratio); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvaDesignKey, presetRatio]);
  const ratioValue = (cls: string) => cls === 'vertical' ? 9 / 16 : cls === 'wide' ? 16 / 9 : cls === 'ratio-43' ? 4 / 3 : 3 / 4;
  const frameRatioFor = (clean: boolean) => {
    if (!clean && isStories) return 9 / 16;
    if (!clean && tiktokLetterbox) return 3 / 4;
    if (presetRatio) return presetRatio;
    return ratioValue(clean ? cleanRatioClass : ratioClass);
  };
  const artBoxFor = (clean: boolean) => {
    const frameRatio = frameRatioFor(clean);
    if (!designRatio) return { bw: 1, bh: 1 };
    /* CONFIA NO PRESET (Gabriel, 22/12): preset estabelecido é a
       verdade absoluta da moldura — caixa 100%×100%, arte inteira
       encostando nas bordas arredondadas, detecção nunca encolhe.
       Sem preset, arte limpa também é 100%×100% (moldura no
       fallback detectado/formato). */
    if (clean || presetRatio) return { bw: 1, bh: 1 };
    /* Design batendo com o preset (diferença de arredondamento do
       oEmbed): arte de ponta a ponta, sem margemzinha residual. */
    if (Math.abs(designRatio / frameRatio - 1) < 0.02) return { bw: 1, bh: 1 };
    return designRatio >= frameRatio
      ? { bw: 1, bh: frameRatio / designRatio }
      : { bw: designRatio / frameRatio, bh: 1 };
  };
  const artRectFor = (clean: boolean) => {
    const { bw, bh } = artBoxFor(clean);
    const fy = !clean && tiktokLetterbox ? 0.125 : 0;
    const fh = !clean && tiktokLetterbox ? 0.75 : !clean && isStories ? 0.9103 : 1;
    return {
      x: (1 - bw) / 2, y: fy + ((1 - bh) / 2) * fh,
      w: bw, h: bh * fh, bw, bh,
    };
  };
  const artBoxVars = (clean: boolean, inFullscreen = false) => {
    const { bw, bh } = artBoxFor(clean);
    return {
      '--canva-box-w': `${bw * 100}%`,
      '--canva-box-h': `${bh * 100}%`,
      /* Tela cheia SEM extremidades arredondadas (Gabriel, 22/12):
         interno e cliente, qualquer conteúdo/formato/preset — a
         tela cheia demonstra exatamente como o conteúdo consta.
         Preview inline mantém as bordas arredondadas elegantes. */
      '--canva-box-radius': inFullscreen ? '0px'
        : bw >= 0.999 && bh >= 0.999 ? '24px' : '16px',
    } as React.CSSProperties;
  };
  /* CONFIA NO PRESET (Gabriel, 22/12): a moldura é EXATAMENTE o
     preset estabelecido no post (sem preset salvo, o padrão dele
     1080×1440). A detecção do Canva só entra como fallback em
     formato sem preset — nunca sobrescreve nem encolhe. Vale
     editor, gestor, portal, placeholder mobile e tela cheia. */
  const hugRatio = presetRatio ?? designRatio;
  const hugStyle: React.CSSProperties = hugRatio && cleanArt
    ? { aspectRatio: `${hugRatio}` }
    : canvaArtStyle;

  // Trocar de post/arte/formato volta para a primeira página.
  useEffect(() => { if (pageOverride === undefined) setInternalPage(1); setBroken({}); setDragX(0); setVideoProgress(0); },
    [post.id, post.media_url, post.format]);
  useEffect(() => { setPage((p) => Math.min(Math.max(1, p), maxPage)); }, [maxPage]);
  // Redes mudaram (editor): mantém a ativa se ela continuar selecionada.
  useEffect(() => {
    setActiveIdx((idx) => Math.min(idx, networks.length - 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [networksKey]);
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(query.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  // Rotação automática entre redes a cada 5s, pausada por hover/interação.
  useEffect(() => {
    const el = artRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver((entries) => {
      setArtInView(entries.some((e) => e.isIntersecting));
    }, { rootMargin: '60px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (networks.length <= 1 || reducedMotion || hover || cleanArt) return undefined;
    // Mobile: não gira rede fora da tela nem na tela cheia (cada
    // troca muda o layout e força relayout do player — engasgo).
    if (isMobile && (fullscreen || !artInView)) return undefined;
    const delay = Math.max(ROTATE_MS, pauseUntil - Date.now());
    const timer = window.setTimeout(() => {
      setActiveIdx((idx) => (idx + 1) % networks.length);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [networks.length, networksKey, activeIdx, hover, pauseUntil, reducedMotion, isMobile, fullscreen, artInView, cleanArt]);

  // Tela cheia DE VERDADE: Fullscreen API no overlay quando o navegador
  // permite (desktop/Android). No iPhone, o Safari não libera fullscreen
  // de elemento comum; aí o overlay cobre 100dvw/100dvh com scroll travado
  // (ver CSS .art-fullscreen) — é o máximo que o iOS permite numa página.
  useEffect(() => {
    if (!fullscreen) return undefined;
    enteredNativeFullscreen.current = false;
    const el = fullscreenRef.current as (HTMLDivElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    }) | null;
    const doc = document as Document & { webkitFullscreenElement?: Element | null };
    const request = el?.requestFullscreen?.bind(el) ?? el?.webkitRequestFullscreen?.bind(el);
    let cancelRaf: (() => void) | undefined;
    if (!isMobile && el && request && !doc.fullscreenElement && !doc.webkitFullscreenElement) {
      // No próximo frame o portal já está no DOM; a ativação do toque
      // ainda vale para o navegador aceitar o pedido.
      const raf = window.requestAnimationFrame(() => {
        try {
          const result = request() as Promise<void> | undefined;
          result?.catch(() => { /* sem permissão: fica o overlay 100dvh */ });
        } catch { /* idem */ }
      });
      cancelRaf = () => window.cancelAnimationFrame(raf);
    }
    const onFullscreenChange = () => {
      const active = document.fullscreenElement ?? doc.webkitFullscreenElement;
      if (active) enteredNativeFullscreen.current = true;
      // Esc nativo saiu do fullscreen: fecha o overlay junto.
      else if (enteredNativeFullscreen.current) setFullscreen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeFullscreen();
      if (e.key === 'ArrowRight') goTo(page + 1);
      if (e.key === 'ArrowLeft') goTo(page - 1);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('webkitfullscreenchange', onFullscreenChange);
    const previousOverflow = document.body.style.overflow;
    const previousOverscroll = document.body.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'none';
    return () => {
      cancelRaf?.();
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', onFullscreenChange);
      document.body.style.overflow = previousOverflow;
      document.body.style.overscrollBehavior = previousOverscroll;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullscreen, page, maxPage, closeFullscreen]);

  // Vídeo: só o slide ativo toca; pausa fora da tela ou com aba oculta.
  useEffect(() => {
    const root = artRef.current;
    if (!root) return undefined;
    const sync = () => {
      root.querySelectorAll<HTMLVideoElement>('video[data-slide]').forEach((video) => {
        const isActive = Number(video.dataset.slide) === page - 1;
        video.muted = muted;
        if (isActive && !document.hidden) video.play().catch(() => { /* autoplay bloqueado */ });
        else video.pause();
      });
    };
    sync();
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) {
          root.querySelectorAll('video').forEach((v) => v.pause());
        } else sync();
      });
    }, { threshold: 0.25 });
    observer.observe(root);
    document.addEventListener('visibilitychange', sync);
    return () => { observer.disconnect(); document.removeEventListener('visibilitychange', sync); };
  }, [page, muted, media.kind, post.media_url]);

  const goTo = (next: number) => {
    pauseRotation(PAUSE_INTERACTION_MS);
    setPage(Math.min(maxPage, Math.max(1, next)));
  };

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    pauseRotation(PAUSE_INTERACTION_MS);
    // Captura o ponteiro na nossa camada: o gesto nunca cai dentro do
    // iframe do Canva (que tem controles próprios e engolia o swipe).
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* sem captura */ }
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
  }
  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (!g || g.id !== event.pointerId) return;
    const dx = event.clientX - g.x;
    const dy = event.clientY - g.y;
    if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy)) {
      g.moved = true;
      // dragX só move a trilha de imagens; no Canva mobile ele só
      // re-renderizava o preview a cada movimento do dedo.
      if (maxPage > 1 && !(isMobile && media.kind === 'canva')) setDragX(dx);
    }
  }
  function endGesture(event: React.PointerEvent<HTMLDivElement>, cancelled = false) {
    const g = gesture.current;
    gesture.current = null;
    setDragX(0);
    if (!g || g.id !== event.pointerId || cancelled) return;
    const dx = event.clientX - g.x;
    const dy = event.clientY - g.y;
    if (maxPage > 1 && Math.abs(dx) >= 42 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      goTo(page + (dx < 0 ? 1 : -1));
      return;
    }
    if (pinMode && onPin && !g.moved && Math.abs(dx) < 10 && Math.abs(dy) < 10) {
      pauseRotation(PAUSE_INTERACTION_MS);
      const rect = event.currentTarget.getBoundingClientRect();
      // Pin é coordenada da ARTE VISÍVEL (caixa contain): toque na
      // margem discreta, barra do TikTok ou tarja dos Stories não marca.
      const art = artRectFor(cleanArt);
      const x = (((event.clientX - rect.left) / rect.width) - art.x) / art.w * 100;
      const y = (((event.clientY - rect.top) / rect.height) - art.y) / art.h * 100;
      if (x < 0 || x > 100 || y < 0 || y > 100) return;
      onPin({ x: Math.round(x), y: Math.round(y), page });
    }
  }

  const avatar = (className = 'avatar') => (
    <span className={`${className}${avatarUrl ? ' has-logo' : ''}`}
      style={avatarUrl ? undefined : { background: color }}>
      {avatarUrl ? <ClientLogo src={avatarUrl} bg={avatarBg} /> : clientName.slice(0, 1).toUpperCase()}
    </span>
  );
  const captionText = [post.caption, isStories ? '' : post.hashtags].filter(Boolean).join('\n');
  const longCaption = captionText.length > 140;
  const textAbove = (
    <div className="net-text-above">
      <p style={{ margin: 0 }}>
        {captionOpen || !longCaption ? captionText : `${captionText.slice(0, 140).trimEnd()}…`}
        {longCaption ? (
          <button type="button" className="net-more"
            onClick={() => { pauseRotation(PAUSE_INTERACTION_MS); setCaptionOpen((v) => !v); }}>
            {captionOpen ? ' ver menos' : ' …ver mais'}
          </button>
        ) : null}
      </p>
    </div>
  );

  const artSurface = (inFullscreen: boolean, reusePool = false) => {
    const clean = (inFullscreen && variant === 'portal') || (!inFullscreen && cleanInline);
    return (
    <>
      {/* Moldura da arte: tela toda nas redes normais; no TikTok com arte
          3:4, faixa central de 75% da tela 9:16 (barras pretas fora). */}
      <div className={`art-frame${hasRealArt ? ' has-art' : ''}`}
        style={{ background: hasRealArt ? '#14141f' : `linear-gradient(150deg, ${color}, #11114e 130%)` }}>
        {media.kind === 'canva' && canvaDesign ? (
          <CanvaPool key={inFullscreen && !reusePool ? 'fs' : 'pv'}
            designId={canvaDesign.id} token={canvaDesign.token}
            page={page} maxPage={maxPage} knownPages={total > 1}
            suspended={!inFullscreen && fullscreen && !isMobile}
            fresh={variant === 'editor'}
            onStatus={onCanvaStatus} />
        ) : null}

        {media.kind === 'canva' && !canvaDesign ? (
          <span className="art-broken" role="status">
            <Icon name="image" size={30} />
            {canvaResolution.status === 'error'
              ? 'Não consegui abrir este link do Canva. Confira se o compartilhamento está como ‘Qualquer pessoa com o link’ e cole o link de novo.'
              : 'Carregando arte do Canva…'}
          </span>
        ) : null}

        {media.kind === 'capcut' && capcutResolution.status === 'ready' ? (
          <video data-slide={0} className="art-video art-video-fill" src={capcutResolution.videoUrl}
            poster={capcutResolution.posterUrl ?? undefined}
            autoPlay muted={muted} loop playsInline preload="auto"
            aria-label={`${post.title} — vídeo do CapCut`}
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              if (v.duration) setVideoProgress(v.currentTime / v.duration);
            }}
            onError={() => setCapcutResolution({ status: 'error' })} />
        ) : null}
        {media.kind === 'capcut' && capcutResolution.status !== 'ready' ? (
          <span className="art-broken" role="status">
            <Icon name="clapper" size={30} />
            {capcutResolution.status === 'error'
              ? 'Não consegui abrir este vídeo do CapCut. Confira se o link é de compartilhamento público (Compartilhar → Copiar link, ou Exportar → Compartilhar como apresentação) e cole de novo.'
              : 'Carregando vídeo do CapCut…'}
          </span>
        ) : null}

        {media.kind === 'images' || media.kind === 'video' ? (
          <div
            className="art-track"
            style={{
              transform: `translateX(calc(${-(page - 1) * 100}% + ${dragX}px))`,
              transition: dragX ? 'none' : undefined,
            }}
          >
            {media.urls.map((url, i) => (
              <div className="art-slide" key={`${url}-${i}`}>
                {broken[i] ? (
                  <span className="art-broken">
                    <Icon name="image" size={30} />
                    Não consegui carregar esta {isVideoUrl(url) ? 'mídia' : 'imagem'}.
                    {variant === 'editor' ? ' Confira o link da arte.' : ''}
                  </span>
                ) : isVideoUrl(url) ? (
                  <video data-slide={i} className="art-video" src={url}
                    autoPlay muted={muted} loop playsInline preload="metadata"
                    aria-label={`${post.title} — vídeo ${i + 1} de ${total}`}
                    onTimeUpdate={(e) => {
                      const v = e.currentTarget;
                      if (i === page - 1 && v.duration) setVideoProgress(v.currentTime / v.duration);
                    }}
                    onError={() => setBroken((b) => ({ ...b, [i]: true }))} />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={url} alt={`${post.title} — página ${i + 1} de ${total}`}
                    loading={i === page - 1 ? 'eager' : 'lazy'} decoding="async"
                    draggable={false}
                    onError={() => setBroken((b) => ({ ...b, [i]: true }))} />
                )}
              </div>
            ))}
          </div>
        ) : null}

        {media.kind === 'invalid' ? (
          <span className="art-broken">
            <Icon name="image" size={30} />
            Não consegui carregar esta arte.
            {variant === 'editor'
              ? ' Confira o link: Canva, CapCut, imagem/vídeo direto ou várias URLs separadas por vírgula.'
              : ' Avise a equipe para conferir o link da arte.'}
          </span>
        ) : null}

        {hasRealArt ? <span className="art-touch" aria-hidden="true" /> : null}

        {media.kind === 'none' ? (
          isStories ? (
            <span className="art-stories-sim">
              <span className="art-title" style={{ display: 'block' }}>{post.title}</span>
              {post.caption
                ? <span className="art-dir" style={{ display: '-webkit-box', marginTop: 10 }}>{post.caption}</span> : null}
            </span>
          ) : (
            <>
              <span className="art-client">{clientName}</span>
              <span>
                <span className="art-title" style={{ display: 'block' }}>{post.title}</span>
                {post.caption && layout !== 'tiktok' && layout !== 'shorts'
                  ? <span className="art-dir" style={{ display: '-webkit-box', marginTop: 8 }}>{post.caption}</span> : null}
                {post.cta && layout !== 'tiktok' && layout !== 'shorts' && layout !== 'youtube'
                  ? <span className="art-cta" style={{ display: 'inline-block', marginTop: 14, color }}>{post.cta}</span> : null}
              </span>
              <span className="art-foot">{dateLabel ?? formatDate(post.scheduled_at)} · {activeNetwork}</span>
            </>
          )
        ) : null}

        {/* Overlay de player quando é vídeo sem arquivo direto (Canva/capa) */}
        {showVideoOverlay && !clean ? (
          <span className="video-overlay" aria-hidden="true">
            <span className="video-play"><Icon name="play" size={26} /></span>
            <span className="video-bar"><i style={{ width: '32%' }} /></span>
            <span className="video-audio"><Icon name="volume" size={15} /></span>
          </span>
        ) : null}
        {hasRealVideo ? (
          <>
            <button type="button" className="video-mute"
              aria-label={muted ? 'Ativar som do vídeo' : 'Mutar vídeo'}
              onPointerDown={(e) => e.stopPropagation()}
              onPointerUp={(e) => e.stopPropagation()}
              onClick={(e) => { e.stopPropagation(); pauseRotation(PAUSE_INTERACTION_MS); setMuted((m) => !m); }}>
              <Icon name={muted ? 'volumeX' : 'volume'} size={16} />
            </button>
            {!clean && !isStories && layout === 'youtube' ? (
              <span className="video-bar wide" aria-hidden="true">
                <i style={{ width: `${Math.round(videoProgress * 100)}%` }} />
              </span>
            ) : null}
          </>
        ) : null}

      </div>

        {/* Chrome sobreposto TikTok — todos os formatos (tela 9:16) */}
        {!clean && !inFullscreen && !isStories && layout === 'tiktok' ? (
          <div className="net-overlay net-chrome" key="tt" aria-hidden="true">
            <div className="net-rail">
              <span className="rail-avatar">{avatar('avatar round')}<i>+</i></span>
              <span className="rail-item"><Icon name="heart" size={27} /></span>
              <span className="rail-item"><Icon name="message" size={26} /></span>
              <span className="rail-item"><Icon name="bookmark" size={24} /></span>
              <span className="rail-item"><Icon name="share" size={25} /></span>
              <span className="rail-disc"><Icon name="music" size={15} /></span>
            </div>
            <div className="net-bottom">
              <strong>{atHandle}</strong>
              {post.caption ? <p>{post.caption}</p> : null}
              <span className="net-audio"><Icon name="music" size={13} /> áudio original · {atHandle}</span>
            </div>
          </div>
        ) : null}

        {/* Chrome sobreposto YouTube Shorts */}
        {!clean && !inFullscreen && !isStories && layout === 'shorts' ? (
          <div className="net-overlay net-chrome" key="sh" aria-hidden="true">
            <div className="net-rail">
              <span className="rail-item round"><Icon name="thumbsUp" size={22} /></span>
              <span className="rail-item round"><Icon name="thumbsDown" size={22} /></span>
              <span className="rail-item round"><Icon name="message" size={22} /></span>
              <span className="rail-item round"><Icon name="share" size={21} /></span>
            </div>
            <div className="net-bottom">
              <span className="net-channel-row">
                {avatar('avatar round')}
                <strong>{atHandle}</strong>
                <span className="yt-subscribe">Inscrever-se</span>
              </span>
              <p>{post.title}</p>
            </div>
          </div>
        ) : null}

        {/* Chrome de Stories fiel a cada rede (editor/gestor/portal/fullscreen) */}
        {!clean && isStories && storiesSupported ? (
          <div className={`stories-chrome net-chrome stories-${layout}`} key={`stories-${layout}`} aria-hidden="true">
            <div className="stories-top">
            <div className="stories-progress">
              {layout === 'tiktok' ? (
                /* TikTok: barrinha única, como no print real */
                <span className="stories-seg">
                  <i style={{ width: `${total <= 1 ? 55 : Math.min(100, ((page - 1 + 0.55) / total) * 100)}%` }} />
                </span>
              ) : Array.from({ length: Math.min(Math.max(total, 1), 20) }, (_, i) => (
                <span key={i} className="stories-seg">
                  <i style={{ width: i < page - 1 ? '100%' : i === page - 1 ? '55%' : '0%' }} />
                </span>
              ))}
            </div>
            <div className="stories-head">
              {avatar('avatar round stories-avatar')}
              <span className="stories-who">
                <strong>{layout === 'instagram' ? displayHandle.replace(/^@/, '') : clientName}</strong>
                <small>{layout === 'tiktok' ? '· agora' : 'agora'}</small>
              </span>
              <span className="stories-head-icons">
                {layout === 'tiktok' ? (
                  <span className="stories-tiktok-mark"><Icon name="tiktok" size={21} /></span>
                ) : <Icon name="more" size={20} />}
                {!inFullscreen ? <Icon name="x" size={22} /> : <span className="stories-x-space" />}
              </span>
            </div>
            </div>
            <div className="stories-foot">
              <span className="stories-reply">
                {layout === 'facebook' ? 'Comentar…' : layout === 'tiktok' ? 'Mensagem…' : `Responder a ${atHandle}…`}
              </span>
              {layout === 'facebook' ? (
                <><Icon name="thumbsUp" size={25} /><Icon name="heart" size={25} /><Icon name="share" size={24} /></>
              ) : layout === 'tiktok' ? (
                <><Icon name="heart" size={28} /><Icon name="shareArrow" size={28} /></>
              ) : (
                <><Icon name="heart" size={26} /><Icon name="send" size={25} /></>
              )}
            </div>
          </div>
        ) : null}
        {!clean && isStories && !storiesSupported ? (
          <span className="stories-unsupported" aria-hidden="true">
            {activeNetwork} não tem Stories — arte 9:16
          </span>
        ) : null}

        {!clean && tiktokLetterbox && total > 1 ? (
          <div className="art-dots dark art-dots-overlay" role="tablist" aria-label="Páginas do carrossel">
            {Array.from({ length: total }, (_, i) => (
              <button key={i} type="button" role="tab" aria-selected={page === i + 1}
                className={page === i + 1 ? 'active' : ''}
                aria-label={`Ir para a página ${i + 1} de ${total}`}
                onPointerDown={(e) => e.stopPropagation()}
                onPointerUp={(e) => e.stopPropagation()}
                onClick={(e) => { e.stopPropagation(); goTo(i + 1); }}><span /></button>
            ))}
          </div>
        ) : null}

        {!clean && showBadge ? (
          <span className="art-carousel-badge">
            Carrossel • {page}/{total} página{total === 1 ? '' : 's'}
          </span>
        ) : !clean && canExploreCanva && page > 1 ? (
          <span className="art-carousel-badge">Página {page}</span>
        ) : null}

        {showArrows ? (
          <>
            <button type="button" className="art-arrow prev" aria-label="Página anterior"
              disabled={page <= 1}
              onPointerDown={(e) => e.stopPropagation()}
              onPointerUp={(e) => e.stopPropagation()}
              onClick={(e) => { e.stopPropagation(); goTo(page - 1); }}>
              <Icon name="chevronLeft" size={20} />
            </button>
            <button type="button" className="art-arrow next" aria-label="Próxima página"
              disabled={page >= maxPage}
              onPointerDown={(e) => e.stopPropagation()}
              onPointerUp={(e) => e.stopPropagation()}
              onClick={(e) => { e.stopPropagation(); goTo(page + 1); }}>
              <Icon name="chevronRight" size={20} />
            </button>
          </>
        ) : null}

        {!inFullscreen && hasRealArt ? (
          <button type="button" className="art-expand" aria-label="Ver design em tela cheia"
            title="Ver em tela cheia"
            onPointerDown={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); pauseRotation(PAUSE_INTERACTION_MS); setFullscreen(true); }}>
            <Icon name="expand" size={17} />
          </button>
        ) : null}

        {/* Só os pontos DESTA página: apontamento da página 2 não
            aparece na 1, 3… (pedido do Gabriel). */}
        {allPins.filter((p) => (p.page ?? 1) === page).map((p, i) => {
          const art = artRectFor(clean);
          const pinStyle = {
            left: `${(art.x + (p.x / 100) * art.w) * 100}%`,
            top: `${(art.y + (p.y / 100) * art.h) * 100}%`,
          };
          const label = p.label ?? i + 1;
          return p.removable && p.id && onPinRemove ? (
            <button key={p.id} type="button" className="pin pin-draft"
              style={pinStyle} title={`Remover o ponto ${label}`}
              aria-label={`Ponto ${label} marcado nesta página. Toque para remover.`}
              onPointerDown={(e) => e.stopPropagation()}
              onPointerUp={(e) => e.stopPropagation()}
              onClick={(e) => { e.stopPropagation(); onPinRemove(p.id as string); }}>
              {label}<span className="pin-remove" aria-hidden="true">×</span>
            </button>
          ) : (
            <i key={p.id ?? i} className={`pin${p.resolved ? ' resolved' : ''}`}
               style={pinStyle}>{label}</i>
          );
        })}
    </>
    );
  };

  return (
    <article className={`phone${cleanInline ? ' clean-preview' : ''}`}
      style={{ '--art-ratio': frameRatioFor(true) } as React.CSSProperties}
      aria-label={`Preview de ${post.title} no ${activeNetwork}`}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => { setHover(false); pauseRotation(2000); }}
      onTouchStart={() => pauseRotation(PAUSE_INTERACTION_MS)}>
      <div className="phone-inner">
        {variant === 'portal' && !cleanInline ? (
          <p className="portal-sim-note">
            <Icon name="eye" size={13} />
            Simulação de como o conteúdo aparecerá publicado em cada rede
          </p>
        ) : null}

        {/* Cabeçalho por rede (TikTok/Shorts/YouTube vivem sobre a arte) */}
        {!cleanInline && !isStories && layout === 'instagram' ? (
          <header className="phone-head net-chrome" key="ig">
            {avatar()}
            <div className="grow">
              <strong>{displayHandle}</strong>
              <small>{activeNetwork} · {post.format}</small>
            </div>
            <Icon name="more" size={20} />
          </header>
        ) : null}
        {!cleanInline && !isStories && layout === 'linkedin' ? (
          <div key="li">
            <header className="phone-head net-chrome">
              {avatar('avatar square')}
              <div className="grow">
                <strong>{clientName}</strong>
                <small>Seguidores • Orgânico</small>
              </div>
              <span className="net-follow">+ Seguir</span>
            </header>
            {captionText ? textAbove : null}
          </div>
        ) : null}
        {!cleanInline && !isStories && layout === 'facebook' ? (
          <div key="fb">
            <header className="phone-head net-chrome">
              {avatar('avatar round')}
              <div className="grow">
                <strong>{clientName}</strong>
                <small className="net-sub-globe">
                  {dateLabel ?? formatDate(post.scheduled_at)} · <Icon name="globe" size={11} /> Público
                </small>
              </div>
              <Icon name="more" size={20} />
            </header>
            {captionText ? textAbove : null}
          </div>
        ) : null}

        {fullscreen && isMobile ? (
          <div className={`phone-art ${cleanInline ? cleanRatioClass : ratioClass} mobile-fs-placeholder`} style={hugStyle} aria-hidden="true" />
        ) : null}
        <div
          ref={artRef}
          className={cleanFullscreen && isMobile
            ? `phone-art ${cleanRatioClass}${pinMode ? ' pin-mode' : ''}${hasRealArt ? ' has-art' : ''} clean-fs mobile-fs`
            : cleanInline
              ? `phone-art ${cleanRatioClass}${pinMode ? ' pin-mode' : ''}${hasRealArt ? ' has-art' : ''} clean-preview-art`
              : `phone-art ${ratioClass}${pinMode ? ' pin-mode' : ''}${hasRealArt ? ' has-art' : ''} layout-${layout}${isStories ? ' stories' : ''}${tiktokLetterbox ? ' tiktok-letterbox' : ''}${fullscreen && isMobile ? ' mobile-fs' : ''}`}
          style={{ ...canvaVars, ...artBoxVars(cleanArt, fullscreen && isMobile), ...hugStyle,
            ...(cleanFullscreen && isMobile && hugRatio
              ? { width: `min(100dvw, calc(${hugRatio} * 100dvh))` } : {}),
            background: fullscreen && isMobile ? '#000' : cleanArt && hasRealArt ? '#14141f' : !cleanInline && (tiktokLetterbox || isStories) ? '#000' : `linear-gradient(150deg, ${color}, #11114e 130%)` }}
          role="group"
          tabIndex={maxPage > 1 ? 0 : undefined}
          aria-label={pinMode && onPin
            ? 'Arte do post. Toque para marcar os pontos do ajuste; deslize para ver as páginas.'
            : `Arte do post ${post.title}. Deslize ou use as setas para ver as páginas.`}
          onKeyDown={(event) => {
            if (maxPage <= 1) return;
            if (event.key === 'ArrowRight') { event.preventDefault(); goTo(page + 1); }
            if (event.key === 'ArrowLeft') { event.preventDefault(); goTo(page - 1); }
          }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={(e) => endGesture(e)}
          onPointerCancel={(e) => endGesture(e, true)}
        >
          {artSurface(fullscreen && isMobile, isMobile)}
        </div>

        {total > 1 && (cleanArt || (!isStories && !tiktokLetterbox)) ? (
          <div className="art-dots" role="tablist" aria-label="Páginas do carrossel">
            {Array.from({ length: total }, (_, i) => (
              <button key={i} type="button" role="tab" aria-selected={page === i + 1}
                className={page === i + 1 ? 'active' : ''}
                aria-label={`Ir para a página ${i + 1} de ${total}`}
                onClick={() => goTo(i + 1)}><span /></button>
            ))}
          </div>
        ) : null}

        <div className="phone-base">
          {variant === 'portal' && total > 1 ? (
            <p className="art-multi-note">
              Este post tem {total} páginas — deslize ou use as setas para ver todas antes de aprovar.
            </p>
          ) : null}
          {pinMode && onPin ? (
            <p className="art-pin-note">
              <Icon name="pin" size={13} /> Toque na arte para marcar os pontos do ajuste — pode marcar vários, em qualquer página. Toque num ponto para remover. Deslizar troca de página.
            </p>
          ) : null}
          {variant === 'editor' && canExploreCanva ? (
            <p className="art-multi-note">
              Design do Canva com mais de uma página? Informe em “Qtd. de páginas/slides”
              para mostrar as bolinhas — as setas já permitem navegar pelas páginas.
            </p>
          ) : null}
          {media.kind === 'canva' && (!isMobile || canvaFailed || canvaResolution.status === 'error')
            ? <p className="art-canva-hint">{CANVA_HINT}</p> : null}

          {!cleanInline && !isStories && layout === 'instagram' ? (
            <div className="net-chrome" key="ig-base" style={{ display: 'grid', gap: 8 }}>
              <div className="phone-actions">
                <Icon name="heart" size={22} /><Icon name="message" size={22} /><Icon name="send" size={22} />
              </div>
              {post.caption ? (
                <p className="phone-caption" style={{ margin: 0 }}>
                  <span className="handle">{displayHandle}</span> {post.caption}
                </p>
              ) : null}
              {post.hashtags ? <p className="phone-tags" style={{ margin: 0 }}>{post.hashtags}</p> : null}
            </div>
          ) : null}

          {!cleanInline && !isStories && layout === 'linkedin' ? (
            <div className="net-actionbar net-chrome" key="li-base" aria-hidden="true">
              <span><Icon name="thumbsUp" size={17} /> Gostei</span>
              <span><Icon name="message" size={17} /> Comentar</span>
              <span><Icon name="share" size={16} /> Compartilhar</span>
              <span><Icon name="send" size={16} /> Enviar</span>
            </div>
          ) : null}

          {!cleanInline && !isStories && layout === 'facebook' ? (
            <div className="net-actionbar net-chrome" key="fb-base" aria-hidden="true">
              <span><Icon name="thumbsUp" size={17} /> Curtir</span>
              <span><Icon name="message" size={17} /> Comentar</span>
              <span><Icon name="share" size={16} /> Compartilhar</span>
            </div>
          ) : null}

          {!cleanInline && layout === 'youtube' ? (
            <div className="net-yt-base net-chrome" key="yt-base">
              <strong>{post.title}</strong>
              <span className="net-channel-row dark">
                {avatar('avatar round')}
                <span className="grow"><b>{clientName}</b><small>{atHandle}</small></span>
                <span className="yt-subscribe">Inscrever-se</span>
              </span>
              {post.caption ? <p className="phone-caption" style={{ margin: 0 }}>{post.caption}</p> : null}
              {post.hashtags ? <p className="phone-tags" style={{ margin: 0 }}>{post.hashtags}</p> : null}
            </div>
          ) : null}

          {checklist.length ? (
            <div className="phone-checks">{checklist.map((item) => <span key={item}>✓ {item}</span>)}</div>
          ) : null}
        </div>
      </div>

      {fullscreen && isMobile ? createPortal(
        <>
          {/* Mobile: a arte inline vira fixed (mesmo iframe, sem
              recarregar); aqui só fundo preto, título/X e bolinhas.
              SEM barra Aprovar/Observação tampando a arte (pedido do
              Gabriel) — decisão segue no card do portal. */}
          {/* SEM backdrop: o elemento em portal pro body (z-205)
              pintava ACIMA da arte (z-210 preso no contexto de
              empilhamento do .app/.main flex) — tela cheia preta
              só com título/X. O fundo preto vem do box-shadow
              100vmax da própria arte. */}
          <div className="art-fullscreen-head mobile-fs-head">
            <span className="grow fs-title" title={post.title?.trim() ? post.title : undefined}>
              {post.title?.trim() ? <strong>{post.title}</strong> : null}
              <small>{total > 1
                ? `Página ${page} de ${total}`
                : canExploreCanva && page > 1 ? `Página ${page}` : activeNetwork}</small>
            </span>
            <button type="button" className="art-fullscreen-close" aria-label="Fechar tela cheia"
              onClick={closeFullscreen}>
              <Icon name="x" size={20} />
            </button>
          </div>
          {total > 1 && (cleanFullscreen || (!isStories && !tiktokLetterbox)) ? (
            <div className="art-dots dark mobile-fs-dots" role="tablist" aria-label="Páginas do carrossel">
              {Array.from({ length: total }, (_, i) => (
                <button key={i} type="button" role="tab" aria-selected={page === i + 1}
                  className={page === i + 1 ? 'active' : ''}
                  aria-label={`Ir para a página ${i + 1} de ${total}`}
                  onClick={() => goTo(i + 1)}><span /></button>
              ))}
            </div>
          ) : null}
          {pinMode && onPin ? (
            <p className="art-fullscreen-hint mobile-fs-hint">
              Toque no design para marcar os pontos do ajuste (pode marcar vários; toque num ponto para remover) — depois feche e escreva o comentário.
            </p>
          ) : null}
        </>, document.body) : null}

      {fullscreen && !isMobile ? createPortal(
        <div ref={fullscreenRef} className={`art-fullscreen${variant === 'portal' ? ` clean-fs-wrap fs-ratio-${cleanRatioClass || 'feed'}` : isStories ? ' stories-fs' : ''}${fullscreenActions ? ' has-fs-actions' : ''}`}
          style={variant === 'portal' && hugRatio
            ? { '--fs-art-w': `min(100dvw, calc(${hugRatio} * 100dvh))` } as React.CSSProperties
            : undefined}
          role="dialog" aria-modal="true"
          aria-label={`Design em tela cheia — ${post.title}`}
          onClick={(e) => { if (e.target === e.currentTarget) closeFullscreen(); }}>
          <div className="art-fullscreen-head">
            {/* Título do post no canto superior esquerdo, rente à borda,
                com o X sozinho no canto direito — qualquer formato/rede
                (pedido do Gabriel, 16/12). No editor acompanha a
                digitação ao vivo. */}
            <span className="grow fs-title" title={post.title?.trim() ? post.title : undefined}>
              {post.title?.trim() ? <strong>{post.title}</strong> : null}
              <small>{total > 1
                ? `Página ${page} de ${total}`
                : canExploreCanva && page > 1 ? `Página ${page}` : activeNetwork}</small>
            </span>
            <button type="button" className="art-fullscreen-close" aria-label="Fechar tela cheia"
              onClick={closeFullscreen}>
              <Icon name="x" size={20} />
            </button>
          </div>
          <div
            className={variant === 'portal'
              ? `phone-art art-fullscreen-art ${cleanRatioClass}${pinMode ? ' pin-mode' : ''}${hasRealArt ? ' has-art' : ''} clean-fs`
              : `phone-art art-fullscreen-art ${ratioClass}${pinMode ? ' pin-mode' : ''}${hasRealArt ? ' has-art' : ''} layout-${layout}${isStories ? ' stories' : ''}${tiktokLetterbox ? ' tiktok-letterbox' : ''}`}
            style={{ ...canvaVars, ...artBoxVars(true, true), ...(hugRatio ? { aspectRatio: `${hugRatio}`, width: `min(100dvw, calc(${hugRatio} * 100dvh))` } : {}), background: hasRealArt ? '#14141f' : tiktokLetterbox || isStories ? '#000' : `linear-gradient(150deg, ${color}, #11114e 130%)` }}
            role="group" tabIndex={0}
            aria-label={pinMode && onPin
              ? 'Design em tela cheia. Toque para marcar os pontos do ajuste; deslize para ver as páginas.'
              : 'Design em tela cheia. Deslize ou use as setas para ver as páginas.'}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={(e) => endGesture(e)}
            onPointerCancel={(e) => endGesture(e, true)}
          >
            {artSurface(true)}
          </div>
          {total > 1 && (cleanFullscreen || (!isStories && !tiktokLetterbox)) ? (
            <div className="art-dots dark" role="tablist" aria-label="Páginas do carrossel">
              {Array.from({ length: total }, (_, i) => (
                <button key={i} type="button" role="tab" aria-selected={page === i + 1}
                  className={page === i + 1 ? 'active' : ''}
                  aria-label={`Ir para a página ${i + 1} de ${total}`}
                  onClick={() => goTo(i + 1)}><span /></button>
              ))}
            </div>
          ) : null}
          {pinMode && onPin && !fullscreenActions ? (
            <p className="art-fullscreen-hint">
              Toque no design para marcar os pontos do ajuste (pode marcar vários; toque num ponto para remover) — depois feche e escreva o comentário.
            </p>
          ) : null}
          {fullscreenActions ? (
            <div className="art-fullscreen-actions">
              {fullscreenActions(closeFullscreen)}
            </div>
          ) : null}
        </div>, document.body) : null}
    </article>
  );
}
