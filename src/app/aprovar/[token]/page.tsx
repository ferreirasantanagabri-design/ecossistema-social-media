'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import PostPreview, { formatDate, formatDay } from '@/components/PostPreview';
import { approvePostByToken, getApprovalBundle, requestAdjustmentByToken } from '@/services/approvals';
import type { ApprovalBundle } from '@/types/domain';

type Tab = 'aprovar' | 'calendario' | 'relatorios';
function friendlyError(message: string): string {
  if (message.includes('APPROVAL_LINK_EXPIRED')) return 'Este link expirou. Peça um link novo para a equipe.';
  if (message.includes('APPROVAL_LINK_REVOKED')) return 'Este link foi substituído por um novo. Peça o link atual para a equipe.';
  if (message.includes('APPROVAL_LINK_INVALID')) return 'Link inválido. Confira se copiou o endereço completo.';
  if (message.includes('POST_NOT_PENDING')) return 'Este post já foi respondido. Atualize a página para ver o estado atual.';
  if (message.includes('COMMENT_REQUIRED')) return 'Escreva o que precisa ajustar antes de enviar.';
  return 'Não foi possível carregar agora. Tente de novo em instantes.';
}
const num = (v: number) => Number(v || 0).toLocaleString('pt-BR');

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
  const [adjustOpen, setAdjustOpen] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    try { setBundle(await getApprovalBundle(token)); setError(''); }
    catch (err) { setError(friendlyError(err instanceof Error ? err.message : '')); }
  }, [token]);
  useEffect(() => { load(); }, [load]);

  async function act(postId: string, kind: 'approve' | 'adjust') {
    if (kind === 'adjust' && !(comments[postId] ?? '').trim()) {
      setError('Escreva o que precisa ajustar antes de enviar.'); return;
    }
    setBusy(postId); setNotice(''); setError('');
    try {
      if (kind === 'approve') {
        await approvePostByToken(token, postId);
        setNotice('✅ Post aprovado! A equipe já foi avisada no painel.');
      } else {
        await requestAdjustmentByToken(token, postId, comments[postId].trim(), pins[postId] ?? null);
        setNotice('✏️ Ajuste solicitado! Seu comentário já chegou para a equipe.');
      }
      await load();
    } catch (err) { setError(friendlyError(err instanceof Error ? err.message : '')); }
    finally { setBusy(''); }
  }

  const approvedByDay = useMemo(() => {
    const map = new Map<string, NonNullable<ApprovalBundle>['approved']>();
    (bundle?.approved ?? []).forEach((post) => {
      const key = formatDay(post.scheduled_at);
      map.set(key, [...(map.get(key) ?? []), post]);
    });
    return [...map.entries()];
  }, [bundle]);

  if (error && !bundle) return (
    <main className="portal"><div className="portal-inner">
      <div className="empty reveal"><span className="big">🔗</span>
        <h1>Link de aprovação</h1><p className="muted">{error}</p>
      </div>
    </div></main>
  );
  if (!bundle) return (
    <main className="portal"><div className="portal-inner">
      <div className="empty"><span className="big">✨</span><h1>Carregando suas aprovações…</h1>
      <p className="muted">Só um instante.</p></div>
    </div></main>
  );

  const { client, pending, approved, metrics } = bundle;
  const latest = metrics[0];
  const previous = metrics[1];
  const metricRows: Array<[string, number, number | undefined]> = latest ? [
    ['Alcance', latest.reach, previous?.reach], ['Engajamento', latest.engagement, previous?.engagement],
    ['Seguidores', latest.followers, previous?.followers], ['Cliques', latest.clicks, previous?.clicks],
    ['Leads', latest.leads, previous?.leads],
  ] : [];
  const maxMetric = Math.max(1, ...metricRows.map(([, v]) => v));

  return (
    <main className="portal">
      <div className="portal-inner">
        <header className="portal-head reveal" style={{ borderTop: `5px solid ${client.color}` }}>
          <span className="avatar large" style={{ background: client.color }}>{client.name.slice(0, 1).toUpperCase()}</span>
          <div className="grow">
            <p className="eyebrow">Portal de aprovação</p>
            <h1>{client.name}</h1>
            <p className="muted" style={{ margin: 0 }}>{client.handle || client.niche || 'Conteúdos para sua aprovação'}</p>
          </div>
          <span className="badge green">{pending.length} aguardando</span>
        </header>

        <nav className="tabs no-print" aria-label="Áreas do portal">
          <button className={tab === 'aprovar' ? 'active' : ''} onClick={() => setTab('aprovar')}>
            Para Aprovar{pending.length ? ` (${pending.length})` : ''}
          </button>
          <button className={tab === 'calendario' ? 'active' : ''} onClick={() => setTab('calendario')}>Calendário Aprovado</button>
          <button className={tab === 'relatorios' ? 'active' : ''} onClick={() => setTab('relatorios')}>Relatórios</button>
        </nav>

        {notice ? <p className="success" role="status">{notice}</p> : null}
        {error ? <p className="error" role="alert">{error}</p> : null}

        {tab === 'aprovar' && (
          pending.length === 0 ? (
            <div className="empty reveal"><span className="big">🎉</span>
              <h2>Tudo aprovado por aqui</h2>
              <p className="muted">Não há posts aguardando sua aprovação neste momento. Quando houver novidade, este mesmo link mostra.</p>
            </div>
          ) : pending.map((post) => (
            <section key={post.id} className="approval-item">
              <PostPreview post={post} clientName={client.name} handle={client.handle}
                color={client.color} pin={pins[post.id] ?? null}
                onPin={(pin) => { setPins({ ...pins, [post.id]: pin }); setAdjustOpen({ ...adjustOpen, [post.id]: true }); }} />
              <p className="muted small no-print" style={{ margin: 0 }}>
                📍 Quer apontar um detalhe? Toque na arte para marcar o ponto do ajuste.
                {pins[post.id] ? ` Ponto marcado em ${pins[post.id].x}% × ${pins[post.id].y}%.` : ''}
              </p>
              {adjustOpen[post.id] ? (
                <label className="form no-print">O que precisa ajustar?
                  <textarea rows={3} autoFocus placeholder="Ex.: trocar a foto, corrigir o preço, deixar o título maior…"
                    value={comments[post.id] ?? ''}
                    onChange={(e) => setComments({ ...comments, [post.id]: e.target.value })} />
                </label>
              ) : null}
              <div className="actions no-print">
                <button className="button approve" disabled={busy === post.id} onClick={() => act(post.id, 'approve')}>
                  {busy === post.id ? 'Enviando…' : '✓ Aprovar Post'}
                </button>
                {adjustOpen[post.id] ? (
                  <button className="button secondary" disabled={busy === post.id} onClick={() => act(post.id, 'adjust')}>
                    Enviar ajuste
                  </button>
                ) : (
                  <button className="button secondary" disabled={busy === post.id}
                    onClick={() => setAdjustOpen({ ...adjustOpen, [post.id]: true })}>
                    ✏️ Solicitar Ajuste
                  </button>
                )}
              </div>
            </section>
          ))
        )}

        {tab === 'calendario' && (
          approved.length === 0 ? (
            <div className="empty reveal"><span className="big">🗓️</span>
              <h2>Nenhum post aprovado ainda</h2>
              <p className="muted">Assim que você aprovar um conteúdo, ele aparece aqui no calendário.</p>
            </div>
          ) : approvedByDay.map(([day, posts]) => (
            <section key={day} style={{ marginBottom: '1.2rem' }}>
              <h2 style={{ fontSize: '1.05rem' }}>{day}</h2>
              <ul className="list">
                {posts.map((post) => (
                  <li key={post.id}>
                    <span className="avatar" style={{ background: client.color }}>{post.format.slice(0, 1)}</span>
                    <div className="grow"><strong>{post.title}</strong>
                      <small>{post.network} · {post.format} · {formatDate(post.scheduled_at)}</small></div>
                    <span className="badge green">{post.status}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}

        {tab === 'relatorios' && (
          latest ? (
            <section className="grid" style={{ gap: '1rem' }}>
              <div className="card reveal">
                <p className="eyebrow">Resumo do mês</p>
                <h2>{new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(new Date(`${latest.month}T12:00:00`))}</h2>
                <p className="muted" style={{ lineHeight: 1.6 }}>
                  Alcance de <strong>{num(latest.reach)}</strong> pessoas, <strong>{num(latest.engagement)}</strong> interações
                  e <strong>{num(latest.leads)}</strong> leads gerados no período.
                </p>
                <div className="bars">
                  {metricRows.map(([label, value, prev]) => (
                    <div className="bar-row" key={label}>
                      <span>{label}</span>
                      <span className="bar-track"><span className="bar-fill" style={{ display: 'block', width: `${Math.max(3, (value / maxMetric) * 100)}%` }} /></span>
                      <strong>{num(value)}{prev !== undefined && prev > 0 ? (
                        <small style={{ color: value >= prev ? 'var(--green)' : 'var(--red)' }}>
                          {value >= prev ? '▲' : '▼'} {Math.abs(Math.round(((value - prev) / prev) * 100))}%
                        </small>) : null}
                      </strong>
                    </div>
                  ))}
                </div>
              </div>
              <div className="grid metrics">
                {metricRows.map(([label, value]) => (
                  <div className="card metric" key={label}><small>{label}</small><strong>{num(value)}</strong></div>
                ))}
              </div>
            </section>
          ) : (
            <div className="empty reveal"><span className="big">📊</span>
              <h2>Relatório em preparação</h2>
              <p className="muted">As métricas do mês aparecem aqui quando forem publicadas pela equipe.</p>
            </div>
          )
        )}

        <div className="portal-foot no-print">
          <button className="button secondary" onClick={() => window.print()}>🖨️ Imprimir / Salvar PDF para Cliente</button>
        </div>
      </div>
    </main>
  );
}
