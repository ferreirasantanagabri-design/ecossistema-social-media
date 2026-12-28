'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from '@/components/icons';
import { SelectControl } from '@/components/controls';
import { networkIcon } from '@/lib/networks';
import MetricsDashboard from '@/components/MetricsDashboard';
import { computeDashboard } from '@/lib/metricsDashboard';
import {
  calendarGrid, periodDateKey, periodLabel, pickRangeDate, presetRange,
  snapshotsSince, type PeriodRange,
} from '@/lib/metricsPeriod';
import {
  fetchMetricsStatus, metricsCallApi, type MetricsStatusPayload,
} from '@/lib/metricsApi';
import type { Client } from '@/types/domain';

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
  { value: 'custom', label: 'Personalizado…' },
];
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

function MiniCalendar({ year, month, start, end, onPick, onNavigate, nav }: {
  year: number; month: number;
  start: string | null; end: string | null;
  onPick: (key: string) => void;
  onNavigate: (delta: number) => void;
  nav: 'both' | 'left' | 'right';
}) {
  const today = periodDateKey(new Date());
  return (
    <div className="mp-cal">
      <div className="mp-cal-head">
        {nav !== 'right' ? (
          <button type="button" className="mp-cal-nav" aria-label="Mês anterior"
            onClick={() => onNavigate(-1)}>‹</button>
        ) : <span className="mp-cal-nav-spacer" />}
        <strong>{MONTHS[month]} {year}</strong>
        {nav !== 'left' ? (
          <button type="button" className="mp-cal-nav" aria-label="Próximo mês"
            onClick={() => onNavigate(1)}>›</button>
        ) : <span className="mp-cal-nav-spacer" />}
      </div>
      <div className="mp-cal-week" aria-hidden="true">
        {['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'].map((d) => <span key={d}>{d}</span>)}
      </div>
      <div className="mp-cal-grid">
        {calendarGrid(year, month).map((cell) => {
          const inRange = cell.inMonth && start && end && cell.key >= start && cell.key <= end;
          const isEdge = cell.inMonth && (cell.key === start || cell.key === end);
          return (
            <button key={cell.key} type="button"
              className={`mp-cal-day${cell.inMonth ? '' : ' out'}${inRange ? ' in-range' : ''}${isEdge ? ' edge' : ''}${cell.key === today ? ' today' : ''}`}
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
  const [customRange, setCustomRange] = useState<PeriodRange | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [longPeriod, setLongPeriod] = useState(false);
  const [draft, setDraft] = useState<{ start: string | null; end: string | null }>(
    { start: null, end: null },
  );
  const now = new Date();
  const [calBase, setCalBase] = useState({ year: now.getFullYear(), month: now.getMonth() });
  const calNextDate = new Date(Date.UTC(calBase.year, calBase.month + 1, 1));
  const calNext = { year: calNextDate.getUTCFullYear(), month: calNextDate.getUTCMonth() };
  const periodAnchorRef = useRef<HTMLDivElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const [pickerStyle, setPickerStyle] = useState<React.CSSProperties>({ visibility: 'hidden' });
  const [pickerTheme, setPickerTheme] = useState<string | undefined>(undefined);
  const autoSyncDone = useRef(false);
  const sinceRef = useRef('');

  const range: PeriodRange = period === 'custom' && customRange
    ? customRange
    : presetRange(period === 'custom' ? 30 : Number(period));

  const refresh = useCallback(async (rangeToFetch: PeriodRange) => {
    const since = snapshotsSince(rangeToFetch);
    sinceRef.current = since;
    const payload = await fetchMetricsStatus(since);
    if (payload) setStatus(payload);
    return payload;
  }, []);

  const sync = useCallback(async (silent = false) => {
    setBusy('sync');
    try {
      const { body } = await metricsCallApi('/api/metrics/meta/sync', { method: 'POST', body: '{}' });
      const results = (body.results ?? []) as Array<{ ok: boolean; assetName: string; message?: string }>;
      await refresh(range);
      onSynced();
      if (!silent) {
        const okCount = results.filter((r) => r.ok).length;
        if (okCount > 0) notify(`Sincronizado com a Meta: ${okCount} conta(s) atualizada(s).`);
        const failed = results.filter((r) => !r.ok);
        if (failed.length) fail(failed.map((r) => `${r.assetName}: ${r.message ?? 'falhou'}`).join(' · '));
        if (!results.length && typeof body.message === 'string') fail(body.message);
      }
    } finally { setBusy(''); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refresh, onSynced, period, customRange]);

  useEffect(() => {
    (async () => {
      const payload = await refresh(presetRange(30));
      if (payload && payload.connections.length > 0 && !autoSyncDone.current) {
        autoSyncDone.current = true;
        const last = Math.max(0, ...payload.connections.map(
          (c) => (c.last_sync_at ? new Date(c.last_sync_at).getTime() : 0),
        ));
        if (Date.now() - last > 10 * 60 * 1000) void sync(true);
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
    setPeriod(value);
    if (value === 'custom') {
      setDraft(customRange
        ? { start: customRange.start, end: customRange.end }
        : { start: null, end: null });
      setPickerOpen(true);
    } else {
      setPickerOpen(false);
    }
  }

  function applyCustom() {
    if (!draft.start) return;
    const chosen = { start: draft.start, end: draft.end ?? draft.start };
    setCustomRange(chosen);
    setPeriod('custom');
    setPickerOpen(false);
    void refresh(chosen);
  }

  function navigateMonths(delta: number) {
    setCalBase((base) => {
      const d = new Date(Date.UTC(base.year, base.month + delta, 1));
      return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
    });
  }

  return (
    <div className="metrics-connect">
      <div className="mp-topbar">
        <span className="mp-title">Dashboard sincronizado</span>
        <div className="mp-select mp-select-network">
          <SelectControl value={network} onChange={setNetwork} options={NETWORKS}
            ariaLabel="Rede das métricas" panelMinWidth={200} />
        </div>
        <div className="mp-select mp-select-period" ref={periodAnchorRef}>
          <SelectControl value={period} onChange={choosePeriod} options={PERIODS}
            ariaLabel="Período das métricas" panelMinWidth={190} />
        </div>
        <button type="button" className="button ghost mp-sync"
          disabled={busy === 'sync' || !status?.connections.length}
          onClick={() => void sync()}>
          <Icon name="refresh" size={16} /> {busy === 'sync' ? 'Sincronizando…' : 'Sincronizar agora'}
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
                onChange={(e) => setLongPeriod(e.target.checked)} />
              <span>Período maior que 1 mês</span>
            </label>
          </div>
          <div className={`mp-cals${longPeriod ? ' two' : ''}`}>
            <MiniCalendar year={calBase.year} month={calBase.month}
              start={draft.start} end={draft.end}
              nav={longPeriod ? 'left' : 'both'}
              onPick={(key) => setDraft((d) => pickRangeDate(d, key))}
              onNavigate={navigateMonths} />
            {longPeriod && (
              <MiniCalendar year={calNext.year} month={calNext.month}
                start={draft.start} end={draft.end}
                nav="right"
                onPick={(key) => setDraft((d) => pickRangeDate(d, key))}
                onNavigate={navigateMonths} />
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
              ? 'Conecte a Meta dentro do cadastro de cada cliente pra ver seguidores, alcance, visualizações e engajamento em tempo real.'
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
