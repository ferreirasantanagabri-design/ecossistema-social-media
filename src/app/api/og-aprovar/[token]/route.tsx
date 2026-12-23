import { ImageResponse } from 'next/og';
import sharp from 'sharp';
import { approvalClientIdentity } from '@/lib/approvalClient';
import { fetchPublicImage } from '@/lib/publicImage';
import { cleanLogoPixels } from '@/lib/logoClean';
import { dominantLogoColor } from '@/lib/ogLogoBg';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/* WhatsApp descarta og:image acima de ~300 KB (e demora): logo
   fotográfica/opaca (ex.: Big) em PNG 1200×1200 passa disso e a
   prévia nasce SEM imagem, mesmo com título certo e rota 200 —
   logs de 23/12 10:41 sem erro na rota confirmam. Por isso o PNG
   final é medido e, se passar do teto, re-renderiza menor até
   caber: tile igual, só a resolução cai (thumbnail do WhatsApp
   tem ~300px, 600px segue nítido). Vale pra qualquer cliente. */
const MAX_OG_BYTES = 280 * 1024;
/* 600×600 pra TODOS (receita West): thumbnail do WhatsApp tem
   ~300px, 600 segue nítido em retina. Em 23/12 10:59 a Big
   renderizou 1200×1200 em 3,2s (raster extraído de 579 KB,
   PNG final 217.592 bytes, dentro do teto) e o WhatsApp
   descartou a imagem pela demora — prévia sem logo mesmo com
   extração e tamanho certos. Canvas menor = render rápido. */
const OG_SIZES = [600, 500, 400, 320, 260];

/* Prévia do link de aprovação (WhatsApp & cia.): QUADRADA 600×600,
   exatamente o tile do card do cliente — logo cadastrada (área do
   cliente se houver, senão a principal) ocupando o frame inteiro
   sobre o fundo cadastrado (logoBg, senão cor do cliente), cantos
   arredondados elegantes, SEM texto competindo. A versão 1200×630
   encolhia a logo numa caixa de 840×340 com nome embaixo e o
   WhatsApp ainda recortava o centro: perdia qualidade e não era a
   logo do card (Gabriel, 23/12). Quadrada, a thumbnail do WhatsApp
   mostra a imagem inteira sem cortar a logo. SVG é rasterizado
   pelo next/og no tamanho final (WhatsApp não aceita SVG em
   og:image). Token inválido/sem logo: iniciais sobre navy, sem
   vazar nada. O WhatsApp cacheia a prévia por URL — link novo
   nasce certo, link já compartilhado pode manter a prévia antiga. */

const MAX_LOGO_BYTES = 8 * 1024 * 1024;
/* Respiro igual ao card do cliente com fundo cadastrado
   (.client-logo.logo-has-bg img { padding: 7% }): logo em 86% do
   tile, fundo cadastrado aparecendo em volta. Sem fundo escolhido,
   96% (frame quase inteiro, como antes). */
const LOGO_BOX_RATIO_BG = 0.86;
const LOGO_BOX_RATIO = 1152 / 1200;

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

/* SVG com imagem raster embutida (ex.: logo da Big, 798 KB em
   23/12): o renderizador do next/og NÃO desenha o <image> embutido
   nem filtros/máscaras — PNG final saiu com 8 KB, só o fundo
   vermelho, logo sumida. Extrai a maior imagem embutida e usa ela
   direto como logo (é o desenho real cadastrado). SVG vetorial de
   verdade (paths, ex.: West Garden) segue renderizando como vetor. */
