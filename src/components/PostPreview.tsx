'use client';

import { useEffect, useRef, useState } from 'react';
import type { Post } from '@/types/domain';
import {
  canvaEmbedUrl, isCarouselFormat, resolvePostMedia, visibleChecklist,
} from '@/lib/media';
import Icon from './icons';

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

/**
 * Preview em moldura de celular, unificado entre editor, gestor e portal:
 * - Feed/Carrossel em 1080×1440 (3:4); Reels/Stories em 9:16.
 * - Sem arte: cartão navy simulado (título, legenda, CTA dentro da arte).
 * - Com arte real (Canva via embed ou imagens): a arte preenche a área e
 *   os textos simulados somem; ficam cabeçalho, ações e legenda real.
 * - Carrossel (>1 página): dots, setas, swipe e selo “Carrossel • 1/5”.
 * - Pin de ajuste: toque parado marca o ponto; arrastar troca de página.
 */
export default function PostPreview({
  post, clientName, handle, color, pin, pins, pinMode, onPin, dateLabel, avatarUrl,
  variant = 'manager', pagesOverride,
}: {
  post: Post; clientName: string; handle?: string | null; color: string;
  dateLabel?: string; avatarUrl?: string | null;
  pin?: { x: number; y: number } | null;
  pins?: Array<{ x: number; y: number; resolved?: boolean }>;
  pinMode?: boolean;
  onPin?: (pin: { x: number; y: number }) => void;
  variant?: 'editor' | 'manager' | 'portal';
  pagesOverride?: number;
}) {
  const vertical = post.format === 'Reels' || post.format === 'Stories';
  const media = resolvePostMedia(post.media_url, post.checklist, pagesOverride);
  const total = media.totalPages;
  const [page, setPage] = useState(1);
  const [broken, setBroken] = useState<Record<number, boolean>>({});
  const [dragX, setDragX] = useState(0);
  const gesture = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);

  // Trocar de post/arte/formato volta para a primeira página.
  useEffect(() => { setPage(1); setBroken({}); setDragX(0); },
    [post.id, post.media_url, post.format]);
  useEffect(() => { setPage((p) => Math.min(Math.max(1, p), total)); }, [total]);

  const goTo = (next: number) => setPage(Math.min(total, Math.max(1, next)));
  const allPins = pins ?? (pin ? [{ ...pin }] : []);
  const checklist = visibleChecklist(post.checklist);
  const showBadge = total > 1 || isCarouselFormat(post.format);
  const hasRealArt = media.kind === 'canva' || media.kind === 'images';

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
  }
  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (!g || g.id !== event.pointerId) return;
    const dx = event.clientX - g.x;
    const dy = event.clientY - g.y;
    if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy)) {
      g.moved = true;
      if (total > 1) setDragX(dx);
    }
  }
  function endGesture(event: React.PointerEvent<HTMLDivElement>, cancelled = false) {
    const g = gesture.current;
    gesture.current = null;
    setDragX(0);
    if (!g || g.id !== event.pointerId || cancelled) return;
    const dx = event.clientX - g.x;
    const dy = event.clientY - g.y;
    // Arrastar para o lado = trocar de página (não marca pin).
    if (total > 1 && Math.abs(dx) >= 42 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      goTo(page + (dx < 0 ? 1 : -1));
      return;
    }
    // Toque parado = pin de ajuste (portal).
    if (onPin && !g.moved && Math.abs(dx) < 10 && Math.abs(dy) < 10) {
      const rect = event.currentTarget.getBoundingClientRect();
      onPin({
        x: Math.round(((event.clientX - rect.left) / rect.width) * 100),
        y: Math.round(((event.clientY - rect.top) / rect.height) * 100),
      });
    }
  }

  return (
    <article className="phone" aria-label={`Preview de ${post.title}`}>
      <div className="phone-inner">
        <header className="phone-head">
          <span className="avatar" style={{ background: color }}>
            {avatarUrl ? <img src={avatarUrl} alt="" /> : clientName.slice(0, 1).toUpperCase()}
          </span>
          <div className="grow">
            <strong>{handle || clientName}</strong>
            <small>{post.network} · {post.format}</small>
          </div>
          <Icon name="more" size={20} />
        </header>

        <div
          className={`phone-art${vertical ? ' vertical' : ''}${pinMode ? ' pin-mode' : ''}${hasRealArt ? ' has-art' : ''}`}
          style={{ background: `linear-gradient(150deg, ${color}, #11114e 130%)` }}
          role="group"
          tabIndex={total > 1 ? 0 : undefined}
          aria-label={onPin
            ? 'Arte do post. Toque para marcar o ponto do ajuste; deslize para ver as páginas.'
            : `Arte do post ${post.title}`}
          onKeyDown={(event) => {
            if (total <= 1) return;
            if (event.key === 'ArrowRight') { event.preventDefault(); goTo(page + 1); }
            if (event.key === 'ArrowLeft') { event.preventDefault(); goTo(page - 1); }
          }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={(e) => endGesture(e)}
          onPointerCancel={(e) => endGesture(e, true)}
        >
          {media.kind === 'canva' && media.canvaId ? (
            <iframe
              key={`${media.canvaId}-${page}`}
              className="art-embed"
              src={canvaEmbedUrl(media.canvaId, page)}
              title={`Arte do Canva — página ${page} de ${total}`}
              loading="lazy"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              sandbox="allow-scripts allow-same-origin allow-popups allow-presentation"
            />
          ) : null}

          {media.kind === 'images' ? (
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
                      Não consegui carregar esta imagem.
                      {variant === 'editor' ? ' Confira o link da arte.' : ''}
                    </span>
                  ) : (
                    // URL cadastrada pelo gestor; sem next/image para aceitar qualquer domínio.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={url} alt={`${post.title} — página ${i + 1} de ${total}`}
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
                ? ' Confira o link: Canva, imagem direta ou várias URLs separadas por vírgula.'
                : ' Avise a equipe para conferir o link da arte.'}
            </span>
          ) : null}

          {/* Camada de toque: captura swipe/pin também sobre o iframe do Canva. */}
          {hasRealArt ? <span className="art-touch" aria-hidden="true" /> : null}

          {media.kind === 'none' ? (
            <>
              <span className="art-client">{clientName}</span>
              <span>
                <span className="art-title" style={{ display: 'block' }}>{post.title}</span>
                {post.caption ? <span className="art-dir" style={{ display: '-webkit-box', marginTop: 8 }}>{post.caption}</span> : null}
                {post.cta ? <span className="art-cta" style={{ display: 'inline-block', marginTop: 14, color }}>{post.cta}</span> : null}
              </span>
              <span className="art-foot">{dateLabel ?? formatDate(post.scheduled_at)} · {post.network}</span>
            </>
          ) : null}

          {post.status ? (
            <span className={`art-stage${showBadge ? ' left' : ''}`}>{post.status}</span>
          ) : null}
          {showBadge ? (
            <span className="art-carousel-badge">
              Carrossel • {page}/{total} página{total === 1 ? '' : 's'}
            </span>
          ) : null}
          {pinMode ? <span className="pin-strip">Toque no ponto exato do ajuste</span> : null}

          {total > 1 ? (
            <>
              <button type="button" className="art-arrow prev" aria-label="Página anterior"
                disabled={page <= 1}
                onPointerDown={(e) => e.stopPropagation()}
                onPointerUp={(e) => e.stopPropagation()}
                onClick={(e) => { e.stopPropagation(); goTo(page - 1); }}>
                <Icon name="chevronLeft" size={18} />
              </button>
              <button type="button" className="art-arrow next" aria-label="Próxima página"
                disabled={page >= total}
                onPointerDown={(e) => e.stopPropagation()}
                onPointerUp={(e) => e.stopPropagation()}
                onClick={(e) => { e.stopPropagation(); goTo(page + 1); }}>
                <Icon name="chevronRight" size={18} />
              </button>
            </>
          ) : null}

          {allPins.map((p, i) => (
            <i key={i} className={`pin${p.resolved ? ' resolved' : ''}`} style={{ left: `${p.x}%`, top: `${p.y}%` }}>{i + 1}</i>
          ))}
        </div>

        {total > 1 ? (
          <div className="art-dots" role="tablist" aria-label="Páginas do carrossel">
            {Array.from({ length: total }, (_, i) => (
              <button key={i} type="button" role="tab" aria-selected={page === i + 1}
                className={page === i + 1 ? 'active' : ''}
                aria-label={`Ir para a página ${i + 1} de ${total}`}
                onClick={() => goTo(i + 1)} />
            ))}
          </div>
        ) : null}

        <div className="phone-base">
          {variant === 'portal' && total > 1 ? (
            <p className="art-multi-note">
              Este post tem {total} páginas — deslize ou use as setas para ver todas antes de aprovar.
            </p>
          ) : null}
          {media.kind === 'canva' ? <p className="art-canva-hint">{CANVA_HINT}</p> : null}
          <div className="phone-actions">
            <Icon name="heart" size={22} /><Icon name="message" size={22} /><Icon name="send" size={22} />
          </div>
          {post.caption ? (
            <p className="phone-caption" style={{ margin: 0 }}>
              <span className="handle">{handle || clientName}</span> {post.caption}
            </p>
          ) : null}
          {post.hashtags ? <p className="phone-tags" style={{ margin: 0 }}>{post.hashtags}</p> : null}
          {checklist.length ? (
            <div className="phone-checks">{checklist.map((item) => <span key={item}>✓ {item}</span>)}</div>
          ) : null}
        </div>
      </div>
    </article>
  );
}
