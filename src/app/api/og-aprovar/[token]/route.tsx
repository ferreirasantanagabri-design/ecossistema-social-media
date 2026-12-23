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
/* Cantos opacos neutros conectados à borda (Big, 23/12 11:47: logo
   circular extraída do SVG é um QUADRADO de cantos PRETOS opacos;
   o fundo vivo #c7090c foi pintado e logado, mas a logo cobria o
   tile inteiro e o print saiu com cantos pretos puros). Flood fill
   da borda só por pixel parecido com a cor do canto e neutro —
   para no anel colorido/claro da logo, desenho interno intacto. */
function removeCornerFlood(source: Uint8ClampedArray, width: number, height: number) {
  const data = new Uint8ClampedArray(source);
  const px = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    return [data[i], data[i + 1], data[i + 2], data[i + 3]] as const;
  };
  const corners = [[2, 2], [width - 3, 2], [2, height - 3], [width - 3, height - 3]]
    .map(([x, y]) => px(x, y));
  if (corners.some((c) => c[3] <= 200)) return null; // já transparente
  const corner = [0, 1, 2].map((k) => corners.reduce((s, c) => s + c[k], 0) / 4);
  if (Math.max(...corner) - Math.min(...corner) > 50) return null; // canto colorido = design
  const removable = (x: number, y: number) => {
    const [r, g, b, a] = px(x, y);
    if (a <= 200) return true;
    if (Math.max(r, g, b) - Math.min(r, g, b) > 60) return false;
    return Math.hypot(r - corner[0], g - corner[1], b - corner[2]) < 80;
  };
  const seen = new Uint8Array(width * height);
  const queue: number[] = [];
  const seed = (x: number, y: number) => {
    const i = y * width + x;
    if (!seen[i] && removable(x, y)) { seen[i] = 1; queue.push(i); }
  };
  for (let x = 0; x < width; x += 1) { seed(x, 0); seed(x, height - 1); }
  for (let y = 0; y < height; y += 1) { seed(0, y); seed(width - 1, y); }
  let removed = 0;
  while (queue.length) {
    const i = queue.pop() as number;
    const x = i % width; const y = (i / width) | 0;
    if (data[i * 4 + 3] > 200) removed += 1;
    data[i * 4 + 3] = 0;
    if (x > 0) seed(x - 1, y);
    if (x < width - 1) seed(x + 1, y);
    if (y > 0) seed(x, y - 1);
    if (y < height - 1) seed(x, y + 1);
  }
  if (!removed || removed > width * height * 0.55) return null;
  let minX = width; let maxX = -1; let minY = height; let maxY = -1;
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    if (data[(y * width + x) * 4 + 3] > 10) {
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
  }
  const cropW = maxX - minX + 1; const cropH = maxY - minY + 1;
  if (cropW < width * 0.45 || cropH < height * 0.45) return null;
  const out = new Uint8ClampedArray(cropW * cropH * 4);
  for (let y = 0; y < cropH; y += 1) {
    const from = ((minY + y) * width + minX) * 4;
    out.set(data.subarray(from, from + cropW * 4), y * cropW * 4);
  }
  return { pixels: out, width: cropW, height: cropH, removed };
}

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
    const result = cleaned.pixels
      ? { pixels: cleaned.pixels, width: cleaned.width, height: cleaned.height, removed: cleaned.removed }
      : removeCornerFlood(new Uint8ClampedArray(data), info.width, info.height);
    if (!result) return null;
    const png = await sharp(Buffer.from(result.pixels), {
      raw: { width: result.width, height: result.height, channels: 4 },
    }).png().toBuffer();
    console.info(`[og-aprovar] logo limpa no pixel: ${result.removed} px de borda removidos`);
    return {
      src: `data:image/png;base64,${png.toString('base64')}`,
      natural: { w: result.width, h: result.height },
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
  let png: Buffer | null = null;
  let usedCanvas = OG_SIZES[0];
  /* Composição no sharp, não no satori: fundo sólido + logo
     redimensionada com respiro e centrada, pixel a pixel. Em
     23/12 11:46 o log provou fundo #c7090c usado, mas a logo
     quadrada opaca cobriu o tile e os cantos saíram pretos no
     WhatsApp — aqui o respiro é garantido pela composição. */
  const composeSharp = async (canvas: number): Promise<Buffer | null> => {
    if (!logo) return null;
    try {
      const box = Math.round(canvas * boxRatio);
      const logoBuffer = Buffer.from(logo.src.split(',')[1] ?? '', 'base64');
      const resized = await sharp(logoBuffer, { density: 300 })
        .resize({ width: box, height: box, fit: 'inside', withoutEnlargement: false })
        .png().toBuffer({ resolveWithObject: true });
      return await sharp({
        create: { width: canvas, height: canvas, channels: 4, background },
      }).composite([{
        input: resized.data,
        left: Math.round((canvas - resized.info.width) / 2),
        top: Math.round((canvas - resized.info.height) / 2),
      }]).flatten({ background }).png().toBuffer();
    } catch (error) {
      console.error(`[og-aprovar] composição sharp falhou: ${error instanceof Error ? error.message : 'erro'}`);
      return null;
    }
  };
  for (const canvas of OG_SIZES) {
    usedCanvas = canvas;
    const composed = await composeSharp(canvas);
    if (composed) {
      png = composed;
    } else {
      const raw = await render(canvas).arrayBuffer();
      /* Flatten opaco no fundo: canto transparente vira preto/branco
         no WhatsApp conforme o tema — tile é cheio, igual ao card. */
      const flat = await sharp(Buffer.from(raw))
        .flatten({ background }).png().toBuffer();
      png = flat;
    }
    if (png && png.byteLength <= MAX_OG_BYTES) break;
  }
  /* Pixel do canto da imagem REAL servida, logado: prova concreta
     de que o fundo chegou na borda (não só foi calculado). */
  let cornerPixel = 'n/a';
  if (png) {
    try {
      const { data } = await sharp(png)
        .extract({ left: 2, top: 2, width: 1, height: 1 })
        .raw().toBuffer({ resolveWithObject: true });
      cornerPixel = `#${[data[0], data[1], data[2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
    } catch { /* log apenas */ }
  }
  console.info(`[og-aprovar] PNG final ${png?.byteLength ?? 0} bytes canvas ${usedCanvas} render ${Date.now() - startedAt}ms logo ${logo?.natural ? `${logo.natural.w}x${logo.natural.h}` : 'sem-dimensao'} canto=${cornerPixel}`);
  return new Response(png ? new Uint8Array(png) : null, {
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
