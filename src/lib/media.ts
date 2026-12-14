import type { Post } from '@/types/domain';

/**
 * Arte do post sem SQL novo:
 * - `media_url` guarda 1 link do Canva OU 1+ URLs de imagem separadas
 *   por vírgula/quebra de linha (posts antigos com URL única seguem iguais).
 * - A quantidade de páginas do Canva fica num item técnico do checklist
 *   (`__ECOSSISTEMA_PAGES_V1__:N`), escondido de todas as telas. Sem o
 *   item, vale 1 página — ou a contagem das URLs de imagem.
 */
export const PAGES_META_PREFIX = '__ECOSSISTEMA_PAGES_V1__:';
export const MAX_PAGES = 20;

export function clampPages(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(MAX_PAGES, Math.max(1, Math.round(value)));
}

/** Páginas gravadas no checklist técnico; null quando o post não tem o dado. */
export function parsePostPages(checklist: string[] | null | undefined): number | null {
  for (const item of checklist ?? []) {
    if (item.startsWith(PAGES_META_PREFIX)) {
      const n = Number(item.slice(PAGES_META_PREFIX.length));
      if (Number.isFinite(n) && n >= 1) return clampPages(n);
    }
  }
  return null;
}

/** Checklist que o gestor vê — sem o item técnico de páginas. */
export function visibleChecklist(checklist: string[] | null | undefined): string[] {
  return (checklist ?? []).filter((item) => !item.startsWith(PAGES_META_PREFIX));
}

/** Checklist pronto para salvar: itens visíveis + páginas (só quando > 1). */
export function withPostPages(checklist: string[], pages: number): string[] {
  const visible = visibleChecklist(checklist);
  const total = clampPages(pages);
  return total > 1 ? [...visible, `${PAGES_META_PREFIX}${total}`] : visible;
}

/**
 * Separa as URLs da arte. Quebra de linha sempre separa; vírgula só separa
 * quando o próximo trecho começa com http(s):// — assim uma URL com vírgula
 * na query não é cortada no meio.
 */
export function splitMediaUrls(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(/\r?\n/)
    .flatMap((line) => line.split(/,\s*(?=https?:\/\/)/i))
    .map((part) => part.trim().replace(/,$/, '').trim())
    .filter(Boolean);
}

function parseUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

/** ID do design quando a URL é do Canva (/view, /edit, com query/hash). */
export function canvaDesignId(value: string): string | null {
  const url = parseUrl(value.trim());
  if (!url) return null;
  const host = url.hostname.toLowerCase();
  if (host !== 'canva.com' && host !== 'www.canva.com') return null;
  const match = url.pathname.match(/^\/design\/([A-Za-z0-9_-]+)(?:\/|$)/);
  return match ? match[1] : null;
}

export function canvaEmbedUrl(designId: string, page = 1): string {
  return `https://www.canva.com/design/${designId}/view?embed#${clampPages(page)}`;
}

export function canvaViewUrl(designId: string): string {
  return `https://www.canva.com/design/${designId}/view`;
}

/** Arquivo de vídeo direto (.mp4/.mov/.webm, com ou sem query). */
export function isVideoUrl(value: string): boolean {
  const url = parseUrl(value.trim());
  return Boolean(url && /\.(mp4|mov|webm)$/i.test(url.pathname));
}

/** Formato que é vídeo em movimento, mesmo com capa/embed. */
export function isVideoFormat(format: string): boolean {
  return format === 'Vídeo' || format === 'Reels' || format === 'Stories' || format === 'Live';
}

export type PostMediaKind = 'none' | 'canva' | 'images' | 'video' | 'invalid';
export interface PostMedia {
  kind: PostMediaKind;
  /** URLs de imagem válidas (kind === 'images'). */
  urls: string[];
  /** ID do design (kind === 'canva'). */
  canvaId: string | null;
  /** Total de páginas/slides do carrossel. */
  totalPages: number;
  /** Trechos que não viraram URL válida. */
  invalidParts: string[];
}

/**
 * Resolve a arte de um post (ou de um rascunho do editor).
 * `pagesOverride` é a quantidade digitada no editor; sem ele, usa o dado
 * gravado no checklist. Múltiplas imagens mandam no total.
 */
export function resolvePostMedia(
  mediaUrl: string | null | undefined,
  checklist?: string[] | null,
  pagesOverride?: number,
): PostMedia {
  const parts = splitMediaUrls(mediaUrl);
  if (!parts.length) {
    return { kind: 'none', urls: [], canvaId: null, totalPages: 1, invalidParts: [] };
  }
  const canvaId = canvaDesignId(parts[0]);
  if (canvaId) {
    const total = clampPages(pagesOverride ?? parsePostPages(checklist) ?? 1);
    return { kind: 'canva', urls: [], canvaId, totalPages: total, invalidParts: [] };
  }
  const urls: string[] = [];
  const invalidParts: string[] = [];
  for (const part of parts) {
    if (parseUrl(part)) urls.push(part);
    else invalidParts.push(part);
  }
  if (!urls.length) {
    return { kind: 'invalid', urls: [], canvaId: null, totalPages: 1, invalidParts };
  }
  if (urls.length === 1 && isVideoUrl(urls[0])) {
    return { kind: 'video', urls, canvaId: null, totalPages: 1, invalidParts };
  }
  return {
    kind: 'images',
    urls,
    canvaId: null,
    totalPages: urls.length > 1 ? urls.length : 1,
    invalidParts,
  };
}

export function resolveMedia(post: Pick<Post, 'media_url' | 'checklist'>): PostMedia {
  return resolvePostMedia(post.media_url, post.checklist);
}

export function isCarouselFormat(format: string): boolean {
  return format === 'Carrossel' || format === 'Mini-carrossel';
}

/** Linha "Arte:" do texto de aprovação/WhatsApp, legível para o cliente. */
export function mediaTextLines(post: Pick<Post, 'media_url' | 'checklist' | 'format'>): string[] {
  const media = resolveMedia(post);
  if (media.kind === 'canva' && media.canvaId) {
    const pages = media.totalPages > 1 ? ` (carrossel com ${media.totalPages} páginas)` : '';
    return [`Arte (Canva)${pages}: ${canvaViewUrl(media.canvaId)}`];
  }
  if (media.kind === 'video') return [`Vídeo: ${media.urls[0]}`];
  if (media.kind === 'images') {
    if (media.urls.length === 1) return [`Arte: ${media.urls[0]}`];
    return [
      `Arte (carrossel com ${media.urls.length} páginas):`,
      ...media.urls.map((url, i) => `  ${i + 1}. ${url}`),
    ];
  }
  return [];
}
