import { PWA_ICONS } from '@/lib/pwaIcons';

/**
 * Serve os ícones PWA (PNG de verdade) embutidos em src/lib/pwaIcons.ts.
 * O manifest, o apple-touch-icon padrão e a notificação push apontam
 * pra cá. Cache longo: o conteúdo só muda com deploy novo.
 */
export const runtime = 'nodejs';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ name: string }> },
) {
  const { name } = await params;
  const base64 = PWA_ICONS[name];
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