function extractEmbeddedRaster(svgText: string): { src: string; type: string; bytes: number } | null {
  const matches = [...svgText.matchAll(/<image[^>]+(?:href|xlink:href)\s*=\s*["'](data:image\/([a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+))["']/gi)];
  if (!matches.length) return null;
  const largest = matches.sort((a, b) => b[3].length - a[3].length)[0];
  const base64 = largest[3].replace(/\s+/g, '');
  return {
    src: `data:image/${largest[2]};base64,${base64}`,
    type: `image/${largest[2]}`,
    bytes: Math.floor(base64.length * 3 / 4),
  };
}

/* Mesma limpeza no pixel do card (lib/logoClean), no servidor:
   logo raster opaca (ex.: circular da Big extraída do SVG, cantos
   brancos) cobria o fundo cadastrado inteiro e a prévia saía sem
   o fundozinho vermelho (Gabriel, 23/12). Remove a borda clara
   conectada às bordas e apara — fundo cadastrado aparece atrás,
   igual ao card. Vetor de verdade não passa por aqui. Falha =
   logo original, nunca quebra a prévia. */
async function cleanRasterLogo(
  buffer: Buffer,
): Promise<{ src: string; natural: { w: number; h: number }; bytes: number } | null> {
  try {
    const { data, info } = await sharp(buffer)
      .resize({ width: 768, height: 768, fit: 'inside', withoutEnlargement: true })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const cleaned = cleanLogoPixels(
      new Uint8ClampedArray(data), info.width, info.height,
    );
    if (!cleaned.pixels) return null;
    const png = await sharp(Buffer.from(cleaned.pixels), {
      raw: { width: cleaned.width, height: cleaned.height, channels: 4 },
    }).png().toBuffer();
    console.info(`[og-aprovar] logo limpa no pixel: ${cleaned.removed} px de borda removidos`);
    return {
      src: `data:image/png;base64,${png.toString('base64')}`,
      natural: { w: cleaned.width, h: cleaned.height },
      bytes: png.byteLength,
    };
  } catch (error) {
    console.error(`[og-aprovar] limpeza da logo falhou: ${error instanceof Error ? error.message : 'erro'}`);
    return null;
  }
}

function fitLogo(natural: { w: number; h: number } | null, canvas: number, boxRatio = LOGO_BOX_RATIO) {
  const box = canvas * boxRatio;
  const ratio = natural && natural.w > 0 && natural.h > 0 ? natural.w / natural.h : 1;
  let width = box;
  let height = width / ratio;
  if (height > box) {
    height = box;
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
  let background = client?.logoBg ?? client?.color ?? '#11114e';
  const name = client?.name ?? 'Portal de Aprovação';

  let logo: { src: string; natural: { w: number; h: number } | null; bytes: number } | null = null;
  if (client?.logoUrl) {
    // data: URI cadastrada direto; https passa pela trava anti-SSRF.
    if (client.logoUrl.startsWith('data:image/') && client.logoUrl.length < MAX_LOGO_BYTES * 1.4) {
      const comma = client.logoUrl.indexOf(',');
      const type = client.logoUrl.slice(5, client.logoUrl.indexOf(';'));
      const bytes = Buffer.from(client.logoUrl.slice(comma + 1), 'base64');
      const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      logo = { src: client.logoUrl, natural: naturalSize(buffer, type), bytes: bytes.byteLength };
      if (type.includes('svg')) {
        const embedded = extractEmbeddedRaster(bytes.toString('utf8'));
        if (embedded) {
          const raster = Buffer.from(embedded.src.split(',')[1], 'base64');
          const rasterBuffer = raster.buffer.slice(raster.byteOffset, raster.byteOffset + raster.byteLength);
          logo = { src: embedded.src, natural: naturalSize(rasterBuffer, embedded.type), bytes: embedded.bytes };
          console.info(`[og-aprovar] SVG com raster embutido ${embedded.type} ${embedded.bytes} bytes`);
        }
      }
    } else {
      const fetched = await fetchPublicImage(client.logoUrl, MAX_LOGO_BYTES);
      if (!fetched.ok) {
        console.error(`[og-aprovar] logo não carregou: ${fetched.error}`);
      }
      if (fetched.ok) {
        const base64 = Buffer.from(fetched.buffer).toString('base64');
        logo = {
          src: `data:${fetched.type};base64,${base64}`,
          natural: naturalSize(fetched.buffer, fetched.type), bytes: fetched.buffer.byteLength,
        };
        console.info(`[og-aprovar] logo ${fetched.type} ${fetched.buffer.byteLength} bytes`);
        if (fetched.type.includes('svg')) {
          const embedded = extractEmbeddedRaster(Buffer.from(fetched.buffer).toString('utf8'));
          if (embedded) {
            const raster = Buffer.from(embedded.src.split(',')[1], 'base64');
            const rasterBuffer = raster.buffer.slice(raster.byteOffset, raster.byteOffset + raster.byteLength);
            logo = { src: embedded.src, natural: naturalSize(rasterBuffer, embedded.type), bytes: embedded.bytes };
            console.info(`[og-aprovar] SVG com raster embutido ${embedded.type} ${embedded.bytes} bytes`);
          }
        }
      }
    }
  }

  /* Logo raster (não vetor): limpa cantos/borda clara no pixel pra
     o fundo cadastrado aparecer atrás, igual ao card. */
  if (logo && !logo.src.startsWith('data:image/svg')) {
    const cleaned = await cleanRasterLogo(
      Buffer.from(logo.src.split(',')[1] ?? '', 'base64'),
    );
    if (cleaned) logo = cleaned;
  }
  /* Respiro do card sempre: fundo (logoBg, senão cor do cliente)
     visível em volta da logo pra todo cliente, mesmo se o logoBg
     ainda não viajar no bundle (SQL cumulativo pendente). */
  /* logoBg cadastrado ainda não viaja sem o SQL cumulativo e a cor
     do cliente pode ser escura (Big: cantos pretos no print de
     23/12 11:10, fundo vermelho do card ausente). Sem logoBg, o
     fundo deriva da cor dominante da própria logo raster. */
  let derivedBg: string | null = null;
  if (!client?.logoBg && logo && !logo.src.startsWith('data:image/svg')) {
    derivedBg = await dominantLogoColor(
      Buffer.from(logo.src.split(',')[1] ?? '', 'base64'),
    );
    if (derivedBg) background = derivedBg;
  }
  console.info(`[og-aprovar] fundo logoBg=${client?.logoBg ?? 'ausente'} corCliente=${client?.color ?? 'ausente'} derivado=${derivedBg ?? 'nenhum'} usado=${background}`);
  const foreground = textOn(background);
  const boxRatio = logo ? LOGO_BOX_RATIO_BG : LOGO_BOX_RATIO;

  const render = (canvas: number) => new ImageResponse(
    (
      <div style={{
        width: '100%', height: '100%', display: 'flex',
        alignItems: 'center', justifyContent: 'center',
        /* Fundo cadastrado preenche o tile INTEIRO, cantos inclusos:
           antes os cantos fora do raio eram transparentes e o
           WhatsApp mostrava branco/preto neles (Gabriel, 23/12). */
        backgroundColor: background,
      }}>
        <div style={{
          width: canvas, height: canvas, display: 'flex',
          alignItems: 'center', justifyContent: 'center',
          backgroundColor: background, borderRadius: Math.round(canvas * 0.22),
          overflow: 'hidden',
        }}>
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo.src} {...fitLogo(logo.natural, canvas, boxRatio)} alt="" />
          ) : (
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              width: canvas * 0.47, height: canvas * 0.47,
              borderRadius: canvas * 0.47,
              border: `${Math.max(4, Math.round(canvas / 120))}px solid ${foreground}`,
              color: foreground, fontSize: canvas * 0.2, fontWeight: 700,
            }}>
              {initials(name)}
            </div>
          )}
        </div>
      </div>
    ),
    { width: canvas, height: canvas },
  );

  const startedAt = Date.now();
  let png: ArrayBuffer | null = null;
  let usedCanvas = OG_SIZES[0];
  for (const canvas of OG_SIZES) {
    usedCanvas = canvas;
    const raw = await render(canvas).arrayBuffer();
    /* Flatten opaco no fundo: canto transparente vira preto/branco
       no WhatsApp conforme o tema — tile é cheio, igual ao card. */
    const flat = await sharp(Buffer.from(raw))
      .flatten({ background }).png().toBuffer();
    png = flat.buffer.slice(flat.byteOffset, flat.byteOffset + flat.byteLength);
    if (png.byteLength <= MAX_OG_BYTES) break;
  }
  console.info(`[og-aprovar] PNG final ${png?.byteLength ?? 0} bytes canvas ${usedCanvas} render ${Date.now() - startedAt}ms logo ${logo?.natural ? `${logo.natural.w}x${logo.natural.h}` : 'sem-dimensao'}`);
  return new Response(png, {
    headers: {
      'Content-Type': 'image/png',
      // Prévia genérica (identidade/logo indisponível) NÃO cacheia:
      // falha transitória não pode prender a imagem errada por 1h
      // no CDN nem no WhatsApp. Com logo, cache normal.
      'Cache-Control': logo
        ? 'public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800'
        : 'no-store, max-age=0',
    },
  });
}
