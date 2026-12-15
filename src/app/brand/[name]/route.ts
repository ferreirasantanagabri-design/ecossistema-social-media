import { BRAND_LOGOS } from '@/lib/brandLogos';

/**
 * Serve as logos Kaules em PNG transparente de alta resolução
 * embutidas em src/lib/brandLogos.ts (topo mobile/desktop, login,
 * home, preview de Configurações). Nome versionado (-v3) +
 * cache longo: o conteúdo só muda com deploy novo.
 */
export const runtime = 'nodejs';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ name: string }> },
) {
  const { name } = await params;
  const base64 = BRAND_LOGOS[name];
  if (!base64) {
    return new Response('Not found', { status: 404 });
  }
  return new Response(Buffer.from(base64, 'base64'), {
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
}
