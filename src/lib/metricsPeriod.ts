/**
 * Período do dashboard de métricas — puro e testável.
 * Presets 7/30/90 dias ou personalizado pelo mini calendário
 * (dois cliques: início e fim; com a caixinha "maior que 1 mês"
 * marcada, um segundo calendário permite passar de 90 dias).
 */

export interface PeriodRange { start: string; end: string }

const DAY_MS = 24 * 3600 * 1000;

export function periodDateKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function addDaysKey(key: string, days: number): string {
  const d = new Date(`${key}T00:00:00Z`);
  return new Date(d.getTime() + days * DAY_MS).toISOString().slice(0, 10);
}

export function rangeDays(range: PeriodRange): number {
  const diff = new Date(`${range.end}T00:00:00Z`).getTime()
    - new Date(`${range.start}T00:00:00Z`).getTime();
  return Math.max(1, Math.round(diff / DAY_MS) + 1);
}

/** Preset: últimos N dias terminando hoje (inclusivo). */
export function presetRange(days: number, today = periodDateKey(new Date())): PeriodRange {
  return { start: addDaysKey(today, -(days - 1)), end: today };
}

/**
 * Dois cliques no mini calendário: primeiro clique fixa o início,
 * segundo fecha o fim (ordenando se clicar pra trás). Clique novo
 * depois de fechado recomeça a seleção.
 */
export function pickRangeDate(
  current: { start: string | null; end: string | null },
  clicked: string,
): { start: string | null; end: string | null } {
  if (!current.start || (current.start && current.end)) {
    return { start: clicked, end: null };
  }
  if (clicked < current.start) return { start: clicked, end: current.start };
  return { start: current.start, end: clicked };
}

/** Grade do mini calendário: semanas domingo–sábado, 6 linhas. */
export function calendarGrid(year: number, month: number): Array<{
  key: string; day: number; inMonth: boolean;
}> {
  const first = new Date(Date.UTC(year, month, 1));
  const startOffset = first.getUTCDay(); // 0 = domingo
  const gridStart = addDaysKey(first.toISOString().slice(0, 10), -startOffset);
  return Array.from({ length: 42 }, (_, i) => {
    const key = addDaysKey(gridStart, i);
    const d = new Date(`${key}T00:00:00Z`);
    return { key, day: d.getUTCDate(), inMonth: d.getUTCMonth() === month };
  });
}

export function periodLabel(range: PeriodRange): string {
  const fmt = (key: string) => new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(`${key}T12:00:00Z`));
  return `${fmt(range.start)} – ${fmt(range.end)} (${rangeDays(range)} dias)`;
}

/** Desde quando buscar snapshots: período + anterior de mesma duração. */
export function snapshotsSince(range: PeriodRange): string {
  return addDaysKey(range.start, -rangeDays(range));
}
