import { getSupabaseBrowser } from '@/lib/supabase/browser';

/**
 * Aparelhos com acesso (sessões do gestor).
 *
 * Cada navegador/aparelho tem uma identidade persistente (device_key no
 * localStorage). Logado no painel, ele manda heartbeat pra tabela
 * manager_devices (SQL ecossistema-social-media-aparelhos.sql): primeiro
 * acesso, última atividade e "online agora" saem daí, e a lista em
 * Configurações atualiza ao vivo por polling curto.
 *
 * Desconectar acesso = revogar a linha. O aparelho revogado descobre no
 * próximo heartbeat (≤20s, ou ao focar a aba) e cai pra tela de login —
 * diferente de remover a assinatura de push, que só para de notificar.
 * Entrar de novo exige e-mail e senha; se o gestor restaurar o acesso,
 * o mesmo navegador volta sem trocar de identidade.
 *
 * Sem o SQL rodado, tudo aqui degrada em silêncio (sqlPending) e o push
 * atual segue funcionando.
 */

const DEVICE_KEY_STORAGE = 'ecossistema-device-key-v1';

export const DEVICES_SQL_PENDING_MESSAGE =
  'Falta rodar o SQL de aparelhos no Supabase (arquivo '
  + 'ecossistema-social-media-aparelhos.sql, ou o SQL cumulativo que já '
  + 'inclui essa parte) para listar os acessos ao vivo e desconectar um '
  + 'aparelho de verdade. As notificações push abaixo já funcionam.';

export class DevicesSetupError extends Error {
  readonly code = 'DEVICES_SQL_PENDING';
}

function isMissingDevicesError(
  error: { code?: string; message?: string } | null,
): boolean {
  if (!error) return false;
  return error.code === '42P01'
    || error.code === 'PGRST202'
    || error.code === 'PGRST205'
    || /manager_devices|manager_device_/i.test(error.message ?? '');
}

