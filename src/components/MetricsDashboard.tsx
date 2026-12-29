'use client';

/**
 * Dashboard sincronizado de métricas (Meta) — apresentação profissional:
 * cabeçalho do recorte, KPIs com variação real, gráficos SVG próprios
 * (alcance × visualizações, seguidores, engajamento/dia), cards por
 * conta com sparkline e ranking de posts. Número que a Meta não
 * entregou aparece como "— não veio da Meta", nunca inventado.
 */

import { useMemo, useRef, useState } from 'react';
import Icon from '@/components/icons';
import ClientLogo from '@/components/ClientLogo';
import { networkIcon } from '@/lib/networks';
import { parseClientMeta, type Client } from '@/types/domain';
import type {
  DashboardData, DayPoint, KpiValue, SeriesSummary,
} from '@/lib/metricsDashboard';

const num = (v: number) => new Intl.NumberFormat('pt-BR').format(Math.round(v));
const compact = (v: number) => new Intl.NumberFormat('pt-BR', {
  notation: 'compact', maximumFractionDigits: 1,
}).format(v);
const pct = (v: number) => `${v.toLocaleString('pt-BR', {
  minimumFractionDigits: 1, maximumFractionDigits: 1,
})}%`;
const dayLabel = (key: string) => {
  const [, m, d] = key.split('-');
  return `${d}/${m}`;
};
const fullDay = (key: string) => new Date(`${key}T12:00:00`)
  .toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });

const METRIC_LABELS: Record<string, string> = {
  reach: 'Alcance', views: 'Visualizações', total_interactions: 'Interações',
  page_total_media_view_unique: 'Alcance', page_media_view: 'Visualizações',
  page_views_total: 'Visualizações da Página', page_post_engagements: 'Engajamento',
  page_impressions_unique: 'Alcance', page_impressions: 'Visualizações',
  'posts recentes': 'Posts recentes',
};
export function summarizeUnavailable(item: string): string {
  const clean = item.split(' — detalhe:')[0];
  const label = METRIC_LABELS[clean.split(':')[0]?.trim() ?? ''];
  if (label) return `${label}: a Meta não entregou nesta conta`;
  if (/não entregou nesta conta/.test(clean)) return clean;
  return clean.length > 90 ? `${clean.slice(0, 90)}…` : clean;
}

function DeltaChip({ kpi, suffix = '' }: { kpi: KpiValue; suffix?: string }) {
  if (kpi.value === null) return <span className="md-delta none">não veio da Meta</span>;
  if (kpi.deltaPct === null && kpi.deltaAbs === null) {
    return <span className="md-delta none">sem base do período anterior</span>;
  }
  const delta = kpi.deltaPct ?? kpi.deltaAbs ?? 0;
  const up = delta > 0;
  const flat = delta === 0;
  const text = kpi.deltaPct !== null
    ? `${up ? '▲' : flat ? '•' : '▼'} ${pct(Math.abs(kpi.deltaPct))}`
    : `${up ? '▲' : flat ? '•' : '▼'} ${num(Math.abs(kpi.deltaAbs ?? 0))}${suffix}`;
  return (
    <span className={`md-delta ${flat ? 'none' : up ? 'up' : 'down'}`}
      title="Comparado ao período anterior de mesma duração, só com números entregues pela Meta">
      {text} <small>vs período anterior</small>
    </span>
  );
}

interface Series {
  label: string;
  color: string;
  values: Array<number | null>;
}

