'use client';

/* Contratos e Orçamentos: lista, editor com preview ao vivo da folha A4,
 * impressão/PDF, compartilhamento e painel "Modelo do documento"
 * (personalização praticamente automática, pronta pra receber o modelo
 * do Gabriel depois — texto-modelo com variáveis preenchidas sozinhas).
 * Observações internas nunca imprimem nem entram no compartilhamento. */

import { useEffect, useMemo, useRef, useState } from 'react';
import Icon from './icons';
import ClientLogo from './ClientLogo';
import { ColorControl, DateControl, SelectControl } from './controls';
import { uploadLogo } from '@/services/storage';
import { buildDocumentPdf, documentPdfFilename, loadPdfImage } from '@/lib/documentPdf';
import { parseClientMeta, type Client } from '@/types/domain';
import {
  DOC_FONTS, DOC_KIND_LABEL, DOC_STATUSES, DOC_STATUS_COLOR, DOC_VARIABLES,
  docFontStack, docShareText, docTotals, emptyDocument, fillDocVariables,
  formatBRL, formatDocDate, formatDocDateLong,
  type BusinessDocument, type DocKind, type DocumentTemplate,
} from '@/lib/documents';

const LOGO_WHITE = '/brand/kaules-logo-v3.png'; // branca, sobre a faixa navy
const KAULES_NAVY = '#11114e';
const LOGO_WIDTH = { pequena: 110, media: 150, grande: 200 } as const;

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}

function clientOption(c: Client) {
  return {
    value: c.id, label: c.name, color: c.color, hint: c.handle ?? undefined,
    logoUrl: parseClientMeta(c.notes).logoUrl, logoBg: parseClientMeta(c.notes).logoBg, avatarText: initials(c.name),
  };
}

function StatusBadge({ status }: { status: string }) {
  const color = DOC_STATUS_COLOR[status] ?? '#94a3b8';
  return <span className="badge" style={{ background: `${color}22`, color }}><i />{status}</span>;
}

/* ---------------- folha A4 (preview + impressão) ---------------- */

