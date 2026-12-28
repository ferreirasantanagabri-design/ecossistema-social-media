'use client';

/* Miniatura real do Canva (Gabriel, 2026-12-23): nas listas
 * (Postagens e banner do dia) a arte da primeira página já consta
 * pré-carregada, em vez do placeholder colorido "Arte no Canva".
 *
 * Como: thumbnail oficial do design via oEmbed (nossa rota
 * /api/resolve-canva?meta=1, cache CDN de 1 dia) — imagem leve, sem
 * iframe na lista, então o mobile anti-crash (um iframe só no
 * preview) fica intacto e a lista não trava. Lazy de verdade: só
 * busca quando a miniatura se aproxima da tela (IntersectionObserver,
 * 400px de antecedência = pré-carregamento). Placeholder só enquanto
 * carrega ou se o link não resolver; sem link, nem monta. */

import { useEffect, useRef, useState } from 'react';
import Icon from './icons';

const thumbCache = new Map<string, Promise<string | null>>();

function fetchCanvaThumbnail(url: string, fresh = false): Promise<string | null> {
  const cached = thumbCache.get(url);
  if (cached && !fresh) return cached;
  if (!fresh) {
    try {
      const saved = sessionStorage.getItem(`canva-thumb:${url}`);
      if (saved && /^https:\/\/[^/]+\.canva\.com\//.test(saved)) {
        const ready = Promise.resolve(saved);
        thumbCache.set(url, ready);
        return ready;
      }
    } catch { /* sem storage: busca normal */ }
  }
  const promise = fetch(`/api/resolve-canva?meta=1${fresh ? `&fresh=${Date.now()}` : ''}&url=${encodeURIComponent(url)}`)
    .then(async (r) => {
      if (!r.ok) return null;
      const d = await r.json() as { thumbnail?: unknown };
      const thumb = typeof d.thumbnail === 'string' ? d.thumbnail : '';
      if (!/^https:\/\/[^/]+\.canva\.com\//.test(thumb)) return null;
      try { sessionStorage.setItem(`canva-thumb:${url}`, thumb); } catch { /* ok */ }
      return thumb;
    })
    .catch(() => null);
  thumbCache.set(url, promise);
  return promise;
}

export default function CanvaThumb({ url, color, variant }: {
  /** link do Canva do post (curto ou longo) */
  url: string;
  /** cor do cliente pro placeholder enquanto carrega */
  color: string;
  variant: 'postagem' | 'day' | 'kanban';
}) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const [thumb, setThumb] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const retried = useRef(false);

  useEffect(() => {
    setThumb(null); setFailed(false); retried.current = false;
    const el = ref.current;
    if (!el) return undefined;
    let alive = true;
    const load = () => {
      fetchCanvaThumbnail(url).then((t) => {
        if (!alive) return;
        if (t) setThumb(t); else setFailed(true);
      });
    };
    if (typeof IntersectionObserver === 'undefined') { load(); return () => { alive = false; }; }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { observer.disconnect(); load(); }
    }, { rootMargin: '400px' });
    observer.observe(el);
    return () => { alive = false; observer.disconnect(); };
  }, [url]);

  const onImgError = () => {
    /* Thumbnail assinada pode expirar: limpa o cache e tenta uma vez
       com meta fresca antes de cair no placeholder. */
    if (retried.current) { setThumb(null); setFailed(true); return; }
    retried.current = true;
    thumbCache.delete(url);
    try { sessionStorage.removeItem(`canva-thumb:${url}`); } catch { /* ok */ }
    fetchCanvaThumbnail(url, true).then((t) => {
      if (t && t !== thumb) setThumb(t);
      else { setThumb(null); setFailed(true); }
    });
  };

  if (variant === 'day') {
    return thumb ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img className="day-thumb" src={thumb} alt="" loading="lazy" decoding="async"
        onError={onImgError} />
    ) : (
      <span ref={ref} className="day-thumb tile" style={{ background: color }}
        aria-hidden="true">
        <Icon name="image" size={20} />
      </span>
    );
  }
  return (
    <span ref={ref} className="postagem-thumb-fill" aria-hidden="true">
      {thumb ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={thumb} alt="" loading="lazy" decoding="async" onError={onImgError} />
      ) : (
        <span className="postagem-thumb-tile" style={{ background: color }}>
          <Icon name="clapper" size={30} />
          <small>{failed ? 'Arte no Canva' : 'Carregando arte…'}</small>
        </span>
      )}
    </span>
  );
}
