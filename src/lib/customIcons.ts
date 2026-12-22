import { drawDownscaled } from '@/lib/downscale';

/* Ícones personalizados do Ecossistema (Configurações → Identidade / Ícones).
 *
 * Dois ícones independentes, salvos NESTE navegador/aparelho
 * (localStorage, sem SQL novo):
 *  - "system": a logo grande no topo da sidebar desktop e
 *    centralizada no topo do mobile (.brand-logo; padrão é a Kaules
 *    Marketing em PNG de alta resolução, /brand/kaules-logo-v3.png,
 *    também no login/inicial).
 *    Aplicado via classe + variável CSS no <html>, então o script
 *    inline do layout já pinta certo antes do React hidratar.
 *  - "webapp": favicon + apple-touch-icon (ícone ao adicionar à tela
 *    inicial pelo Safari). Aplicado trocando os <link> do <head>.
 *
 * Upload é reduzido no navegador (máx. 512px) pra caber no
 * localStorage sem estourar a quota. Transparência é preservada no
 * ícone do sistema; no web app a imagem vira quadrada 512×512
 * (o iOS mascara os cantos e não aceita SVG/transparência bem).
 */

export type CustomIconKind = 'system' | 'webapp';

export const CUSTOM_ICON_KEYS: Record<CustomIconKind, string> = {
  // v3: migração segura das chaves antigas (v1/v2) — ver
  // migrateLegacySystemIcon. Ícone personalizado de verdade é
  // preservado; só sai o que for a própria logo Kaules antiga salva
  // como "personalizado" (SVG com máscara/filtro que o Safari borra
  // no tamanho pequeno, sobrepondo o padrão novo em PNG).
  system: 'ecossistema-icon-system-v3',
  webapp: 'ecossistema-icon-webapp-v1',
};

const LEGACY_SYSTEM_KEYS = ['ecossistema-icon-system-v2', 'ecossistema-icon-system-v1'];

// IDs internos dos arquivos Kaules originais (brand kit completo,
// navy e abreviado) — assinatura pra reconhecer a logo antiga salva.
const KAULES_SVG_MARKERS = [
  '02d843559e', '596ba3048f', '5687e6ace1', // completa
  'd0e91a7188', '83478a7429', '38b49e5ebf', // navy
  '648b71d72d', // abreviada
  'b7d8b3a741', '874cdf9837', 'cdeb4bbd6e', '57e48cbb92', // filtros originais
];

/** true se o valor salvo é a própria logo Kaules (antiga), não um
 *  ícone personalizado de verdade. */
export function isLegacyKaulesIcon(src: string): boolean {
  if (/kaules-logo/i.test(src)) return true;
  if (!/^data:image\/svg\+xml/i.test(src)) return false;
  try {
    const payload = src.slice(src.indexOf(',') + 1);
    const svg = /;base64,/i.test(src) ? atob(payload) : decodeURIComponent(payload);
    return KAULES_SVG_MARKERS.some((marker) => svg.includes(marker));
  } catch {
    return false;
  }
}

/**
 * Migra o ícone do sistema das chaves antigas pra v3, uma vez:
 * - personalizado de verdade → preservado na chave nova;
 * - logo Kaules antiga salva como personalizado → descartada, pra
 *   valer o padrão novo (PNG nítido) em vez do SVG borrado;
 * - chaves antigas sempre removidas.
 * O script inline do layout faz o mesmo antes da pintura.
 */
export function migrateLegacySystemIcon(): string | null {
  try {
    const current = window.localStorage.getItem(CUSTOM_ICON_KEYS.system);
    let migrated: string | null = null;
    for (const key of LEGACY_SYSTEM_KEYS) {
      const legacy = window.localStorage.getItem(key);
      if (legacy) {
        window.localStorage.removeItem(key);
        if (!current && !migrated && legacy.trim() && !isLegacyKaulesIcon(legacy)) {
          migrated = legacy;
        }
      }
    }
    if (current && current.trim()) {
      if (isLegacyKaulesIcon(current)) {
        window.localStorage.removeItem(CUSTOM_ICON_KEYS.system);
        return migrated;
      }
      return current;
    }
    if (migrated) window.localStorage.setItem(CUSTOM_ICON_KEYS.system, migrated);
    return migrated;
  } catch {
    return null;
  }
}

