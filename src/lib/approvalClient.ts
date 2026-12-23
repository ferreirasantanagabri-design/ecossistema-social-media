import { cache } from 'react';
import { getSupabaseServer } from '@/lib/supabase/server';
import { validLogoBg } from '@/types/domain';

/* Identidade pública do cliente daquele link de aprovação, lida no
   servidor pelo mesmo RPC público do bundle: só nome, cor e logo —
   nada além disso entra no HTML/metadata/imagem OG. Token inválido,
   expirado ou erro de rede = null (portal genérico, sem vazar nada).
   cache(): metadata, viewport e layout compartilham UMA consulta
   por requisição. */
export type ApprovalClientIdentity = {
  name: string;
  color: string;
  /** Logo da área do cliente se houver; senão a principal. */
  logoUrl: string | null;
  /** Cor de fundo escolhida pra logo (hex) ou null = transparente. */
  logoBg: string | null;
};

const HEX = /^#[0-9a-fA-F]{6}$/;

export const approvalClientIdentity = cache(
  async (token: string): Promise<ApprovalClientIdentity | null> => {
    try {
      const { data, error } = await getSupabaseServer()
        .rpc('get_approval_bundle', { p_token: decodeURIComponent(token) });
      if (error) return null;
      const client = (data as { client?: Record<string, unknown> } | null)?.client;
      if (!client || typeof client.name !== 'string' || !client.name.trim()) return null;
      const logo = (v: unknown) => (typeof v === 'string' && v ? v : null);
      return {
        name: client.name.trim(),
        color: typeof client.color === 'string' && HEX.test(client.color)
          ? client.color : '#11114e',
        // portalLogoUrl só viaja depois do SQL cumulativo; antes dele
        // o campo vem ausente e a principal assume, como no portal.
        logoUrl: logo(client.portalLogoUrl) ?? logo(client.logoUrl),
        logoBg: validLogoBg(typeof client.logoBg === 'string' ? client.logoBg : null),
      };
    } catch {
      return null;
    }
  },
);
