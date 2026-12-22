import type { Automation } from '@/types/domain';

/* Presets de dimensionamento (Gabriel, 22/12): internos do gestor —
   nunca aparecem pro cliente (sem rótulo/dimensão no portal). O post
   guarda só as dimensões num item técnico do checklist; a lista de
   presets próprios mora numa linha reservada em `automations`
   (mesmo padrão dos modelos de documento), sem SQL novo. */
export interface SizePreset { id: string; name: string; width: number; height: number; builtin?: boolean }

export const DEFAULT_PRESET: SizePreset = {
  id: 'builtin-1080x1440', name: '4:5 Moderno', width: 1080, height: 1440, builtin: true,
};
export const BUILTIN_PRESETS: SizePreset[] = [
  DEFAULT_PRESET,
  { id: 'builtin-1080x1350', name: '4:5', width: 1080, height: 1350, builtin: true },
];

export const PRESET_META_PREFIX = '__ECOSSISTEMA_PRESET_V1__:';
export const PRESETS_NAME = '__ECOSSISTEMA_PRESETS__';
export const PRESETS_TRIGGER = '__ecossistema_presets__';
const PRESETS_PREFIX = '__ECOSSISTEMA_PRESETS_V1__:';

export function presetKey(p: Pick<SizePreset, 'width' | 'height'>): string {
  return `${p.width}x${p.height}`;
}
export function presetLabel(p: SizePreset): string {
  return `${p.name} — ${p.width}×${p.height}px`;
}
export function parsePresetKey(key: string): { width: number; height: number } | null {
  const m = /^(\d{2,5})x(\d{2,5})$/.exec(key.trim());
  if (!m) return null;
  const width = Number(m[1]); const height = Number(m[2]);
  const ratio = width / height;
  return ratio >= 0.2 && ratio <= 5 ? { width, height } : null;
}
/** Dimensões do preset gravadas no post; null = padrão 1080×1440. */
export function parsePostPreset(checklist: string[] | null | undefined): { width: number; height: number } | null {
  for (const item of checklist ?? []) {
    if (item.startsWith(PRESET_META_PREFIX)) {
      return parsePresetKey(item.slice(PRESET_META_PREFIX.length));
    }
  }
  return null;
}
export function withPostPreset(checklist: string[], key: string): string[] {
  const kept = checklist.filter((item) => !item.startsWith(PRESET_META_PREFIX));
  return parsePresetKey(key) ? [...kept, `${PRESET_META_PREFIX}${key}`] : kept;
}
export function isPresetsAutomation(a: Pick<Automation, 'name' | 'trigger_event'>): boolean {
  return a.name === PRESETS_NAME && a.trigger_event === PRESETS_TRIGGER;
}
export function parseCustomPresets(automations: Automation[]): SizePreset[] {
  const row = automations.find(isPresetsAutomation);
  if (!row || !row.action.startsWith(PRESETS_PREFIX)) return [];
  try {
    const raw = JSON.parse(row.action.slice(PRESETS_PREFIX.length)) as Array<Partial<SizePreset>>;
    return raw.filter((p) => p && typeof p.name === 'string' && p.name.trim()
      && parsePresetKey(`${p.width}x${p.height}`))
      .map((p, i) => ({
        id: typeof p.id === 'string' && p.id ? p.id : `custom-${i}`,
        name: (p.name as string).trim().slice(0, 40),
        width: Number(p.width), height: Number(p.height),
      }));
  } catch { return []; }
}
export function serializeCustomPresets(presets: SizePreset[]): string {
  return PRESETS_PREFIX + JSON.stringify(presets.filter((p) => !p.builtin));
}
