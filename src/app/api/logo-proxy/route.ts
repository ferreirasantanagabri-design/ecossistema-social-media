import { NextResponse } from 'next/server';
import { fetchPublicImage } from '@/lib/publicImage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/* Proxy same-origin da logo do cliente (19/12): a limpeza no pixel
   (logoClean) precisa ler os pixels em canvas; logo hospedada sem
   CORS bloquearia a leitura. Esta rota busca a imagem no servidor e
   devolve os bytes da mesma origem. A trava anti-SSRF vive em
   src/lib/publicImage.ts (compartilhada com a imagem OG do portal). */

const MAX_BYTES = 20 * 1024 * 1024;

function failure(status: number, error: string) {
  return NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get('url') ?? '';
  const result = await fetchPublicImage(raw, MAX_BYTES);
  if (!result.ok) return failure(result.status, result.error);
  return new NextResponse(result.buffer, {
    headers: {
      'Content-Type': result.type,
      'Cache-Control': 'public, max-age=86400, s-maxage=86400',
    },
  });
}
