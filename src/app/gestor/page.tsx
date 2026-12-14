'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { currentUser, signOut } from '@/services/auth';
import { createClient, listClients } from '@/services/clients';
import { createPost, listPosts, updatePostStatus } from '@/services/posts';
import { generateApprovalLink } from '@/services/approvals';
import { createAsset, listAssets } from '@/services/assets';
import { listMetrics, saveMetric } from '@/services/metrics';
import { POST_STATUSES, type Asset, type Client, type Metric, type Post, type PostStatus } from '@/types/domain';
import { formatDate } from '@/components/PostPreview';

export default function GestorPage() {
  const [ready, setReady] = useState(false);
  const [logged, setLogged] = useState(false);
  const [clients, setClients] = useState<Client[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [metrics, setMetrics] = useState<Metric[]>([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [clientForm, setClientForm] = useState({ name: '', handle: '', niche: '', color: '#11114e' });
  const [postForm, setPostForm] = useState({
    clientId: '', title: '', network: 'Instagram', format: 'Carrossel',
    status: 'Aguardando Aprovação' as PostStatus, scheduledAt: '', caption: '',
  });
  const [assetForm, setAssetForm] = useState({ clientId: '', kind: 'Prompt de IA', title: '', content: '', url: '' });
  const [metricForm, setMetricForm] = useState({
    clientId: '', month: new Date().toISOString().slice(0, 7),
    reach: 0, engagement: 0, followers: 0, clicks: 0, leads: 0,
  });

  const load = useCallback(async () => {
    const [c, p, a, m] = await Promise.all([listClients(), listPosts(), listAssets(), listMetrics()]);
    setClients(c); setPosts(p); setAssets(a); setMetrics(m);
    if (c[0]) {
      setPostForm((f) => ({ ...f, clientId: f.clientId || c[0].id }));
      setAssetForm((f) => ({ ...f, clientId: f.clientId || c[0].id }));
      setMetricForm((f) => ({ ...f, clientId: f.clientId || c[0].id }));
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const user = await currentUser();
        setLogged(Boolean(user));
        if (user) await load();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erro ao carregar.');
      } finally { setReady(true); }
    })();
  }, [load]);

  async function run(action: () => Promise<void>, ok: string) {
    setError(''); setMessage('');
    try { await action(); await load(); setMessage(ok); }
    catch (err) { setError(err instanceof Error ? err.message : 'Algo deu errado.'); }
  }

  if (!ready) return <main className="shell"><p>Carregando…</p></main>;
  if (!logged) return (
    <main className="shell narrow">
      <h1>Área do gestor</h1>
      <p className="muted">Faça login para gerenciar clientes, posts e links de aprovação.</p>
      <Link className="button" href="/login">Entrar</Link>
    </main>
  );

  const clientName = (id: string) => clients.find((c) => c.id === id)?.name ?? 'Cliente';

  return (
    <main className="shell">
      <header className="topbar">
        <div><p className="eyebrow">Ecossistema Social Media</p><h1>Gestor</h1></div>
        <button className="button secondary" onClick={() => run(async () => {
          await signOut(); setLogged(false);
        }, 'Você saiu.')}>Sair</button>
      </header>
      {message ? <p className="success">{message}</p> : null}
      {error ? <p className="error">{error}</p> : null}

      <section className="grid two">
        <form className="card form" onSubmit={(e) => { e.preventDefault(); run(async () => {
          await createClient(clientForm); setClientForm({ name: '', handle: '', niche: '', color: '#11114e' });
        }, 'Cliente criado.'); }}>
          <h2>Novo cliente</h2>
          <label>Nome<input required value={clientForm.name} onChange={(e) => setClientForm({ ...clientForm, name: e.target.value })} /></label>
          <label>@ do perfil<input value={clientForm.handle} onChange={(e) => setClientForm({ ...clientForm, handle: e.target.value })} /></label>
          <label>Nicho<input value={clientForm.niche} onChange={(e) => setClientForm({ ...clientForm, niche: e.target.value })} /></label>
          <label>Cor<input type="color" value={clientForm.color} onChange={(e) => setClientForm({ ...clientForm, color: e.target.value })} /></label>
          <button className="button">Criar cliente</button>
        </form>

        <form className="card form" onSubmit={(e) => { e.preventDefault(); run(async () => {
          await createPost(postForm); setPostForm({ ...postForm, title: '', caption: '' });
        }, 'Post criado.'); }}>
          <h2>Novo post</h2>
          <label>Cliente<select required value={postForm.clientId} onChange={(e) => setPostForm({ ...postForm, clientId: e.target.value })}>
            <option value="">Selecione</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select></label>
          <label>Título<input required value={postForm.title} onChange={(e) => setPostForm({ ...postForm, title: e.target.value })} /></label>
          <div className="row">
            <label>Rede<select value={postForm.network} onChange={(e) => setPostForm({ ...postForm, network: e.target.value })}>
              {['Instagram', 'TikTok', 'LinkedIn', 'YouTube'].map((n) => <option key={n}>{n}</option>)}
            </select></label>
            <label>Formato<select value={postForm.format} onChange={(e) => setPostForm({ ...postForm, format: e.target.value })}>
              {['Post', 'Carrossel', 'Reels', 'Stories', 'Vídeo'].map((n) => <option key={n}>{n}</option>)}
            </select></label>
          </div>
          <label>Status<select value={postForm.status} onChange={(e) => setPostForm({ ...postForm, status: e.target.value as PostStatus })}>
            {POST_STATUSES.map((s) => <option key={s}>{s}</option>)}
          </select></label>
          <label>Data e hora<input type="datetime-local" value={postForm.scheduledAt} onChange={(e) => setPostForm({ ...postForm, scheduledAt: e.target.value })} /></label>
          <label>Legenda<textarea rows={4} value={postForm.caption} onChange={(e) => setPostForm({ ...postForm, caption: e.target.value })} /></label>
          <button className="button">Criar post</button>
        </form>
      </section>

      <section className="card">
        <h2>Clientes e Link Mágico</h2>
        {clients.length === 0 ? <p className="muted">Nenhum cliente ainda. Crie o primeiro acima.</p> : (
          <ul className="list">
            {clients.map((client) => (
              <li key={client.id}>
                <span className="avatar" style={{ background: client.color }}>{client.name.slice(0, 1)}</span>
                <div className="grow"><strong>{client.name}</strong><small>{client.handle || ''} {client.niche ? `· ${client.niche}` : ''}</small></div>
                <button className="button small" onClick={() => run(async () => {
                  const url = await generateApprovalLink(client.id);
                  await navigator.clipboard.writeText(url);
                }, `Link de ${client.name} gerado e copiado. O link anterior foi revogado.`)}>Gerar Link de Aprovação (WhatsApp)</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2>Posts</h2>
        {posts.length === 0 ? <p className="muted">Nenhum post ainda.</p> : (
          <ul className="list">
            {posts.map((post) => (
              <li key={post.id}>
                <div className="grow">
                  <strong>{post.title}</strong>
                  <small>{clientName(post.client_id)} · {post.network} · {post.format} · {formatDate(post.scheduled_at)}</small>
                </div>
                <select aria-label={`Status de ${post.title}`} value={post.status}
                  onChange={(e) => run(() => updatePostStatus(post.id, e.target.value as PostStatus), 'Status atualizado.')}>
                  {POST_STATUSES.map((s) => <option key={s}>{s}</option>)}
                </select>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="grid two">
        <form className="card form" onSubmit={(e) => { e.preventDefault(); run(async () => {
          await createAsset(assetForm); setAssetForm({ ...assetForm, title: '', content: '', url: '' });
        }, 'Ativo salvo.'); }}>
          <h2>Novo ativo / prompt</h2>
          <label>Cliente<select required value={assetForm.clientId} onChange={(e) => setAssetForm({ ...assetForm, clientId: e.target.value })}>
            <option value="">Selecione</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select></label>
          <label>Tipo<input value={assetForm.kind} onChange={(e) => setAssetForm({ ...assetForm, kind: e.target.value })} /></label>
          <label>Título<input required value={assetForm.title} onChange={(e) => setAssetForm({ ...assetForm, title: e.target.value })} /></label>
          <label>Conteúdo<textarea rows={3} value={assetForm.content} onChange={(e) => setAssetForm({ ...assetForm, content: e.target.value })} /></label>
          <label>URL<input value={assetForm.url} onChange={(e) => setAssetForm({ ...assetForm, url: e.target.value })} /></label>
          <button className="button">Salvar ativo</button>
          <p className="muted">{assets.length} ativo(s) cadastrado(s).</p>
        </form>

        <form className="card form" onSubmit={(e) => { e.preventDefault(); run(async () => {
          await saveMetric({ ...metricForm, month: `${metricForm.month}-01` });
        }, 'Métricas salvas.'); }}>
          <h2>Métricas do mês</h2>
          <label>Cliente<select required value={metricForm.clientId} onChange={(e) => setMetricForm({ ...metricForm, clientId: e.target.value })}>
            <option value="">Selecione</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select></label>
          <label>Mês<input type="month" required value={metricForm.month} onChange={(e) => setMetricForm({ ...metricForm, month: e.target.value })} /></label>
          {(['reach', 'engagement', 'followers', 'clicks', 'leads'] as const).map((field) => (
            <label key={field}>{({ reach: 'Alcance', engagement: 'Engajamento', followers: 'Seguidores', clicks: 'Cliques', leads: 'Leads' })[field]}
              <input type="number" min="0" value={metricForm[field]}
                onChange={(e) => setMetricForm({ ...metricForm, [field]: Number(e.target.value) })} />
            </label>
          ))}
          <button className="button">Salvar métricas</button>
          <p className="muted">{metrics.length} registro(s) mensal(is).</p>
        </form>
      </section>
    </main>
  );
}
