import { NextResponse } from 'next/server';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/* Proxy same-origin da logo do cliente (19/12): a limpeza no pixel
   (logoClean) precisa ler os pixels em canvas; logo hospedada sem
   CORS bloquearia a leitura. Esta rota busca a imagem no servidor e
   devolve os bytes da mesma origem.
   Segurança (anti-SSRF): só https, sem credenciais, porta padrão,
   hostname público — IP literal e resolução DNS são conferidos
   contra faixas privadas/reservadas em CADA redirect (máx. 3), só
   content-type de imagem e teto de 5 MB. */

const MAX_BYTES = 20 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 8000;

function isPrivateIp(ip: string): boolean {
  if (ip.includes(':')) {
    const low = ip.toLowerCase();
    return low === '::1' || low.startsWith('fe80') || low.startsWith('fc')
      || low.startsWith('fd') || low.startsWith('::ffff:127.')
      || low.startsWith('::ffff:10.') || low.startsWith('::ffff:192.168.');
  }
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
  const [a, b] = parts;
  return a === 0 || a === 10 || a === 127 || a >= 224
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168)
    || (a === 169 && b === 254)
    || (a === 100 && b >= 64 && b <= 127)
    || (a === 198 && (b === 18 || b === 19));
}

async function assertPublicHttps(raw: string): Promise<URL | null> {
  let url: URL;
  try { url = new URL(raw); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  if (url.port && url.port !== '443') return null;
  const host = url.hostname.toLowerCase();
  if (!host.includes('.') || host.endsWith('.local') || host.endsWith('.internal')) return null;
  if (isIP(host)) return isPrivateIp(host) ? null : url;
  try {
    const records = await lookup(host, { all: true });
    if (!records.length || records.some((r) => isPrivateIp(r.address))) return null;
  } catch { return null; }
  return url;
}

function failure(status: number, error: string) {
  return NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get('url') ?? '';
  if (!raw || raw.length > 2048) return failure(400, 'LOGO_URL_INVALID');
  let url = await assertPublicHttps(raw);
  if (!url) return failure(400, 'LOGO_URL_BLOCKED');

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    let response: Response;
    try {
      response = await fetch(url, {
        redirect: 'manual',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { accept: 'image/*' },
      });
    } catch { return failure(502, 'LOGO_FETCH_FAILED'); }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location || hop === MAX_REDIRECTS) return failure(502, 'LOGO_REDIRECT_FAILED');
      url = await assertPublicHttps(new URL(location, url).toString());
      if (!url) return failure(400, 'LOGO_URL_BLOCKED');
      continue;
    }
    if (!response.ok) return failure(502, 'LOGO_FETCH_FAILED');
    const type = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    if (!type.startsWith('image/')) return failure(415, 'LOGO_NOT_IMAGE');
    const declared = Number(response.headers.get('content-length') ?? 0);
    if (declared > MAX_BYTES) return failure(413, 'LOGO_TOO_LARGE');
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength > MAX_BYTES) return failure(413, 'LOGO_TOO_LARGE');
    return new NextResponse(buffer, {
      headers: {
        'Content-Type': type,
        'Cache-Control': 'public, max-age=86400, s-maxage=86400',
      },
    });
  }
  return failure(502, 'LOGO_REDIRECT_FAILED');
}
