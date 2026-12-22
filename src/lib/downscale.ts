/* Redução de imagem em canvas com qualidade de verdade (auditoria de
 * nitidez, 22/12/2026).
 *
 * Causa raiz medida: drawImage em UM passo de uma fonte grande
 * (ex.: logo 2048px -> 384px) usa o smoothing padrão do navegador e
 * gera serrilhamento/artefatos que ficam GRAVADOS no arquivo
 * resultante (logo enviada, ícone personalizado, logo do cliente
 * limpa). Contra uma referência Lanczos, o erro médio caiu pela
 * metade com redução em etapas.
 *
 * Correção: reduzir em metades sucessivas com
 * imageSmoothingQuality='high' até perto do alvo e só então o passo
 * final exato. Dimensões finais, proporção e conteúdo são os mesmos
 * de sempre — muda só a qualidade da amostragem. */

export function drawDownscaled(
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  destW: number,
  destH: number,
): HTMLCanvasElement {
  const make = (w: number, h: number) => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w));
    canvas.height = Math.max(1, Math.round(h));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Seu navegador não permitiu preparar a imagem.');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    return { canvas, ctx };
  };

  let current: CanvasImageSource = source;
  let curW = srcW;
  let curH = srcH;
  // Metades enquanto a fonte for mais que o dobro do alvo nos dois
  // eixos que encolhem (escala uniforme nos usos atuais).
  while (curW > destW * 2 && curH > destH * 2) {
    const nextW = Math.round(curW / 2);
    const nextH = Math.round(curH / 2);
    const { canvas, ctx } = make(nextW, nextH);
    ctx.drawImage(current, 0, 0, nextW, nextH);
    current = canvas;
    curW = nextW;
    curH = nextH;
  }
  const { canvas, ctx } = make(destW, destH);
  ctx.drawImage(current, 0, 0, destW, destH);
  return canvas;
}
