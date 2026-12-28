/**
 * Relatório de métricas em PDF direto (download, sem tela de impressão).
 * Gerador vetorial próprio, A4, paginação limpa sem recortes: capa com
 * cliente/cor/logoBg, KPIs com variação, gráficos desenhados, por
 * conta/rede, Stories, posts em destaque e rodapé com data de geração.
 * Só números entregues pela Meta — o que não veio aparece como "—".
 */

import type { DashboardData } from './metricsDashboard';

export interface MetricsPdfInput {
  clientName: string;
  clientColor: string;
  logoBg: string | null;
  networkLabel: string;
  periodLabel: string;
  rangeLabel: string;
  generatedAt: Date;
  data: DashboardData;
  accountClientName: (clientId: string | null) => string;
}

const W = 595.28;
const H = 841.89;
const MARGIN = 42;
const CONTENT_W = W - MARGIN * 2;

type RGB = [number, number, number];
const NAVY: RGB = [0.067, 0.067, 0.306];
const VIOLET: RGB = [0.424, 0.361, 1];
const AMBER: RGB = [0.961, 0.62, 0.043];
const TEAL: RGB = [0.051, 0.58, 0.533];
const PINK: RGB = [0.859, 0.153, 0.467];
const INK: RGB = [0.09, 0.09, 0.18];
const DIM: RGB = [0.42, 0.43, 0.52];
const LINE: RGB = [0.87, 0.87, 0.92];
const SOFT: RGB = [0.955, 0.955, 0.98];
const GREEN: RGB = [0.086, 0.639, 0.29];
const RED: RGB = [0.863, 0.149, 0.149];
const WHITE: RGB = [1, 1, 1];

