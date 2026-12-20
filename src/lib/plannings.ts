import type { Asset } from '@/types/domain';

/* Planejamentos destrinchados sem tabela nova: linha em `assets`
 * (RLS do dono, cascade com o cliente), kind 'Planejamento',
 * content = prefixo + JSON tipado — mesmo padrão de Roteiros
 * (src/lib/scripts.ts) e Dia de Captação (src/lib/captures.ts).
 * É área interna do gestor: nada disto entra no bundle do portal
 * de aprovação nem precisa de SQL. */

export const PLANNING_KIND = 'Planejamento';
const PLANNING_PREFIX = '__ECOSSISTEMA_PLANEJAMENTO_V1__:';

export type PlanningItemKind = 'post' | 'reel' | 'stories' | 'execucao';
export type PlanningItemStatus =
  | 'a_detalhar' | 'a_produzir' | 'em_producao' | 'pronto' | 'publicado';

export const PLANNING_STATUS_LABEL: Record<PlanningItemStatus, string> = {
  a_detalhar: 'A detalhar',
  a_produzir: 'A produzir',
  em_producao: 'Em produção',
  pronto: 'Pronto',
  publicado: 'Publicado',
};
export const PLANNING_STATUS_COLOR: Record<PlanningItemStatus, string> = {
  a_detalhar: '#d97706',
  a_produzir: '#94a3b8',
  em_producao: '#6c5cff',
  pronto: '#16a34a',
  publicado: '#0d9488',
};
export const PLANNING_FORMATS = [
  'Estático', 'Mini carrossel', 'Carrossel', 'Reel', 'Stories', 'Stories de execução',
];

export interface PlanningScene { label: string; content: string }
export interface PlanningCheck { label: string; done: boolean }
export interface PlanningAlert {
  id: string;
  severity: 'atencao' | 'pendente' | 'info';
  title: string;
  body: string;
  resolved: boolean;
}
export interface PlanningWeek {
  id: string;
  number: number;
  title: string;
  periodLabel: string;
  startDate: string | null;
  endDate: string | null;
  objective: string;
}
export interface PlanningItem {
  id: string;
  weekNumber: number;
  kind: PlanningItemKind;
  format: string;
  code: string;
  title: string;
  approach: string;
  points: string[];
  slides: PlanningScene[];
  scenes: PlanningScene[];
  sequence: string[];
  captureNotes: string;
  direction: string;
  reference: string;
  priorityLabel: string;
  priorityRank: number | null;
  substitutable: string;
  status: PlanningItemStatus;
  notes: string;
  pendingDetail: boolean;
  sort: number;
  checklist: PlanningCheck[];
  captureChecklist: PlanningCheck[];
  /** Anti-duplicação do "Gerar conteúdos": post já criado a partir daqui. */
  generatedPostId: string | null;
  generatedScriptId: string | null;
}
export interface PlanningDoc {
  id?: string;
  clientId: string;
  /** Chave do exemplo semeado (idempotência); ausente nos importados. */
  seedKey?: string;
  month: number | null;
  year: number | null;
  monthLabel: string;
  theme: string;
  pillar: string;
  generalObjective: string;
  narrative: string[];
  strategicDirection: string;
  finalRecommendation: string;
  nextBridge: string;
  declaredVolume: Record<string, unknown>;
  alerts: PlanningAlert[];
  reviewChunks: string[];
  rawText: string;
  weeks: PlanningWeek[];
  items: PlanningItem[];
  updatedAt?: string;
}

let seq = 0;
export function newPlanningItemId(): string {
  seq += 1;
  return `item-${Date.now().toString(36)}-${seq}`;
}

export function defaultChecklist(kind: PlanningItemKind): PlanningCheck[] {
  const labels = kind === 'reel'
    ? ['Roteiro fechado', 'Captação feita', 'Edição', 'Legenda', 'Aprovação', 'Publicação']
    : kind === 'stories' || kind === 'execucao'
      ? ['Sequência montada', 'Artes prontas', 'Revisão', 'Publicação']
      : ['Arte', 'Legenda', 'Revisão', 'Aprovação', 'Publicação'];
  return labels.map((label) => ({ label, done: false }));
}
export function defaultCaptureChecklist(): PlanningCheck[] {
  return ['Local / autorização', 'Equipamento', 'Cenas captadas', 'Backup do material']
    .map((label) => ({ label, done: false }));
}

