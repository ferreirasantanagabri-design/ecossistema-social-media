/* Contratos e Orçamentos — modelo de dados e regras puras.
 *
 * Persistência SEM SQL novo, reusando tabelas existentes com RLS do dono:
 * - Documento: linha em `assets` (client_id obrigatório, cascade com o
 *   cliente), kind 'Contrato'/'Orçamento', content = prefixo + JSON tipado.
 * - Modelo padrão por tipo: linha em `automations` (client_id opcional),
 *   nome/trigger reservados abaixo, action = prefixo + JSON tipado.
 *   Essas linhas são filtradas de toda a UI de Automações e nunca disparam
 *   (o trigger reservado não casa com nenhum evento real).
 * Nada é inventado: sem documento salvo, as áreas começam vazias e o
 * modelo é o padrão de fábrica abaixo até Gabriel personalizar. */

export type DocKind = 'contrato' | 'orcamento';

export const DOC_KIND_LABEL: Record<DocKind, string> = {
  contrato: 'Contrato',
  orcamento: 'Orçamento',
};

export const DOC_STATUSES: Record<DocKind, string[]> = {
  contrato: ['Rascunho', 'Enviado', 'Aprovado', 'Ativo', 'Vencido'],
  orcamento: ['Rascunho', 'Enviado', 'Aprovado', 'Recusado', 'Vencido'],
};

export const DOC_STATUS_COLOR: Record<string, string> = {
  Rascunho: '#94a3b8', Enviado: '#2563eb', Aprovado: '#16a34a',
  Ativo: '#0d9488', Recusado: '#dc2626', Vencido: '#b45309',
};

export interface DocItem {
  description: string;
  quantity: number;
  unitPrice: number;
}

