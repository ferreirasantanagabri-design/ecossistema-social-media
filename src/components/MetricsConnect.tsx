'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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

function MiniCalendar({ year, month, start, end, onPick, onMonth }: {
  year: number; month: number;
  start: string | null; end: string | null;
  onPick: (key: string) => void;
  onMonth: (year: number, month: number) => void;
}) {
  const today = periodDateKey(new Date());
  const move = (delta: number) => {
    const d = new Date(Date.UTC(year, month + delta, 1));
    onMonth(d.getUTCFullYear(), d.getUTCMonth());
  };
  return (
    <div className="mp-cal">
      <div className="mp-cal-head">
        <button type="button" className="mp-cal-nav" aria-label="Mês anterior"
          onClick={() => move(-1)}>‹</button>
        <strong>{MONTHS[month]} de {year}</strong>
        <button type="button" className="mp-cal-nav" aria-label="Próximo mês"
          onClick={() => move(1)}>›</button>
      </div>
      <div className="mp-cal-week" aria-hidden="true">
        {['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((d, i) => <span key={i}>{d}</span>)}
      </div>
      <div className="mp-cal-grid">
        {calendarGrid(year, month).map((cell) => {
          const inRange = start && end && cell.key >= start && cell.key <= end;
          const isEdge = cell.key === start || cell.key === end;
          return (
            <button key={cell.key} type="button"
              className={`mp-cal-day${cell.inMonth ? '' : ' out'}${inRange ? ' in-range' : ''}${isEdge ? ' edge' : ''}${cell.key === today ? ' today' : ''}`}
              aria-label={cell.key} aria-pressed={Boolean(isEdge)}
              onClick={() => onPick(cell.key)}>
              {cell.day}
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
  const [calA, setCalA] = useState({ year: now.getFullYear(), month: now.getMonth() });
  const [calB, setCalB] = useState(() => {
    const d = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    return { year: d.getFullYear(), month: d.getMonth() };
  });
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

  return (
    <div className="metrics-connect">
      <div className="mp-topbar">
        <span className="mp-title">Dashboard sincronizado</span>
        <div className="mp-select mp-select-network">
          <SelectControl value={network} onChange={setNetwork} options={NETWORKS}
            ariaLabel="Rede das métricas" panelMinWidth={200} />
        </div>
        <div className="mp-select mp-select-period">
          <SelectControl value={period} onChange={choosePeriod} options={PERIODS}
            ariaLabel="Período das métricas" panelMinWidth={190} />
        </div>
        <button type="button" className="button ghost mp-sync"
          disabled={busy === 'sync' || !status?.connections.length}
          onClick={() => void sync()}>
          <Icon name="refresh" size={16} /> {busy === 'sync' ? 'Sincronizando…' : 'Sincronizar agora'}
        </button>
      </div>

      {pickerOpen && (
        <article className="card mp-picker">
          <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ minWidth: 0 }}>
              <strong>Período personalizado</strong>
              <p className="hint" style={{ fontSize: 13, margin: '4px 0 0' }}>
                Dois cliques no calendário: primeiro o início, depois o fim.
                {draft.start
                  ? ` Selecionado: ${periodLabel({ start: draft.start, end: draft.end ?? draft.start })}`
                  : ''}
              </p>
            </div>
            <label className="mp-long">
              <input type="checkbox" checked={longPeriod}
                onChange={(e) => setLongPeriod(e.target.checked)} />
              <span>Período maior que 1 mês</span>
            </label>
          </div>
          <div className={`mp-cals${longPeriod ? ' two' : ''}`}>
            <MiniCalendar year={calA.year} month={calA.month}
              start={draft.start} end={draft.end}
              onPick={(key) => setDraft((d) => pickRangeDate(d, key))}
              onMonth={(year, month) => setCalA({ year, month })} />
            {longPeriod && (
              <MiniCalendar year={calB.year} month={calB.month}
                start={draft.start} end={draft.end}
                onPick={(key) => setDraft((d) => pickRangeDate(d, key))}
                onMonth={(year, month) => setCalB({ year, month })} />
            )}
          </div>
          <div className="row" style={{ justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="button ghost small"
              onClick={() => setPickerOpen(false)}>Cancelar</button>
            <button type="button" className="button small" disabled={!draft.start}
              onClick={applyCustom}>Aplicar período</button>
          </div>
        </article>
      )}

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