export function planningTitle(planning: Pick<PlanningDoc, 'monthLabel' | 'theme'>): string {
  return [planning.monthLabel, planning.theme].filter(Boolean).join(' — ')
    || 'Planejamento destrinchado';
}

export function isPlanningAsset(asset: Pick<Asset, 'kind' | 'content'>): boolean {
  return asset.kind === PLANNING_KIND
    && typeof asset.content === 'string' && asset.content.startsWith(PLANNING_PREFIX);
}

export function serializePlanning(planning: PlanningDoc): string {
  const { id: _id, updatedAt: _u, ...rest } = planning;
  return PLANNING_PREFIX + JSON.stringify(rest);
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const strList = (v: unknown) => (Array.isArray(v)
  ? v.filter((x): x is string => typeof x === 'string') : []);
const sceneList = (v: unknown): PlanningScene[] => (Array.isArray(v)
  ? v.filter((s) => s && typeof s === 'object')
    .map((s) => {
      const row = s as Record<string, unknown>;
      return { label: str(row.label), content: str(row.content) };
    })
  : []);
const checkList = (v: unknown, fallback: PlanningCheck[]): PlanningCheck[] => {
  if (!Array.isArray(v) || v.length === 0) return fallback;
  return v.filter((c) => c && typeof c === 'object')
    .map((c) => {
      const row = c as Record<string, unknown>;
      return { label: str(row.label), done: row.done === true };
    })
    .filter((c) => c.label);
};

export function parsePlanning(asset: Asset): PlanningDoc | null {
  if (!isPlanningAsset(asset)) return null;
  try {
    const raw = JSON.parse(
      (asset.content ?? '').slice(PLANNING_PREFIX.length),
    ) as Partial<PlanningDoc>;
    const weeks: PlanningWeek[] = (Array.isArray(raw.weeks) ? raw.weeks : [])
      .filter((w) => w && typeof w === 'object')
      .map((w, i) => ({
        id: str(w.id) || `semana-${w.number ?? i + 1}`,
        number: typeof w.number === 'number' ? w.number : i + 1,
        title: str(w.title),
        periodLabel: str(w.periodLabel),
        startDate: typeof w.startDate === 'string' ? w.startDate : null,
        endDate: typeof w.endDate === 'string' ? w.endDate : null,
        objective: str(w.objective),
      }))
      .sort((a, b) => a.number - b.number);
    const items: PlanningItem[] = (Array.isArray(raw.items) ? raw.items : [])
      .filter((item) => item && typeof item === 'object')
      .map((item, i) => {
        const kind = (['post', 'reel', 'stories', 'execucao'].includes(str(item.kind))
          ? str(item.kind) : 'post') as PlanningItemKind;
        const status = (Object.keys(PLANNING_STATUS_LABEL).includes(str(item.status))
          ? str(item.status) : 'a_produzir') as PlanningItemStatus;
        return {
          id: str(item.id) || `item-${i + 1}`,
          weekNumber: typeof item.weekNumber === 'number' ? item.weekNumber : 1,
          kind,
          format: str(item.format) || 'Estático',
          code: str(item.code),
          title: str(item.title),
          approach: str(item.approach),
          points: strList(item.points),
          slides: sceneList(item.slides),
          scenes: sceneList(item.scenes),
          sequence: strList(item.sequence),
          captureNotes: str(item.captureNotes),
          direction: str(item.direction),
          reference: str(item.reference),
          priorityLabel: str(item.priorityLabel),
          priorityRank: typeof item.priorityRank === 'number' ? item.priorityRank : null,
          substitutable: str(item.substitutable),
          status,
          notes: str(item.notes),
          pendingDetail: item.pendingDetail === true,
          sort: typeof item.sort === 'number' ? item.sort : i + 1,
          checklist: checkList(item.checklist, defaultChecklist(kind)),
          captureChecklist: checkList(
            item.captureChecklist, kind === 'reel' ? defaultCaptureChecklist() : []),
          generatedPostId: typeof item.generatedPostId === 'string' && item.generatedPostId
            ? item.generatedPostId : null,
          generatedScriptId: typeof item.generatedScriptId === 'string' && item.generatedScriptId
            ? item.generatedScriptId : null,
        };
      })
      .sort((a, b) => a.weekNumber - b.weekNumber || a.sort - b.sort);
    const alerts: PlanningAlert[] = (Array.isArray(raw.alerts) ? raw.alerts : [])
      .filter((a) => a && typeof a === 'object')
      .map((a, i) => ({
        id: str(a.id) || `alerta-${i + 1}`,
        severity: (['atencao', 'pendente', 'info'].includes(str(a.severity))
          ? str(a.severity) : 'info') as PlanningAlert['severity'],
        title: str(a.title),
        body: str(a.body),
        resolved: a.resolved === true,
      }));
    return {
      id: asset.id,
      clientId: asset.client_id,
      seedKey: str(raw.seedKey) || undefined,
      month: typeof raw.month === 'number' ? raw.month : null,
      year: typeof raw.year === 'number' ? raw.year : null,
      monthLabel: str(raw.monthLabel),
      theme: str(raw.theme),
      pillar: str(raw.pillar),
      generalObjective: str(raw.generalObjective),
      narrative: strList(raw.narrative),
      strategicDirection: str(raw.strategicDirection),
      finalRecommendation: str(raw.finalRecommendation),
      nextBridge: str(raw.nextBridge),
      declaredVolume: raw.declaredVolume && typeof raw.declaredVolume === 'object'
        ? raw.declaredVolume as Record<string, unknown> : {},
      alerts,
      reviewChunks: strList(raw.reviewChunks),
      rawText: str(raw.rawText),
      weeks,
      items,
      updatedAt: asset.updated_at,
    };
  } catch {
    return null;
  }
}

/* ---------- contagens (banner sempre fecha com a lista) ---------- */
export interface PlanningCounts {
  total: number; feed: number; estatico: number; miniCarrossel: number;
  carrossel: number; reels: number; stories: number; execucao: number;
  gerados: number; pendentes: number;
}
export function planningCounts(items: PlanningItem[]): PlanningCounts {
  const by = (fn: (i: PlanningItem) => boolean) => items.filter(fn).length;
  return {
    total: items.length,
    feed: by((i) => i.kind === 'post'),
    estatico: by((i) => i.format === 'Estático'),
    miniCarrossel: by((i) => i.format === 'Mini carrossel'),
    carrossel: by((i) => i.format === 'Carrossel'),
    reels: by((i) => i.kind === 'reel'),
    stories: by((i) => i.kind === 'stories'),
    execucao: by((i) => i.kind === 'execucao'),
    gerados: by((i) => Boolean(i.generatedPostId)),
    pendentes: by((i) => i.pendingDetail),
  };
}

/** Formato do item destrinchado → formato de post do Planejamento. */
export function postFormatFor(item: PlanningItem): string {
  if (item.kind === 'reel') return 'Reels';
  if (item.kind === 'stories' || item.kind === 'execucao') return 'Stories';
  if (item.format === 'Mini carrossel') return 'Mini-carrossel';
  if (item.format === 'Carrossel') return 'Carrossel';
  return 'Post';
}

/* ---------- textos prontos (brief / resumo / .md) ---------- */
export function itemBrief(
  planning: PlanningDoc, item: PlanningItem, clientName?: string,
): string {
  const week = planning.weeks.find((w) => w.number === item.weekNumber);
  const lines: string[] = [
    `📌 ${item.code ? `${item.code} · ` : ''}${item.format} — Semana ${item.weekNumber}${week?.title ? ` (${week.title})` : ''}`,
  ];
  if (clientName) lines.push(`Cliente: ${clientName}`);
  if (planning.monthLabel || planning.theme) {
    lines.push(`Planejamento: ${planningTitle(planning)}`);
  }
  lines.push('', `Título/tema: ${item.title}`);
  if (item.approach) lines.push('', `Abordagem: ${item.approach}`);
  if (item.points.length) {
    lines.push('', 'Pontos para desenvolver:', ...item.points.map((p) => `• ${p}`));
  }
  if (item.slides.length) {
    lines.push('', 'Estrutura:', ...item.slides.map((s) => `${s.label}: ${s.content}`));
  }
  if (item.scenes.length) {
    lines.push('', 'Roteiro:', ...item.scenes.map((s) => `${s.label}: ${s.content}`));
  }
  if (item.sequence.length) {
    lines.push('', 'Sequência:', ...item.sequence.map((s, i) => `${i + 1}. ${s}`));
  }
  if (item.captureNotes) lines.push('', `Captação: ${item.captureNotes}`);
  if (item.priorityLabel || item.priorityRank) {
    lines.push(`Prioridade: ${[item.priorityRank ? `#${item.priorityRank}` : '', item.priorityLabel].filter(Boolean).join(' — ')}`);
  }
  if (item.substitutable) lines.push(`Substituível? ${item.substitutable}`);
  if (item.direction) lines.push('', `Direcionamento: ${item.direction}`);
  if (item.reference) lines.push(`Referência citada: ${item.reference}`);
  if (item.notes) lines.push('', `Observação: ${item.notes}`);
  if (item.pendingDetail) lines.push('', '⚠️ Item a detalhar (só o volume estava previsto).');
  return lines.join('\n').trim();
}

export function weekSummary(
  planning: PlanningDoc, week: PlanningWeek, clientName?: string,
): string {
  const items = planning.items.filter((i) => i.weekNumber === week.number);
  const lines: string[] = [
    `🗓️ Semana ${week.number}${week.periodLabel ? ` (${week.periodLabel})` : ''} — ${week.title}`,
  ];
  if (clientName) lines.push(`Cliente: ${clientName}`);
  if (planning.monthLabel) lines.push(planningTitle(planning));
  if (week.objective) lines.push('', `Objetivo: ${week.objective}`);
  lines.push('');
  for (const item of items) {
    lines.push(`• ${item.code ? `${item.code} · ` : ''}${item.format}: ${item.title}${item.pendingDetail ? ' (a detalhar)' : ''}`);
  }
  return lines.join('\n').trim();
}

export function planningMarkdown(planning: PlanningDoc, clientName?: string): string {
  const counts = planningCounts(planning.items);
  const lines: string[] = [
    `# ${clientName ? `${clientName} — ` : ''}Planejamento destrinchado`,
    '',
    `**${planningTitle(planning)}**`,
  ];
  if (planning.pillar) lines.push(`- Pilar: ${planning.pillar}`);
  lines.push(`- Conteúdos: ${counts.total} (${counts.feed} feed · ${counts.reels} Reels · ${counts.stories} Stories${counts.execucao ? ` · ${counts.execucao} execução a detalhar` : ''})`);
  if (planning.generalObjective) lines.push('', '## Objetivo geral', '', planning.generalObjective);
  if (planning.narrative.length) {
    lines.push('', '## Linha narrativa', '',
      ...planning.narrative.map((n, i) => `${i + 1}. ${n}`));
  }
  const openAlerts = planning.alerts.filter((a) => !a.resolved);
  if (openAlerts.length) {
    lines.push('', '## Alertas de coerência', '');
    for (const alert of openAlerts) lines.push(`- **${alert.title}** — ${alert.body}`);
  }
  for (const week of planning.weeks) {
    lines.push('', `## Semana ${week.number} — ${week.title}${week.periodLabel ? ` (${week.periodLabel})` : ''}`);
    if (week.objective) lines.push('', `Objetivo: ${week.objective}`);
    for (const item of planning.items.filter((i) => i.weekNumber === week.number)) {
      lines.push('', `### ${item.code ? `${item.code} · ` : ''}${item.format} — ${item.title}`, '');
      lines.push(itemBrief(planning, item));
    }
  }
  if (planning.strategicDirection) {
    lines.push('', '## Direcionamento estratégico', '', planning.strategicDirection);
  }
  if (planning.finalRecommendation) {
    lines.push('', '## Recomendação', '', planning.finalRecommendation);
  }
  if (planning.nextBridge) lines.push('', '## Ponte para o próximo mês', '', planning.nextBridge);
  if (planning.reviewChunks.length) {
    lines.push('', '## Trechos para revisar', '',
      ...planning.reviewChunks.map((chunk) => `- ${chunk.replace(/\n/g, ' ')}`));
  }
  return lines.join('\n').trim() + '\n';
}

/* ---------- parser heurístico do texto bruto colado ----------
 * Reconhece semanas, posts, reels, stories, títulos, abordagens,
 * roteiros, slides, sequências, prioridades e objetivos. Nada é
 * descartado em silêncio: trechos não reconhecidos vão para
 * `reviewChunks` ("trechos para revisar"). */
const MONTHS: Record<string, number> = {
  janeiro: 1, fevereiro: 2, março: 3, marco: 3, abril: 4, maio: 5, junho: 6,
  julho: 7, agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12,
};
export const PLANNING_MONTH_NAMES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

function clean(line: string): string {
  return line.replace(/\s+/g, " ").trim();
}

function titleCaseMonth(month: number | null, year: number | null): string {
  if (!month) return year ? String(year) : "";
  const name = PLANNING_MONTH_NAMES[month - 1] ?? "";
  return year ? `${name} de ${year}` : name;
}

export function parsePlanningText(
  raw: string,
  overrides: { clientId: string; month?: number | null; year?: number | null; theme?: string },
): PlanningDoc {
  const lines = raw.split(/\r?\n/);
  const planning: PlanningDoc = {
    clientId: overrides.clientId,
    month: null,
    year: null,
    monthLabel: "",
    theme: "",
    pillar: "",
    generalObjective: "",
    narrative: [],
    strategicDirection: "",
    finalRecommendation: "",
    nextBridge: "",
    declaredVolume: {},
    alerts: [],
    reviewChunks: [],
    rawText: raw,
    weeks: [],
    items: [],
  };
  const weeks: PlanningWeek[] = [];
  const items: PlanningItem[] = [];
  const review: string[] = [];
  let reviewBuffer: string[] = [];
  const flushReview = () => {
    const text = reviewBuffer.join("\n").trim();
    if (text) review.push(text);
    reviewBuffer = [];
  };
  const addReview = (text: string) => reviewBuffer.push(text);

  let currentWeek: PlanningWeek | null = null;
  let currentItem: PlanningItem | null = null;
  let field: string | null = null; // campo que recebe linhas de continuação
  let trailing = false;
  let trailingHeading = "";
  let sortInWeek = 0;

  const appendField = (text: string) => {
    if (!text) return;
    if (field === "generalObjective") {
      planning.generalObjective = [planning.generalObjective, text].filter(Boolean).join(" ");
    } else if (field === "weekObjective" && currentWeek) {
      currentWeek.objective = [currentWeek.objective, text].filter(Boolean).join(" ");
    } else if (currentItem && field) {
      if (field === "approach") currentItem.approach = [currentItem.approach, text].filter(Boolean).join(" ");
      else if (field === "direction") currentItem.direction = [currentItem.direction, text].filter(Boolean).join(" ");
      else if (field === "capture") currentItem.captureNotes = [currentItem.captureNotes, text].filter(Boolean).join(" ");
      else if (field === "notes") currentItem.notes = [currentItem.notes, text].filter(Boolean).join(" ");
      else if (field === "title") currentItem.title = text;
      else addReview(text);
    } else if (field === "strategic") {
      planning.strategicDirection = [planning.strategicDirection, text].filter(Boolean).join("\n");
    } else {
      addReview(text);
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      if (reviewBuffer.length) flushReview();
      continue;
    }
    const flat = clean(line);

    // ----- Seções finais numeradas (5. Seleção..., 6. Calendário..., 7. Direcionamento...)
    const trailingMatch = flat.match(/^\d+\.\s+(seleção|calendário|direcionamento estratégico|volume|prioridades)/i);
    if (trailingMatch && weeks.length > 0) {
      flushReview();
      trailing = true;
      trailingHeading = flat;
      currentItem = null;
      field = /direcionamento estratégico/i.test(flat) ? "strategic" : null;
      if (field !== "strategic") addReview(flat);
      continue;
    }
    if (trailing) {
      // Linha da tabela de prioridade: 1 \t Semana 2 \t Reel \t Substituível?
      const cells = rawLine.split("\t").map((c) => c.trim()).filter(Boolean);
      const rankMatch = flat.match(/^(\d{1,2})\s+semana\s+(\d{1,2})\s+(.+)$/i);
      if (cells.length >= 3 && /^\d{1,2}$/.test(cells[0] ?? "") && /^semana\s+\d/i.test(cells[1] ?? "")) {
        const rank = Number(cells[0]);
        const weekNo = Number((cells[1] ?? "").replace(/\D/g, ""));
        const reel = items.find((i) => i.kind === "reel" && i.weekNumber === weekNo);
        if (reel) {
          reel.priorityRank = rank;
          if (cells[3]) reel.substitutable = cells[3];
          continue;
        }
      }
      if (rankMatch && field !== "strategic") {
        const rank = Number(rankMatch[1]);
        const weekNo = Number(rankMatch[2]);
        const reel = items.find((i) => i.kind === "reel" && i.weekNumber === weekNo);
        if (reel) {
          reel.priorityRank = rank;
          continue;
        }
      }
      if (/^minha recomendação:/i.test(flat)) {
        planning.finalRecommendation = flat.replace(/^minha recomendação:\s*/i, "");
        field = "recommendation";
        continue;
      }
      if (field === "recommendation") {
        planning.finalRecommendation = [planning.finalRecommendation, flat].filter(Boolean).join(" ");
        continue;
      }
      if (field === "strategic") {
        if (/prepara o terreno|mês seguinte|próximo mês/i.test(flat) && !planning.nextBridge) {
          planning.nextBridge = flat;
        } else {
          appendField(flat);
        }
        continue;
      }
      addReview(flat);
      continue;
    }

    // ----- Semana
    const weekMatch = flat.match(/^semana\s+(\d{1,2})\s*[—–-]\s*(.+)$/i);
    if (weekMatch) {
      flushReview();
      const number = Number(weekMatch[1]);
      currentWeek = {
        id: `semana-${number}`,
        number,
        title: weekMatch[2] ?? "",
        periodLabel: "",
        startDate: null,
        endDate: null,
        objective: "",
      };
      weeks.push(currentWeek);
      currentItem = null;
      field = null;
      sortInWeek = 0;
      continue;
    }

    // ----- Item (Post / Reel / Stories)
    const itemMatch = flat.match(/^(post|reel|stories)\s*(\d{1,2})?\s*[—–-]\s*(.+)$/i);
    if (itemMatch && currentWeek) {
      flushReview();
      const type = (itemMatch[1] ?? "").toLowerCase();
      const num = itemMatch[2] ? itemMatch[2].padStart(2, "0") : "";
      const suffix = itemMatch[3] ?? "";
      let kind: PlanningItemKind = "post";
      let format = "Estático";
      if (type === "reel") {
        kind = "reel";
        format = "Reel";
      } else if (type === "stories") {
        kind = /execu/i.test(suffix) ? "execucao" : "stories";
        format = kind === "execucao" ? "Stories de execução" : "Stories";
      } else if (/mini\s*carrossel/i.test(suffix)) format = "Mini carrossel";
      else if (/carrossel/i.test(suffix)) format = "Carrossel";
      else if (/est[áa]tico/i.test(suffix)) format = "Estático";
      else format = suffix;
      const label = type === "post" ? "Post" : type === "reel" ? "Reel" : "Stories";
      const code =
        kind === "stories" || kind === "execucao"
          ? `${label} ${num} — ${suffix}`.trim()
          : `${label} ${num}`.trim();
      sortInWeek += 1;
      currentItem = {
        id: newPlanningItemId(),
        weekNumber: currentWeek.number,
        kind,
        format,
        code,
        title: "",
        approach: "",
        points: [],
        slides: [],
        scenes: [],
        sequence: [],
        captureNotes: "",
        direction: "",
        reference: "",
        priorityLabel: "",
        priorityRank: null,
        substitutable: "",
        status: kind === "execucao" ? "a_detalhar" : "a_produzir",
        notes: type === "reel" && /capta/i.test(suffix) ? "Captação própria." : "",
        pendingDetail: kind === "execucao",
        sort: sortInWeek,
        checklist: defaultChecklist(kind),
        captureChecklist: kind === "reel" ? defaultCaptureChecklist() : [],
        generatedPostId: null,
        generatedScriptId: null,
      };
      items.push(currentItem);
      field = null;
      continue;
    }

    // ----- Cabeçalho do planejamento (antes da Semana 1)
    if (!currentWeek) {
      const clientMatch = flat.match(/^(.+?)\s*[—–-]\s*planejamento/i);
      if (clientMatch) continue; // cliente vem do formulário (Cliente em foco)
      const monthMatch = flat.match(
        /(janeiro|fevereiro|março|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\s+de\s+(\d{4})(?:\s*\|\s*(.+))?/i,
      );
      if (monthMatch) {
        planning.month = MONTHS[(monthMatch[1] ?? "").toLowerCase()] ?? null;
        planning.year = Number(monthMatch[2]);
        if (monthMatch[3]) planning.theme = monthMatch[3].trim();
        continue;
      }
      if (/^pilar:/i.test(flat)) {
        planning.pillar = flat.replace(/^pilar:\s*/i, "").replace(/\.$/, "");
        continue;
      }
      if (/^objetivo geral:/i.test(flat)) {
        planning.generalObjective = flat.replace(/^objetivo geral:\s*/i, "");
        field = "generalObjective";
        continue;
      }
      if (/^linha narrativa/i.test(flat)) {
        field = "narrative";
        continue;
      }
      const narrativeMatch = flat.match(/^\d+[.)]\s+(.+)$/);
      if (field === "narrative" && narrativeMatch) {
        planning.narrative.push(narrativeMatch[1] ?? "");
        continue;
      }
      if (/^\d{1,3}$/.test(flat)) {
        addReview(`Número solto no texto: ${flat} (possível número de página do documento original)`);
        continue;
      }
      if (field === "generalObjective") {
        appendField(flat);
        continue;
      }
      addReview(flat);
      continue;
    }

    // ----- Dentro de uma semana
    const periodMatch = flat.match(/^(\d{1,2})\s+a\s+(\d{1,2})\s+de\s+([a-zç]+)(?:\s+de\s+(\d{4}))?$/i);
    if (periodMatch && !currentItem && !currentWeek.periodLabel) {
      currentWeek.periodLabel = flat;
      const monthNo = MONTHS[(periodMatch[3] ?? "").toLowerCase()] ?? planning.month;
      const yearNo = periodMatch[4] ? Number(periodMatch[4]) : planning.year;
      if (monthNo && yearNo) {
        const pad = (n: string) => n.padStart(2, "0");
        currentWeek.startDate = `${yearNo}-${pad(String(monthNo))}-${pad(periodMatch[1] ?? "1")}`;
        currentWeek.endDate = `${yearNo}-${pad(String(monthNo))}-${pad(periodMatch[2] ?? "1")}`;
      }
      continue;
    }
    if (/^objetivo:/i.test(flat) && !currentItem) {
      currentWeek.objective = flat.replace(/^objetivo:\s*/i, "");
      field = "weekObjective";
      continue;
    }

    if (currentItem) {
      // Referência/fonte citada (domínio solto)
      if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(flat) && !currentItem.reference) {
        currentItem.reference = flat;
        continue;
      }
      if (/^t[íi]tulo d[ae] (arte|capa):?\s*(.*)$/i.test(flat)) {
        const rest = flat.replace(/^t[íi]tulo d[ae] (arte|capa):?\s*/i, "");
        if (rest) currentItem.title = rest;
        field = rest ? null : "title";
        continue;
      }
      if (/^tema:\s*(.+)$/i.test(flat)) {
        currentItem.title = flat.replace(/^tema:\s*/i, "");
        field = null;
        continue;
      }
      if (/^abordagem:\s*(.*)$/i.test(flat)) {
        currentItem.approach = flat.replace(/^abordagem:\s*/i, "");
        field = "approach";
        continue;
      }
      if (/^direcionamento:\s*(.*)$/i.test(flat)) {
        currentItem.direction = flat.replace(/^direcionamento:\s*/i, "");
        field = "direction";
        continue;
      }
      if (/^pontos para desenvolver:?$/i.test(flat)) {
        field = "points";
        continue;
      }
      if (/^estrutura sugerida:?$/i.test(flat)) {
        field = "slides";
        continue;
      }
      if (/^roteiro:?$/i.test(flat)) {
        field = "scenes";
        continue;
      }
      if (/^capta[çc][ãa]o:\s*(.*)$/i.test(flat)) {
        currentItem.captureNotes = flat.replace(/^capta[çc][ãa]o:\s*/i, "");
        field = "capture";
        continue;
      }
      if (/^observa[çc][ãa]o:\s*(.*)$/i.test(flat)) {
        const obs = flat.replace(/^observa[çc][ãa]o:\s*/i, "");
        currentItem.notes = [currentItem.notes, obs].filter(Boolean).join(" ");
        field = "notes";
        continue;
      }
      if (/prioridade|priorit[áa]rio/i.test(flat) && flat.length < 80 && !currentItem.priorityLabel) {
        currentItem.priorityLabel = flat;
        continue;
      }
      // Linhas de tabela (slides / cenas) separadas por tab
      const cells = rawLine.split("\t").map((c) => c.trim()).filter(Boolean);
      if ((field === "slides" || field === "scenes") && cells.length >= 2) {
        const [first, ...rest] = cells;
        if (/^(slide|cena|conte[úu]do|direcionamento)$/i.test(first ?? "")) continue;
        const label =
          field === "slides"
            ? `Slide ${first}`
            : /^\d+$/.test(first ?? "")
              ? `Cena ${first}`
              : (first ?? "");
        const entry = { label, content: rest.join(" ") };
        if (field === "slides") currentItem.slides.push(entry);
        else currentItem.scenes.push(entry);
        continue;
      }
      if (field === "scenes") {
        const sceneMatch = flat.match(/^(abertura|encerramento|cena\s*\d+|\d{1,2})\s*[—–:-]?\s+(.+)$/i);
        if (sceneMatch) {
          const label = /^\d+$/.test(sceneMatch[1] ?? "")
            ? `Cena ${sceneMatch[1]}`
            : (sceneMatch[1] ?? "");
          currentItem.scenes.push({ label, content: sceneMatch[2] ?? "" });
          continue;
        }
      }
      if (field === "slides") {
        const slideMatch = flat.match(/^(?:slide\s*)?(\d{1,2})\s*[—–:-]?\s+(.+)$/i);
        if (slideMatch) {
          currentItem.slides.push({ label: `Slide ${slideMatch[1]}`, content: slideMatch[2] ?? "" });
          continue;
        }
      }
      // Bullets
      const bullet = flat.match(/^[-•*]\s+(.+)$/);
      if (bullet) {
        if (field === "points" || currentItem.kind === "post") currentItem.points.push(bullet[1] ?? "");
        else appendField(bullet[1] ?? "");
        continue;
      }
      // Sequência numerada de Stories
      const numbered = flat.match(/^\d+[.)]\s+(.+)$/);
      if (numbered && (currentItem.kind === "stories" || currentItem.kind === "execucao")) {
        currentItem.sequence.push(numbered[1] ?? "");
        field = "sequence";
        continue;
      }
      if (/^\d{1,3}$/.test(flat)) {
        addReview(`Número solto no texto: ${flat} (possível número de página do documento original)`);
        continue;
      }
      if (field === "title") {
        currentItem.title = flat;
        field = null;
        continue;
      }
      if (field && field !== "points" && field !== "slides" && field !== "scenes" && field !== "sequence") {
        appendField(flat);
        continue;
      }
      addReview(flat);
      continue;
    }

    if (field === "weekObjective") {
      appendField(flat);
      continue;
    }
    addReview(flat);
  }
  flushReview();
  void trailingHeading;

  // Overrides do formulário têm prioridade sobre o que o parser achou.
  if (overrides.month) planning.month = overrides.month;
  if (overrides.year) planning.year = overrides.year;
  if (overrides.theme?.trim()) planning.theme = overrides.theme.trim();
  planning.monthLabel = titleCaseMonth(planning.month, planning.year);
  planning.reviewChunks = review;
  planning.weeks = weeks;
  planning.items = items;
  // Coerência: volume declarado no texto × itens detalhados.
  const declared = raw.match(/(\d+)\s+est[áa]ticos?\s*\+\s*(\d+)\s+carross[ée]is/i);
  if (declared) {
    const counts = planningCounts(items);
    const declaredStatic = Number(declared[1]);
    const declaredCarousel = Number(declared[2]);
    const detailedCarousel = counts.miniCarrossel + counts.carrossel;
    if (declaredStatic !== counts.estatico || declaredCarousel !== detailedCarousel) {
      planning.alerts.push({
        id: "volume-feed",
        severity: "atencao",
        title: "Divergência no volume de feed — decidir",
        body: `O texto declara ${declaredStatic} estático(s) + ${declaredCarousel} carrossel(éis)/mini, mas as semanas detalhadas somam ${counts.estatico} estático(s) + ${detailedCarousel} carrossel(éis)/mini. Conferir se falta item ou se o volume declarado já conta algum item das semanas.`,
        resolved: false,
      });
    }
  }
  const pendingItems = items.filter((i) => i.pendingDetail);
  if (pendingItems.length) {
    planning.alerts.push({
      id: "itens-a-detalhar",
      severity: "pendente",
      title: `${pendingItems.length} item(ns) a detalhar`,
      body: "Itens previstos só no volume, sem tema nem sequência no texto. Ficaram como slots pendentes, sem tema inventado.",
      resolved: false,
    });
  }
  if (review.length > 0) {
    planning.alerts.push({
      id: "trechos-revisar",
      severity: "pendente",
      title: `${review.length} trecho(s) para revisar`,
      body: "Partes do texto colado que o destrinche não reconheceu automaticamente. Elas ficaram guardadas na visão geral, em “Trechos para revisar”, para você aproveitar ou descartar.",
      resolved: false,
    });
  }
  // Título provisório para itens sem título reconhecido (editável na prévia).
  for (const item of items) {
    if (!item.title) item.title = `${item.code} — título a definir`;
  }
  return planning;
}
