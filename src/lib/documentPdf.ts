/**
 * PDF direto de Contratos e Orçamentos (download, sem diálogo de
 * impressão — Gabriel, 2026-12-29). Espelha a MESMA folha A4 do
 * preview: faixa navy #11114e com a logo Kaules branca centralizada,
 * título, cliente (com logo opcional), tabela, totais, termos,
 * cláusulas e assinaturas. Sem data/hora, sem "Ecossistema Social
 * Media", sem nome duplicado e sem URL — nada de cabeçalho/rodapé
 * de navegador.
 */

import {
  DOC_KIND_LABEL, docTotals, fillDocVariables, formatBRL, formatDocDate,
  formatDocDateLong, type BusinessDocument, type DocumentTemplate,
} from './documents';

export interface DocumentPdfClient {
  name: string;
  handle?: string | null;
  niche?: string | null;
  contact?: string;
  whatsapp?: string;
  email?: string;
  logoUrl?: string | null;
  logoBg?: string | null;
}

const W = 595.28;
const H = 841.89;
const MARGIN = 48;
const CONTENT_W = W - MARGIN * 2;

type RGB = [number, number, number];
const NAVY: RGB = [0.067, 0.067, 0.306]; // #11114e
const INK: RGB = [0.09, 0.09, 0.18];
const DIM: RGB = [0.365, 0.365, 0.478];
const LINE: RGB = [0.902, 0.902, 0.949];
const WHITE: RGB = [1, 1, 1];

function hexToRgb(hex: string | null | undefined, fallback: RGB): RGB {
  const match = /^#([0-9a-fA-F]{6})$/.exec(hex ?? '');
  if (!match) return fallback;
  const value = parseInt(match[1], 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

function pdfText(text: string): string {
  return text
    .replace(/[·•]/g, '-').replace(/—/g, '-').replace(/×/g, 'x')
    .replace(/[^\x20-\xFF]/g, '')
    .replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}
const textW = (value: string, size: number, bold = false) =>
  value.length * size * (bold ? 0.58 : 0.52);

function wrap(value: string, size: number, maxW: number, bold = false): string[] {
  const out: string[] = [];
  for (const paragraph of value.split('\n')) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (!words.length) { out.push(''); continue; }
    let current = '';
    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (textW(next, size, bold) > maxW && current) { out.push(current); current = word; }
      else current = next;
    }
    if (current) out.push(current);
  }
  return out.length ? out : [''];
}

export interface PdfImage { jpeg: Uint8Array; width: number; height: number }

/** Carrega uma imagem (logo) e converte pra JPEG sobre o fundo dado,
 *  pra embutir no PDF. Falha vira null — o documento sai sem a logo,
 *  nunca quebra. */
export async function loadPdfImage(
  url: string | null | undefined, background: string,
): Promise<PdfImage | null> {
  if (!url || typeof document === 'undefined') return null;
  const candidates = [url, `/api/logo-proxy?url=${encodeURIComponent(url)}`];
  for (const src of candidates) {
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        if (!/^(data:|blob:)/.test(src)) el.crossOrigin = 'anonymous';
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = src;
      });
      const naturalW = img.naturalWidth || 512;
      const naturalH = img.naturalHeight || 512;
      const scale = Math.min(1, 900 / Math.max(naturalW, naturalH));
      const width = Math.max(1, Math.round(naturalW * scale));
      const height = Math.max(1, Math.round(naturalH * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.92));
      if (!blob) return null;
      return { jpeg: new Uint8Array(await blob.arrayBuffer()), width, height };
    } catch { /* tenta o proxy; depois desiste sem quebrar */ }
  }
  return null;
}