const MAX_STORED_CHARS = 900_000; // ~675 KB em base64; folga pra quota de ~5 MB

export function readCustomIcon(kind: CustomIconKind): string | null {
  if (kind === 'system') return migrateLegacySystemIcon();
  try {
    const value = window.localStorage.getItem(CUSTOM_ICON_KEYS[kind]);
    return value && value.trim() ? value : null;
  } catch {
    return null;
  }
}

function storeCustomIcon(kind: CustomIconKind, src: string | null): void {
  try {
    if (src) window.localStorage.setItem(CUSTOM_ICON_KEYS[kind], src);
    else window.localStorage.removeItem(CUSTOM_ICON_KEYS[kind]);
    if (kind === 'system') {
      for (const key of LEGACY_SYSTEM_KEYS) window.localStorage.removeItem(key);
    }
  } catch {
    throw new Error('Não coube no armazenamento deste navegador. Tente uma imagem menor ou mais simples (PNG/SVG leve).');
  }
}

/** Aplica (ou remove) o ícone do sistema em todo .brand-mark da página. */
export function applySystemIcon(src: string | null): void {
  // BrandLogo (img única) ouve e troca o src na hora.
  window.dispatchEvent(new Event('ecossistema-system-icon'));
  const root = document.documentElement;
  if (src) {
    const safe = src.replace(/["\\]/g, (c) => encodeURIComponent(c));
    root.style.setProperty('--custom-system-icon', `url("${safe}")`);
    root.classList.add('has-system-icon');
  } else {
    root.style.removeProperty('--custom-system-icon');
    root.classList.remove('has-system-icon');
  }
}

/**
 * Aplica favicon + apple-touch-icon: personalizado quando existe,
 * padrão Kaules (/pwa-icons/*) quando removido. Um único link de cada
 * tipo (ids app-favicon/app-apple-touch-icon, os mesmos do script
 * inline do layout) — link duplicado faz o Safari pegar o errado.
 */
export function applyWebAppIcon(src: string | null): void {
  const head = document.head;
  const ensure = (id: string, rel: string, sizes: string, href: string) => {
    let link = document.getElementById(id) as HTMLLinkElement | null;
    if (!link) {
      link = document.createElement('link');
      link.id = id;
      link.rel = rel;
      head.appendChild(link);
    }
    link.type = 'image/png';
    link.sizes = sizes;
    link.href = href;
  };
  ensure('app-favicon', 'icon', src ? '512x512' : '192x192', src ?? '/pwa-icons/icon-192.png');
  ensure('app-apple-touch-icon', 'apple-touch-icon', '180x180', src ?? '/pwa-icons/apple-touch-icon.png');
}

export function saveCustomIcon(kind: CustomIconKind, src: string | null): void {
  storeCustomIcon(kind, src);
  if (kind === 'system') applySystemIcon(src);
  else applyWebAppIcon(src);
}

/* ---------------- processamento de imagem ---------------- */

function loadImage(src: string, crossOrigin = false): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (crossOrigin) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Não consegui ler essa imagem. Confira o arquivo/link e tente de novo.'));
    img.src = src;
  });
}

function canvasDataUrl(canvas: HTMLCanvasElement, preferWebp: boolean): string {
  if (preferWebp) {
    const webp = canvas.toDataURL('image/webp', 0.92);
    if (webp.startsWith('data:image/webp')) return webp;
  }
  return canvas.toDataURL('image/png');
}

/** Ícone do sistema: contém a imagem inteira, máx. 512px, alpha intacto. */
async function rasterToSystemIcon(img: HTMLImageElement): Promise<string> {
  const naturalW = img.naturalWidth || 512;
  const naturalH = img.naturalHeight || 512;
  for (const maxSide of [512, 256]) {
    const scale = Math.min(1, maxSide / Math.max(naturalW, naturalH));
    const canvas = drawDownscaled(
      img, naturalW, naturalH,
      Math.max(1, Math.round(naturalW * scale)),
      Math.max(1, Math.round(naturalH * scale)),
    );
    const dataUrl = canvasDataUrl(canvas, true);
    if (dataUrl.length <= MAX_STORED_CHARS) return dataUrl;
  }
  throw new Error('Essa imagem ficou pesada demais mesmo reduzida. Tente um PNG/SVG mais simples.');
}

