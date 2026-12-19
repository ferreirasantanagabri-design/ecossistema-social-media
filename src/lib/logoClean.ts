/* Limpeza real da logo com fundo, no pixel (19/12 — solução completa
   depois dos prints West Garden: linha clara em volta persistia com
   qualquer ajuste de CSS/moldura). Modelo do Gabriel mantido: a
   moldura é a primeira camada e a foto encaixa atrás, sem deformar.
   A diferença é que a foto que entra na moldura já vem LIMPA: a
   borda clara conectada às bordas/cantos do arquivo (branco dos
   cantos da forma arredondada, contorno claro desenhado ao redor da
   forma e franja de antialiasing) é REMOVIDA dos pixels e o
   resultado é aparado (trim) no bounding box do desenho. Texto e
   desenho internos claros NÃO são removidos: só sai o que está
   conectado à borda ou forma um anel claro na faixa externa.
   Transparente/circular/irregular (Big): intacta, sem processamento. */

export type CleanedLogo = {
  mode: 'plain' | 'bg';
  /** raio da moldura (fração) — imagem limpa usa o padrão elegante */
  radius: number;
  ar: number;
  /** pixels RGBA resultantes (já aparados), ou null se nada mudou */
  pixels: Uint8ClampedArray | null;
  width: number;
  height: number;
  /** quantos pixels de borda clara foram removidos */
  removed: number;
};

type RGB = [number, number, number];
const dist = (a: RGB, b: RGB) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const sat = (r: number, g: number, b: number) =>
  Math.max(r, g, b) - Math.min(r, g, b);

