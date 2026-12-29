'use client';

/* Planejamentos destrinchados — dentro da seção Planejamento existente
 * (sem menu novo). Lista respeitando o Cliente em foco, importador com
 * prévia editável, destrinche completo (visão geral, semanas, conteúdos,
 * captação, calendário consolidado), geração de posts em Revisão Interna
 * e atalho para Dia de Captação. Persistência em assets via gestor. */

import { useEffect, useMemo, useState } from 'react';
import Icon from './icons';
import { SelectControl } from './controls';
import { parseClientMeta, postStatusLabel, type Client, type Post } from '@/types/domain';
import {
  PLANNING_FORMATS, PLANNING_MONTH_NAMES, PLANNING_STATUS_COLOR, PLANNING_STATUS_LABEL,
  itemBrief, parsePlanningText, planningCounts, planningMarkdown, planningTitle,
  weekSummary, type PlanningDoc, type PlanningItem, type PlanningItemStatus,
} from '@/lib/plannings';
import { bigJanuary2027Planning } from '@/lib/planningSeedBig';

type SubView = 'geral' | 'semanas' | 'conteudos' | 'captacao' | 'calendario';

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}
function clientOption(c: Client) {
  return {
    value: c.id, label: c.name, color: c.color, hint: c.handle ?? undefined,
    logoUrl: parseClientMeta(c.notes).logoUrl,
    logoBg: parseClientMeta(c.notes).logoBg, avatarText: initials(c.name),
  };
}
function formatBadge(item: PlanningItem) {
  const color = item.kind === 'reel' ? '#db2777'
    : item.kind === 'stories' ? '#0ea5e9'
      : item.kind === 'execucao' ? '#d97706' : '#6c5cff';
  return (
    <span className="badge" style={{ background: `${color}22`, color }}>
      <i />{item.format}
    </span>
  );
}
function statusBadge(status: PlanningItemStatus) {
  const color = PLANNING_STATUS_COLOR[status];
  return (
    <span className="badge" style={{ background: `${color}22`, color }}>
      <i />{PLANNING_STATUS_LABEL[status]}
    </span>
  );
}

export interface PlanningsProps {
  clients: Client[];
  focusClient: Client | null;
  plannings: PlanningDoc[];
  posts: Post[];
  busy: boolean;
  /** Já existe o exemplo da Big semeado (não oferece importar de novo). */
  hasBigSeed: boolean;
  notify: (text: string) => void;
  fail: (text: string) => void;
  copyText: (text: string, ok: string) => void;
  onSave: (planning: PlanningDoc) => Promise<boolean>;
  onDelete: (planning: PlanningDoc) => void;
  onGenerate: (planning: PlanningDoc, itemIds: string[]) => Promise<boolean>;
  /** Associa/troca o cliente de um planejamento já salvo. */
  onChangeClient: (planning: PlanningDoc, clientId: string) => Promise<boolean>;
  /** Joga um item destrinchado como post: abre o editor preenchido. */
  onThrowAsPost: (planning: PlanningDoc, item: PlanningItem) => void;
  onOpenPost: (post: Post) => void;
  onCreateCapture: (planning: PlanningDoc, item: PlanningItem) => void;
  /** Busca global: abre direto neste planejamento/item. */
  openTarget?: { id: string; itemId?: string; nonce: number } | null;
}

