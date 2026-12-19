'use client';

/* Logo do cliente com tratamento POR LOGO (19/12): transparente/
   circular/irregular aparece intacta (contain, sem escala/recorte);
   só logo COM FUNDO opaco ganha cantos arredondados, com escala
   calibrada na própria imagem pra não sobrar linha branca nas
   bordas. Detecção via canvas, cacheada por URL (memória +
   localStorage). Sem leitura possível (CORS), fallback conservador:
   arredondar sem ampliar — o recorte de raio 25% contém o círculo
   inscrito, então logo circular não distorce. */

import { useEffect, useState, type CSSProperties, type RefObject } from 'react';
import { analyzeLogoPixels, PLAIN_LOGO, type LogoShape } from '@/lib/logoShape';

const memoryCache = new Map<string, Promise<LogoShape>>();
const STORAGE_KEY = 'ecossistema:logo-shape:v1';

function readStored(src: string): LogoShape | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, LogoShape>;
    const hit = map[src];
    return hit && (hit.mode === 'plain' || hit.mode === 'bg') ? hit : null;
  } catch {
    return null;
  }
}

function store(src: string, shape: LogoShape) {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const map = (raw ? JSON.parse(raw) : {}) as Record<string, LogoShape>;
    map[src] = shape;
    const keys = Object.keys(map);
    if (keys.length > 60) delete map[keys[0]];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch { /* cache é só aceleração */ }
}

function detect(src: string): Promise<LogoShape> {
  const cached = memoryCache.get(src);
  if (cached) return cached;
  const promise = new Promise<LogoShape>((resolve) => {
    const stored = readStored(src);
    if (stored) { resolve(stored); return; }
    const probe = new Image();
    if (!/^(data:|blob:)/.test(src)) probe.crossOrigin = 'anonymous';
    probe.onload = () => {
      try {
        const naturalW = probe.naturalWidth || 256;
        const naturalH = probe.naturalHeight || 256;
        const scaleDown = Math.min(1, 256 / Math.max(naturalW, naturalH));
        const w = Math.max(8, Math.round(naturalW * scaleDown));
        const h = Math.max(8, Math.round(naturalH * scaleDown));
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error('canvas');
        ctx.drawImage(probe, 0, 0, w, h);
        const shape = analyzeLogoPixels(ctx.getImageData(0, 0, w, h).data, w, h);
        store(src, shape);
        resolve(shape);
      } catch {
        /* CORS/leitura bloqueada: arredondar sem ampliar (não distorce) */
        resolve({ mode: 'bg', scale: 1, radius: 0.25, ar: (probe.naturalWidth || 1) / (probe.naturalHeight || 1) });
      }
    };
    probe.onerror = () => resolve(PLAIN_LOGO);
    probe.src = src;
  });
  memoryCache.set(src, promise);
  return promise;
}

export default function ClientLogo({ src, imgRef, onClick, onError, onLoad, title }: {
  src: string;
  imgRef?: RefObject<HTMLImageElement | null>;
  onClick?: (event: React.MouseEvent<HTMLImageElement>) => void;
  onError?: () => void;
  onLoad?: () => void;
  title?: string;
}) {
  const [shape, setShape] = useState<LogoShape | null>(() => readStored(src));
  useEffect(() => {
    let alive = true;
    setShape(readStored(src));
    detect(src).then((found) => { if (alive) setShape(found); });
    return () => { alive = false; };
  }, [src]);

  /* Enquanto detecta: exibição original intacta (nada distorce). */
  const mode = shape?.mode ?? 'plain';
  const style = {
    '--logo-ar': String(shape?.ar ?? 1),
    '--logo-scale': String(shape?.scale ?? 1),
    '--logo-radius': `${Math.round((shape?.radius ?? 0.25) * 100)}%`,
  } as CSSProperties;
  return (
    <span className={`client-logo logo-${mode}`} style={style} data-logo-mode={mode}>
      <span className="client-logo-clip">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img ref={imgRef} src={src} alt="" title={title}
          onClick={onClick} onError={onError} onLoad={onLoad} />
      </span>
    </span>
  );
}