export interface BusinessDocument {
  /** id da linha em assets (vazio = ainda não salvo) */
  id: string;
  kind: DocKind;
  clientId: string;
  title: string;
  status: string;
  items: DocItem[];
  /** desconto em % sobre o subtotal (0–100) */
  discountPercent: number;
  /** contrato: início da vigência · orçamento: emissão (opcional) */
  startDate: string;
  /** contrato: fim da vigência · orçamento: validade da proposta */
  endDate: string;
  paymentTerms: string;
  clauses: string;
  /** observações internas — nunca imprimem nem vão no compartilhamento */
  internalNotes: string;
  /** Logo do cliente NESTE documento: undefined = usa a logo cadastrada
   *  do cliente (padrão sugerido), '' = sem logo neste documento,
   *  URL = logo inserida/trocada no ato do contrato/orçamento. */
  clientLogoUrl?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type LogoPosition = 'esquerda' | 'centro' | 'direita';
export type LogoSize = 'pequena' | 'media' | 'grande';

export interface DocumentTemplate {
  font: string;
  logoPosition: LogoPosition;
  logoSize: LogoSize;
  accentColor: string;
  headerText: string;
  footerText: string;
  issuerName: string;
  issuerContact: string;
  defaultClauses: string;
  defaultPaymentTerms: string;
  /** Texto-modelo livre (o Gabriel pode colar o modelo dele depois).
   *  Variáveis {{cliente}}, {{total}} etc. são preenchidas na impressão. */
  modelText: string;
}

export const DOC_FONTS: Array<{ value: string; label: string; stack: string }> = [
  { value: 'manrope', label: 'Manrope (padrão do sistema)', stack: "'Manrope', system-ui, sans-serif" },
  { value: 'inter', label: 'Inter', stack: "'Inter', system-ui, sans-serif" },
  { value: 'montserrat', label: 'Montserrat', stack: "'Montserrat', system-ui, sans-serif" },
  { value: 'lora', label: 'Lora (serifa elegante)', stack: "'Lora', Georgia, serif" },
  { value: 'playfair', label: 'Playfair Display (serifa clássica)', stack: "'Playfair Display', Georgia, serif" },
  { value: 'georgia', label: 'Georgia', stack: "Georgia, 'Times New Roman', serif" },
  { value: 'arial', label: 'Arial / Helvetica', stack: "Arial, Helvetica, sans-serif" },
];

export function docFontStack(font: string): string {
  return DOC_FONTS.find((f) => f.value === font)?.stack ?? DOC_FONTS[0].stack;
}

export function defaultTemplate(kind: DocKind): DocumentTemplate {
  return {
    font: 'manrope',
    logoPosition: 'esquerda',
    logoSize: 'media',
    accentColor: '#11114e',
    headerText: '',
    footerText: '',
    issuerName: 'Kaules Marketing',
    issuerContact: '',
    defaultClauses: kind === 'contrato'
      ? '1. O objeto deste contrato é a prestação dos serviços descritos na tabela acima.\n'
        + '2. O pagamento segue as condições descritas neste documento.\n'
        + '3. Alterações de escopo serão combinadas entre as partes e registradas por escrito.'
      : 'Proposta válida até a data de validade indicada acima.\n'
        + 'Valores referentes aos serviços descritos na tabela.',
    defaultPaymentTerms: '',
    modelText: '',
  };
}

export function emptyDocument(kind: DocKind, clientId: string, template: DocumentTemplate): BusinessDocument {
  return {
    id: '',
    kind,
    clientId,
    title: kind === 'contrato' ? 'Contrato de prestação de serviços' : 'Orçamento de serviços',
    status: 'Rascunho',
    items: [{ description: '', quantity: 1, unitPrice: 0 }],
    discountPercent: 0,
    startDate: '',
    endDate: '',
    paymentTerms: template.defaultPaymentTerms,
    clauses: template.defaultClauses,
    internalNotes: '',
  };
}

/* ---------------- totais e formatação ---------------- */

export function docTotals(doc: Pick<BusinessDocument, 'items' | 'discountPercent'>) {
  const subtotal = doc.items.reduce(
    (sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0), 0);
  const discountPercent = Math.min(100, Math.max(0, Number(doc.discountPercent) || 0));
  const discount = subtotal * (discountPercent / 100);
  return { subtotal, discount, discountPercent, total: subtotal - discount };
}

export function formatBRL(value: number): string {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function formatDocDate(iso: string): string {
  if (!iso) return '—';
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(d);
}

export function formatDocDateLong(iso: string): string {
  if (!iso) return '—';
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' }).format(d);
}

/* ---------------- variáveis do texto-modelo ---------------- */

export const DOC_VARIABLES = [
  '{{cliente}}', '{{titulo}}', '{{total}}', '{{subtotal}}', '{{desconto}}',
  '{{validade}}', '{{vigencia}}', '{{pagamento}}', '{{data}}',
  '{{emissor}}', '{{status}}', '{{itens}}',
] as const;

export function fillDocVariables(
  text: string,
  doc: BusinessDocument,
  clientName: string,
  template: DocumentTemplate,
): string {
  if (!text) return '';
  const { subtotal, discount, total } = docTotals(doc);
  const itemsText = doc.items
    .filter((item) => item.description.trim())
    .map((item) => `• ${item.description.trim()} — ${item.quantity} × ${formatBRL(item.unitPrice)} = ${formatBRL(item.quantity * item.unitPrice)}`)
    .join('\n');
  const vigencia = doc.startDate || doc.endDate
    ? `${formatDocDate(doc.startDate)} a ${formatDocDate(doc.endDate)}`
    : '—';
  const values: Record<string, string> = {
    cliente: clientName || '—',
    titulo: doc.title || '—',
    total: formatBRL(total),
    subtotal: formatBRL(subtotal),
    desconto: formatBRL(discount),
    validade: formatDocDate(doc.endDate),
    vigencia,
    pagamento: doc.paymentTerms || '—',
    data: formatDocDate(new Date().toISOString().slice(0, 10)),
    emissor: template.issuerName || 'Kaules Marketing',
    status: doc.status,
    itens: itemsText || '—',
  };
  return text.replace(/\{\{\s*([a-zA-Z]+)\s*\}\}/g, (match, key: string) =>
    values[key.toLowerCase()] ?? match);
}

/** Texto pronto pra WhatsApp/compartilhar (sem observações internas). */
export function docShareText(
  doc: BusinessDocument,
  clientName: string,
  template: DocumentTemplate,
): string {
  const { subtotal, discount, discountPercent, total } = docTotals(doc);
  const lines: string[] = [
    `${doc.kind === 'contrato' ? '📄 Contrato' : '🧾 Orçamento'} — ${doc.title}`,
    `Cliente: ${clientName}`,
    '',
    ...doc.items.filter((item) => item.description.trim()).map((item) =>
      `• ${item.description.trim()} — ${item.quantity} × ${formatBRL(item.unitPrice)} = ${formatBRL(item.quantity * item.unitPrice)}`),
    '',
    `Subtotal: ${formatBRL(subtotal)}`,
  ];
  if (discount > 0) lines.push(`Desconto (${discountPercent}%): −${formatBRL(discount)}`);
  lines.push(`Total: ${formatBRL(total)}`);
  if (doc.kind === 'contrato' && (doc.startDate || doc.endDate)) {
    lines.push(`Vigência: ${formatDocDate(doc.startDate)} a ${formatDocDate(doc.endDate)}`);
  }
  if (doc.kind === 'orcamento' && doc.endDate) {
    lines.push(`Validade da proposta: ${formatDocDate(doc.endDate)}`);
  }
  if (doc.paymentTerms.trim()) lines.push(`Pagamento: ${doc.paymentTerms.trim()}`);
  lines.push('', `— ${template.issuerName || 'Kaules Marketing'}`);
  return lines.join('\n');
}

/* ---------------- serialização (assets / automations) ---------------- */

const DOC_PREFIX = '__ECOSSISTEMA_DOC_V1__';
const TEMPLATE_PREFIX = '__ECOSSISTEMA_DOC_TEMPLATE_V1__';
export const TEMPLATE_TRIGGER = 'document_template';
export const TEMPLATE_NAME: Record<DocKind, string> = {
  contrato: '__ECOSSISTEMA_MODELO_CONTRATO__',
  orcamento: '__ECOSSISTEMA_MODELO_ORCAMENTO__',
};

export function docAssetKind(kind: DocKind): string {
  return DOC_KIND_LABEL[kind];
}

export function isDocumentAsset(asset: { kind: string; content: string | null }): boolean {
  return (asset.kind === 'Contrato' || asset.kind === 'Orçamento')
    && Boolean(asset.content?.startsWith(DOC_PREFIX));
}

export function isTemplateAutomation(auto: { name: string; trigger_event: string }): boolean {
  return auto.trigger_event === TEMPLATE_TRIGGER
    && (auto.name === TEMPLATE_NAME.contrato || auto.name === TEMPLATE_NAME.orcamento);
}

export function serializeDocument(doc: BusinessDocument): string {
  const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = doc;
  return DOC_PREFIX + JSON.stringify(rest);
}

export function parseDocument(asset: {
  id: string; client_id: string; kind: string; title: string;
  content: string | null; created_at: string; updated_at: string;
}): BusinessDocument | null {
  if (!isDocumentAsset(asset) || !asset.content) return null;
  try {
    const raw = JSON.parse(asset.content.slice(DOC_PREFIX.length)) as Partial<BusinessDocument>;
    const kind: DocKind = raw.kind === 'orcamento' || asset.kind === 'Orçamento'
      ? 'orcamento' : 'contrato';
    const items = Array.isArray(raw.items)
      ? raw.items.map((item) => ({
        description: String(item?.description ?? ''),
        quantity: Number(item?.quantity) || 0,
        unitPrice: Number(item?.unitPrice) || 0,
      }))
      : [];
    return {
      id: asset.id,
      kind,
      clientId: asset.client_id,
      title: String(raw.title ?? asset.title ?? ''),
      status: DOC_STATUSES[kind].includes(String(raw.status)) ? String(raw.status) : 'Rascunho',
      items: items.length ? items : [{ description: '', quantity: 1, unitPrice: 0 }],
      discountPercent: Math.min(100, Math.max(0, Number(raw.discountPercent) || 0)),
      startDate: String(raw.startDate ?? ''),
      endDate: String(raw.endDate ?? ''),
      paymentTerms: String(raw.paymentTerms ?? ''),
      clauses: String(raw.clauses ?? ''),
      internalNotes: String(raw.internalNotes ?? ''),
      clientLogoUrl: typeof raw.clientLogoUrl === 'string' ? raw.clientLogoUrl : undefined,
      createdAt: asset.created_at,
      updatedAt: asset.updated_at,
    };
  } catch {
    return null;
  }
}

export function serializeTemplate(template: DocumentTemplate): string {
  return TEMPLATE_PREFIX + JSON.stringify(template);
}

export function parseTemplate(
  auto: { name: string; trigger_event: string; action: string } | undefined,
  kind: DocKind,
): DocumentTemplate {
  const fallback = defaultTemplate(kind);
  if (!auto || !isTemplateAutomation(auto) || !auto.action.startsWith(TEMPLATE_PREFIX)) {
    return fallback;
  }
  try {
    const raw = JSON.parse(auto.action.slice(TEMPLATE_PREFIX.length)) as Partial<DocumentTemplate>;
    return {
      font: DOC_FONTS.some((f) => f.value === raw.font) ? String(raw.font) : fallback.font,
      logoPosition: raw.logoPosition === 'centro' || raw.logoPosition === 'direita'
        ? raw.logoPosition : 'esquerda',
      logoSize: raw.logoSize === 'pequena' || raw.logoSize === 'grande'
        ? raw.logoSize : 'media',
      accentColor: /^#[0-9a-fA-F]{6}$/.test(String(raw.accentColor))
        ? String(raw.accentColor) : fallback.accentColor,
      headerText: String(raw.headerText ?? ''),
      footerText: String(raw.footerText ?? ''),
      issuerName: String(raw.issuerName ?? fallback.issuerName),
      issuerContact: String(raw.issuerContact ?? ''),
      defaultClauses: String(raw.defaultClauses ?? fallback.defaultClauses),
      defaultPaymentTerms: String(raw.defaultPaymentTerms ?? ''),
      modelText: String(raw.modelText ?? ''),
    };
  } catch {
    return fallback;
  }
}
