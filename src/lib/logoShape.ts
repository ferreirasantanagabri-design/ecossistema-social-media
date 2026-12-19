/* Forma da logo do cliente (19/12, prints West Garden × Big):
   regra do Gabriel — SÓ imagem COM FUNDO ganha cantos arredondados;
   logo transparente/circular/irregular fica intacta, sem escala nem
   recorte (a erosão global anterior distorceu a Big). E logo com
   fundo não pode mostrar linha branca nas bordas: quando o arquivo
   nasce arredondado sobre branco, o branco avança nos cantos — a
   escala é calibrada SÓ pra essa logo, o mínimo pra linha sumir. */

export type LogoShape = {
  /** 'plain' = exibição original intacta; 'bg' = fundo opaco, arredondar */
  mode: 'plain' | 'bg';
  /** ampliação dentro do recorte (1 = nenhuma) */
  scale: number;
  /** raio do recorte arredondado (fração do tamanho) */
  radius: number;
  /** proporção largura/altura do arquivo */
  ar: number;
};

export const PLAIN_LOGO: LogoShape = { mode: 'plain', scale: 1, radius: 0.25, ar: 1 };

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
    return { mode: 'plain', scale: 1, radius: 0.25, ar };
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
  if (innerDiff < 60) return { mode: 'bg', scale: 1, radius: 0.25, ar };

  /* Branco/claro dos cantos vazando (forma arredondada sobre fundo
     claro, ou contorno claro): calibrar a MENOR escala em que nenhum
     pixel da cor do canto aparece dentro do recorte arredondado
     (raio 25%), olhando só as zonas dos cantos pra não perseguir
     texto branco do desenho. */
  let radius = 0.25;
  const insideClip = (u: number, v: number) => {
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
  if (!fringe.length) return { mode: 'bg', scale: 1, radius: 0.25, ar };
  /* Calibrar raio + escala juntos: se a forma da logo já nasce bem
     arredondada sobre o branco, o recorte segue a curva dela (raio
     maior) em vez de ampliar e cortar o desenho/texto. Custo prefere
     pouca ampliação e raio perto do padrão elegante de 25%. */
  let best: { scale: number; radius: number; cost: number } | null = null;
  for (let radiusTry = 0.25; radiusTry <= 0.501; radiusTry += 0.01) {
    radius = Math.round(radiusTry * 100) / 100;
    for (let s = 1; s <= 1.301; s += 0.01) {
      const visible = fringe.some(([fx, fy]) => insideClip(
        0.5 + (fx - 0.5) * s,
        0.5 + (fy - 0.5) * s,
      ));
      if (!visible) {
        const scale = Math.min(1.3, Math.round((s + 0.01) * 100) / 100);
        const cost = (scale - 1) * 2 + (radius - 0.25) * 0.6;
        if (!best || cost < best.cost) best = { scale, radius, cost };
        break;
      }
    }
  }
  if (best) return { mode: 'bg', scale: best.scale, radius: best.radius, ar };
  return { mode: 'bg', scale: 1.3, radius: 0.5, ar };
}