export function DocumentSheet({ doc, client, template }: {
  doc: BusinessDocument;
  client: Client | null;
  template: DocumentTemplate;
}) {
  const { subtotal, discount, discountPercent, total } = docTotals(doc);
  const meta = client ? parseClientMeta(client.notes) : {};
  const clientName = client?.name ?? 'Cliente';
  const accent = template.accentColor;
  /* Logo do cliente neste documento: campo próprio manda; vazio =
     sem logo; ausente = logo cadastrada do cliente. */
  const clientLogoUrl = doc.clientLogoUrl !== undefined ? doc.clientLogoUrl : meta.logoUrl;
  const items = doc.items.filter((item) => item.description.trim() || item.unitPrice > 0);
  const modelFilled = fillDocVariables(template.modelText, doc, clientName, template).trim();
  const clausesFilled = fillDocVariables(doc.clauses, doc, clientName, template).trim();
  const headerFilled = fillDocVariables(template.headerText, doc, clientName, template).trim();
  const footerFilled = fillDocVariables(template.footerText, doc, clientName, template).trim();

  return (
    <article className="doc-sheet" style={{ fontFamily: docFontStack(template.font) }}
      aria-label={`Folha do ${DOC_KIND_LABEL[doc.kind].toLowerCase()}`}>
      <header className="doc-sheet-head" style={{ background: KAULES_NAVY }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={LOGO_WHITE} alt={template.issuerName || 'Kaules Marketing'}
          className="doc-sheet-logo" style={{ width: LOGO_WIDTH[template.logoSize] + 25 }} />
        {(headerFilled || template.issuerContact) ? (
          <p className="doc-sheet-header-text">
            {[headerFilled, template.issuerContact].filter(Boolean).join('  ·  ')}
          </p>
        ) : null}
      </header>
      <div className="doc-sheet-body">

      <h1 className="doc-sheet-title" style={{ color: accent }}>
        {doc.title || DOC_KIND_LABEL[doc.kind]}
      </h1>
      <p className="doc-sheet-meta">
        {doc.kind === 'contrato' ? 'Contrato' : 'Orçamento'} · {doc.status}
        {' · '}Emitido em {formatDocDateLong(new Date().toISOString().slice(0, 10))}
      </p>

      <section className="doc-sheet-client">
        <div className="doc-sheet-client-text">
          <h2 style={{ color: accent }}>Cliente</h2>
          <strong>{clientName}</strong>
          {[client?.handle, client?.niche].filter(Boolean).length
            ? <span>{[client?.handle, client?.niche].filter(Boolean).join(' · ')}</span> : null}
          {[meta.contact, meta.whatsapp, meta.email].filter(Boolean).length
            ? <span>{[meta.contact, meta.whatsapp, meta.email].filter(Boolean).join(' · ')}</span> : null}
        </div>
        {clientLogoUrl ? (
          <span className="doc-sheet-client-logo"
            style={meta.logoBg && doc.clientLogoUrl === undefined
              ? { background: meta.logoBg } : undefined}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={clientLogoUrl} alt={`Logo de ${clientName}`} />
          </span>
        ) : null}
      </section>

      {/* Grade fixa 46/12/21/21 — a MESMA do PDF (documentPdf.ts):
          Qtd. centrada, valores à direita sob o cabeçalho e
          Subtotal/Total dentro do contorno, na coluna TOTAL. */}
      <div className="doc-sheet-table-wrap">
      <table className="doc-sheet-table">
        <colgroup>
          <col style={{ width: '46%' }} /><col style={{ width: '12%' }} />
          <col style={{ width: '21%' }} /><col style={{ width: '21%' }} />
        </colgroup>
        <thead>
          <tr style={{ background: accent }}>
            <th>Serviço / item</th><th className="qty">Qtd.</th>
            <th className="num">Valor unit.</th><th className="num">Total</th>
          </tr>
        </thead>
        <tbody>
          {items.length ? items.map((item, index) => (
            <tr key={index}>
              <td>{item.description || '—'}</td>
              <td className="qty">{item.quantity}</td>
              <td className="num">{formatBRL(item.unitPrice)}</td>
              <td className="num">{formatBRL(item.quantity * item.unitPrice)}</td>
            </tr>
          )) : (
            <tr><td colSpan={4} className="doc-sheet-empty-items">Nenhum item ainda.</td></tr>
          )}
        </tbody>
        <tfoot className="doc-sheet-totals">
          <tr>
            <td colSpan={2} aria-hidden="true" />
            <td className="total-label">Subtotal</td>
            <td className="num"><strong>{formatBRL(subtotal)}</strong></td>
          </tr>
          {discount > 0 ? (
            <tr>
              <td colSpan={2} aria-hidden="true" />
              <td className="total-label">Desconto ({discountPercent}%)</td>
              <td className="num"><strong>−{formatBRL(discount)}</strong></td>
            </tr>
          ) : null}
          <tr className="grand">
            <td colSpan={2} aria-hidden="true" />
            <td className="total-label">Total</td>
            <td className="num"><strong style={{ color: accent }}>{formatBRL(total)}</strong></td>
          </tr>
        </tfoot>
      </table>
      </div>

      {(doc.startDate || doc.endDate || doc.paymentTerms.trim()) ? (
        <section className="doc-sheet-terms">
          {doc.kind === 'contrato' && (doc.startDate || doc.endDate) ? (
            <p><strong style={{ color: accent }}>Vigência:</strong>{' '}
              {formatDocDate(doc.startDate)} a {formatDocDate(doc.endDate)}</p>
          ) : null}
          {doc.kind === 'orcamento' && doc.endDate ? (
            <p><strong style={{ color: accent }}>Validade da proposta:</strong>{' '}
              até {formatDocDate(doc.endDate)}</p>
          ) : null}
          {doc.paymentTerms.trim() ? (
            <p><strong style={{ color: accent }}>Condições de pagamento:</strong>{' '}
              {fillDocVariables(doc.paymentTerms, doc, clientName, template)}</p>
          ) : null}
        </section>
      ) : null}

      {modelFilled ? (
        <section className="doc-sheet-text">
          <h2 style={{ color: accent }}>{doc.kind === 'contrato' ? 'Termos do contrato' : 'Detalhes da proposta'}</h2>
          <p>{modelFilled}</p>
        </section>
      ) : null}

      {clausesFilled ? (
        <section className="doc-sheet-text">
          <h2 style={{ color: accent }}>{doc.kind === 'contrato' ? 'Cláusulas' : 'Condições'}</h2>
          <p>{clausesFilled}</p>
        </section>
      ) : null}

      {doc.kind === 'contrato' ? (
        <section className="doc-sheet-signatures">
          <div>
            <span className="doc-sign-line" />
            <strong>{template.issuerName || 'Kaules Marketing'}</strong>
            <small>Contratada</small>
          </div>
          <div>
            <span className="doc-sign-line" />
            <strong>{clientName}</strong>
            <small>Contratante</small>
          </div>
        </section>
      ) : null}

      {footerFilled ? <footer className="doc-sheet-footer">{footerFilled}</footer> : null}
      </div>
    </article>
  );
}


/* Preview = a MESMA folha A4 fixa (794×1123), só escalada pra caber
 * no espaço — sem reflow mobile divergindo do PDF final. */
export function SheetPreview({ children }: { children: React.ReactNode }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [height, setHeight] = useState(1123);
  useEffect(() => {
    const wrap = wrapRef.current; const sheet = sheetRef.current;
    if (!wrap || !sheet) return undefined;
    const update = () => {
      setScale(Math.min(1, wrap.clientWidth / 794));
      setHeight(sheet.offsetHeight);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(wrap); observer.observe(sheet);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={wrapRef} className="doc-sheet-scale" style={{ height: height * scale }}>
      <div ref={sheetRef} className="doc-sheet-scale-inner"
        style={{ transform: `scale(${scale})` }}>
        {children}
      </div>
    </div>
  );
}

/* ---------------- modal próprio (mesma casca do sistema) ---------------- */

function DocModal({ title, subtitle, onClose, children }: {
  title: string; subtitle?: string; onClose: () => void; children: React.ReactNode;
}) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') onClose(); }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-back" role="dialog" aria-modal="true" aria-label={title}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal wide doc-modal">
        <div className="modal-scroll">
          <div className="modal-head">
            <div><h2>{title}</h2>{subtitle ? <p>{subtitle}</p> : null}</div>
            <button className="icon-btn plain modal-close" onClick={onClose} aria-label="Fechar">
              <Icon name="x" size={20} />
            </button>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}

/* ---------------- seção Contratos / Orçamentos ---------------- */

export default function DocumentsSection({
  kind, clients, focusClient, documents, template, busy, openTarget,
  onSave, onDelete, onSaveTemplate, notify, fail,
}: {
  kind: DocKind;
  clients: Client[];
  focusClient: Client | null;
  /** documentos deste tipo já recortados pelo cliente em foco */
  documents: BusinessDocument[];
  template: DocumentTemplate;
  busy: boolean;
  /** Busca global: abre direto neste documento. */
  openTarget?: { id: string; nonce: number } | null;
  onSave: (doc: BusinessDocument) => Promise<boolean>;
  onDelete: (doc: BusinessDocument) => void;
  onSaveTemplate: (template: DocumentTemplate) => Promise<boolean>;
  notify: (message: string) => void;
  fail: (message: string) => void;
}) {
  const label = DOC_KIND_LABEL[kind];
  const plural = kind === 'contrato' ? 'Contratos' : 'Orçamentos';
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('Todos');
  const [editor, setEditor] = useState<BusinessDocument | null>(null);
  const [editorError, setEditorError] = useState('');
  const [templateOpen, setTemplateOpen] = useState(false);
  const [templateDraft, setTemplateDraft] = useState<DocumentTemplate>(template);
  const [savingPdf, setSavingPdf] = useState('');
  const [logoBusy, setLogoBusy] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!openTarget) return;
    const target = documents.find((doc) => doc.id === openTarget.id);
    if (target) { setSearch(''); setStatusFilter('Todos'); setEditor(structuredClone(target)); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openTarget?.nonce]);

  const clientById = (id: string) => clients.find((c) => c.id === id) ?? null;

  const visible = useMemo(() => documents.filter((doc) => {
    if (statusFilter !== 'Todos' && doc.status !== statusFilter) return false;
    const haystack = `${doc.title} ${doc.status} ${clientById(doc.clientId)?.name ?? ''}`.toLowerCase();
    return haystack.includes(search.trim().toLowerCase());
    // clientById deriva de clients; documents/search/status são os gatilhos
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [documents, search, statusFilter, clients]);

  const totalOpen = documents
    .filter((doc) => doc.status !== 'Recusado' && doc.status !== 'Vencido')
    .reduce((sum, doc) => sum + docTotals(doc).total, 0);

  function openNew() {
    setEditorError('');
    setEditor(emptyDocument(kind, focusClient?.id ?? clients[0]?.id ?? '', template));
  }

  /* Salvar PDF: baixa direto no dispositivo, sem diálogo de impressão
   * (logo, sem cabeçalho/rodapé do navegador na folha). */
  async function savePdf(doc: BusinessDocument) {
    if (savingPdf) return;
    setSavingPdf(doc.id || 'editor');
    try {
      const client = clientById(doc.clientId);
      const meta = client ? parseClientMeta(client.notes) : {};
      const clientLogoUrl = doc.clientLogoUrl !== undefined ? doc.clientLogoUrl : meta.logoUrl;
      const [kaulesLogo, clientLogo] = await Promise.all([
        loadPdfImage(LOGO_WHITE, KAULES_NAVY),
        loadPdfImage(clientLogoUrl,
          doc.clientLogoUrl === undefined && meta.logoBg ? meta.logoBg : '#ffffff'),
      ]);
      const bytes = buildDocumentPdf(doc, {
        name: client?.name ?? 'Cliente', handle: client?.handle, niche: client?.niche,
        contact: meta.contact, whatsapp: meta.whatsapp, email: meta.email,
        logoBg: doc.clientLogoUrl === undefined ? meta.logoBg : null,
      }, template, kaulesLogo, clientLogo);
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = documentPdfFilename(doc, client?.name ?? 'Cliente');
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      notify('PDF salvo no dispositivo.');
    } catch {
      fail('Não consegui gerar o PDF agora. Tente de novo.');
    } finally {
      setSavingPdf('');
    }
  }

  async function shareDocument(doc: BusinessDocument) {
    const text = docShareText(doc, clientById(doc.clientId)?.name ?? 'Cliente', template);
    const nav = navigator as Navigator & {
      share?: (data: { title: string; text: string }) => Promise<void>;
    };
    if (nav.share) {
      try {
        await nav.share({ title: `${label} — ${doc.title}`, text });
        notify(`${label} compartilhado.`);
        return;
      } catch { /* cancelou o compartilhamento: cai pra cópia */ }
    }
    try {
      await navigator.clipboard.writeText(text);
      notify(`Texto do ${label.toLowerCase()} copiado — é só colar onde quiser.`);
    } catch {
      fail('Não consegui copiar automaticamente neste navegador.');
    }
  }

  async function copyWhatsApp(doc: BusinessDocument) {
    const text = docShareText(doc, clientById(doc.clientId)?.name ?? 'Cliente', template);
    try {
      await navigator.clipboard.writeText(text);
      notify(`Texto pronto copiado — é só colar no WhatsApp.`);
    } catch {
      fail('Não consegui copiar automaticamente neste navegador.');
    }
  }

  /* ----- editor ----- */
  const editorClient = editor ? clientById(editor.clientId) : null;
  const editorTotals = editor ? docTotals(editor) : null;
  function patchEditor(patch: Partial<BusinessDocument>) {
    setEditor((current) => (current ? { ...current, ...patch } : current));
  }
  function patchItem(index: number, patch: Partial<BusinessDocument['items'][number]>) {
    setEditor((current) => (current ? {
      ...current,
      items: current.items.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    } : current));
  }
  async function submitEditor() {
    if (!editor) return;
    if (!editor.clientId) { setEditorError('Selecione o cliente do documento.'); return; }
    if (!editor.title.trim()) { setEditorError('Dê um título ao documento.'); return; }
    if (!editor.items.some((item) => item.description.trim())) {
      setEditorError('Adicione pelo menos um item de serviço com descrição.');
      return;
    }
    setEditorError('');
    const ok = await onSave({
      ...editor,
      items: editor.items.filter((item) => item.description.trim() || item.unitPrice > 0),
    });
    if (ok) setEditor(null);
  }

  /* ----- modelo ----- */
  const templatePreviewDoc: BusinessDocument = documents[0]
    ?? emptyDocument(kind, focusClient?.id ?? clients[0]?.id ?? '', templateDraft);
  function patchTemplate(patch: Partial<DocumentTemplate>) {
    setTemplateDraft((current) => ({ ...current, ...patch }));
  }

  return (
    <section className="reveal" key={kind}>
      <div className="section-head">
        <div>
          <h1>Contratos e Orçamentos</h1>
          <p>
            {focusClient ? `${plural} de ${focusClient.name}` : `${plural} de todos os clientes`}
            {' · '}{documents.length} {documents.length === 1 ? 'documento' : 'documentos'}
            {documents.length ? ` · ${formatBRL(totalOpen)} em aberto/ativo` : ''}
            {' · '}prontos pra salvar em PDF e passar adiante.
          </p>
        </div>
        <div className="row">
          <button type="button" className="button ghost"
            onClick={() => { setTemplateDraft(template); setTemplateOpen(true); }}>
            <Icon name="sparkles" size={16} /> Modelo do documento
          </button>
          <button type="button" className="button" onClick={openNew} disabled={!clients.length}>
            <Icon name="plus" size={17} /> Novo {label.toLowerCase()}
          </button>
        </div>
      </div>

      {!clients.length ? (
        <div className="empty reveal">
          <span className="big"><Icon name={kind === 'contrato' ? 'signature' : 'calculator'} size={34} /></span>
          <h2>Cadastre um cliente primeiro</h2>
          <p>{plural} são sempre de um cliente — cadastre em Clientes e volte aqui.</p>
        </div>
      ) : (
        <>
          <div className="doc-toolbar">
            <label className="doc-search">
              <Icon name="search" size={16} />
              <input value={search} onChange={(e) => setSearch(e.target.value)}
                placeholder={`Buscar ${plural.toLowerCase()}…`} aria-label={`Buscar ${plural.toLowerCase()}`} />
            </label>
            <div className="chips">
              {['Todos', ...DOC_STATUSES[kind]].map((status) => (
                <button key={status} type="button"
                  className={`chip ${statusFilter === status ? 'active' : ''}`}
                  onClick={() => setStatusFilter(status)}>{status}</button>
              ))}
            </div>
          </div>

          {visible.length === 0 ? (
            <div className="empty reveal">
              <span className="big"><Icon name={kind === 'contrato' ? 'signature' : 'calculator'} size={34} /></span>
              <h2>{documents.length ? 'Nada neste recorte' : `Nenhum ${label.toLowerCase()} ainda`}</h2>
              <p>
                {documents.length
                  ? 'Ajuste a busca ou o filtro de status.'
                  : kind === 'contrato'
                    ? 'Crie o primeiro contrato com itens, vigência e cláusulas — a folha A4 nasce pronta pra salvar em PDF e assinar.'
                    : 'Crie o primeiro orçamento com itens e validade — a folha A4 nasce pronta pra salvar em PDF e mandar pro cliente.'}
              </p>
              {!documents.length ? (
                <button type="button" className="button" style={{ marginTop: 16 }} onClick={openNew}>
                  <Icon name="plus" size={16} /> Novo {label.toLowerCase()}
                </button>
              ) : null}
            </div>
          ) : (
            <div className="grid three">
              {visible.map((doc) => {
                const client = clientById(doc.clientId);
                const meta = client ? parseClientMeta(client.notes) : {};
                const { total } = docTotals(doc);
                return (
                  <article key={doc.id} className="card doc-card">
                    <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
                      <span className="row" style={{ gap: 8, minWidth: 0 }}>
                        <span className={`avatar${meta.logoUrl ? ' has-logo' : ''}`}
                          style={meta.logoUrl ? undefined : { background: client?.color ?? '#11114e' }}>
                          {meta.logoUrl
                            ? <ClientLogo src={meta.logoUrl} bg={meta.logoBg} />
                            : initials(client?.name ?? '?')}
                        </span>
                        <span className="muted small doc-card-client">{client?.name ?? 'Cliente'}</span>
                      </span>
                      <StatusBadge status={doc.status} />
                    </div>
                    <strong className="doc-card-title">{doc.title}</strong>
                    <div className="doc-card-meta">
                      <span>{doc.items.length} {doc.items.length === 1 ? 'item' : 'itens'}</span>
                      {doc.kind === 'contrato' && (doc.startDate || doc.endDate)
                        ? <span>Vigência {formatDocDate(doc.startDate)}–{formatDocDate(doc.endDate)}</span> : null}
                      {doc.kind === 'orcamento' && doc.endDate
                        ? <span>Validade {formatDocDate(doc.endDate)}</span> : null}
                    </div>
                    <strong className="doc-card-total">{formatBRL(total)}</strong>
                    <div className="doc-card-actions">
                      <button type="button" className="button small" disabled={savingPdf === doc.id}
                        onClick={() => savePdf(doc)}>
                        <Icon name="download" size={14} /> {savingPdf === doc.id ? 'Gerando…' : 'Salvar PDF'}
                      </button>
                      <button type="button" className="button ghost small" onClick={() => shareDocument(doc)}>
                        <Icon name="share" size={14} /> Compartilhar
                      </button>
                      <button type="button" className="button ghost small" onClick={() => copyWhatsApp(doc)}>
                        <Icon name="copy" size={14} /> WhatsApp
                      </button>
                      <button type="button" className="button ghost small"
                        onClick={() => { setEditorError(''); setEditor({ ...doc, items: doc.items.map((i) => ({ ...i })) }); }}>
                        <Icon name="pencil" size={14} /> Editar
                      </button>
                      <button type="button" className="button danger small" onClick={() => onDelete(doc)}>
                        <Icon name="trash" size={14} /> Excluir
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* ---------- editor com preview ao vivo ---------- */}
      {editor ? (
        <DocModal
          title={editor.id ? `Editar ${label.toLowerCase()}` : `Novo ${label.toLowerCase()}`}
          subtitle="A folha A4 ao lado atualiza em tempo real — é exatamente o PDF que baixa."
          onClose={() => setEditor(null)}>
          <div className="doc-editor-grid">
            <form className="form" onSubmit={(e) => { e.preventDefault(); submitEditor(); }}>
              <div className="row">
                <label>Cliente *
                  <SelectControl ariaLabel="Cliente do documento" panelMinWidth={340}
                    value={editor.clientId} onChange={(v) => patchEditor({ clientId: v })}
                    options={[{ value: '', label: 'Selecione' }, ...clients.map(clientOption)]} />
                </label>
                <label>Status
                  <SelectControl ariaLabel="Status do documento" value={editor.status}
                    onChange={(v) => patchEditor({ status: v })}
                    options={DOC_STATUSES[kind].map((s) => ({ value: s, label: s, color: DOC_STATUS_COLOR[s] }))} />
                </label>
              </div>
              <label>Título *
                <input value={editor.title} onChange={(e) => patchEditor({ title: e.target.value })}
                  placeholder={kind === 'contrato' ? 'Ex.: Contrato de gestão de redes sociais' : 'Ex.: Orçamento — gestão mensal'} />
              </label>

              <div className="form-section">
                <h3><Icon name="image" size={17} /> Logo do cliente neste {label.toLowerCase()} (opcional)</h3>
                {(() => {
                  const registered = editorClient ? parseClientMeta(editorClient.notes).logoUrl : undefined;
                  const current = editor.clientLogoUrl !== undefined ? editor.clientLogoUrl : registered;
                  return (
                    <>
                      <div className="row" style={{ alignItems: 'center' }}>
                        {current ? (
                          <span className="doc-logo-thumb">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={current} alt="Logo do cliente neste documento" />
                          </span>
                        ) : <span className="muted small">Sem logo neste documento — a folha sai limpa.</span>}
                        <input ref={logoInputRef} type="file" hidden
                          accept="image/png,image/webp,image/svg+xml,image/gif,image/jpeg"
                          aria-label="Enviar logo do cliente"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (!file) return;
                            setLogoBusy(true);
                            try {
                              const uploaded = await uploadLogo(file);
                              patchEditor({ clientLogoUrl: uploaded.url });
                              notify('Logo inserida neste documento.');
                            } catch (err) {
                              fail(err instanceof Error ? err.message : 'Não consegui enviar a logo.');
                            } finally { setLogoBusy(false); }
                          }} />
                        <button type="button" className="button ghost small" disabled={logoBusy}
                          onClick={() => logoInputRef.current?.click()}>
                          <Icon name="upload" size={14} /> {logoBusy ? 'Enviando…' : 'Enviar logo'}
                        </button>
                        {registered && editor.clientLogoUrl !== undefined ? (
                          <button type="button" className="button ghost small"
                            onClick={() => patchEditor({ clientLogoUrl: undefined })}>
                            Usar a cadastrada
                          </button>
                        ) : null}
                        {current ? (
                          <button type="button" className="button ghost small"
                            onClick={() => patchEditor({ clientLogoUrl: '' })}>
                            Remover deste documento
                          </button>
                        ) : null}
                      </div>
                      <label>Ou cole a URL da logo
                        <input type="url" placeholder="https://… (PNG/WebP/SVG)"
                          value={editor.clientLogoUrl ?? ''}
                          onChange={(e) => patchEditor({ clientLogoUrl: e.target.value })} />
                      </label>
                      <p className="muted small" style={{ margin: 0 }}>
                        {editor.clientLogoUrl === undefined
                          ? registered
                            ? 'Usando a logo cadastrada do cliente. Trocar ou remover vale só pra este documento.'
                            : 'Este cliente ainda não tem logo cadastrada — envie uma aqui se quiser.'
                          : 'Logo definida só pra este documento; o cadastro do cliente não muda.'}
                      </p>
                    </>
                  );
                })()}
              </div>

              <div className="form-section">
                <h3><Icon name="list" size={17} /> Itens de serviço</h3>
                <div className="doc-items">
                  {editor.items.map((item, index) => (
                    <div key={index} className="doc-item-row">
                      <label className="doc-item-desc">Descrição
                        <input value={item.description} placeholder="Ex.: Gestão de Instagram (mês)"
                          onChange={(e) => patchItem(index, { description: e.target.value })} />
                      </label>
                      <label>Qtd.
                        <input type="number" min="0" step="1" inputMode="numeric" value={item.quantity}
                          onChange={(e) => patchItem(index, { quantity: Math.max(0, Number(e.target.value) || 0) })} />
                      </label>
                      <label>Valor unit. (R$)
                        <input type="number" min="0" step="0.01" inputMode="decimal" value={item.unitPrice}
                          onChange={(e) => patchItem(index, { unitPrice: Math.max(0, Number(e.target.value) || 0) })} />
                      </label>
                      <span className="doc-item-total">{formatBRL(item.quantity * item.unitPrice)}</span>
                      <button type="button" className="icon-btn plain" aria-label="Remover item"
                        disabled={editor.items.length <= 1}
                        onClick={() => patchEditor({ items: editor.items.filter((_, i) => i !== index) })}>
                        <Icon name="trash" size={16} />
                      </button>
                    </div>
                  ))}
                </div>
                <button type="button" className="button ghost small" style={{ justifySelf: 'start' }}
                  onClick={() => patchEditor({ items: [...editor.items, { description: '', quantity: 1, unitPrice: 0 }] })}>
                  <Icon name="plus" size={14} /> Adicionar item
                </button>
                <div className="row">
                  <label style={{ flex: '0 0 150px' }}>Desconto (%)
                    <input type="number" min="0" max="100" step="0.5" inputMode="decimal"
                      value={editor.discountPercent}
                      onChange={(e) => patchEditor({
                        discountPercent: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                      })} />
                  </label>
                  {editorTotals ? (
                    <p className="doc-editor-totals" aria-live="polite">
                      Subtotal {formatBRL(editorTotals.subtotal)}
                      {editorTotals.discount > 0 ? ` · desconto −${formatBRL(editorTotals.discount)}` : ''}
                      {' · '}<strong>Total {formatBRL(editorTotals.total)}</strong>
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="row">
                <label>{kind === 'contrato' ? 'Início da vigência' : 'Emissão'}
                  <DateControl ariaLabel={kind === 'contrato' ? 'Início da vigência' : 'Data de emissão'}
                    value={editor.startDate} onChange={(v) => patchEditor({ startDate: v })} />
                </label>
                <label>{kind === 'contrato' ? 'Fim da vigência' : 'Validade da proposta'}
                  <DateControl ariaLabel={kind === 'contrato' ? 'Fim da vigência' : 'Validade da proposta'}
                    value={editor.endDate} onChange={(v) => patchEditor({ endDate: v })} />
                </label>
              </div>
              <label>Condições de pagamento
                <input value={editor.paymentTerms}
                  onChange={(e) => patchEditor({ paymentTerms: e.target.value })}
                  placeholder="Ex.: 50% na assinatura e 50% em 30 dias, via Pix" />
              </label>
              <label>{kind === 'contrato' ? 'Cláusulas / termos' : 'Condições / termos'}
                <textarea rows={5} value={editor.clauses}
                  onChange={(e) => patchEditor({ clauses: e.target.value })}
                  placeholder="Texto que sai na folha. Variáveis como {{cliente}} e {{total}} são preenchidas sozinhas." />
              </label>
              <label>Observações internas (não imprimem)
                <textarea rows={2} value={editor.internalNotes}
                  onChange={(e) => patchEditor({ internalNotes: e.target.value })}
                  placeholder="Só pra você — não sai na folha nem no compartilhamento." />
              </label>
              {editorError ? <p className="error" role="alert">{editorError}</p> : null}
              <div className="modal-actions">
                <button type="button" className="button ghost" disabled={busy || savingPdf === 'editor'}
                  onClick={() => savePdf(editor)}>
                  <Icon name="download" size={15} /> {savingPdf === 'editor' ? 'Gerando…' : 'Salvar PDF'}
                </button>
                <span className="spacer" />
                <button type="button" className="button ghost" onClick={() => setEditor(null)}>Cancelar</button>
                <button type="submit" className="button" disabled={busy}>
                  {busy ? 'Salvando…' : editor.id ? 'Salvar alterações' : `Criar ${label.toLowerCase()}`}
                </button>
              </div>
            </form>
            <div className="doc-preview-wrap">
              <p className="eyebrow">Preview da folha A4</p>
              <div className="doc-preview-scroll">
                <SheetPreview>
                  <DocumentSheet doc={editor} client={editorClient} template={template} />
                </SheetPreview>
              </div>
            </div>
          </div>
        </DocModal>
      ) : null}

      {/* ---------- modelo do documento ---------- */}
      {templateOpen ? (
        <DocModal
          title={`Modelo do documento — ${plural}`}
          subtitle="Personalização praticamente automática: fonte, logo, cor e textos valem pra todos os documentos deste tipo. Salva como padrão."
          onClose={() => setTemplateOpen(false)}>
          <div className="doc-editor-grid">
            <form className="form" onSubmit={async (e) => {
              e.preventDefault();
              if (await onSaveTemplate(templateDraft)) setTemplateOpen(false);
            }}>
              <div className="row">
                <label>Fonte da folha
                  <SelectControl ariaLabel="Fonte da folha" value={templateDraft.font}
                    onChange={(v) => patchTemplate({ font: v })}
                    options={DOC_FONTS.map((f) => ({ value: f.value, label: f.label }))} />
                </label>
                <label style={{ flex: '0 0 160px' }}>Cor de destaque
                  <ColorControl ariaLabel="Cor de destaque" value={templateDraft.accentColor}
                    onChange={(v) => patchTemplate({ accentColor: v })} />
                </label>
              </div>
              <div className="row">
                <label>Posição da logo
                  <SelectControl ariaLabel="Posição da logo" value={templateDraft.logoPosition}
                    onChange={(v) => patchTemplate({ logoPosition: v as DocumentTemplate['logoPosition'] })}
                    options={[
                      { value: 'esquerda', label: 'Esquerda' },
                      { value: 'centro', label: 'Centro' },
                      { value: 'direita', label: 'Direita' },
                    ]} />
                </label>
                <label>Tamanho da logo
                  <SelectControl ariaLabel="Tamanho da logo" value={templateDraft.logoSize}
                    onChange={(v) => patchTemplate({ logoSize: v as DocumentTemplate['logoSize'] })}
                    options={[
                      { value: 'pequena', label: 'Pequena' },
                      { value: 'media', label: 'Média' },
                      { value: 'grande', label: 'Grande' },
                    ]} />
                </label>
              </div>
              <div className="row">
                <label>Nome do emissor
                  <input value={templateDraft.issuerName}
                    onChange={(e) => patchTemplate({ issuerName: e.target.value })}
                    placeholder="Kaules Marketing" />
                </label>
                <label>Contato do emissor
                  <input value={templateDraft.issuerContact}
                    onChange={(e) => patchTemplate({ issuerContact: e.target.value })}
                    placeholder="WhatsApp · e-mail · cidade/UF" />
                </label>
              </div>
              <label>Texto do cabeçalho (opcional)
                <input value={templateDraft.headerText}
                  onChange={(e) => patchTemplate({ headerText: e.target.value })}
                  placeholder="Ex.: Social media & trade marketing" />
              </label>
              <label>Texto do rodapé (opcional)
                <input value={templateDraft.footerText}
                  onChange={(e) => patchTemplate({ footerText: e.target.value })}
                  placeholder="Ex.: Documento gerado pelo Ecossistema Social Media" />
              </label>
              <label>Condições de pagamento padrão (novos documentos)
                <input value={templateDraft.defaultPaymentTerms}
                  onChange={(e) => patchTemplate({ defaultPaymentTerms: e.target.value })}
                  placeholder="Ex.: Pix mensal, vencimento dia 10" />
              </label>
              <label>{kind === 'contrato' ? 'Cláusulas padrão (novos contratos)' : 'Condições padrão (novos orçamentos)'}
                <textarea rows={4} value={templateDraft.defaultClauses}
                  onChange={(e) => patchTemplate({ defaultClauses: e.target.value })} />
              </label>
              <label>Texto-modelo (cole seu modelo aqui quando tiver)
                <textarea rows={6} value={templateDraft.modelText}
                  onChange={(e) => patchTemplate({ modelText: e.target.value })}
                  placeholder={'Ex.: Eu, {{emissor}}, firmo com {{cliente}} o valor de {{total}}, válido até {{validade}}…'} />
              </label>
              <p className="muted small" style={{ margin: 0 }}>
                Variáveis preenchidas automaticamente no PDF:{' '}
                {DOC_VARIABLES.map((v) => <code key={v} className="doc-var">{v}</code>)}
              </p>
              <div className="modal-actions">
                <span className="spacer" />
                <button type="button" className="button ghost" onClick={() => setTemplateOpen(false)}>Cancelar</button>
                <button type="submit" className="button" disabled={busy}>
                  {busy ? 'Salvando…' : 'Salvar como padrão'}
                </button>
              </div>
            </form>
            <div className="doc-preview-wrap">
              <p className="eyebrow">Preview ao vivo{documents.length ? '' : ' (exemplo)'}</p>
              <div className="doc-preview-scroll">
                <SheetPreview>
                  <DocumentSheet doc={templatePreviewDoc}
                    client={clientById(templatePreviewDoc.clientId)} template={templateDraft} />
                </SheetPreview>
              </div>
            </div>
          </div>
        </DocModal>
      ) : null}

    </section>
  );
}
