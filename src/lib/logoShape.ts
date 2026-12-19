/* Forma da logo do cliente (19/12, prints West Garden × Big):
   modelo do Gabriel — a MOLDURA é a primeira camada, a principal;
   a foto/logo fica na segunda camada, encaixada naturalmente dentro
   da moldura, sem adaptar/deformar a imagem. SÓ imagem COM FUNDO
   ganha moldura de cantos arredondados; transparente/circular/
   irregular fica intacta, sem moldura. Quando o arquivo com fundo
   nasce arredondado sobre branco, o branco dos cantos fica fora da
   moldura: a detecção calibra o RAIO DA MOLDURA (casando/superando
   levemente a curva da forma do arquivo), nunca escala a foto. */

export type LogoShape = {
  /** 'plain' = exibição original intacta; 'bg' = fundo opaco, arredondar */
  mode: 'plain' | 'bg';
  /** raio da moldura arredondada (fração do tamanho) */
  radius: number;
  /** proporção largura/altura do arquivo */
  ar: number;
};

export const PLAIN_LOGO: LogoShape = { mode: 'plain', radius: 0.25, ar: 1 };

type RGB = [number, number, number];

function dist(a: RGB, b: RGB): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/** Analisa os pixels (RGBA) da logo e decide o tratamento. Pura/testável. */
export function analyzeLogoPixels(
  data: Uint8ClampedArray, width: number, height: number,
): LogoShape {
  const ar = width / Math.max(1, height);
  if (width < 8 || height < 8) return { ...PLAIN_LOGO, ar };
  const px = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    return { r: data[i], g: data[i + 1], b: data[i + 2], a: data[i + 3] };
  };

  /* Fundo opaco? A moldura do arquivo (bordas + cantos) precisa ser
     quase toda opaca. Circular/transparente/irregular tem cantos e
     boa parte das bordas transparentes → intacta. */
  let borderTotal = 0;
  let borderOpaque = 0;
  const step = Math.max(1, Math.floor(Math.min(width, height) / 128));
  for (let x = 0; x < width; x += step) {
    for (const y of [0, height - 1]) {
      borderTotal += 1;
      if (px(x, y).a > 200) borderOpaque += 1;
    }
  }
  for (let y = 0; y < height; y += step) {
    for (const x of [0, width - 1]) {
      borderTotal += 1;
      if (px(x, y).a > 200) borderOpaque += 1;
    }
  }
  const cornerBox = Math.max(2, Math.round(Math.min(width, height) * 0.04));
  let cornerTotal = 0;
  let cornerOpaque = 0;
  const cornerSum: RGB = [0, 0, 0];
  let cornerColorCount = 0;
  for (const [cx, cy] of [[0, 0], [width - cornerBox, 0], [0, height - cornerBox], [width - cornerBox, height - cornerBox]]) {
    for (let y = cy; y < cy + cornerBox; y += 1) {
      for (let x = cx; x < cx + cornerBox; x += 1) {
        const p = px(x, y);
        cornerTotal += 1;
        if (p.a > 200) {
          cornerOpaque += 1;
          /* cor do canto = só o extremo (3×3): a caixa de 4% mistura
             o desenho quando há contorno claro fino desenhado */
          const ex = Math.min(x, width - 1 - x);
          const ey = Math.min(y, height - 1 - y);
          if (ex < 3 && ey < 3) {
            cornerSum[0] += p.r; cornerSum[1] += p.g; cornerSum[2] += p.b;
            cornerColorCount += 1;
          }
        }
      }
    }
  }
  if (borderOpaque / borderTotal < 0.9 || cornerOpaque / cornerTotal < 0.85) {
    return { mode: 'plain', radius: 0.25, ar };
  }

  /* Com fundo: arredondar. Se a cor dos cantos é a mesma do interior
     (fundo cheio, sem branco vazando), não precisa ampliar nada. */
  const cornerColor: RGB = [
    cornerSum[0] / Math.max(1, cornerColorCount),
    cornerSum[1] / Math.max(1, cornerColorCount),
    cornerSum[2] / Math.max(1, cornerColorCount),
  ];
  const insetX = Math.round(width * 0.16);
  const insetY = Math.round(height * 0.16);
  const innerSamples: RGB[] = [
    [insetX, insetY], [width - 1 - insetX, insetY],
    [insetX, height - 1 - insetY], [width - 1 - insetX, height - 1 - insetY],
    [Math.floor(width / 2), Math.round(height * 0.06)],
    [Math.floor(width / 2), height - 1 - Math.round(height * 0.06)],
    [Math.round(width * 0.06), Math.floor(height / 2)],
    [width - 1 - Math.round(width * 0.06), Math.floor(height / 2)],
  ].map(([x, y]) => {
    const p = px(x, y);
    return [p.r, p.g, p.b] as RGB;
  });
  const innerDiff = innerSamples.reduce((sum, c) => sum + dist(c, cornerColor), 0) / innerSamples.length;
  if (innerDiff < 60) return { mode: 'bg', radius: 0.25, ar };

  /* Branco/claro dos cantos (forma arredondada sobre fundo claro):
     calibrar o raio da MOLDURA pra esse branco ficar fora dela,
     olhando só o claro conectado aos cantos pra não perseguir texto
     branco do desenho. A foto não é escalada nem deformada. */
  const insideFrame = (u: number, v: number, radius: number) => {
    if (u < 0 || u > 1 || v < 0 || v > 1) return false;
    const dx = Math.max(radius - u, u - (1 - radius), 0);
    const dy = Math.max(radius - v, v - (1 - radius), 0);
    return dx * dx + dy * dy <= radius * radius;
  };
  /* Só o claro CONECTADO aos cantos é linha de borda — texto branco
     do desenho, separado pelo fundo, não entra na conta. */
  const isFringe = (x: number, y: number) => {
    const p = px(x, y);
    return p.a > 200 && dist([p.r, p.g, p.b], cornerColor) < 120;
  };
  const visited = new Uint8Array(width * height);
  const queue: Array<[number, number]> = [];
  for (const [cx, cy] of [[0, 0], [width - 1, 0], [0, height - 1], [width - 1, height - 1]]) {
    if (isFringe(cx, cy)) { visited[cy * width + cx] = 1; queue.push([cx, cy]); }
  }
  const fringe: Array<[number, number]> = [];
  while (queue.length) {
    const [x, y] = queue.pop() as [number, number];
    fringe.push([x / width, y / height]);
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      if (visited[ny * width + nx] || !isFringe(nx, ny)) continue;
      visited[ny * width + nx] = 1;
      queue.push([nx, ny]);
    }
  }
  if (!fringe.length) return { mode: 'bg', radius: 0.25, ar };
  /* Menor raio de moldura (a partir do padrão elegante de 25%) em
     que nenhum pixel do branco dos cantos aparece dentro da moldura,
     + margem pra franja de antialiasing da curva do arquivo. */
  for (let r = 0.25; r <= 0.501; r += 0.005) {
    const radius = Math.round(r * 1000) / 1000;
    if (!fringe.some(([fx, fy]) => insideFrame(fx, fy, radius))) {
      return { mode: 'bg', radius: Math.min(0.5, Math.round((radius + 0.015) * 1000) / 1000), ar };
    }
  }
  return { mode: 'bg', radius: 0.5, ar };
}