class DocPdf {
  pages: string[] = [];
  images: PdfImage[] = [];
  private ops: string[] = [];
  y = H - MARGIN;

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
      + `${x} ${y + r} l ${x} ${y} ${x + r} ${y} ${x + r} ${y} c f`);
  }
  line(x1: number, y1: number, x2: number, y2: number, color: RGB, width = 1) {
    this.color(color, true);
    this.ops.push(`${width} w ${x1} ${y1} m ${x2} ${y2} l S`);
  }
  text(value: string, x: number, yTop: number, size = 11, bold = false,
    color: RGB = INK, align: 'left' | 'right' | 'center' = 'left') {
    const w = textW(value, size, bold);
    const tx = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
    this.color(color);
    this.ops.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${tx.toFixed(1)} ${(yTop - size).toFixed(1)} Td (${pdfText(value)}) Tj ET`);
  }
  image(img: PdfImage, x: number, yTop: number, w: number, h: number) {
    const index = this.images.push(img) - 1;
    this.ops.push(`q ${w.toFixed(1)} 0 0 ${h.toFixed(1)} ${x.toFixed(1)} ${(yTop - h).toFixed(1)} cm /Im${index} Do Q`);
  }
  ensure(height: number) {
    if (this.y - height < MARGIN) this.newPage();
  }
  newPage() {
    this.pages.push(this.ops.join('\n'));
    this.ops = [];
    this.y = H - MARGIN;
  }
  finish(): Uint8Array {
    if (this.ops.length) this.newPage();
    const chunks: Uint8Array[] = [];
    const enc = new TextEncoder();
    let length = 0;
    const push = (data: string | Uint8Array) => {
      const bytes = typeof data === 'string'
        ? Uint8Array.from(data, (c) => c.charCodeAt(0) & 0xff) : data;
      chunks.push(bytes); length += bytes.length;
    };
    const pageCount = this.pages.length;
    const imageIds = this.images.map((_, i) => 5 + pageCount * 2 + i);
    const xobjects = imageIds.map((id, i) => `/Im${i} ${id} 0 R`).join(' ');
    const objects: Array<string | { head: string; body: Uint8Array }> = [];
    const pageIds: number[] = [];
    this.pages.forEach((ops, index) => {
      pageIds.push(5 + index * 2);
      objects[5 + index * 2 - 1] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] `
        + `/Resources << /Font << /F1 3 0 R /F2 4 0 R >>${xobjects ? ` /XObject << ${xobjects} >>` : ''} >> `
        + `/Contents ${5 + index * 2 + 1} 0 R >>`;
      objects[5 + index * 2] = `<< /Length ${ops.length} >>\nstream\n${ops}\nendstream`;
    });
    this.images.forEach((img, i) => {
      objects[imageIds[i] - 1] = {
        head: `<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} `
          + `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.jpeg.length} >>\nstream\n`,
        body: img.jpeg,
      };
    });
    objects[0] = '<< /Type /Catalog /Pages 2 0 R >>';
    objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageCount} >>`;
    objects[2] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
    objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';

    push('%PDF-1.4\n');
    const offsets: number[] = [];
    objects.forEach((body, index) => {
      offsets[index] = length;
      push(`${index + 1} 0 obj\n`);
      if (typeof body === 'string') push(body);
      else { push(body.head); push(body.body); push('\nendstream'); }
      push('\nendobj\n');
    });
    const xref = length;
    push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`);
    offsets.forEach((offset) => push(`${String(offset).padStart(10, '0')} 00000 n \n`));
    push(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
    void enc;
    const out = new Uint8Array(length);
    let at = 0;
    for (const chunk of chunks) { out.set(chunk, at); at += chunk.length; }
    return out;
  }
}

export function documentPdfFilename(doc: BusinessDocument, clientName: string): string {
  const slug = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const date = new Date().toISOString().slice(0, 10);
  return `${doc.kind === 'contrato' ? 'contrato' : 'orcamento'}-${slug(clientName) || 'cliente'}-${date}.pdf`;
}

