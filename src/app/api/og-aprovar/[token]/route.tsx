import { ImageResponse } from 'next/og';
import { approvalClientIdentity } from '@/lib/approvalClient';
import { fetchPublicImage } from '@/lib/publicImage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const size = { width: 1200, height: 630 };

/* Prévia do link de aprovação (WhatsApp & cia.): PNG 1200×630 na cor
   SÓLIDA do cliente com a logo dele centralizada, sem distorcer —
   logo da área do cliente se houver, senão a principal. No portal a
   logo vai sem placa; aqui o fundo sólido é o que torna a logo
   legível na prévia (logo branca/transparente some no branco do
   WhatsApp). Se Gabriel escolheu cor de fundo pra logo, ela manda.
   SVG é rasterizado pelo next/og (WhatsApp não aceita SVG em
   og:image). Token inválido/sem logo: iniciais + nome genérico,
   sem vazar nada. O WhatsApp cacheia a prévia por URL — link novo
   nasce certo, link já compartilhado pode manter a prévia antiga. */

const MAX_LOGO_BYTES = 8 * 1024 * 1024;
const LOGO_BOX = { width: 840, height: 340 };

/** Dimensões naturais da logo (SVG/PNG/JPEG/WebP/GIF) pra encaixar
 *  sem distorcer; null = assume quadrada. */
function naturalSize(buffer: ArrayBuffer, type: string): { w: number; h: number } | null {
  const bytes = new Uint8Array(buffer);
  try {
    if (type.includes('svg')) {
      const head = new TextDecoder().decode(bytes.subarray(0, 4096));
      const viewBox = head.match(/viewBox\s*=\s*["']\s*[\d.+-]+\s+[\d.+-]+\s+([\d.]+)\s+([\d.]+)/);
      if (viewBox) return { w: Number(viewBox[1]), h: Number(viewBox[2]) };
      const w = head.match(/<svg[^>]*\swidth\s*=\s*["']([\d.]+)/);
      const h = head.match(/<svg[^>]*\sheight\s*=\s*["']([\d.]+)/);
      if (w && h) return { w: Number(w[1]), h: Number(h[1]) };
      return null;
    }
    const view = new DataView(buffer);
    if (type.includes('png') && bytes.length > 24) {
      return { w: view.getUint32(16), h: view.getUint32(20) };
    }
    if (type.includes('gif') && bytes.length > 10) {
      return { w: view.getUint16(6, true), h: view.getUint16(8, true) };
    }
    if (type.includes('webp') && bytes.length > 30) {
      const chunk = new TextDecoder().decode(bytes.subarray(12, 16));
      if (chunk === 'VP8X') {
        const w = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
        const h = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
        return { w, h };
      }
      if (chunk === 'VP8 ') {
        return { w: view.getUint16(26, true) & 0x3fff, h: view.getUint16(28, true) & 0x3fff };
      }
      if (chunk === 'VP8L') {
        const bits = view.getUint32(21, true);
        return { w: 1 + (bits & 0x3fff), h: 1 + ((bits >> 14) & 0x3fff) };
      }
      return null;
    }
    if ((type.includes('jpeg') || type.includes('jpg')) && bytes.length > 4) {
      let offset = 2;
      while (offset + 9 < bytes.length) {
        if (bytes[offset] !== 0xff) { offset += 1; continue; }
        const marker = bytes[offset + 1];
        const length = view.getUint16(offset + 2);
        if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
          return { w: view.getUint16(offset + 7), h: view.getUint16(offset + 5) };
        }
        offset += 2 + length;
      }
    }
  } catch { /* cai no quadrado */ }
  return null;
}

function fitLogo(natural: { w: number; h: number } | null) {
  const ratio = natural && natural.w > 0 && natural.h > 0 ? natural.w / natural.h : 1;
  let width = LOGO_BOX.width;
  let height = width / ratio;
  if (height > LOGO_BOX.height) {
    height = LOGO_BOX.height;
    width = height * ratio;
  }
  return { width: Math.round(width), height: Math.round(height) };
}

/** Texto legível sobre o fundo: branco em fundo escuro, navy em claro. */
function textOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
    .map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.35 ? '#11114e' : '#ffffff';
}

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2)
    .map((part) => part[0]!.toUpperCase()).join('') || 'K';
}

/* Rota explícita (não a convenção opengraph-image) pra URL absoluta
   do og:image ser exatamente o domínio público do site. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const client = await approvalClientIdentity((await params).token);
  const background = client?.logoBg ?? client?.color ?? '#11114e';
  const foreground = textOn(background);
  const name = client?.name ?? 'Portal de Aprovação';

  let logo: { src: string; width: number; height: number } | null = null;
  if (client?.logoUrl) {
    // data: URI cadastrada direto; https passa pela trava anti-SSRF.
    if (client.logoUrl.startsWith('data:image/') && client.logoUrl.length < MAX_LOGO_BYTES * 1.4) {
      const comma = client.logoUrl.indexOf(',');
      const type = client.logoUrl.slice(5, client.logoUrl.indexOf(';'));
      const bytes = Buffer.from(client.logoUrl.slice(comma + 1), 'base64');
      const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      logo = { src: client.logoUrl, ...fitLogo(naturalSize(buffer, type)) };
    } else {
      const fetched = await fetchPublicImage(client.logoUrl, MAX_LOGO_BYTES);
      if (!fetched.ok) {
        console.error(`[og-aprovar] logo não carregou: ${fetched.error}`);
      }
      if (fetched.ok) {
        const base64 = Buffer.from(fetched.buffer).toString('base64');
        logo = {
          src: `data:${fetched.type};base64,${base64}`,
          ...fitLogo(naturalSize(fetched.buffer, fetched.type)),
        };
      }
    }
  }

  return new ImageResponse(
    (
      <div style={{
        width: '100%', height: '100%', display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center', gap: 44,
        backgroundColor: background, padding: 64,
      }}>
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo.src} width={logo.width} height={logo.height} alt="" />
        ) : (
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            width: 300, height: 300, borderRadius: 300,
            border: `6px solid ${foreground}`, color: foreground,
            fontSize: 128, fontWeight: 700,
          }}>
            {initials(name)}
          </div>
        )}
        <div style={{
          display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10,
          color: foreground, textAlign: 'center',
        }}>
          <div style={{ fontSize: 56, fontWeight: 700, lineHeight: 1.1 }}>{name}</div>
          {client ? (
            <div style={{ fontSize: 30, opacity: 0.82 }}>Portal de Aprovação</div>
          ) : null}
        </div>
      </div>
    ),
    {
      ...size,
      headers: {
        // Prévia genérica (identidade/logo indisponível) NÃO cacheia:
        // falha transitória não pode prender a imagem errada por 1h
        // no CDN nem no WhatsApp. Com logo, cache normal.
        'Cache-Control': logo
          ? 'public, max-age=3600, s-maxage=3600'
          : 'no-store, max-age=0',
      },
    },
  );
}
