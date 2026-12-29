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
import { metricsCallApi } from '@/lib/metricsApi';
import { niceAxis, niceAxisRange } from '@/lib/chartTicks';
import { parseClientMeta, type Client } from '@/types/domain';
import type {
  AudienceBreakdowns, AudienceSlice, DashboardData, DayPoint, KpiValue,
  ManualPostAudience, SeriesSummary,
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
  /** Linha de fundo (média do período): tracejada, sem área. */
  dashed?: boolean;
}

/** Gráfico de linhas SVG com área, grade, eixos e tooltip por dia. */
function LineChart({ days, series, height = 190, area = true }: {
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
  // Eixo Y de níveis adaptativos "bonitos" (Gabriel, 29/12:
  // 0, 50, 100, 150, 200…), topo arredondado cobrindo o máximo —
  // montante alto do nada não corta nem repete rótulo.
  const span = Math.max(1, maxRaw - minRaw);
  const anchored = series.length === 1 && minRaw > span * 2;
  const axis = anchored
    ? niceAxisRange(Math.max(0, minRaw - span * 0.25), maxRaw)
    : { min: 0, ...niceAxis(maxRaw) };
  const yMin = axis.min;
  const yMax = axis.max;
  const ticks = axis.ticks;
  const x = (i: number) => pad.l + (days.length <= 1 ? innerW / 2 : (i / (days.length - 1)) * innerW);
  const y = (v: number) => pad.t + innerH - ((v - yMin) / (yMax - yMin)) * innerH;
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
                {area && !s.dashed && pts.length > 1 && (
                  <path
                    d={`${smooth(pts)} L ${pts[pts.length - 1][0]} ${pad.t + innerH} L ${pts[0][0]} ${pad.t + innerH} Z`}
                    fill={`url(#md-grad-${s.label.replace(/\W+/g, '')})`} />
                )}
                <path d={smooth(pts)} fill="none" stroke={s.color}
                  strokeWidth={s.dashed ? 2 : 2.6}
                  strokeDasharray={s.dashed ? '7 6' : undefined}
                  opacity={s.dashed ? 0.75 : 1}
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

/** Barras de audiência: fatia, valor e % do total entregue. */
function AudienceBars({ title, icon, slices }: {
  title: string; icon: string; slices: AudienceSlice[];
}) {
  if (!slices.length) return null;
  const total = slices.reduce((a, s) => a + s.value, 0);
  const max = Math.max(1, ...slices.map((s) => s.value));
  return (
    <div className="md-aud-block">
      <h3><Icon name={icon} size={14} />{title}</h3>
      <div className="md-aud-rows">
        {slices.map((slice) => (
          <div key={slice.label} className="md-aud-row">
            <span className="md-aud-label" title={slice.label}>{slice.label}</span>
            <span className="md-aud-track">
              <span style={{ width: `${(slice.value / max) * 100}%` }} />
            </span>
            <strong>{num(slice.value)}</strong>
            <small>{total > 0 ? pct((slice.value / total) * 100) : '—'}</small>
          </div>
        ))}
      </div>
    </div>
  );
}

function AudienceGroup({ title, data }: { title: string; data: AudienceBreakdowns }) {
  const blocks: Array<[string, string, AudienceSlice[]]> = [
    ['Idade', 'calendar', data.age],
    ['Gênero', 'users', data.gender],
    ['Cidade', 'pin', data.city],
    ['País', 'globe', data.country],
  ];
  if (!blocks.some(([, , slices]) => slices.length)) return null;
  return (
    <div className="md-aud-group">
      <h3 className="md-aud-group-title">{title}</h3>
      <div className="md-aud-grid">
        {blocks.map(([label, icon, slices]) => (
          <AudienceBars key={label} title={label} icon={icon} slices={slices} />
        ))}
      </div>
    </div>
  );
}

/** Seguidores x não seguidores: barra dividida com % dos conhecidos. */
function FollowSplit({ label, followers, nonFollowers, unknown }: {
  label: string;
  followers: number | null;
  nonFollowers: number | null;
  unknown: number | null;
}) {
  if (followers === null && nonFollowers === null) return null;
  const known = (followers ?? 0) + (nonFollowers ?? 0);
  const followerPct = known > 0 ? ((followers ?? 0) / known) * 100 : 0;
  return (
    <div className="md-aud-split">
      <div className="md-aud-split-head">
        <span><Icon name="users" size={14} />{label}</span>
        <small>
          seguidores <strong>{followers === null ? '—' : num(followers)}</strong>
          {known > 0 && <> ({pct(followerPct)})</>}
          {' · '}não seguidores{' '}
          <strong>{nonFollowers === null ? '—' : num(nonFollowers)}</strong>
          {known > 0 && <> ({pct(100 - followerPct)})</>}
          {unknown !== null && unknown > 0 && <> · sem classificação {num(unknown)}</>}
        </small>
      </div>
      <div className="md-aud-split-track" aria-hidden="true">
        <span className="followers" style={{ width: `${followerPct}%` }} />
        <span className="non" style={{ width: `${100 - followerPct}%` }} />
      </div>
    </div>
  );
}

/** Audiência micro igual ao app (Gabriel, 29/12 print Audience):
 * Quem visualizou (seguidores x não, %) + Detalhes do público
 * Idade/País/Gênero/Cidade em %. A API oficial não entrega isso por
 * mídia; vem importado do app e rotulado, nunca inventado. */
function ManualAudienceBars({ title, icon, slices }: {
  title: string; icon: string; slices: AudienceSlice[];
}) {
  if (!slices.length) return null;
  return (
    <div className="md-aud-block">
      <h3><Icon name={icon} size={14} />{title}</h3>
      <div className="md-aud-rows">
        {slices.map((slice) => (
          <div key={slice.label} className="md-aud-row manual">
            <span className="md-aud-label" title={slice.label}>{slice.label}</span>
            <span className="md-aud-track">
              <span style={{ width: `${Math.min(100, slice.value)}%` }} />
            </span>
            <strong>{pct(slice.value)}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}
function ManualPostAudienceView({ manual }: { manual: ManualPostAudience }) {
  const f = manual.followersPct;
  const n = manual.nonFollowersPct;
  return (
    <div className="md-aud-group">
      <h3 className="md-aud-group-title">
        Quem visualizou seu post · importado do app em {dayLabel(manual.date)}
      </h3>
      {(f !== null || n !== null) && (
        <div className="md-aud-split">
          <div className="md-aud-split-head">
            <span><Icon name="users" size={14} />Seguidores x não seguidores</span>
            <small>seguidores <strong>{f === null ? '—' : pct(f)}</strong>
              {' · '}não seguidores <strong>{n === null ? '—' : pct(n)}</strong></small>
          </div>
          <div className="md-aud-split-track" aria-hidden="true">
            <span className="followers" style={{ width: `${f ?? 0}%` }} />
            <span className="non" style={{ width: `${n ?? 0}%` }} />
          </div>
        </div>
      )}
      <div className="md-aud-grid">
        <ManualAudienceBars title="Idade" icon="calendar" slices={manual.age} />
        <ManualAudienceBars title="País" icon="globe" slices={manual.country} />
        <ManualAudienceBars title="Gênero" icon="users" slices={manual.gender} />
        <ManualAudienceBars title="Cidade" icon="pin" slices={manual.city} />
      </div>
    </div>
  );
}
const AGE_BANDS = ['13-17', '18-24', '25-34', '35-44', '45-54', '55-64', '65+'];
function ManualAudienceForm({ postId, current, onSaved }: {
  postId: string;
  current: ManualPostAudience | null;
  onSaved: (manual: ManualPostAudience) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const initial = (label: string, slices?: AudienceSlice[]) =>
    slices?.find((s) => s.label === label)?.value?.toString().replace('.', ',') ?? '';
  const [followers, setFollowers] = useState(current?.followersPct?.toString().replace('.', ',') ?? '');
  const [nonFollowers, setNonFollowers] = useState(current?.nonFollowersPct?.toString().replace('.', ',') ?? '');
  const [age, setAge] = useState<Record<string, string>>(() =>
    Object.fromEntries(AGE_BANDS.map((b) => [b, initial(b, current?.age)])));
  const [gender, setGender] = useState<Record<string, string>>(() => ({
    Feminino: initial('Feminino', current?.gender),
    Masculino: initial('Masculino', current?.gender),
    'Não informado': initial('Não informado', current?.gender),
  }));
  const [country, setCountry] = useState(() =>
    (current?.country ?? []).map((s) => `${s.label} ${s.value.toString().replace('.', ',')}`).join('\n'));
  const [city, setCity] = useState(() =>
    (current?.city ?? []).map((s) => `${s.label} ${s.value.toString().replace('.', ',')}`).join('\n'));
  const parseLines = (text: string) => text.split('\n').map((line) => {
    const match = line.trim().match(/^(.*?)[\s:]+([\d.,]+)\s*%?$/);
    return match ? { label: match[1].trim(), value: match[2] } : null;
  }).filter(Boolean);
  const save = async () => {
    setBusy(true); setError('');
    const { body } = await metricsCallApi('/api/metrics/meta/post-audience', {
      method: 'POST',
      body: JSON.stringify({
        postId, followersPct: followers, nonFollowersPct: nonFollowers,
        age: AGE_BANDS.map((label) => ({ label, value: age[label] })).filter((x) => x.value),
        gender: Object.entries(gender).map(([label, value]) => ({ label, value })).filter((x) => x.value),
        country: parseLines(country), city: parseLines(city),
      }),
    });
    setBusy(false);
    if (body.ok && body.manual) {
      onSaved(body.manual as ManualPostAudience);
      setOpen(false);
    } else {
      setError(typeof body.message === 'string' ? body.message : 'Não consegui salvar.');
    }
  };
  if (!open) {
    return (
      <button type="button" className="button ghost small" onClick={() => setOpen(true)}>
        <Icon name="users" size={14} />
        {current ? 'Atualizar audiência do app' : 'Importar audiência do app'}
      </button>
    );
  }
  const field = (label: string, value: string, set: (v: string) => void) => (
    <label key={label} className="md-manual-field">{label}
      <input inputMode="decimal" value={value} placeholder="0,0"
        onChange={(e) => set(e.target.value)} />
    </label>
  );
  return (
    <div className="md-manual-form">
      <p className="hint" style={{ margin: 0, lineHeight: 1.6 }}>
        No Instagram: abra o post → Ver insights → Audience. Cole os %
        de Quem visualizou e Detalhes do público (Idade, País, Gênero).
        Fica rotulado como importado do app e o sync não apaga.
      </p>
      <div className="md-manual-grid">
        {field('Seguidores %', followers, setFollowers)}
        {field('Não seguidores %', nonFollowers, setNonFollowers)}
        {AGE_BANDS.map((band) => field(`Idade ${band} %`, age[band],
          (v) => setAge({ ...age, [band]: v })))}
        {Object.keys(gender).map((label) => field(`${label} %`, gender[label],
          (v) => setGender({ ...gender, [label]: v })))}
      </div>
      <div className="md-manual-grid">
        <label className="md-manual-field">País (um por linha: Brasil 98,5)
          <textarea rows={3} value={country} onChange={(e) => setCountry(e.target.value)} />
        </label>
        <label className="md-manual-field">Cidade (um por linha: Campo Grande 40,0)
          <textarea rows={3} value={city} onChange={(e) => setCity(e.target.value)} />
        </label>
      </div>
      {error && <p className="hint" style={{ margin: 0 }}>{error}</p>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="button small" disabled={busy} onClick={save}>
          {busy ? 'Salvando…' : 'Salvar audiência'}
        </button>
        <button type="button" className="button ghost small" disabled={busy}
          onClick={() => setOpen(false)}>Cancelar</button>
      </div>
    </div>
  );
}

const REACH_COLOR = '#6c5cff';
const VIEWS_COLOR = '#f59e0b';
const FOLLOWERS_COLOR = '#0d9488';
const ENGAGEMENT_COLOR = '#8d8dfc';

export default function MetricsDashboard({ data, clients, focusClientId, network, periodLabel }: {
  data: DashboardData;
  clients: Client[];
  focusClientId: string;
  network: string;
  periodLabel: string;
}) {
  const focusClient = clients.find((c) => c.id === focusClientId);
  // Modo dos Posts em destaque (Gabriel, 29/12 — só interno):
  // Engajamento (atual) x Audiência daquela publicação.
  const [postMode, setPostMode] = useState<'engajamento' | 'audiencia'>('engajamento');
  const [manualByPost, setManualByPost] = useState<Record<string, ManualPostAudience>>({});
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
    { label: 'Alcance', icon: 'chart', kpi: data.reach, format: num, hint: 'contas alcançadas no período' },
    { label: 'Visualizações', icon: 'play', kpi: data.views, format: num, hint: 'exibições no período' },
    { label: 'Engajamento', icon: 'heart', kpi: data.engagement, format: num, hint: 'interações no período' },
    // Gabriel, 2026-12-29: sem card 'Posts no período' no gestor
    // (portal/PDF mantêm o deles); 9 KPIs fecham 3x3 sem sobra.
    {
      label: 'Taxa de engajamento', icon: 'zap', kpi: data.engagementRate,
      format: pct, hint: 'engajamento ÷ alcance',
    },
    {
      label: 'Visitas ao perfil', icon: 'eye', kpi: data.profileVisits, format: num,
      hint: data.profileVisitsSource === 'publicações'
        ? 'vindas das publicações do período' : 'visitas ao perfil no período',
    },
    {
      label: 'Novos seguidores', icon: 'users', kpi: data.newFollowers, format: num,
      hint: data.newFollowersSource === 'publicações'
        ? 'vindos das publicações do período'
        : data.newFollowersSource === 'variação'
          ? 'variação líquida de seguidores no período'
          : 'entraram no período',
    },
    {
      label: 'Toques no link da bio', icon: 'link', kpi: data.bioLinkClicks, format: num,
      hint: data.bioLinkClicksSource === 'conta'
        ? 'total da conta no período (a Meta não entregou por publicação)'
        : data.profileLinksTaps.value !== null
          ? `+ ${num(data.profileLinksTaps.value)} toques nos links do perfil`
          : 'vindos das publicações do período',
    },
    {
      label: 'Reposts', icon: 'repeat', kpi: data.reposts, format: num,
      hint: data.repostsSource === 'conta'
        ? 'total da conta no período' : 'vindos das publicações do período',
    },
  ];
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
              <LineChart days={days} height={165} series={[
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
              <span><i className="md-legend-dashed" />Média do período</span>
            </div>
          </div>
          <SummaryStrip items={[
            { label: 'Interações', color: ENGAGEMENT_COLOR, summary: data.summaries.engagement },
          ]} />
          {(() => {
            const vals = data.daily.map((d) => d.engagement);
            const present = vals.filter((v): v is number => v !== null);
            const avg = present.length
              ? present.reduce((a, b) => a + b, 0) / present.length : null;
            return (
              <LineChart days={days} height={165} series={[
                ...(avg !== null && present.length > 1 ? [{
                  label: `Média do período (${num(Math.round(avg))}/dia)`,
                  color: 'var(--dim)', dashed: true,
                  values: days.map(() => avg),
                }] : []),
                { label: 'Interações', color: ENGAGEMENT_COLOR, values: vals },
              ]} />
            );
          })()}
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
                      <div><small>Visitas ao perfil</small>
                        <strong>{account.profileVisits === null ? '—' : num(account.profileVisits)}</strong></div>
                      <div><small>Novos seguidores</small>
                        <strong>{account.newFollowers === null ? '—' : num(account.newFollowers)}</strong></div>
                      <div><small>Toques no link da bio{account.bioLinkClicksSource === 'conta' ? ' (total da conta)' : ''}</small>
                        <strong>{account.bioLinkClicks === null ? '—' : num(account.bioLinkClicks)}</strong></div>
                      <div><small>Toques nos links do perfil</small>
                        <strong>{account.profileLinksTaps === null ? '—' : num(account.profileLinksTaps)}</strong></div>
                      <div><small>Reposts</small>
                        <strong>{account.reposts === null ? '—' : num(account.reposts)}</strong></div>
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

      {/* Audiência (Gabriel, 2026-12-29): leitura mais recente, sem
          notas técnicas nem histórico; card também no portal. */}
      <article className="card md-audience">
        <div className="md-card-head">
          <h2>Audiência</h2>
          <span className="hint" style={{ fontSize: 13 }}>
            quem segue, quem engaja e de onde vem · leitura mais recente
            sincronizada
          </span>
        </div>
        <div className="md-aud-accounts">
          {data.audience.map(({ conn, audience }) => {
            const hasData = Boolean(audience && (
              [...audience.followers.age, ...audience.followers.gender,
                ...audience.followers.city, ...audience.followers.country,
                ...audience.engaged.age, ...audience.engaged.gender,
                ...audience.engaged.city, ...audience.engaged.country,
                ...(audience.reached?.age ?? []), ...(audience.reached?.gender ?? []),
                ...(audience.reached?.city ?? []), ...(audience.reached?.country ?? [])].length
              || (audience.followType && Object.values(audience.followType)
                .some((v) => v !== null))));
            return (
              <section key={conn.id} className="md-aud-account">
                <div className="md-aud-account-head">
                  <Icon name={networkIcon(conn.asset_type === 'instagram' ? 'Instagram' : 'Facebook')} size={16} />
                  <strong>{conn.asset_handle ?? conn.asset_name}</strong>
                  <span className="hint">
                    {conn.asset_type === 'instagram' ? 'Instagram' : 'Facebook'}
                    {audience ? ` · leitura de ${dayLabel(audience.date)}` : ''}
                  </span>
                </div>
                {!audience ? (
                  <div className="md-chart-empty">
                    Audiência entra na próxima sincronização — sincronize
                    pra buscar idade, gênero, cidade, país e seguidores
                    x não seguidores desta conta.
                  </div>
                ) : !hasData ? (
                  <div className="md-chart-empty">
                    Audiência disponível quando a conta tiver volume
                    suficiente.
                  </div>
                ) : (
                  <>
                    {audience.followType && (
                      <div className="md-aud-splits">
                        <FollowSplit label="Alcance · seguidores x não seguidores (30 dias)"
                          followers={audience.followType.reachFollowers}
                          nonFollowers={audience.followType.reachNonFollowers}
                          unknown={audience.followType.reachUnknown} />
                        <FollowSplit label="Visualizações · seguidores x não seguidores (30 dias)"
                          followers={audience.followType.viewsFollowers}
                          nonFollowers={audience.followType.viewsNonFollowers}
                          unknown={audience.followType.viewsUnknown} />
                      </div>
                    )}
                    {audience.reached && (
                      <AudienceGroup title="Quem visualizou (últimos 30 dias)" data={audience.reached} />
                    )}
                    <AudienceGroup title="Seguidores" data={audience.followers} />
                    <AudienceGroup title="Quem engajou (últimos 30 dias)" data={audience.engaged} />
                  </>
                )}
              </section>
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
            <h2>Posts em destaque · {postMode === 'engajamento' ? 'Engajamento' : 'Audiência'}</h2>
            <span className="hint" style={{ fontSize: 13 }}>
              {postMode === 'engajamento'
                ? 'publicação a publicação, por engajamento no período'
                : 'audiência de cada publicação, leitura mais recente'}
            </span>
            <button type="button" className="button ghost small"
              onClick={() => setPostMode(postMode === 'engajamento' ? 'audiencia' : 'engajamento')}>
              <Icon name={postMode === 'engajamento' ? 'users' : 'heart'} size={14} />
              {postMode === 'engajamento' ? 'Ver Audiência' : 'Ver Engajamento'}
            </button>
          </div>
          {postMode === 'audiencia' && data.ranking.length > 0 && (
            <p className="hint" style={{ fontSize: 12.5, margin: '0 0 10px', lineHeight: 1.6 }}>
              Cada card traz a audiência daquela publicação. Idade, gênero
              e país por post o app mostra, mas a API oficial não entrega
              por mídia — importe os % do app em cada post; a audiência
              da conta (quem visualizou) fica uma vez só, na subseção
              Audiência.
            </p>
          )}
          {data.ranking.length === 0 ? (
            <div className="md-chart-empty">
              Nenhum post sincronizado neste período. Sincronize ou amplie o recorte.
            </div>
          ) : (
            <ol className="md-rank-list">
              {data.ranking.map((post, index) => {
                const conn = connById.get(post.connection_id);
                const maxScore = Math.max(1, ...data.ranking.map((p) => p.score ?? 0));
                const tall = post.media_type === 'VIDEO';
                const thumb = post.thumbnail_url
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={post.thumbnail_url} alt="" className="md-rank-thumb" />
                  : (
                    <span className="md-rank-thumb placeholder">
                      <Icon name="image" size={24} />
                    </span>
                  );
                return (
                  <li key={post.id} className="md-rank-item">
                    {/* Gabriel, 2026-12-29: número sobe pra junto do título,
                        imagem maior embaixo do número, na proporção do
                        formato; "Abrir" sai do card e aparece sobre a
                        imagem (hover desktop / pressionar mobile), ela
                        inteira na cor do sistema. Clicar abre. */}
                    <div className="md-rank-head">
                      <span className={`md-rank-pos${index < 3 ? ' top' : ''}`}>{index + 1}</span>
                      <div className="md-rank-titlewrap">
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
                      </div>
                    </div>
                    <div className="md-rank-body">
                      {post.permalink ? (
                        <a className={`md-rank-thumb-link${tall ? ' tall' : ''}`}
                          href={post.permalink} target="_blank" rel="noreferrer"
                          aria-label="Abrir publicação">
                          {thumb}
                          <span className="md-rank-open">Abrir</span>
                        </a>
                      ) : (
                        <span className={`md-rank-thumb-link${tall ? ' tall' : ''}`}>{thumb}</span>
                      )}
                    <div className="md-rank-main">
                      {postMode === 'audiencia' ? (() => {
                        const aud = post.audience;
                        const hasSplit = Boolean(aud && (
                          aud.reachFollowers !== null || aud.reachNonFollowers !== null
                          || aud.viewsFollowers !== null || aud.viewsNonFollowers !== null));
                        const hasDemo = Boolean(aud && (
                          aud.age.length || aud.gender.length
                          || aud.city.length || aud.country.length));
                        // Grade completa do que é DESTE post (Gabriel,
                        // 2026-12-29): alcance/visualizações, split
                        // seguidores x não seguidores se a Meta
                        // entregar na mídia, visitas/novos/link e
                        // conversões derivadas rotuladas. Sem texto de
                        // desculpa repetido — a nota fica uma vez no
                        // topo da seção; conta nunca repetida por post.
                        const tiles: Array<[string, string, string]> = [
                          ['Alcance', 'chart', post.reach === null ? '—' : num(post.reach)],
                          ['Visualizações', 'play', post.views === null ? '—' : num(post.views)],
                          ['Alcance · seguidores', 'users',
                            aud?.reachFollowers == null ? '—' : num(aud.reachFollowers)],
                          ['Alcance · não seguidores', 'users',
                            aud?.reachNonFollowers == null ? '—' : num(aud.reachNonFollowers)],
                          ['Visualizações · seguidores', 'play',
                            aud?.viewsFollowers == null ? '—' : num(aud.viewsFollowers)],
                          ['Visualizações · não seguidores', 'play',
                            aud?.viewsNonFollowers == null ? '—' : num(aud.viewsNonFollowers)],
                          ['Visitas ao perfil', 'eye',
                            post.profileVisits === null ? '—' : num(post.profileVisits)],
                          ['Novos seguidores', 'users',
                            post.follows === null ? '—' : num(post.follows)],
                          ['Toques no link da bio', 'link',
                            post.bioLinkClicks === null ? '—' : num(post.bioLinkClicks)],
                          ['Conversão visita → seguidor (derivado)', 'zap',
                            post.visitToFollowerRate === null ? '—' : pct(post.visitToFollowerRate)],
                          ['Alcance → visita ao perfil (derivado)', 'eye',
                            post.reachToVisitRate === null ? '—' : pct(post.reachToVisitRate)],
                          ['Visita → link da bio (derivado)', 'link',
                            post.visitToBioLinkRate === null ? '—' : pct(post.visitToBioLinkRate)],
                        ];
                        return (
                          <div className="md-aud-account">
                            {hasSplit && aud && (
                              <div className="md-aud-splits">
                                <FollowSplit label="Alcance · seguidores x não seguidores"
                                  followers={aud.reachFollowers}
                                  nonFollowers={aud.reachNonFollowers}
                                  unknown={aud.reachUnknown} />
                                <FollowSplit label="Visualizações · seguidores x não seguidores"
                                  followers={aud.viewsFollowers}
                                  nonFollowers={aud.viewsNonFollowers}
                                  unknown={aud.viewsUnknown} />
                              </div>
                            )}
                            {(manualByPost[post.id] ?? aud?.manual) && (
                              <ManualPostAudienceView
                                manual={(manualByPost[post.id] ?? aud?.manual) as ManualPostAudience} />
                            )}
                            <ManualAudienceForm postId={post.id}
                              current={manualByPost[post.id] ?? aud?.manual ?? null}
                              onSaved={(manual) => setManualByPost({ ...manualByPost, [post.id]: manual })} />
                            <div className="md-post-grid">
                              {tiles.map(([label, icon, value]) => (
                                <div key={label} className="md-post-stat">
                                  <small><Icon name={icon} size={12} />{label}</small>
                                  <strong>{value}</strong>
                                </div>
                              ))}
                            </div>
                            {hasDemo && aud && (
                              <AudienceGroup title="Quem foi alcançado"
                                data={{ age: aud.age, gender: aud.gender, city: aud.city, country: aud.country }} />
                            )}
                          </div>
                        );
                      })() : (<>
                      <div className="md-post-grid">
                        {([
                          ['Alcance', 'chart', post.reach],
                          ['Visualizações', 'play', post.views],
                          ['Curtidas', 'heart', post.likes],
                          ['Comentários', 'message', post.comments],
                          ['Compartilhamentos', 'shareArrow', post.shares],
                          ['Salvamentos', 'bookmark', post.saved],
                          ['Visitas ao perfil', 'eye', post.profileVisits],
                          ['Novos seguidores', 'users', post.follows],
                          ['Toques no link da bio', 'link', post.bioLinkClicks],
                          ['Reposts', 'repeat', post.reposts],
                        ] as Array<[string, string, number | null]>).map(([label, icon, value]) => (
                          <div key={label} className="md-post-stat">
                            <small><Icon name={icon} size={12} />{label}</small>
                            <strong>{value === null ? '—' : num(value)}</strong>
                          </div>
                        ))}
                        <div className="md-post-stat">
                          <small><Icon name="zap" size={12} />Taxa de engajamento</small>
                          <strong>
                            {post.engagementRate === null ? '—' : pct(post.engagementRate)}
                          </strong>
                        </div>
                        <div className="md-post-stat total">
                          <small><Icon name="heart" size={12} />Interações</small>
                          <strong>{post.score === null ? '—' : num(post.score)}</strong>
                        </div>
                      </div>
                      {post.reach !== null && post.views === null && (
                        <div className="hint" style={{ fontSize: 12 }}>
                          {data.unavailable.some((item) => item.startsWith('Visualizações por publicação'))
                            ? 'Visualizações: a Meta não entregou por publicação neste formato na última sincronização.'
                            : 'Visualizações entram na próxima sincronização.'}
                        </div>
                      )}
                      {post.bioLinkClicks === null && conn?.asset_type === 'instagram' && (
                        <div className="hint" style={{ fontSize: 12 }}>
                          Toques no link da bio: a Meta não entregou por publicação
                          nesta conta — o total da conta está no KPI acima.
                        </div>
                      )}
                      {post.reach === null && post.views === null && (
                        <div className="hint" style={{ fontSize: 12 }}>
                          {data.unavailable.some((item) => item.startsWith('Insights por publicação') && (!conn || item.includes(`(${conn.asset_name})`) || !item.includes('(')))
                            ? 'A Meta não entregou alcance/visualizações desta conta na última sincronização.'
                            : 'Alcance/visualizações/salvamentos entram na próxima sincronização com insights por publicação.'}
                        </div>
                      )}
                      </>)}
                    </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </article>

      </div>
    </div>
  );
}