export default function PlanningsSection(props: PlanningsProps) {
  const {
    clients, focusClient, plannings, posts, busy, hasBigSeed,
    notify, fail, copyText, onSave, onDelete, onGenerate, onChangeClient,
    onThrowAsPost, onOpenPost, onCreateCapture, openTarget,
  } = props;
  const [openId, setOpenId] = useState<string | null>(null);
  const [subView, setSubView] = useState<SubView>('geral');
  const [importOpen, setImportOpen] = useState(false);
  const [preview, setPreview] = useState<PlanningDoc | null>(null);
  const [detailItemId, setDetailItemId] = useState<string | null>(null);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PlanningDoc | null>(null);
  const [pendingClient, setPendingClient] = useState<
    { planning: PlanningDoc; clientId: string } | null>(null);
  const [pendingThrow, setPendingThrow] = useState<
    { planning: PlanningDoc; item: PlanningItem } | null>(null);
  const [weekFilter, setWeekFilter] = useState('todas');
  const [formatFilter, setFormatFilter] = useState('todos');
  const [statusFilter, setStatusFilter] = useState('todos');
  const [search, setSearch] = useState('');
  const [openWeeks, setOpenWeeks] = useState<number[]>([1]);

  const clientById = (id: string) => clients.find((c) => c.id === id);
  const planning = plannings.find((p) => p.id === openId) ?? null;
  const detailItem = planning?.items.find((i) => i.id === detailItemId) ?? null;

  /* Se o planejamento aberto sair do recorte (troca de foco), volta à lista. */
  useEffect(() => {
    if (openId && !plannings.some((p) => p.id === openId)) {
      setOpenId(null); setDetailItemId(null);
    }
  }, [openId, plannings]);

  useEffect(() => {
    if (!openTarget) return;
    const target = plannings.find((planning) => planning.id === openTarget.id);
    if (target) {
      openPlanning(target);
      if (openTarget.itemId) setDetailItemId(openTarget.itemId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openTarget?.nonce]);

  function openPlanning(next: PlanningDoc) {
    setOpenId(next.id ?? null);
    setSubView('geral');
    setWeekFilter('todas'); setFormatFilter('todos'); setStatusFilter('todos');
    setSearch(''); setOpenWeeks(next.weeks.slice(0, 1).map((w) => w.number));
  }

  async function duplicate(source: PlanningDoc) {
    const copy: PlanningDoc = {
      ...structuredClone(source),
      id: undefined, seedKey: undefined, updatedAt: undefined,
      theme: source.theme ? `${source.theme} (cópia)` : 'Cópia',
      items: source.items.map((item) => ({
        ...structuredClone(item), generatedPostId: null, generatedScriptId: null,
      })),
    };
    if (await onSave(copy)) notify('Planejamento duplicado (sem vínculo com posts já gerados).');
  }

  const generatedCount = (doc: PlanningDoc) => doc.items.filter(
    (item) => item.generatedPostId && posts.some((post) => post.id === item.generatedPostId),
  ).length;

  /* Associar/trocar cliente: salva na hora; se já há posts gerados,
     confirma antes avisando que eles ficam no cliente antigo. */
  function requestClientChange(doc: PlanningDoc, clientId: string) {
    if (!clientId || clientId === doc.clientId) return;
    if (generatedCount(doc) > 0) { setPendingClient({ planning: doc, clientId }); return; }
    void onChangeClient(doc, clientId);
  }

  /* Jogar como post: slot a detalhar confirma antes; o post só nasce
     ao salvar no editor (fechar sem salvar não deixa fantasma). */
  function requestThrow(doc: PlanningDoc, item: PlanningItem) {
    if (item.pendingDetail) { setPendingThrow({ planning: doc, item }); return; }
    setDetailItemId(null);
    onThrowAsPost(doc, item);
  }

  const clientChangeModal = pendingClient ? (
    <ModalShell title="Trocar o cliente deste planejamento?"
      subtitle={planningTitle(pendingClient.planning)}
      onClose={() => setPendingClient(null)}>
      <p className="muted" style={{ marginTop: 0 }}>
        O planejamento passa de <strong>{clientById(pendingClient.planning.clientId)?.name ?? 'cliente atual'}</strong> para{' '}
        <strong>{clientById(pendingClient.clientId)?.name ?? 'novo cliente'}</strong>.
      </p>
      <p className="notice" role="status">
        ⚠️ {generatedCount(pendingClient.planning)} post(s) já gerado(s) deste planejamento
        continuam no cliente antigo — nada é movido nem apagado.
        Só os próximos conteúdos gerados/jogados nascem no novo cliente.
      </p>
      <div className="modal-actions">
        <span className="spacer" />
        <button type="button" className="button ghost" onClick={() => setPendingClient(null)}>
          Cancelar
        </button>
        <button type="button" className="button" disabled={busy}
          onClick={async () => {
            const target = pendingClient;
            setPendingClient(null);
            await onChangeClient(target.planning, target.clientId);
          }}>
          <Icon name="check" size={15} /> Associar a {clientById(pendingClient.clientId)?.name ?? 'novo cliente'}
        </button>
      </div>
    </ModalShell>
  ) : null;

  const throwConfirmModal = pendingThrow ? (
    <ModalShell title="Jogar slot a detalhar como post?"
      subtitle={`${pendingThrow.item.code ? `${pendingThrow.item.code} · ` : ''}${pendingThrow.item.title}`}
      onClose={() => setPendingThrow(null)}>
      <p className="notice" role="status" style={{ marginTop: 0 }}>
        ⚠️ Este item está <strong>a detalhar</strong>: o planejamento só previa o volume
        (Stories de execução), sem tema definido. O editor abre preenchido com esse aviso
        no brief para você completar data, status e o resto — o post só é criado ao salvar.
      </p>
      <div className="modal-actions">
        <span className="spacer" />
        <button type="button" className="button ghost" onClick={() => setPendingThrow(null)}>
          Cancelar
        </button>
        <button type="button" className="button" disabled={busy}
          onClick={() => {
            const target = pendingThrow;
            setPendingThrow(null);
            setDetailItemId(null);
            onThrowAsPost(target.planning, target.item);
          }}>
          <Icon name="zap" size={15} /> Jogar como post mesmo assim
        </button>
      </div>
    </ModalShell>
  ) : null;

  function downloadMarkdown(doc: PlanningDoc) {
    const blob = new Blob([planningMarkdown(doc, clientById(doc.clientId)?.name)],
      { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `planejamento-${(doc.monthLabel || 'destrinchado').toLowerCase().replace(/[^a-z0-9]+/gi, '-')}.md`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Destrinche baixado em .md.');
  }

  const header = (
    <div className="planning-destrinche-head">
      <div>
        <h2>Planejamentos destrinchados</h2>
        <p className="muted small" style={{ margin: '4px 0 0' }}>
          {focusClient
            ? `Planejamentos de ${focusClient.name}: cole o texto bruto e o sistema quebra em semanas, conteúdos, roteiros e prioridades.`
            : 'Todos os clientes: cole o texto bruto de um planejamento e o sistema quebra em semanas, conteúdos, roteiros e prioridades.'}
        </p>
      </div>
      <button type="button" className="button" disabled={busy || clients.length === 0}
        onClick={() => { setPreview(null); setImportOpen(true); }}>
        <Icon name="sparkles" size={16} /> Destrinchar planejamento
      </button>
    </div>
  );

  if (!planning) {
    return (
      <div className="planning-destrinche reveal">
        {header}
        {plannings.length === 0 ? (
          <div className="empty">
            <span className="big"><Icon name="sparkles" size={34} /></span>
            <h2>Nenhum planejamento destrinchado {focusClient ? `para ${focusClient.name}` : 'ainda'}</h2>
            <p>Cole o planejamento editorial em texto bruto e ele vira semanas, conteúdos,
              roteiros cena a cena, Stories, prioridades de captação e calendário consolidado —
              sem inventar data nem tema.</p>
            <span className="row" style={{ marginTop: 16, justifyContent: 'center' }}>
              <button type="button" className="button" disabled={busy || clients.length === 0}
                onClick={() => { setPreview(null); setImportOpen(true); }}>
                <Icon name="sparkles" size={16} /> Destrinchar o primeiro
              </button>
              {!hasBigSeed && clients.length > 0 ? (
                <button type="button" className="button ghost" disabled={busy}
                  onClick={() => {
                    setPreview(bigJanuary2027Planning(focusClient?.id ?? clients[0].id));
                    setImportOpen(true);
                  }}>
                  Ver exemplo: Big, janeiro/2027
                </button>
              ) : null}
            </span>
          </div>
        ) : (
          <div className="grid two">
            {plannings.map((doc) => {
              const counts = planningCounts(doc.items);
              const client = clientById(doc.clientId);
              const openAlerts = doc.alerts.filter((a) => !a.resolved).length;
              return (
                <article key={doc.id} className="card planning-card">
                  <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div className="grow">
                      <span className="eyebrow">{client?.name ?? 'Cliente'}</span>
                      <h3 style={{ fontSize: 17, marginTop: 4 }}>{planningTitle(doc)}</h3>
                      {doc.pillar ? <small>Pilar: {doc.pillar}</small> : null}
                    </div>
                    {openAlerts ? <span className="badge amber"><i />{openAlerts} alerta(s)</span> : null}
                  </div>
                  <div className="chips" style={{ marginTop: 12 }}>
                    <span className="badge">{doc.weeks.length} semana(s)</span>
                    <span className="badge">{counts.feed} feed</span>
                    <span className="badge">{counts.reels} Reels</span>
                    <span className="badge">{counts.stories} Stories</span>
                    {counts.execucao ? <span className="badge amber"><i />{counts.execucao} a detalhar</span> : null}
                    {counts.gerados ? <span className="badge green"><i />{counts.gerados} post(s) gerado(s)</span> : null}
                  </div>
                  <label className="planning-client-field">
                    Cliente associado
                    <SelectControl ariaLabel={`Cliente associado de ${planningTitle(doc)}`}
                      panelMinWidth={320} value={doc.clientId}
                      onChange={(value) => requestClientChange(doc, value)}
                      options={clients.map(clientOption)} />
                  </label>
                  <div className="row" style={{ marginTop: 14 }}>
                    <button type="button" className="button small" onClick={() => openPlanning(doc)}>
                      Abrir destrinche
                    </button>
                    <button type="button" className="button ghost small" disabled={busy}
                      onClick={() => void duplicate(doc)}>
                      <Icon name="copy" size={14} /> Duplicar
                    </button>
                    <button type="button" className="button danger small" disabled={busy}
                      onClick={() => setDeleteTarget(doc)}>
                      <Icon name="trash" size={14} /> Excluir
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
        {importOpen ? (
          <ImportModal
            clients={clients} focusClient={focusClient} busy={busy}
            hasBigSeed={hasBigSeed} initialPreview={preview}
            onClose={() => { setImportOpen(false); setPreview(null); }}
            onSave={async (doc) => {
              const ok = await onSave(doc);
              if (ok) { setImportOpen(false); setPreview(null); notify('Planejamento destrinchado e salvo.'); }
              return ok;
            }}
          />
        ) : null}
        {clientChangeModal}
        {throwConfirmModal}
        {deleteTarget ? (
          <ConfirmModal
            title="Excluir planejamento destrinchado?"
            body={`“${planningTitle(deleteTarget)}” de ${clientById(deleteTarget.clientId)?.name ?? 'cliente'} sai daqui. Posts já gerados no Planejamento NÃO são apagados.`}
            confirmLabel="Excluir planejamento"
            onCancel={() => setDeleteTarget(null)}
            onConfirm={() => { onDelete(deleteTarget); setDeleteTarget(null); }}
          />
        ) : null}
      </div>
    );
  }

  const counts = planningCounts(planning.items);
  const client = clientById(planning.clientId);
  const generatedPost = (item: PlanningItem) =>
    item.generatedPostId ? posts.find((p) => p.id === item.generatedPostId) ?? null : null;

  const filteredItems = planning.items.filter((item) => {
    if (weekFilter !== 'todas' && item.weekNumber !== Number(weekFilter)) return false;
    if (formatFilter !== 'todos' && item.format !== formatFilter) return false;
    if (statusFilter !== 'todos' && item.status !== statusFilter) return false;
    if (search && !`${item.code} ${item.title} ${item.approach} ${item.format}`
      .toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const itemRow = (item: PlanningItem) => {
    const post = generatedPost(item);
    return (
      <div key={item.id} className="planning-item-row">
        <button type="button" className="planning-item-main"
          onClick={() => setDetailItemId(item.id)}>
          <span className="grow">
            <strong>{item.code ? `${item.code} · ` : ''}{item.title}</strong>
            <small>Semana {item.weekNumber}
              {item.priorityRank ? ` · prioridade de captação #${item.priorityRank}` : ''}
              {item.pendingDetail ? ' · a detalhar' : ''}
              {post ? ` · post já criado (${postStatusLabel(post.status)})` : ''}</small>
          </span>
          {formatBadge(item)}
          {statusBadge(item.status)}
        </button>
        {post ? (
          <button type="button" className="button ghost small" onClick={() => onOpenPost(post)}>
            Abrir post
          </button>
        ) : (
          <button type="button" className="button small planning-throw" disabled={busy}
            onClick={() => requestThrow(planning, item)}>
            <Icon name="zap" size={14} /> Jogar como post
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="planning-destrinche reveal">
      <div className="planning-destrinche-head">
        <div className="grow">
          <button type="button" className="link-action violet" onClick={() => setOpenId(null)}>
            ‹ Todos os planejamentos destrinchados
          </button>
          <h2 style={{ marginTop: 6 }}>{planningTitle(planning)}</h2>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            {client?.name ?? 'Cliente'}{planning.pillar ? ` · Pilar: ${planning.pillar}` : ''}
          </p>
        </div>
        <div className="row">
          <button type="button" className="button ghost small" disabled={busy}
            onClick={() => downloadMarkdown(planning)}>
            <Icon name="fileText" size={15} /> Baixar .md
          </button>
          <button type="button" className="button small" disabled={busy}
            onClick={() => setGenerateOpen(true)}>
            <Icon name="zap" size={15} /> Gerar conteúdos
          </button>
        </div>
      </div>

      <div className="chips planning-counts" aria-label="Contagens do planejamento">
        <span className="badge">{counts.total} conteúdos</span>
        <span className="badge">{counts.estatico} estático(s)</span>
        <span className="badge">{counts.miniCarrossel} mini carrossel(éis)</span>
        <span className="badge">{counts.carrossel} carrossel(éis)</span>
        <span className="badge">{counts.reels} Reels</span>
        <span className="badge">{counts.stories} Stories</span>
        {counts.execucao ? <span className="badge amber"><i />{counts.execucao} execução a detalhar</span> : null}
        <span className="badge green"><i />{counts.gerados} post(s) gerado(s)</span>
      </div>

      <section className="card planning-client-assoc">
        <label className="planning-client-field">
          Cliente associado
          <SelectControl ariaLabel="Cliente associado do planejamento"
            panelMinWidth={340} value={planning.clientId}
            onChange={(value) => requestClientChange(planning, value)}
            options={clients.map(clientOption)} />
        </label>
        <p className="muted small" style={{ margin: 0 }}>
          Trocar aqui associa o planejamento a outro cliente na hora.
          {generatedCount(planning) > 0
            ? ` ${generatedCount(planning)} post(s) já gerado(s) continuam no cliente atual; só os próximos nascem no novo.`
            : ' Os conteúdos gerados/jogados a partir dele nascem neste cliente.'}
          {focusClient && focusClient.id === planning.clientId
            ? ' Se trocar para outro cliente, ele sai do Cliente em foco atual.'
            : ''}
        </p>
      </section>

      <div className="segmented planning-subnav" role="tablist" aria-label="Visões do destrinche">
        {([
          ['geral', 'Visão geral'], ['semanas', 'Semanas'], ['conteudos', 'Conteúdos'],
          ['captacao', 'Captação'], ['calendario', 'Calendário consolidado'],
        ] as Array<[SubView, string]>).map(([value, label]) => (
          <button key={value} type="button" role="tab" aria-selected={subView === value}
            className={subView === value ? 'active' : ''} onClick={() => setSubView(value)}>
            {label}
          </button>
        ))}
      </div>

      {subView === 'geral' ? (
        <Overview
          key={`${planning.id}-${planning.updatedAt ?? ''}`}
          planning={planning} busy={busy}
          onSave={onSave}
          onToggleAlert={async (alertId) => {
            const next = structuredClone(planning);
            const alert = next.alerts.find((a) => a.id === alertId);
            if (alert) alert.resolved = !alert.resolved;
            await onSave(next);
          }}
        />
      ) : null}

      {subView === 'semanas' ? (
        <div className="grid" style={{ gap: 12 }}>
          {planning.weeks.map((week) => {
            const open = openWeeks.includes(week.number);
            const items = planning.items.filter((i) => i.weekNumber === week.number);
            return (
              <section key={week.id} className="card planning-week">
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <button type="button" className="planning-week-toggle" aria-expanded={open}
                    onClick={() => setOpenWeeks(open
                      ? openWeeks.filter((n) => n !== week.number)
                      : [...openWeeks, week.number])}>
                    <span className="grow">
                      <strong>Semana {week.number} — {week.title}</strong>
                      <small>{week.periodLabel || 'período não informado'} · {items.length} conteúdo(s)</small>
                    </span>
                    <Icon name="chevron" size={18} />
                  </button>
                  <button type="button" className="button ghost small"
                    onClick={() => copyText(
                      weekSummary(planning, week, client?.name),
                      `Resumo da Semana ${week.number} copiado!`)}>
                    <Icon name="copy" size={14} /> Copiar resumo
                  </button>
                </div>
                {open ? (
                  <div className="planning-week-body reveal">
                    {week.objective ? <p className="muted" style={{ margin: '10px 0' }}><strong>Objetivo:</strong> {week.objective}</p> : null}
                    <div className="grid" style={{ gap: 8 }}>{items.map(itemRow)}</div>
                  </div>
                ) : null}
              </section>
            );
          })}
        </div>
      ) : null}

      {subView === 'conteudos' ? (
        <div className="grid" style={{ gap: 12 }}>
          <div className="planning-filters">
            <label>Semana<SelectControl ariaLabel="Filtrar por semana" value={weekFilter}
              onChange={setWeekFilter}
              options={[{ value: 'todas', label: 'Todas' },
                ...planning.weeks.map((w) => ({ value: String(w.number), label: `Semana ${w.number}` }))]} /></label>
            <label>Formato<SelectControl ariaLabel="Filtrar por formato" value={formatFilter}
              onChange={setFormatFilter}
              options={[{ value: 'todos', label: 'Todos' },
                ...PLANNING_FORMATS.map((f) => ({ value: f, label: f }))]} /></label>
            <label>Status<SelectControl ariaLabel="Filtrar por status" value={statusFilter}
              onChange={setStatusFilter}
              options={[{ value: 'todos', label: 'Todos' },
                ...(Object.keys(PLANNING_STATUS_LABEL) as PlanningItemStatus[])
                  .map((s) => ({ value: s, label: PLANNING_STATUS_LABEL[s], color: PLANNING_STATUS_COLOR[s] }))]} /></label>
            <label>Buscar<input value={search} onChange={(e) => setSearch(e.target.value)}
              placeholder="Título, abordagem…" /></label>
          </div>
          <p className="muted small" style={{ margin: 0 }}>
            Mostrando {filteredItems.length} de {planning.items.length} conteúdo(s).
          </p>
          {filteredItems.length
            ? <div className="grid" style={{ gap: 8 }}>{filteredItems.map(itemRow)}</div>
            : <div className="empty"><h2>Nada neste recorte</h2>
              <p>Limpe os filtros para ver todos os conteúdos do destrinche.</p></div>}
        </div>
      ) : null}

      {subView === 'captacao' ? (
        <div className="grid" style={{ gap: 12 }}>
          <p className="muted" style={{ margin: 0 }}>
            Reels na ordem de prioridade estratégica do planejamento. Criar a captação
            abre o modal de Dia de Captação pré-preenchido — a data quem escolhe é você.
          </p>
          {planning.items.filter((i) => i.kind === 'reel')
            .sort((a, b) => (a.priorityRank ?? 99) - (b.priorityRank ?? 99))
            .map((item) => (
              <article key={item.id} className="card planning-capture-card">
                <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div className="grow">
                    <span className="eyebrow">
                      {item.priorityRank ? `Prioridade ${item.priorityRank} · ` : ''}Semana {item.weekNumber}
                    </span>
                    <h3 style={{ fontSize: 16, marginTop: 4 }}>{item.code} — {item.title}</h3>
                    {item.priorityLabel ? <small>{item.priorityLabel}</small> : null}
                    {item.substitutable ? <small>Substituível? {item.substitutable}</small> : null}
                  </div>
                  {statusBadge(item.status)}
                </div>
                {item.captureNotes ? <p className="muted" style={{ margin: '10px 0 0' }}>
                  <strong>Captação:</strong> {item.captureNotes}</p> : null}
                {item.scenes.length ? (
                  <ol className="planning-scenes">
                    {item.scenes.map((scene, i) => (
                      <li key={i}><strong>{scene.label}:</strong> {scene.content}</li>
                    ))}
                  </ol>
                ) : null}
                <div className="row" style={{ marginTop: 12 }}>
                  <button type="button" className="button capture-button small" disabled={busy}
                    onClick={() => onCreateCapture(planning, item)}>
                    <Icon name="camera" size={15} /> Criar Dia de Captação
                  </button>
                  <button type="button" className="button ghost small"
                    onClick={() => setDetailItemId(item.id)}>Abrir detalhe</button>
                  {generatedPost(item) ? (
                    <button type="button" className="button ghost small"
                      onClick={() => onOpenPost(generatedPost(item) as Post)}>Abrir post</button>
                  ) : (
                    <button type="button" className="button small planning-throw" disabled={busy}
                      onClick={() => requestThrow(planning, item)}>
                      <Icon name="zap" size={14} /> Jogar como post
                    </button>
                  )}
                </div>
              </article>
            ))}
        </div>
      ) : null}

      {subView === 'calendario' ? (
        <div className="grid" style={{ gap: 12 }}>
          <p className="muted" style={{ margin: 0 }}>
            Visão consolidada por semana, sem datas de publicação inventadas —
            a data de cada post você define no Planejamento quando gerar os conteúdos.
          </p>
          {planning.weeks.map((week) => {
            const items = planning.items.filter((i) => i.weekNumber === week.number);
            const postsFeed = items.filter((i) => i.kind === 'post');
            const reel = items.find((i) => i.kind === 'reel');
            const stories = items.filter((i) => i.kind === 'stories' || i.kind === 'execucao');
            const cell = (label: string, item?: PlanningItem) => (
              <div className="planning-cal-cell" key={label + (item?.id ?? '')}>
                <span className="eyebrow">{label}</span>
                {item ? (
                  <button type="button" className="planning-cal-item"
                    onClick={() => setDetailItemId(item.id)}>
                    <strong>{item.title}</strong>
                    <small>{item.format}{item.pendingDetail ? ' · a detalhar' : ''}</small>
                  </button>
                ) : <p className="muted small" style={{ margin: '6px 0 0' }}>—</p>}
              </div>
            );
            return (
              <section key={week.id} className="card">
                <h3>Semana {week.number} — {week.title}
                  {week.periodLabel ? <span className="muted"> · {week.periodLabel}</span> : null}</h3>
                <div className="planning-cal-grid">
                  {cell('Post 1', postsFeed[0])}
                  {cell('Post 2', postsFeed[1])}
                  {cell('Reel', reel)}
                  <div className="planning-cal-cell">
                    <span className="eyebrow">Stories</span>
                    {stories.map((item) => (
                      <button key={item.id} type="button" className="planning-cal-item"
                        onClick={() => setDetailItemId(item.id)}>
                        <strong>{item.title}</strong>
                        <small>{item.code}{item.pendingDetail ? ' · a detalhar' : ''}</small>
                      </button>
                    ))}
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      ) : null}

      {detailItem ? (
        <ItemDetail
          key={`${detailItem.id}-${planning.updatedAt ?? ''}`}
          planning={planning} item={detailItem} busy={busy}
          generatedPost={generatedPost(detailItem)}
          clientName={client?.name}
          onClose={() => setDetailItemId(null)}
          copyText={copyText}
          onOpenPost={onOpenPost}
          onCreateCapture={() => onCreateCapture(planning, detailItem)}
          onThrowAsPost={() => requestThrow(planning, detailItem)}
          onSave={async (nextItem) => {
            const next = structuredClone(planning);
            next.items = next.items.map((i) => (i.id === nextItem.id ? nextItem : i));
            const ok = await onSave(next);
            if (ok) { setDetailItemId(null); notify('Conteúdo do destrinche atualizado.'); }
            return ok;
          }}
        />
      ) : null}

      {clientChangeModal}
      {throwConfirmModal}
      {generateOpen ? (
        <GenerateModal
          planning={planning} posts={posts} busy={busy}
          onClose={() => setGenerateOpen(false)}
          onOpenPost={onOpenPost}
          onConfirm={async (itemIds) => {
            const ok = await onGenerate(planning, itemIds);
            if (ok) setGenerateOpen(false);
            return ok;
          }}
        />
      ) : null}
    </div>
  );
}

function ModalShell({ title, subtitle, onClose, children }: {
  title: string; subtitle?: string; onClose: () => void; children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-back" role="dialog" aria-modal="true" aria-label={title}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal wide reveal">
        <div className="modal-scroll">
          <div className="modal-head">
            <div><h2>{title}</h2>{subtitle ? <p>{subtitle}</p> : null}</div>
            <button type="button" className="icon-btn plain modal-close"
              onClick={onClose} aria-label="Fechar"><Icon name="x" size={20} /></button>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}

function ConfirmModal({ title, body, confirmLabel, onCancel, onConfirm }: {
  title: string; body: string; confirmLabel: string;
  onCancel: () => void; onConfirm: () => void;
}) {
  return (
    <ModalShell title={title} onClose={onCancel}>
      <p className="muted" style={{ marginTop: 0 }}>{body}</p>
      <div className="modal-actions">
        <span className="spacer" />
        <button type="button" className="button ghost" onClick={onCancel}>Cancelar</button>
        <button type="button" className="button danger-solid" onClick={onConfirm}>
          <Icon name="trash" size={15} /> {confirmLabel}
        </button>
      </div>
    </ModalShell>
  );
}

function Overview({ planning, busy, onSave, onToggleAlert }: {
  planning: PlanningDoc; busy: boolean;
  onSave: (planning: PlanningDoc) => Promise<boolean>;
  onToggleAlert: (alertId: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState(planning);
  const [editing, setEditing] = useState(false);
  const volume = planning.declaredVolume as Record<string, unknown>;
  const volumeRows = [
    ['Publicações de feed', volume.feed, volume.feedNote],
    ['Reels', volume.reels, volume.reelsNote],
    ['Sequências de Stories', volume.stories, volume.storiesNote],
    ['Stories de execução', volume.execution, volume.executionNote],
  ].filter(([, value]) => typeof value === 'number') as Array<[string, number, unknown]>;
  const set = (patch: Partial<PlanningDoc>) => setDraft((d) => ({ ...d, ...patch }));

  return (
    <div className="grid" style={{ gap: 12 }}>
      {planning.alerts.length ? (
        <section className="card planning-alerts">
          <h3>Alertas de coerência</h3>
          <div className="grid" style={{ gap: 10, marginTop: 10 }}>
            {planning.alerts.map((alert) => (
              <div key={alert.id} className={`planning-alert ${alert.severity}${alert.resolved ? ' resolved' : ''}`}>
                <div className="grow">
                  <strong>{alert.title}</strong>
                  <p className="muted small" style={{ margin: '4px 0 0' }}>{alert.body}</p>
                </div>
                <button type="button" className="button ghost small" disabled={busy}
                  onClick={() => void onToggleAlert(alert.id)}>
                  {alert.resolved ? 'Reabrir' : 'Marcar resolvido'}
                </button>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h3>Visão geral do mês</h3>
          {!editing ? (
            <button type="button" className="button ghost small" onClick={() => setEditing(true)}>
              <Icon name="pencil" size={14} /> Editar
            </button>
          ) : null}
        </div>
        {!editing ? (
          <div className="grid" style={{ gap: 12, marginTop: 12 }}>
            {planning.generalObjective ? (
              <div><span className="eyebrow">Objetivo geral</span>
                <p style={{ margin: '6px 0 0' }}>{planning.generalObjective}</p></div>
            ) : null}
            {planning.narrative.length ? (
              <div><span className="eyebrow">Linha narrativa</span>
                <ol className="planning-scenes">
                  {planning.narrative.map((step, i) => <li key={i}>{step}</li>)}
                </ol></div>
            ) : null}
            {volumeRows.length ? (
              <div><span className="eyebrow">Volume previsto</span>
                <div className="grid two" style={{ marginTop: 8 }}>
                  {volumeRows.map(([label, value, note]) => (
                    <div key={label} className="planning-volume">
                      <strong>{value}</strong>
                      <span>{label}{typeof note === 'string' && note ? <small>{note}</small> : null}</span>
                    </div>
                  ))}
                </div>
                {typeof volume.distributionNote === 'string' && volume.distributionNote ? (
                  <p className="muted small">{volume.distributionNote}</p>
                ) : null}
              </div>
            ) : null}
            {planning.strategicDirection ? (
              <div><span className="eyebrow">Direcionamento estratégico</span>
                <p className="planning-pre">{planning.strategicDirection}</p></div>
            ) : null}
            {planning.finalRecommendation ? (
              <div><span className="eyebrow">Recomendação</span>
                <p style={{ margin: '6px 0 0' }}>{planning.finalRecommendation}</p></div>
            ) : null}
            {planning.nextBridge ? (
              <div><span className="eyebrow">Ponte para o próximo mês</span>
                <p style={{ margin: '6px 0 0' }}>{planning.nextBridge}</p></div>
            ) : null}
          </div>
        ) : (
          <form className="form" style={{ marginTop: 12 }} onSubmit={async (e) => {
            e.preventDefault();
            if (await onSave(draft)) setEditing(false);
          }}>
            <div className="row">
              <label>Mês/ano<input value={draft.monthLabel}
                onChange={(e) => set({ monthLabel: e.target.value })} /></label>
              <label>Tema<input value={draft.theme}
                onChange={(e) => set({ theme: e.target.value })} /></label>
              <label>Pilar<input value={draft.pillar}
                onChange={(e) => set({ pillar: e.target.value })} /></label>
            </div>
            <label>Objetivo geral<textarea rows={3} value={draft.generalObjective}
              onChange={(e) => set({ generalObjective: e.target.value })} /></label>
            <label>Linha narrativa (um passo por linha)<textarea rows={4}
              value={draft.narrative.join('\n')}
              onChange={(e) => set({ narrative: e.target.value.split('\n') })} /></label>
            <label>Direcionamento estratégico<textarea rows={5} value={draft.strategicDirection}
              onChange={(e) => set({ strategicDirection: e.target.value })} /></label>
            <label>Recomendação<textarea rows={3} value={draft.finalRecommendation}
              onChange={(e) => set({ finalRecommendation: e.target.value })} /></label>
            <label>Ponte para o próximo mês<textarea rows={2} value={draft.nextBridge}
              onChange={(e) => set({ nextBridge: e.target.value })} /></label>
            <div className="modal-actions">
              <span className="spacer" />
              <button type="button" className="button ghost"
                onClick={() => { setDraft(planning); setEditing(false); }}>Cancelar</button>
              <button className="button" disabled={busy}>{busy ? 'Salvando…' : 'Salvar visão geral'}</button>
            </div>
          </form>
        )}
      </section>

      {planning.reviewChunks.length ? (
        <section className="card">
          <h3>Trechos para revisar ({planning.reviewChunks.length})</h3>
          <p className="muted small">
            Partes do texto colado que o destrinche não reconheceu automaticamente.
            Nada foi descartado: aproveite no conteúdo certo ou ignore.
          </p>
          <div className="grid" style={{ gap: 8, marginTop: 10 }}>
            {planning.reviewChunks.map((chunk, i) => (
              <p key={i} className="planning-review-chunk">{chunk}</p>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

function ItemDetail({ planning, item, busy, generatedPost, clientName, onClose,
  copyText, onOpenPost, onCreateCapture, onThrowAsPost, onSave }: {
  planning: PlanningDoc; item: PlanningItem; busy: boolean;
  generatedPost: Post | null; clientName?: string;
  onClose: () => void;
  copyText: (text: string, ok: string) => void;
  onOpenPost: (post: Post) => void;
  onCreateCapture: () => void;
  onThrowAsPost: () => void;
  onSave: (item: PlanningItem) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState(item);
  const set = (patch: Partial<PlanningItem>) => setDraft((d) => ({ ...d, ...patch }));
  const lines = (value: string) => value.split('\n').map((l) => l.trim()).filter(Boolean);
  const sceneText = (scenes: PlanningItem['scenes']) =>
    scenes.map((s) => `${s.label}: ${s.content}`).join('\n');
  const parseScenes = (value: string) => lines(value).map((line) => {
    const idx = line.indexOf(':');
    return idx > 0
      ? { label: line.slice(0, idx).trim(), content: line.slice(idx + 1).trim() }
      : { label: 'Cena', content: line };
  });
  const checkRow = (
    check: { label: string; done: boolean }, onToggle: () => void,
  ) => (
    <button key={check.label} type="button" role="checkbox" aria-checked={check.done}
      className={`link-select-row${check.done ? ' selected' : ''}`} onClick={onToggle}>
      <span className="check-box" aria-hidden="true">
        {check.done ? <Icon name="check" size={15} /> : null}
      </span>
      <span className="grow"><strong>{check.label}</strong></span>
    </button>
  );

  return (
    <ModalShell
      title={`${item.code ? `${item.code} · ` : ''}${item.format} — Semana ${item.weekNumber}`}
      subtitle={item.pendingDetail
        ? 'Slot a detalhar: o planejamento só previa o volume, sem tema inventado.'
        : 'Detalhe editável do conteúdo destrinchado.'}
      onClose={onClose}>
      <form className="form" onSubmit={async (e) => { e.preventDefault(); await onSave(draft); }}>
        <label>Título da arte / tema<input value={draft.title}
          onChange={(e) => set({ title: e.target.value })} /></label>
        <div className="row">
          <label>Formato<SelectControl ariaLabel="Formato" value={draft.format}
            onChange={(value) => set({ format: value })}
            options={PLANNING_FORMATS.map((f) => ({ value: f, label: f }))} /></label>
          <label>Status de produção<SelectControl ariaLabel="Status de produção" value={draft.status}
            onChange={(value) => set({
              status: value as PlanningItemStatus,
              pendingDetail: value === 'a_detalhar',
            })}
            options={(Object.keys(PLANNING_STATUS_LABEL) as PlanningItemStatus[])
              .map((s) => ({ value: s, label: PLANNING_STATUS_LABEL[s], color: PLANNING_STATUS_COLOR[s] }))} /></label>
          <label>Referência citada<input value={draft.reference}
            onChange={(e) => set({ reference: e.target.value })}
            placeholder="Fonte citada no planejamento" /></label>
        </div>
        <label>Abordagem<textarea rows={3} value={draft.approach}
          onChange={(e) => set({ approach: e.target.value })} /></label>
        <label>Pontos para desenvolver (um por linha)<textarea rows={4}
          value={draft.points.join('\n')}
          onChange={(e) => set({ points: lines(e.target.value) })} /></label>
        {draft.slides.length || draft.format.includes('arrossel') ? (
          <label>Estrutura de slides (Slide N: conteúdo)<textarea rows={5}
            value={sceneText(draft.slides)}
            onChange={(e) => set({ slides: parseScenes(e.target.value) })} /></label>
        ) : null}
        {draft.scenes.length || draft.kind === 'reel' ? (
          <label>Roteiro cena a cena (Cena: direcionamento)<textarea rows={6}
            value={sceneText(draft.scenes)}
            onChange={(e) => set({ scenes: parseScenes(e.target.value) })} /></label>
        ) : null}
        {draft.sequence.length || draft.kind === 'stories' || draft.kind === 'execucao' ? (
          <label>Sequência de Stories (um card por linha)<textarea rows={5}
            value={draft.sequence.join('\n')}
            onChange={(e) => set({ sequence: lines(e.target.value) })} /></label>
        ) : null}
        <div className="row">
          <label>Captação<textarea rows={2} value={draft.captureNotes}
            onChange={(e) => set({ captureNotes: e.target.value })} /></label>
          <label>Prioridade<input value={draft.priorityLabel}
            onChange={(e) => set({ priorityLabel: e.target.value })}
            placeholder={draft.priorityRank ? `Prioridade #${draft.priorityRank}` : ''} /></label>
          <label>Substituível?<input value={draft.substitutable}
            onChange={(e) => set({ substitutable: e.target.value })} /></label>
        </div>
        <label>Direcionamento<textarea rows={2} value={draft.direction}
          onChange={(e) => set({ direction: e.target.value })} /></label>
        <label>Observações<textarea rows={2} value={draft.notes}
          onChange={(e) => set({ notes: e.target.value })} /></label>

        <div className="form" style={{ gap: 8 }}>
          <strong style={{ fontSize: 13 }}>Checklist de produção</strong>
          <div className="link-select-list">
            {draft.checklist.map((check, i) => checkRow(check, () => set({
              checklist: draft.checklist.map((c, j) => (j === i ? { ...c, done: !c.done } : c)),
            })))}
          </div>
        </div>
        {draft.captureChecklist.length ? (
          <div className="form" style={{ gap: 8 }}>
            <strong style={{ fontSize: 13 }}>Checklist de captação</strong>
            <div className="link-select-list">
              {draft.captureChecklist.map((check, i) => checkRow(check, () => set({
                captureChecklist: draft.captureChecklist
                  .map((c, j) => (j === i ? { ...c, done: !c.done } : c)),
              })))}
            </div>
          </div>
        ) : null}

        <div className="row">
          <button type="button" className="button ghost small"
            onClick={() => copyText(itemBrief(planning, draft, clientName), 'Brief copiado!')}>
            <Icon name="copy" size={14} /> Copiar brief
          </button>
          {item.kind === 'reel' ? (
            <button type="button" className="button capture-button small" disabled={busy}
              onClick={onCreateCapture}>
              <Icon name="camera" size={15} /> Criar Dia de Captação
            </button>
          ) : null}
          {generatedPost ? (
            <button type="button" className="button ghost small"
              onClick={() => onOpenPost(generatedPost)}>Abrir post</button>
          ) : (
            <button type="button" className="button small planning-throw" disabled={busy}
              onClick={onThrowAsPost}>
              <Icon name="zap" size={14} /> Jogar como post
            </button>
          )}
        </div>
        <div className="modal-actions">
          <span className="spacer" />
          <button type="button" className="button ghost" onClick={onClose}>Fechar</button>
          <button className="button" disabled={busy}>{busy ? 'Salvando…' : 'Salvar conteúdo'}</button>
        </div>
      </form>
    </ModalShell>
  );
}

function GenerateModal({ planning, posts, busy, onClose, onOpenPost, onConfirm }: {
  planning: PlanningDoc; posts: Post[]; busy: boolean;
  onClose: () => void;
  onOpenPost: (post: Post) => void;
  onConfirm: (itemIds: string[]) => Promise<boolean>;
}) {
  const postOf = (item: PlanningItem) =>
    item.generatedPostId ? posts.find((p) => p.id === item.generatedPostId) ?? null : null;
  const [selected, setSelected] = useState<string[]>(() => planning.items
    .filter((i) => !postOf(i) && !i.pendingDetail).map((i) => i.id));
  const toggle = (id: string) => setSelected((current) => (current.includes(id)
    ? current.filter((v) => v !== id) : [...current, id]));
  const pendingSelected = planning.items
    .filter((i) => i.pendingDetail && selected.includes(i.id)).length;

  return (
    <ModalShell title="Gerar conteúdos no Planejamento"
      subtitle="Cada item vira um post real em Revisão Interna, sem data inventada e sem ir para o cliente. Reel nasce com roteiro associado. Gerar de novo só cria o que falta."
      onClose={onClose}>
      <div className="link-select-list planning-generate-list">
        {planning.items.map((item) => {
          const post = postOf(item);
          if (post) {
            return (
              <div key={item.id} className="link-select-row selected planning-generated-row">
                <span className="check-box" aria-hidden="true"><Icon name="check" size={15} /></span>
                <span className="grow">
                  <strong>{item.code ? `${item.code} · ` : ''}{item.title}</strong>
                  <small>Semana {item.weekNumber} · {item.format} · já gerado ({postStatusLabel(post.status)})</small>
                </span>
                <button type="button" className="button ghost small"
                  onClick={() => onOpenPost(post)}>Abrir post</button>
              </div>
            );
          }
          const checked = selected.includes(item.id);
          return (
            <button key={item.id} type="button" role="checkbox" aria-checked={checked}
              className={`link-select-row${checked ? ' selected' : ''}`}
              onClick={() => toggle(item.id)}>
              <span className="check-box" aria-hidden="true">
                {checked ? <Icon name="check" size={15} /> : null}
              </span>
              <span className="grow">
                <strong>{item.code ? `${item.code} · ` : ''}{item.title}</strong>
                <small>Semana {item.weekNumber} · {item.format}
                  {item.pendingDetail ? ' · ⚠️ a detalhar (só gera se você marcar)' : ''}</small>
              </span>
            </button>
          );
        })}
      </div>
      {pendingSelected ? (
        <p className="notice" role="status">
          {pendingSelected} slot(s) “a detalhar” marcado(s): eles também viram post de Stories,
          com o aviso de detalhamento pendente no brief.
        </p>
      ) : null}
      <div className="modal-actions">
        <span className="muted small">{selected.length} conteúdo(s) selecionado(s)</span>
        <span className="spacer" />
        <button type="button" className="button ghost" onClick={onClose}>Cancelar</button>
        <button type="button" className="button" disabled={busy || selected.length === 0}
          onClick={() => void onConfirm(selected)}>
          <Icon name="zap" size={15} /> {busy ? 'Gerando…' : `Gerar ${selected.length} conteúdo(s)`}
        </button>
      </div>
    </ModalShell>
  );
}

function ImportModal({ clients, focusClient, busy, hasBigSeed, initialPreview, onClose, onSave }: {
  clients: Client[]; focusClient: Client | null; busy: boolean; hasBigSeed: boolean;
  initialPreview: PlanningDoc | null;
  onClose: () => void;
  onSave: (planning: PlanningDoc) => Promise<boolean>;
}) {
  const [clientId, setClientId] = useState(
    initialPreview?.clientId ?? focusClient?.id ?? clients[0]?.id ?? '');
  /* Vazio = detectar mês/ano do próprio texto colado. */
  const [month, setMonth] = useState('');
  const [year, setYear] = useState('');
  const [theme, setTheme] = useState('');
  const [raw, setRaw] = useState('');
  const [preview, setPreview] = useState<PlanningDoc | null>(initialPreview);
  const [error, setError] = useState('');

  function destrinchar() {
    if (!clientId) { setError('Selecione o cliente do planejamento.'); return; }
    if (raw.trim().length < 40) {
      setError('Cole o texto do planejamento (semanas, posts, reels, stories…) para destrinchar.');
      return;
    }
    setError('');
    setPreview(parsePlanningText(raw, {
      clientId,
      month: Number(month) || null,
      year: Number(year) || null,
      theme: theme.trim() || undefined,
    }));
  }

  const counts = useMemo(
    () => (preview ? planningCounts(preview.items) : null), [preview]);

  return (
    <ModalShell title="Destrinchar planejamento"
      subtitle="Cole o planejamento bruto: o sistema reconhece semanas, posts, reels, stories, roteiros, slides e prioridades. Você confere a prévia antes de salvar."
      onClose={onClose}>
      {!preview ? (
        <form className="form" onSubmit={(e) => { e.preventDefault(); destrinchar(); }}>
          <div className="row">
            <label>Cliente *<SelectControl ariaLabel="Cliente do planejamento" required
              panelMinWidth={340} value={clientId} onChange={setClientId}
              options={[{ value: '', label: 'Selecione' }, ...clients.map(clientOption)]} /></label>
            <label>Mês<SelectControl ariaLabel="Mês do planejamento" value={month}
              onChange={setMonth}
              options={[{ value: '', label: 'Detectar do texto' },
                ...PLANNING_MONTH_NAMES.map((name, i) => ({
                  value: String(i + 1), label: name,
                }))]} /></label>
            <label>Ano<input inputMode="numeric" value={year} placeholder="Do texto"
              onChange={(e) => setYear(e.target.value.replace(/\D/g, '').slice(0, 4))} /></label>
            <label>Tema (opcional)<input value={theme}
              onChange={(e) => setTheme(e.target.value)}
              placeholder="Ex.: O varejo por dentro" /></label>
          </div>
          <label>Texto do planejamento *
            <textarea rows={14} value={raw} onChange={(e) => setRaw(e.target.value)}
              placeholder={'SEMANA 1 — Título da semana\n04 a 10 de janeiro\nObjetivo: …\nPost 01 — Estático\nTítulo da arte: …\nAbordagem: …\nReel 01 — Captação própria\nTema: …\nRoteiro: …\nStories 01 — Interação\nTema: …'} />
          </label>
          {error ? <p className="error" role="alert">{error}</p> : null}
          <div className="modal-actions">
            {!hasBigSeed ? (
              <button type="button" className="button ghost" disabled={!clientId}
                onClick={() => setPreview(bigJanuary2027Planning(clientId))}>
                Ver exemplo: Big, janeiro/2027
              </button>
            ) : null}
            <span className="spacer" />
            <button type="button" className="button ghost" onClick={onClose}>Cancelar</button>
            <button className="button" disabled={busy}>
              <Icon name="sparkles" size={16} /> Destrinchar e ver prévia
            </button>
          </div>
        </form>
      ) : (
        <div className="form">
          <div className="chips">
            <span className="badge">{preview.weeks.length} semana(s)</span>
            <span className="badge">{counts?.total ?? 0} conteúdo(s)</span>
            <span className="badge">{counts?.feed ?? 0} feed</span>
            <span className="badge">{counts?.reels ?? 0} Reels</span>
            <span className="badge">{counts?.stories ?? 0} Stories</span>
            {preview.reviewChunks.length ? (
              <span className="badge amber"><i />{preview.reviewChunks.length} trecho(s) para revisar</span>
            ) : null}
          </div>
          <div className="row">
            <label>Cliente<SelectControl ariaLabel="Cliente do planejamento" panelMinWidth={340}
              value={preview.clientId}
              onChange={(value) => setPreview({ ...preview, clientId: value })}
              options={clients.map(clientOption)} /></label>
            <label>Mês/ano<input value={preview.monthLabel}
              onChange={(e) => setPreview({ ...preview, monthLabel: e.target.value })} /></label>
            <label>Tema<input value={preview.theme}
              onChange={(e) => setPreview({ ...preview, theme: e.target.value })} /></label>
            <label>Pilar<input value={preview.pillar}
              onChange={(e) => setPreview({ ...preview, pillar: e.target.value })} /></label>
          </div>
          <label>Objetivo geral<textarea rows={2} value={preview.generalObjective}
            onChange={(e) => setPreview({ ...preview, generalObjective: e.target.value })} /></label>
          {preview.alerts.length ? (
            <div className="grid" style={{ gap: 8 }}>
              {preview.alerts.map((alert) => (
                <div key={alert.id} className={`planning-alert ${alert.severity}`}>
                  <div className="grow"><strong>{alert.title}</strong>
                    <p className="muted small" style={{ margin: '4px 0 0' }}>{alert.body}</p></div>
                </div>
              ))}
            </div>
          ) : null}
          <strong style={{ fontSize: 13 }}>Conteúdos reconhecidos (editável antes de salvar)</strong>
          <div className="grid" style={{ gap: 8 }}>
            {preview.items.map((item) => (
              <div key={item.id} className="planning-preview-item">
                <span className="badge">S{item.weekNumber}</span>
                <input aria-label={`Título de ${item.code || item.format}`} value={item.title}
                  onChange={(e) => setPreview({
                    ...preview,
                    items: preview.items.map((i) => (i.id === item.id
                      ? { ...i, title: e.target.value } : i)),
                  })} />
                <SelectControl ariaLabel={`Formato de ${item.code || item.title}`}
                  value={item.format}
                  onChange={(value) => setPreview({
                    ...preview,
                    items: preview.items.map((i) => (i.id === item.id
                      ? { ...i, format: value } : i)),
                  })}
                  options={PLANNING_FORMATS.map((f) => ({ value: f, label: f }))} />
                <button type="button" className="icon-btn plain" aria-label={`Remover ${item.title}`}
                  onClick={() => setPreview({
                    ...preview, items: preview.items.filter((i) => i.id !== item.id),
                  })}>
                  <Icon name="trash" size={16} />
                </button>
              </div>
            ))}
          </div>
          {preview.reviewChunks.length ? (
            <div>
              <strong style={{ fontSize: 13 }}>Trechos para revisar</strong>
              <div className="grid" style={{ gap: 8, marginTop: 8 }}>
                {preview.reviewChunks.map((chunk, i) => (
                  <p key={i} className="planning-review-chunk">{chunk}</p>
                ))}
              </div>
            </div>
          ) : null}
          <div className="modal-actions">
            <button type="button" className="button ghost" onClick={() => setPreview(null)}>
              Voltar ao texto
            </button>
            <span className="spacer" />
            <button type="button" className="button ghost" onClick={onClose}>Cancelar</button>
            <button type="button" className="button" disabled={busy || !preview.clientId}
              onClick={() => void onSave(preview)}>
              {busy ? 'Salvando…' : 'Salvar destrinche'}
            </button>
          </div>
        </div>
      )}
    </ModalShell>
  );
}
