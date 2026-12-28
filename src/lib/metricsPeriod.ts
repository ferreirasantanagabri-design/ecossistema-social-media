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
  today = periodDateKey(new Date()),
): { start: string | null; end: string | null } {
  // Data limite = hoje real: dia futuro nunca entra na seleção.
  if (clicked > today) return current;
  if (!current.start || (current.start && current.end)) {
    return { start: clicked, end: null };
  }
  if (clicked < current.start) return { start: clicked, end: current.start };
  return { start: current.start, end: clicked };
}

/** Fim (e início, se preciso) nunca além de hoje; ordena o intervalo. */
export function clampRangeToToday(
  range: PeriodRange,
  today = periodDateKey(new Date()),
): PeriodRange {
  const [start, end] = range.start <= range.end
    ? [range.start, range.end] : [range.end, range.start];
  const clampedEnd = end > today ? today : end;
  return { start: start > clampedEnd ? clampedEnd : start, end: clampedEnd };
}

export interface CalendarMonth { year: number; month: number }

export function monthOfKey(key: string): CalendarMonth {
  return { year: Number(key.slice(0, 4)), month: Number(key.slice(5, 7)) - 1 };
}

/**
 * Navegação de UM mini calendário (cada um muda sozinho, Gabriel
 * 2026-12-28), sem nunca passar do mês atual real.
 */
export function shiftCalendarMonth(
  current: CalendarMonth,
  delta: number,
  today = periodDateKey(new Date()),
): CalendarMonth {
  const d = new Date(Date.UTC(current.year, current.month + delta, 1));
  const next = { year: d.getUTCFullYear(), month: d.getUTCMonth() };
  const limit = monthOfKey(today);
  if (next.year > limit.year || (next.year === limit.year && next.month > limit.month)) {
    return limit;
  }
  return next;
}

export function isCurrentMonth(
  cal: CalendarMonth,
  today = periodDateKey(new Date()),
): boolean {
  const limit = monthOfKey(today);
  return cal.year > limit.year || (cal.year === limit.year && cal.month >= limit.month);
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

/** Rótulo curto pro botão de calendário quando o período é personalizado. */
export function shortPeriodLabel(range: PeriodRange): string {
  const fmt = (key: string) => `${key.slice(8, 10)}/${key.slice(5, 7)}`;
  return `${fmt(range.start)} – ${fmt(range.end)}`;
}

/** Desde quando buscar snapshots: período + anterior de mesma duração. */
export function snapshotsSince(range: PeriodRange): string {
  return addDaysKey(range.start, -rangeDays(range));
}
