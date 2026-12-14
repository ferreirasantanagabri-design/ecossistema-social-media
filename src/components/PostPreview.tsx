'use client';

import { useEffect, useState } from 'react';
import type { Post } from '@/types/domain';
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

/** Preview em moldura de celular, como no Ecossistema interno:
 *  arte em gradiente cor-do-cliente → navy, CTA em pill branca,
 *  pin rosa numerado e base estilo rede social. */
export default function PostPreview({
  post, clientName, handle, color, pin, pins, pinMode, onPin, dateLabel, avatarUrl,
}: {
  post: Post; clientName: string; handle?: string | null; color: string;
  dateLabel?: string; avatarUrl?: string | null;
  pin?: { x: number; y: number } | null;
  pins?: Array<{ x: number; y: number; resolved?: boolean }>;
  pinMode?: boolean;
  onPin?: (pin: { x: number; y: number }) => void;
}) {
  const aspect = ['Reels', 'Stories', 'Live'].includes(post.format) ? 'vertical'
    : post.format === 'Post' ? 'square' : 'portrait';
  const [imageBroken, setImageBroken] = useState(false);
  useEffect(() => { setImageBroken(false); }, [post.media_url]);
  const allPins = pins ?? (pin ? [{ ...pin }] : []);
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
        <button
          type="button"
          className={`phone-art ${aspect}${pinMode ? ' pin-mode' : ''}`}
          style={{ background: `linear-gradient(150deg, ${color}, #11114e 130%)` }}
          onClick={(event) => {
            if (!onPin) return;
            const rect = event.currentTarget.getBoundingClientRect();
            onPin({
              x: Math.round(((event.clientX - rect.left) / rect.width) * 100),
              y: Math.round(((event.clientY - rect.top) / rect.height) * 100),
            });
          }}
          aria-label={onPin ? 'Toque na arte para marcar o ponto do ajuste' : post.title}
        >
          {post.media_url && !imageBroken ? (
            // URL cadastrada pelo gestor; sem next/image para aceitar qualquer domínio.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={post.media_url} alt={post.title} onError={() => setImageBroken(true)} />
          ) : null}
          {post.status ? <span className="art-stage">{post.status}</span> : null}
          {pinMode ? <span className="pin-strip">Toque no ponto exato do ajuste</span> : null}
          <span className="art-client">{clientName}</span>
          <span>
            <span className="art-title" style={{ display: 'block' }}>{post.title}</span>
            {post.caption ? <span className="art-dir" style={{ display: '-webkit-box', marginTop: 8 }}>{post.caption}</span> : null}
            {post.cta ? <span className="art-cta" style={{ display: 'inline-block', marginTop: 14, color }}>{post.cta}</span> : null}
          </span>
          <span className="art-foot">{dateLabel ?? formatDate(post.scheduled_at)} · {post.network}</span>
          {allPins.map((p, i) => (
            <i key={i} className={`pin${p.resolved ? ' resolved' : ''}`} style={{ left: `${p.x}%`, top: `${p.y}%` }}>{i + 1}</i>
          ))}
        </button>
        <div className="phone-base">
          <div className="phone-actions">
            <Icon name="heart" size={22} /><Icon name="message" size={22} /><Icon name="send" size={22} />
          </div>
          {post.caption ? (
            <p className="phone-caption" style={{ margin: 0 }}>
              <span className="handle">{handle || clientName}</span> {post.caption}
            </p>
          ) : null}
          {post.hashtags ? <p className="phone-tags" style={{ margin: 0 }}>{post.hashtags}</p> : null}
          {post.checklist?.length ? (
            <div className="phone-checks">{post.checklist.map((item) => <span key={item}>✓ {item}</span>)}</div>
          ) : null}
        </div>
      </div>
    </article>
  );
}