/** Gráfico de linhas SVG com área, grade, eixos e tooltip por dia. */
function LineChart({ days, series, height = 220, area = true }: {
  days: string[];
  series: Series[];
  height?: number;
  area?: boolean;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const W = 720;
  const H = height;
  const pad = { l: 46, r: 12, t: 14, b: 26 };
  const innerW = W - pad.l - pad.r;
  const innerH = H - pad.t - pad.b;
  const all = series.flatMap((s) => s.values).filter((v): v is number => v !== null);
  const hasData = all.length > 0 && all.some((v) => v > 0);
  const maxRaw = hasData ? Math.max(...all) : 1;
  const minRaw = hasData ? Math.min(...all) : 0;
  // Seguidores variam pouco: eixo ancorado perto do mínimo pra evolução
  // aparecer, sem esconder a escala (rótulos mostram o valor real).
  const span = Math.max(1, maxRaw - minRaw);
  const yMin = series.length === 1 && minRaw > span * 2
    ? Math.max(0, minRaw - span * 0.25) : 0;
  const yMax = yMin + Math.max(1, (maxRaw - yMin) * 1.12);
  const x = (i: number) => pad.l + (days.length <= 1 ? innerW / 2 : (i / (days.length - 1)) * innerW);
  const y = (v: number) => pad.t + innerH - ((v - yMin) / (yMax - yMin)) * innerH;
  // Ticks inteiros e únicos: eixo nunca repete rótulo (ex.: 2.164/2.164).
  const tickValues = [0, 0.25, 0.5, 0.75, 1]
    .map((f) => Math.round(yMin + (yMax - yMin) * f));
  const ticks = [...new Set(tickValues)]
    .filter((tick, i, arr) => i === 0 || tick > arr[i - 1]);
  const labelEvery = Math.max(1, Math.ceil(days.length / 7));

  const segments = (values: Array<number | null>) => {
    const out: Array<Array<[number, number]>> = [];
    let current: Array<[number, number]> = [];
    values.forEach((v, i) => {
      if (v === null) {
        if (current.length) out.push(current);
        current = [];
      } else current.push([x(i), y(v)]);
    });
    if (current.length) out.push(current);
    return out;
  };
  const smooth = (pts: Array<[number, number]>) => {
    if (pts.length === 1) return `M ${pts[0][0]} ${pts[0][1]}`;
    let d = `M ${pts[0][0]} ${pts[0][1]}`;
    for (let i = 0; i < pts.length - 1; i += 1) {
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[i + 1];
      const mx = (x0 + x1) / 2;
      d += ` C ${mx} ${y0}, ${mx} ${y1}, ${x1} ${y1}`;
    }
    return d;
  };

  const onMove = (event: React.PointerEvent) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect || days.length === 0) return;
    const ratio = (event.clientX - rect.left) / rect.width;
    const svgX = ratio * W;
    const i = Math.round(((svgX - pad.l) / innerW) * (days.length - 1));
    setHover(Math.min(days.length - 1, Math.max(0, i)));
  };

  if (!hasData) {
    return (
      <div className="md-chart-empty">
        Sem números da Meta neste recorte ainda — sincronize ou amplie o período.
      </div>
    );
  }
  return (
    <div className="md-chart" ref={ref} onPointerMove={onMove}
      onPointerLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img"
        aria-label={`Gráfico diário: ${series.map((s) => s.label).join(', ')}`}>
        <defs>
          {series.map((s) => (
            <linearGradient key={s.label} id={`md-grad-${s.label.replace(/\W+/g, '')}`}
              x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color} stopOpacity="0.28" />
              <stop offset="100%" stopColor={s.color} stopOpacity="0" />
            </linearGradient>
          ))}
        </defs>
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={pad.l} x2={W - pad.r} y1={y(tick)} y2={y(tick)}
              className="md-grid" />
            <text x={pad.l - 8} y={y(tick) + 4} textAnchor="end" className="md-axis">
              {yMin > 0 ? num(tick) : compact(tick)}
            </text>
          </g>
        ))}
        {days.map((day, i) => (i % labelEvery === 0 || i === days.length - 1) && (
          <text key={day} x={x(i)} y={H - 6}
            textAnchor={i === 0 ? 'start' : i === days.length - 1 ? 'end' : 'middle'}
            className="md-axis">
            {dayLabel(day)}
          </text>
        ))}
        {hover !== null && (
          <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + innerH}
            className="md-hover-line" />
        )}
        {series.map((s) => (
          <g key={s.label}>
            {segments(s.values).map((pts, idx) => (
              <g key={idx}>
                {area && pts.length > 1 && (
                  <path
                    d={`${smooth(pts)} L ${pts[pts.length - 1][0]} ${pad.t + innerH} L ${pts[0][0]} ${pad.t + innerH} Z`}
                    fill={`url(#md-grad-${s.label.replace(/\W+/g, '')})`} />
                )}
                <path d={smooth(pts)} fill="none" stroke={s.color} strokeWidth="2.6"
                  strokeLinecap="round" strokeLinejoin="round" />
                {pts.length === 1 && (
                  <circle cx={pts[0][0]} cy={pts[0][1]} r="3.6" fill={s.color} />
                )}
              </g>
            ))}
            {hover !== null && s.values[hover] !== null && (
              <circle cx={x(hover)} cy={y(s.values[hover] as number)} r="4.4"
                fill={s.color} stroke="var(--surface)" strokeWidth="2" />
            )}
          </g>
        ))}
      </svg>
      {hover !== null && (
        <div className="md-tooltip"
          style={{ left: `${Math.min(86, Math.max(2, (x(hover) / W) * 100))}%` }}>
          <strong>{fullDay(days[hover])}</strong>
          {series.map((s) => (
            <span key={s.label}>
              <i style={{ background: s.color }} /> {s.label}:{' '}
              {s.values[hover] === null ? '—' : num(s.values[hover] as number)}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** Barras diárias com eixo Y, valor nas barras e tooltip completo. */
function BarChart({ days, values, color }: {
  days: string[]; values: Array<number | null>; color: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...values.map((v) => v ?? 0));
  const hasData = values.some((v) => v !== null && v > 0);
  if (!hasData) {
    return <div className="md-chart-empty">Sem engajamento entregue neste recorte.</div>;
  }
  const peakIndex = values.indexOf(Math.max(...values.map((v) => v ?? -1)));
  const yTicks = [...new Set([max, Math.round(max / 2), 0])];
  const labelEvery = Math.max(1, Math.ceil(days.length / 6));
  return (
    <div className="md-bars-wrap">
      <div className="md-bars-axis" aria-hidden="true">
        {yTicks.map((tick) => <span key={tick}>{compact(tick)}</span>)}
      </div>
      <div className="md-bars-main">
        <div className="md-bars" role="img" aria-label="Engajamento por dia">
          {yTicks.slice(0, -1).map((tick) => (
            <span key={tick} className="md-bars-grid"
              style={{ bottom: `${(tick / max) * 100}%` }} />
          ))}
          {values.map((value, i) => {
            const showValue = value !== null && value > 0
              && (i === peakIndex || value >= max * 0.18 || days.length <= 14);
            return (
              <div key={days[i]} className="md-bar-col"
                onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}
                title={`${fullDay(days[i])} · engajamento ${value === null ? '— não veio da Meta' : num(value)}`}>
                {showValue && (
                  <span className={`md-bar-value${i === peakIndex ? ' peak' : ''}`}
                    style={{ bottom: `calc(${Math.max(2, ((value as number) / max) * 100)}% + 3px)` }}>
                    {compact(value as number)}
                  </span>
                )}
                <span className="md-bar" style={{
                  height: `${value === null ? 0 : Math.max(2, (value / max) * 100)}%`,
                  background: color,
                  opacity: hover === null || hover === i ? 1 : 0.45,
                }} />
              </div>
            );
          })}
          {hover !== null && (
            <div className="md-tooltip md-bars-tooltip"
              style={{ left: `${Math.min(84, Math.max(8, ((hover + 0.5) / days.length) * 100))}%` }}>
              <strong>{fullDay(days[hover])}</strong>
              <span>
                <i style={{ background: color }} /> Engajamento:{' '}
                {values[hover] === null ? '— não veio da Meta' : num(values[hover] as number)}
              </span>
            </div>
          )}
        </div>
        <div className="md-bars-x" aria-hidden="true">
          {days.map((day, i) => (
            <span key={day}>
              {(i % labelEvery === 0 || i === days.length - 1) ? dayLabel(day) : ''}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function Sparkline({ values, color }: { values: Array<number | null>; color: string }) {
  const pts = values
    .map((v, i) => (v === null ? null : [i, v] as [number, number]))
    .filter((p): p is [number, number] => p !== null);
  if (pts.length < 2 || pts.every(([, v]) => v === 0)) {
    return <div className="md-spark-empty">sem série no período</div>;
  }
  const W = 220;
  const H = 44;
  const max = Math.max(1, ...pts.map(([, v]) => v));
  const x = (i: number) => 3 + (i / Math.max(1, values.length - 1)) * (W - 6);
  const y = (v: number) => H - 4 - (v / max) * (H - 10);
  const line = pts.map(([i, v], idx) => `${idx === 0 ? 'M' : 'L'} ${x(i)} ${y(v)}`).join(' ');
  const last = pts[pts.length - 1];
  return (
    <svg className="md-spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img"
      aria-label="Evolução do alcance da conta no período">
      <path d={`${line} L ${x(last[0])} ${H - 2} L ${x(pts[0][0])} ${H - 2} Z`}
        fill={color} opacity="0.14" />
      <path d={line} fill="none" stroke={color} strokeWidth="2.2"
        strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={x(last[0])} cy={y(last[1])} r="3" fill={color} />
    </svg>
  );
}


/** Resumo concreto escrito no card: total, média/dia e pico com data. */
function SummaryStrip({ items }: {
  items: Array<{ label: string; color: string; summary: SeriesSummary }>;
}) {
  const visible = items.filter(({ summary }) => summary.total !== null);
  if (!visible.length) return null;
  return (
    <div className="md-summary">
      {visible.map(({ label, color, summary }) => (
        <div key={label} className="md-summary-item">
          <small><i style={{ background: color }} />{label}</small>
          <span>
            <strong>{num(summary.total as number)}</strong> no período
            {summary.avgPerDay !== null && (
              <> · média <strong>{num(summary.avgPerDay)}</strong>/dia</>
            )}
            {summary.peak !== null && summary.peakDate && (
              <> · pico <strong>{num(summary.peak)}</strong> em {dayLabel(summary.peakDate)}</>
            )}
          </span>
        </div>
      ))}
    </div>
  );
}

const REACH_COLOR = '#6c5cff';
const VIEWS_COLOR = '#f59e0b';
const FOLLOWERS_COLOR = '#0d9488';
const ENGAGEMENT_COLOR = '#db2777';

export default function MetricsDashboard({ data, clients, focusClientId, network, periodLabel, onReconnectClient, onSyncNow, syncing }: {
  data: DashboardData;
  clients: Client[];
  focusClientId: string;
  network: string;
  periodLabel: string;
  onReconnectClient?: (clientId: string) => void;
  onSyncNow?: () => void;
  syncing?: boolean;
}) {
  const focusClient = clients.find((c) => c.id === focusClientId);
  const networkLabel = network === 'instagram' ? 'Instagram'
    : network === 'facebook_page' ? 'Facebook' : 'Todas as redes';
  const days = useMemo(() => data.daily.map((d: DayPoint) => d.date), [data.daily]);
  const kpis: Array<{
    label: string; icon: string; kpi: KpiValue; format: (v: number) => string; hint: string;
  }> = [
    {
      label: 'Seguidores', icon: 'users', kpi: data.followers, format: num,
      hint: data.followers.deltaAbs !== null
        ? `${data.followers.deltaAbs >= 0 ? '+' : '−'}${num(Math.abs(data.followers.deltaAbs))} no período (líquido)`
        : 'variação com 2+ dias de leitura',
    },
    { label: 'Alcance', icon: 'eye', kpi: data.reach, format: num, hint: 'contas alcançadas no período' },
    { label: 'Visualizações', icon: 'play', kpi: data.views, format: num, hint: 'exibições no período' },
    { label: 'Engajamento', icon: 'heart', kpi: data.engagement, format: num, hint: 'interações no período' },
    { label: 'Posts no período', icon: 'image', kpi: data.postsInPeriod, format: num, hint: 'publicações no recorte' },
    {
      label: 'Taxa de engajamento', icon: 'zap', kpi: data.engagementRate,
      format: pct, hint: 'engajamento ÷ alcance',
    },
  ];
  const unavailable = [...new Set(data.unavailable.map(summarizeUnavailable))];
  const connById = new Map(data.scoped.map((c) => [c.id, c]));

  return (
    <div className="md-root">
      <article className="card md-head">
        <div className="md-head-main">
          <span className="md-head-icon"><Icon name="chart" size={22} /></span>
          <div style={{ minWidth: 0 }}>
            <h2 style={{ margin: 0 }}>
              {focusClient ? focusClient.name : 'Agência / Geral'}
              <span className="md-head-sep">·</span>{networkLabel}
              <span className="md-head-sep">·</span>{periodLabel}
            </h2>
          </div>
        </div>
        <div className="md-head-accounts">
          {data.scoped.map((conn) => (
            <span key={conn.id} className="md-account-chip"
              title={conn.last_sync_at
                ? `Sincronizado ${new Date(conn.last_sync_at).toLocaleString('pt-BR')}`
                : 'Ainda não sincronizado'}>
              <i className={conn.last_sync_at ? 'ok' : 'pending'} />
              <Icon name={networkIcon(conn.asset_type === 'instagram' ? 'Instagram' : 'Facebook')} size={14} />
              {conn.asset_handle ?? conn.asset_name}
            </span>
          ))}
        </div>
      </article>

      <div className="md-kpis">
        {kpis.map(({ label, icon, kpi, format, hint }) => (
          <article key={label} className="md-kpi">
            <div className="md-kpi-top">
              <small>{label}</small>
              <span className="md-kpi-icon"><Icon name={icon} size={16} /></span>
            </div>
            <strong>{kpi.value === null ? '—' : format(kpi.value)}</strong>
            <DeltaChip kpi={kpi} />
            <span className="hint">{kpi.value === null ? 'não veio da Meta neste recorte' : hint}</span>
          </article>
        ))}
      </div>

      <div className="md-charts">
        <article className="card md-chart-card wide">
          <div className="md-card-head">
            <h2>Alcance × Visualizações</h2>
            <div className="md-legend">
              <span><i style={{ background: REACH_COLOR }} />Alcance</span>
              <span><i style={{ background: VIEWS_COLOR }} />Visualizações</span>
            </div>
          </div>
          <SummaryStrip items={[
            { label: 'Alcance', color: REACH_COLOR, summary: data.summaries.reach },
            { label: 'Visualizações', color: VIEWS_COLOR, summary: data.summaries.views },
          ]} />
          <LineChart days={days} series={[
            { label: 'Alcance', color: REACH_COLOR, values: data.daily.map((d) => d.reach) },
            { label: 'Visualizações', color: VIEWS_COLOR, values: data.daily.map((d) => d.views) },
          ]} />
        </article>

        <article className="card md-chart-card">
          <div className="md-card-head">
            <h2>Seguidores</h2>
            <div className="md-legend">
              <span><i style={{ background: FOLLOWERS_COLOR }} />Total no recorte</span>
            </div>
          </div>
          {data.summaries.followers.readings <= 1 ? (
            <div className="md-followers-single">
              <strong>
                {data.summaries.followers.end === null
                  ? '—' : num(data.summaries.followers.end)}
              </strong>
              <span>
                {data.summaries.followers.end === null
                  ? 'Seguidores não vieram da Meta neste recorte ainda.'
                  : `seguidores${data.summaries.followers.lastDate
                    ? ` em ${dayLabel(data.summaries.followers.lastDate)}` : ''} · `
                    + 'o histórico acumula a cada sincronização — '
                    + 'sincronize pra puxar os dias anteriores da Meta.'}
              </span>
            </div>
          ) : (
            <>
              <div className="md-summary">
                <div className="md-summary-item">
                  <small><i style={{ background: FOLLOWERS_COLOR }} />No período</small>
                  <span>
                    {data.summaries.followers.start !== null && (
                      <><strong>{num(data.summaries.followers.start)}</strong>
                      {data.summaries.followers.firstDate
                        ? ` em ${dayLabel(data.summaries.followers.firstDate)}` : ''} → </>
                    )}
                    {data.summaries.followers.end !== null && (
                      <><strong>{num(data.summaries.followers.end)}</strong>
                      {data.summaries.followers.lastDate
                        ? ` em ${dayLabel(data.summaries.followers.lastDate)}` : ''}</>
                    )}
                    {data.summaries.followers.delta !== null && (
                      <> · <strong className={data.summaries.followers.delta >= 0 ? 'up' : 'down'}>
                        {data.summaries.followers.delta >= 0 ? '+' : '−'}
                        {num(Math.abs(data.summaries.followers.delta))}
                      </strong> líquido</>
                    )}
                  </span>
                </div>
              </div>
              <LineChart days={days} height={190} series={[
                { label: 'Seguidores', color: FOLLOWERS_COLOR, values: data.daily.map((d) => d.followers) },
              ]} />
            </>
          )}
        </article>

        <article className="card md-chart-card">
          <div className="md-card-head">
            <h2>Engajamento por dia</h2>
            <div className="md-legend">
              <span><i style={{ background: ENGAGEMENT_COLOR }} />Interações</span>
            </div>
          </div>
          <SummaryStrip items={[
            { label: 'Interações', color: ENGAGEMENT_COLOR, summary: data.summaries.engagement },
          ]} />
          <BarChart days={days} values={data.daily.map((d) => d.engagement)}
            color={ENGAGEMENT_COLOR} />
          <p className="hint md-chart-foot">
            {days.length ? `${dayLabel(days[0])} a ${dayLabel(days[days.length - 1])}` : ''}
          </p>
        </article>
      </div>

      <article className="card">
        <div className="md-card-head">
          <h2>Por conta</h2>
          <span className="hint" style={{ fontSize: 13 }}>
            separadas por rede e cliente · {periodLabel}
          </span>
        </div>
        <div className="md-accounts">
          {data.byAccount.map((account) => {
            const { conn } = account;
            const client = clients.find((c) => c.id === conn.client_id);
            const meta = client ? parseClientMeta(client.notes) : null;
            const initials = (client?.name ?? conn.asset_name)
              .split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
            return (
              <div key={conn.id} className={`md-account${account.empty ? ' empty' : ''}`}>
                <div className="md-account-head">
                  <span className={`md-avatar${meta?.logoUrl ? ' has-logo' : ''}`}
                    style={meta?.logoUrl ? undefined
                      : { background: client?.color ?? 'var(--surface2)' }}>
                    {meta?.logoUrl
                      ? <ClientLogo src={meta.logoUrl} bg={meta.logoBg} />
                      : <span>{initials}</span>}
                    <i className="md-avatar-net">
                      <Icon name={networkIcon(conn.asset_type === 'instagram' ? 'Instagram' : 'Facebook')} size={12} />
                    </i>
                  </span>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <strong className="md-account-name">{conn.asset_name}</strong>
                    <div className="hint" style={{ fontSize: 13 }}>
                      {conn.asset_type === 'instagram' ? 'Instagram' : 'Facebook'}
                      {conn.asset_handle ? ` · ${conn.asset_handle}` : ''}
                      {' · '}{client ? client.name : 'Sem vínculo'}
                    </div>
                    <div className="hint" style={{ fontSize: 12 }}>
                      {conn.last_sync_at
                        ? `sincronizado ${new Date(conn.last_sync_at).toLocaleString('pt-BR')}`
                        : 'ainda não sincronizado'}
                    </div>
                  </div>
                </div>
                {account.empty ? (
                  <div className="md-account-empty">
                    <Icon name="moon" size={18} />
                    <div>
                      <strong>Sem movimento neste período</strong>
                      <span>
                        {conn.last_sync_at
                          ? 'A conta sincronizou, mas a Meta não entregou números aqui — conta parada ou sem publicações no recorte.'
                          : 'Sincronize pra buscar os números desta conta.'}
                      </span>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="md-account-nums">
                      <div><small>Seguidores</small>
                        <strong>{account.followers === null ? '—' : num(account.followers)}</strong>
                        {account.followersDelta !== null && (
                          <span className={account.followersDelta >= 0 ? 'up' : 'down'}>
                            {account.followersDelta >= 0 ? '▲' : '▼'} {num(Math.abs(account.followersDelta))}
                          </span>
                        )}
                      </div>
                      <div><small>Alcance</small>
                        <strong>{account.reach === null ? '—' : num(account.reach)}</strong></div>
                      <div><small>Visualizações</small>
                        <strong>{account.views === null ? '—' : num(account.views)}</strong></div>
                      <div><small>Engajamento</small>
                        <strong>{account.engagement === null ? '—' : num(account.engagement)}</strong>
                        {account.engagementRate !== null && (
                          <span>{pct(account.engagementRate)} do alcance</span>
                        )}
                      </div>
                    </div>
                    <Sparkline values={account.spark}
                      color={conn.asset_type === 'instagram' ? ENGAGEMENT_COLOR : '#2563eb'} />
                  </>
                )}
              </div>
            );
          })}
        </div>
      </article>

      <article className="card">
        <div className="md-card-head">
          <h2>Stories</h2>
          <span className="hint" style={{ fontSize: 13 }}>
            {data.stories.count > 0
              ? `${data.stories.count} no período`
                + (data.stories.reach !== null ? ` · alcance ${num(data.stories.reach)}` : '')
                + (data.stories.views !== null ? ` · visualizações ${num(data.stories.views)}` : '')
                + (data.stories.replies !== null ? ` · respostas ${num(data.stories.replies)}` : '')
              : 'Instagram · sincronizados enquanto ativos'}
          </span>
        </div>
        {data.stories.items.length === 0 ? (
          <div className="md-chart-empty">
            Nenhum Story ativo na última sincronização neste recorte — Story
            expira em 24h e a Meta só entrega os insights enquanto ele está
            ativo. Sincronize com Story no ar que ele fica guardado aqui.
          </div>
        ) : (
          <div className="md-stories">
            {data.stories.items.map((story) => {
              const conn = connById.get(story.connection_id);
              const nums: Array<[string, number | null]> = [
                ['Alcance', story.reach], ['Visualizações', story.views],
                ['Respostas', story.replies], ['Avançou', story.tapsForward],
                ['Voltou', story.tapsBack], ['Saídas', story.exits],
              ];
              return (
                <div key={story.id} className="md-story">
                  {story.thumbnail_url
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={story.thumbnail_url} alt="" className="md-story-thumb" />
                    : (
                      <span className="md-story-thumb placeholder">
                        <Icon name="image" size={20} />
                      </span>
                    )}
                  <div className="md-story-main">
                    <div className="hint" style={{ fontSize: 12.5 }}>
                      {conn ? `${conn.asset_handle ?? conn.asset_name} · ` : ''}
                      {story.published_at
                        ? new Date(story.published_at).toLocaleString('pt-BR')
                        : ''}
                    </div>
                    <div className="md-story-nums">
                      {nums.filter(([, v]) => v !== null).map(([label, v]) => (
                        <span key={label}>{label} <strong>{num(v as number)}</strong></span>
                      ))}
                      {nums.every(([, v]) => v === null) && (
                        <span>insights não vieram da Meta neste Story</span>
                      )}
                    </div>
                  </div>
                  {story.permalink && (
                    <a className="button ghost small" href={story.permalink}
                      target="_blank" rel="noreferrer">Abrir</a>
                  )}
                </div>
              );
            })}
          </div>
        )}
        <p className="hint md-chart-foot">
          Story expira em 24h: a Meta só entrega insight enquanto ativo/recente;
          o que sincronizar fica guardado no histórico.
        </p>
      </article>

      <div className="md-bottom">
        <article className="card md-ranking">
          <div className="md-card-head">
            <h2>Posts em destaque</h2>
            <span className="hint" style={{ fontSize: 13 }}>publicação a publicação, por engajamento no período</span>
          </div>
          {data.ranking.length === 0 ? (
            <div className="md-chart-empty">
              Nenhum post sincronizado neste período. Sincronize ou amplie o recorte.
            </div>
          ) : (
            <ol className="md-rank-list">
              {data.ranking.map((post, index) => {
                const conn = connById.get(post.connection_id);
                const maxScore = Math.max(1, ...data.ranking.map((p) => p.score ?? 0));
                return (
                  <li key={post.id} className="md-rank-item">
                    <span className={`md-rank-pos${index < 3 ? ' top' : ''}`}>{index + 1}</span>
                    {post.thumbnail_url
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={post.thumbnail_url} alt="" className="md-rank-thumb" />
                      : (
                        <span className="md-rank-thumb placeholder">
                          <Icon name="image" size={20} />
                        </span>
                      )}
                    <div className="md-rank-main">
                      <div className="md-rank-caption">
                        {post.caption?.split('\n')[0] || post.media_type || 'Post'}
                      </div>
                      <div className="hint" style={{ fontSize: 12.5 }}>
                        {conn
                          ? `${conn.asset_type === 'instagram' ? 'Instagram' : 'Facebook'} · ${conn.asset_handle ?? conn.asset_name} · `
                          : ''}
                        {post.published_at
                          ? new Date(post.published_at).toLocaleDateString('pt-BR')
                          : ''}
                      </div>
                      <div className="md-rank-bar">
                        <span style={{ width: `${((post.score ?? 0) / maxScore) * 100}%` }} />
                      </div>
                      <div className="md-post-grid">
                        {([
                          ['Alcance', post.reach], ['Visualizações', post.views],
                          ['Curtidas', post.likes], ['Comentários', post.comments],
                          ['Compartilhamentos', post.shares], ['Salvamentos', post.saved],
                        ] as Array<[string, number | null]>).map(([label, value]) => (
                          <div key={label} className="md-post-stat">
                            <small>{label}</small>
                            <strong>{value === null ? '—' : num(value)}</strong>
                          </div>
                        ))}
                        <div className="md-post-stat">
                          <small>Taxa de engajamento</small>
                          <strong>
                            {post.engagementRate === null ? '—' : pct(post.engagementRate)}
                          </strong>
                        </div>
                        <div className="md-post-stat total">
                          <small>Interações</small>
                          <strong>{post.score === null ? '—' : num(post.score)}</strong>
                        </div>
                      </div>
                      {post.reach !== null && post.views === null && (
                        <div className="hint" style={{ fontSize: 12 }}>
                          {data.unavailable.some((item) => item.startsWith('Visualizações por publicação'))
                            ? 'Visualizações: a Meta não entregou por publicação neste formato na última sincronização — a resposta dela está no diagnóstico em “O que a Meta não entregou”.'
                            : 'Visualizações entram na próxima sincronização.'}
                        </div>
                      )}
                      {post.reach === null && post.views === null && (
                        <div className="hint" style={{ fontSize: 12 }}>
                          {data.unavailable.some((item) => item.startsWith('Insights por publicação') && (!conn || item.includes(`(${conn.asset_name})`) || !item.includes('(')))
                            ? 'A Meta não entregou alcance/visualizações desta conta na última sincronização — o motivo está em “O que a Meta não entregou”.'
                            : 'Alcance/visualizações/salvamentos entram na próxima sincronização com insights por publicação.'}
                        </div>
                      )}
                    </div>
                    {post.permalink && (
                      <a className="button ghost small" href={post.permalink}
                        target="_blank" rel="noreferrer">Abrir</a>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </article>

        {(unavailable.length > 0 || data.ranking.some((post) => post.reach === null && post.views === null)) && (
          <article className="card md-unavailable">
            <h2>O que a Meta não entregou</h2>
            <p className="hint" style={{ fontSize: 13 }}>
              Sem inventar número: o que faltar aqui aparece como “—” nos cards.
            </p>
            {onSyncNow && (
              <button type="button" className="button small" style={{ marginTop: 8 }}
                onClick={onSyncNow}>
                {syncing ? 'Sincronizando…' : 'Sincronizar agora'}
              </button>
            )}
            <ul>
              {unavailable.map((item) => {
                const raw = data.unavailable.find((r) => summarizeUnavailable(r) === item) ?? item;
                const detail = raw.includes(' — detalhe: ')
                  ? raw.split(' — detalhe: ').slice(1).join(' — detalhe: ')
                  : null;
                const conn = data.scoped.find((c) => raw.includes(`(${c.asset_name})`));
                const client = conn?.client_id
                  ? clients.find((c) => c.id === conn.client_id)
                  : undefined;
                const needsReconnect = /Reconecte esta conta/.test(raw);
                return (
                  <li key={item}>
                    <span>{item}</span>
                    {needsReconnect && client && onReconnectClient && (
                      <button type="button" className="button small"
                        onClick={() => onReconnectClient(client.id)}>
                        Reconectar {client.name}
                      </button>
                    )}
                    {detail && (
                      <details className="md-diag">
                        <summary>Diagnóstico da última sincronização</summary>
                        <p className="md-diag-text">{detail}</p>
                        <button type="button" className="button ghost small"
                          onClick={() => { void navigator.clipboard?.writeText(raw); }}>
                          Copiar diagnóstico
                        </button>
                      </details>
                    )}
                  </li>
                );
              })}
            </ul>
          </article>
        )}
      </div>
    </div>
  );
}
