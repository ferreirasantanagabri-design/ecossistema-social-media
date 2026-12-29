/**
 * Relatório de métricas em PDF direto (download, sem tela de impressão).
 * Linha visual de relatório Canva pedida por Gabriel (2026-12-28):
 * capa impactante na cor do cliente, formas orgânicas, números grandes,
 * páginas de seção numeradas e gráficos amplos — com identidade do
 * cliente (cor/logoBg) e Kaules discreta. Páginas: capa, visão geral,
 * audiência, engajamento + Stories, por conta/rede, posts em destaque
 * e fechamento. Só números entregues pela Meta; o que não veio é "—".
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
const MARGIN = 44;
const CONTENT_W = W - MARGIN * 2;

type RGB = [number, number, number];
const NAVY: RGB = [0.067, 0.067, 0.306];
const VIOLET: RGB = [0.424, 0.361, 1];
const AMBER: RGB = [0.961, 0.62, 0.043];
const TEAL: RGB = [0.051, 0.58, 0.533];
const PINK: RGB = [0.859, 0.153, 0.467];
const INK: RGB = [0.09, 0.09, 0.18];
const DIM: RGB = [0.42, 0.43, 0.52];
const LINE: RGB = [0.88, 0.87, 0.9];
const CREAM: RGB = [0.98, 0.965, 0.94];
const SOFT: RGB = [0.955, 0.945, 0.985];
const GREEN: RGB = [0.086, 0.639, 0.29];
const RED: RGB = [0.863, 0.149, 0.149];
const WHITE: RGB = [1, 1, 1];

function hexToRgb(hex: string | null | undefined, fallback: RGB): RGB {
  const match = /^#([0-9a-fA-F]{6})$/.exec(hex ?? '');
  if (!match) return fallback;
  const value = parseInt(match[1], 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}
const mix = (a: RGB, b: RGB, t: number): RGB =>
  [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const luminance = ([r, g, b]: RGB) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

const num = (v: number) => new Intl.NumberFormat('pt-BR').format(Math.round(v));
const dayLabel = (key: string) => `${key.slice(8, 10)}/${key.slice(5, 7)}`;
const pct = (v: number) => `${v >= 0 ? '+' : '-'}${Math.abs(v).toFixed(1).replace('.', ',')}%`;

function pdfText(text: string): string {
  return text
    .replace(/[▲]/g, '+').replace(/[▼]/g, '-').replace(/[·•]/g, '-')
    .replace(/—/g, '-').replace(/→/g, '->').replace(/×/g, 'x')
    .replace(/[^\x20-\xFF]/g, '')
    .replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}
const textW = (value: string, size: number, bold = false) =>
  value.length * size * (bold ? 0.58 : 0.52);

function wrap(value: string, size: number, maxW: number, bold = false): string[] {
  const words = value.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (textW(next, size, bold) > maxW && current) { lines.push(current); current = word; }
    else current = next;
  }
  if (current) lines.push(current);
  return lines.length ? lines : [''];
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
    if (radius <= 0) { this.ops.push(`${x} ${y} ${w} ${h} re f`); return; }
    const r = Math.min(radius, w / 2, h / 2);
    this.ops.push(
      `${x + r} ${y} m ${x + w - r} ${y} l ${x + w} ${y} ${x + w} ${y + r} ${x + w} ${y + r} c `
      + `${x + w} ${y + h - r} l ${x + w} ${y + h} ${x + w - r} ${y + h} ${x + w - r} ${y + h} c `
      + `${x + r} ${y + h} l ${x} ${y + h} ${x} ${y + h - r} ${x} ${y + h - r} c `
      + `${x} ${y + r} l ${x} ${y} ${x + r} ${y} ${x + r} ${y} c f`,
    );
  }

  polygon(points: Array<[number, number]>, fill: RGB) {
    this.color(fill);
    this.ops.push(points.map(([x, y], i) => `${x.toFixed(1)} ${y.toFixed(1)} ${i === 0 ? 'm' : 'l'}`).join(' ') + ' h f');
  }

  line(x1: number, y1: number, x2: number, y2: number, color: RGB, width = 1) {
    this.color(color, true);
    this.ops.push(`${width} w ${x1} ${y1} m ${x2} ${y2} l S`);
  }

  polyline(points: Array<[number, number]>, color: RGB, width = 2) {
    if (points.length < 2) {
      if (points.length === 1) this.circle(points[0][0], points[0][1], 3.5, color);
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

  ring(cx: number, cy: number, r: number, color: RGB, width = 2) {
    this.color(color, true);
    const k = r * 0.5523;
    this.ops.push(
      `${width} w ${cx + r} ${cy} m ${cx + r} ${cy + k} ${cx + k} ${cy + r} ${cx} ${cy + r} c `
      + `${cx - k} ${cy + r} ${cx - r} ${cy + k} ${cx - r} ${cy} c `
      + `${cx - r} ${cy - k} ${cx - k} ${cy - r} ${cx} ${cy - r} c `
      + `${cx + k} ${cy - r} ${cx + r} ${cy - k} ${cx + r} ${cy} c S`,
    );
  }

  text(
    value: string, x: number, yTop: number,
    size = 11, bold = false, color: RGB = INK, align: 'left' | 'right' | 'center' = 'left',
  ) {
    const w = textW(value, size, bold);
    const tx = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
    this.color(color);
    this.ops.push(
      `BT /${bold ? 'F2' : 'F1'} ${size} Tf ${tx.toFixed(1)} ${(yTop - size).toFixed(1)} Td (${pdfText(value)}) Tj ET`,
    );
  }

  ensure(height: number) {
    if (this.y - height < MARGIN + 30) this.newPage(true);
  }

  newPage(withBg = false) {
    this.pages.push(this.ops.join('\n'));
    this.ops = [];
    this.y = H - MARGIN;
    if (withBg) this.rect(0, H, W, H, CREAM);
  }

  finish(): Uint8Array {
    if (this.ops.length) this.newPage();
    const pageCount = this.pages.length;
    const objects: string[] = [];
    const pageIds: number[] = [];
    this.pages.forEach((ops, index) => {
      const footer = index === 0 ? '' : [
        `0.42 0.43 0.52 rg BT /F1 8.5 Tf ${MARGIN} ${MARGIN - 10} Td (${pdfText(this.footerNote)}) Tj ET`,
        `BT /F1 8.5 Tf ${W - MARGIN - 76} ${MARGIN - 10} Td (Página ${index + 1} de ${pageCount}) Tj ET`,
      ].join('\n');
      const stream = `${ops}\n${footer}`;
      pageIds.push(5 + index * 2);
      objects[5 + index * 2 - 1] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] `
        + `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> `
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
    offsets.forEach((offset) => { pdf += `${String(offset).padStart(10, '0')} 00000 n \n`; });
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
    const bytes = new Uint8Array(pdf.length);
    for (let i = 0; i < pdf.length; i += 1) bytes[i] = pdf.charCodeAt(i) & 0xff;
    return bytes;
  }
}

function sectionHeader(pdf: PdfBuilder, index: string, title: string, subtitle: string, accent: RGB) {
  pdf.text(index, MARGIN, pdf.y, 13, true, accent);
  pdf.text(title, MARGIN + 34, pdf.y + 2, 24, true, NAVY);
  pdf.text(subtitle, MARGIN + 34, pdf.y - 26, 10.5, false, DIM);
  pdf.circle(W - MARGIN - 16, pdf.y - 8, 16, mix(accent, WHITE, 0.82));
  pdf.circle(W - MARGIN - 16, pdf.y - 8, 6, accent);
  pdf.y -= 52;
  pdf.line(MARGIN, pdf.y, W - MARGIN, pdf.y, LINE, 1);
  pdf.y -= 22;
}

function chip(pdf: PdfBuilder, x: number, yTop: number, label: string, fill: RGB, color: RGB) {
  const w = textW(label, 10, true) + 26;
  pdf.rect(x, yTop, w, 26, fill, 13);
  pdf.text(label, x + w / 2, yTop - 7, 10, true, color, 'center');
  return w;
}

function lineChart(
  pdf: PdfBuilder,
  days: string[],
  series: Array<{ label: string; color: RGB; values: Array<number | null> }>,
  height = 190,
) {
  const top = pdf.y;
  const left = MARGIN + 48;
  const width = CONTENT_W - 60;
  const all = series.flatMap((s) => s.values).filter((v): v is number => v !== null);
  if (!all.length || all.every((v) => v === 0)) {
    pdf.rect(MARGIN, top, CONTENT_W, 52, SOFT, 14);
    pdf.text('Sem números da Meta neste recorte.', MARGIN + 16, top - 18, 11, false, DIM);
    pdf.y = top - 68;
    return;
  }
  const maxRaw = Math.max(...all);
  const minRaw = Math.min(...all);
  const span = Math.max(1, maxRaw - minRaw);
  const yMin = series.length === 1 && minRaw > span * 2
    ? Math.max(0, minRaw - span * 0.3) : 0;
  const yMax = yMin + Math.max(1, (maxRaw - yMin) * 1.15);
  const x = (i: number) => left + (days.length <= 1 ? width / 2 : (i / (days.length - 1)) * width);
  const y = (v: number) => top - height + ((v - yMin) / (yMax - yMin)) * height;
  const ticks = [...new Set([0, 0.25, 0.5, 0.75, 1]
    .map((f) => Math.round(yMin + (yMax - yMin) * f)))];
  for (const tick of ticks) {
    pdf.line(left, y(tick), left + width, y(tick), LINE, 0.7);
    pdf.text(num(tick), left - 7, y(tick) + 4, 8.5, false, DIM, 'right');
  }
  const labelEvery = Math.max(1, Math.ceil(days.length / 7));
  days.forEach((day, i) => {
    if (i % labelEvery === 0 || i === days.length - 1) {
      pdf.text(dayLabel(day), x(i), top - height - 5, 8.5, false, DIM, 'center');
    }
  });
  for (const s of [...series].reverse()) {
    // Área suave sob a linha (segmentos contínuos).
    let segment: Array<[number, number]> = [];
    const flush = () => {
      if (segment.length > 1) {
        pdf.polygon(
          [...segment, [segment[segment.length - 1][0], top - height], [segment[0][0], top - height]],
          mix(s.color, WHITE, 0.86),
        );
      }
      pdf.polyline(segment, s.color, 2.6);
      segment = [];
    };
    s.values.forEach((value, i) => {
      if (value === null) flush();
      else segment.push([x(i), y(value)]);
    });
    flush();
    const peakIdx = s.values.indexOf(Math.max(...s.values.map((v) => v ?? -1)));
    if (peakIdx >= 0 && s.values[peakIdx] !== null) {
      pdf.circle(x(peakIdx), y(s.values[peakIdx] as number), 4.5, s.color);
      pdf.text(num(s.values[peakIdx] as number), x(peakIdx),
        y(s.values[peakIdx] as number) + 16, 9.5, true, s.color, 'center');
    }
  }
  pdf.y = top - height - 30;
}

function barChart(pdf: PdfBuilder, days: string[], values: Array<number | null>, height = 180) {
  const top = pdf.y - 16;
  const left = MARGIN + 48;
  const width = CONTENT_W - 60;
  const max = Math.max(1, ...values.map((v) => v ?? 0));
  if (!values.some((v) => v !== null && v > 0)) {
    pdf.rect(MARGIN, top + 16, CONTENT_W, 52, SOFT, 14);
    pdf.text('Sem engajamento entregue neste recorte.', MARGIN + 16, top - 2, 11, false, DIM);
    pdf.y = top - 52;
    return;
  }
  for (const tick of [...new Set([max, Math.round(max / 2), 0])]) {
    const ty = top - height + (tick / max) * height;
    pdf.line(left, ty, left + width, ty, LINE, 0.7);
    pdf.text(num(tick), left - 7, ty + 4, 8.5, false, DIM, 'right');
  }
  const slot = width / Math.max(1, days.length);
  const peak = Math.max(...values.map((v) => v ?? -1));
  values.forEach((value, i) => {
    if (value === null || value <= 0) return;
    const barH = Math.max(3, (value / max) * height);
    pdf.rect(left + i * slot + 1, top - height + barH, Math.max(2, slot - 2), barH,
      value === peak ? PINK : mix(PINK, WHITE, 0.35), 3);
    if (value === peak || value >= max * 0.35) {
      pdf.text(num(value), left + i * slot + slot / 2, top - height + barH + 13,
        value === peak ? 10.5 : 8.5, value === peak, INK, 'center');
    }
  });
  const labelEvery = Math.max(1, Math.ceil(days.length / 7));
  days.forEach((day, i) => {
    if (i % labelEvery === 0 || i === days.length - 1) {
      pdf.text(dayLabel(day), left + i * slot + slot / 2, top - height - 5, 8.5, false, DIM, 'center');
    }
  });
  pdf.y = top - height - 30;
}

export function buildMetricsPdf(input: MetricsPdfInput): Uint8Array {
  const { data } = input;
  const generated = input.generatedAt.toLocaleString('pt-BR');
  const pdf = new PdfBuilder(`Kaules Marketing · gerado em ${generated} · dados sincronizados da Meta`);
  const clientColor = hexToRgb(input.clientColor, NAVY);
  const tileColor = hexToRgb(input.logoBg, clientColor);
  const onClient = luminance(clientColor) > 0.55 ? NAVY : WHITE;
  const initials = input.clientName.split(/\s+/).slice(0, 2)
    .map((word) => word[0]).join('').toUpperCase() || 'K';
  const days = data.daily.map((d) => d.date);
  const summaryLine = (label: string, summary: typeof data.summaries.reach) =>
    summary.total === null ? `${label}: não veio da Meta neste recorte`
      : `${label}: ${num(summary.total)} no período`
        + (summary.avgPerDay !== null ? ` · média ${num(summary.avgPerDay)}/dia` : '')
        + (summary.peak !== null && summary.peakDate
          ? ` · pico ${num(summary.peak)} em ${dayLabel(summary.peakDate)}` : '');

  /* ---------- Capa ---------- */
  pdf.rect(0, H, W, H, clientColor);
  pdf.circle(W - 40, H - 90, 190, mix(clientColor, WHITE, 0.14));
  pdf.circle(W - 40, H - 90, 120, mix(clientColor, WHITE, 0.22));
  pdf.ring(70, 210, 120, mix(clientColor, WHITE, 0.35), 2);
  pdf.circle(120, H - 150, 7, AMBER);
  pdf.circle(W - 150, 300, 6, PINK);
  pdf.circle(90, 430, 5, TEAL);
  pdf.rect(MARGIN, H - 52, 72, 72, mix(tileColor, WHITE, 0.18), 20);
  pdf.text(initials, MARGIN + 36, H - 78, 27, true,
    luminance(tileColor) > 0.55 ? NAVY : WHITE, 'center');
  pdf.text('KAULES MARKETING', MARGIN + 90, H - 66, 11, true, mix(onClient, clientColor, 0.25));
  pdf.text('Relatório de performance', MARGIN + 90, H - 88, 13, false, onClient);
  pdf.text('RELATÓRIO', MARGIN, H - 210, 58, true, onClient);
  pdf.text('DE MÉTRICAS', MARGIN, H - 272, 58, true, mix(onClient, AMBER, 0.55));
  const clientLines = wrap(input.clientName, 26, CONTENT_W, true).slice(0, 2);
  clientLines.forEach((line, i) => pdf.text(line, MARGIN, H - 348 - i * 32, 26, true, onClient));
  let chipX = MARGIN;
  chipX += chip(pdf, chipX, H - 430, input.rangeLabel, mix(clientColor, WHITE, 0.18), onClient) + 10;
  chipX += chip(pdf, chipX, H - 430, input.periodLabel, mix(clientColor, WHITE, 0.18), onClient) + 10;
  chip(pdf, chipX, H - 430, input.networkLabel, mix(clientColor, WHITE, 0.18), onClient);
  const hero: Array<[string, string]> = [
    ['Seguidores', data.followers.value === null ? '-' : num(data.followers.value)],
    ['Alcance', data.reach.value === null ? '-' : num(data.reach.value)],
    ['Engajamento', data.engagement.value === null ? '-' : num(data.engagement.value)],
  ];
  const heroW = (CONTENT_W - 24) / 3;
  hero.forEach(([label, value], i) => {
    const x = MARGIN + i * (heroW + 12);
    pdf.rect(x, 300, heroW, 104, mix(clientColor, WHITE, 0.12), 18);
    pdf.text(label.toUpperCase(), x + 16, 278, 9, true, mix(onClient, clientColor, 0.3));
    pdf.text(value, x + 16, 246, 27, true, onClient);
  });
  pdf.polygon([[0, 130], [W, 190], [W, 0], [0, 0]], CREAM);
  pdf.text(`Gerado em ${generated} · dados sincronizados da Meta`, MARGIN, 96, 10.5, false, DIM);
  pdf.text('Instagram e Facebook · números reais do recorte, sem estimativas',
    MARGIN, 74, 10.5, false, DIM);

  /* ---------- 01 Visão geral ---------- */
  pdf.newPage(true);
  sectionHeader(pdf, '01', 'Visão geral', `${input.clientName} · ${input.rangeLabel} · ${input.networkLabel}`, clientColor);
  const kpis: Array<[string, string, string, RGB]> = [
    ['Seguidores', data.followers.value === null ? '-' : num(data.followers.value),
      data.followers.deltaAbs === null ? 'sem base anterior'
        : `${data.followers.deltaAbs >= 0 ? '+' : '-'}${num(Math.abs(data.followers.deltaAbs))} líquido no período`, TEAL],
    ['Alcance', data.reach.value === null ? '-' : num(data.reach.value),
      data.reach.deltaPct === null ? 'sem base anterior' : `${pct(data.reach.deltaPct)} vs período anterior`, VIOLET],
    ['Visualizações', data.views.value === null ? '-' : num(data.views.value),
      data.views.deltaPct === null ? 'sem base anterior' : `${pct(data.views.deltaPct)} vs período anterior`, AMBER],
    ['Engajamento', data.engagement.value === null ? '-' : num(data.engagement.value),
      data.engagement.deltaPct === null ? 'sem base anterior' : `${pct(data.engagement.deltaPct)} vs período anterior`, PINK],
    ['Posts no período', data.postsInPeriod.value === null ? '-' : num(data.postsInPeriod.value),
      'publicações no recorte', NAVY],
    ['Taxa de engajamento',
      data.engagementRate.value === null ? '-' : `${data.engagementRate.value.toFixed(1).replace('.', ',')}%`,
      'engajamento / alcance', clientColor],
    ['Visitas ao perfil', data.profileVisits.value === null ? '-' : num(data.profileVisits.value),
      data.profileVisitsSource === 'publicações'
        ? 'vindas das publicações do período' : 'visitas ao perfil no período', TEAL],
    ['Novos seguidores', data.newFollowers.value === null ? '-' : num(data.newFollowers.value),
      data.newFollowersSource === 'variação'
        ? 'variação líquida de seguidores no período'
        : data.newFollowersSource === 'publicações'
        ? 'vindos das publicações do período' : 'entraram no período', GREEN],
    ['Toques no link da bio', data.bioLinkClicks.value === null ? '-' : num(data.bioLinkClicks.value),
      data.profileLinksTaps.value !== null
        ? `+ ${num(data.profileLinksTaps.value)} toques nos links do perfil`
        : 'vindos das publicações do período', AMBER],
    ['Reposts', data.reposts.value === null ? '-' : num(data.reposts.value),
      data.repostsSource === 'conta' ? 'total da conta no período'
        : 'vindos das publicações do período', VIOLET],
  ];
  const cardW = (CONTENT_W - 24) / 3;
  kpis.forEach(([label, value, hint, color], index) => {
    const col = index % 3;
    if (col === 0) pdf.ensure(110);
    const x = MARGIN + col * (cardW + 12);
    pdf.rect(x, pdf.y, cardW, 96, WHITE, 18);
    pdf.circle(x + 24, pdf.y - 24, 9, color);
    pdf.text(label.toUpperCase(), x + 40, pdf.y - 17, 8.5, true, DIM);
    pdf.text(value, x + 16, pdf.y - 50, 26, true, NAVY);
    const positive = hint.startsWith('+');
    const negative = hint.startsWith('-') && /\d/.test(hint[1] ?? '');
    wrap(hint, 9, cardW - 28).slice(0, 2).forEach((line, li) =>
      pdf.text(line, x + 16, pdf.y - 76 - li * 11, 9, positive || negative,
        positive ? GREEN : negative ? RED : DIM));
    if (col === 2 || index === kpis.length - 1) pdf.y -= 110;
  });
  pdf.y -= 6;
  pdf.text('Destaques do período', MARGIN, pdf.y, 16, true, NAVY);
  pdf.y -= 28;
  const highlights: string[] = [];
  if (data.summaries.reach.peak !== null && data.summaries.reach.peakDate) {
    highlights.push(`Maior alcance em um dia: ${num(data.summaries.reach.peak)} pessoas em ${dayLabel(data.summaries.reach.peakDate)}.`);
  }
  if (data.summaries.engagement.peak !== null && data.summaries.engagement.peakDate) {
    highlights.push(`Dia mais engajado: ${dayLabel(data.summaries.engagement.peakDate)}, com ${num(data.summaries.engagement.peak)} interações.`);
  }
  if (data.followers.deltaAbs !== null) {
    highlights.push(`Base de seguidores ${data.followers.deltaAbs >= 0 ? 'cresceu' : 'variou'} ${num(Math.abs(data.followers.deltaAbs))} no recorte (variação líquida).`);
  }
  if (data.ranking[0]?.score) {
    highlights.push(`Post campeão: ${num(data.ranking[0].score)} interações somadas.`);
  }
  if (data.stories.count > 0) {
    highlights.push(`${data.stories.count} Stories sincronizados${data.stories.reach !== null ? ` alcançando ${num(data.stories.reach)} pessoas` : ''}.`);
  }
  if (!highlights.length) highlights.push('Sincronize as contas para os destaques aparecerem aqui.');
  for (const item of highlights.slice(0, 5)) {
    pdf.ensure(40);
    pdf.circle(MARGIN + 7, pdf.y - 7, 5, AMBER);
    wrap(item, 11.5, CONTENT_W - 30).forEach((line, i) => {
      pdf.text(line, MARGIN + 26, pdf.y - i * 16, 11.5, false, INK);
    });
    pdf.y -= 34;
  }

  /* ---------- 02 Audiência ---------- */
  pdf.newPage(true);
  sectionHeader(pdf, '02', 'Audiência', 'alcance, visualizações e evolução de seguidores', VIOLET);
  pdf.text('Alcance x Visualizações', MARGIN, pdf.y, 16, true, NAVY);
  pdf.circle(W - MARGIN - 150, pdf.y - 7, 5, VIOLET);
  pdf.text('Alcance', W - MARGIN - 138, pdf.y, 10, false, DIM);
  pdf.circle(W - MARGIN - 62, pdf.y - 7, 5, AMBER);
  pdf.text('Visualizações', W - MARGIN - 50, pdf.y, 10, false, DIM);
  pdf.y -= 26;
  pdf.text(summaryLine('Alcance', data.summaries.reach), MARGIN, pdf.y, 10.5, false, DIM);
  pdf.y -= 17;
  pdf.text(summaryLine('Visualizações', data.summaries.views), MARGIN, pdf.y, 10.5, false, DIM);
  pdf.y -= 22;
  lineChart(pdf, days, [
    { label: 'Alcance', color: VIOLET, values: data.daily.map((d) => d.reach) },
    { label: 'Visualizações', color: AMBER, values: data.daily.map((d) => d.views) },
  ], 210);
  pdf.y -= 14;
  pdf.text('Seguidores', MARGIN, pdf.y, 16, true, NAVY);
  pdf.y -= 26;
  const followers = data.summaries.followers;
  if (followers.readings <= 1) {
    pdf.rect(MARGIN, pdf.y, CONTENT_W, 96, WHITE, 18);
    pdf.text(followers.end === null ? '-' : num(followers.end), W / 2, pdf.y - 22, 34, true, NAVY, 'center');
    pdf.text(followers.end === null
      ? 'Seguidores não vieram da Meta neste recorte ainda.'
      : `seguidores${followers.lastDate ? ` em ${dayLabel(followers.lastDate)}` : ''} - o histórico acumula a cada sincronização.`,
    W / 2, pdf.y - 68, 10.5, false, DIM, 'center');
    pdf.y -= 112;
  } else {
    pdf.text(
      `${followers.start !== null ? num(followers.start) : '-'}`
      + `${followers.firstDate ? ` em ${dayLabel(followers.firstDate)}` : ''} -> `
      + `${followers.end !== null ? num(followers.end) : '-'}`
      + `${followers.lastDate ? ` em ${dayLabel(followers.lastDate)}` : ''}`
      + (followers.delta !== null
        ? ` · ${followers.delta >= 0 ? '+' : '-'}${num(Math.abs(followers.delta))} líquido` : ''),
      MARGIN, pdf.y, 11, false, DIM,
    );
    pdf.y -= 22;
    lineChart(pdf, days, [
      { label: 'Seguidores', color: TEAL, values: data.daily.map((d) => d.followers) },
    ], 170);
  }

  /* ---------- 03 Engajamento + Stories ---------- */
  pdf.newPage(true);
  sectionHeader(pdf, '03', 'Engajamento e Stories', 'interações por dia e o que os Stories entregaram', PINK);
  pdf.text('Engajamento por dia', MARGIN, pdf.y, 16, true, NAVY);
  pdf.y -= 26;
  pdf.text(summaryLine('Interações', data.summaries.engagement), MARGIN, pdf.y, 10.5, false, DIM);
  pdf.y -= 24;
  barChart(pdf, days, data.daily.map((d) => d.engagement), 200);
  pdf.y -= 12;
  pdf.text('Stories', MARGIN, pdf.y, 16, true, NAVY);
  pdf.y -= 28;
  if (data.stories.count === 0) {
    pdf.rect(MARGIN, pdf.y, CONTENT_W, 72, WHITE, 16);
    wrap('Nenhum Story ativo na última sincronização neste recorte - Story expira em 24h, sincronize com Story no ar. O que for sincronizado fica guardado aqui, com alcance, visualizações, respostas, avançou, voltou e saídas por Story.',
      11, CONTENT_W - 36).forEach((line, i) => {
      pdf.text(line, MARGIN + 18, pdf.y - 16 - i * 16, 11, false, DIM);
    });
    pdf.y -= 88;
  } else {
    const storyStats: Array<[string, string]> = [
      ['Stories', num(data.stories.count)],
      ['Alcance', data.stories.reach === null ? '-' : num(data.stories.reach)],
      ['Visualizações', data.stories.views === null ? '-' : num(data.stories.views)],
      ['Respostas', data.stories.replies === null ? '-' : num(data.stories.replies)],
    ];
    const sw = (CONTENT_W - 36) / 4;
    storyStats.forEach(([label, value], i) => {
      const x = MARGIN + i * (sw + 12);
      pdf.rect(x, pdf.y, sw, 78, WHITE, 16);
      pdf.text(label.toUpperCase(), x + 14, pdf.y - 14, 8.5, true, DIM);
      pdf.text(value, x + 14, pdf.y - 38, 22, true, NAVY);
    });
    pdf.y -= 96;
    for (const story of data.stories.items.slice(0, 10)) {
      pdf.ensure(28);
      const when = story.published_at
        ? new Date(story.published_at).toLocaleString('pt-BR') : '';
      const parts: string[] = [];
      if (story.reach !== null) parts.push(`alcance ${num(story.reach)}`);
      if (story.views !== null) parts.push(`visualizações ${num(story.views)}`);
      if (story.replies !== null) parts.push(`respostas ${num(story.replies)}`);
      if (story.tapsForward !== null) parts.push(`avançou ${num(story.tapsForward)}`);
      if (story.tapsBack !== null) parts.push(`voltou ${num(story.tapsBack)}`);
      if (story.exits !== null) parts.push(`saídas ${num(story.exits)}`);
      pdf.circle(MARGIN + 6, pdf.y - 6, 4, PINK);
      pdf.text(`${when} · ${parts.length ? parts.join(' · ') : 'insights não vieram da Meta'}`,
        MARGIN + 20, pdf.y, 10.5, false, INK);
      pdf.y -= 20;
    }
  }

  /* ---------- 04 Por conta ---------- */
  pdf.newPage(true);
  sectionHeader(pdf, '04', 'Por conta', 'cada rede separada, vinculada ao seu cliente', TEAL);
  if (!data.byAccount.length) {
    pdf.text('Nenhuma conta conectada neste recorte.', MARGIN, pdf.y, 11.5, false, DIM);
    pdf.y -= 24;
  }
  for (const account of data.byAccount) {
    pdf.ensure(192);
    const { conn } = account;
    const isIg = conn.asset_type === 'instagram';
    pdf.rect(MARGIN, pdf.y, CONTENT_W, 176, WHITE, 18);
    pdf.rect(MARGIN, pdf.y, 8, 176, isIg ? PINK : VIOLET, 4);
    pdf.circle(MARGIN + 42, pdf.y - 34, 20, isIg ? mix(PINK, WHITE, 0.85) : mix(VIOLET, WHITE, 0.85));
    pdf.text(isIg ? 'IG' : 'FB', MARGIN + 42, pdf.y - 28, 11, true, isIg ? PINK : VIOLET, 'center');
    pdf.text(conn.asset_name, MARGIN + 76, pdf.y - 20, 15, true, INK);
    pdf.text(`${isIg ? 'Instagram' : 'Facebook'}${conn.asset_handle ? ` · ${conn.asset_handle}` : ''}`
      + ` · ${input.accountClientName(conn.client_id)}`,
    MARGIN + 76, pdf.y - 42, 10.5, false, DIM);
    if (account.empty) {
      pdf.text('Sem movimento neste período (sincronizou, a Meta não entregou números).',
        MARGIN + 24, pdf.y - 78, 11, false, DIM);
    } else {
      const stats: Array<[string, string]> = [
        ['Seguidores', account.followers === null ? '-' : num(account.followers)],
        ['Alcance', account.reach === null ? '-' : num(account.reach)],
        ['Visualizações', account.views === null ? '-' : num(account.views)],
        ['Engajamento', account.engagement === null ? '-' : num(account.engagement)],
        ['Visitas ao perfil', account.profileVisits === null ? '-' : num(account.profileVisits)],
        ['Novos seguidores', account.newFollowers === null ? '-' : num(account.newFollowers)],
        ['Toques link da bio', account.bioLinkClicks === null ? '-' : num(account.bioLinkClicks)],
        ['Toques links perfil', account.profileLinksTaps === null ? '-' : num(account.profileLinksTaps)],
        ['Reposts', account.reposts === null ? '-' : num(account.reposts)],
      ];
      const sw = (CONTENT_W - 48 - 48) / 5;
      stats.forEach(([label, value], i) => {
        const x = MARGIN + 24 + (i % 5) * (sw + 12);
        const rowY = pdf.y - 66 - Math.floor(i / 5) * 36;
        pdf.text(label.toUpperCase(), x, rowY, 7.5, true, DIM);
        pdf.text(value, x, rowY - 18, 16, true, NAVY);
      });
      if (account.engagementRate !== null) {
        pdf.text(`Taxa de engajamento ${account.engagementRate.toFixed(1).replace('.', ',')}% do alcance`,
          MARGIN + 24, pdf.y - 158, 9.5, false, DIM);
      }
    }
    pdf.y -= 192;
  }

  /* ---------- 05 Posts em destaque ---------- */
  pdf.newPage(true);
  sectionHeader(pdf, '05', 'Posts em destaque', 'publicação a publicação, por engajamento no período', clientColor);
  if (data.ranking.length === 0) {
    pdf.text('Nenhum post sincronizado neste período.', MARGIN, pdf.y, 11.5, false, DIM);
    pdf.y -= 24;
  }
  const maxScore = Math.max(1, ...data.ranking.map((p) => p.score ?? 0));
  data.ranking.slice(0, 12).forEach((post, index) => {
    // Título completinho (Gabriel, 2026-12-29): card cresce com as
    // linhas do título, sem reticências nem corte.
    const caption = (post.caption?.split('\n')[0] || post.media_type || 'Post');
    const captionLines = wrap(caption, 11, CONTENT_W - 190, true);
    const extra = Math.max(0, captionLines.length - 1) * 15;
    pdf.ensure(188 + extra);
    pdf.rect(MARGIN, pdf.y, CONTENT_W, 174 + extra, WHITE, 16);
    pdf.circle(MARGIN + 30, pdf.y - 30, 17, index < 3 ? NAVY : SOFT);
    pdf.text(String(index + 1), MARGIN + 30, pdf.y - 24, 12, true,
      index < 3 ? WHITE : DIM, 'center');
    captionLines.forEach((line, li) => {
      pdf.text(line, MARGIN + 60, pdf.y - 16 - li * 15, 11, true, INK);
    });
    pdf.text(post.published_at
      ? new Date(post.published_at).toLocaleDateString('pt-BR') : '',
    MARGIN + 60, pdf.y - 34 - extra, 9.5, false, DIM);
    if (post.score !== null) {
      pdf.text(num(post.score), W - MARGIN - 18, pdf.y - 16, 18, true, clientColor, 'right');
      pdf.text('interações', W - MARGIN - 18, pdf.y - 36, 8.5, false, DIM, 'right');
      pdf.rect(MARGIN + 60, pdf.y - 46 - extra, CONTENT_W - 180, 5, SOFT, 2.5);
      pdf.rect(MARGIN + 60, pdf.y - 46 - extra,
        Math.max(6, (CONTENT_W - 180) * (post.score / maxScore)), 5, clientColor, 2.5);
    }
    // Grade publicação a publicação: só número entregue; "-" = não veio.
    const stats: Array<[string, string]> = [
      ['Alcance', post.reach === null ? '-' : num(post.reach)],
      ['Visualizações', post.views === null ? '-' : num(post.views)],
      ['Curtidas', post.likes === null ? '-' : num(post.likes)],
      ['Comentários', post.comments === null ? '-' : num(post.comments)],
      ['Compartilhamentos', post.shares === null ? '-' : num(post.shares)],
      ['Salvamentos', post.saved === null ? '-' : num(post.saved)],
      ['Taxa engajamento', post.engagementRate === null
        ? '-' : `${post.engagementRate.toFixed(1).replace('.', ',')}%`],
      ['Interações', post.score === null ? '-' : num(post.score)],
      ['Visitas ao perfil', post.profileVisits === null ? '-' : num(post.profileVisits)],
      ['Novos seguidores', post.follows === null ? '-' : num(post.follows)],
      ['Toques link da bio', post.bioLinkClicks === null ? '-' : num(post.bioLinkClicks)],
      ['Reposts', post.reposts === null ? '-' : num(post.reposts)],
    ];
    const sw = (CONTENT_W - 120 - 36) / 4;
    stats.forEach(([label, value], i) => {
      const x = MARGIN + 60 + (i % 4) * (sw + 12);
      const rowY = pdf.y - 64 - extra - Math.floor(i / 4) * 34;
      pdf.text(label.toUpperCase(), x, rowY, 7.5, true, DIM);
      pdf.text(value, x, rowY - 14, 13, true, NAVY);
    });
    pdf.y -= 188 + extra;
  });

  /* ---------- Fechamento ---------- */
  pdf.newPage(true);
  sectionHeader(pdf, '06', 'Fechamento', 'transparência sobre os números deste relatório', clientColor);
  pdf.rect(MARGIN, pdf.y, CONTENT_W, 118, WHITE, 18);
  pdf.text('Como ler este relatório', MARGIN + 20, pdf.y - 18, 14, true, NAVY);
  wrap('Todos os números vêm da sincronização oficial com a Meta (Instagram e Facebook), no recorte escolhido. Variação é sempre contra o período anterior de mesma duração, e só aparece quando há base real dos dois lados. Seguidores é variação líquida entre leituras, nunca estimativa bruta.',
    11, CONTENT_W - 40).forEach((line, i) => {
    pdf.text(line, MARGIN + 20, pdf.y - 42 - i * 16, 11, false, DIM);
  });
  pdf.y -= 140;
  pdf.ensure(150);
  pdf.rect(MARGIN, pdf.y, CONTENT_W, 132, clientColor, 20);
  pdf.circle(W - MARGIN - 64, pdf.y - 46, 52, mix(clientColor, WHITE, 0.16));
  pdf.text('Obrigado pela parceria,', MARGIN + 24, pdf.y - 26, 15, false, onClient);
  wrap(input.clientName, 22, CONTENT_W - 90, true).slice(0, 2).forEach((line, i) => {
    pdf.text(line, MARGIN + 24, pdf.y - 56 - i * 26, 22, true, onClient);
  });
  pdf.text('Kaules Marketing · relatório gerado automaticamente do Ecossistema',
    MARGIN + 24, pdf.y - 112, 10, false, mix(onClient, clientColor, 0.25));

  return pdf.finish();
}
