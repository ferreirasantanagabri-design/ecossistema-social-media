/**
 * "Abrir arte" (Gabriel, 30/12): no celular, link do Canva abre direto
 * no app quando instalado; sem app, cai no site — sem travar. Desktop
 * segue web em nova aba, como sempre.
 *
 * - iOS: o próprio https://www.canva.com/... é universal link do app;
 *   navegar na mesma aba (sem target=_blank, que força o navegador)
 *   deixa o iOS abrir o app se instalado, ou o site se não.
 * - Android: intent:// mirando o pacote do Canva, com
 *   browser_fallback_url pro link real — sem app, abre o site.
 * - Qualquer outro link (CapCut, imagem, vídeo) ou desktop: web.
 */
export type ArtOpenTarget =
  | { kind: 'web'; href: string }
  | { kind: 'universal'; href: string }
  | { kind: 'intent'; href: string };

const CANVA_HOSTS = new Set(['canva.com', 'www.canva.com', 'canva.link', 'www.canva.link']);

export function artOpenTarget(link: string, userAgent: string, maxTouchPoints = 0): ArtOpenTarget {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return { kind: 'web', href: link };
  }
  if (!CANVA_HOSTS.has(url.hostname.toLowerCase())) return { kind: 'web', href: link };
  const ua = userAgent ?? '';
  if (/Android/i.test(ua)) {
    const fallback = encodeURIComponent(link);
    return {
      kind: 'intent',
      href: `intent://${url.host}${url.pathname}${url.search}`
        + `#Intent;scheme=https;package=com.canva.editor;S.browser_fallback_url=${fallback};end`,
    };
  }
  const isIOS = /iPhone|iPad|iPod/i.test(ua)
    || (/Macintosh/i.test(ua) && maxTouchPoints > 1);
  if (isIOS) return { kind: 'universal', href: link };
  return { kind: 'web', href: link };
}
