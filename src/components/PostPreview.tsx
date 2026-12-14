import type { Post } from '@/types/domain';

export function formatDate(value: string | null): string {
  if (!value) return 'Sem data definida';
  return new Intl.DateTimeFormat('pt-BR', {
    weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
  }).format(new Date(value));
}
export function formatDay(value: string | null): string {
  if (!value) return 'Sem data';
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' }).format(new Date(value));
}
function aspectClass(format: string): string {
  if (['Reels', 'Stories', 'Vídeo', 'Live'].includes(format)) return 'media vertical';
  if (format === 'Post') return 'media square';
  return 'media';
}
export default function PostPreview({
  post, clientName, handle, color, pin, onPin,
}: {
  post: Post; clientName: string; handle?: string | null; color: string;
  pin?: { x: number; y: number } | null;
  onPin?: (pin: { x: number; y: number }) => void;
}) {
  return (
    <article className="post-card">
      <header className="post-head">
        <span className="avatar" style={{ background: color }}>{clientName.slice(0, 1).toUpperCase()}</span>
        <div>
          <strong>{handle || clientName}</strong>
          <small>{post.network} · {post.format} · {formatDate(post.scheduled_at)}</small>
        </div>
        <span className="badge">{post.status}</span>
      </header>
      <button
        type="button"
        className={aspectClass(post.format)}
        style={{ background: `linear-gradient(150deg, ${color}, #11114e 78%)` }}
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
        {post.media_url ? (
          // URL cadastrada pelo gestor; sem next/image para aceitar qualquer domínio.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={post.media_url} alt={post.title} />
        ) : <span className="media-title">{post.title}</span>}
        {pin ? <i className="pin" style={{ left: `${pin.x}%`, top: `${pin.y}%` }} /> : null}
      </button>
      <div className="post-body">
        <h3>{post.title}</h3>
        {post.caption ? <p>{post.caption}</p> : null}
        {post.hashtags ? <p className="muted">{post.hashtags}</p> : null}
        {post.cta ? <p><strong>CTA:</strong> {post.cta}</p> : null}
        {post.checklist?.length ? (
          <div className="chips">{post.checklist.map((item) => <span className="chip" key={item}>✓ {item}</span>)}</div>
        ) : null}
      </div>
    </article>
  );
}
