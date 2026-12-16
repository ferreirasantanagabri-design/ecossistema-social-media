import type { Asset } from '@/types/domain';

/* Roteiros sem SQL novo de tabela: linha em `assets` (RLS do dono, cascade
 * com o cliente), kind 'Roteiro', content = prefixo + JSON tipado.
 * Associação post↔roteiro: item técnico no checklist do post
 * (`__ECOSSISTEMA_ROTEIRO_V1__:<id do asset>`), escondido das telas —
 * mesmo padrão das páginas do Canva. O portal recebe os roteiros pelo
 * bundle (SQL) só quando a Visualização do Cliente permite. */

export const SCRIPT_KIND = 'Roteiro';
const SCRIPT_PREFIX = '__ECOSSISTEMA_ROTEIRO_V1__:';
export const POST_SCRIPT_PREFIX = '__ECOSSISTEMA_ROTEIRO_POST_V1__:';

export interface ScriptSection { id: string; title: string; body: string }
export interface VideoScript {
  id?: string;
  clientId: string;
  title: string;
  format: string; // Stories | Reels | Vídeo
  sections: ScriptSection[];
  updatedAt?: string;
}

let seq = 0;
export function newSection(title = '', body = ''): ScriptSection {
  seq += 1;
  return { id: `s${Date.now().toString(36)}${seq}`, title, body };
}

/** Estrutura inicial pré-pronta — Gabriel renomeia, adiciona, remove e
 *  reordena as seções livremente depois. */
export function defaultScriptSections(): ScriptSection[] {
  return [
    newSection('Objetivo', ''),
    newSection('Gancho / Abertura (0–3s)', ''),
    newSection('Desenvolvimento / Cenas', ''),
    newSection('Fala / Texto na tela', ''),
    newSection('CTA', ''),
    newSection('Observações de produção', ''),
  ];
}

export function emptyScript(clientId: string, format = 'Vídeo'): VideoScript {
  return { clientId, title: '', format, sections: defaultScriptSections() };
}

export function isScriptAsset(asset: Pick<Asset, 'kind' | 'content'>): boolean {
  return asset.kind === SCRIPT_KIND
    && typeof asset.content === 'string' && asset.content.startsWith(SCRIPT_PREFIX);
}

export function serializeScript(script: VideoScript): string {
  const { id: _id, updatedAt: _u, ...rest } = script;
  return SCRIPT_PREFIX + JSON.stringify(rest);
}

export function parseScript(asset: Asset): VideoScript | null {
  if (!isScriptAsset(asset)) return null;
  try {
    const raw = JSON.parse((asset.content ?? '').slice(SCRIPT_PREFIX.length)) as Partial<VideoScript>;
    const sections = Array.isArray(raw.sections)
      ? raw.sections.filter((s) => s && typeof s.title === 'string')
        .map((s, i) => ({
          id: typeof s.id === 'string' && s.id ? s.id : `s${i}`,
          title: s.title, body: typeof s.body === 'string' ? s.body : '',
        }))
      : defaultScriptSections();
    return {
      id: asset.id,
      clientId: asset.client_id,
      title: typeof raw.title === 'string' && raw.title ? raw.title : asset.title,
      format: typeof raw.format === 'string' ? raw.format : 'Vídeo',
      sections: sections.length ? sections : defaultScriptSections(),
      updatedAt: asset.updated_at,
    };
  } catch {
    return null;
  }
}

/** Formatos que podem ter roteiro: Stories e vídeo (Reels/Vídeo/Live). */
export function isScriptFormat(format: string): boolean {
  return format === 'Stories' || format === 'Reels' || format === 'Vídeo' || format === 'Live';
}

export function postScriptId(checklist: string[] | null | undefined): string | null {
  for (const item of checklist ?? []) {
    if (item.startsWith(POST_SCRIPT_PREFIX)) {
      const id = item.slice(POST_SCRIPT_PREFIX.length).trim();
      if (id) return id;
    }
  }
  return null;
}

export function withPostScript(checklist: string[], scriptId: string | null): string[] {
  const visible = checklist.filter((item) => !item.startsWith(POST_SCRIPT_PREFIX));
  return scriptId ? [...visible, `${POST_SCRIPT_PREFIX}${scriptId}`] : visible;
}

/** Texto corrido do roteiro (compartilhar/WhatsApp/PDF simples). */
export function scriptText(script: VideoScript, clientName?: string): string {
  const lines = [`🎬 Roteiro — ${script.title || 'Sem título'}`];
  if (clientName) lines.push(`Cliente: ${clientName}`);
  lines.push(`Formato: ${script.format}`, '');
  for (const section of script.sections) {
    lines.push(`▸ ${section.title || 'Seção'}`);
    if (section.body.trim()) lines.push(section.body.trim());
    lines.push('');
  }
  return lines.join('\n').trim();
}
