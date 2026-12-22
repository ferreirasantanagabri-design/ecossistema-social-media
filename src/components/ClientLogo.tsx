'use client';

/* Logo do cliente — solução completa no pixel (19/12). Modelo do
   Gabriel: a MOLDURA é a primeira camada, a principal; a foto fica
   na segunda camada, encaixada naturalmente (cover, sem deformar).
   A foto que entra na moldura já vem LIMPA (lib/logoClean): a borda
   clara conectada às bordas/cantos do arquivo é removida dos pixels
   e o resultado aparado — a linha branca dos prints West Garden não
   existe mais na imagem, então nenhum CSS precisa escondê-la.
   Leitura dos pixels: direto quando o CORS permite; senão pela rota
   same-origin /api/logo-proxy (anti-SSRF). Resultado cacheado por
   URL (memória + localStorage v4; caches antigos são apagados).
   Transparente/circular (Big): original intacta, sem moldura.
   Falha total de leitura: moldura de raio generoso, sem linha de
   container (border/outline/shadow zerados no CSS). */

import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { cleanLogoPixels } from '@/lib/logoClean';
import { drawDownscaled } from '@/lib/downscale';

type Processed = {
  mode: 'plain' | 'bg';
  radius: number;
  ar: number;
  /** data URL da imagem limpa; null = usar o src original */
  cleanedSrc: string | null;
  /** variantes por largura p/ srcset (redução em etapas) */
  variants?: { w: number; src: string }[];
};

const FALLBACK: Processed = { mode: 'bg', radius: 0.34, ar: 1, cleanedSrc: null };
const memoryCache = new Map<string, Promise<Processed>>();
/* v5: logo transparente/circular (plain) também ganha cópia de
   exibição em 384px reduzida em etapas (22/12) — o navegador
   reduzindo o arquivo grande (até 1080px) direto pra 30–52px
   serrilha traço fino; medido, a cópia 384 erra menos em DPR
   1/2/3. Desenho intacto, sem moldura/recorte — só a resolução
   servida muda. v4 guardava plain sem cópia (original direto). */
/* v6: variantes por tamanho de exibição (22/12, desktop). Servir a
   cópia de 384px pra exibir em 34px (Cliente em foco) ou 48px
   (portal) faz o navegador reduzir 8-11x de uma vez e serrilhar
   traço fino/texto circular — medido em Chromium DPR 1, a variante
   perto do tamanho físico erra menos (MAE 5,47 contra 6,08 em
   34px). Agora nascem variantes 68/96/136/192/384 reduzidas em
   etapas e o srcset escolhe pelo tamanho medido x DPR. */
/* v7: SVG é vetor sagrado (22/12, West Garden vetorial) — nunca
   vira PNG limpo/variante raster, nem com fundo opaco, nem quando
   a URL não tem extensão .svg (detecta pelo content-type). O v6
   podia guardar cópia rasterizada de SVG sem extensão. */
const STORAGE_KEY = 'ecossistema:logo-clean:v7';
const OLD_STORAGE_KEY = 'ecossistema:logo-clean:v6';

function readStored(src: string): Processed | null {
  try {
    localStorage.removeItem(OLD_STORAGE_KEY);
    localStorage.removeItem('ecossistema:logo-clean:v5');
    localStorage.removeItem('ecossistema:logo-clean:v4');
    localStorage.removeItem('ecossistema:logo-clean:v3');
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const hit = (JSON.parse(raw) as Record<string, Processed>)[src];
    return hit && (hit.mode === 'plain' || hit.mode === 'bg') ? hit : null;
  } catch { return null; }
}

