import type { Asset } from '@/types/domain';

/* Dia de Captação sem tabela nova: linha em `assets` (RLS do dono, cascade
 * com o cliente), kind 'Captação', content = prefixo + JSON tipado — mesmo
 * padrão dos Roteiros. O gestor cria/edita/exclui já, sem SQL. O portal
 * recebe as captações pelo bundle (SQL cumulativo) só quando a
 * Visualização do Cliente permite, e só data/hora/local/pauta: as
 * observações internas e o status nunca viajam. */

export const CAPTURE_KIND = 'Captação';
const CAPTURE_PREFIX = '__ECOSSISTEMA_CAPTACAO_V1__:';

export type CaptureStatus = 'Agendada' | 'Realizada' | 'Cancelada';
export const CAPTURE_STATUSES: CaptureStatus[] = ['Agendada', 'Realizada', 'Cancelada'];
/* Cor própria da captação (âmbar/câmera), distinta das etapas de post. */
export const CAPTURE_COLOR = '#d97706';
export const CAPTURE_STATUS_COLOR: Record<CaptureStatus, string> = {
  Agendada: '#d97706', Realizada: '#16a34a', Cancelada: '#94a3b8',
};

export interface Capture {
  id?: string;
  clientId: string;
  title: string;
  /** YYYY-MM-DD (dia local, sem fuso) */
  date: string;
  startTime: string; // HH:MM ou ''
  endTime: string;
  location: string;
  /** Pauta: o que será captado (vai pro portal). */
  agenda: string;
  /** Observações internas — nunca vão pro portal. */
  notes: string;
  status: CaptureStatus;
  scriptIds: string[];
  postIds: string[];
  updatedAt?: string;
}

export function isCaptureAsset(asset: Pick<Asset, 'kind' | 'content'>): boolean {
  return asset.kind === CAPTURE_KIND
    && typeof asset.content === 'string' && asset.content.startsWith(CAPTURE_PREFIX);
}

export function serializeCapture(capture: Capture): string {
  const { id: _id, updatedAt: _u, ...rest } = capture;
  return CAPTURE_PREFIX + JSON.stringify(rest);
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const ids = (v: unknown) => (Array.isArray(v)
  ? v.filter((x): x is string => typeof x === 'string') : []);

export function parseCapture(asset: Asset): Capture | null {
  if (!isCaptureAsset(asset)) return null;
  try {
    const raw = JSON.parse((asset.content ?? '').slice(CAPTURE_PREFIX.length)) as Partial<Capture>;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(str(raw.date))) return null;
    return {
      id: asset.id,
      clientId: asset.client_id,
      title: str(raw.title) || asset.title || 'Dia de captação',
      date: str(raw.date),
      startTime: str(raw.startTime),
      endTime: str(raw.endTime),
      location: str(raw.location),
      agenda: str(raw.agenda),
      notes: str(raw.notes),
      status: CAPTURE_STATUSES.includes(raw.status as CaptureStatus)
        ? raw.status as CaptureStatus : 'Agendada',
      scriptIds: ids(raw.scriptIds),
      postIds: ids(raw.postIds),
      updatedAt: asset.updated_at,
    };
  } catch {
    return null;
  }
}

export function captureSortKey(c: Pick<Capture, 'date' | 'startTime'>): string {
  return `${c.date}T${c.startTime || '99:99'}`;
}
export function sortCaptures(list: Capture[]): Capture[] {
  return [...list].sort((a, b) => captureSortKey(a).localeCompare(captureSortKey(b)));
}
/** Hoje local em YYYY-MM-DD. */
export function todayKey(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
/** Próximas: agendadas de hoje em diante, em ordem. */
export function upcomingCaptures(list: Capture[], today = todayKey()): Capture[] {
  return sortCaptures(list.filter((c) => c.status === 'Agendada' && c.date >= today));
}
export function captureTimeLabel(c: Pick<Capture, 'startTime' | 'endTime'>): string {
  if (c.startTime && c.endTime) return `${c.startTime} às ${c.endTime}`;
  if (c.startTime) return `a partir das ${c.startTime}`;
  return '';
}
/** "qui., 18/12/2026" a partir do YYYY-MM-DD (meio-dia local, sem fuso). */
export function captureDateLabel(date: string): string {
  const d = new Date(`${date}T12:00:00`);
  if (Number.isNaN(d.getTime())) return date;
  const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' }).format(d);
  return `${weekday} ${d.toLocaleDateString('pt-BR')}`;
}
