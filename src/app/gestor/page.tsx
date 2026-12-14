'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { currentUser, signOut } from '@/services/auth';
import { generateApprovalLink, listApprovalLinks, revokeApprovalLinks } from '@/services/approvals';
import {
  deleteRow, importDemoData, loadWorkspace, logActivity, resolveComment, runAutomations,
  saveAsset, saveAutomation, saveClient, saveMetricRow, savePost, updatePostFields,
  type WorkspaceData,
} from '@/services/data';
import PostPreview, { formatDate } from '@/components/PostPreview';
import {
  AUTOMATION_ACTIONS, AUTOMATION_TRIGGERS, CLIENT_STAGES, DEFAULT_ONBOARDING, FORMATS, NETWORKS,
  POST_STATUSES, parseClientMeta, serializeClientMeta,
  type Asset, type Automation, type Client, type ClientMeta, type Metric, type Post, type PostStatus,
} from '@/types/domain';

type View = 'dashboard' | 'crm' | 'planejamento' | 'aprovacoes' | 'cofre' | 'metricas' | 'automacoes';
type PlanView = 'calendario' | 'semana' | 'kanban' | 'lista';
const NAV: Array<[View, string, string]> = [
  ['dashboard', '🏠', 'Dashboard'], ['crm', '🤝', 'CRM & Clientes'],
  ['planejamento', '🗓️', 'Planejamento'], ['aprovacoes', '✅', 'Aprovações'],
  ['cofre', '🗄️', 'Cofre & Prompts'], ['metricas', '📊', 'Métricas'],
  ['automacoes', '⚡', 'Automações'],
];
const num = (v: number) => Number(v || 0).toLocaleString('pt-BR');
const STATUS_COLOR: Record<string, string> = {
  Ideia: '#64748b', 'Roteiro/Copy': '#7c3aed', 'Design/Vídeo': '#db2777',
  'Revisão Interna': '#d97706', 'Aguardando Aprovação': '#ea580c', Aprovado: '#12805c',
  'Em Revisão (Ajuste Solicitado)': '#b42318', Agendado: '#1d4ed8', Publicado: '#0f766e',
};
function Modal({ title, subtitle, onClose, children }: {
  title: string; subtitle?: string; onClose: () => void; children: React.ReactNode;
}) {
  return (
    <div className="modal-back" role="dialog" aria-modal="true" aria-label={title}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal">
        <div className="modal-head">
          <div><h2 style={{ marginBottom: 2 }}>{title}</h2>
            {subtitle ? <p className="muted" style={{ margin: 0 }}>{subtitle}</p> : null}</div>
          <button className="icon-btn" onClick={onClose} aria-label="Fechar">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}
function Empty({ icon, title, text, action }: { icon: string; title: string; text: string; action?: React.ReactNode }) {
  return <div className="empty reveal"><span className="big">{icon}</span><h2>{title}</h2>
    <p className="muted">{text}</p>{action}</div>;
}
function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso); const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
const EMPTY_DATA: WorkspaceData = { clients: [], posts: [], assets: [], metrics: [], automations: [], comments: [], activity: [] };

