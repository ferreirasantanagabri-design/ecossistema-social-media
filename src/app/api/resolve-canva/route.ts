import { NextResponse } from 'next/server';
import { canvaEmbedUrl, canvaViewUrl, parseCanvaLink, type CanvaLink } from '@/lib/media';
import { countCanvaPages } from '@/lib/canvaEmbed';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Resolve link curto do Canva (canva.link/CODIGO) para o design real.
 *
 * O botão Compartilhar do Canva gera canva.link, que responde 301 para
 * canva.com/design/ID/TOKEN/edit. O navegador não consegue ler esse
 * redirect (CORS), então a resolução acontece aqui, no servidor.
 *
 * Segurança (anti-SSRF): allowlist estrita — só https, sem credenciais nem
 * porta fora do padrão, hosts exatamente canva.link / www.canva.link /
 * canva.com / www.canva.com, e cada redirect é revalidado antes de seguir.
 * Nenhum outro host é buscado. Rota pública (o portal do cliente usa sem
 * login), mas ela só devolve ID/token/embed de link do próprio Canva.
 */
const ALLOWED_HOSTS = new Set(['canva.link', 'www.canva.link', 'canva.com', 'www.canva.com']);
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 6000;

function isAllowedCanvaUrl(url: URL): boolean {
  return url.protocol === 'https:'
    && ALLOWED_HOSTS.has(url.hostname.toLowerCase())
    && !url.username && !url.password
    && (!url.port || url.port === '443')
    && parseCanvaLink(url.toString()) !== null;
}

async function fetchPageCount(link: CanvaLink): Promise<number | null> {
  if (!link.designId) return null;
  try {
    const target = `https://www.canva.com/design/${link.designId}${link.token ? `/${link.token}` : ''}/view?embed`;
    const response = await fetch(target, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
      },
      signal: AbortSignal.timeout(10000),
      cache: 'no-store',
    });
    if (!response.ok) return null;
    const html = await response.text();
    if (html.length > 4_000_000) return null;
    return countCanvaPages(html);
  } catch { return null; }
}

/**
 * Dimensões reais da página do design (proporção da arte) pelo oEmbed
 * oficial do Canva — devolve width/height do design (ex.: 1080×1080,
 * 1080×1350, 1080×1920). É o que faz o preview se adaptar ao
 * dimensionamento da arte em vez de forçar a proporção do formato.
 */
async function fetchDesignSize(link: CanvaLink): Promise<{ width: number; height: number; thumbnail: string | null } | null> {
  if (!link.designId) return null;
  try {
    const view = canvaViewUrl(link.designId, link.token);
    const response = await fetch(
      `https://www.canva.com/_oembed?url=${encodeURIComponent(view)}`,
      {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(8000),
        cache: 'no-store',
      },
    );
    if (!response.ok) return null;
    const data = await response.json() as {
      width?: unknown; height?: unknown; thumbnail_url?: unknown;
    };
    const width = Number(data.width);
    const height = Number(data.height);
    if (!Number.isFinite(width) || !Number.isFinite(height)) return null;
    const ratio = width / height;
    if (width < 50 || height < 50 || ratio < 0.2 || ratio > 5) return null;
    /* Miniatura oficial da primeira página (listas do gestor):
       só aceita host do próprio Canva. */
    let thumbnail: string | null = null;
    if (typeof data.thumbnail_url === 'string') {
      try {
        const t = new URL(data.thumbnail_url);
        if (t.protocol === 'https:'
          && (t.hostname === 'canva.com' || t.hostname.endsWith('.canva.com'))) {
          thumbnail = t.toString();
        }
      } catch { /* thumbnail ilegível: segue sem */ }
    }
    return { width: Math.round(width), height: Math.round(height), thumbnail };
  } catch { return null; }
}

async function success(link: CanvaLink, withPages = false, withMeta = false) {
  if (!link.designId) return null;
  const [pages, size] = await Promise.all([
    withPages ? fetchPageCount(link) : Promise.resolve(null),
    withMeta || withPages ? fetchDesignSize(link) : Promise.resolve(null),
  ]);
  return NextResponse.json(
    {
      ...(pages ? { pages } : {}),
      ...(size ? { width: size.width, height: size.height, ...(size.thumbnail ? { thumbnail: size.thumbnail } : {}) } : {}),
      designId: link.designId,
      token: link.token,
      embedUrl: canvaEmbedUrl(link.designId, 1, link.token).replace(/#\d+$/, ''),
      viewUrl: canvaViewUrl(link.designId, link.token),
    },
    {
      headers: {
        // O destino de um canva.link é estável; cache de 1h no CDN e no
        // navegador evita resolver de novo a cada preview/portal.
        // Dimensões do design praticamente não mudam: meta pode
        // viver 1 dia no CDN. Páginas (editor) seguem frescas (60s).
        'Cache-Control': withPages
          ? 'private, max-age=60'
          : withMeta
            ? 'public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800'
            : 'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400',
      },
    },
  );
}

function failure(status: number, error: string) {
  return NextResponse.json(
    { error },
    { status, headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const raw = params.get('url') ?? '';
  const withPages = params.get('pages') === '1';
  const withMeta = params.get('meta') === '1';
  if (!raw || raw.length > 2048) return failure(400, 'CANVA_URL_INVALID');

  let current: URL;
  try {
    current = new URL(raw.trim());
  } catch {
    return failure(400, 'CANVA_URL_INVALID');
  }
  if (!isAllowedCanvaUrl(current)) return failure(400, 'CANVA_URL_NOT_ALLOWED');

  const initial = parseCanvaLink(current.toString());
  if (!initial) return failure(400, 'CANVA_URL_INVALID');
  // Link longo já traz ID (e token): nada para buscar.
  if (!initial.needsResolve) {
    const response = await success(initial, withPages, withMeta);
    return response ?? failure(400, 'CANVA_URL_INVALID');
  }

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    let response: Response;
    try {
      response = await fetch(current.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; EcossistemaSocialMedia/1.0)',
          Accept: 'text/html,application/xhtml+xml',
        },
        cache: 'no-store',
      });
    } catch {
      return failure(502, 'CANVA_RESOLVE_FAILED');
    }
    // Não precisamos do corpo; libera a conexão.
    await response.body?.cancel().catch(() => undefined);

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) return failure(502, 'CANVA_RESOLVE_FAILED');
      let next: URL;
      try {
        next = new URL(location, current);
      } catch {
        return failure(502, 'CANVA_RESOLVE_FAILED');
      }
      if (!isAllowedCanvaUrl(next)) return failure(502, 'CANVA_REDIRECT_NOT_ALLOWED');
      const link = parseCanvaLink(next.toString());
      if (link && !link.needsResolve) {
        const ok = await success(link, withPages, withMeta);
        return ok ?? failure(502, 'CANVA_RESOLVE_FAILED');
      }
      current = next;
      continue;
    }

    if (response.ok) {
      const link = parseCanvaLink(response.url || current.toString());
      if (link && !link.needsResolve) {
        const ok = await success(link, withPages, withMeta);
        return ok ?? failure(502, 'CANVA_RESOLVE_FAILED');
      }
    }
    return failure(502, 'CANVA_RESOLVE_FAILED');
  }
  return failure(502, 'CANVA_TOO_MANY_REDIRECTS');
}
