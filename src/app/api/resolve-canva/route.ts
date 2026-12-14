import { NextResponse } from 'next/server';
import { canvaEmbedUrl, canvaViewUrl, parseCanvaLink, type CanvaLink } from '@/lib/media';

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

function success(link: CanvaLink) {
  if (!link.designId) return null;
  return NextResponse.json(
    {
      designId: link.designId,
      token: link.token,
      embedUrl: canvaEmbedUrl(link.designId, 1, link.token).replace(/#\d+$/, ''),
      viewUrl: canvaViewUrl(link.designId, link.token),
    },
    {
      headers: {
        // O destino de um canva.link é estável; cache de 1h no CDN e no
        // navegador evita resolver de novo a cada preview/portal.
        'Cache-Control': 'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400',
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
  const raw = new URL(request.url).searchParams.get('url') ?? '';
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
    const response = success(initial);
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
        const ok = success(link);
        return ok ?? failure(502, 'CANVA_RESOLVE_FAILED');
      }
      current = next;
      continue;
    }

    if (response.ok) {
      const link = parseCanvaLink(response.url || current.toString());
      if (link && !link.needsResolve) {
        const ok = success(link);
        return ok ?? failure(502, 'CANVA_RESOLVE_FAILED');
      }
    }
    return failure(502, 'CANVA_RESOLVE_FAILED');
  }
  return failure(502, 'CANVA_TOO_MANY_REDIRECTS');
}
