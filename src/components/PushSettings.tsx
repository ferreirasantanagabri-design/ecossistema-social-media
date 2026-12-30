'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Icon from '@/components/icons';
import {
  PUSH_SQL_PENDING_MESSAGE, activatePushOnThisDevice,
  deactivatePushOnThisDevice, describePushDevice, listPushDevices,
  readPushDeviceState, removePushDevice, sendPushTest, setPushDevicePaused,
  type PushDevice, type PushDeviceState,
} from '@/lib/push';
import {
  DEVICES_SQL_PENDING_MESSAGE, DevicesSetupError, deleteManagerDevice,
  formatLastSeen, getDeviceKey, listManagerDevices,
  managerDeviceHeartbeat, renameManagerDevice, restoreManagerDevice,
  revokeManagerDevice, type ManagerDevice,
} from '@/lib/devices';

function formatDeviceDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
}

const KIND_ICON = { phone: 'smartphone', tablet: 'tablet', desktop: 'monitor' } as const;

/**
 * Configurações → Aparelhos e notificações.
 *
 * Duas coisas DIFERENTES, separadas na tela:
 *  1) Aparelhos com acesso (sessões): quem está logado, online agora,
 *     última atividade — atualizar ao vivo e desconectar acesso de
 *     verdade (o aparelho cai pra tela de login).
 *  2) Notificações push por aparelho: pausar/retomar/testar/remover a
 *     assinatura. Remover push NÃO desloga ninguém.
 */
