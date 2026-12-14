'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import PostPreview, { formatDate } from '@/components/PostPreview';
import {
  approvePostByToken, getApprovalBundle, requestAdjustmentByToken,
} from '@/services/approvals';
import type { ApprovalBundle } from '@/types/domain';

type Tab = 'aprovar' | 'calendario' | 'relatorios';

function friendlyError(message: string): string {
  if (message.includes('APPROVAL_LINK_EXPIRED')) return 'Este link expirou. Peça um link novo para a equipe.';
  if (message.includes('APPROVAL_LINK_REVOKED')) return 'Este link foi revogado. Peça um link novo para a equipe.';
  if (message.includes('APPROVAL_LINK_INVALID')) return 'Link inválido. Confira se copiou o endereço completo.';
  return 'Não foi possível carregar suas aprovações agora. Tente de novo em instantes.';
}

export default function ApprovalPage() {
  const params = useParams<{ token: string }>();
  const token = decodeURIComponent(params.token ?? '');
  const [tab, setTab] = useState<Tab>('aprovar');
  const [bundle, setBundle] = useState<ApprovalBundle | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [comments, setComments] = useState<Record<string, string>>({});
  const [pins, setPins] = useState<Record<string, { x: number; y: number }>>({});

  const load = useCallback(async () => {
    try { setBundle(await getApprovalBundle(token)); setError(''); }
    catch (err) { setError(friendlyError(err instanceof Error ? err.message : '')); }
  }, [token]);

  useEffect(() => { load(); }, [load]);

  async function act(postId: string, kind: 'approve' | 'adjust') {
    setBusy(postId); setNotice(''); setError('');
    try {
      if (kind === 'approve') {
        await approvePostByToken(token, postId);
        setNotice('Post aprovado. Obrigado!');
      } else {
        const comment = (comments[postId] ?? '').trim();
        if (!comment) { setError('Escreva o que precisa ajustar antes de enviar.'); return; }
        await requestAdjustmentByToken(token, postId, comment, pins[postId] ?? null);
        setNotice('Ajuste solicitado. A equipe já recebeu seu comentário.');
      }
      await load();
    } catch (err) {
      setError(friendlyError(err instanceof Error ? err.message : ''));
    } finally { setBusy(''); }
  }

  if (error && !bundle) return (
    <main className="shell narrow"><div className="card"><h1>Link de aprovação</h1><p>{error}</p></div></main>
  );
  if (!bundle) return <main className="shell narrow"><p>Carregando suas aprovações…</p></main>;

  const { client, pending, approved, metrics } = bundle;
  const latest = metrics[0];

  return (
    <main className="shell approval">
      <header className="approval-head" style={{ borderColor: client.color }}>
        <span className="avatar large" style={{ background: client.color }}>{client.name.slice(0, 1)}</span>
        <div>
          <p className="eyebrow">Portal de aprovação</p>
          <h1>{client.name}</h1>
          <p className="muted">{client.handle || client.niche || 'Conteúdos para sua aprovação'}</p>
        </div>
      </header>

      <nav className="tabs" aria-label="Áreas do portal">
        <button className={tab === 'aprovar' ? 'active' : ''} onClick={() => setTab('aprovar')}>
          Para Aprovar {pending.length ? `(${pending.length})` : ''}
        </button>
        <button className={tab === 'calendario' ? 'active' : ''} onClick={() => setTab('calendario')}>Calendário Aprovado</button>
        <button className={tab === 'relatorios' ? 'active' : ''} onClick={() => setTab('relatorios')}>Relatórios</button>
      </nav>

      {notice ? <p className="success">{notice}</p> : null}
      {error ? <p className="error">{error}</p> : null}

      {tab === 'aprovar' && (
        pending.length === 0 ? (
          <div className="card empty"><h2>Tudo aprovado por aqui 🎉</h2><p className="muted">Não há posts aguardando sua aprovação neste momento.</p></div>
        ) : pending.map((post) => (
          <section key={post.id} className="approval-item">
            <PostPreview post={post} clientName={client.name} handle={client.handle}
              color={client.color} pin={pins[post.id] ?? null}
              onPin={(pin) => setPins({ ...pins, [post.id]: pin })} />
            <p className="muted small">Quer marcar um ponto específico? Toque na arte antes de pedir o ajuste.</p>
            <label className="form">Comentário do ajuste
              <textarea rows={3} placeholder="Ex.: trocar a foto, corrigir o preço, deixar o título maior…"
                value={comments[post.id] ?? ''}
                onChange={(e) => setComments({ ...comments, [post.id]: e.target.value })} />
            </label>
            <div className="actions">
              <button className="button approve" disabled={busy === post.id} onClick={() => act(post.id, 'approve')}>
                {busy === post.id ? 'Enviando…' : '✓ Aprovar Post'}
              </button>
              <button className="button secondary" disabled={busy === post.id} onClick={() => act(post.id, 'adjust')}>
                Solicitar Ajuste
              </button>
            </div>
          </section>
        ))
      )}

      {tab === 'calendario' && (
        approved.length === 0 ? (
          <div className="card empty"><h2>Nenhum post aprovado ainda</h2><p className="muted">Assim que você aprovar, ele aparece aqui.</p></div>
        ) : (
          <ul className="list card">
            {approved.map((post) => (
              <li key={post.id}>
                <div className="grow"><strong>{post.title}</strong>
                  <small>{post.network} · {post.format} · {formatDate(post.scheduled_at)}</small></div>
                <span className="badge">{post.status}</span>
              </li>
            ))}
          </ul>
        )
      )}

      {tab === 'relatorios' && (
        latest ? (
          <section className="grid metrics">
            {[
              ['Alcance', latest.reach], ['Engajamento', latest.engagement],
              ['Seguidores', latest.followers], ['Cliques', latest.clicks], ['Leads', latest.leads],
            ].map(([label, value]) => (
              <div className="card metric" key={label}>
                <small>{label}</small>
                <strong>{Number(value).toLocaleString('pt-BR')}</strong>
              </div>
            ))}
            <p className="muted">Mês de referência: {new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(new Date(`${latest.month}T12:00:00`))}</p>
          </section>
        ) : (
          <div className="card empty"><h2>Relatório em preparação</h2><p className="muted">As métricas do mês aparecem aqui quando forem publicadas pela equipe.</p></div>
        )
      )}
    </main>
  );
}