export default function GestorPage() {
  const [ready, setReady] = useState(false);
  const [logged, setLogged] = useState(false);
  const [userEmail, setUserEmail] = useState('');
  const [data, setData] = useState<WorkspaceData>(EMPTY_DATA);
  const [links, setLinks] = useState<Array<Record<string, unknown>>>([]);
  const [view, setView] = useState<View>('dashboard');
  const [planView, setPlanView] = useState<PlanView>('calendario');
  const [focusId, setFocusId] = useState<string>('all');
  const [collapsed, setCollapsed] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [monthCursor, setMonthCursor] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [dragOver, setDragOver] = useState('');
  const dragPost = useRef<string>('');

  const [clientModal, setClientModal] = useState<null | { client?: Client }>(null);
  const [postModal, setPostModal] = useState<null | { post?: Post; date?: string }>(null);
  const [assetModal, setAssetModal] = useState<null | { asset?: Asset }>(null);
  const [metricModal, setMetricModal] = useState<null | { metric?: Metric }>(null);
  const [autoModal, setAutoModal] = useState<null | { automation?: Automation }>(null);
  const [linkModal, setLinkModal] = useState<null | { client: Client; url: string }>(null);
  const [previewPost, setPreviewPost] = useState<Post | null>(null);

  const load = useCallback(async () => {
    const [workspace, approvalLinks] = await Promise.all([loadWorkspace(), listApprovalLinks()]);
    setData(workspace); setLinks(approvalLinks as Array<Record<string, unknown>>);
  }, []);

  useEffect(() => {
    const saved = window.localStorage.getItem('ecossistema-theme');
    if (saved === 'dark' || saved === 'light') setTheme(saved);
    else if (window.matchMedia('(prefers-color-scheme: dark)').matches) setTheme('dark');
    (async () => {
      try {
        const user = await currentUser();
        setLogged(Boolean(user)); setUserEmail(user?.email ?? '');
        if (user) await load();
      } catch (err) { setError(err instanceof Error ? err.message : 'Erro ao carregar.'); }
      finally { setReady(true); }
    })();
  }, [load]);

  async function run(action: () => Promise<string | void>, fallback = 'Pronto!') {
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await action();
      await load();
      setMessage(typeof result === 'string' && result ? result : fallback);
    } catch (err) { setError(err instanceof Error ? err.message : 'Algo deu errado.'); }
    finally { setBusy(false); }
  }
  function toggleTheme() {
    const next = theme === 'light' ? 'dark' : 'light';
    setTheme(next); window.localStorage.setItem('ecossistema-theme', next);
  }
  async function copyText(text: string, ok: string) {
    try { await navigator.clipboard.writeText(text); setMessage(ok); setError(''); }
    catch { setError('Não consegui copiar automaticamente. Selecione o texto e copie manualmente.'); }
  }

  const { clients, posts, assets, metrics, automations, comments, activity } = data;
  const focusClient = focusId === 'all' ? null : clients.find((c) => c.id === focusId) ?? null;
  const scopedClients = focusClient ? [focusClient] : clients;
  const scopedPosts = useMemo(
    () => posts.filter((p) => focusId === 'all' || p.client_id === focusId), [posts, focusId]);
  const scopedAssets = assets.filter((a) => focusId === 'all' || a.client_id === focusId);
  const scopedMetrics = metrics.filter((m) => focusId === 'all' || m.client_id === focusId);
  const scopedComments = comments.filter((c) => focusId === 'all' || c.client_id === focusId);
  const clientById = useCallback((id: string) => clients.find((c) => c.id === id), [clients]);
  const pendingPosts = scopedPosts.filter((p) => p.status === 'Aguardando Aprovação');
  const adjustmentPosts = scopedPosts.filter((p) => p.status === 'Em Revisão (Ajuste Solicitado)');
  const hasDemo = clients.some((c) => parseClientMeta(c.notes).demoKey);

  async function changePostStatus(post: Post, status: PostStatus) {
    if (post.status === status) return;
    await run(async () => {
      await updatePostFields(post.id, { status });
      await logActivity('post_status_changed', `“${post.title}” → ${status}`, post.client_id, post.id);
      const updated = { ...post, status };
      let fired = await runAutomations(automations, 'post_status_changed',
        { clientId: post.client_id, post: updated, detail: `“${post.title}” mudou para ${status}` });
      if (status === 'Aprovado') {
        fired = [...fired, ...await runAutomations(automations, 'post_approved',
          { clientId: post.client_id, post: updated, detail: `“${post.title}” foi aprovado` })];
      }
      if (status === 'Em Revisão (Ajuste Solicitado)') {
        fired = [...fired, ...await runAutomations(automations, 'adjustment_requested',
          { clientId: post.client_id, post: updated, detail: `Ajuste solicitado em “${post.title}”` })];
      }
      return fired.length
        ? `Status atualizado. ⚡ Automação disparada: ${[...new Set(fired)].join(', ')}.`
        : 'Status atualizado.';
    });
  }
  async function remove(table: string, id: string, label: string) {
    if (!window.confirm(`Excluir ${label}? Essa ação não tem desfazer.`)) return;
    await run(async () => { await deleteRow(table, id); }, `${label} excluído.`);
  }
  async function openLinkModal(client: Client) {
    setBusy(true); setError(''); setMessage('');
    try {
      const url = await generateApprovalLink(client.id);
      await logActivity('approval_link_generated', `Link de aprovação gerado para ${client.name}`, client.id);
      await load();
      setLinkModal({ client, url });
    } catch (err) { setError(err instanceof Error ? err.message : 'Não foi possível gerar o link.'); }
    finally { setBusy(false); }
  }
  function approvalText(client: Client): string {
    const pending = posts.filter((p) => p.client_id === client.id && p.status === 'Aguardando Aprovação');
    if (!pending.length) return `Olá, ${client.name}! No momento não há posts aguardando aprovação.`;
    const blocks = pending.map((p, i) => [
      `${i + 1}. ${p.title}`,
      `📅 ${formatDate(p.scheduled_at)} · ${p.network} · ${p.format}`,
      p.caption ? `Legenda: ${p.caption}` : '',
      p.hashtags ? `Hashtags: ${p.hashtags}` : '',
      p.cta ? `CTA: ${p.cta}` : '',
      p.media_url ? `Arte: ${p.media_url}` : '',
    ].filter(Boolean).join('\n'));
    return `Olá, ${client.name}! ✨\n\nEstes conteúdos estão aguardando sua aprovação:\n\n${blocks.join('\n\n')}\n\nÉ só aprovar ou pedir ajuste pelo link que vou te enviar. Obrigado!`;
  }

  if (!ready) return <main className="login-wrap"><div className="login-card"><span className="logo-mark">E</span>
    <h1>Carregando seu ecossistema…</h1><p className="muted">Buscando clientes, posts e aprovações.</p></div></main>;
  if (!logged) return <main className="login-wrap"><div className="login-card">
    <span className="logo-mark">E</span><h1>Área do gestor</h1>
    <p className="muted">Faça login para abrir o ecossistema completo.</p>
    {error ? <p className="error">{error}</p> : null}
    <Link className="button" href="/login">Entrar</Link></div></main>;

  const latestMetricByClient = scopedClients.map((c) => metrics.find((m) => m.client_id === c.id)).filter(Boolean) as Metric[];
  const totals = latestMetricByClient.reduce((acc, m) => ({
    reach: acc.reach + m.reach, engagement: acc.engagement + m.engagement,
    followers: acc.followers + m.followers, leads: acc.leads + m.leads,
  }), { reach: 0, engagement: 0, followers: 0, leads: 0 });
  const upcoming = scopedPosts.filter((p) => p.scheduled_at && new Date(p.scheduled_at) >= new Date()
    && p.status !== 'Publicado').slice(0, 6);
  const navCount = (v: View) => v === 'aprovacoes' ? pendingPosts.length + adjustmentPosts.length
    : v === 'crm' ? clients.length : v === 'planejamento' ? scopedPosts.length : 0;

  return (
    <div className="app" data-theme={theme}>
      <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`}>
        <div className="brand"><span className="logo-mark">E</span>
          <div><strong>Ecossistema</strong><small>Social Media</small></div></div>
        <nav className="nav" aria-label="Módulos">
          {NAV.map(([value, icon, label]) => (
            <button key={value} className={view === value ? 'active' : ''} onClick={() => setView(value)}>
              <span className="ico">{icon}</span><span className="nav-label">{label}</span>
              {navCount(value) > 0 ? <span className="count">{navCount(value)}</span> : null}
            </button>
          ))}
        </nav>
        <div className="side-foot">
          <button onClick={toggleTheme}>{theme === 'light' ? '🌙' : '☀️'}<span>{theme === 'light' ? 'Modo escuro' : 'Modo claro'}</span></button>
          <button onClick={() => setCollapsed(!collapsed)}>{collapsed ? '›' : '‹'}<span>{collapsed ? 'Expandir' : 'Recolher menu'}</span></button>
          <button onClick={() => run(async () => { await signOut(); setLogged(false); }, 'Você saiu.')}>⎋<span>Sair</span></button>
        </div>
      </aside>

      <main className={`main ${collapsed ? 'wide' : ''}`}>
        <header className="topbar">
          <div className="grow">
            <p className="eyebrow">{focusClient ? 'Cliente em foco' : 'Visão Agência'}</p>
            <h1>{NAV.find(([v]) => v === view)?.[2]}</h1>
          </div>
          <label className="client-picker" aria-label="Cliente em foco">
            <span>{focusClient ? '🎯' : '🏢'}</span>
            <select value={focusId} onChange={(e) => setFocusId(e.target.value)}>
              <option value="all">Visão Agência — todos os clientes</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <button className="icon-btn" onClick={toggleTheme} aria-label="Alternar tema">{theme === 'light' ? '🌙' : '☀️'}</button>
          <button className="button small" disabled={busy} onClick={() => setPostModal({})}>＋ Novo post</button>
        </header>

        {(message || error) ? <div className="toast-stack">
          {message ? <p className="success" role="status">{message}</p> : null}
          {error ? <p className="error" role="alert">{error}</p> : null}
        </div> : null}

        {view === 'dashboard' && (
          <section className="reveal">
            <div className="section-head">
              <div><h2>{focusClient ? `Olá! Foco em ${focusClient.name}` : 'Sua agência em um olhar'}</h2>
                <p>{userEmail ? `Conectado como ${userEmail}. ` : ''}Tudo abaixo vem dos seus dados reais no Supabase.</p></div>
              <div className="row">
                {!hasDemo ? <button className="button secondary" disabled={busy} onClick={() => run(async () => {
                  const created = await importDemoData(clients);
                  return created ? `${created} cliente(s) fictícios de demonstração importados.` : 'A demonstração já estava importada.';
                })}>✨ Importar dados de demonstração</button> : null}
                <button className="button" onClick={() => setClientModal({})}>＋ Novo cliente</button>
              </div>
            </div>
            <div className="grid metrics">
              {[
                ['Clientes', num(scopedClients.length), `${clients.filter((c) => c.stage === 'Lead').length} lead(s) no CRM`],
                ['Aguardando aprovação', num(pendingPosts.length), adjustmentPosts.length ? `${adjustmentPosts.length} ajuste(s) solicitado(s)` : 'nenhum ajuste pendente'],
                ['Posts no fluxo', num(scopedPosts.length), `${scopedPosts.filter((p) => p.status === 'Publicado').length} publicado(s)`],
                ['Alcance (último mês)', num(totals.reach), `${num(totals.engagement)} interações`],
                ['Seguidores', num(totals.followers), `${num(totals.leads)} leads no período`],
              ].map(([label, value, sub]) => (
                <article className="card kpi" key={label}><small>{label}</small><strong>{value}</strong><span className="muted small">{sub}</span></article>
              ))}
            </div>

            <div className="grid two" style={{ marginTop: '1rem' }}>
              <article className="card">
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <h2>⏭️ Próximos conteúdos</h2>
                  <button className="button ghost small" onClick={() => setView('planejamento')}>Ver planejamento</button>
                </div>
                {upcoming.length === 0
                  ? <p className="muted">Nada agendado para os próximos dias. Que tal criar o próximo post?</p>
                  : <ul className="list">{upcoming.map((post) => (
                    <li key={post.id}>
                      <span className="avatar" style={{ background: clientById(post.client_id)?.color ?? '#11114e' }}>
                        {(clientById(post.client_id)?.name ?? 'C').slice(0, 1)}</span>
                      <div className="grow"><strong>{post.title}</strong>
                        <small>{clientById(post.client_id)?.name} · {post.network} · {post.format} · {formatDate(post.scheduled_at)}</small></div>
                      <span className="badge" style={{ background: `${STATUS_COLOR[post.status]}22`, color: STATUS_COLOR[post.status] }}>{post.status}</span>
                    </li>))}</ul>}
              </article>
              <article className="card">
                <h2>🕘 Atividade recente</h2>
                {activity.length === 0
                  ? <p className="muted">Aprovações, ajustes e automações aparecem aqui conforme acontecem.</p>
                  : <ul className="list">{activity.slice(0, 8).map((item) => (
                    <li key={item.id}><span className="activity-dot" />
                      <div className="grow"><strong>{item.detail || item.event}</strong>
                        <small>{item.client_id ? `${clientById(item.client_id)?.name ?? 'Cliente'} · ` : ''}{formatDate(item.created_at)}</small></div>
                      {item.event === 'automation_alert' ? <span className="badge amber">⚡ alerta</span> : null}
                    </li>))}</ul>}
              </article>
            </div>

            <div className="section-head"><div><h2>Clientes em destaque</h2>
              <p>Clique em um cliente para focar todo o sistema nele.</p></div></div>
            {clients.length === 0
              ? <Empty icon="🌱" title="Comece pelo primeiro cliente"
                  text="Cadastre um cliente real ou importe a demonstração fictícia para conhecer cada módulo."
                  action={<div className="row" style={{ justifyContent: 'center', marginTop: '1rem' }}>
                    <button className="button" onClick={() => setClientModal({})}>＋ Novo cliente</button>
                    <button className="button secondary" disabled={busy} onClick={() => run(async () => {
                      const created = await importDemoData(clients);
                      return `${created} cliente(s) de demonstração importados.`;
                    })}>✨ Importar demonstração</button></div>} />
              : <div className="grid three">{clients.slice(0, 6).map((client) => {
                  const clientPosts = posts.filter((p) => p.client_id === client.id);
                  const waiting = clientPosts.filter((p) => p.status === 'Aguardando Aprovação').length;
                  return <article className="card client-card" key={client.id}>
                    <header>
                      <span className="avatar" style={{ background: client.color }}>
                        {parseClientMeta(client.notes).logoUrl
                          // eslint-disable-next-line @next/next/no-img-element
                          ? <img src={parseClientMeta(client.notes).logoUrl} alt="" /> : client.name.slice(0, 1)}
                      </span>
                      <div className="grow"><strong>{client.name}</strong>
                        <small>{client.handle || client.niche || client.stage}</small></div>
                      <span className="badge">{client.stage}</span>
                    </header>
                    <div className="row">
                      <span className="badge">{clientPosts.length} posts</span>
                      {waiting ? <span className="badge amber">{waiting} aguardando</span> : <span className="badge green">aprovações em dia</span>}
                    </div>
                    <div className="row">
                      <button className="button small" onClick={() => { setFocusId(client.id); setView('planejamento'); }}>Focar</button>
                      <button className="button secondary small" disabled={busy} onClick={() => openLinkModal(client)}>🔗 Link de aprovação</button>
                    </div>
                  </article>;
                })}</div>}
          </section>
        )}

        {view === 'crm' && (
          <section className="reveal">
            <div className="section-head">
              <div><h2>CRM, onboarding e brandbook</h2>
                <p>Do lead à renovação: contato, briefing, identidade e checklist de entrada por cliente.</p></div>
              <div className="row">
                <input aria-label="Buscar cliente" placeholder="🔎 Buscar cliente, @ ou nicho"
                  value={search} onChange={(e) => setSearch(e.target.value)} style={{ width: 240 }} />
                <button className="button" onClick={() => setClientModal({})}>＋ Novo cliente / lead</button>
              </div>
            </div>
            <div className="grid metrics" style={{ marginBottom: '1rem' }}>
              {CLIENT_STAGES.map((stage) => (
                <article className="card kpi" key={stage}><small>{stage}</small>
                  <strong>{clients.filter((c) => c.stage === stage).length}</strong>
                  <span className="muted small">cliente(s) nesta etapa</span></article>
              ))}
            </div>
            {scopedClients.filter((c) => `${c.name} ${c.handle ?? ''} ${c.niche ?? ''}`.toLowerCase().includes(search.toLowerCase())).length === 0
              ? <Empty icon="🤝" title="Nenhum cliente por aqui"
                  text="Cadastre o primeiro cliente ou lead para começar o onboarding."
                  action={<button className="button" style={{ marginTop: '1rem' }} onClick={() => setClientModal({})}>＋ Novo cliente</button>} />
              : <div className="grid two">
                {scopedClients
                  .filter((c) => `${c.name} ${c.handle ?? ''} ${c.niche ?? ''}`.toLowerCase().includes(search.toLowerCase()))
                  .map((client) => {
                    const meta = parseClientMeta(client.notes);
                    const onboarding = meta.onboarding?.length ? meta.onboarding : DEFAULT_ONBOARDING;
                    const done = onboarding.filter((i) => i.done).length;
                    return <article className="card client-card" key={client.id}>
                      <header>
                        <span className="avatar large" style={{ background: client.color }}>
                          {meta.logoUrl ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={meta.logoUrl} alt="" /> : client.name.slice(0, 1)}
                        </span>
                        <div className="grow"><strong style={{ fontSize: '1.1rem' }}>{client.name}</strong>
                          <small>{client.handle || ''}{client.niche ? ` · ${client.niche}` : ''}</small>
                          <small>{[meta.contact, meta.whatsapp, meta.email].filter(Boolean).join(' · ') || 'Contato não cadastrado'}</small></div>
                        <span className="badge">{client.stage}</span>
                      </header>
                      <div className="stage-flow">
                        {CLIENT_STAGES.map((stage) => (
                          <span key={stage} className={stage === client.stage ? 'on' : ''}>{stage}</span>))}
                      </div>
                      <div>
                        <div className="row" style={{ justifyContent: 'space-between' }}>
                          <strong>Onboarding</strong><span className="muted small">{done}/{onboarding.length}</span>
                        </div>
                        <div className="progress" style={{ margin: '.45rem 0 .7rem' }}>
                          <i style={{ width: `${onboarding.length ? (done / onboarding.length) * 100 : 0}%` }} /></div>
                        <div className="grid" style={{ gap: '.45rem' }}>
                          {onboarding.map((item, index) => (
                            <label className={`checkline ${item.done ? 'done' : ''}`} key={`${item.label}-${index}`}>
                              <input type="checkbox" checked={item.done} onChange={(e) => {
                                const next = onboarding.map((it, i) => i === index ? { ...it, done: e.target.checked } : it);
                                run(async () => {
                                  await saveClient({ ...client, notes: serializeClientMeta({ ...meta, onboarding: next }) });
                                }, 'Onboarding atualizado.');
                              }} />
                              <span>{item.label}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                      {(meta.objectives || meta.briefing || client.tone_of_voice || meta.brandColors) ? (
                        <div className="grid" style={{ gap: '.5rem' }}>
                          {meta.objectives ? <p style={{ margin: 0 }}><strong>Objetivos:</strong> <span className="muted">{meta.objectives}</span></p> : null}
                          {meta.audience ? <p style={{ margin: 0 }}><strong>Público:</strong> <span className="muted">{meta.audience}</span></p> : null}
                          {client.tone_of_voice ? <p style={{ margin: 0 }}><strong>Tom de voz:</strong> <span className="muted">{client.tone_of_voice}</span></p> : null}
                          {meta.briefing ? <p style={{ margin: 0 }}><strong>Briefing:</strong> <span className="muted">{meta.briefing}</span></p> : null}
                          {(meta.brandColors || meta.brandFonts) ? <p style={{ margin: 0 }}><strong>Brandbook:</strong>{' '}
                            <span className="muted">{[meta.brandColors, meta.brandFonts].filter(Boolean).join(' · ')}</span></p> : null}
                        </div>
                      ) : <p className="muted" style={{ margin: 0 }}>Briefing e brandbook ainda vazios — edite o cliente para preencher.</p>}
                      <div className="row">
                        <button className="button small" onClick={() => { setFocusId(client.id); setView('planejamento'); }}>Planejar</button>
                        <button className="button secondary small" onClick={() => setClientModal({ client })}>✏️ Editar / briefing</button>
                        <button className="button secondary small" disabled={busy} onClick={() => openLinkModal(client)}>🔗 Gerar Link de Aprovação (WhatsApp)</button>
                        <button className="button danger small" onClick={() => remove('clients', client.id, `o cliente ${client.name} e todos os dados dele`)}>Excluir</button>
                      </div>
                    </article>;
                  })}
              </div>}
          </section>
        )}

        {view === 'planejamento' && (
          <section className="reveal">
            <div className="section-head">
              <div><h2>Planejamento editorial</h2>
                <p>{focusClient ? `Conteúdos de ${focusClient.name}` : 'Todos os clientes'} · arraste no kanban ou toque em um post para editar.</p></div>
              <div className="row">
                <div className="view-switch" role="tablist" aria-label="Visualização do planejamento">
                  {([['calendario', '📅 Mês'], ['semana', '🗓️ Semana'], ['kanban', '🧩 Kanban'], ['lista', '☰ Lista']] as Array<[PlanView, string]>)
                    .map(([value, label]) => (
                      <button key={value} className={planView === value ? 'active' : ''} onClick={() => setPlanView(value)}>{label}</button>))}
                </div>
                <button className="button" onClick={() => setPostModal({})}>＋ Novo post</button>
              </div>
            </div>
            <div className="row" style={{ marginBottom: '1rem' }}>
              <input aria-label="Buscar post" placeholder="🔎 Buscar título, legenda ou cliente"
                value={search} onChange={(e) => setSearch(e.target.value)} style={{ maxWidth: 340 }} />
              <span className="badge">{scopedPosts.length} post(s) no recorte</span>
              <span className="badge amber">{pendingPosts.length} aguardando aprovação</span>
            </div>
            {(() => {
              const visible = scopedPosts.filter((p) => `${p.title} ${p.caption ?? ''} ${clientById(p.client_id)?.name ?? ''}`
                .toLowerCase().includes(search.toLowerCase()));
              if (clients.length === 0) return <Empty icon="🌱" title="Cadastre um cliente primeiro"
                text="O planejamento nasce vinculado a um cliente."
                action={<button className="button" style={{ marginTop: '1rem' }} onClick={() => setClientModal({})}>＋ Novo cliente</button>} />;
              if (visible.length === 0) return <Empty icon="💡" title="Nenhum conteúdo neste recorte"
                text="Crie o primeiro post ou limpe a busca para ver tudo."
                action={<button className="button" style={{ marginTop: '1rem' }} onClick={() => setPostModal({})}>＋ Novo post</button>} />;

              if (planView === 'kanban') return (
                <div className="kanban">
                  {POST_STATUSES.map((status) => {
                    const column = visible.filter((p) => p.status === status);
                    return <section key={status} className={`kanban-col ${dragOver === status ? 'over' : ''}`}
                      onDragOver={(e) => { e.preventDefault(); setDragOver(status); }}
                      onDragLeave={() => setDragOver('')}
                      onDrop={(e) => {
                        e.preventDefault(); setDragOver('');
                        const post = posts.find((p) => p.id === dragPost.current);
                        if (post) changePostStatus(post, status);
                      }}>
                      <header><strong><span style={{ color: STATUS_COLOR[status] }}>●</span> {status}</strong>
                        <span className="badge">{column.length}</span></header>
                      {column.length === 0 ? <p className="muted small" style={{ margin: 0 }}>Arraste um card para cá</p>
                        : column.map((post) => (
                          <article key={post.id} className="post-mini" draggable
                            onDragStart={() => { dragPost.current = post.id; }}>
                            <div className="thumb" style={{ background: `linear-gradient(140deg, ${clientById(post.client_id)?.color ?? '#11114e'}, #11114e)` }}>
                              {post.media_url ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={post.media_url} alt="" /> : post.format}
                            </div>
                            <strong>{post.title}</strong>
                            <small>{clientById(post.client_id)?.name} · {post.network} · {formatDate(post.scheduled_at)}</small>
                            <div className="row">
                              <button className="button secondary small" onClick={() => setPostModal({ post })}>Editar</button>
                              <button className="button ghost small" onClick={() => setPreviewPost(post)}>Preview</button>
                            </div>
                            <select aria-label={`Mover ${post.title}`} value={post.status}
                              onChange={(e) => changePostStatus(post, e.target.value as PostStatus)}>
                              {POST_STATUSES.map((s) => <option key={s}>{s}</option>)}
                            </select>
                          </article>))}
                    </section>;
                  })}
                </div>
              );

              if (planView === 'lista') return (
                <div className="table-wrap"><table>
                  <thead><tr><th>Post</th><th>Cliente</th><th>Data</th><th>Rede / formato</th><th>Status</th><th>Ações</th></tr></thead>
                  <tbody>{visible.map((post) => (
                    <tr key={post.id}>
                      <td><strong>{post.title}</strong>{post.caption ? <small>{post.caption.slice(0, 90)}</small> : null}</td>
                      <td>{clientById(post.client_id)?.name}</td>
                      <td>{formatDate(post.scheduled_at)}</td>
                      <td>{post.network}<small>{post.format}</small></td>
                      <td><select aria-label={`Status de ${post.title}`} value={post.status} style={{ minWidth: 190 }}
                        onChange={(e) => changePostStatus(post, e.target.value as PostStatus)}>
                        {POST_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></td>
                      <td><div className="row">
                        <button className="button secondary small" onClick={() => setPostModal({ post })}>Editar</button>
                        <button className="button ghost small" onClick={() => setPreviewPost(post)}>Preview</button>
                        <button className="button danger small" onClick={() => remove('posts', post.id, `o post ${post.title}`)}>Excluir</button>
                      </div></td>
                    </tr>))}</tbody>
                </table></div>
              );

              const isWeek = planView === 'semana';
              const anchor = isWeek ? new Date() : monthCursor;
              const start = isWeek
                ? (() => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - d.getDay()); return d; })()
                : (() => { const d = new Date(anchor.getFullYear(), anchor.getMonth(), 1); d.setDate(d.getDate() - d.getDay()); return d; })();
              const days = Array.from({ length: isWeek ? 7 : 42 }, (_, i) => {
                const d = new Date(start); d.setDate(start.getDate() + i); return d;
              });
              const sameDay = (iso: string | null, day: Date) => {
                if (!iso) return false; const d = new Date(iso);
                return d.getFullYear() === day.getFullYear() && d.getMonth() === day.getMonth() && d.getDate() === day.getDate();
              };
              const monthLabel = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(monthCursor);
              return (
                <div>
                  {!isWeek ? <div className="row" style={{ justifyContent: 'space-between', marginBottom: '.8rem' }}>
                    <button className="button secondary small" onClick={() => setMonthCursor(new Date(monthCursor.getFullYear(), monthCursor.getMonth() - 1, 1))}>‹ Mês anterior</button>
                    <strong style={{ textTransform: 'capitalize', fontSize: '1.1rem' }}>{monthLabel}</strong>
                    <button className="button secondary small" onClick={() => setMonthCursor(new Date(monthCursor.getFullYear(), monthCursor.getMonth() + 1, 1))}>Próximo mês ›</button>
                  </div> : <p className="muted">Semana atual, de domingo a sábado.</p>}
                  <div className={isWeek ? 'week-grid' : 'calendar'}>
                    {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((d) => <div className="cal-head" key={d}>{d}</div>)}
                    {days.map((day) => {
                      const dayPosts = visible.filter((p) => sameDay(p.scheduled_at, day));
                      const today = sameDay(new Date().toISOString(), day);
                      const out = !isWeek && day.getMonth() !== monthCursor.getMonth();
                      return <div key={day.toISOString()} className={`${isWeek ? 'week-col' : 'cal-day'} ${out ? 'out' : ''} ${today ? 'today' : ''}`}>
                        <span className="num">{day.getDate()}{isWeek ? ` · ${new Intl.DateTimeFormat('pt-BR', { weekday: 'short' }).format(day)}` : ''}</span>
                        {dayPosts.map((post) => (
                          <button key={post.id} className="cal-post" title={`${post.title} — ${post.status}`}
                            style={{ background: clientById(post.client_id)?.color ?? '#11114e' }}
                            onClick={() => setPostModal({ post })}>
                            {new Date(post.scheduled_at as string).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} {post.title}
                          </button>))}
                        <button className="button ghost small" style={{ padding: '.25rem .5rem' }}
                          onClick={() => setPostModal({ date: toLocalInput(new Date(day.getFullYear(), day.getMonth(), day.getDate(), 10).toISOString()) })}>
                          ＋ post
                        </button>
                      </div>;
                    })}
                  </div>
                  {visible.some((p) => !p.scheduled_at) ? <div className="card" style={{ marginTop: '1rem' }}>
                    <h3>Sem data definida</h3>
                    <div className="chips">{visible.filter((p) => !p.scheduled_at).map((post) => (
                      <button key={post.id} className="chip" onClick={() => setPostModal({ post })}>{post.title} · {post.status}</button>))}
                    </div></div> : null}
                </div>
              );
            })()}
          </section>
        )}

        {view === 'aprovacoes' && (
          <section className="reveal">
            <div className="section-head">
              <div><h2>Aprovações & Link Mágico</h2>
                <p>Gere o link por cliente, envie pelo WhatsApp e acompanhe aprovações e ajustes em tempo real.</p></div>
            </div>
            {scopedClients.length === 0
              ? <Empty icon="🔗" title="Nenhum cliente para aprovar"
                  text="Cadastre um cliente e um post Aguardando Aprovação para gerar o Link Mágico."
                  action={<button className="button" style={{ marginTop: '1rem' }} onClick={() => setClientModal({})}>＋ Novo cliente</button>} />
              : <div className="grid two">
                {scopedClients.map((client) => {
                  const clientPending = posts.filter((p) => p.client_id === client.id && p.status === 'Aguardando Aprovação');
                  const clientAdjust = posts.filter((p) => p.client_id === client.id && p.status === 'Em Revisão (Ajuste Solicitado)');
                  const activeLink = links.find((l) => l.client_id === client.id && !l.revoked_at
                    && (!l.expires_at || new Date(String(l.expires_at)) > new Date()));
                  return <article className="card client-card" key={client.id}>
                    <header>
                      <span className="avatar" style={{ background: client.color }}>{client.name.slice(0, 1)}</span>
                      <div className="grow"><strong>{client.name}</strong>
                        <small>{client.handle || client.niche || 'Cliente'}</small></div>
                      {activeLink ? <span className="badge green">link ativo</span> : <span className="badge">sem link ativo</span>}
                    </header>
                    <div className="row">
                      <span className="badge amber">{clientPending.length} aguardando</span>
                      <span className="badge red">{clientAdjust.length} ajuste(s)</span>
                      {activeLink?.expires_at ? <span className="badge">expira {formatDate(String(activeLink.expires_at))}</span> : null}
                      {activeLink?.last_used_at ? <span className="badge">último acesso {formatDate(String(activeLink.last_used_at))}</span> : null}
                    </div>
                    {clientPending.length ? <ul className="list">{clientPending.map((post) => (
                      <li key={post.id}><div className="grow"><strong>{post.title}</strong>
                        <small>{post.network} · {post.format} · {formatDate(post.scheduled_at)}</small></div>
                        <button className="button ghost small" onClick={() => setPreviewPost(post)}>Preview</button></li>))}
                    </ul> : <p className="muted" style={{ margin: 0 }}>Nenhum post aguardando. Mova um post para “Aguardando Aprovação” no planejamento.</p>}
                    <div className="row">
                      <button className="button small" disabled={busy} onClick={() => openLinkModal(client)}>
                        🔗 Gerar Link de Aprovação (WhatsApp)</button>
                      <button className="button secondary small" onClick={() => copyText(approvalText(client), 'Texto de aprovação copiado!')}>
                        📋 Copiar Texto de Aprovação para WhatsApp</button>
                      {activeLink ? <button className="button danger small" disabled={busy} onClick={() => {
                        if (window.confirm(`Revogar o link ativo de ${client.name}? O cliente não conseguirá mais abrir.`)) {
                          run(async () => { await revokeApprovalLinks(client.id); }, 'Link revogado.');
                        }
                      }}>Revogar link</button> : null}
                    </div>
                  </article>;
                })}
              </div>}

            <div className="section-head"><div><h2>Comentários e ajustes recebidos</h2>
              <p>Comentários do cliente pelo portal, com ponto marcado na arte quando houver.</p></div></div>
            {scopedComments.length === 0
              ? <Empty icon="💬" title="Nenhum comentário ainda"
                  text="Quando o cliente pedir um ajuste pelo Link Mágico, o comentário aparece aqui." />
              : <ul className="list">{scopedComments.map((comment) => {
                  const post = posts.find((p) => p.id === comment.post_id);
                  return <li key={comment.id}>
                    <span className="avatar" style={{ background: clientById(comment.client_id)?.color ?? '#11114e' }}>💬</span>
                    <div className="grow">
                      <strong>{post?.title ?? 'Post'} · {clientById(comment.client_id)?.name}</strong>
                      <p style={{ margin: '.3rem 0' }}>{comment.body}</p>
                      <small>{comment.author} · {formatDate(comment.created_at)}
                        {comment.pin_x !== null ? ` · 📍 ponto ${comment.pin_x}% × ${comment.pin_y}%` : ''}</small>
                    </div>
                    {comment.resolved ? <span className="badge green">resolvido</span> : <span className="badge amber">aberto</span>}
                    <button className="button secondary small" onClick={() => run(async () => {
                      await resolveComment(comment.id, !comment.resolved);
                    }, comment.resolved ? 'Comentário reaberto.' : 'Comentário marcado como resolvido.')}>
                      {comment.resolved ? 'Reabrir' : 'Marcar resolvido'}</button>
                    {post ? <button className="button ghost small" onClick={() => setPostModal({ post })}>Abrir post</button> : null}
                  </li>;
                })}</ul>}
          </section>
        )}

        {view === 'cofre' && (
          <section className="reveal">
            <div className="section-head">
              <div><h2>Cofre de ativos & prompts</h2>
                <p>Brandbook, logos, referências, artes por URL e prompts de IA, organizados por cliente.</p></div>
              <div className="row">
                <input aria-label="Buscar ativo" placeholder="🔎 Buscar ativo ou prompt"
                  value={search} onChange={(e) => setSearch(e.target.value)} style={{ width: 240 }} />
                <button className="button" onClick={() => setAssetModal({})}>＋ Novo ativo / prompt</button>
              </div>
            </div>
            <div className="chips" style={{ marginBottom: '1rem' }}>
              {['Todos', 'Prompt de IA', 'Brandbook', 'Logo', 'Referência', 'Arte', 'Documento'].map((kind) => (
                <button key={kind} className={`chip ${search === kind || (kind === 'Todos' && !search) ? 'active' : ''}`}
                  onClick={() => setSearch(kind === 'Todos' ? '' : kind)}>{kind}</button>))}
            </div>
            {scopedAssets.filter((a) => `${a.kind} ${a.title} ${a.content ?? ''}`.toLowerCase().includes(search.toLowerCase())).length === 0
              ? <Empty icon="🗄️" title="Cofre vazio neste recorte"
                  text="Guarde aqui o brandbook, referências e os prompts que você mais usa."
                  action={<button className="button" style={{ marginTop: '1rem' }} onClick={() => setAssetModal({})}>＋ Novo ativo / prompt</button>} />
              : <div className="grid three">
                {scopedAssets
                  .filter((a) => `${a.kind} ${a.title} ${a.content ?? ''}`.toLowerCase().includes(search.toLowerCase()))
                  .map((asset) => (
                    <article className="card client-card" key={asset.id}>
                      <div className="row" style={{ justifyContent: 'space-between' }}>
                        <span className="badge">{asset.kind}</span>
                        <span className="muted small">{clientById(asset.client_id)?.name}</span>
                      </div>
                      {asset.url && /\.(png|jpe?g|webp|gif|svg)(\?|$)/i.test(asset.url)
                        ? /* eslint-disable-next-line @next/next/no-img-element */
                          <img src={asset.url} alt={asset.title} style={{ width: '100%', height: 150, objectFit: 'cover', borderRadius: 14 }} />
                        : null}
                      <strong>{asset.title}</strong>
                      {asset.content ? <p className="muted" style={{ margin: 0, whiteSpace: 'pre-wrap', lineHeight: 1.55 }}>
                        {asset.content.length > 320 ? `${asset.content.slice(0, 320)}…` : asset.content}</p> : null}
                      <div className="row">
                        {asset.content ? <button className="button secondary small"
                          onClick={() => copyText(asset.content ?? '', 'Conteúdo copiado!')}>📋 Copiar</button> : null}
                        {asset.url ? <a className="button ghost small" href={asset.url} target="_blank" rel="noreferrer">Abrir link ↗</a> : null}
                        <button className="button secondary small" onClick={() => setAssetModal({ asset })}>Editar</button>
                        <button className="button danger small" onClick={() => remove('assets', asset.id, `o ativo ${asset.title}`)}>Excluir</button>
                      </div>
                    </article>))}
              </div>}
            <p className="muted small" style={{ marginTop: '1rem' }}>
              Artes e logos entram por URL neste momento. Upload direto para o Supabase Storage é a próxima evolução — sem precisar mudar o banco atual.
            </p>
          </section>
        )}

        {view === 'metricas' && (
          <section className="reveal">
            <div className="section-head">
              <div><h2>Métricas & resumo executivo</h2>
                <p>{focusClient ? `Resultados de ${focusClient.name}` : 'Consolidado da agência'} a partir dos registros mensais reais.</p></div>
              <div className="row">
                <button className="button secondary" onClick={() => window.print()}>🖨️ Imprimir / Salvar PDF</button>
                <button className="button" onClick={() => setMetricModal({})}>＋ Registrar mês</button>
              </div>
            </div>
            {scopedMetrics.length === 0
              ? <Empty icon="📊" title="Nenhuma métrica registrada"
                  text="Registre o primeiro mês para o dashboard e o portal do cliente ganharem vida."
                  action={<button className="button" style={{ marginTop: '1rem' }} onClick={() => setMetricModal({})}>＋ Registrar mês</button>} />
              : <>
                <div className="grid metrics">
                  {[
                    ['Alcance', totals.reach], ['Engajamento', totals.engagement],
                    ['Seguidores', totals.followers], ['Leads', totals.leads],
                  ].map(([label, value]) => (
                    <article className="card kpi" key={label}><small>{label} · último mês</small>
                      <strong>{num(Number(value))}</strong>
                      <span className="muted small">{focusClient ? focusClient.name : `${latestMetricByClient.length} cliente(s) somados`}</span></article>))}
                </div>
                <div className="grid two" style={{ marginTop: '1rem' }}>
                  <article className="card">
                    <h2>📈 Evolução do alcance</h2>
                    {(() => {
                      const byMonth = new Map<string, number>();
                      scopedMetrics.forEach((m) => byMonth.set(m.month, (byMonth.get(m.month) ?? 0) + m.reach));
                      const rows = [...byMonth.entries()].sort().slice(-8);
                      const max = Math.max(1, ...rows.map(([, v]) => v));
                      return <div className="bars">{rows.map(([month, value]) => (
                        <div className="bar-row" key={month}>
                          <span style={{ textTransform: 'capitalize' }}>
                            {new Intl.DateTimeFormat('pt-BR', { month: 'short', year: '2-digit' }).format(new Date(`${month}T12:00:00`))}</span>
                          <span className="bar-track"><span className="bar-fill" style={{ display: 'block', width: `${Math.max(3, (value / max) * 100)}%` }} /></span>
                          <strong>{num(value)}</strong>
                        </div>))}</div>;
                    })()}
                  </article>
                  <article className="card">
                    <p className="eyebrow">Resumo executivo</p>
                    <h2>Leitura do período</h2>
                    <p style={{ lineHeight: 1.7 }}>
                      No mês mais recente, {focusClient ? focusClient.name : 'a agência'} alcançou{' '}
                      <strong>{num(totals.reach)}</strong> pessoas, gerou <strong>{num(totals.engagement)}</strong>{' '}
                      interações ({totals.reach ? ((totals.engagement / totals.reach) * 100).toFixed(1).replace('.', ',') : '0'}% do alcance)
                      e <strong>{num(totals.leads)}</strong> leads, com base de{' '}
                      <strong>{num(totals.followers)}</strong> seguidores. Há{' '}
                      <strong>{pendingPosts.length}</strong> conteúdo(s) aguardando aprovação e{' '}
                      <strong>{scopedPosts.filter((p) => p.status === 'Publicado').length}</strong> publicado(s) no fluxo.
                    </p>
                    <button className="button secondary small" onClick={() => copyText(
                      `Resumo executivo — ${focusClient?.name ?? 'Agência'}\nAlcance: ${num(totals.reach)} · Engajamento: ${num(totals.engagement)} · Seguidores: ${num(totals.followers)} · Leads: ${num(totals.leads)}\nConteúdos aguardando aprovação: ${pendingPosts.length}.`,
                      'Resumo executivo copiado!')}>📋 Copiar resumo</button>
                  </article>
                </div>
                <div className="table-wrap" style={{ marginTop: '1rem' }}><table>
                  <thead><tr><th>Mês</th><th>Cliente</th><th>Alcance</th><th>Engajamento</th><th>Seguidores</th><th>Cliques</th><th>Leads</th><th>Ações</th></tr></thead>
                  <tbody>{scopedMetrics.map((metric) => (
                    <tr key={metric.id}>
                      <td style={{ textTransform: 'capitalize' }}>
                        {new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(new Date(`${metric.month}T12:00:00`))}</td>
                      <td>{clientById(metric.client_id)?.name}</td>
                      <td>{num(metric.reach)}</td><td>{num(metric.engagement)}</td>
                      <td>{num(metric.followers)}</td><td>{num(metric.clicks)}</td><td>{num(metric.leads)}</td>
                      <td><div className="row">
                        <button className="button secondary small" onClick={() => setMetricModal({ metric })}>Editar</button>
                        <button className="button danger small" onClick={() => remove('metrics', metric.id, 'este registro de métricas')}>Excluir</button>
                      </div></td>
                    </tr>))}</tbody>
                </table></div>
              </>}
          </section>
        )}

        {view === 'automacoes' && (
          <section className="reveal">
            <div className="section-head">
              <div><h2>Automações Se → Então</h2>
                <p>Regras reais: quando o evento acontece no fluxo, a ação dispara e fica registrada no histórico.</p></div>
              <button className="button" onClick={() => setAutoModal({})}>＋ Nova automação</button>
            </div>
            {automations.length === 0
              ? <Empty icon="⚡" title="Nenhuma automação criada"
                  text="Exemplo: quando um post for aprovado, mover automaticamente para Agendado."
                  action={<button className="button" style={{ marginTop: '1rem' }} onClick={() => setAutoModal({})}>＋ Criar primeira automação</button>} />
              : <div className="grid two">
                {automations.map((auto) => (
                  <article className="card client-card" key={auto.id}>
                    <div className="row" style={{ justifyContent: 'space-between' }}>
                      <strong>⚡ {auto.name}</strong>
                      <span className={`badge ${auto.enabled ? 'green' : ''}`}>{auto.enabled ? 'ativa' : 'pausada'}</span>
                    </div>
                    <div className="auto-flow">
                      <div className="auto-box"><small>SE</small>
                        <strong>{AUTOMATION_TRIGGERS.find((t) => t.value === auto.trigger_event)?.label ?? auto.trigger_event}</strong>
                        <small>{auto.client_id ? clientById(auto.client_id)?.name : 'Todos os clientes'}</small></div>
                      <span className="auto-arrow">→</span>
                      <div className="auto-box"><small>ENTÃO</small>
                        <strong>{AUTOMATION_ACTIONS.find((a) => a.value === auto.action)?.label ?? auto.action}</strong></div>
                    </div>
                    <div className="row">
                      <button className="button secondary small" onClick={() => run(async () => {
                        await saveAutomation({ ...auto, enabled: !auto.enabled });
                      }, auto.enabled ? 'Automação pausada.' : 'Automação ativada.')}>
                        {auto.enabled ? '⏸ Pausar' : '▶ Ativar'}</button>
                      <button className="button secondary small" onClick={() => setAutoModal({ automation: auto })}>Editar</button>
                      <button className="button danger small" onClick={() => remove('automations', auto.id, `a automação ${auto.name}`)}>Excluir</button>
                    </div>
                  </article>))}
              </div>}
            <div className="section-head"><div><h2>Histórico de disparos</h2>
              <p>Automações executadas e alertas gerados no painel.</p></div></div>
            {activity.filter((a) => a.event.startsWith('automation')).length === 0
              ? <p className="muted">Nenhum disparo ainda. Mude um post de etapa ou aprove um conteúdo para ver a regra agir.</p>
              : <ul className="list">{activity.filter((a) => a.event.startsWith('automation')).slice(0, 10).map((item) => (
                  <li key={item.id}><span className="activity-dot" />
                    <div className="grow"><strong>{item.detail}</strong>
                      <small>{formatDate(item.created_at)}</small></div>
                    <span className="badge">{item.event === 'automation_alert' ? '⚡ alerta' : '⚡ executada'}</span></li>))}
                </ul>}
          </section>
        )}
      </main>

      <nav className="bottom-nav" aria-label="Módulos">
        {NAV.map(([value, icon, label]) => (
          <button key={value} className={view === value ? 'active' : ''} onClick={() => setView(value)}>
            <span className="ico">{icon}</span>{{dashboard:'Início',crm:'CRM',planejamento:'Plano',aprovacoes:'Aprovar',cofre:'Cofre',metricas:'Métricas',automacoes:'Auto'}[value]}
          </button>))}
      </nav>

      {clientModal && (() => {
        const client = clientModal.client;
        const meta: ClientMeta = client ? parseClientMeta(client.notes) : { onboarding: DEFAULT_ONBOARDING };
        return (
          <Modal title={client ? `Editar ${client.name}` : 'Novo cliente / lead'}
            subtitle="CRM, contato, briefing e brandbook — tudo salvo no Supabase."
            onClose={() => setClientModal(null)}>
            <form className="form" onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const get = (k: string) => String(f.get(k) ?? '').trim();
              run(async () => {
                const saved = await saveClient({
                  id: client?.id, name: get('name'), handle: get('handle'), niche: get('niche'),
                  stage: get('stage') as Client['stage'], color: get('color') || '#11114e',
                  tone_of_voice: get('tone'), persona: get('persona'),
                  notes: serializeClientMeta({
                    ...meta, contact: get('contact'), whatsapp: get('whatsapp'), email: get('email'),
                    objectives: get('objectives'), audience: get('audience'), briefing: get('briefing'),
                    brandColors: get('brandColors'), brandFonts: get('brandFonts'),
                    logoUrl: get('logoUrl'), references: get('references'), notesText: get('notesText'),
                    onboarding: meta.onboarding?.length ? meta.onboarding : DEFAULT_ONBOARDING,
                  }),
                });
                if (!client) {
                  await logActivity('client_created', `Cliente ${saved.name} criado`, saved.id);
                  const fired = await runAutomations(automations, 'client_created',
                    { clientId: saved.id, detail: `Cliente ${saved.name} criado` });
                  if (fired.length) return `Cliente criado. ⚡ Automação: ${fired.join(', ')}.`;
                }
                return client ? 'Cliente atualizado.' : 'Cliente criado.';
              }).then(() => setClientModal(null));
            }}>
              <div className="row">
                <label>Nome *<input name="name" required defaultValue={client?.name ?? ''} placeholder="Ex.: Clínica Aurora" /></label>
                <label>@ do perfil<input name="handle" defaultValue={client?.handle ?? ''} placeholder="@perfil" /></label>
              </div>
              <div className="row">
                <label>Nicho<input name="niche" defaultValue={client?.niche ?? ''} placeholder="Ex.: Estética" /></label>
                <label>Etapa do CRM<select name="stage" defaultValue={client?.stage ?? 'Lead'}>
                  {CLIENT_STAGES.map((s) => <option key={s}>{s}</option>)}</select></label>
                <label style={{ flex: '0 0 110px' }}>Cor<input name="color" type="color" defaultValue={client?.color ?? '#11114e'} /></label>
              </div>
              <div className="row">
                <label>Contato<input name="contact" defaultValue={meta.contact ?? ''} placeholder="Nome de quem aprova" /></label>
                <label>WhatsApp<input name="whatsapp" defaultValue={meta.whatsapp ?? ''} placeholder="(67) 99999-9999" /></label>
                <label>E-mail<input name="email" type="email" defaultValue={meta.email ?? ''} /></label>
              </div>
              <label>Objetivos<textarea name="objectives" rows={2} defaultValue={meta.objectives ?? ''} placeholder="O que esse cliente quer conquistar?" /></label>
              <div className="row">
                <label>Público-alvo<input name="audience" defaultValue={meta.audience ?? ''} /></label>
                <label>Persona<input name="persona" defaultValue={client?.persona ?? ''} /></label>
                <label>Tom de voz<input name="tone" defaultValue={client?.tone_of_voice ?? ''} placeholder="Ex.: acolhedor e direto" /></label>
              </div>
              <label>Briefing<textarea name="briefing" rows={4} defaultValue={meta.briefing ?? ''}
                placeholder="Serviços, diferenciais, restrições, datas importantes…" /></label>
              <div className="row">
                <label>Cores da marca<input name="brandColors" defaultValue={meta.brandColors ?? ''} placeholder="#11114e, dourado…" /></label>
                <label>Fontes<input name="brandFonts" defaultValue={meta.brandFonts ?? ''} placeholder="Manrope / Inter" /></label>
              </div>
              <div className="row">
                <label>Logo (URL)<input name="logoUrl" type="url" defaultValue={meta.logoUrl ?? ''} placeholder="https://…" /></label>
                <label>Referências<input name="references" defaultValue={meta.references ?? ''} placeholder="Perfis e links de inspiração" /></label>
              </div>
              <label>Observações<textarea name="notesText" rows={2} defaultValue={meta.notesText ?? ''} /></label>
              <div className="actions">
                <button className="button" disabled={busy}>{busy ? 'Salvando…' : client ? 'Salvar cliente' : 'Criar cliente'}</button>
                <button type="button" className="button secondary" onClick={() => setClientModal(null)}>Cancelar</button>
              </div>
            </form>
          </Modal>
        );
      })()}

      {postModal && (() => {
        const post = postModal.post;
        return (
          <Modal title={post ? 'Editar post' : 'Novo post'}
            subtitle="Editor completo: formato, rede, data, legenda, hashtags, CTA e arte."
            onClose={() => setPostModal(null)}>
            <form className="form" onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const get = (k: string) => String(f.get(k) ?? '').trim();
              run(async () => {
                const scheduled = get('scheduledAt');
                const saved = await savePost({
                  id: post?.id, client_id: get('clientId'), title: get('title'),
                  network: get('network'), format: get('format'),
                  status: get('status') as PostStatus,
                  scheduled_at: scheduled ? new Date(scheduled).toISOString() : null,
                  caption: get('caption'), hashtags: get('hashtags'), cta: get('cta'),
                  media_url: get('mediaUrl'),
                  checklist: get('checklist').split('\n').map((s) => s.trim()).filter(Boolean),
                });
                if (!post) {
                  await logActivity('post_created', `Post “${saved.title}” criado`, saved.client_id, saved.id);
                  const fired = await runAutomations(automations, 'post_created',
                    { clientId: saved.client_id, post: saved, detail: `Post “${saved.title}” criado` });
                  if (fired.length) return `Post criado. ⚡ Automação: ${fired.join(', ')}.`;
                }
                return post ? 'Post atualizado.' : 'Post criado.';
              }).then(() => setPostModal(null));
            }}>
              <div className="row">
                <label>Cliente *<select name="clientId" required defaultValue={post?.client_id ?? focusClient?.id ?? clients[0]?.id ?? ''}>
                  <option value="">Selecione</option>
                  {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
                <label>Status<select name="status" defaultValue={post?.status ?? 'Ideia'}>
                  {POST_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></label>
              </div>
              <label>Título *<input name="title" required defaultValue={post?.title ?? ''} placeholder="Ex.: Carrossel — 5 erros que travam seu alcance" /></label>
              <div className="row">
                <label>Rede<select name="network" defaultValue={post?.network ?? 'Instagram'}>
                  {NETWORKS.map((n) => <option key={n}>{n}</option>)}</select></label>
                <label>Formato<select name="format" defaultValue={post?.format ?? 'Carrossel'}>
                  {FORMATS.map((n) => <option key={n}>{n}</option>)}</select></label>
                <label>Data e hora<input name="scheduledAt" type="datetime-local"
                  defaultValue={post ? toLocalInput(post.scheduled_at) : postModal.date ?? ''} /></label>
              </div>
              <label>Legenda / roteiro<textarea name="caption" rows={5} defaultValue={post?.caption ?? ''}
                placeholder="Texto completo que o cliente vai aprovar…" /></label>
              <div className="row">
                <label>Hashtags<input name="hashtags" defaultValue={post?.hashtags ?? ''} placeholder="#marketing #conteudo" /></label>
                <label>CTA<input name="cta" defaultValue={post?.cta ?? ''} placeholder="Ex.: Chame no WhatsApp" /></label>
              </div>
              <label>Arte (URL da imagem)<input name="mediaUrl" type="url" defaultValue={post?.media_url ?? ''}
                placeholder="https://… (Drive, Canva exportado, etc.)" /></label>
              <label>Checklist de produção (um item por linha)
                <textarea name="checklist" rows={3} defaultValue={(post?.checklist ?? []).join('\n')}
                  placeholder={'Arte revisada\nLegenda revisada\nLink testado'} /></label>
              <div className="actions">
                <button className="button" disabled={busy}>{busy ? 'Salvando…' : post ? 'Salvar post' : 'Criar post'}</button>
                <button type="button" className="button secondary" onClick={() => setPostModal(null)}>Cancelar</button>
                {post ? <button type="button" className="button danger" onClick={() => {
                  setPostModal(null); remove('posts', post.id, `o post ${post.title}`);
                }}>Excluir</button> : null}
              </div>
            </form>
          </Modal>
        );
      })()}

      {assetModal && (() => {
        const asset = assetModal.asset;
        return (
          <Modal title={asset ? 'Editar ativo' : 'Novo ativo / prompt'} onClose={() => setAssetModal(null)}>
            <form className="form" onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const get = (k: string) => String(f.get(k) ?? '').trim();
              run(async () => {
                await saveAsset({ id: asset?.id, client_id: get('clientId'), kind: get('kind'),
                  title: get('title'), content: get('content'), url: get('url') });
                return asset ? 'Ativo atualizado.' : 'Ativo salvo no cofre.';
              }).then(() => setAssetModal(null));
            }}>
              <div className="row">
                <label>Cliente *<select name="clientId" required defaultValue={asset?.client_id ?? focusClient?.id ?? clients[0]?.id ?? ''}>
                  <option value="">Selecione</option>
                  {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
                <label>Tipo<select name="kind" defaultValue={asset?.kind ?? 'Prompt de IA'}>
                  {['Prompt de IA', 'Brandbook', 'Logo', 'Referência', 'Arte', 'Documento', 'Roteiro'].map((k) => <option key={k}>{k}</option>)}
                </select></label>
              </div>
              <label>Título *<input name="title" required defaultValue={asset?.title ?? ''} /></label>
              <label>Conteúdo / prompt<textarea name="content" rows={6} defaultValue={asset?.content ?? ''}
                placeholder="Cole o prompt, as regras da marca, o texto de referência…" /></label>
              <label>URL<input name="url" type="url" defaultValue={asset?.url ?? ''} placeholder="https://…" /></label>
              <div className="actions">
                <button className="button" disabled={busy}>{busy ? 'Salvando…' : 'Salvar no cofre'}</button>
                <button type="button" className="button secondary" onClick={() => setAssetModal(null)}>Cancelar</button>
              </div>
            </form>
          </Modal>
        );
      })()}

      {metricModal && (() => {
        const metric = metricModal.metric;
        const now = new Date();
        const defaultMonth = metric?.month?.slice(0, 7)
          ?? `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        return (
          <Modal title={metric ? 'Editar métricas' : 'Registrar métricas do mês'}
            subtitle="Um registro por cliente/mês — salvar de novo atualiza o mesmo mês."
            onClose={() => setMetricModal(null)}>
            <form className="form" onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const get = (k: string) => String(f.get(k) ?? '').trim();
              const n = (k: string) => Math.max(0, Number(get(k)) || 0);
              run(async () => {
                const saved = await saveMetricRow({
                  id: metric?.id, client_id: get('clientId'), month: `${get('month')}-01`,
                  reach: n('reach'), engagement: n('engagement'), followers: n('followers'),
                  clicks: n('clicks'), leads: n('leads'),
                });
                await logActivity('metric_saved', `Métricas de ${get('month')} salvas`, saved.client_id);
                const fired = await runAutomations(automations, 'metric_saved',
                  { clientId: saved.client_id, detail: `Métricas de ${get('month')} salvas` });
                return fired.length ? `Métricas salvas. ⚡ Automação: ${fired.join(', ')}.` : 'Métricas salvas.';
              }).then(() => setMetricModal(null));
            }}>
              <div className="row">
                <label>Cliente *<select name="clientId" required defaultValue={metric?.client_id ?? focusClient?.id ?? clients[0]?.id ?? ''}>
                  <option value="">Selecione</option>
                  {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
                <label>Mês *<input name="month" type="month" required defaultValue={defaultMonth} /></label>
              </div>
              <div className="row">
                {([['reach', 'Alcance'], ['engagement', 'Engajamento'], ['followers', 'Seguidores']] as const).map(([name, label]) => (
                  <label key={name}>{label}<input name={name} type="number" min="0" defaultValue={metric?.[name] ?? 0} /></label>))}
              </div>
              <div className="row">
                {([['clicks', 'Cliques'], ['leads', 'Leads']] as const).map(([name, label]) => (
                  <label key={name}>{label}<input name={name} type="number" min="0" defaultValue={metric?.[name] ?? 0} /></label>))}
              </div>
              <div className="actions">
                <button className="button" disabled={busy}>{busy ? 'Salvando…' : 'Salvar métricas'}</button>
                <button type="button" className="button secondary" onClick={() => setMetricModal(null)}>Cancelar</button>
              </div>
            </form>
          </Modal>
        );
      })()}

      {autoModal && (() => {
        const auto = autoModal.automation;
        return (
          <Modal title={auto ? 'Editar automação' : 'Nova automação Se → Então'}
            subtitle="A regra dispara de verdade quando o evento acontece no fluxo."
            onClose={() => setAutoModal(null)}>
            <form className="form" onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const get = (k: string) => String(f.get(k) ?? '').trim();
              run(async () => {
                await saveAutomation({
                  id: auto?.id, name: get('name'), trigger_event: get('trigger'),
                  action: get('action'), client_id: get('clientId') || null,
                  enabled: f.get('enabled') === 'on',
                });
                return auto ? 'Automação atualizada.' : 'Automação criada e ativa.';
              }).then(() => setAutoModal(null));
            }}>
              <label>Nome da regra *<input name="name" required defaultValue={auto?.name ?? ''}
                placeholder="Ex.: Aprovado vira agendado" /></label>
              <label>SE acontecer…<select name="trigger" defaultValue={auto?.trigger_event ?? 'post_approved'}>
                {AUTOMATION_TRIGGERS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select></label>
              <label>ENTÃO faça…<select name="action" defaultValue={auto?.action ?? 'schedule_approved'}>
                {AUTOMATION_ACTIONS.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}</select></label>
              <label>Vale para<select name="clientId" defaultValue={auto?.client_id ?? ''}>
                <option value="">Todos os clientes</option>
                {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
              <label className="checkline">
                <input name="enabled" type="checkbox" defaultChecked={auto?.enabled ?? true} />
                <span>Automação ativa</span>
              </label>
              <div className="actions">
                <button className="button" disabled={busy}>{busy ? 'Salvando…' : 'Salvar automação'}</button>
                <button type="button" className="button secondary" onClick={() => setAutoModal(null)}>Cancelar</button>
              </div>
            </form>
          </Modal>
        );
      })()}

      {linkModal && (() => {
        const { client, url } = linkModal;
        const whatsappMessage = `Olá, ${client.name}! ✨\n\nSeus conteúdos estão prontos para aprovação. É só abrir este link no celular — sem senha:\n\n${url}\n\nLá você aprova com um toque ou pede ajuste comentando na arte. Qualquer dúvida, me chama aqui!`;
        return (
          <Modal title="🔗 Link de Aprovação (WhatsApp)"
            subtitle={`Link novo de ${client.name} — o anterior foi revogado. Vale por 30 dias.`}
            onClose={() => setLinkModal(null)}>
            <div className="form">
              <div className="link-box"><span className="grow">{url}</span></div>
              <div className="row">
                <button className="button small" onClick={() => copyText(url, 'Link copiado!')}>📋 Copiar link</button>
                <a className="button secondary small" href={url} target="_blank" rel="noreferrer">👀 Abrir como cliente</a>
                <button className="button secondary small" disabled={busy} onClick={() => openLinkModal(client)}>↻ Regenerar</button>
              </div>
              <label>Mensagem pronta para WhatsApp
                <textarea className="copybox" readOnly value={whatsappMessage} /></label>
              <button className="button" onClick={() => copyText(whatsappMessage, 'Mensagem pronta copiada! É só colar no WhatsApp.')}>
                💬 Copiar mensagem pronta para WhatsApp</button>
              <label>Texto de aprovação (posts pendentes)
                <textarea className="copybox" readOnly value={approvalText(client)} /></label>
              <button className="button secondary" onClick={() => copyText(approvalText(client), 'Texto de aprovação copiado!')}>
                📋 Copiar Texto de Aprovação para WhatsApp</button>
              <p className="muted small" style={{ margin: 0 }}>
                Trate o link como a senha do cliente: envie só para ele. Gerar um novo revoga este na hora.
              </p>
            </div>
          </Modal>
        );
      })()}

      {previewPost && (
        <Modal title="Preview do post" subtitle="Como o cliente enxerga no portal."
          onClose={() => setPreviewPost(null)}>
          <PostPreview post={previewPost}
            clientName={clientById(previewPost.client_id)?.name ?? 'Cliente'}
            handle={clientById(previewPost.client_id)?.handle}
            color={clientById(previewPost.client_id)?.color ?? '#11114e'} />
          <div className="actions" style={{ marginTop: '1rem' }}>
            <button className="button" onClick={() => { setPostModal({ post: previewPost }); setPreviewPost(null); }}>Editar post</button>
            <button className="button secondary" onClick={() => setPreviewPost(null)}>Fechar</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
