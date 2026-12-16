import type { Post } from '@/types/domain';

/**
 * Arte do post sem SQL novo:
 * - `media_url` guarda 1 link do Canva (longo ou curto canva.link) OU 1+
 *   URLs de imagem separadas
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
  return (checklist ?? []).filter((item) => !item.startsWith('__ECOSSISTEMA_'));
}

/** Checklist pronto para salvar: itens visíveis + páginas (só quando > 1). */
export function withPostPages(checklist: string[], pages: number): string[] {
  const kept = checklist.filter((item) => !item.startsWith(PAGES_META_PREFIX));
  const total = clampPages(pages);
  return total > 1 ? [...kept, `${PAGES_META_PREFIX}${total}`] : kept;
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

export interface CanvaLink {
  /** ID do design; null enquanto um link curto ainda não foi resolvido. */
  designId: string | null;
  /**
   * Token do link de compartilhamento (/design/ID/TOKEN/view). Ele faz
   * parte da permissão: sem ele, o embed de design compartilhado por link
   * responde 403 e não carrega no iframe.
   */
  token: string | null;
  /** Código do link curto canva.link/CODIGO, quando for esse formato. */
  shortCode: string | null;
  /** URL como foi colada/salva (o post guarda o link original). */
  originalUrl: string;
  /** Link curto precisa passar pela rota /api/resolve-canva. */
  needsResolve: boolean;
}

/**
 * Reconhece todos os formatos que o Canva gera ao compartilhar:
 * - canva.link/CODIGO (botão Compartilhar — precisa resolver o redirect)
 * - canva.com/design/ID/view|edit
 * - canva.com/design/ID/TOKEN/view|edit (link de compartilhamento longo)
 * com ou sem www, query e hash.
 */
export function parseCanvaLink(value: string): CanvaLink | null {
  const originalUrl = value.trim();
  const url = parseUrl(originalUrl);
  if (!url || url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  if (host === 'canva.link' || host === 'www.canva.link') {
    const match = url.pathname.match(/^\/([A-Za-z0-9_-]+)\/?$/);
    if (!match) return null;
    return {
      designId: null, token: null, shortCode: match[1],
      originalUrl, needsResolve: true,
    };
  }
  if (host !== 'canva.com' && host !== 'www.canva.com') return null;
  const match = url.pathname.match(
    /^\/design\/([A-Za-z0-9_-]+)(?:\/(?:(view|edit)|([A-Za-z0-9_-]+)\/(view|edit)))?\/?$/,
  );
  if (!match) return null;
  return {
    designId: match[1], token: match[3] ?? null, shortCode: null,
    originalUrl, needsResolve: false,
  };
}

/** ID do design quando a URL longa é do Canva; null p/ link curto/outros. */
export function canvaDesignId(value: string): string | null {
  return parseCanvaLink(value)?.designId ?? null;
}

export function canvaEmbedUrl(designId: string, page = 1, token?: string | null): string {
  const path = token ? `${designId}/${token}` : designId;
  return `https://www.canva.com/design/${path}/view?embed#${clampPages(page)}`;
}

export function canvaViewUrl(designId: string, token?: string | null): string {
  const path = token ? `${designId}/${token}` : designId;
  return `https://www.canva.com/design/${path}/view`;
}

/**
 * Link do CapCut (só vídeo): compartilhamento do app (capcut.com/t/…,
 * /tv2/…), página do template/vídeo (/template-detail/…, /watch/…),
 * apresentação/revisão e código de incorporação colado inteiro.
 * A página do CapCut bloqueia iframe de terceiros (frame-ancestors
 * 'self'), então o preview resolve o arquivo de vídeo no servidor
 * (/api/resolve-capcut, og:video da página pública) e toca nativo,
 * igual ao vídeo direto — autoplay mudo, loop e botão de som.
 */
export function parseCapCutLink(value: string): string | null {
  let raw = value.trim();
  const iframe = raw.match(/<iframe[^>]+src=["']([^"']+)["']/i);
  if (iframe) raw = iframe[1];
  const url = parseUrl(raw);
  if (!url || url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  if (host !== 'capcut.com' && host !== 'www.capcut.com'
    && host !== 'capcutshare.com' && host !== 'www.capcutshare.com') return null;
  if (/^\/(t|tv2|template-detail|watch|presentation|share|player|embed)(\/|$)/.test(url.pathname)
    || url.searchParams.has('template_id')) return raw;
  return null;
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

export type PostMediaKind = 'none' | 'canva' | 'capcut' | 'images' | 'video' | 'invalid';
export interface PostMedia {
  kind: PostMediaKind;
  /** URLs de imagem válidas (kind === 'images'). */
  urls: string[];
  /** ID do design (kind === 'canva'); null se link curto não resolvido. */
  canvaId: string | null;
  /** Token de compartilhamento do Canva, quando presente no link longo. */
  canvaToken: string | null;
  /** Link do Canva como foi colado/salvo (kind === 'canva'). */
  canvaUrl: string | null;
  /** true quando é canva.link e o preview precisa resolver o redirect. */
  canvaNeedsResolve: boolean;
  /** Link do CapCut como foi colado/salvo (kind === 'capcut'). */
  capcutUrl: string | null;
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
    return { kind: 'none', urls: [], canvaId: null, canvaToken: null, canvaUrl: null, canvaNeedsResolve: false, capcutUrl: null, totalPages: 1, invalidParts: [] };
  }
  const canva = parseCanvaLink(parts[0]);
  if (canva) {
    const total = clampPages(pagesOverride ?? parsePostPages(checklist) ?? 1);
    return {
      kind: 'canva', urls: [], canvaId: canva.designId,
      canvaToken: canva.token, canvaUrl: canva.originalUrl,
      canvaNeedsResolve: canva.needsResolve, capcutUrl: null, totalPages: total, invalidParts: [],
    };
  }
  const capcut = parseCapCutLink(parts[0]);
  if (capcut) {
    return {
      kind: 'capcut', urls: [], canvaId: null, canvaToken: null, canvaUrl: null,
      canvaNeedsResolve: false, capcutUrl: capcut, totalPages: 1, invalidParts: [],
    };
  }
  const urls: string[] = [];
  const invalidParts: string[] = [];
  for (const part of parts) {
    if (parseUrl(part)) urls.push(part);
    else invalidParts.push(part);
  }
  if (!urls.length) {
    return { kind: 'invalid', urls: [], canvaId: null, canvaToken: null, canvaUrl: null, canvaNeedsResolve: false, capcutUrl: null, totalPages: 1, invalidParts };
  }
  if (urls.length === 1 && isVideoUrl(urls[0])) {
    return { kind: 'video', urls, canvaId: null, canvaToken: null, canvaUrl: null, canvaNeedsResolve: false, capcutUrl: null, totalPages: 1, invalidParts };
  }
  return {
    kind: 'images',
    urls,
    canvaId: null,
    canvaToken: null,
    canvaUrl: null,
    canvaNeedsResolve: false,
    totalPages: urls.length > 1 ? urls.length : 1,
    capcutUrl: null,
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
  if (media.kind === 'canva') {
    const pages = media.totalPages > 1 ? ` (carrossel com ${media.totalPages} páginas)` : '';
    // Link longo vira /view limpo (com token); link curto vai como foi
    // salvo — ele já abre o design para quem recebe.
    const url = media.canvaId
      ? canvaViewUrl(media.canvaId, media.canvaToken)
      : media.canvaUrl;
    return url ? [`Arte (Canva)${pages}: ${url}`] : [];
  }
  if (media.kind === 'capcut' && media.capcutUrl) return [`Vídeo (CapCut): ${media.capcutUrl}`];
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