/** Ícone do web app: quadrado 512×512 preenchendo (cover), fundo navy
 *  atrás da transparência — o iOS arredonda os cantos sozinho. */
async function rasterToWebAppIcon(img: HTMLImageElement): Promise<string> {
  const size = 512;
  const naturalW = img.naturalWidth || size;
  const naturalH = img.naturalHeight || size;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Seu navegador não deixou preparar a imagem.');
  ctx.fillStyle = '#11114e';
  ctx.fillRect(0, 0, size, size);
  const scale = Math.max(size / naturalW, size / naturalH);
  const w = naturalW * scale;
  const h = naturalH * scale;
  // Cover em etapas: primeiro reduz a fonte (sem serrilhar), depois
  // encaixa no quadrado — mesmo enquadramento de sempre.
  const reduced = drawDownscaled(
    img, naturalW, naturalH,
    Math.max(size, Math.round(w)), Math.max(size, Math.round(h)),
  );
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(reduced, (size - w) / 2, (size - h) / 2, w, h);
  const png = canvas.toDataURL('image/png');
  if (png.length <= MAX_STORED_CHARS) return png;
  return canvas.toDataURL('image/jpeg', 0.9);
}

function isSvgFile(file: File): boolean {
  return file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
}

/** Converte o arquivo enviado no src pronto pra salvar/aplicar. */
export async function fileToCustomIcon(file: File, kind: CustomIconKind): Promise<string> {
  if (!file.type.startsWith('image/') && !isSvgFile(file)) {
    throw new Error('Envie uma imagem (PNG, WebP, SVG ou JPG).');
  }
  if (isSvgFile(file)) {
    const text = await file.text();
    if (kind === 'system') {
      // SVG vetorial fica como está: nítido em qualquer tamanho, alpha intacto.
      const dataUrl = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(text)))}`;
      if (dataUrl.length > MAX_STORED_CHARS) {
        throw new Error('Esse SVG é pesado demais pra guardar no navegador. Simplifique o vetor ou envie um PNG.');
      }
      return dataUrl;
    }
    // Safari/iOS não usa SVG como ícone de tela inicial: rasteriza pra 512.
    const blobUrl = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
    try {
      const img = await loadImage(blobUrl);
      // SVG sem width/height pode vir 0; força base quadrada desenhando via canvas maior.
      if (!img.naturalWidth || !img.naturalHeight) {
        img.width = 512; img.height = 512;
      }
      return await rasterToWebAppIcon(img);
    } finally {
      URL.revokeObjectURL(blobUrl);
    }
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImage(objectUrl);
    return kind === 'system' ? await rasterToSystemIcon(img) : await rasterToWebAppIcon(img);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/** URL colada: valida e, no web app, tenta gerar o quadrado 512.
 *  Se o site de origem bloquear a leitura (CORS), usa a URL direto —
 *  o Safari busca a imagem ao adicionar à tela inicial. */
export async function urlToCustomIcon(url: string, kind: CustomIconKind): Promise<{ src: string; note?: string }> {
  const trimmed = url.trim();
  if (!/^(https?:\/\/|data:image\/)/i.test(trimmed)) {
    throw new Error('Cole uma URL de imagem válida (começando com https://).');
  }
  if (kind === 'system') {
    await loadImage(trimmed); // só valida que carrega
    return { src: trimmed };
  }
  try {
    const img = await loadImage(trimmed, true);
    return { src: await rasterToWebAppIcon(img) };
  } catch {
    await loadImage(trimmed); // confirma que ao menos exibe
    return {
      src: trimmed,
      note: 'O site de origem não deixou preparar a versão quadrada, então o link será usado direto. Se o ícone não pegar no Safari, baixe a imagem e envie do aparelho.',
    };
  }
}