function store(src: string, value: Processed) {
  try {
    const total = (value.cleanedSrc?.length ?? 0)
      + (value.variants ?? []).reduce((sum, v) => sum + v.src.length, 0);
    if (total > 300_000) return;
    const raw = localStorage.getItem(STORAGE_KEY);
    const map = (raw ? JSON.parse(raw) : {}) as Record<string, Processed>;
    map[src] = value;
    const keys = Object.keys(map);
    if (keys.length > 40) delete map[keys[0]];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch { /* cache é só aceleração */ }
}

function loadImage(src: string, cors: boolean): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (cors) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

async function readableImage(src: string): Promise<HTMLImageElement> {
  if (/^(data:|blob:)/.test(src)) return loadImage(src, false);
  try {
    return await loadImage(src, true);
  } catch {
    /* CORS bloqueou: busca same-origin pelo proxy e lê os pixels. */
    const response = await fetch(`/api/logo-proxy?url=${encodeURIComponent(src)}`);
    if (!response.ok) throw new Error('logo-proxy');
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    try {
      return await loadImage(objectUrl, false);
    } finally {
      setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
    }
  }
}

/** SVG de verdade renderiza como vetor original em todo tamanho —
 *  nunca passa por canvas/variante raster. Detecta pela extensão,
 *  data URI ou, URL sem extensão conhecida, pelo content-type. */
async function isSvgSource(src: string): Promise<boolean> {
  if (/^data:image\/svg/i.test(src)) return true;
  if (/\.svg(\?|#|$)/i.test(src)) return true;
  if (/^(data:|blob:)/.test(src)) return false;
  if (/\.(png|jpe?g|webp|gif|avif|bmp|ico)(\?|#|$)/i.test(src)) return false;
  try {
    const head = await fetch(src, { method: 'HEAD' });
    return (head.headers.get('content-type') ?? '').includes('image/svg');
  } catch { return false; }
}

function process(src: string): Promise<Processed> {
  const cached = memoryCache.get(src);
  if (cached) return cached;
  const promise = (async (): Promise<Processed> => {
    const stored = readStored(src);
    if (stored) return stored;
    try {
      const img = await readableImage(src);
      const naturalW = img.naturalWidth || 256;
      const naturalH = img.naturalHeight || 256;
      const scaleDown = Math.min(1, 384 / Math.max(naturalW, naturalH));
      const w = Math.max(8, Math.round(naturalW * scaleDown));
      const h = Math.max(8, Math.round(naturalH * scaleDown));
      // Redução em etapas: a logo limpa que vai pra tela nasce daqui,
      // um passo só de fonte grande serrilharia a borda dela.
      const canvas = drawDownscaled(img, naturalW, naturalH, w, h);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('canvas');
      const result = cleanLogoPixels(ctx.getImageData(0, 0, w, h).data, w, h);
      let cleanedSrc: string | null = null;
      let variants: { w: number; src: string }[] | undefined;
      const isSvg = await isSvgSource(src);
      let finalCanvas: HTMLCanvasElement | null = null;
      if (result.pixels && !isSvg) {
        const out = document.createElement('canvas');
        out.width = result.width; out.height = result.height;
        const outCtx = out.getContext('2d');
        if (!outCtx) throw new Error('canvas');
        outCtx.putImageData(
          new ImageData(result.pixels as Uint8ClampedArray<ArrayBuffer>, result.width, result.height),
          0, 0,
        );
        finalCanvas = out;
      } else if (result.mode === 'plain' && !isSvg) {
        // Transparente/circular intacta: mesma imagem, cópia de
        // exibição já reduzida em etapas (canvas de até 384px).
        // SVG fica vetor original — já é nítido em qualquer tamanho.
        finalCanvas = canvas;
      }
      if (finalCanvas) {
        cleanedSrc = finalCanvas.toDataURL('image/png');
        const fw = finalCanvas.width;
        const fh = finalCanvas.height;
        const widths = [68, 96, 136, 192, 384].filter((vw) => vw < fw);
        if (widths.length) {
          variants = widths.map((vw) => ({
            w: vw,
            src: drawDownscaled(finalCanvas, fw, fh, vw, Math.max(1, Math.round(fh * vw / fw)))
              .toDataURL('image/png'),
          }));
          variants.push({ w: fw, src: cleanedSrc });
        }
      }
      const value: Processed = {
        mode: result.mode, radius: result.radius, ar: result.ar, cleanedSrc, variants,
      };
      store(src, value);
      return value;
    } catch {
      return { ...FALLBACK };
    }
  })();
  memoryCache.set(src, promise);
  return promise;
}

export default function ClientLogo({ src, bg, imgRef, onClick, onError, onLoad, title }: {
  src: string;
  /** Cor de fundo atrás da logo, dentro da moldura. null/ausente = transparente. */
  bg?: string | null;
  imgRef?: RefObject<HTMLImageElement | null>;
  onClick?: (event: React.MouseEvent<HTMLImageElement>) => void;
  onError?: () => void;
  onLoad?: () => void;
  title?: string;
}) {
  const [processed, setProcessed] = useState<Processed | null>(() => readStored(src));
  const wrapRef = useRef<HTMLSpanElement | null>(null);
  const [displayW, setDisplayW] = useState(48);
  useEffect(() => {
    let alive = true;
    setProcessed(readStored(src));
    process(src).then((found) => { if (alive) setProcessed(found); });
    return () => { alive = false; };
  }, [src]);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const w = Math.round(el.clientWidth);
      if (w > 0) setDisplayW((prev) => (prev === w ? prev : w));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  /* Enquanto processa: original intacta (nada distorce). */
  const mode = processed?.mode ?? 'plain';
  const bgColor = bg && /^#[0-9a-fA-F]{6}$/.test(bg) ? bg : null;
  const style = {
    '--logo-ar': String(processed?.ar ?? 1),
    '--logo-radius': `${Math.round((processed?.radius ?? 0.25) * 100)}%`,
    ...(bgColor ? { '--logo-bg': bgColor } : {}),
  } as CSSProperties;
  return (
    <span ref={wrapRef} className={`client-logo logo-${mode}${bgColor ? ' logo-has-bg' : ''}`} style={style} data-logo-mode={mode}>
      <span className="client-logo-frame">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img ref={imgRef} src={processed?.cleanedSrc ?? src}
          srcSet={processed?.variants?.map((v) => `${v.src} ${v.w}w`).join(', ')}
          sizes={processed?.variants ? `${displayW}px` : undefined}
          alt="" title={title}
          onClick={onClick} onError={onError} onLoad={onLoad} />
      </span>
    </span>
  );
}