export default function PushSettings({ ownerId, onMessage, onSessionRevoked }: {
  ownerId: string;
  onMessage: (text: string) => void;
  /** Chamado quando ESTE aparelho é desconectado (acesso revogado). */
  onSessionRevoked?: () => void;
}) {
  const [state, setState] = useState<PushDeviceState | null>(null);
  const [devices, setDevices] = useState<PushDevice[] | null>(null);
  const [sessions, setSessions] = useState<ManagerDevice[] | null>(null);
  const [sessionsSqlPending, setSessionsSqlPending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [busyDevice, setBusyDevice] = useState('');
  const [confirmRemove, setConfirmRemove] = useState('');
  const [confirmRevoke, setConfirmRevoke] = useState('');
  const [confirmDelete, setConfirmDelete] = useState('');
  const [renamingId, setRenamingId] = useState('');
  const [renameValue, setRenameValue] = useState('');
  const [error, setError] = useState('');
  const [, setTick] = useState(0);
  const revokedHandledRef = useRef(false);
  const thisDeviceKey = typeof window !== 'undefined' ? getDeviceKey() : '';

  const refreshPush = useCallback(async () => {
    const fresh = await readPushDeviceState();
    setState(fresh);
    if (fresh.sqlPending) { setDevices(null); return; }
    try {
      setDevices(await listPushDevices());
    } catch { setDevices(null); }
  }, []);

  const refreshSessions = useCallback(async () => {
    try {
      setSessions(await listManagerDevices());
      setSessionsSqlPending(false);
    } catch (err) {
      if (err instanceof DevicesSetupError) {
        setSessions(null);
        setSessionsSqlPending(true);
      }
    }
  }, []);

  const refresh = useCallback(async () => {
    await Promise.all([refreshPush(), refreshSessions()]);
  }, [refreshPush, refreshSessions]);

  // Ao vivo, sem F5: sessões + push a cada 5s enquanto a tela está aberta
  // e visível, na hora ao focar a aba, e o relógio de "visto há X" anda
  // junto. O heartbeat deste aparelho também roda aqui pra "online agora"
  // e pra detectar revogação sem esperar o ciclo do painel.
  useEffect(() => {
    void refresh();
    let cancelled = false;
    async function cycle() {
      if (cancelled || document.visibilityState !== 'visible') return;
      const beat = await managerDeviceHeartbeat();
      if (beat.status === 'revoked' && !revokedHandledRef.current) {
        revokedHandledRef.current = true;
        onSessionRevoked?.();
        return;
      }
      if (beat.status === 'sql-pending') setSessionsSqlPending(true);
      await refresh();
      if (!cancelled) setTick((value) => value + 1);
    }
    const timer = window.setInterval(cycle, 5000);
    const onFocus = () => { void cycle(); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
    // onSessionRevoked é estável o bastante; ciclo não pode reiniciar à toa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refresh]);

  async function runDevice(id: string, action: () => Promise<string>) {
    setBusyDevice(id); setError('');
    try {
      const message = await action();
      setConfirmRemove('');
      setConfirmRevoke('');
      setConfirmDelete('');
      setRenamingId('');
      await refresh();
      if (message) onMessage(message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Algo deu errado com esse aparelho.');
      await refresh();
    } finally {
      setBusyDevice('');
    }
  }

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
  const onlineCount = sessions?.filter((session) => session.online).length ?? 0;
  const sessionNameByKey = new Map(
    (sessions ?? []).map((session) => [
      session.deviceKey,
      session.customName ?? describePushDevice(session.userAgent).name,
    ]),
  );

  return (
    <article className="card" style={{ display: 'grid', gap: 14, marginBottom: 16 }}>
      <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
        <span className="auto-icon"><Icon name="bell" size={20} /></span>
        <div className="grow">
          <h2>Aparelhos e notificações</h2>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 14, lineHeight: 1.6 }}>
            <strong>Acesso</strong> é quem está logado no sistema;{' '}
            <strong>notificações push</strong> é quem recebe o aviso na tela,
            mesmo com o app fechado, quando um cliente{' '}
            <strong>aprovar</strong> ou <strong>solicitar ajuste</strong> pelo
            link. São coisas separadas: pausar notificação não desloga, e
            desconectar o acesso encerra a sessão daquele aparelho.
          </p>
        </div>
        {state && active && !state.sqlPending ? (
          <span className="badge green"><i />Push ativo aqui</span>
        ) : null}
      </div>

      {/* ---------- 1) aparelhos com acesso (sessões) ---------- */}
      <div style={{ display: 'grid', gap: 10 }}>
        <div className="row" style={{ gap: 8 }}>
          <strong style={{ fontSize: 14 }}>
            Aparelhos com acesso
            {sessions && sessions.length > 0 ? ` (${sessions.length})` : ''}
          </strong>
          {sessions && onlineCount > 0 ? (
            <span className="badge green"><i />{onlineCount} online agora</span>
          ) : null}
          <span className="muted small">atualiza ao vivo</span>
        </div>

        {sessionsSqlPending ? (
          <div className="approval-rule">
            <strong>Falta um passo no Supabase</strong>
            <span className="muted">{DEVICES_SQL_PENDING_MESSAGE}</span>
            <div className="row">
              <button type="button" className="button ghost small" disabled={busy}
                onClick={() => void run(async () => {
                  const beat = await managerDeviceHeartbeat();
                  await refreshSessions();
                  return beat.status === 'sql-pending'
                    ? 'Ainda não encontrei a tabela de aparelhos. Confira se o SQL rodou no projeto certo.'
                    : 'Pronto! Os aparelhos com acesso já aparecem aqui ao vivo.';
                })}>
                Já rodei o SQL — verificar de novo
              </button>
            </div>
          </div>
        ) : sessions === null ? (
          <p className="muted small" style={{ margin: 0 }}>Carregando aparelhos com acesso…</p>
        ) : sessions.length === 0 ? (
          <p className="muted small" style={{ margin: 0 }}>
            Nenhum aparelho registrado ainda — este aqui entra na lista em
            instantes, e cada novo login aparece automaticamente.
          </p>
        ) : (
          <div style={{ display: 'grid', gap: 8 }}>
            {sessions.map((session) => {
              const description = describePushDevice(session.userAgent);
              const displayName = session.customName ?? description.name;
              const isCurrent = session.deviceKey === thisDeviceKey;
              const deviceBusy = busyDevice === session.id;
              const revoked = Boolean(session.revokedAt);
              return (
                <div key={session.id} className="push-device"
                  style={revoked ? { opacity: 0.72 } : undefined}>
                  <span className="push-device-icon">
                    <Icon name={KIND_ICON[description.kind]} size={20} />
                  </span>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="row" style={{ gap: 6 }}>
                      <strong style={{ fontSize: 14 }}>{displayName}</strong>
                      <button type="button" className="device-icon-action"
                        title="Renomear aparelho" aria-label={`Renomear ${displayName}`}
                        disabled={deviceBusy || busy}
                        onClick={() => {
                          setRenamingId(session.id);
                          setRenameValue(session.customName ?? '');
                          setConfirmDelete('');
                        }}>
                        <Icon name="pencil" size={14} />
                      </button>
                      {isCurrent ? <span className="badge green"><i />Este aparelho</span> : null}
                      {revoked
                        ? <span className="badge amber"><i />Acesso desconectado</span>
                        : session.online
                          ? <span className="badge green"><i />Online agora</span>
                          : <span className="badge"><i />Offline</span>}
                    </div>
                    <p className="muted small" style={{ margin: '2px 0 0' }}>
                      {session.customName ? `${description.name} · ` : ''}
                      {revoked
                        ? `Desconectado em ${formatDeviceDate(session.revokedAt ?? '')} · `
                        : `${formatLastSeen(session.lastSeenAt)} · `}
                      primeiro acesso em {formatDeviceDate(session.firstSeenAt)}
                    </p>
                    {renamingId === session.id ? (
                      <div className="row" style={{ gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                        <input className="device-rename-input" value={renameValue}
                          maxLength={60} autoFocus
                          placeholder={description.name}
                          aria-label="Novo nome do aparelho"
                          onChange={(e) => setRenameValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              void runDevice(session.id, async () => {
                                await renameManagerDevice(session.id, renameValue);
                                return renameValue.trim()
                                  ? `Aparelho renomeado para “${renameValue.trim()}” — vale em todos os aparelhos.`
                                  : 'Nome personalizado removido — voltou ao nome automático.';
                              });
                            }
                            if (e.key === 'Escape') setRenamingId('');
                          }} />
                        <button type="button" className="button small"
                          disabled={deviceBusy}
                          onClick={() => void runDevice(session.id, async () => {
                            await renameManagerDevice(session.id, renameValue);
                            return renameValue.trim()
                              ? `Aparelho renomeado para “${renameValue.trim()}” — vale em todos os aparelhos.`
                              : 'Nome personalizado removido — voltou ao nome automático.';
                          })}>
                          Salvar nome
                        </button>
                        <button type="button" className="button ghost small"
                          disabled={deviceBusy}
                          onClick={() => setRenamingId('')}>
                          Cancelar
                        </button>
                        <span className="muted small">Vazio volta ao nome automático.</span>
                      </div>
                    ) : null}
                  </div>
                  <div className="push-device-actions">
                    {revoked ? (
                      <button
                        type="button"
                        className="button ghost small"
                        disabled={deviceBusy || busy}
                        onClick={() => void runDevice(session.id, async () => {
                          await restoreManagerDevice(session.id);
                          return `Acesso de ${description.name} restaurado — ele pode entrar de novo com e-mail e senha.`;
                        })}
                      >
                        <Icon name="check" size={14} />
                        {deviceBusy ? '…' : 'Restaurar acesso'}
                      </button>
                    ) : confirmRevoke === session.id ? (
                      <>
                        <button
                          type="button"
                          className="button small push-device-remove"
                          disabled={deviceBusy}
                          onClick={() => void runDevice(session.id, async () => {
                            await revokeManagerDevice(session.id);
                            if (isCurrent) {
                              revokedHandledRef.current = true;
                              onSessionRevoked?.();
                              return '';
                            }
                            return `${description.name} desconectado: ele cai para a tela de login em segundos e só volta com e-mail e senha.`;
                          })}
                        >
                          Confirmar desconectar
                        </button>
                        <button
                          type="button"
                          className="button ghost small"
                          disabled={deviceBusy}
                          onClick={() => setConfirmRevoke('')}
                        >
                          Cancelar
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="button ghost small"
                        disabled={deviceBusy || busy}
                        onClick={() => setConfirmRevoke(session.id)}
                      >
                        <Icon name="logout" size={14} />
                        Desconectar acesso
                      </button>
                    )}
                    {confirmDelete === session.id ? (
                      <>
                        <button
                          type="button"
                          className="button small push-device-remove"
                          disabled={deviceBusy}
                          onClick={() => void runDevice(session.id, async () => {
                            await deleteManagerDevice(session.id);
                            if (isCurrent) {
                              revokedHandledRef.current = true;
                              onSessionRevoked?.();
                              return '';
                            }
                            return `${displayName} excluído da lista e com acesso encerrado. O push dele não foi apagado; se entrar de novo com e-mail e senha, ele volta à lista.`;
                          })}
                        >
                          Confirmar excluir
                        </button>
                        <button
                          type="button"
                          className="button ghost small"
                          disabled={deviceBusy}
                          onClick={() => setConfirmDelete('')}
                        >
                          Cancelar
                        </button>
                      </>
                    ) : (
                      <button type="button" className="device-icon-action danger"
                        title="Excluir aparelho" aria-label={`Excluir ${displayName}`}
                        disabled={deviceBusy || busy}
                        onClick={() => { setConfirmDelete(session.id); setConfirmRevoke(''); }}>
                        <Icon name="trash" size={15} />
                      </button>
                    )}
                  </div>
                  {confirmDelete === session.id ? (
                    <p className="muted small" style={{ margin: 0, width: '100%' }}>
                      Excluir tira {displayName} da lista e encerra o acesso dele
                      {isCurrent ? ' — é este aparelho: você sai do sistema agora' : ''}.
                      As notificações push não são apagadas; entrar de novo com
                      e-mail e senha naquele aparelho traz ele de volta à lista.
                    </p>
                  ) : null}
                  {confirmRevoke === session.id && !revoked ? (
                    <p className="muted small" style={{ margin: 0, width: '100%' }}>
                      {isCurrent
                        ? 'É este aparelho: você sai do sistema agora e volta pela tela de login.'
                        : 'Aquele aparelho sai do sistema em segundos (ou ao focar a aba) e só volta entrando com e-mail e senha. As notificações push dele não são apagadas.'}
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ---------- 2) notificações push ---------- */}
      <div className="row" style={{ gap: 8, marginTop: 2 }}>
        <strong style={{ fontSize: 14 }}>Notificações push</strong>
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
                  return result.message
                    || `Teste enviado para ${result.sent} aparelho(s). Olhe a tela de bloqueio/central de notificações.`;
                })}>
                <Icon name="bell" size={16} />
                {busy ? 'Enviando…' : 'Enviar notificação de teste'}
              </button>
              <button type="button" className="button ghost" disabled={busy}
                onClick={() => void run(async () => {
                  await deactivatePushOnThisDevice();
                  return 'Notificações desativadas neste aparelho. Seu acesso continua logado.';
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
              Aparelhos que recebem push{devices.length > 0 ? ` (${devices.length})` : ''}
            </strong>
          </div>
          {devices.length === 0 ? (
            <p className="muted small" style={{ margin: 0 }}>
              Nenhum aparelho registrado para push ainda. Ative neste aparelho
              ou abra o Ecossistema no outro aparelho e ative por lá — por
              segurança, cada aparelho só pode ser ativado nele mesmo.
            </p>
          ) : (
            <>
              <div style={{ display: 'grid', gap: 8 }}>
                {devices.map((device) => {
                  const description = describePushDevice(device.userAgent);
                  const isCurrent = (Boolean(state.endpoint)
                    && device.endpoint === state.endpoint)
                    || (Boolean(device.deviceKey) && device.deviceKey === thisDeviceKey);
                  const linkedName = device.deviceKey
                    ? sessionNameByKey.get(device.deviceKey) : undefined;
                  const deviceBusy = busyDevice === device.id;
                  return (
                    <div key={device.id} className="push-device">
                      <span className="push-device-icon">
                        <Icon name={KIND_ICON[description.kind]} size={20} />
                      </span>
                      <div className="grow" style={{ minWidth: 0 }}>
                        <div className="row" style={{ gap: 6 }}>
                          <strong style={{ fontSize: 14 }}>{linkedName ?? description.name}</strong>
                          {isCurrent ? <span className="badge green"><i />Este aparelho</span> : null}
                          {device.paused
                            ? <span className="badge amber"><i />Pausado</span>
                            : <span className="badge green"><i />Notificando</span>}
                        </div>
                        <p className="muted small" style={{ margin: '2px 0 0' }}>
                          Push desde {formatDeviceDate(device.createdAt)}
                          {' · '}sincronizado em {formatDeviceDate(device.updatedAt)}
                          {linkedName && !isCurrent ? ` · mesmo acesso de ${linkedName}` : ''}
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
                            onClick={() => void runDevice(device.id, async () => {
                              await setPushDevicePaused(device.id, !device.paused);
                              return device.paused
                                ? `Notificações retomadas em ${description.name}.`
                                : `${description.name} pausado — não recebe mais push até retomar. O acesso dele continua.`;
                            })}
                          >
                            <i />
                          </button>
                        </label>
                        <button
                          type="button"
                          className="button ghost small"
                          disabled={deviceBusy || busy}
                          onClick={() => void runDevice(device.id, async () => {
                            const result = await sendPushTest(device.endpoint);
                            return result.message
                              || `Teste enviado para ${description.name}.`;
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
                              onClick={() => void runDevice(device.id, async () => {
                                await removePushDevice(device, isCurrent);
                                return `Push removido de ${description.name}. O acesso dele ao sistema continua — pra encerrar a sessão, use “Desconectar acesso” acima.`;
                              })}
                            >
                              Confirmar remover push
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
                            Remover push
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="muted small" style={{ margin: 0 }}>
                Pausar mantém o aparelho registrado, só para de notificar.
                Remover push apaga só a assinatura de notificação —{' '}
                <strong>não desloga ninguém</strong>; pra encerrar a sessão de
                um aparelho, use <strong>Desconectar acesso</strong> na lista
                de cima. Aparelho novo só ativa o push nele mesmo, por
                segurança do navegador.
              </p>
            </>
          )}
        </div>
      ) : null}

      {error ? <p className="error" role="alert" style={{ margin: 0 }}>{error}</p> : null}
    </article>
  );
}
