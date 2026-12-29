'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from '@/components/icons';
import { SelectControl } from '@/components/controls';
import { networkIcon } from '@/lib/networks';
import MetricsDashboard from '@/components/MetricsDashboard';
import { computeDashboard } from '@/lib/metricsDashboard';
import { buildMetricsPdf } from '@/lib/metricsPdf';
import { parseClientMeta } from '@/types/domain';
import {
  calendarGrid, clampRangeToToday, isCurrentMonth, monthOfKey, periodDateKey,
  periodLabel, pickRangeDate, presetRange, shiftCalendarMonth, shortPeriodLabel,
  snapshotsSince, type CalendarMonth, type PeriodRange,
} from '@/lib/metricsPeriod';
import {
  fetchMetricsStatus, metricsCallApi, type MetricsStatusPayload,
} from '@/lib/metricsApi';
import type { Client } from '@/types/domain';
import { buildSyncPlan, interpretSyncResponse, needsAutoSync } from '@/lib/metricsSyncPlan';

/**
 * Métricas: só o Dashboard sincronizado + Sincronizar agora.
 * Conectar contas mora dentro do cadastro do cliente
 * (ClientMetricsConnect, Gabriel 2026-12-28).
 */

const NETWORKS = [
  { value: 'all', label: 'Todas as redes', icon: 'globe' },
  { value: 'instagram', label: 'Instagram', icon: networkIcon('Instagram') },
  { value: 'facebook_page', label: 'Facebook', icon: networkIcon('Facebook') },
];
const PERIODS = [
  { value: '7', label: '7 dias' },
  { value: '30', label: '30 dias' },
  { value: '90', label: '90 dias' },
];
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