export function buildDocumentPdf(
  doc: BusinessDocument,
  client: DocumentPdfClient,
  template: DocumentTemplate,
  kaulesLogo: PdfImage | null,
  clientLogo: PdfImage | null,
): Uint8Array {
  const pdf = new DocPdf();
  const accent = hexToRgb(template.accentColor, NAVY);
  const { subtotal, discount, discountPercent, total } = docTotals(doc);
  const items = doc.items.filter((item) => item.description.trim() || item.unitPrice > 0);
  const clientName = client.name || 'Cliente';

  /* faixa navy com logo Kaules branca centralizada */
  const bandH = 118;
  pdf.rect(0, H, W, bandH, NAVY);
  if (kaulesLogo) {
    const logoW = template.logoSize === 'pequena' ? 130 : template.logoSize === 'grande' ? 220 : 175;
    const logoH = logoW * (kaulesLogo.height / kaulesLogo.width);
    pdf.image(kaulesLogo, (W - logoW) / 2, H - (bandH - logoH) / 2, logoW, logoH);
  } else {
    pdf.text(template.issuerName || 'Kaules Marketing', W / 2, H - 52, 22, true, WHITE, 'center');
  }
  const headerFilled = fillDocVariables(template.headerText, doc, clientName, template).trim();
  const bandNote = [headerFilled, template.issuerContact].filter(Boolean).join('  ·  ');
  if (bandNote) pdf.text(bandNote, W / 2, H - bandH + 20, 9.5, false, [0.82, 0.82, 0.95], 'center');
  pdf.y = H - bandH - 40;

  /* título + meta */
  for (const lineText of wrap(doc.title || DOC_KIND_LABEL[doc.kind], 24, CONTENT_W, true)) {
    pdf.text(lineText, MARGIN, pdf.y, 24, true, accent);
    pdf.y -= 30;
  }
  pdf.text(
    `${doc.kind === 'contrato' ? 'Contrato' : 'Orçamento'} · ${doc.status} · Emitido em ${formatDocDateLong(new Date().toISOString().slice(0, 10))}`,
    MARGIN, pdf.y, 10.5, false, DIM);
  pdf.y -= 34;

  /* cliente (+ logo opcional à direita, sem distorcer) */
  pdf.text('CLIENTE', MARGIN, pdf.y, 10, true, accent);
  pdf.y -= 20;
  const clientTop = pdf.y;
  pdf.text(clientName, MARGIN, pdf.y, 15, true, INK);
  pdf.y -= 19;
  const line1 = [client.handle, client.niche].filter(Boolean).join(' · ');
  if (line1) { pdf.text(line1, MARGIN, pdf.y, 10.5, false, DIM); pdf.y -= 16; }
  const line2 = [client.contact, client.whatsapp, client.email].filter(Boolean).join(' · ');
  if (line2) { pdf.text(line2, MARGIN, pdf.y, 10.5, false, DIM); pdf.y -= 16; }
  if (clientLogo) {
    const maxW = 150; const maxH = 64;
    const scale = Math.min(maxW / clientLogo.width, maxH / clientLogo.height);
    const w = clientLogo.width * scale; const h = clientLogo.height * scale;
    if (client.logoBg) pdf.rect(W - MARGIN - w - 10, clientTop + 6, w + 20, h + 12, hexToRgb(client.logoBg, WHITE), 10);
    pdf.image(clientLogo, W - MARGIN - w, clientTop, w, h);
    pdf.y = Math.min(pdf.y, clientTop - h - 8);
  }
  pdf.y -= 16;

  /* Tabela de itens: grade fixa 46/12/21/21, contorno completo e
     totais dentro da grade — a MESMA folha do preview. Qtd. centrada,
     valores à direita sob o cabeçalho, Subtotal/Total na coluna TOTAL. */
  const PAD = 12;
  const xQty = MARGIN + CONTENT_W * 0.46;
  const xUnit = MARGIN + CONTENT_W * 0.58;
  const xTotalCol = MARGIN + CONTENT_W * 0.79;
  const xEnd = W - MARGIN;
  const qtyCenter = xQty + CONTENT_W * 0.06;
  const unitRight = xTotalCol - PAD;
  const totalRight = xEnd - PAD;
  const BORDER: RGB = [0.851, 0.851, 0.925]; // #d9d9ec
  const ZEBRA: RGB = [0.98, 0.98, 1]; // #fafaff
  const TOTALS_BG: RGB = [0.969, 0.969, 0.992]; // #f7f7fd
  const fitSize = (value: string, maxW: number, base: number, bold = false) => {
    let size = base;
    while (size > 8 && textW(value, size, bold) > maxW) size -= 0.5;
    return size;
  };
  const drawTableHeader = () => {
    pdf.rect(MARGIN, pdf.y, CONTENT_W, 32, accent, 8);
    pdf.rect(MARGIN, pdf.y - 16, CONTENT_W, 16, accent); // cantos de baixo retos
    const divider: RGB = [
      accent[0] + (1 - accent[0]) * 0.16,
      accent[1] + (1 - accent[1]) * 0.16,
      accent[2] + (1 - accent[2]) * 0.16,
    ];
    for (const x of [xQty, xUnit, xTotalCol]) pdf.line(x, pdf.y, x, pdf.y - 32, divider, 0.7);
    pdf.text('SERVIÇO / ITEM', MARGIN + PAD, pdf.y - 10, 9.5, true, WHITE);
    pdf.text('QTD.', qtyCenter, pdf.y - 10, 9.5, true, WHITE, 'center');
    pdf.text('VALOR UNIT.', unitRight, pdf.y - 10, 9.5, true, WHITE, 'right');
    pdf.text('TOTAL', totalRight, pdf.y - 10, 9.5, true, WHITE, 'right');
    pdf.y -= 32;
  };
  const drawRowFrame = (rowH: number, zebra: boolean) => {
    if (zebra) pdf.rect(MARGIN, pdf.y, CONTENT_W, rowH, ZEBRA);
    for (const x of [xQty, xUnit, xTotalCol]) pdf.line(x, pdf.y, x, pdf.y - rowH, LINE, 0.7);
    pdf.line(MARGIN, pdf.y, MARGIN, pdf.y - rowH, BORDER, 0.9);
    pdf.line(xEnd, pdf.y, xEnd, pdf.y - rowH, BORDER, 0.9);
    pdf.line(MARGIN, pdf.y - rowH, xEnd, pdf.y - rowH, LINE, 0.8);
  };
  pdf.ensure(110);
  drawTableHeader();
  if (!items.length) {
    const rowH = 36;
    drawRowFrame(rowH, false);
    pdf.text('Nenhum item ainda.', W / 2, pdf.y - 11, 11, false, DIM, 'center');
    pdf.y -= rowH;
  }
  items.forEach((item, index) => {
    const descLines = wrap(item.description || '-', 11, CONTENT_W * 0.46 - PAD * 2);
    const rowH = Math.max(34, descLines.length * 15 + 16);
    if (pdf.y - rowH < MARGIN + 30) {
      pdf.line(MARGIN, pdf.y, xEnd, pdf.y, BORDER, 0.9);
      pdf.newPage();
      drawTableHeader();
    }
    drawRowFrame(rowH, index % 2 === 1);
    descLines.forEach((lineText, i) => pdf.text(lineText, MARGIN + PAD, pdf.y - 10 - i * 15, 11));
    pdf.text(String(item.quantity), qtyCenter, pdf.y - 10, 11, false, INK, 'center');
    const unit = formatBRL(item.unitPrice);
    const lineTotal = formatBRL(item.quantity * item.unitPrice);
    pdf.text(unit, unitRight, pdf.y - 10,
      fitSize(unit, CONTENT_W * 0.21 - PAD * 2, 11), false, INK, 'right');
    pdf.text(lineTotal, totalRight, pdf.y - 10,
      fitSize(lineTotal, CONTENT_W * 0.21 - PAD * 2, 11), false, INK, 'right');
    pdf.y -= rowH;
  });

  /* totais dentro do contorno, rótulo na coluna VALOR UNIT. e valor
     alinhado à direita na coluna TOTAL (mesma borda dos itens) */
  const totalRows: Array<{ label: string; value: string; grand?: boolean }> = [
    { label: 'Subtotal', value: formatBRL(subtotal) },
    ...(discount > 0
      ? [{ label: `Desconto (${discountPercent}%)`, value: `-${formatBRL(discount)}` }]
      : []),
    { label: 'Total', value: formatBRL(total), grand: true },
  ];
  const totalsH = totalRows.reduce((sum, row) => sum + (row.grand ? 40 : 30), 0);
  if (pdf.y - totalsH < MARGIN + 20) {
    pdf.line(MARGIN, pdf.y, xEnd, pdf.y, BORDER, 0.9);
    pdf.newPage();
    drawTableHeader();
  }
  pdf.rect(MARGIN, pdf.y, CONTENT_W, totalsH, TOTALS_BG);
  pdf.line(MARGIN, pdf.y, xEnd, pdf.y, [0.788, 0.788, 0.894], 1.2);
  totalRows.forEach((row, index) => {
    const rowH = row.grand ? 40 : 30;
    if (row.grand) pdf.line(MARGIN, pdf.y, xEnd, pdf.y, accent, 2);
    for (const x of [xQty, xUnit, xTotalCol]) pdf.line(x, pdf.y, x, pdf.y - rowH, LINE, 0.7);
    pdf.line(MARGIN, pdf.y, MARGIN, pdf.y - rowH, BORDER, 0.9);
    pdf.line(xEnd, pdf.y, xEnd, pdf.y - rowH, BORDER, 0.9);
    if (index < totalRows.length - 1) pdf.line(MARGIN, pdf.y - rowH, xEnd, pdf.y - rowH, LINE, 0.8);
    const textY = pdf.y - (row.grand ? 13 : 9);
    pdf.text(row.label, xUnit + PAD, textY, row.grand ? 14 : 11, Boolean(row.grand),
      row.grand ? INK : DIM);
    pdf.text(row.value, totalRight, textY,
      fitSize(row.value, CONTENT_W * 0.21 - PAD * 2, row.grand ? 14 : 11, true),
      true, row.grand ? accent : INK, 'right');
    pdf.y -= rowH;
  });
  pdf.line(MARGIN, pdf.y, xEnd, pdf.y, BORDER, 0.9);
  pdf.y -= 22;

  /* vigência / validade / pagamento */
  const terms: Array<[string, string]> = [];
  if (doc.kind === 'contrato' && (doc.startDate || doc.endDate)) {
    terms.push(['Vigência:', `${formatDocDate(doc.startDate)} a ${formatDocDate(doc.endDate)}`]);
  }
  if (doc.kind === 'orcamento' && doc.endDate) {
    terms.push(['Validade da proposta:', `até ${formatDocDate(doc.endDate)}`]);
  }
  if (doc.paymentTerms.trim()) {
    terms.push(['Condições de pagamento:', fillDocVariables(doc.paymentTerms, doc, clientName, template)]);
  }
  for (const [label, value] of terms) {
    pdf.ensure(24);
    pdf.text(label, MARGIN, pdf.y, 11, true, accent);
    pdf.text(value, MARGIN + textW(label, 11, true) + 8, pdf.y, 11);
    pdf.y -= 22;
  }
  if (terms.length) pdf.y -= 8;

  /* textos */
  const section = (title: string, body: string) => {
    if (!body) return;
    pdf.ensure(60);
    pdf.text(title.toUpperCase(), MARGIN, pdf.y, 10, true, accent);
    pdf.y -= 20;
    for (const lineText of wrap(body, 11, CONTENT_W)) {
      pdf.ensure(20);
      if (lineText) pdf.text(lineText, MARGIN, pdf.y, 11);
      pdf.y -= 16;
    }
    pdf.y -= 14;
  };
  section(doc.kind === 'contrato' ? 'Termos do contrato' : 'Detalhes da proposta',
    fillDocVariables(template.modelText, doc, clientName, template).trim());
  section(doc.kind === 'contrato' ? 'Cláusulas' : 'Condições',
    fillDocVariables(doc.clauses, doc, clientName, template).trim());

  /* assinaturas */
  if (doc.kind === 'contrato') {
    pdf.ensure(110);
    pdf.y -= 44;
    const half = (CONTENT_W - 36) / 2;
    pdf.line(MARGIN, pdf.y, MARGIN + half, pdf.y, INK, 1.2);
    pdf.line(MARGIN + half + 36, pdf.y, W - MARGIN, pdf.y, INK, 1.2);
    pdf.y -= 18;
    pdf.text(template.issuerName || 'Kaules Marketing', MARGIN, pdf.y, 11, true);
    pdf.text(clientName, MARGIN + half + 36, pdf.y, 11, true);
    pdf.y -= 15;
    pdf.text('Contratada', MARGIN, pdf.y, 9.5, false, DIM);
    pdf.text('Contratante', MARGIN + half + 36, pdf.y, 9.5, false, DIM);
    pdf.y -= 24;
  }

  const footerFilled = fillDocVariables(template.footerText, doc, clientName, template).trim();
  if (footerFilled) {
    pdf.ensure(40);
    pdf.line(MARGIN, pdf.y, W - MARGIN, pdf.y, LINE, 0.8);
    pdf.text(footerFilled, W / 2, pdf.y - 12, 9.5, false, DIM, 'center');
  }

  return pdf.finish();
}
