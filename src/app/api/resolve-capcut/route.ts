import { NextResponse } from 'next/server';
import { parseCapCutLink } from '@/lib/media';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Resolve link do CapCut para o arquivo de vídeo tocável no preview.
 *
 * A página pública do CapCut bloqueia iframe de terceiros
 * (CSP frame-ancestors 'self'), então não dá para embutir o player
 * deles. Mas a página compartilhada expõe og:video (MP4 do CDN do
 * CapCut) — buscamos aqui no servidor e o preview toca nativo:
 * autoplay mudo em loop, botão de som, tela cheia, igual ao Canva
 * em qualidade e sem a moldura do site deles.
 *
 * Segurança (anti-SSRF): allowlist estrita de hosts do CapCut, cada
 * redirect revalidado, corpo limitado e o vídeo devolvido só se for
 * https de CDN conhecido do CapCut/TikTok. Rota pública (portal sem
 * login), devolve só a URL do vídeo/capa do próprio link colado.
 */
const ALLOWED_HOSTS = new Set([
  'capcut.com', 'www.capcut.com', 'capcutshare.com', 'www.capcutshare.com',
]);
const VIDEO_HOST = /(^|\.)(capcutcdn-us\.com|capcutcdn\.com|tiktokcdn-us\.com|tiktokcdn\.com|ttcdn-us\.com|capcutw\.us|capcut\.com)$/i;
const MAX_REDIRECTS = 6;
const MAX_BODY = 2_500_000;
const TIMEOUT_MS = 9000;

function isAllowed(url: URL): boolean {
  return url.protocol === 'https:'
    && ALLOWED_HOSTS.has(url.hostname.toLowerCase())
    && !url.username && !url.password
    && (!url.port || url.port === '443');
}

function failure(status: number, error: string) {
  return NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
}

/**
 * Maior variante do vídeo público: além do og:video (que pode vir em
 * qualidade reduzida, principalmente com UA mobile), a página traz o
 * JSON do player com play_addr/origin_video_info e bitrates. Varremos
 * os candidatos com largura/bitrate próximos e escolhemos o maior —
 * preview e tela cheia sempre no arquivo mais pesado que o CapCut
 * expõe publicamente, igual ao desktop.
 */
function bestCapCutVideo(html: string): string | null {
  const unescape = (s: string) => s.replace(/\\u002F/gi, '/').replace(/\\\//g, '/').replace(/&amp;/g, '&');
  const candidates: Array<{ url: string; score: number }> = [];
  const urlRe = /https:(?:\\\/\\\/|\/\/)[^"'\s<>]+/g;
  for (const m of html.matchAll(urlRe)) {
    const url = unescape(m[0]);
    if (!/video|mime_type=video|\.mp4/i.test(url)) continue;
    let parsed: URL;
    try { parsed = new URL(url); } catch { continue; }
    if (parsed.protocol !== 'https:' || !VIDEO_HOST.test(parsed.hostname)) continue;
    // Contexto ao redor da URL no JSON: largura/altura/bitrate da variante.
    const around = html.slice(Math.max(0, m.index - 400), m.index + m[0].length + 400);
    const width = Number(/"(?:width|video_width|w)"\s*:\s*(\d{3,5})/.exec(around)?.[1] ?? 0);
    const height = Number(/"(?:height|video_height|h)"\s*:\s*(\d{3,5})/.exec(around)?.[1] ?? 0);
    const bitrate = Number(/"(?:bit_rate|bitrate|bitRate)"\s*:\s*(\d{4,})/.exec(around)?.[1] ?? 0);
    const bt = Number(parsed.searchParams.get('bt') ?? 0);
    const originBonus = /origin_video_info|originVideoInfo/.test(around) ? 1e12 : 0;
    const score = originBonus + Math.max(width, height) * 1e6 + Math.max(bitrate, bt * 1000);
    candidates.push({ url, score });
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0]?.url ?? null;
}

function metaContent(html: string, property: string): string | null {
  const patterns = [
    new RegExp(`<meta[^>]+property=["']${property}["'][^>]+content=["']([^"']+)["']`, 'i'),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+property=["']${property}["']`, 'i'),
  ];
  for (const re of patterns) {
    const match = html.match(re);
    if (match) return match[1].replace(/&amp;/g, '&');
  }
  return null;
}

export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get('url') ?? '';
  if (!raw || raw.length > 4096) return failure(400, 'CAPCUT_URL_INVALID');
  const parsed = parseCapCutLink(raw);
  if (!parsed) return failure(400, 'CAPCUT_URL_NOT_ALLOWED');
  let current: URL;
  try { current = new URL(parsed); } catch { return failure(400, 'CAPCUT_URL_INVALID'); }
  if (!isAllowed(current)) return failure(400, 'CAPCUT_URL_NOT_ALLOWED');

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    let response: Response;
    try {
      response = await fetch(current.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: {
          // UA de desktop: com UA mobile o CapCut pode servir og:video
          // em qualidade reduzida; queremos sempre a maior variante.
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
        },
        cache: 'no-store',
      });
    } catch {
      return failure(502, 'CAPCUT_RESOLVE_FAILED');
    }

    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel().catch(() => undefined);
      const location = response.headers.get('location');
      if (!location) return failure(502, 'CAPCUT_RESOLVE_FAILED');
      let next: URL;
      try { next = new URL(location, current); } catch { return failure(502, 'CAPCUT_RESOLVE_FAILED'); }
      if (!isAllowed(next)) return failure(502, 'CAPCUT_REDIRECT_NOT_ALLOWED');
      current = next;
      continue;
    }
    if (!response.ok || !response.body) return failure(502, 'CAPCUT_RESOLVE_FAILED');

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY) { await reader.cancel().catch(() => undefined); break; }
      chunks.push(value);
    }
    const html = Buffer.concat(chunks).toString('utf8');
    const videoUrl = bestCapCutVideo(html)
      ?? metaContent(html, 'og:video:secure_url') ?? metaContent(html, 'og:video:url')
      ?? metaContent(html, 'og:video');
    const posterUrl = metaContent(html, 'og:image');
    if (!videoUrl) return failure(502, 'CAPCUT_VIDEO_NOT_FOUND');
    let video: URL;
    try { video = new URL(videoUrl); } catch { return failure(502, 'CAPCUT_VIDEO_NOT_FOUND'); }
    if (video.protocol !== 'https:' || !VIDEO_HOST.test(video.hostname)) {
      return failure(502, 'CAPCUT_VIDEO_NOT_FOUND');
    }
    let poster: string | null = null;
    if (posterUrl) {
      try {
        const p = new URL(posterUrl);
        if (p.protocol === 'https:' && VIDEO_HOST.test(p.hostname)) poster = p.toString();
      } catch { /* capa é opcional */ }
    }
    return NextResponse.json(
      { videoUrl: video.toString(), posterUrl: poster },
      {
        headers: {
          // URL assinada do CDN expira; cache curto evita resolver a
          // cada preview sem servir link vencido por muito tempo.
          'Cache-Control': 'public, max-age=900, s-maxage=900, stale-while-revalidate=3600',
        },
      },
    );
  }
  return failure(502, 'CAPCUT_TOO_MANY_REDIRECTS');
}