function MiniCalendar({ cal, start, end, today, onPick, onNavigate }: {
  cal: CalendarMonth;
  start: string | null; end: string | null;
  today: string;
  onPick: (key: string) => void;
  onNavigate: (delta: number) => void;
}) {
  const atCurrentMonth = isCurrentMonth(cal, today);
  return (
    <div className="mp-cal">
      <div className="mp-cal-head">
        <button type="button" className="mp-cal-nav" aria-label="Mês anterior"
          onClick={() => onNavigate(-1)}>‹</button>
        <strong>{MONTHS[cal.month]} {cal.year}</strong>
        <button type="button" className="mp-cal-nav" aria-label="Próximo mês"
          disabled={atCurrentMonth}
          onClick={() => onNavigate(1)}>›</button>
      </div>
      <div className="mp-cal-week" aria-hidden="true">
        {['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'].map((d) => <span key={d}>{d}</span>)}
      </div>
      <div className="mp-cal-grid">
        {calendarGrid(cal.year, cal.month).map((cell) => {
          const future = cell.key > today;
          const inRange = cell.inMonth && start && end && cell.key >= start && cell.key <= end;
          const isEdge = cell.inMonth && (cell.key === start || cell.key === end);
          return (
            <button key={cell.key} type="button" disabled={future}
              className={`mp-cal-day${cell.inMonth ? '' : ' out'}${inRange ? ' in-range' : ''}${isEdge ? ' edge' : ''}${cell.key === today ? ' today' : ''}${future ? ' future' : ''}`}
              aria-label={cell.key} aria-pressed={Boolean(isEdge)}
              onClick={() => onPick(cell.key)}>
              <span>{cell.day}</span>
              {cell.key === today && <small>HOJE</small>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function MetricsConnect({ clients, focusClientId, notify, fail, onSynced, onOpenClients }: {
  clients: Client[];
  focusClientId: string;
  notify: (text: string) => void;
  fail: (text: string) => void;
  onSynced: () => void;
  onOpenClients?: () => void;
}) {
  const [status, setStatus] = useState<MetricsStatusPayload | null>(null);
  const [busy, setBusy] = useState('');
  const [network, setNetwork] = useState('all');
  const [period, setPeriod] = useState('30');
  const [presetPeriod, setPresetPeriod] = useState('30');
  const [customRange, setCustomRange] = useState<PeriodRange | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [longPeriod, setLongPeriod] = useState(false);
  const [draft, setDraft] = useState<{ start: string | null; end: string | null }>(
    { start: null, end: null },
  );
  const today = periodDateKey(new Date());
  // Cada mini calendário navega sozinho (Gabriel, 2026-12-28): dá pra
  // montar período maior que 2 meses, ex. esquerdo em jan., direito em jun.
  const [calLeft, setCalLeft] = useState<CalendarMonth>(() => monthOfKey(today));
  const [calRight, setCalRight] = useState<CalendarMonth>(() => monthOfKey(today));
  const periodAnchorRef = useRef<HTMLDivElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const [pickerStyle, setPickerStyle] = useState<React.CSSProperties>({ visibility: 'hidden' });
  const [pickerTheme, setPickerTheme] = useState<string | undefined>(undefined);
  const autoSyncDone = useRef(false);
  const syncingRef = useRef(false);
  const queuedManualRef = useRef(false);
  const [syncState, setSyncState] = useState('');
  const [syncPct, setSyncPct] = useState<number | null>(null);
  const sinceRef = useRef('');

  const range: PeriodRange = period === 'custom' && customRange
    ? clampRangeToToday(customRange, today)
    : presetRange(period === 'custom' ? 30 : Number(period), today);

  const refresh = useCallback(async (rangeToFetch: PeriodRange) => {
    const since = snapshotsSince(rangeToFetch);
    sinceRef.current = since;
    const payload = await fetchMetricsStatus(since);
    if (payload) setStatus(payload);
    return payload;
  }, []);

  // Botão manual SEMPRE força sync completo (sem throttle de 10 min,
  // que é só do automático ao abrir). Uma requisição POR CONTA, todas
  // as conexões do gestor — Cliente em foco nunca filtra o sync.
  // Juntar tudo numa requisição estourava os 60s da Vercel e o timeout
  // (resposta não-JSON) virava "não retornou contas" (2026-12-29).
  const sync = useCallback(async (silent = false) => {
    if (syncingRef.current) {
      if (!silent) queuedManualRef.current = true;
      return;
    }
    syncingRef.current = true;
    setBusy('sync');
    setSyncPct(5);
    setSyncState('Sincronizando 5%…');
    try {
      const payload = await refresh(range);
      const plan = buildSyncPlan(payload?.connections ?? status?.connections ?? [], focusClientId);
      if (!plan.length) {
        if (!silent) {
          const message = 'Nenhuma conta conectada encontrada pra sincronizar. '
            + 'Conecte a Meta dentro do cadastro do cliente.';
          setSyncState(`Erro na sincronização: ${message}`);
          fail(message);
        }
        return;
      }
      const results = [];
      for (let i = 0; i < plan.length; i += 1) {
        const conn = plan[i];
        const pctStart = Math.round(5 + (i / plan.length) * 90);
        setSyncPct(pctStart);
        setSyncState(`Sincronizando ${pctStart}% · ${conn.asset_name} (${i + 1} de ${plan.length})…`);
        try {
          const { status: httpStatus, body } = await metricsCallApi('/api/metrics/meta/sync', {
            method: 'POST',
            body: JSON.stringify({ force: !silent, connectionId: conn.id }),
          });
          results.push(interpretSyncResponse(conn, httpStatus, body));
        } catch {
          results.push({
            connectionId: conn.id, assetName: conn.asset_name, ok: false,
            message: 'Não consegui falar com o servidor de métricas nesta conta.',
          });
        }
        const pctDone = Math.round(5 + ((i + 1) / plan.length) * 90);
        setSyncPct(pctDone);
        setSyncState(`Sincronizando ${pctDone}%…`);
      }
      setSyncPct(98);
      setSyncState('Sincronizando 98% · atualizando a tela…');
      await refresh(range);
      onSynced();
      const okCount = results.filter((r) => r.ok).length;
      if (silent) { setSyncPct(100); setSyncState('Sincronização 100% · métricas atualizadas'); }
      const failed = results.filter((r) => !r.ok);
      if (!silent) {
        const time = new Date().toLocaleTimeString('pt-BR');
        if (okCount > 0 && !failed.length) {
          setSyncPct(100);
          setSyncState(`Sincronização 100% · concluída às ${time} · ${okCount} conta(s)`);
          notify(`Sincronizado com a Meta: ${okCount} conta(s) atualizada(s).`);
        } else if (okCount > 0) {
          setSyncPct(100);
          setSyncState(`Sincronização 100% · concluída às ${time} com ${failed.length} falha(s) — motivo no dashboard.`);
          fail(failed.map((r) => `${r.assetName}: ${r.message ?? 'falhou'}`).join(' · '));
        } else {
          const message = failed.map((r) => `${r.assetName}: ${r.message ?? 'falhou'}`).join(' · ');
          setSyncState(`Erro na sincronização às ${time}: ${message}`);
          fail(message);
        }
      }
    } catch {
      if (!silent) {
        const message = 'Não consegui falar com o servidor de métricas.';
        setSyncState(`Erro na sincronização: ${message}`);
        fail(message);
      }
    } finally {
      syncingRef.current = false;
      setBusy('');
      if (queuedManualRef.current) {
        queuedManualRef.current = false;
        void sync(false);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refresh, onSynced, period, customRange, focusClientId]);

  useEffect(() => {
    (async () => {
      const payload = await refresh(presetRange(30));
      if (payload && payload.connections.length > 0 && !autoSyncDone.current) {
        autoSyncDone.current = true;
        // Backfill definitivo: conta velha, nunca sincronizada ou sync
        // anterior às métricas novas sincroniza sozinha ao abrir —
        // por conta, nunca pelo sync mais recente de outra conta.
        if (needsAutoSync(payload.connections, payload.snapshots, payload.posts)) {
          setSyncState('Atualizando métricas com a Meta…');
          void sync(true);
        }
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Período maior pede snapshots mais antigos (período + anterior).
  useEffect(() => {
    const since = snapshotsSince(range);
    if (since < sinceRef.current) void refresh(range);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range.start, range.end]);

  useEffect(() => {
    const timer = setInterval(() => { void sync(true); }, 15 * 60 * 1000);
    return () => clearInterval(timer);
  }, [sync]);

  // Popover mini ancorado ao seletor de período (Gabriel, 2026-12-28):
  // nunca um banner na largura da página; clampado na viewport.
  useLayoutEffect(() => {
    if (!pickerOpen) return undefined;
    function place() {
      const anchorEl = periodAnchorRef.current;
      if (!anchorEl) return;
      const rect = anchorEl.getBoundingClientRect();
      setPickerTheme(anchorEl.closest('[data-theme]')?.getAttribute('data-theme') ?? undefined);
      const desired = longPeriod ? 640 : 320;
      const width = Math.min(desired, window.innerWidth - 24);
      const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
      const top = rect.bottom + 8;
      setPickerStyle({
        position: 'fixed', left, top, width, zIndex: 130,
        maxHeight: Math.max(240, window.innerHeight - top - 12),
      });
    }
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [pickerOpen, longPeriod]);

  useEffect(() => {
    if (!pickerOpen) return undefined;
    function onDown(event: MouseEvent) {
      const target = event.target as Node;
      if (periodAnchorRef.current?.contains(target)) return;
      if (pickerRef.current?.contains(target)) return;
      setPickerOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') { event.stopPropagation(); setPickerOpen(false); }
    }
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [pickerOpen]);

  const dashboard = useMemo(() => computeDashboard({
    connections: status?.connections ?? [],
    snapshots: status?.snapshots ?? [],
    posts: status?.posts ?? [],
    focusClientId,
    network,
    range,
  }), [status, focusClientId, network, range.start, range.end]); // eslint-disable-line react-hooks/exhaustive-deps

  function choosePeriod(value: string) {
    setPresetPeriod(value);
    setPeriod(value);
    setPickerOpen(false);
  }

  // Acesso ao personalizado é só o ícone de calendário (Gabriel,
  // 2026-12-28): sem opção "Personalizado…" no seletor.
  function openPicker() {
    const base = clampRangeToToday(
      period === 'custom' && customRange ? customRange : range, today,
    );
    setDraft(period === 'custom' && customRange
      ? { start: base.start, end: base.end }
      : { start: null, end: null });
    setCalLeft(monthOfKey(base.start));
    setCalRight(monthOfKey(base.end));
    setPickerOpen((open) => !open);
  }

  function toggleLong(checked: boolean) {
    setLongPeriod(checked);
    if (checked && calLeft.year === calRight.year && calLeft.month === calRight.month) {
      const next = shiftCalendarMonth(calLeft, 1, today);
      if (next.year === calLeft.year && next.month === calLeft.month) {
        setCalLeft(shiftCalendarMonth(calLeft, -1, today));
      } else {
        setCalRight(next);
      }
    }
  }

  function applyCustom() {
    if (!draft.start) return;
    const chosen = clampRangeToToday(
      { start: draft.start, end: draft.end ?? draft.start }, today,
    );
    setCustomRange(chosen);
    setPeriod('custom');
    setPickerOpen(false);
    void refresh(chosen);
  }

  // PDF direto do recorte atual (cliente/rede/período), sem impressão.
  function downloadPdf() {
    const focusClient = clients.find((c) => c.id === focusClientId);
    const meta = focusClient ? parseClientMeta(focusClient.notes) : null;
    const bytes = buildMetricsPdf({
      clientName: focusClient?.name ?? 'Agência / Geral',
      clientColor: focusClient?.color ?? '#11114e',
      logoBg: meta?.logoBg ?? null,
      networkLabel: NETWORKS.find((n) => n.value === network)?.label ?? 'Todas as redes',
      periodLabel: period === 'custom'
        ? periodLabel(range)
        : (PERIODS.find((p) => p.value === period)?.label ?? ''),
      rangeLabel: periodLabel(range),
      generatedAt: new Date(),
      data: dashboard,
      accountClientName: (clientId) =>
        clients.find((c) => c.id === clientId)?.name ?? 'Sem vínculo',
    });
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `relatorio-metricas-${(focusClient?.name ?? 'geral')
      .toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${range.start}-a-${range.end}.pdf`;
    link.click();
    URL.revokeObjectURL(url);
    notify('PDF do relatório gerado com os dados do recorte atual.');
  }

  return (
    <div className="metrics-connect">
      <div className="mp-topbar">
        <span className="mp-title">Dashboard sincronizado</span>
        <div className="mp-select mp-select-network">
          <SelectControl value={network} onChange={setNetwork} options={NETWORKS}
            ariaLabel="Rede das métricas" panelMinWidth={200} />
        </div>
        <div className="mp-period-wrap" ref={periodAnchorRef}>
          <div className="mp-select mp-select-period">
            <SelectControl value={presetPeriod} onChange={choosePeriod} options={PERIODS}
              ariaLabel="Período das métricas" panelMinWidth={190} />
          </div>
          <button type="button"
            className={`mp-cal-button${period === 'custom' ? ' active' : ''}`}
            aria-label="Período personalizado" aria-expanded={pickerOpen}
            title={period === 'custom' ? periodLabel(range) : 'Período personalizado'}
            onClick={openPicker}>
            <Icon name="calendar" size={18} />
            {period === 'custom' && (
              <span className="mp-cal-button-label">{shortPeriodLabel(range)}</span>
            )}
          </button>
        </div>
        <button type="button" className="button ghost mp-sync"
          disabled={!status?.connections.length}
          onClick={() => void sync()}>
          <Icon name="refresh" size={16} /> {busy === 'sync' ? `Sincronizando ${syncPct ?? 0}%…` : 'Sincronizar agora'}
        </button>
        <span className="hint mp-sync-state" role="status">
          {syncState || 'métricas v2026-12-29.11'}
          {syncPct !== null && busy === 'sync' && (
            <span className="mp-sync-bar" aria-hidden="true">
              <span style={{ width: `${syncPct}%` }} />
            </span>
          )}
        </span>
        <button type="button" className="button mp-pdf"
          disabled={!dashboard.scoped.length}
          onClick={downloadPdf}>
          <Icon name="download" size={16} /> Gerar PDF
        </button>
      </div>

      {pickerOpen && createPortal(
        <div ref={pickerRef} className={`mp-popover${longPeriod ? ' two' : ''}`}
          style={pickerStyle} data-theme={pickerTheme} role="dialog"
          aria-label="Período personalizado">
          <div className="mp-popover-head">
            <div className="mp-popover-title">
              <strong>Período personalizado</strong>
              <span>
                {draft.start
                  ? periodLabel({ start: draft.start, end: draft.end ?? draft.start })
                  : 'Dois cliques: início e fim'}
              </span>
            </div>
            <label className="mp-long">
              <input type="checkbox" checked={longPeriod}
                onChange={(e) => toggleLong(e.target.checked)} />
              <span>Período maior que 1 mês</span>
            </label>
          </div>
          <div className={`mp-cals${longPeriod ? ' two' : ''}`}>
            <MiniCalendar cal={calLeft}
              start={draft.start} end={draft.end} today={today}
              onPick={(key) => setDraft((d) => pickRangeDate(d, key, today))}
              onNavigate={(delta) => setCalLeft((cal) => shiftCalendarMonth(cal, delta, today))} />
            {longPeriod && (
              <MiniCalendar cal={calRight}
                start={draft.start} end={draft.end} today={today}
                onPick={(key) => setDraft((d) => pickRangeDate(d, key, today))}
                onNavigate={(delta) => setCalRight((cal) => shiftCalendarMonth(cal, delta, today))} />
            )}
          </div>
          <div className="mp-popover-actions">
            <button type="button" className="button ghost small"
              onClick={() => setPickerOpen(false)}>Cancelar</button>
            <button type="button" className="button small" disabled={!draft.start}
              onClick={applyCustom}>Aplicar período</button>
          </div>
        </div>, document.body)}

      {status?.sqlPending && (
        <article className="card" style={{ marginBottom: 16, borderColor: 'var(--amber)' }}>
          <h2>Falta um passo no Supabase</h2>
          <p className="hint" style={{ fontSize: 14 }}>
            Rode o arquivo <strong>ecossistema-social-media-metricas-meta.sql</strong> no
            Supabase (SQL Editor → colar tudo → Run). É uma vez só, não apaga nada.
          </p>
        </article>
      )}

      {dashboard.scoped.length === 0 ? (
        <article className="card">
          <h2 style={{ marginTop: 0 }}>Nenhuma conta sincronizada neste recorte</h2>
          <p className="hint" style={{ fontSize: 14 }}>
            {focusClientId === 'all'
              ? 'Conecte a Meta em Clientes → Contas conectadas pra ver seguidores, alcance, visualizações e engajamento em tempo real.'
              : 'Este cliente ainda não tem ativo vinculado. Abra o cadastro dele e conecte/vincule o Instagram ou a Página.'}
          </p>
          {onOpenClients && (
            <button type="button" className="button" style={{ marginTop: 10 }}
              onClick={onOpenClients}>Ir pro cadastro de clientes</button>
          )}
        </article>
      ) : (
        <MetricsDashboard
          data={dashboard}
          clients={clients}
          focusClientId={focusClientId}
          network={network}
          periodLabel={period === 'custom' ? periodLabel(range) : `${range.end >= range.start ? PERIODS.find((p) => p.value === period)?.label : ''}`}
        />
      )}
    </div>
  );
}