function hexToRgb(hex: string | null | undefined, fallback: RGB): RGB {
  const match = /^#([0-9a-fA-F]{6})$/.exec(hex ?? '');
  if (!match) return fallback;
  const value = parseInt(match[1], 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

const num = (v: number) => new Intl.NumberFormat('pt-BR').format(Math.round(v));
const dayLabel = (key: string) => `${key.slice(8, 10)}/${key.slice(5, 7)}`;

/** Texto em WinAnsi (latin1) escapado pro stream do PDF. */
function pdfText(text: string): string {
  return text
    .replace(/[▲]/g, '+').replace(/[▼]/g, '-').replace(/[·•]/g, '-')
    .replace(/—/g, '-').replace(/→/g, '->').replace(/×/g, 'x')
    .replace(/[^\x20-\xFF]/g, '')
    .replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

class PdfBuilder {
  pages: string[] = [];
  private ops: string[] = [];
  y = H - MARGIN;

  private footerNote: string;
  constructor(footerNote: string) { this.footerNote = footerNote; }

  private color([r, g, b]: RGB, stroke = false) {
    this.ops.push(`${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} ${stroke ? 'RG' : 'rg'}`);
  }

  rect(x: number, yTop: number, w: number, h: number, fill: RGB, radius = 0) {
    this.color(fill);
    const y = yTop - h;
    if (radius <= 0) {
      this.ops.push(`${x} ${y} ${w} ${h} re f`);
      return;
    }
    const r = Math.min(radius, w / 2, h / 2);
    this.ops.push(
      `${x + r} ${y} m ${x + w - r} ${y} l ${x + w} ${y} ${x + w} ${y + r} ${x + w} ${y + r} c `
      + `${x + w} ${y + h - r} l ${x + w} ${y + h} ${x + w - r} ${y + h} ${x + w - r} ${y + h} c `
      + `${x + r} ${y + h} l ${x} ${y + h} ${x} ${y + h - r} ${x} ${y + h - r} c `
      + `${x} ${y + r} l ${x} ${y} ${x + r} ${y} ${x + r} ${y} c f`,
    );
  }

  line(x1: number, y1: number, x2: number, y2: number, color: RGB, width = 1) {
    this.color(color, true);
    this.ops.push(`${width} w ${x1} ${y1} m ${x2} ${y2} l S`);
  }

  polyline(points: Array<[number, number]>, color: RGB, width = 2) {
    if (points.length < 2) {
      if (points.length === 1) this.circle(points[0][0], points[0][1], 3, color);
      return;
    }
    this.color(color, true);
    this.ops.push(`${width} w 1 J 1 j `
      + points.map(([x, y], i) => `${x.toFixed(1)} ${y.toFixed(1)} ${i === 0 ? 'm' : 'l'}`).join(' ')
      + ' S');
  }

  circle(cx: number, cy: number, r: number, fill: RGB) {
    this.color(fill);
    const k = r * 0.5523;
    this.ops.push(
      `${cx + r} ${cy} m ${cx + r} ${cy + k} ${cx + k} ${cy + r} ${cx} ${cy + r} c `
      + `${cx - k} ${cy + r} ${cx - r} ${cy + k} ${cx - r} ${cy} c `
      + `${cx - r} ${cy - k} ${cx - k} ${cy - r} ${cx} ${cy - r} c `
      + `${cx + k} ${cy - r} ${cx + r} ${cy - k} ${cx + r} ${cy} c f`,
    );
  }

  text(
    value: string, x: number, yTop: number,
    size = 11, bold = false, color: RGB = INK, align: 'left' | 'right' | 'center' = 'left',
  ) {
    const approxWidth = value.length * size * (bold ? 0.56 : 0.52);
    const tx = align === 'right' ? x - approxWidth
      : align === 'center' ? x - approxWidth / 2 : x;
    this.color(color);
    this.ops.push(
      `BT /${bold ? 'F2' : 'F1'} ${size} Tf ${tx.toFixed(1)} ${(yTop - size).toFixed(1)} Td (${pdfText(value)}) Tj ET`,
    );
  }

  /** Garante espaço vertical; senão fecha a página e abre outra. */
  ensure(height: number) {
    if (this.y - height < MARGIN + 26) this.newPage();
  }

  newPage() {
    this.pages.push(this.ops.join('\n'));
    this.ops = [];
    this.y = H - MARGIN;
  }

  finish(): Uint8Array {
    if (this.ops.length) this.newPage();
    const pageCount = this.pages.length;
    const objects: string[] = [];
    const add = (body: string) => { objects.push(body); return objects.length; };
    // 1 catálogo, 2 páginas, 3/4 fontes; páginas e conteúdos depois.
    const fontRegular = 3;
    const fontBold = 4;
    const pageIds: number[] = [];
    const contentIds: number[] = [];
    this.pages.forEach((ops, index) => {
      const footer = [
        `BT /F1 8.5 Tf ${MARGIN} ${MARGIN - 8} Td (${pdfText(this.footerNote)}) Tj ET`,
        `BT /F1 8.5 Tf ${W - MARGIN - 70} ${MARGIN - 8} Td (Página ${index + 1} de ${pageCount}) Tj ET`,
      ].join('\n');
      const stream = `${ops}\n${footer}`;
      contentIds.push(5 + index * 2 + 1);
      pageIds.push(5 + index * 2);
      objects[5 + index * 2 - 1] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] `
        + `/Resources << /Font << /F1 ${fontRegular} 0 R /F2 ${fontBold} 0 R >> >> `
        + `/Contents ${5 + index * 2 + 1} 0 R >>`;
      objects[5 + index * 2] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
    });
    objects[0] = '<< /Type /Catalog /Pages 2 0 R >>';
    objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageCount} >>`;
    objects[2] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
    objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';

    let pdf = '%PDF-1.4\n';
    const offsets: number[] = [];
    objects.forEach((body, index) => {
      offsets[index] = pdf.length;
      pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
    });
    const xref = pdf.length;
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    offsets.forEach((offset) => {
      pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
    });
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
    const bytes = new Uint8Array(pdf.length);
    for (let i = 0; i < pdf.length; i += 1) bytes[i] = pdf.charCodeAt(i) & 0xff;
    return bytes;
  }
}

function sectionTitle(pdf: PdfBuilder, title: string, subtitle?: string) {
  pdf.ensure(44);
  pdf.text(title, MARGIN, pdf.y, 15, true, NAVY);
  if (subtitle) pdf.text(subtitle, W - MARGIN, pdf.y - 1, 9.5, false, DIM, 'right');
  pdf.y -= 22;
  pdf.line(MARGIN, pdf.y, W - MARGIN, pdf.y, LINE, 1);
  pdf.y -= 14;
}

function lineChart(
  pdf: PdfBuilder,
  days: string[],
  series: Array<{ label: string; color: RGB; values: Array<number | null> }>,
  height = 150,
) {
  pdf.ensure(height + 30);
  const top = pdf.y;
  const left = MARGIN + 44;
  const width = CONTENT_W - 56;
  const all = series.flatMap((s) => s.values).filter((v): v is number => v !== null);
  if (!all.length || all.every((v) => v === 0)) {
    pdf.rect(MARGIN, top, CONTENT_W, 44, SOFT, 10);
    pdf.text('Sem números da Meta neste recorte.', MARGIN + 14, top - 14, 10.5, false, DIM);
    pdf.y = top - 58;
    return;
  }
  const maxRaw = Math.max(...all);
  const minRaw = Math.min(...all);
  const span = Math.max(1, maxRaw - minRaw);
  const yMin = series.length === 1 && minRaw > span * 2
    ? Math.max(0, minRaw - span * 0.25) : 0;
  const yMax = yMin + Math.max(1, (maxRaw - yMin) * 1.12);
  const x = (i: number) => left + (days.length <= 1 ? width / 2 : (i / (days.length - 1)) * width);
  const y = (v: number) => top - height + ((v - yMin) / (yMax - yMin)) * height;
  const ticks = [...new Set([0, 0.25, 0.5, 0.75, 1]
    .map((f) => Math.round(yMin + (yMax - yMin) * f)))];
  for (const tick of ticks) {
    pdf.line(left, y(tick), left + width, y(tick), LINE, 0.7);
    pdf.text(num(tick), left - 6, y(tick) + 4, 8.5, false, DIM, 'right');
  }
  const labelEvery = Math.max(1, Math.ceil(days.length / 7));
  days.forEach((day, i) => {
    if (i % labelEvery === 0 || i === days.length - 1) {
      pdf.text(dayLabel(day), x(i), top - height - 4, 8.5, false, DIM, 'center');
    }
  });
  for (const s of series) {
    let segment: Array<[number, number]> = [];
    const flush = () => { pdf.polyline(segment, s.color, 2.2); segment = []; };
    s.values.forEach((value, i) => {
      if (value === null) flush();
      else segment.push([x(i), y(value)]);
    });
    flush();
  }
  pdf.y = top - height - 26;
}

function barChart(pdf: PdfBuilder, days: string[], values: Array<number | null>) {
  const height = 140;
  pdf.ensure(height + 48);
  const top = pdf.y - 14;
  const left = MARGIN + 44;
  const width = CONTENT_W - 56;
  const max = Math.max(1, ...values.map((v) => v ?? 0));
  if (!values.some((v) => v !== null && v > 0)) {
    pdf.rect(MARGIN, top, CONTENT_W, 44, SOFT, 10);
    pdf.text('Sem engajamento entregue neste recorte.', MARGIN + 14, top - 14, 10.5, false, DIM);
    pdf.y = top - 58;
    return;
  }
  for (const tick of [...new Set([max, Math.round(max / 2), 0])]) {
    const ty = top - height + (tick / max) * height;
    pdf.line(left, ty, left + width, ty, LINE, 0.7);
    pdf.text(num(tick), left - 6, ty + 4, 8.5, false, DIM, 'right');
  }
  const slot = width / Math.max(1, days.length);
  const peak = Math.max(...values.map((v) => v ?? -1));
  values.forEach((value, i) => {
    if (value === null || value <= 0) return;
    const barH = Math.max(2, (value / max) * height);
    pdf.rect(left + i * slot + 1, top - height + barH, Math.max(2, slot - 2), barH, PINK, 2);
    if (value === peak || value >= max * 0.35) {
      pdf.text(num(value), left + i * slot + slot / 2, top - height + barH + 12,
        value === peak ? 10 : 8.5, value === peak, INK, 'center');
    }
  });
  const labelEvery = Math.max(1, Math.ceil(days.length / 7));
  days.forEach((day, i) => {
    if (i % labelEvery === 0 || i === days.length - 1) {
      pdf.text(dayLabel(day), left + i * slot + slot / 2, top - height - 4, 8.5, false, DIM, 'center');
    }
  });
  pdf.y = top - height - 26;
}

export function buildMetricsPdf(input: MetricsPdfInput): Uint8Array {
  const { data } = input;
  const generated = input.generatedAt.toLocaleString('pt-BR');
  const pdf = new PdfBuilder(`Kaules Marketing · gerado em ${generated} · dados sincronizados da Meta`);
  const clientColor = hexToRgb(input.clientColor, NAVY);
  const tileColor = hexToRgb(input.logoBg, clientColor);
  const initials = input.clientName.split(/\s+/).slice(0, 2)
    .map((word) => word[0]).join('').toUpperCase() || 'K';

  // Capa/cabeçalho
  pdf.rect(0, H, W, 148, clientColor);
  pdf.rect(MARGIN, H - 34, 64, 64, tileColor, 16);
  pdf.text(initials, MARGIN + 32, H - 58, 24, true, WHITE, 'center');
  pdf.text('Relatório de Métricas', MARGIN + 82, H - 40, 24, true, WHITE);
  pdf.text(input.clientName, MARGIN + 82, H - 72, 15, true, WHITE);
  pdf.text(`${input.networkLabel} · ${input.periodLabel} · ${input.rangeLabel}`,
    MARGIN + 82, H - 94, 11, false, WHITE);
  pdf.text(`Gerado em ${generated}`, MARGIN + 82, H - 114, 10, false, WHITE);
  pdf.text('Kaules Marketing', W - MARGIN, H - 40, 11, true, WHITE, 'right');
  pdf.y = H - 148 - 28;

  // KPIs
  sectionTitle(pdf, 'Resumo do período', input.rangeLabel);
  const kpis: Array<[string, string, string]> = [
    ['Seguidores', data.followers.value === null ? '-' : num(data.followers.value),
      data.followers.deltaAbs === null ? 'sem base anterior'
        : `${data.followers.deltaAbs >= 0 ? '+' : '-'}${num(Math.abs(data.followers.deltaAbs))} líquido no período`],
    ['Alcance', data.reach.value === null ? '-' : num(data.reach.value),
      data.reach.deltaPct === null ? 'sem base anterior' : `${data.reach.deltaPct >= 0 ? '+' : '-'}${Math.abs(data.reach.deltaPct).toFixed(1).replace('.', ',')}% vs período anterior`],
    ['Visualizações', data.views.value === null ? '-' : num(data.views.value),
      data.views.deltaPct === null ? 'sem base anterior' : `${data.views.deltaPct >= 0 ? '+' : '-'}${Math.abs(data.views.deltaPct).toFixed(1).replace('.', ',')}% vs período anterior`],
    ['Engajamento', data.engagement.value === null ? '-' : num(data.engagement.value),
      data.engagement.deltaPct === null ? 'sem base anterior' : `${data.engagement.deltaPct >= 0 ? '+' : '-'}${Math.abs(data.engagement.deltaPct).toFixed(1).replace('.', ',')}% vs período anterior`],
    ['Posts no período', data.postsInPeriod.value === null ? '-' : num(data.postsInPeriod.value),
      'publicações no recorte'],
    ['Taxa de engajamento',
      data.engagementRate.value === null ? '-' : `${data.engagementRate.value.toFixed(1).replace('.', ',')}%`,
      'engajamento / alcance'],
  ];
  const cardW = (CONTENT_W - 24) / 3;
  kpis.forEach(([label, value, hint], index) => {
    const col = index % 3;
    if (col === 0) pdf.ensure(86);
    const x = MARGIN + col * (cardW + 12);
    pdf.rect(x, pdf.y, cardW, 74, SOFT, 12);
    pdf.text(label.toUpperCase(), x + 12, pdf.y - 12, 8.5, true, DIM);
    pdf.text(value, x + 12, pdf.y - 30, 20, true, NAVY);
    pdf.text(hint, x + 12, pdf.y - 56, 8.5, false, DIM);
    if (col === 2 || index === kpis.length - 1) pdf.y -= 86;
  });

  const days = data.daily.map((d) => d.date);
  const summaryLine = (label: string, summary: typeof data.summaries.reach) =>
    summary.total === null ? `${label}: não veio da Meta neste recorte`
      : `${label}: ${num(summary.total)} no período`
        + (summary.avgPerDay !== null ? ` · média ${num(summary.avgPerDay)}/dia` : '')
        + (summary.peak !== null && summary.peakDate
          ? ` · pico ${num(summary.peak)} em ${dayLabel(summary.peakDate)}` : '');

  pdf.ensure(250);
  sectionTitle(pdf, 'Alcance x Visualizações');
  pdf.text(summaryLine('Alcance', data.summaries.reach), MARGIN, pdf.y, 10, false, DIM);
  pdf.y -= 15;
  pdf.text(summaryLine('Visualizações', data.summaries.views), MARGIN, pdf.y, 10, false, DIM);
  pdf.y -= 18;
  lineChart(pdf, days, [
    { label: 'Alcance', color: VIOLET, values: data.daily.map((d) => d.reach) },
    { label: 'Visualizações', color: AMBER, values: data.daily.map((d) => d.views) },
  ]);

  pdf.ensure(250);
  sectionTitle(pdf, 'Seguidores');
  const followers = data.summaries.followers;
  if (followers.readings <= 1) {
    pdf.rect(MARGIN, pdf.y, CONTENT_W, 76, SOFT, 12);
    pdf.text(followers.end === null ? '-' : num(followers.end),
      W / 2, pdf.y - 16, 28, true, NAVY, 'center');
    pdf.text(followers.end === null
      ? 'Seguidores não vieram da Meta neste recorte ainda.'
      : `seguidores${followers.lastDate ? ` em ${dayLabel(followers.lastDate)}` : ''} - o histórico acumula a cada sincronização.`,
    W / 2, pdf.y - 54, 10, false, DIM, 'center');
    pdf.y -= 92;
  } else {
    pdf.text(
      `${followers.start !== null ? num(followers.start) : '-'}`
      + `${followers.firstDate ? ` em ${dayLabel(followers.firstDate)}` : ''} -> `
      + `${followers.end !== null ? num(followers.end) : '-'}`
      + `${followers.lastDate ? ` em ${dayLabel(followers.lastDate)}` : ''}`
      + (followers.delta !== null
        ? ` · ${followers.delta >= 0 ? '+' : '-'}${num(Math.abs(followers.delta))} líquido` : ''),
      MARGIN, pdf.y, 10.5, false, DIM,
    );
    pdf.y -= 18;
    lineChart(pdf, days, [
      { label: 'Seguidores', color: TEAL, values: data.daily.map((d) => d.followers) },
    ], 130);
  }

  pdf.ensure(250);
  sectionTitle(pdf, 'Engajamento por dia');
  pdf.text(summaryLine('Interações', data.summaries.engagement), MARGIN, pdf.y, 10, false, DIM);
  pdf.y -= 18;
  barChart(pdf, days, data.daily.map((d) => d.engagement));

  sectionTitle(pdf, 'Por conta', 'separadas por rede e cliente');
  for (const account of data.byAccount) {
    pdf.ensure(64);
    const { conn } = account;
    pdf.rect(MARGIN, pdf.y, CONTENT_W, 52, SOFT, 12);
    pdf.text(`${conn.asset_name} · ${conn.asset_type === 'instagram' ? 'Instagram' : 'Facebook'}`
      + `${conn.asset_handle ? ` · ${conn.asset_handle}` : ''}`
      + ` · ${input.accountClientName(conn.client_id)}`,
    MARGIN + 14, pdf.y - 10, 11, true, INK);
    pdf.text(account.empty
      ? 'Sem movimento neste período (sincronizou, a Meta não entregou números).'
      : `Seguidores ${account.followers === null ? '-' : num(account.followers)}`
        + ` · Alcance ${account.reach === null ? '-' : num(account.reach)}`
        + ` · Visualizações ${account.views === null ? '-' : num(account.views)}`
        + ` · Engajamento ${account.engagement === null ? '-' : num(account.engagement)}`
        + (account.engagementRate !== null
          ? ` (${account.engagementRate.toFixed(1).replace('.', ',')}% do alcance)` : ''),
    MARGIN + 14, pdf.y - 30, 10, false, DIM);
    pdf.y -= 62;
  }

  sectionTitle(pdf, 'Stories', 'insights guardados da sincronização');
  if (data.stories.count === 0) {
    pdf.text('Nenhum Story sincronizado neste recorte. Story expira em 24h e a Meta só',
      MARGIN, pdf.y, 10.5, false, DIM);
    pdf.y -= 15;
    pdf.text('entrega os insights enquanto ele está ativo; o sincronizado fica guardado.',
      MARGIN, pdf.y, 10.5, false, DIM);
    pdf.y -= 24;
  } else {
    pdf.text(`${data.stories.count} Stories no período`
      + (data.stories.reach !== null ? ` · alcance ${num(data.stories.reach)}` : '')
      + (data.stories.views !== null ? ` · visualizações ${num(data.stories.views)}` : '')
      + (data.stories.replies !== null ? ` · respostas ${num(data.stories.replies)}` : ''),
    MARGIN, pdf.y, 10.5, true, INK);
    pdf.y -= 20;
    for (const story of data.stories.items.slice(0, 12)) {
      pdf.ensure(30);
      const when = story.published_at
        ? new Date(story.published_at).toLocaleString('pt-BR') : '';
      const parts: string[] = [];
      if (story.reach !== null) parts.push(`alcance ${num(story.reach)}`);
      if (story.views !== null) parts.push(`visualizações ${num(story.views)}`);
      if (story.replies !== null) parts.push(`respostas ${num(story.replies)}`);
      if (story.tapsForward !== null) parts.push(`avançou ${num(story.tapsForward)}`);
      if (story.tapsBack !== null) parts.push(`voltou ${num(story.tapsBack)}`);
      if (story.exits !== null) parts.push(`saídas ${num(story.exits)}`);
      pdf.text(`${when} · ${parts.length ? parts.join(' · ') : 'insights não vieram da Meta'}`,
        MARGIN + 6, pdf.y, 10, false, INK);
      pdf.y -= 17;
    }
    pdf.y -= 8;
  }

  sectionTitle(pdf, 'Posts em destaque', 'por engajamento no período');
  if (data.ranking.length === 0) {
    pdf.text('Nenhum post sincronizado neste período.', MARGIN, pdf.y, 10.5, false, DIM);
    pdf.y -= 24;
  }
  data.ranking.forEach((post, index) => {
    pdf.ensure(46);
    pdf.circle(MARGIN + 13, pdf.y - 13, 12, index < 3 ? NAVY : SOFT);
    pdf.text(String(index + 1), MARGIN + 13, pdf.y - 8, 10, true,
      index < 3 ? WHITE : DIM, 'center');
    const caption = (post.caption?.split('\n')[0] || post.media_type || 'Post').slice(0, 78);
    pdf.text(caption, MARGIN + 36, pdf.y - 4, 10.5, true, INK);
    const nums: string[] = [];
    if (post.likes !== null) nums.push(`${num(post.likes)} curtidas`);
    if (post.comments !== null) nums.push(`${num(post.comments)} comentários`);
    if (post.shares !== null) nums.push(`${num(post.shares)} compartilhamentos`);
    pdf.text(`${post.published_at ? new Date(post.published_at).toLocaleDateString('pt-BR') : ''}`
      + `${nums.length ? ` · ${nums.join(' · ')}` : ' · engajamento não veio da Meta'}`,
    MARGIN + 36, pdf.y - 21, 9.5, false, DIM);
    pdf.y -= 42;
  });

  if (data.unavailable.length) {
    sectionTitle(pdf, 'O que a Meta não entregou');
    for (const item of [...new Set(data.unavailable)]) {
      pdf.ensure(20);
      pdf.text(`- ${item.split(' — detalhe:')[0]}`, MARGIN + 6, pdf.y, 10, false, DIM);
      pdf.y -= 16;
    }
  }

  return pdf.finish();
}
