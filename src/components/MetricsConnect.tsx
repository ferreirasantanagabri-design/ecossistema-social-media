'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Icon from '@/components/icons';
import { SelectControl } from '@/components/controls';
import { getSupabaseBrowser } from '@/lib/supabase/browser';
import { networkIcon } from '@/lib/networks';
import type { Client } from '@/types/domain';

/**
 * Métricas sincronizadas (Meta): Conectar contas + dashboard.
 * Número que a API não entregou aparece como "não veio da Meta" —
 * nunca inventado. TikTok/YouTube/LinkedIn são fase própria (OAuth
 * de cada rede), declarada na tela sem fingir que já sincroniza.
 */

interface Connection {
  id: string; asset_type: 'instagram' | 'facebook_page'; asset_id: string;
  asset_name: string; asset_handle: string | null; client_id: string | null;
  status: string; last_sync_at: string | null; last_error: string | null;
}
interface Snapshot {
  id: string; connection_id: string; client_id: string | null;
  snapshot_date: string; followers: number | null; following: number | null;
  posts_count: number | null; reach: number | null; views: number | null;
  engagement: number | null; unavailable: string[]; captured_at: string;
}
interface SyncedPostRow {
  id: string; connection_id: string; caption: string | null;
  permalink: string | null; media_type: string | null;
  thumbnail_url: string | null; published_at: string | null;
  likes: number | null; comments: number | null; shares: number | null;
}
interface StatusPayload {
  ok: boolean; configured: boolean; missing: string[];
  redirectUri: string | null; configIdPresent?: boolean; sqlPending: boolean;
  connections: Connection[]; snapshots: Snapshot[]; posts: SyncedPostRow[];
}

const num = (v: number) => new Intl.NumberFormat('pt-BR').format(v);
const NETWORKS = [
  { value: 'all', label: 'Todas as redes' },
  { value: 'instagram', label: 'Instagram' },
  { value: 'facebook_page', label: 'Facebook' },
];
const METRIC_LABELS: Record<string, string> = {
  reach: 'Alcance', views: 'Visualizações', total_interactions: 'Interações',
  page_total_media_view_unique: 'Alcance', page_media_view: 'Visualizações',
  page_views_total: 'Visualizações da Página', page_post_engagements: 'Engajamento',
  page_impressions_unique: 'Alcance', page_impressions: 'Visualizações',
  'posts recentes': 'Posts recentes',
};
/** Frase curta pra tela; o erro cru fica só no title do item. */
function summarizeUnavailable(item: string): string {
  const clean = item.split(' — detalhe:')[0];
  const label = METRIC_LABELS[clean.split(':')[0]?.trim() ?? ''];
  if (label) return `${label}: a Meta não entregou nesta conta`;
  if (/não entregou nesta conta/.test(clean)) return clean;
  return clean.length > 90 ? `${clean.slice(0, 90)}…` : clean;
}
const PERIODS = [
  { value: '7', label: '7 dias' },
  { value: '28', label: '28 dias' },
  { value: '90', label: '90 dias' },
];

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await getSupabaseBrowser().auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function callApi(path: string, init?: RequestInit): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await fetch(path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(await authHeaders()), ...(init?.headers ?? {}) },
  });
  const body = await res.json().catch(() => ({})) as Record<string, unknown>;
  return { status: res.status, body };
}

