/**
 * Eixo Y adaptativo dos gráficos de linha (Gabriel, 29/12): os níveis
 * laterais (0, 50, 100, 150, 200…) precisam estar sempre presentes e
 * se adaptar sozinhos — montante alto aparecendo do nada não quebra
 * nem corta o gráfico. Passo "bonito" (1/2/2,5/5 × potência de 10)
 * e topo arredondado pra cima, cobrindo o máximo do período.
 */

export interface NiceAxis {
  /** Topo do eixo (>= maior valor, múltiplo do passo). */
  max: number;
  /** Níveis do eixo, do 0 ao topo, em ordem crescente. */
  ticks: number[];
}

function niceStep(rawStep: number): number {
  if (!(rawStep > 0) || !Number.isFinite(rawStep)) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const normalized = rawStep / magnitude;
  const step = normalized <= 1 ? 1
    : normalized <= 2 ? 2
      : normalized <= 2.5 ? 2.5
        : normalized <= 5 ? 5
          : 10;
  return step * magnitude;
}

function clean(value: number): number {
  // Evita 0.30000000000000004 em passos fracionários.
  return Math.round(value * 1e10) / 1e10;
}

/** Eixo a partir do zero cobrindo `maxValue` com ~`targetTicks` níveis. */
export function niceAxis(maxValue: number, targetTicks = 4): NiceAxis {
  const max = Number.isFinite(maxValue) && maxValue > 0 ? maxValue : 0;
  if (max === 0) return { max: 1, ticks: [0, 1] };
  const step = niceStep(max / Math.max(1, targetTicks));
  const top = clean(Math.ceil(max / step) * step);
  const count = Math.round(top / step);
  const ticks = Array.from({ length: count + 1 }, (_, i) => clean(i * step));
  return { max: top, ticks };
}

export interface NiceAxisRange {
  min: number;
  max: number;
  ticks: number[];
}

/**
 * Eixo ancorado perto do mínimo (seguidores variam pouco): níveis
 * bonitos cobrindo [minValue, maxValue] sem repetir rótulo.
 */
export function niceAxisRange(
  minValue: number, maxValue: number, targetTicks = 4,
): NiceAxisRange {
  const lo = Math.min(minValue, maxValue);
  const hi = Math.max(minValue, maxValue);
  const span = Math.max(1, hi - lo);
  const step = niceStep(span / Math.max(1, targetTicks));
  const min = clean(Math.floor(lo / step) * step);
  let max = clean(Math.ceil(hi / step) * step);
  if (max <= min) max = clean(min + step);
  const count = Math.round((max - min) / step);
  const ticks = Array.from(
    { length: count + 1 }, (_, i) => clean(min + i * step),
  );
  return { min, max, ticks };
}
