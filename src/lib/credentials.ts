import type { Asset } from '@/types/domain';

/* Senhas e Acessos: linha em `assets` (RLS do dono autenticado, cascade
 * com o cliente), kind 'Acesso', content = prefixo + JSON tipado — mesmo
 * padrão de Roteiros/Captação, sem SQL novo e sem localStorage.
 * SEGURANÇA: o bundle do portal só seleciona kind 'Roteiro'/'Captação',
 * então acesso nunca viaja pro cliente; fora do Cofre, de documentos,
 * push e logs. Limite honesto: sem chave de criptografia no código (que
 * seria teatro), a proteção é login do gestor + RLS do Supabase. */

export const CREDENTIAL_KIND = 'Acesso';
const CREDENTIAL_PREFIX = '__ECOSSISTEMA_ACESSO_V1__:';

export const ACCESS_NETWORKS = [
  'Instagram', 'TikTok', 'LinkedIn', 'YouTube', 'Shorts (YouTube)',
  'Facebook', 'Google / Gmail', 'E-mail', 'Outro',
] as const;
export type AccessNetwork = (typeof ACCESS_NETWORKS)[number];

/** Google e Gmail são um acesso só: registros antigos com qualquer um
 *  dos dois nomes são lidos (e regravados ao salvar) como o unificado,
 *  sem perder nenhum dado do acesso. */
export function normalizeAccessNetwork(network: string): string {
  return network === 'Google' || network === 'Gmail' ? 'Google / Gmail' : network;
}

export interface Credential {
  id?: string;
  clientId: string;
  network: string;
  /** Rótulo livre p/ 'Outro' (ex.: Canva, Meta Business). */
  label: string;
  login: string;
  password: string;
  email: string;
  notes: string;
  updatedAt?: string;
}

export function isCredentialAsset(asset: Pick<Asset, 'kind' | 'content'>): boolean {
  return asset.kind === CREDENTIAL_KIND
    && typeof asset.content === 'string' && asset.content.startsWith(CREDENTIAL_PREFIX);
}

export function serializeCredential(credential: Credential): string {
  const { id: _id, updatedAt: _u, ...rest } = credential;
  return CREDENTIAL_PREFIX + JSON.stringify({
    ...rest, network: normalizeAccessNetwork(rest.network),
  });
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');

export function parseCredential(asset: Asset): Credential | null {
  if (!isCredentialAsset(asset)) return null;
  try {
    const raw = JSON.parse((asset.content ?? '').slice(CREDENTIAL_PREFIX.length)) as Partial<Credential>;
    return {
      id: asset.id,
      clientId: asset.client_id,
      network: normalizeAccessNetwork(str(raw.network) || 'Outro'),
      label: str(raw.label),
      login: str(raw.login),
      password: str(raw.password),
      email: str(raw.email),
      notes: str(raw.notes),
      updatedAt: asset.updated_at,
    };
  } catch {
    return null;
  }
}

export function credentialTitle(c: Pick<Credential, 'network' | 'label'>): string {
  return c.network === 'Outro' && c.label.trim() ? c.label.trim() : c.network;
}

export function emptyCredential(clientId: string): Credential {
  return {
    clientId, network: 'Instagram', label: '', login: '',
    password: '', email: '', notes: '',
  };
}