/** Identidade persistente deste navegador (criada uma vez, reusada sempre). */
export function getDeviceKey(): string {
  try {
    const saved = window.localStorage.getItem(DEVICE_KEY_STORAGE);
    if (saved && saved.length >= 8 && saved.length <= 80) return saved;
  } catch { /* sem storage: identidade efêmera abaixo */ }
  const fresh = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}`;
  try { window.localStorage.setItem(DEVICE_KEY_STORAGE, fresh); } catch { /* ok */ }
  return fresh;
}

export type DeviceAccessStatus = 'active' | 'revoked' | 'sql-pending' | 'unknown';

export interface HeartbeatResult {
  status: DeviceAccessStatus;
  id: string | null;
}

/**
 * Registra/atualiza este aparelho e devolve o estado do acesso.
 * 'revoked' = o gestor desconectou este aparelho: quem chama desloga.
 * Nunca lança: erro de rede vira 'unknown' (não desloga por engano).
 */
export async function managerDeviceHeartbeat(): Promise<HeartbeatResult> {
  try {
    const { data, error } = await getSupabaseBrowser().rpc(
      'manager_device_heartbeat',
      { p_device_key: getDeviceKey(), p_user_agent: navigator.userAgent.slice(0, 300) },
    );
    if (error) {
      return { status: isMissingDevicesError(error) ? 'sql-pending' : 'unknown', id: null };
    }
    const row = (data ?? {}) as { id?: string; status?: string };
    return {
      status: row.status === 'revoked' ? 'revoked' : 'active',
      id: row.id ?? null,
    };
  } catch {
    return { status: 'unknown', id: null };
  }
}

export interface ManagerDevice {
  id: string;
  deviceKey: string;
  /** Nome dado pelo gestor (renomear); null = nome automático. */
  customName: string | null;
  userAgent: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  revokedAt: string | null;
  /** Heartbeat recente (≤75s) e não revogado. */
  online: boolean;
}

export const ONLINE_WINDOW_MS = 75_000;

export const DEVICES_RENAME_SQL_PENDING_MESSAGE =
  'Falta rodar o SQL de renomear/excluir aparelhos no Supabase (arquivo '
  + 'ecossistema-social-media-aparelhos-nomes.sql, ou o SQL cumulativo '
  + 'atualizado) para renomear e excluir. A lista, o desconectar e o '
  + 'push seguem funcionando sem ele.';

function isMissingRenameError(
  error: { code?: string; message?: string } | null,
): boolean {
  if (!error) return false;
  return error.code === '42703'
    || error.code === 'PGRST202'
    || error.code === 'PGRST204'
    || /custom_name|deleted_at|manager_device_rename|manager_device_delete/i
      .test(error.message ?? '');
}

export async function listManagerDevices(): Promise<ManagerDevice[]> {
  const supabase = getSupabaseBrowser();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let { data, error }: { data: any[] | null; error: { code?: string; message?: string } | null } = await supabase
    .from('manager_devices')
    .select('id, device_key, custom_name, user_agent, first_seen_at, last_seen_at, revoked_at, deleted_at')
    .is('deleted_at', null)
    .order('last_seen_at', { ascending: false });
  if (error && isMissingRenameError(error)) {
    // Sem o SQL de nomes: lista como antes, sem nome personalizado.
    ({ data, error } = await supabase
      .from('manager_devices')
      .select('id, device_key, user_agent, first_seen_at, last_seen_at, revoked_at')
      .order('last_seen_at', { ascending: false }));
  }
  if (error) {
    if (isMissingDevicesError(error)) throw new DevicesSetupError(DEVICES_SQL_PENDING_MESSAGE);
    throw new Error(`Não consegui listar os aparelhos com acesso: ${error.message}`);
  }
  const now = Date.now();
  return (data ?? []).map((row) => {
    const lastSeenAt = row.last_seen_at as string;
    const revokedAt = (row.revoked_at as string | null) ?? null;
    return {
      id: row.id as string,
      deviceKey: row.device_key as string,
      customName: ((row as { custom_name?: string | null }).custom_name ?? null) || null,
      userAgent: (row.user_agent as string | null) ?? null,
      firstSeenAt: row.first_seen_at as string,
      lastSeenAt,
      revokedAt,
      online: !revokedAt && now - new Date(lastSeenAt).getTime() <= ONLINE_WINDOW_MS,
    };
  });
}

/** Renomeia o aparelho (vale em todos). Nome vazio volta ao automático. */
export async function renameManagerDevice(id: string, name: string): Promise<void> {
  const { error } = await getSupabaseBrowser()
    .rpc('manager_device_rename', { p_id: id, p_name: name.trim().slice(0, 60) });
  if (error) {
    if (isMissingRenameError(error) || isMissingDevicesError(error)) {
      throw new DevicesSetupError(DEVICES_RENAME_SQL_PENDING_MESSAGE);
    }
    throw new Error(`Não consegui renomear o aparelho: ${error.message}`);
  }
}

/**
 * Exclui o aparelho da lista (lixeira): acesso encerrado como no
 * desconectar e o heartbeat não o recria; push não é apagado. Entrar
 * de novo com e-mail e senha naquele aparelho reativa.
 */
export async function deleteManagerDevice(id: string): Promise<void> {
  const { error } = await getSupabaseBrowser()
    .rpc('manager_device_delete', { p_id: id });
  if (error) {
    if (isMissingRenameError(error) || isMissingDevicesError(error)) {
      throw new DevicesSetupError(DEVICES_RENAME_SQL_PENDING_MESSAGE);
    }
    throw new Error(`Não consegui excluir o aparelho: ${error.message}`);
  }
}

/** Revoga o acesso de um aparelho: ele cai pra tela de login. */
export async function revokeManagerDevice(id: string): Promise<void> {
  const { error } = await getSupabaseBrowser().rpc('manager_device_revoke', { p_id: id });
  if (error) {
    if (isMissingDevicesError(error)) throw new DevicesSetupError(DEVICES_SQL_PENDING_MESSAGE);
    throw new Error(`Não consegui desconectar o acesso: ${error.message}`);
  }
}

/**
 * Login com senha NESTE aparelho reativa o próprio acesso (se estava
 * revogado). Chamado só após signInWithPassword dar certo — sessão
 * restaurada/heartbeat nunca reativa sozinha. Sem o SQL, silêncio.
 */
export async function reactivateThisDeviceAfterLogin(): Promise<void> {
  try {
    await getSupabaseBrowser().rpc('manager_device_reactivate_self', {
      p_device_key: getDeviceKey(),
      p_user_agent: navigator.userAgent.slice(0, 300),
    });
  } catch { /* SQL pendente ou rede: heartbeat degrada como antes */ }
}

/** Restaura um acesso revogado por engano. */
export async function restoreManagerDevice(id: string): Promise<void> {
  const { error } = await getSupabaseBrowser().rpc('manager_device_restore', { p_id: id });
  if (error) {
    if (isMissingDevicesError(error)) throw new DevicesSetupError(DEVICES_SQL_PENDING_MESSAGE);
    throw new Error(`Não consegui restaurar o acesso: ${error.message}`);
  }
}

/** "agora", "há 3 min", "há 2 h", "ontem", "12 de dez." — última atividade. */
export function formatLastSeen(iso: string, nowMs = Date.now()): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const diff = Math.max(0, nowMs - then);
  if (diff <= ONLINE_WINDOW_MS) return 'online agora';
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 60) return `visto há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `visto há ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'visto ontem';
  if (days < 30) return `visto há ${days} dias`;
  return `visto em ${new Date(iso).toLocaleDateString('pt-BR', {
    day: '2-digit', month: 'short', year: 'numeric',
  })}`;
}
