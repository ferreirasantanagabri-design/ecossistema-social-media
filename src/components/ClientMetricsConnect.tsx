'use client';

import { useCallback, useEffect, useState } from 'react';
import Icon from '@/components/icons';
import ClientLogo from '@/components/ClientLogo';
import { SelectControl } from '@/components/controls';
import { parseClientMeta } from '@/types/domain';
import { networkIcon } from '@/lib/networks';
import { summarizeUnavailable } from '@/components/MetricsDashboard';
import {
  completePendingMetaConnection, fetchMetricsStatus, metricsCallApi,
  type MetricsConnection, type MetricsStatusPayload,
} from '@/lib/metricsApi';
import type { Client } from '@/types/domain';

/**
 * Conectar contas DENTRO do cadastro do cliente (Gabriel, 2026-12-28):
 * conectar Meta, ativos deste cliente, ativos sem vínculo disponíveis
 * pra vincular, desconectar, última sync e erros resumidos.
 * Com client=null (topo do Cadastro) mostra os sem vínculo e o botão
 * de preservar o teste no cliente "Gabriel Teste".
 */
export default function ClientMetricsConnect({
  client, clients, notify, fail, onChanged, onCreateTestClient,
  overview = false, focusClientId = null, onEditClient,
}: {
  client: Client | null;
  clients: Client[];
  notify: (text: string) => void;
  fail: (text: string) => void;
  onChanged: () => void;
  onCreateTestClient?: () => Promise<Client | null>;
  /* Subseção dedicada Contas conectadas (Gabriel, 2026-12-29):
     todas as contas agrupadas por cliente + sem vínculo vinculável. */
  overview?: boolean;
  focusClientId?: string | null;
  onEditClient?: (client: Client) => void;
}) {
  const [status, setStatus] = useState<MetricsStatusPayload | null>(null);
  const [busy, setBusy] = useState('');
  const [metaError, setMetaError] = useState('');
  const [linkChoice, setLinkChoice] = useState<Record<string, string>>({});

  const refresh = useCallback(async () => {
    const payload = await fetchMetricsStatus();
    if (payload) setStatus(payload);
    return payload;
  }, []);

  useEffect(() => {
    (async () => {
      const { error, saved } = await completePendingMetaConnection();
      if (error) setMetaError(error);
      if (saved > 0) {
        notify(`Meta conectada: ${saved} ativo(s) autorizado(s). Vincule cada um ao cliente aqui em Contas conectadas.`);
        onChanged();
      }
      await refresh();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function connect() {
    setBusy('connect');
    try {
      const { body } = await metricsCallApi('/api/metrics/meta/start', { method: 'POST', body: '{}' });
      if (body.ok && typeof body.url === 'string') {
        window.location.href = body.url;
        return;
      }
      fail(typeof body.message === 'string' ? body.message : 'Não consegui iniciar a conexão com a Meta.');
    } finally { setBusy(''); }
  }

  async function linkTo(connectionId: string, clientId: string | null) {
    setBusy(connectionId);
    try {
      const { body } = await metricsCallApi('/api/metrics/meta/link', {
        method: 'POST',
        body: JSON.stringify({ connectionId, clientId }),
      });
      if (body.ok) {
        notify(clientId ? 'Ativo vinculado ao cliente. Sincronizando…' : 'Vínculo removido.');
        await refresh();
        if (clientId) {
          await metricsCallApi('/api/metrics/meta/sync', { method: 'POST', body: '{}' });
          await refresh();
        }
        onChanged();
      } else if (typeof body.message === 'string') fail(body.message);
    } finally { setBusy(''); }
  }

  async function disconnect(conn: MetricsConnection) {
    if (!window.confirm(`Desconectar ${conn.asset_name}? Os snapshots gravados desta conta serão apagados.`)) return;
    setBusy(conn.id);
    try {
      const { body } = await metricsCallApi('/api/metrics/meta/link', {
        method: 'POST',
        body: JSON.stringify({ connectionId: conn.id, disconnect: true }),
      });
      if (body.ok) { notify('Conta desconectada.'); await refresh(); onChanged(); }
      else if (typeof body.message === 'string') fail(body.message);
    } finally { setBusy(''); }
  }

  const connections = status?.connections ?? [];
  const mine = client ? connections.filter((c) => c.client_id === client.id) : [];
  const unlinked = connections.filter((c) => !c.client_id);
  const testClient = clients.find((c) => c.name.trim().toLowerCase() === 'gabriel teste');
  const showTestButton = !client && unlinked.length > 0 && Boolean(onCreateTestClient)
    && (!testClient || unlinked.length > 0);

  async function createTestAndLink() {
    if (!onCreateTestClient) return;
    setBusy('gabriel-teste');
    try {
      const created = testClient ?? await onCreateTestClient();
      if (!created) { fail('Não consegui criar o cliente Gabriel Teste.'); return; }
      for (const conn of unlinked) {
        await metricsCallApi('/api/metrics/meta/link', {
          method: 'POST',
          body: JSON.stringify({ connectionId: conn.id, clientId: created.id }),
        });
      }
      await metricsCallApi('/api/metrics/meta/sync', { method: 'POST', body: '{}' });
      await refresh();
      onChanged();
      notify(`Cliente Gabriel Teste ${testClient ? 'já existia' : 'criado'} e teste vinculado a ele.`);
    } finally { setBusy(''); }
  }

  function assetRow(conn: MetricsConnection, action: 'mine' | 'available' | 'overview') {
    return (
      <div key={conn.id} className="cmc-asset">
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
              <div className="hint" title={conn.last_error} style={{ fontSize: 13, color: 'var(--amber)' }}>
                {conn.last_error.split(' · ').map(summarizeUnavailable).join(' · ')}
              </div>
            )}
          </div>
        </div>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          {action === 'available' && client && (
            <button type="button" className="button small" disabled={busy === conn.id}
              onClick={() => void linkTo(conn.id, client.id)}>
              Vincular a {client.name}
            </button>
          )}
          {action === 'available' && overview && (
            <>
              <SelectControl ariaLabel={`Cliente para vincular ${conn.asset_name}`}
                value={linkChoice[conn.id] ?? ''}
                onChange={(value) => setLinkChoice((prev) => ({ ...prev, [conn.id]: value }))}
                options={[{ value: '', label: 'Vincular a…' },
                  ...clients.map((c) => ({ value: c.id, label: c.name }))]} />
              <button type="button" className="button small"
                disabled={busy === conn.id || !linkChoice[conn.id]}
                onClick={() => void linkTo(conn.id, linkChoice[conn.id])}>
                Vincular
              </button>
            </>
          )}
          {(action === 'mine' || action === 'overview') && (
            <button type="button" className="button ghost small" disabled={busy === conn.id}
              onClick={() => void linkTo(conn.id, null)}>
              Desvincular
            </button>
          )}
          <button type="button" className="button danger small" disabled={busy === conn.id}
            onClick={() => void disconnect(conn)}>
            Desconectar
          </button>
        </div>
      </div>
    );
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const redirectExample = status?.redirectUri ?? `${origin}/api/metrics/meta/callback`;

  return (
    <div className="cmc">
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ minWidth: 0 }}>
          <strong>Meta — Instagram + Facebook{client ? ` de ${client.name}` : ''}</strong>
          <p className="hint" style={{ fontSize: 13, margin: '4px 0 0' }}>
            Libere no menuzinho oficial da Meta (igual Metricool), escolhendo o
            portfólio e os ativos do cliente. Nada de senha aqui dentro.
          </p>
        </div>
        <button type="button" className="button small" disabled={busy === 'connect' || !status?.configured}
          onClick={() => void connect()}>
          {busy === 'connect' ? 'Abrindo a Meta…' : 'Conectar Meta'}
        </button>
      </div>

      {status?.sqlPending && (
        <p className="hint" style={{ fontSize: 13, color: 'var(--amber)' }}>
          Falta rodar o SQL de métricas no Supabase (ecossistema-social-media-metricas-meta.sql), uma vez só.
        </p>
      )}
      {metaError && (
        <div className="cmc-error" role="alert">
          <div style={{ minWidth: 0 }}>
            <strong>A conexão com a Meta não trouxe contas</strong>
            <p className="hint" style={{ fontSize: 13, margin: '4px 0 0' }}>{metaError}</p>
          </div>
          <button type="button" className="button ghost small" onClick={() => setMetaError('')}>Entendi</button>
        </div>
      )}
      {status?.configured && !status.configIdPresent && (
        <p className="hint" style={{ fontSize: 13 }}>
          Falta a configuração do Login for Business (META_CONFIG_ID na Vercel) pra
          liberar contas dos portfólios dos clientes.
        </p>
      )}
      {status && !status.configured && (
        <p className="hint" style={{ fontSize: 13 }}>
          Falta criar o app da Meta e cadastrar na Vercel: {status.missing.join(', ')}.
          Redirect do app: <code style={{ wordBreak: 'break-all' }}>{redirectExample}</code>
        </p>
      )}

      {client && (
        <>
          <h4 className="cmc-title">Contas vinculadas a {client.name}</h4>
          {mine.length
            ? <div className="cmc-list">{mine.map((c) => assetRow(c, 'mine'))}</div>
            : <p className="hint" style={{ fontSize: 13 }}>Nenhuma conta vinculada ainda. Conecte a Meta ou vincule um ativo disponível abaixo.</p>}
          {unlinked.length > 0 && (
            <>
              <h4 className="cmc-title">Ativos sem vínculo disponíveis</h4>
              <div className="cmc-list">{unlinked.map((c) => assetRow(c, 'available'))}</div>
            </>
          )}
        </>
      )}

      {!client && overview && (
        <>
          {clients
            .map((c) => ({ client: c, assets: connections.filter((conn) => conn.client_id === c.id) }))
            .filter((group) => group.assets.length > 0)
            .sort((a, b) => Number(b.client.id === focusClientId) - Number(a.client.id === focusClientId)
              || a.client.name.localeCompare(b.client.name))
            .map(({ client: groupClient, assets }) => {
              const meta = parseClientMeta(groupClient.notes);
              return (
                <div key={groupClient.id} className="cmc-group">
                  <div className="row" style={{ gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span className={`avatar${meta.logoUrl ? ' has-logo' : ''}`}
                      style={meta.logoUrl ? undefined : { background: groupClient.color }}>
                      {meta.logoUrl
                        ? <ClientLogo src={meta.logoUrl} bg={meta.logoBg} />
                        : groupClient.name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()}
                    </span>
                    <div className="grow" style={{ minWidth: 0 }}>
                      <strong>{groupClient.name}</strong>
                      <div className="hint" style={{ fontSize: 13 }}>
                        {[groupClient.handle, `${assets.length} conta(s) conectada(s)`,
                          groupClient.id === focusClientId ? 'cliente em foco' : '']
                          .filter(Boolean).join(' · ')}
                      </div>
                    </div>
                    {onEditClient && (
                      <button type="button" className="button ghost small"
                        onClick={() => onEditClient(groupClient)}>
                        <Icon name="pencil" size={14} /> Editar cliente
                      </button>
                    )}
                  </div>
                  <div className="cmc-list" style={{ marginTop: 10 }}>
                    {assets.map((c) => assetRow(c, 'overview'))}
                  </div>
                </div>
              );
            })}
          {connections.length === 0 && (
            <p className="hint" style={{ fontSize: 13 }}>
              Nenhuma conta conectada ainda. Use Conectar Meta e libere os ativos
              no menuzinho oficial — depois vincule cada um ao cliente certo aqui.
            </p>
          )}
          <h4 className="cmc-title">Ativos sem vínculo</h4>
          {unlinked.length
            ? <div className="cmc-list">{unlinked.map((c) => assetRow(c, 'available'))}</div>
            : <p className="hint" style={{ fontSize: 13 }}>Nenhum ativo aguardando vínculo.</p>}
          {showTestButton && (
            <button type="button" className="button" style={{ marginTop: 12 }}
              disabled={busy === 'gabriel-teste'} onClick={() => void createTestAndLink()}>
              {busy === 'gabriel-teste' ? 'Criando e vinculando…' : 'Criar cliente Gabriel Teste e vincular teste'}
            </button>
          )}
        </>
      )}
      <p className="hint" style={{ fontSize: 12, marginTop: 10 }}>
        TikTok, YouTube e LinkedIn entram na próxima fase, cada um com o OAuth oficial da própria rede.
      </p>
    </div>
  );
}