export function cleanLogoPixels(
  source: Uint8ClampedArray, width: number, height: number,
): CleanedLogo {
  const ar = width / Math.max(1, height);
  const plain: CleanedLogo = {
    mode: 'plain', radius: 0.25, ar, pixels: null, width, height, removed: 0,
  };
  if (width < 8 || height < 8) return plain;
  const data = new Uint8ClampedArray(source);
  const px = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    return { r: data[i], g: data[i + 1], b: data[i + 2], a: data[i + 3] };
  };

  /* Com fundo opaco? Bordas + cantos quase todos opacos. Circular/
     transparente/irregular tem cantos transparentes → intacta. */
  let borderTotal = 0; let borderOpaque = 0;
  const step = Math.max(1, Math.floor(Math.min(width, height) / 128));
  for (let x = 0; x < width; x += step) for (const y of [0, height - 1]) {
    borderTotal += 1; if (px(x, y).a > 200) borderOpaque += 1;
  }
  for (let y = 0; y < height; y += step) for (const x of [0, width - 1]) {
    borderTotal += 1; if (px(x, y).a > 200) borderOpaque += 1;
  }
  const cornerBox = Math.max(2, Math.round(Math.min(width, height) * 0.04));
  let cornerTotal = 0; let cornerOpaque = 0;
  const cornerSum: RGB = [0, 0, 0]; let cornerCount = 0;
  for (const [cx, cy] of [[0, 0], [width - cornerBox, 0], [0, height - cornerBox], [width - cornerBox, height - cornerBox]]) {
    for (let y = cy; y < cy + cornerBox; y += 1) for (let x = cx; x < cx + cornerBox; x += 1) {
      const p = px(x, y); cornerTotal += 1;
      if (p.a > 200) {
        cornerOpaque += 1;
        if (Math.min(x, width - 1 - x) < 3 && Math.min(y, height - 1 - y) < 3) {
          cornerSum[0] += p.r; cornerSum[1] += p.g; cornerSum[2] += p.b; cornerCount += 1;
        }
      }
    }
  }
  if (borderOpaque / borderTotal < 0.9 || cornerOpaque / cornerTotal < 0.85) return plain;

  const cornerColor: RGB = [
    cornerSum[0] / Math.max(1, cornerCount),
    cornerSum[1] / Math.max(1, cornerCount),
    cornerSum[2] / Math.max(1, cornerCount),
  ];
  const cornerLum = lum(...cornerColor);
  const insetX = Math.round(width * 0.16); const insetY = Math.round(height * 0.16);
  const inner: RGB[] = [
    [insetX, insetY], [width - 1 - insetX, insetY],
    [insetX, height - 1 - insetY], [width - 1 - insetX, height - 1 - insetY],
    [width >> 1, Math.round(height * 0.06)], [width >> 1, height - 1 - Math.round(height * 0.06)],
    [Math.round(width * 0.06), height >> 1], [width - 1 - Math.round(width * 0.06), height >> 1],
  ].map(([x, y]) => { const p = px(x, y); return [p.r, p.g, p.b] as RGB; });
  const innerDiff = inner.reduce((s, c) => s + dist(c, cornerColor), 0) / inner.length;
  const innerLum = inner.reduce((s, c) => s + lum(...c), 0) / inner.length;

  /* Fundo cheio e claro (logo sobre branco): o branco É o fundo,
     não linha — só arredondar na moldura, sem apagar nada. */
  if (cornerLum >= 170 && innerDiff < 60) {
    return { mode: 'bg', radius: 0.25, ar, pixels: null, width, height, removed: 0 };
  }

  const removedMask = new Uint8Array(width * height);
  let removed = 0;
  const mark = (x: number, y: number) => {
    const i = y * width + x;
    if (!removedMask[i]) { removedMask[i] = 1; removed += 1; }
  };

  /* 1) Flood fill a partir de TODA a borda, só atravessando pixel
     claro: branco dos cantos, contorno claro encostado na borda e
     franja. Para no fundo/desenho escuro — texto interno claro,
     separado pelo fundo, nunca é alcançado. */
  const isLightFringe = (x: number, y: number) => {
    const p = px(x, y);
    if (p.a <= 200) return false;
    const l = lum(p.r, p.g, p.b);
    if (cornerLum >= 120 && dist([p.r, p.g, p.b], cornerColor) < 140) return true;
    return l >= 150 && sat(p.r, p.g, p.b) <= 90 && l > innerLum + 60;
  };
  if (cornerLum >= 100 || innerLum < 120) {
    const seen = new Uint8Array(width * height);
    const queue: number[] = [];
    const seed = (x: number, y: number) => {
      const i = y * width + x;
      if (!seen[i] && isLightFringe(x, y)) { seen[i] = 1; queue.push(i); }
    };
    for (let x = 0; x < width; x += 1) { seed(x, 0); seed(x, height - 1); }
    for (let y = 0; y < height; y += 1) { seed(0, y); seed(width - 1, y); }
    while (queue.length) {
      const i = queue.pop() as number;
      const x = i % width; const y = (i / width) | 0;
      mark(x, y);
      if (x > 0) seed(x - 1, y);
      if (x < width - 1) seed(x + 1, y);
      if (y > 0) seed(x, y - 1);
      if (y < height - 1) seed(x, y + 1);
    }
  }

  /* 2) Anel claro desenhado ao redor da forma, sem encostar na
     borda (fundo escuro até a borda + linha clara por dentro):
     componente claro que vive inteiro na faixa externa, abraça a
     imagem (bbox larga E alta) e é fino. Texto/emblema internos
     não cumprem as três condições juntas. */
  const band = Math.max(2, Math.round(Math.min(width, height) * 0.14));
  const isRingLight = (x: number, y: number) => {
    const p = px(x, y);
    return p.a > 200 && lum(p.r, p.g, p.b) >= 160 && sat(p.r, p.g, p.b) <= 100;
  };
  const visited = new Uint8Array(width * height);
  for (let y0 = 0; y0 < height; y0 += 1) for (let x0 = 0; x0 < width; x0 += 1) {
    const start = y0 * width + x0;
    if (visited[start] || removedMask[start] || !isRingLight(x0, y0)) continue;
    const comp: number[] = [];
    const stack = [start]; visited[start] = 1;
    let minX = x0; let maxX = x0; let minY = y0; let maxY = y0; let allInBand = true;
    while (stack.length) {
      const i = stack.pop() as number;
      const x = i % width; const y = (i / width) | 0;
      comp.push(i);
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (x >= band && x < width - band && y >= band && y < height - band) allInBand = false;
      const around: Array<[number, number]> = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]];
      for (const [nx, ny] of around) {
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const ni = ny * width + nx;
        if (visited[ni] || removedMask[ni] || !isRingLight(nx, ny)) continue;
        visited[ni] = 1; stack.push(ni);
      }
    }
    const spansWide = maxX - minX > width * 0.68;
    const spansTall = maxY - minY > height * 0.68;
    const thin = comp.length < width * height * 0.16;
    if (allInBand && spansWide && spansTall && thin) {
      for (const i of comp) mark(i % width, (i / width) | 0);
    }
  }

  if (!removed) {
    return { mode: 'bg', radius: 0.25, ar, pixels: null, width, height, removed: 0 };
  }

  /* 3) Franja de antialiasing encostada no que saiu: pixel cinzento
     claro vizinho da área removida também sai (1 passada). */
  const fringe: number[] = [];
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const i = y * width + x;
    if (removedMask[i]) continue;
    const nearRemoved =
      (x > 0 && removedMask[i - 1]) || (x < width - 1 && removedMask[i + 1]) ||
      (y > 0 && removedMask[i - width]) || (y < height - 1 && removedMask[i + width]);
    if (!nearRemoved) continue;
    const p = px(x, y);
    if (p.a > 200 && lum(p.r, p.g, p.b) > innerLum + 45 && sat(p.r, p.g, p.b) <= 110) {
      fringe.push(i);
    }
  }
  for (const i of fringe) mark(i % width, (i / width) | 0);

  /* Aplica a remoção e apara no bounding box do que restou. */
  let minX = width; let maxX = -1; let minY = height; let maxY = -1;
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const i = y * width + x;
    if (removedMask[i]) { data[i * 4 + 3] = 0; continue; }
    if (data[i * 4 + 3] > 10) {
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
  }
  const cropW = maxX - minX + 1; const cropH = maxY - minY + 1;
  /* Segurança: se a limpeza comeria a logo, não limpa. */
  if (cropW < width * 0.45 || cropH < height * 0.45 || removed > width * height * 0.55) {
    return { mode: 'bg', radius: 0.34, ar, pixels: null, width, height, removed: 0 };
  }
  const out = new Uint8ClampedArray(cropW * cropH * 4);
  for (let y = 0; y < cropH; y += 1) {
    const from = ((minY + y) * width + minX) * 4;
    out.set(data.subarray(from, from + cropW * 4), y * cropW * 4);
  }
  return {
    mode: 'bg', radius: 0.25, ar: cropW / cropH,
    pixels: out, width: cropW, height: cropH, removed,
  };
}
