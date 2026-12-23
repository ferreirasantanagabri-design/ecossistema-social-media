/**
 * Redes do post sem SQL novo: `posts.network` continua texto e guarda a
 * lista separada por vírgula ("Instagram, TikTok"). Posts antigos com uma
 * rede só ("Instagram") seguem idênticos.
 */
export function parseNetworks(network: string | null | undefined): string[] {
  const list = (network ?? '')
    .split(',')
    .map((n) => n.trim())
    // Threads saiu das opções (2026-12-14): posts antigos com Threads são
    // lidos como Instagram (mesmo layout) e regravados assim ao salvar.
    .map((n) => (n === 'Threads' ? 'Instagram' : n === 'Shorts' ? 'Shorts (YouTube)' : n))
    .filter(Boolean);
  const unique = [...new Set(list)];
  return unique.length ? unique : ['Instagram'];
}

export function joinNetworks(networks: string[]): string {
  const unique = [...new Set(networks.map((n) => n.trim()).filter(Boolean))];
  return (unique.length ? unique : ['Instagram']).join(', ');
}

/** Rótulo legível: "Instagram + TikTok + LinkedIn". */
export function networkLabel(network: string | null | undefined): string {
  return parseNetworks(network).join(' + ');
}

/** Ícone de marca (desenhado na linha do sistema) para cada rede conhecida. */
export const NETWORK_ICON: Record<string, string> = {
  Instagram: 'instagram',
  TikTok: 'tiktok',
  LinkedIn: 'linkedin',
  YouTube: 'youtube',
  'Shorts (YouTube)': 'shorts',
  Facebook: 'facebook',
  'Google / Gmail': 'google',
  /* nomes antigos de acesso, lidos como o unificado */
  Google: 'google',
  Gmail: 'google',
};

export function networkIcon(network: string): string {
  return NETWORK_ICON[network] ?? 'globe';
}

/** Nome curto para pílulas/resumos apertados: "Shorts (YouTube)" → "Shorts". */
export function networkShortLabel(network: string): string {
  return network === 'Shorts (YouTube)' ? 'Shorts' : network;
}
