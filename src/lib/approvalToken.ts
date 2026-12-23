/* Token do link de aprovação é base64url ([A-Za-z0-9_-]). No WhatsApp,
   texto padrão com negrito em volta do link (*{{link}}*) faz o crawler
   e o clique incluírem o "*" final no endereço — o token chegava com
   "*" grudado, o RPC respondia APPROVAL_LINK_INVALID e a prévia saía
   genérica ("PD" em navy), mesmo com o link válido no banco (logs de
   produção 23/12 10:15/10:23: GET /aprovar/<token>*). Limpar as bordas
   de qualquer caractere fora do alfabeto do token resolve prévia,
   portal, aprovar e ajustar de uma vez, sem tocar no token em si. */
export function cleanApprovalToken(raw: string): string {
  let decoded = raw ?? '';
  try { decoded = decodeURIComponent(decoded); } catch { /* como veio */ }
  return decoded
    .replace(/^[^A-Za-z0-9_-]+/, '')
    .replace(/[^A-Za-z0-9_-]+$/, '');
}
