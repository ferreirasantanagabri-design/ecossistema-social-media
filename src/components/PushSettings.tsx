'use client';

import { useCallback, useEffect, useState } from 'react';
import Icon from '@/components/icons';
import {
  PUSH_SQL_PENDING_MESSAGE, activatePushOnThisDevice,
  deactivatePushOnThisDevice, describePushDevice, listPushDevices,
  readPushDeviceState, removePushDevice, sendPushTest, setPushDevicePaused,
  type PushDevice, type PushDeviceState,
} from '@/lib/push';

function formatDeviceDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
}

/**
 * Configurações → Notificações push.
 * Estado por aparelho: cada celular/computador ativa o seu. A permissão
 * só é pedida no toque em "Ativar neste aparelho".
 */
export default function PushSettings({ ownerId, onMessage }: {
  ownerId: string;
  onMessage: (text: string) => void;
}) {
  const [state, setState] = useState<PushDeviceState | null>(null);
  const [devices, setDevices] = useState<PushDevice[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [busyDevice, setBusyDevice] = useState('');
  const [confirmRemove, setConfirmRemove] = useState('');
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    const fresh = await readPushDeviceState();
    setState(fresh);
    if (fresh.sqlPending) { setDevices(null); return; }
    try {
      setDevices(await listPushDevices());
    } catch { setDevices(null); }
  }, []);

  async function runDevice(device: PushDevice, action: () => Promise<string>) {
    setBusyDevice(device.id); setError('');
    try {
      const message = await action();
      setConfirmRemove('');
      await refresh();
      if (message) onMessage(message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Algo deu errado com esse aparelho.');
      await refresh();
    } finally {
      setBusyDevice('');
    }
  }

  useEffect(() => { void refresh(); }, [refresh]);

  async function run(action: () => Promise<string>) {
    setBusy(true); setError('');
    try {
      const message = await action();
      await refresh();
      if (message) onMessage(message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Algo deu errado com as notificações.');
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  const active = Boolean(state?.endpoint) && state?.permission === 'granted';
  const iosNeedsHomeScreen = Boolean(state?.ios && !state?.standalone);
  const denied = state?.permission === 'denied';
  const unsupported = state !== null && !state.supported && !iosNeedsHomeScreen;

  return (
    <article className="card" style={{ display: 'grid', gap: 14, marginBottom: 16 }}>
      <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
        <span className="auto-icon"><Icon name="bell" size={20} /></span>
        <div className="grow">
          <h2>Notificações push</h2>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14, lineHeight: 1.6 }}>
            Receba na tela do aparelho, <strong>mesmo com o app fechado</strong>, quando um
            cliente <strong>aprovar</strong> ou <strong>solicitar ajuste</strong> pelo link de
            aprovação. Decisão manual sua não notifica. Cada aparelho ativa o seu —
            pode ativar no celular e no computador ao mesmo tempo.
          </p>
        </div>
        {state && active && !state.sqlPending ? (
          <span className="badge green"><i />Ativo neste aparelho</span>
        ) : null}
      </div>

      {state === null ? (
        <p className="muted small" style={{ margin: 0 }}>Verificando este aparelho…</p>
      ) : null}

      {state?.sqlPending ? (
        <div className="approval-rule">
          <strong>Falta um passo no Supabase</strong>
          <span className="muted">{PUSH_SQL_PENDING_MESSAGE}</span>
          <div className="row">
            <button type="button" className="button ghost small" disabled={busy}
              onClick={() => void run(async () => {
                const fresh = await readPushDeviceState();
                setState(fresh);
                return fresh.sqlPending
                  ? 'Ainda não encontrei a tabela. Confira se o SQL rodou no projeto certo.'
                  : 'Tabela encontrada! Agora é só ativar neste aparelho.';
              })}>
              Já rodei o SQL — verificar de novo
            </button>
          </div>
        </div>
      ) : null}

      {state && iosNeedsHomeScreen ? (
        <div className="approval-rule">
          <strong>No iPhone, primeiro adicione à Tela de Início</strong>
          <span className="muted">
            O iOS só entrega notificação push para app adicionado à tela inicial
            (iOS 16.4 ou mais novo). No Safari, toque em <strong>Compartilhar</strong> →{' '}
            <strong>Adicionar à Tela de Início</strong>, abra o Ecossistema pelo ícone
            novo e volte aqui em Configurações para ativar. Se já tinha um atalho
            antigo, apague e adicione de novo — assim ele pega o ícone e o push atuais.
          </span>
        </div>
      ) : null}

      {state && unsupported ? (
        <div className="approval-rule">
          <strong>Este navegador não suporta notificações push</strong>
          <span className="muted">
            Tente pelo Chrome/Edge/Firefox atualizados no computador ou Android,
            ou pelo app adicionado à tela inicial no iPhone. O sino interno do
            painel continua funcionando normalmente aqui.
          </span>
        </div>
      ) : null}

      {state && denied && !iosNeedsHomeScreen ? (
        <div className="approval-rule">
          <strong>Permissão negada neste aparelho</strong>
          <span className="muted">
            {state.ios
              ? 'Para reativar: Ajustes do iPhone → Notificações → Ecossistema → '
                + 'Permitir notificações. Depois volte aqui e toque em ativar.'
              : 'Para reativar: clique no cadeado/ícone de configurações ao lado '
                + 'do endereço do site, permita Notificações e recarregue a página. '
                + 'Depois volte aqui e toque em ativar.'}
          </span>
        </div>
      ) : null}

      {state && !state.sqlPending && state.supported && !iosNeedsHomeScreen ? (
        <div className="row" style={{ gap: 8 }}>
          {!active ? (
            <button type="button" className="button" disabled={busy || denied}
              onClick={() => void run(async () => {
                if (!ownerId) throw new Error('Faça login para ativar as notificações.');
                await activatePushOnThisDevice(ownerId);
                return 'Notificações ativadas neste aparelho! Envie um teste pra confirmar.';
              })}>
              <Icon name="bell" size={16} />
              {busy ? 'Ativando…' : 'Ativar neste aparelho'}
            </button>
          ) : (
            <>
              <button type="button" className="button"
                disabled={busy}
                onClick={() => void run(async () => {
                  const result = await sendPushTest();
                  return result.sent > 0
                    ? `Teste enviado para ${result.sent} aparelho(s). Olhe a tela de bloqueio/central de notificações.`
                    : 'O teste não chegou a nenhum aparelho. Desative e ative de novo neste aparelho.';
                })}>
                <Icon name="bell" size={16} />
                {busy ? 'Enviando…' : 'Enviar notificação de teste'}
              </button>
              <button type="button" className="button ghost" disabled={busy}
                onClick={() => void run(async () => {
                  await deactivatePushOnThisDevice();
                  return 'Notificações desativadas neste aparelho.';
                })}>
                Desativar neste aparelho
              </button>
            </>
          )}
        </div>
      ) : null}

      {state && !state.sqlPending && devices !== null ? (
        <div style={{ display: 'grid', gap: 10 }}>
          <div className="row" style={{ gap: 8 }}>
            <strong style={{ fontSize: 14 }}>
              Aparelhos conectados{devices.length > 0 ? ` (${devices.length})` : ''}
            </strong>
          </div>
          {devices.length === 0 ? (
            <p className="muted small" style={{ margin: 0 }}>
              Nenhum aparelho registrado ainda. Ative neste aparelho ou abra o
              Ecossistema no outro aparelho e ative por lá — por segurança, cada
              aparelho só pode ser ativado nele mesmo.
            </p>
          ) : (
            <>
              <div style={{ display: 'grid', gap: 8 }}>
                {devices.map((device) => {
                  const description = describePushDevice(device.userAgent);
                  const isCurrent = Boolean(state.endpoint)
                    && device.endpoint === state.endpoint;
                  const deviceBusy = busyDevice === device.id;
                  return (
                    <div key={device.id} className="push-device">
                      <span className="push-device-icon">
                        <Icon name={description.kind} size={20} />
                      </span>
                      <div className="grow" style={{ minWidth: 0 }}>
                        <div className="row" style={{ gap: 6 }}>
                          <strong style={{ fontSize: 14 }}>{description.name}</strong>
                          {isCurrent ? <span className="badge green"><i />Este aparelho</span> : null}
                          {device.paused
                            ? <span className="badge amber"><i />Pausado</span>
                            : <span className="badge green"><i />Ativo</span>}
                        </div>
                        <p className="muted small" style={{ margin: '2px 0 0' }}>
                          Registrado em {formatDeviceDate(device.createdAt)}
                          {' · '}última atividade em {formatDeviceDate(device.updatedAt)}
                        </p>
                      </div>
                      <div className="push-device-actions">
                        <label className="push-device-toggle">
                          <span className="muted small">{device.paused ? 'Pausado' : 'Notificando'}</span>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={!device.paused}
                            aria-label={`${device.paused ? 'Retomar' : 'Pausar'} notificações em ${description.name}`}
                            className={`switch${device.paused ? '' : ' on'}`}
                            disabled={deviceBusy || busy}
                            onClick={() => void runDevice(device, async () => {
                              await setPushDevicePaused(device.id, !device.paused);
                              return device.paused
                                ? `Notificações retomadas em ${description.name}.`
                                : `${description.name} pausado — não recebe mais push até retomar.`;
                            })}
                          >
                            <i />
                          </button>
                        </label>
                        <button
                          type="button"
                          className="button ghost small"
                          disabled={deviceBusy || busy}
                          onClick={() => void runDevice(device, async () => {
                            const result = await sendPushTest(device.endpoint);
                            return result.sent > 0
                              ? `Teste enviado para ${description.name}.`
                              : `O teste não chegou a ${description.name} — a assinatura pode ter expirado. Desconecte e ative de novo nele.`;
                          })}
                        >
                          <Icon name="send" size={14} />
                          {deviceBusy ? '…' : 'Testar'}
                        </button>
                        {confirmRemove === device.id ? (
                          <>
                            <button
                              type="button"
                              className="button small push-device-remove"
                              disabled={deviceBusy}
                              onClick={() => void runDevice(device, async () => {
                                await removePushDevice(device, isCurrent);
                                return `${description.name} desconectado.`;
                              })}
                            >
                              Confirmar desconectar
                            </button>
                            <button
                              type="button"
                              className="button ghost small"
                              disabled={deviceBusy}
                              onClick={() => setConfirmRemove('')}
                            >
                              Cancelar
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="button ghost small"
                            disabled={deviceBusy || busy}
                            onClick={() => setConfirmRemove(device.id)}
                          >
                            <Icon name="trash" size={14} />
                            Desconectar
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="muted small" style={{ margin: 0 }}>
                Pausar mantém o aparelho registrado, só para de notificar.
                Desconectar apaga o registro — pra voltar, é só ativar de novo
                no próprio aparelho. Aparelho novo também só ativa nele mesmo,
                por segurança do navegador.
              </p>
            </>
          )}
        </div>
      ) : null}

      {error ? <p className="error" role="alert" style={{ margin: 0 }}>{error}</p> : null}
    </article>
  );
}
