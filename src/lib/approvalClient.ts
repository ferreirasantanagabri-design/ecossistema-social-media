import { cache } from 'react';
import { validLogoBg } from '@/types/domain';

/* Identidade pública do cliente daquele link de aprovação, lida no
   servidor pelo mesmo RPC público do bundle: só nome, cor e logo —
   nada além disso entra no HTML/metadata/imagem OG. Token inválido,
   expirado ou erro de rede = null (portal genérico, sem vazar nada).
   cache(): metadata, viewport e layout compartilham UMA consulta
   por requisição.

   A chamada é REST direto (não supabase-js): no servidor o cliente
   JS pode falhar ao construir (realtime/WebSocket conforme a versão
   do Node) e a falha era engolida virando identidade genérica —
   foi o que o WhatsApp mostrou (iniciais "PD" em navy, sem nome do
   cliente). REST com apikey anon é o mesmo caminho público do
   navegador, sem dependência de runtime. Falha transitória tem
   retry curto; erro final é logado só com o código (nunca o token). */
export type ApprovalClientIdentity = {
  name: string;
  color: string;
  /** Logo da área do cliente se houver; senão a principal. */
  logoUrl: string | null;
  /** Cor de fundo escolhida pra logo (hex) ou null = transparente. */
  logoBg: string | null;
};

const HEX = /^#[0-9a-fA-F]{6}$/;
const ATTEMPTS = 3;
const TIMEOUT_MS = 6000;

async function fetchBundleClient(token: string): Promise<Record<string, unknown> | null> {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '');
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!base || !anonKey) {
    console.error('[approvalClient] envs do Supabase ausentes no servidor');
    return null;
  }
  let lastError = 'sem resposta';
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    try {
      const response = await fetch(`${base}/rest/v1/rpc/get_approval_bundle`, {
        method: 'POST',
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${anonKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ p_token: token }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: 'no-store',
      });
      if (!response.ok) {
        const detail = await response.text().catch(() => '');
        lastError = `HTTP ${response.status} ${detail.slice(0, 120)}`;
        /* Inválido/revogado/expirado tem código próprio e não é
           transitório — mas uma repetição curta cobre a corrida do
           crawler do WhatsApp buscando a prévia no mesmo instante em
           que um link novo está sendo gerado/revogado. */
        if (response.status < 500 && attempt >= 2) break;
      } else {
        const data: unknown = await response.json().catch(() => null);
        const bundle = (typeof data === 'string'
          ? JSON.parse(data) as unknown
          : data) as { client?: Record<string, unknown> } | null;
        if (bundle?.client) return bundle.client;
        lastError = 'bundle sem client';
      }
    } catch (error) {
      lastError = error instanceof Error ? error.message : 'erro de rede';
    }
    if (attempt < ATTEMPTS) {
      await new Promise((resolve) => { setTimeout(resolve, 250 * attempt); });
    }
  }
  console.error(`[approvalClient] identidade indisponível: ${lastError}`);
  return null;
}

export const approvalClientIdentity = cache(
  async (token: string): Promise<ApprovalClientIdentity | null> => {
    let decoded = token;
    try { decoded = decodeURIComponent(token); } catch { /* token como veio */ }
    const client = await fetchBundleClient(decoded);
    if (!client || typeof client.name !== 'string' || !client.name.trim()) return null;
    const logo = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
    return {
      name: client.name.trim(),
      color: typeof client.color === 'string' && HEX.test(client.color)
        ? client.color : '#11114e',
      // portalLogoUrl só viaja depois do SQL cumulativo; antes dele
      // o campo vem ausente e a principal (logoUrl, já no bundle
      // atual) assume, como no portal — sem depender do SQL.
      logoUrl: logo(client.portalLogoUrl) ?? logo(client.logoUrl),
      logoBg: validLogoBg(typeof client.logoBg === 'string' ? client.logoBg : null),
    };
  },
);