export default function MetricsConnect({ clients, focusClientId, notify, fail, onSynced }: {
  clients: Client[];
  focusClientId: string;
  notify: (text: string) => void;
  fail: (text: string) => void;
  onSynced: () => void;
}) {
  const [tab, setTab] = useState<'dashboard' | 'conectar'>('dashboard');
  const [status, setStatus] = useState<StatusPayload | null>(null);
  const [busy, setBusy] = useState('');
  const [period, setPeriod] = useState('28');
  const [network, setNetwork] = useState('all');
  // Erro da volta do OAuth fica visível na tela (não só no toast).
  const [metaError, setMetaError] = useState('');
  const autoSyncDone = useRef(false);

  const refresh = useCallback(async (): Promise<StatusPayload | null> => {
    const { body } = await callApi('/api/metrics/meta/status');
    if (body.ok) {
      const payload = body as unknown as StatusPayload;
      setStatus(payload);
      return payload;
    }
    return null;
  }, []);

  const sync = useCallback(async (silent = false) => {
    setBusy('sync');
    try {
      const { body } = await callApi('/api/metrics/meta/sync', { method: 'POST', body: '{}' });
      const results = (body.results ?? []) as Array<{ ok: boolean; assetName: string; message?: string }>;
      await refresh();
      onSynced();
      if (!silent) {
        const okCount = results.filter((r) => r.ok).length;
        if (okCount > 0) notify(`Sincronizado com a Meta: ${okCount} conta(s) atualizada(s).`);
        const failed = results.filter((r) => !r.ok);
        if (failed.length) fail(failed.map((r) => `${r.assetName}: ${r.message ?? 'falhou'}`).join(' · '));
        if (!results.length && typeof body.message === 'string') fail(body.message);
      }
    } finally { setBusy(''); }
  }, [refresh, notify, fail, onSynced]);

  // Volta do OAuth: conclui a conexão pendente e já sincroniza.
  useEffect(() => {
    (async () => {
      const params = new URLSearchParams(window.location.search);
      // Erro guardado pelo callback em sessionStorage (sobrevive a
      // remontagem/StrictMode; leitura única — a chave sai na hora,
      // então não duplica) + parâmetro da URL como reserva.
      let storedError = '';
      try {
        storedError = sessionStorage.getItem('ecossistema-meta-error') ?? '';
        if (storedError) sessionStorage.removeItem('ecossistema-meta-error');
      } catch { /* sem storage */ }
      const returnedError = storedError || params.get('meta_error');
      if (returnedError) {
        setMetaError(returnedError);
        setTab('conectar');
      }
      // Limpa os parâmetros da volta do OAuth sem apagar a mensagem.
      if (params.has('meta_error') || params.has('meta_connected')) {
        params.delete('meta_error');
        params.delete('meta_connected');
        const query = params.toString();
        window.history.replaceState(
          null, '', `${window.location.pathname}${query ? `?${query}` : ''}`,
        );
      }
      let pending: string | null = null;
      try { pending = sessionStorage.getItem('ecossistema-meta-pending'); } catch { /* sem storage */ }
      if (pending) {
        try { sessionStorage.removeItem('ecossistema-meta-pending'); } catch { /* ok */ }
        setBusy('complete');
        const { body } = await callApi('/api/metrics/meta/complete', {
          method: 'POST', body: JSON.stringify({ blob: pending }),
        });
        setBusy('');
        if (body.ok && Number(body.saved ?? 0) > 0) {
          setMetaError('');
          notify(`Meta conectada: ${body.saved} ativo(s) autorizado(s). Vincule cada um ao cliente e sincronize.`);
          setTab('conectar');
        } else if (body.ok) {
          setMetaError(
            'A autorização voltou da Meta, mas nenhuma conta foi salva. '
            + 'Clique em Conectar Meta de novo e confira se Página/Instagram '
            + 'foram selecionados no menuzinho da Meta.',
          );
          setTab('conectar');
        } else if (typeof body.message === 'string') {
          setMetaError(body.message);
          setTab('conectar');
        }
      }
      const payload = await refresh();
      if (payload && payload.connections.length === 0) setTab('conectar');
      // Automático ao abrir: se a última sincronização tem +10 min, atualiza.
      if (payload && payload.connections.length > 0 && !autoSyncDone.current) {
        autoSyncDone.current = true;
        const last = Math.max(0, ...payload.connections.map(
          (c) => (c.last_sync_at ? new Date(c.last_sync_at).getTime() : 0),
        ));
        if (Date.now() - last > 10 * 60 * 1000) void sync(true);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Automático com a tela aberta: a cada 15 minutos.
  useEffect(() => {
    const timer = setInterval(() => { void sync(true); }, 15 * 60 * 1000);
    return () => clearInterval(timer);
  }, [sync]);

  async function connect() {
    setBusy('connect');
    try {
      const { body } = await callApi('/api/metrics/meta/start', { method: 'POST', body: '{}' });
      if (body.ok && typeof body.url === 'string') {
        window.location.href = body.url;
        return;
      }
      fail(typeof body.message === 'string' ? body.message : 'Não consegui iniciar a conexão com a Meta.');
    } finally { setBusy(''); }
  }

  async function link(connectionId: string, clientId: string) {
    setBusy(connectionId);
    try {
      const { body } = await callApi('/api/metrics/meta/link', {
        method: 'POST',
        body: JSON.stringify({ connectionId, clientId: clientId || null }),
      });
      if (body.ok) {
        notify(clientId ? 'Ativo vinculado ao cliente. Sincronizando…' : 'Vínculo removido.');
        await refresh();
        if (clientId) await sync(true);
        onSynced();
      } else if (typeof body.message === 'string') fail(body.message);
    } finally { setBusy(''); }
  }

  async function disconnect(connection: Connection) {
    if (!window.confirm(`Desconectar ${connection.asset_name}? Os snapshots gravados desta conta serão apagados.`)) return;
    setBusy(connection.id);
    try {
      const { body } = await callApi('/api/metrics/meta/link', {
        method: 'POST',
        body: JSON.stringify({ connectionId: connection.id, disconnect: true }),
      });
      if (body.ok) { notify('Conta desconectada.'); await refresh(); }
      else if (typeof body.message === 'string') fail(body.message);
    } finally { setBusy(''); }
  }

  // Recorte único do dashboard: Cliente em foco × rede. KPIs, gráfico,
  // cards por conta e posts leem todos daqui.
  const scopedConnections = useMemo(
    () => (status?.connections ?? []).filter(
      (c) => (focusClientId === 'all' || c.client_id === focusClientId)
        && (network === 'all' || c.asset_type === network),
    ),
    [status, focusClientId, network],
  );
  const scopedIds = useMemo(() => new Set(scopedConnections.map((c) => c.id)), [scopedConnections]);

  const dashboard = useMemo(() => {
    const days = Number(period);
    const cutoff = new Date(Date.now() - days * 24 * 3600 * 1000).toISOString().slice(0, 10);
    const snaps = (status?.snapshots ?? []).filter(
      (s) => scopedIds.has(s.connection_id) && s.snapshot_date >= cutoff,
    );
    const sum = (field: 'reach' | 'views' | 'engagement') => {
      const values = snaps.map((s) => s[field]).filter((v): v is number => v !== null);
      return values.length ? values.reduce((a, b) => a + b, 0) : null;
    };
    // Seguidores: leitura mais recente por conta; variação líquida contra
    // a leitura mais antiga do período (nunca bruto inventado).
    let followers: number | null = null;
    let followersDelta: number | null = null;
    for (const conn of scopedConnections) {
      const readings = (status?.snapshots ?? [])
        .filter((s) => s.connection_id === conn.id && s.followers !== null)
        .sort((a, b) => a.snapshot_date.localeCompare(b.snapshot_date));
      if (!readings.length) continue;
      followers = (followers ?? 0) + readings[readings.length - 1].followers!;
      const inPeriod = readings.filter((s) => s.snapshot_date >= cutoff);
      if (inPeriod.length > 1) {
        followersDelta = (followersDelta ?? 0)
          + (inPeriod[inPeriod.length - 1].followers! - inPeriod[0].followers!);
      }
    }
    const unavailable = [...new Set(
      snaps.flatMap((s) => s.unavailable ?? []),
    )];
    const posts = (status?.posts ?? [])
      .filter((p) => scopedIds.has(p.connection_id))
      .slice(0, 12);
    const lastSync = scopedConnections
      .map((c) => c.last_sync_at).filter(Boolean).sort().reverse()[0] ?? null;
    const byAccount = scopedConnections.map((conn) => {
      const own = snaps.filter((s) => s.connection_id === conn.id);
      const ownSum = (field: 'reach' | 'views' | 'engagement') => {
        const values = own.map((s) => s[field]).filter((v): v is number => v !== null);
        return values.length ? values.reduce((a, b) => a + b, 0) : null;
      };
      const latest = (status?.snapshots ?? [])
        .filter((s) => s.connection_id === conn.id && s.followers !== null)
        .sort((a, b) => a.snapshot_date.localeCompare(b.snapshot_date))
        .at(-1);
      return {
        conn,
        clientName: clients.find((c) => c.id === conn.client_id)?.name ?? 'Sem vínculo',
        followers: latest?.followers ?? null,
        reach: ownSum('reach'), views: ownSum('views'), engagement: ownSum('engagement'),
      };
    });
    const dailyMap = new Map<string, { reach: number; views: number }>();
    for (const snap of snaps) {
      const day = dailyMap.get(snap.snapshot_date) ?? { reach: 0, views: 0 };
      day.reach += snap.reach ?? 0;
      day.views += snap.views ?? 0;
      dailyMap.set(snap.snapshot_date, day);
    }
    const daily = [...dailyMap.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, v]) => ({ date, ...v }));
    return {
      reach: sum('reach'), views: sum('views'), engagement: sum('engagement'),
      followers, followersDelta, unavailable, posts, lastSync, byAccount, daily,
    };
  }, [status, scopedConnections, scopedIds, period, clients]);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const redirectExample = status?.redirectUri ?? `${origin}/api/metrics/meta/callback`;

  return (
    <div className="metrics-connect">
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
        <div className="segmented" role="tablist" aria-label="Métricas sincronizadas">
          <button type="button" className={tab === 'dashboard' ? 'active' : ''}
            onClick={() => setTab('dashboard')}>Dashboard sincronizado</button>
          <button type="button" className={tab === 'conectar' ? 'active' : ''}
            onClick={() => setTab('conectar')}>Conectar contas</button>
        </div>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          {tab === 'dashboard' && (
            <>
              <SelectControl value={network} onChange={setNetwork} options={NETWORKS}
                ariaLabel="Rede das métricas" panelMinWidth={190} />
              <SelectControl value={period} onChange={setPeriod} options={PERIODS}
                ariaLabel="Período das métricas" panelMinWidth={160} />
            </>
          )}
          <button type="button" className="button ghost" disabled={busy === 'sync' || !status?.connections.length}
            onClick={() => void sync()}>
            <Icon name="refresh" size={16} /> {busy === 'sync' ? 'Sincronizando…' : 'Sincronizar agora'}
          </button>
        </div>
      </div>

      {status?.sqlPending && (
        <article className="card" style={{ marginBottom: 16, borderColor: 'var(--amber)' }}>
          <h2>Falta um passo no Supabase</h2>
          <p className="hint" style={{ fontSize: 14 }}>
            Rode o arquivo <strong>ecossistema-social-media-metricas-meta.sql</strong> no
            Supabase (SQL Editor → colar tudo → Run). É uma vez só, não apaga nada.
            Depois volte aqui e conecte a Meta.
          </p>
        </article>
      )}

      {tab === 'conectar' && (
        <div style={{ display: 'grid', gap: 16 }}>
          {metaError && (
            <article className="card" role="alert"
              style={{ borderColor: 'var(--amber)' }}>
              <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                <div style={{ minWidth: 0 }}>
                  <h2 style={{ margin: 0 }}>A conexão com a Meta não trouxe contas</h2>
                  <p className="hint" style={{ fontSize: 14, marginTop: 4 }}>{metaError}</p>
                </div>
                <button type="button" className="button ghost small"
                  onClick={() => setMetaError('')}>Entendi</button>
              </div>
            </article>
          )}
          <article className="card">
            <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <h2 style={{ margin: 0 }}>Meta — Instagram + Facebook</h2>
                <p className="hint" style={{ fontSize: 14, marginTop: 4 }}>
                  Você libera no menuzinho oficial da Meta (igual Metricool): escolhe as
                  Páginas e os Instagrams profissionais e as permissões de leitura de métricas.
                  Nada de senha aqui dentro.
                </p>
              </div>
              <button type="button" className="button" disabled={busy === 'connect' || !status?.configured}
                onClick={() => void connect()}>
                {busy === 'connect' ? 'Abrindo a Meta…' : 'Conectar Meta'}
              </button>
            </div>

            {status?.configured && !status.configIdPresent && (
              <div style={{ marginTop: 16 }}>
                <p style={{ fontWeight: 800 }}>
                  Falta a configuração do Login for Business pra liberar os clientes:
                </p>
                <p className="hint" style={{ fontSize: 14 }}>
                  Sem ela, o login clássico só mostra Páginas/Instagrams ligados direto
                  ao seu Facebook — os dos clientes moram nos portfólios empresariais deles.
                </p>
                <ol style={{ lineHeight: 1.7, paddingLeft: 20, fontSize: 14 }}>
                  <li>No app da Meta: <strong>Login do Facebook para empresas</strong> →{' '}
                    <strong>Configurações</strong> (o segundo Configurações) →{' '}
                    <strong>Criar configuração</strong>.</li>
                  <li>Tipo de token: <strong>token de acesso do usuário do sistema</strong> (expiração Nunca). Ativos:{' '}
                    <strong>Página</strong> + <strong>Conta do Instagram</strong>{' '}
                    (e portfólio empresarial, se a tela pedir).</li>
                  <li>Permissões: <strong>pages_show_list</strong>,{' '}
                    <strong>pages_read_engagement</strong>, <strong>read_insights</strong>,{' '}
                    <strong>instagram_basic</strong> e <strong>instagram_manage_insights</strong>.</li>
                  <li>Copie o <strong>ID da configuração</strong> e cadastre na Vercel
                    (Production) como <code>META_CONFIG_ID</code> — não é segredo.
                    Depois faça redeploy e clique em Conectar Meta escolhendo o
                    portfólio e os ativos do cliente.</li>
                </ol>
              </div>
            )}

            {status && !status.configured && (
              <div style={{ marginTop: 16 }}>
                <p style={{ fontWeight: 800 }}>Falta criar o app da Meta uma vez (5 min) — passo exato:</p>
                <ol style={{ lineHeight: 1.7, paddingLeft: 20, fontSize: 14 }}>
                  <li>Entre em <strong>developers.facebook.com</strong> → Meus apps → <strong>Criar app</strong> → tipo <strong>Empresa</strong>.</li>
                  <li>No app, adicione o produto <strong>Login do Facebook</strong> e, em Configurações dele, cole em
                    “URIs de redirecionamento OAuth válidos” exatamente:
                    <br /><code style={{ wordBreak: 'break-all' }}>{redirectExample}</code></li>
                  <li>Em Permissões e recursos, solicite/ative: <strong>pages_show_list</strong>,{' '}
                    <strong>pages_read_engagement</strong>, <strong>read_insights</strong>,{' '}
                    <strong>instagram_basic</strong> e <strong>instagram_manage_insights</strong>.
                    Pra contas suas/clientes que você administra, o modo de desenvolvimento já libera;
                    pra liberar pra qualquer conta, a Meta pede revisão do app (App Review).</li>
                  <li>Na <strong>Vercel</strong> → projeto ecossistema-social-media → Settings → Environment Variables,
                    cadastre (Production) e faça redeploy:
                    <br /><code>META_APP_ID</code> e <code>META_APP_SECRET</code> (do app, em Configurações → Básico),{' '}
                    <code>META_REDIRECT_URI</code> = <code style={{ wordBreak: 'break-all' }}>{redirectExample}</code> e{' '}
                    <code>METRICS_ENCRYPTION_KEY</code> = uma chave gerada por você
                    (ex.: <code>openssl rand -base64 32</code> no terminal).
                    <strong> Não cole segredo aqui no chat</strong> — só na Vercel.</li>
                  <li>Volte aqui: o botão <strong>Conectar Meta</strong> acende sozinho.</li>
                </ol>
                <p className="hint" style={{ fontSize: 13 }}>
                  Faltando na Vercel: {status.missing.join(', ')}.
                </p>
              </div>
            )}
          </article>

          {(status?.connections ?? []).length > 0 && (
            <article className="card">
              <h2 style={{ marginTop: 0 }}>Ativos autorizados</h2>
              <p className="hint" style={{ fontSize: 14 }}>
                Vincule cada ativo ao cliente do Ecossistema. Ativo recém-conectado
                sem vínculo aparece aqui independente do Cliente em foco. O dashboard
                recorta pelo Cliente em foco e o portal do cliente passa a mostrar o
                mês sincronizado.
              </p>
              <div style={{ display: 'grid', gap: 12, marginTop: 12 }}>
                {[...(status?.connections ?? [])]
                  .sort((a, b) => Number(Boolean(a.client_id)) - Number(Boolean(b.client_id)))
                  .map((conn) => (
                  <div key={conn.id} className="row"
                    style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                    <div className="row" style={{ gap: 10, alignItems: 'center', minWidth: 0 }}>
                      <Icon name={networkIcon(conn.asset_type === 'instagram' ? 'Instagram' : 'Facebook')} size={22} />
                      <div style={{ minWidth: 0 }}>
                        <strong>{conn.asset_name}</strong>
                        <div className="hint" style={{ fontSize: 13 }}>
                          {conn.asset_type === 'instagram' ? 'Instagram' : 'Página do Facebook'}
                          {conn.asset_handle ? ` · ${conn.asset_handle}` : ''}
                          {conn.last_sync_at
                            ? ` · sincronizado ${new Date(conn.last_sync_at).toLocaleString('pt-BR')}`
                            : ' · ainda não sincronizado'}
                        </div>
                        {conn.last_error && (
                          <div className="hint" title={conn.last_error}
                            style={{ fontSize: 13, color: 'var(--amber)' }}>
                            {conn.last_error.split(' · ').map(summarizeUnavailable).join(' · ')}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                      <SelectControl
                        value={conn.client_id ?? ''}
                        onChange={(value) => void link(conn.id, value)}
                        options={[
                          { value: '', label: 'Sem vínculo' },
                          ...clients.map((c) => ({ value: c.id, label: c.name })),
                        ]}
                        ariaLabel={`Cliente de ${conn.asset_name}`}
                        panelMinWidth={220}
                      />
                      <button type="button" className="button danger small"
                        disabled={busy === conn.id} onClick={() => void disconnect(conn)}>
                        Desconectar
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </article>
          )}

          <article className="card">
            <h2 style={{ marginTop: 0 }}>Outras redes</h2>
            <p className="hint" style={{ fontSize: 14 }}>
              TikTok, YouTube e LinkedIn entram na próxima fase, cada um com o OAuth
              oficial da própria rede — sem fingir sincronização que não existe.
              Nesta fase a Meta (Instagram profissional + Página do Facebook) já sincroniza de verdade.
            </p>
          </article>
        </div>
      )}

      {tab === 'dashboard' && (
        <div style={{ display: 'grid', gap: 16 }}>
          {scopedConnections.length === 0 ? (
            <article className="card">
              <h2 style={{ marginTop: 0 }}>Nenhuma conta sincronizada neste recorte</h2>
              <p className="hint" style={{ fontSize: 14 }}>
                {focusClientId === 'all'
                  ? 'Conecte a Meta e vincule os ativos aos clientes pra ver seguidores, alcance, visualizações e engajamento em tempo real.'
                  : 'Este cliente ainda não tem ativo vinculado. Conecte a Meta e vincule o Instagram/Página dele.'}
              </p>
              <button type="button" className="button" style={{ marginTop: 10 }}
                onClick={() => setTab('conectar')}>Ir pra Conectar contas</button>
            </article>
          ) : (
            <>
              <p className="hint" style={{ fontSize: 13, margin: 0 }}>
                {scopedConnections.map((c) => c.asset_name).join(' · ')}
                {dashboard.lastSync
                  ? ` · última sincronização ${new Date(dashboard.lastSync).toLocaleString('pt-BR')} (automática ao abrir e a cada 15 min com a tela aberta)`
                  : ' · ainda não sincronizado'}
              </p>
              <div className="grid metrics">
                {([
                  ['Seguidores', dashboard.followers, dashboard.followersDelta !== null
                    ? `${dashboard.followersDelta >= 0 ? '▲' : '▼'} ${num(Math.abs(dashboard.followersDelta))} no período (variação líquida)`
                    : 'variação aparece com 2+ dias de leitura'],
                  ['Alcance no período', dashboard.reach, 'soma diária entregue pela Meta'],
                  ['Visualizações no período', dashboard.views, 'soma diária entregue pela Meta'],
                  ['Engajamento no período', dashboard.engagement, 'interações entregues pela Meta'],
                ] as Array<[string, number | null, string]>).map(([label, value, hint]) => (
                  <article key={label} className="kpi">
                    <small>{label}</small>
                    <strong>{value === null ? '—' : num(value)}</strong>
                    <span className="hint">{value === null ? 'não veio da Meta neste recorte' : hint}</span>
                  </article>
                ))}
              </div>

              <article className="card">
                <h2 style={{ marginTop: 0 }}>Por conta</h2>
                <div style={{ display: 'grid', gap: 12,
                  gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))' }}>
                  {dashboard.byAccount.map(({ conn, clientName, followers, reach, views, engagement }) => (
                    <div key={conn.id} style={{ border: '1px solid var(--border)', borderRadius: 16,
                      padding: 14, minWidth: 0 }}>
                      <div className="row" style={{ gap: 10, alignItems: 'center', minWidth: 0 }}>
                        <Icon name={networkIcon(conn.asset_type === 'instagram' ? 'Instagram' : 'Facebook')} size={22} />
                        <div style={{ minWidth: 0 }}>
                          <strong style={{ overflowWrap: 'anywhere' }}>{conn.asset_name}</strong>
                          <div className="hint" style={{ fontSize: 13 }}>
                            {conn.asset_type === 'instagram' ? 'Instagram' : 'Facebook'}
                            {conn.asset_handle ? ` · ${conn.asset_handle}` : ''} · {clientName}
                          </div>
                          <div className="hint" style={{ fontSize: 12 }}>
                            {conn.last_sync_at
                              ? `sincronizado ${new Date(conn.last_sync_at).toLocaleString('pt-BR')}`
                              : 'ainda não sincronizado'}
                          </div>
                        </div>
                      </div>
                      <div className="hint" style={{ fontSize: 13, marginTop: 10, lineHeight: 1.7 }}>
                        Seguidores: <strong>{followers === null ? '—' : num(followers)}</strong><br />
                        Alcance: <strong>{reach === null ? '—' : num(reach)}</strong> ·
                        Visualizações: <strong>{views === null ? '—' : num(views)}</strong> ·
                        Engajamento: <strong>{engagement === null ? '—' : num(engagement)}</strong>
                      </div>
                    </div>
                  ))}
                </div>
              </article>

              {dashboard.daily.length > 1 && (
                <article className="card">
                  <h2 style={{ marginTop: 0 }}>Alcance e visualizações por dia</h2>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 120,
                    overflow: 'hidden' }} role="img"
                    aria-label="Gráfico diário de alcance e visualizações no recorte">
                    {dashboard.daily.map((day) => {
                      const max = Math.max(1, ...dashboard.daily.map((d) => Math.max(d.reach, d.views)));
                      return (
                        <div key={day.date} title={`${day.date} · alcance ${num(day.reach)} · visualizações ${num(day.views)}`}
                          style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'flex-end',
                            gap: 1, height: '100%' }}>
                          <span style={{ flex: 1, minWidth: 0, borderRadius: '4px 4px 0 0',
                            background: 'var(--violet, #6c5cff)',
                            height: `${Math.max(2, (day.reach / max) * 100)}%` }} />
                          <span style={{ flex: 1, minWidth: 0, borderRadius: '4px 4px 0 0',
                            background: 'var(--amber, #f5a623)', opacity: 0.85,
                            height: `${Math.max(2, (day.views / max) * 100)}%` }} />
                        </div>
                      );
                    })}
                  </div>
                  <p className="hint" style={{ fontSize: 12, marginBottom: 0 }}>
                    Roxo: alcance · Âmbar: visualizações · {dashboard.daily[0].date} a {dashboard.daily.at(-1)?.date}
                  </p>
                </article>
              )}

              {dashboard.unavailable.length > 0 && (
                <article className="card">
                  <h2 style={{ marginTop: 0 }}>O que a Meta não entregou</h2>
                  <ul style={{ lineHeight: 1.6, paddingLeft: 18, fontSize: 14, margin: 0 }}>
                    {[...new Set(dashboard.unavailable.map(summarizeUnavailable))].map((item) => (
                      <li key={item} title={dashboard.unavailable.find(
                        (raw) => summarizeUnavailable(raw) === item)}>{item}</li>
                    ))}
                  </ul>
                </article>
              )}

              <article className="card">
                <h2 style={{ marginTop: 0 }}>Posts recentes</h2>
                {dashboard.posts.length === 0
                  ? <p className="hint" style={{ fontSize: 14 }}>Nenhum post sincronizado ainda. Clique em Sincronizar agora.</p>
                  : (
                    <div style={{ display: 'grid', gap: 10 }}>
                      {dashboard.posts.map((post) => (
                        <div key={post.id} className="row" style={{ gap: 12, alignItems: 'center' }}>
                          {post.thumbnail_url
                            // eslint-disable-next-line @next/next/no-img-element
                            ? <img src={post.thumbnail_url} alt="" width={52} height={52}
                                style={{ borderRadius: 12, objectFit: 'cover', flex: 'none' }} />
                            : <span style={{ width: 52, height: 52, borderRadius: 12, background: 'var(--surface2)', flex: 'none' }} />}
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{
                              fontSize: 14, fontWeight: 600, overflow: 'hidden',
                              textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                            }}>
                              {post.caption?.split('\n')[0] || post.media_type || 'Post'}
                            </div>
                            <div className="hint" style={{ fontSize: 13 }}>
                              {(() => {
                                const conn = scopedConnections.find((c) => c.id === post.connection_id);
                                return conn
                                  ? `${conn.asset_type === 'instagram' ? 'Instagram' : 'Facebook'} · ${conn.asset_name} · `
                                  : '';
                              })()}
                              {post.published_at
                                ? new Date(post.published_at).toLocaleDateString('pt-BR')
                                : ''}
                              {post.likes !== null ? ` · ❤️ ${num(post.likes)}` : ''}
                              {post.comments !== null ? ` · 💬 ${num(post.comments)}` : ''}
                              {post.shares !== null ? ` · ↗ ${num(post.shares)}` : ''}
                            </div>
                          </div>
                          {post.permalink && (
                            <a className="button ghost small" href={post.permalink}
                              target="_blank" rel="noreferrer">Abrir</a>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
              </article>
            </>
          )}
        </div>
      )}
    </div>
  );
}
