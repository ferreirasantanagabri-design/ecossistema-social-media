import type { Asset } from '@/types/domain';

/* Cofre do token do Link de Aprovação (Gabriel, 23/12): link ativo era
 * pra ele acessar, recopiar e mandar pro cliente normalmente — não só
 * no modal do link recém-gerado.
 *
 * Como funciona: approval_links guarda só o hash (portal valida por
 * hash, como sempre). O token puro de cada link novo fica guardado
 * numa linha de `assets` kind 'CofreLink' — RLS do dono autenticado,
 * mesmo padrão de Senhas e Acessos, sem SQL novo e sem localStorage.
 * SEGURANÇA: o bundle do portal só seleciona kind 'Roteiro'/'Captação',
 * então o cofre nunca viaja pro cliente; fora do Cofre Criativo, de
 * documentos, push e logs. Ao revogar/renovar, a linha do cofre do
 * link antigo é apagada. Links gerados antes do cofre não têm token
 * guardado: gerar um novo uma vez e daí em diante recopiar sempre. */

export const LINK_VAULT_KIND = 'CofreLink';
const LINK_VAULT_PREFIX = '__ECOSSISTEMA_LINK_COFRE_V1__:';

export interface LinkVaultEntry {
  assetId: string;
  clientId: string;
  linkId: string;
  token: string;
}

export function isLinkVaultAsset(asset: Pick<Asset, 'kind' | 'content'>): boolean {
  return asset.kind === LINK_VAULT_KIND
    && typeof asset.content === 'string' && asset.content.startsWith(LINK_VAULT_PREFIX);
}

export function serializeLinkVault(linkId: string, token: string): string {
  return LINK_VAULT_PREFIX + JSON.stringify({ linkId, token });
}

export function parseLinkVault(asset: Asset): LinkVaultEntry | null {
  if (!isLinkVaultAsset(asset)) return null;
  try {
    const raw = JSON.parse((asset.content ?? '').slice(LINK_VAULT_PREFIX.length)) as {
      linkId?: unknown; token?: unknown;
    };
    if (typeof raw.linkId !== 'string' || typeof raw.token !== 'string' || !raw.token) return null;
    return { assetId: asset.id, clientId: asset.client_id, linkId: raw.linkId, token: raw.token };
  } catch {
    return null;
  }
}

/** URL pública do portal a partir do token guardado no cofre. */
export function buildApprovalUrl(token: string): string {
  const base = (process.env.NEXT_PUBLIC_SITE_URL
    || (typeof window !== 'undefined' ? window.location.origin : '')).replace(/\/$/, '');
  return `${base}/aprovar/${token}`;
}
