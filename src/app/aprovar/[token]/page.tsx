'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import PostPreview, { formatDateFull } from '@/components/PostPreview';
import ClientLogo from '@/components/ClientLogo';
import Icon from '@/components/icons';
import { networkIcon, networkLabel, networkShortLabel, parseNetworks } from '@/lib/networks';
import { parsePostPages, withPostPages } from '@/lib/media';
import { activePostOptions, choicesLabel, observationWithChoice, observationWithChoices, stripChoiceMarker, winningChoices } from '@/lib/postOptions';
import { approvePostByToken, getApprovalBundle, requestAdjustmentByToken } from '@/services/approvals';
import { postStatusLabel, resolvePortalView, type ApprovalBundle } from '@/types/domain';
import { isScriptFormat, postScriptId } from '@/lib/scripts';
import { visibleClientComment } from '@/lib/clientComment';
import { commentPins, stripPinMarker, type AdjustmentPin } from '@/lib/pins';
import { captureDateLabel, captureTimeLabel, todayKey } from '@/lib/captures';
import { cleanApprovalToken } from '@/lib/approvalToken';
import {
  computePortalReport, inLinkMonth, linkMonthKey, monthLabel,
  type PortalAudience, type PortalAudienceBreakdowns,
  type PortalAudienceSlice, type PortalNetworkReport,
} from '@/lib/portalReport';
import { niceAxis, niceAxisRange } from '@/lib/chartTicks';

type DraftPin = AdjustmentPin & { id: string };

type Tab = 'aprovar' | 'calendario' | 'relatorios';
const KNOWN_LINK_ERRORS = ['APPROVAL_LINK_EXPIRED', 'APPROVAL_LINK_REVOKED', 'APPROVAL_LINK_INVALID'];
function isKnownLinkError(message: string): boolean {
  return KNOWN_LINK_ERRORS.some((code) => message.includes(code));
}
function friendlyError(message: string): string {
  if (message.includes('APPROVAL_LINK_EXPIRED')) return 'Este link expirou. Peça um link novo para a equipe.';
  if (message.includes('APPROVAL_LINK_REVOKED')) return 'Este link foi substituído por um novo. Peça o link atual para a equipe.';
  if (message.includes('APPROVAL_LINK_INVALID')) return 'Link inválido. Confira se copiou o endereço completo.';
  if (message.includes('POST_NOT_PENDING')) return 'Este post já foi respondido. Atualize a página para ver o estado atual.';
  if (message.includes('COMMENT_REQUIRED')) return 'Escreva o que precisa ajustar antes de enviar.';
  if (message.includes('OBSERVATION_NOT_SAVED')) return 'A aprovação NÃO foi registrada ainda — sua escolha/observação não se perdeu. Toque em aprovar de novo; se continuar, avise a equipe.';
  return 'Não foi possível carregar agora. Tente de novo em instantes.';
}
const num = (v: number) => Number(v || 0).toLocaleString('pt-BR');
function AnimatedNumber({ value }: { value: number }) {
  const [shown, setShown] = useState(0);
  const fromRef = useRef(0);
  useEffect(() => {
    const from = fromRef.current;
    if (from === value || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      fromRef.current = value; setShown(value); return undefined;
    }
    const start = performance.now(); let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 760);
      setShown(Math.round(from + (value - from) * (1 - Math.pow(1 - t, 4))));
      if (t < 1) raf = requestAnimationFrame(tick); else fromRef.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{num(shown)}</>;
}
const STATUS_COLOR: Record<string, string> = {
  'Aguardando Aprovação': '#db2777', Aprovado: '#16a34a', Agendado: '#2563eb', Publicado: '#0d9488',
};
const fmt = (v: number | null) => (v === null ? '—' : num(v));
const fmtRate = (v: number | null) => (v === null ? '—'
  : `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`);


/**
 * Alcance dia a dia sempre em LINHA (Gabriel, 29/12), com a média do
 * período em segundo plano (tracejada, rotulada com o valor). Dia sem
 * leitura quebra a linha — buraco honesto, sem inventar ponto.
 */
function MetricLineChart({ data, color, metric, label, average, anchored }: {
  data: PortalNetworkReport; color: string;
  metric: 'reach' | 'engagement' | 'followers'; label: string;
  average: number | null; anchored?: boolean;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  // No celular o gráfico ganha proporção mais alta pra linha e os
  // números ficarem legíveis (mesma geometria, viewBox menor).
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 560px)');
    const apply = () => setCompact(mq.matches);
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);
  // Gráfico compacto (Gabriel, 29/12: "muito grande") com eixo Y
  // lateral de níveis adaptativos (0, 50, 100, 150, 200…) — montante
  // alto do nada arredonda o topo sozinho, sem cortar a linha.
  const W = compact ? 420 : 720; const H = compact ? 205 : 168;
  const pad = { l: compact ? 60 : 56, r: compact ? 30 : 38, t: 24, b: 28 };
  const innerW = W - pad.l - pad.r;
  const innerH = H - pad.t - pad.b;
  const values = data.daily.map((d) => d[metric]);
  const present = values.filter((v): v is number => v !== null);
  const maxRaw = Math.max(0, ...present, average ?? 0);
  const minRaw = present.length ? Math.min(...present) : 0;
  const span = Math.max(1, maxRaw - minRaw);
  const axis = anchored && present.length && minRaw > span * 2
    ? niceAxisRange(Math.max(0, minRaw - span * 0.25), maxRaw)
    : { min: 0, ...niceAxis(maxRaw) };
  const axisLabel = (v: number) => (v >= 10000
    ? new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 }).format(v)
    : num(v));
  const x = (i: number) => pad.l + (data.daily.length <= 1
    ? innerW / 2 : (i / (data.daily.length - 1)) * innerW);
  const y = (v: number) => pad.t + innerH - ((v - axis.min) / (axis.max - axis.min)) * innerH;
  const segments: Array<Array<[number, number, number]>> = [];
  let current: Array<[number, number, number]> = [];
  values.forEach((v, i) => {
    if (v === null) { if (current.length) segments.push(current); current = []; }
    else current.push([x(i), y(v), v]);
  });
  if (current.length) segments.push(current);
  const smooth = (pts: Array<[number, number, number]>) => {
    if (pts.length === 1) return `M ${pts[0][0]} ${pts[0][1]}`;
    let d = `M ${pts[0][0]} ${pts[0][1]}`;
    for (let i = 0; i < pts.length - 1; i += 1) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2;
      d += ` C ${mx} ${pts[i][1]}, ${mx} ${pts[i + 1][1]}, ${pts[i + 1][0]} ${pts[i + 1][1]}`;
    }
    return d;
  };
  const avg = average;
  const gradId = `portal-${metric}-${data.network}`;
  return (
    <div className="portal-report-line-wrap" ref={wrapRef}
      onPointerMove={(event) => {
        const rect = wrapRef.current?.getBoundingClientRect();
        if (!rect || data.daily.length === 0) return;
        const svgX = ((event.clientX - rect.left) / rect.width) * W;
        const i = Math.round(((svgX - pad.l) / innerW) * (data.daily.length - 1));
        setHover(Math.min(data.daily.length - 1, Math.max(0, i)));
      }}
      onPointerLeave={() => setHover(null)}>
      <svg className="portal-report-line" viewBox={`0 0 ${W} ${H}`} role="img"
        aria-label={`${label} dia a dia em linha${avg !== null ? `, média do período ${num(Math.round(avg))} por dia` : ''}`}>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.30" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        {axis.ticks.map((tick) => (
          <g key={tick}>
            <line x1={pad.l} x2={W - pad.r} y1={y(tick)} y2={y(tick)}
              className="portal-report-grid" />
            <text x={pad.l - 8} y={y(tick) + 4} textAnchor="end"
              className="portal-report-axis-label">{axisLabel(tick)}</text>
          </g>
        ))}
        {avg !== null && present.length > 1 ? (<>
          <line x1={pad.l} x2={W - pad.r} y1={y(avg)} y2={y(avg)}
            className="portal-report-avg-line" />
        </>) : null}
        {segments.map((pts, idx) => (
          <g key={idx}>
            {pts.length > 1 ? (
              <path d={`${smooth(pts)} L ${pts[pts.length - 1][0]} ${pad.t + innerH} L ${pts[0][0]} ${pad.t + innerH} Z`}
                fill={`url(#${gradId})`} />
            ) : null}
            <path className="portal-report-line-main" d={smooth(pts)} fill="none" stroke={color} strokeWidth="2.6"
              strokeLinecap="round" strokeLinejoin="round" />
          </g>
        ))}
        {data.daily.map((day, i) => (
          <g key={day.date}>
            {day[metric] !== null ? (<>
              <circle className="portal-report-line-dot" cx={x(i)} cy={y(day[metric] as number)} r="4.5" fill={color}
                stroke="var(--surface)" strokeWidth="2">
                <title>{`${day.date.split('-').reverse().join('/')}: ${num(day[metric] as number)}`}</title>
              </circle>
              <text x={x(i)} y={Math.max(12, y(day[metric] as number) - 11)}
                textAnchor={i === 0 ? 'start' : i === data.daily.length - 1 ? 'end' : 'middle'}
                className="portal-report-point-label">{num(day[metric] as number)}</text>
            </>) : (
              <text x={x(i)} y={pad.t + innerH - 4} textAnchor="middle"
                className="portal-report-point-label muted">—</text>
            )}
            <text x={x(i)} y={H - 8}
              textAnchor={i === 0 ? 'start' : i === data.daily.length - 1 ? 'end' : 'middle'}
              className={`portal-report-day-label${i % 2 ? ' alt' : ''}`}>
              {new Intl.DateTimeFormat('pt-BR', { weekday: 'short' })
                .format(new Date(`${day.date}T12:00:00Z`)).replace('.', '')}
              {' '}{day.date.slice(8, 10)}/{day.date.slice(5, 7)}
            </text>
          </g>
        ))}
        {hover !== null && (
          <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + innerH}
            className="portal-report-hover-line" />
        )}
      </svg>
      {hover !== null && (
        <div className="portal-report-tooltip"
          style={{ left: `${Math.min(82, Math.max(2, (x(hover) / W) * 100))}%` }}>
          <strong>{data.daily[hover].date.split('-').reverse().join('/')}</strong>
          <span><i style={{ background: color }} />{label}:{' '}
            {values[hover] === null ? '—' : num(values[hover] as number)}</span>
        </div>
      )}
    </div>
  );
}

/** Explicativo dos termos pro cliente (Gabriel, 29/12): linguagem simples. */
const REPORT_GLOSSARY: Array<[string, string, string]> = [
  ['Alcance', 'chart', 'Quantas pessoas diferentes viram o conteúdo. É gente de verdade, não repetida.'],
  ['Visualizações', 'play', 'Quantas vezes o conteúdo foi exibido na tela — a mesma pessoa pode ver mais de uma vez.'],
  ['Interações', 'heart', 'Tudo que o público fez com o conteúdo: curtidas, comentários, compartilhamentos e salvamentos somados.'],
  ['Taxa de engajamento', 'zap', 'De cada 100 pessoas alcançadas, quantas interagiram. Quanto maior, mais o conteúdo mexeu com quem viu.'],
  ['Salvamentos', 'bookmark', 'Quantas pessoas guardaram a publicação pra ver depois — sinal forte de conteúdo útil.'],
  ['Compartilhamentos', 'shareArrow', 'Quantas pessoas enviaram a publicação pra alguém — o conteúdo viajando sozinho.'],
  ['Reposts', 'repeat', 'Quantas pessoas republicaram o conteúdo no próprio perfil, mostrando pra audiência delas.'],
['Seguidores', 'users', 'Total de pessoas que seguem o perfil, e quantas entraram ou saíram no período.'],
  ['Visitas ao perfil', 'eye', 'Quantas vezes as pessoas entraram no perfil — geralmente depois de ver uma publicação.'],
  ['Novos seguidores', 'users', 'Quantas pessoas começaram a seguir o perfil no período.'],
  ['Toques no link da bio', 'link', 'Quantas vezes clicaram no link que fica na bio, vindo das publicações — é a ponte pro WhatsApp, site ou cardápio.'],
  ['Toques nos links do perfil', 'smartphone', 'Toques nos botões do perfil (ligar, e-mail, endereço, mensagem).'],
  ['Audiência', 'users', 'Quem é o público do perfil: idade, gênero, cidade e país de quem segue e de quem engaja, na leitura mais recente.'],
  ['Média do período', 'calendar', 'A linha tracejada do gráfico: o alcance típico de um dia nesses 7 dias. Dia acima dela foi melhor que o normal.'],
];


/** Audiência no portal (Gabriel, 29/12): card novo nos Relatórios do
 * cliente, cor do banner, ícones, leitura mais recente sincronizada,
 * sem notas técnicas. Bundle antigo sem audiência = sem card. */
function PortalAudienceBars({ title, icon, slices, color }: {
  title: string; icon: string; slices: PortalAudienceSlice[]; color: string;
}) {
  if (!slices.length) return null;
  const total = slices.reduce((a, x) => a + x.value, 0);
  const max = Math.max(1, ...slices.map((x) => x.value));
  return (
    <div className="md-aud-block">
      <h3><Icon name={icon} size={14} />{title}</h3>
      <div className="md-aud-rows">
        {slices.map((slice) => (
          <div key={slice.label} className="md-aud-row">
            <span className="md-aud-label" title={slice.label}>{slice.label}</span>
            <span className="md-aud-track">
              <span style={{ width: `${(slice.value / max) * 100}%`, background: color }} />
            </span>
            <strong>{num(slice.value)}</strong>
            <small>{total > 0 ? `${((slice.value / total) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%` : '—'}</small>
          </div>
        ))}
      </div>
    </div>
  );
}
function PortalAudienceGroup({ title, data, color }: {
  title: string; data: PortalAudienceBreakdowns; color: string;
}) {
  const blocks: Array<[string, string, PortalAudienceSlice[]]> = [
    ['Idade', 'calendar', data.age], ['Gênero', 'users', data.gender],
    ['Cidade', 'pin', data.city], ['País', 'globe', data.country],
  ];
  if (!blocks.some(([, , slices]) => slices.length)) return null;
  return (
    <div className="md-aud-group">
      <h3 className="md-aud-group-title">{title}</h3>
      <div className="md-aud-grid">
        {blocks.map(([label, icon, slices]) => (
          <PortalAudienceBars key={label} title={label} icon={icon} slices={slices} color={color} />
        ))}
      </div>
    </div>
  );
}
function PortalAudienceCard({ audiences, color }: {
  audiences: PortalNetworkReport['audiences']; color: string;
}) {
  if (!audiences.length) return null;
  const hasData = (a: PortalAudience | null) => Boolean(a && (
    [...a.followers.age, ...a.followers.gender, ...a.followers.city, ...a.followers.country,
      ...a.engaged.age, ...a.engaged.gender, ...a.engaged.city, ...a.engaged.country,
      ...(a.reached?.age ?? []), ...(a.reached?.gender ?? []),
      ...(a.reached?.city ?? []), ...(a.reached?.country ?? [])].length
    || (a.followType && Object.values(a.followType).some((v) => v !== null))));
  return (
    <article className="portal-report-chart-card portal-audience"
      style={{ ['--accent' as string]: color, ['--accent2' as string]: color }}>
      <div className="portal-report-chart-head">
        <h3><Icon name="users" size={16} /> Audiência</h3>
        <div className="portal-report-chart-legend">
          <span>quem segue, quem engaja e de onde vem</span>
        </div>
      </div>
      <div className="md-aud-accounts">
        {audiences.map(({ name, handle, audience }) => (
          <section key={handle || name} className="md-aud-account">
            {audiences.length > 1 && (
              <div className="md-aud-account-head"><strong>{handle || name}</strong></div>
            )}
            {!hasData(audience) ? (
              <p className="muted" style={{ margin: 0, lineHeight: 1.6 }}>
                Audiência disponível quando a conta tiver volume suficiente.
              </p>
            ) : audience && (<>
              {audience.followType && (
                <div className="md-aud-splits">
                  {([
                    ['Alcance · seguidores x não seguidores (30 dias)',
                      audience.followType.reachFollowers, audience.followType.reachNonFollowers],
                    ['Visualizações · seguidores x não seguidores (30 dias)',
                      audience.followType.viewsFollowers, audience.followType.viewsNonFollowers],
                  ] as Array<[string, number | null, number | null]>)
                    .filter(([, f, n]) => f !== null || n !== null)
                    .map(([label, f, n]) => {
                      const known = (f ?? 0) + (n ?? 0);
                      const fPct = known > 0 ? ((f ?? 0) / known) * 100 : 0;
                      return (
                        <div key={label} className="md-aud-split">
                          <div className="md-aud-split-head">
                            <span><Icon name="users" size={14} />{label}</span>
                            <small>seguidores <strong>{f === null ? '—' : num(f)}</strong>
                              {known > 0 && <> ({fPct.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%)</>}
                              {' · '}não seguidores <strong>{n === null ? '—' : num(n)}</strong>
                              {known > 0 && <> ({(100 - fPct).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%)</>}
                            </small>
                          </div>
                          <div className="md-aud-split-track" aria-hidden="true">
                            <span className="followers" style={{ width: `${fPct}%`, background: color }} />
                            <span className="non" style={{ width: `${100 - fPct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
              {audience.reached && (
                <PortalAudienceGroup title="Quem visualizou (últimos 30 dias)" data={audience.reached} color={color} />
              )}
              <PortalAudienceGroup title="Seguidores" data={audience.followers} color={color} />
              <PortalAudienceGroup title="Quem engajou (últimos 30 dias)" data={audience.engaged} color={color} />
            </>)}
          </section>
        ))}
      </div>
    </article>
  );
}

/** Seção de uma rede (ou do total rotulado) nos Relatórios do portal. */
function NetworkReportSection({ data, color }: { data: PortalNetworkReport; color: string }) {
  // Banners na mesma pegada do gestor (Gabriel, 29/12): ícone no canto,
  // descrição embaixo, SEM comparativos com período anterior.
  const kpis: Array<[string, string, string, string]> = [
    ['Alcance', 'chart', fmt(data.reach), 'pessoas alcançadas no período'],
    ['Visualizações', 'play', fmt(data.views), 'exibições no período'],
    ['Interações', 'heart', fmt(data.engagement), 'engajamento total no período'],
    ['Seguidores', 'users', fmt(data.followers),
      data.followersDelta !== null
        ? `${data.followersDelta >= 0 ? '+' : '−'}${num(Math.abs(data.followersDelta))} no período (líquido)`
        : 'total de seguidores do perfil'],
    ['Publicações', 'image', fmt(data.postsCount), 'publicações no período'],
    ['Taxa de engajamento', 'zap', fmtRate(data.engagementRate), 'interações ÷ alcance'],
    ['Visitas ao perfil', 'eye', fmt(data.profileVisits), 'visitas ao perfil no período'],
    ['Novos seguidores', 'users', fmt(data.newFollowers), 'entraram no período'],
    ['Toques no link da bio', 'link', fmt(data.bioLinkClicks),
      data.profileLinksTaps !== null
        ? `+ ${fmt(data.profileLinksTaps)} toques nos links do perfil`
        : 'vindos das publicações'],
    ['Reposts', 'repeat', fmt(data.reposts), 'reposts no período'],
  ];
  const peakDay = data.daily.reduce<{ date: string; reach: number } | null>(
    (best, day) => (day.reach !== null && (!best || day.reach > best.reach)
      ? { date: day.date, reach: day.reach } : best), null);
  const maxInteractions = Math.max(1, ...data.topPosts.map((post) => post.interactions ?? 0));
  return (
    <section className="card reveal portal-report-net" aria-label={`Relatório ${data.label}`}>
      <div className="portal-report-net-head">
        <span className="portal-report-net-icon" style={{ background: color }}>
          <Icon name={data.network === 'total' ? 'chart'
            : networkIcon(data.network === 'instagram' ? 'Instagram' : 'Facebook')} size={20} />
        </span>
        <div className="grow" style={{ minWidth: 0 }}>
          <h2>{data.label}</h2>
          <p>{data.accounts.map((a) => a.handle || a.name).join(' · ')}</p>
        </div>
      </div>
      {!data.hasData ? (
        <p className="muted" style={{ margin: 0, lineHeight: 1.6 }}>
          Sem números sincronizados desta rede no período ainda — assim que a
          equipe sincronizar, eles aparecem aqui.
        </p>
      ) : (<>
        <div className="portal-report-kpis">
          {kpis.map(([label, icon, value, hint]) => (
            <article key={label} className="portal-report-kpi">
              <div className="portal-report-kpi-top">
                <small>{label}</small>
                <span className="portal-report-kpi-icon"><Icon name={icon} size={16} /></span>
              </div>
              <strong>{value}</strong>
              <span>{hint}</span>
            </article>
          ))}
        </div>
        {/* Gráfico na mesma pegada do gestor (anexo 5, Gabriel 29/12):
            card com título, legenda, resumo no topo, eixo adaptativo,
            linha com área e média tracejada. */}
        <article className="portal-report-chart-card">
          <div className="portal-report-chart-head">
            <h3>Alcance dia a dia</h3>
            <div className="portal-report-chart-legend">
              <span><i style={{ background: color }} />Alcance</span>
              <span><i className="dashed" />Média do período</span>
            </div>
          </div>
          <div className="portal-report-chart-summary">
            <small><i style={{ background: color }} />Alcance</small>
            <span>
              <strong>{fmt(data.reach)}</strong> no período
              {data.dailyReachAverage !== null
                ? <> · média <strong>{num(Math.round(data.dailyReachAverage))}/dia</strong></> : null}
              {peakDay
                ? <> · pico <strong>{num(peakDay.reach)}</strong> em {peakDay.date.slice(8, 10)}/{peakDay.date.slice(5, 7)}</>
                : null}
            </span>
          </div>
          <MetricLineChart data={data} color={color} metric="reach" label="Alcance" average={data.dailyReachAverage} />
        </article>
        {/* Seguidores + Engajamento lado a lado (Gabriel, 29/12),
            mesma pegada do gestor; empilha no mobile. */}
        <div className="portal-report-chart-pair">
          <article className="portal-report-chart-card">
            <div className="portal-report-chart-head">
              <h3>Seguidores</h3>
              <div className="portal-report-chart-legend">
                <span><i style={{ background: color }} />Seguidores</span>
              </div>
            </div>
            <div className="portal-report-chart-summary">
              <small><i style={{ background: color }} />Seguidores</small>
              <span>
                <strong>{fmt(data.followers)}</strong> seguidores
                {data.followersDelta !== null
                  ? <> · <strong>{data.followersDelta >= 0 ? '+' : '−'}{num(Math.abs(data.followersDelta))}</strong> líquido no período</> : null}
              </span>
            </div>
            <MetricLineChart data={data} color={color} metric="followers"
              label="Seguidores" average={null} anchored />
          </article>
          <article className="portal-report-chart-card">
            <div className="portal-report-chart-head">
              <h3>Engajamento por dia</h3>
              <div className="portal-report-chart-legend">
                <span><i style={{ background: color }} />Interações</span>
                <span><i className="dashed" />Média do período</span>
              </div>
            </div>
            <div className="portal-report-chart-summary">
              <small><i style={{ background: color }} />Interações</small>
              <span>
                <strong>{fmt(data.engagement)}</strong> no período
                {data.dailyEngagementAverage !== null
                  ? <> · média <strong>{num(Math.round(data.dailyEngagementAverage))}/dia</strong></> : null}
              </span>
            </div>
            <MetricLineChart data={data} color={color} metric="engagement"
              label="Interações" average={data.dailyEngagementAverage} />
          </article>
        </div>
        <PortalAudienceCard audiences={data.audiences} color={color} />
        {data.topPosts.length ? (<>
          <h3 className="portal-report-subtitle">Publicações em destaque no período</h3>
          <div className="portal-report-posts">
            {data.topPosts.map((post, i) => (
              <article key={post.id} className="portal-report-post ranked">
                {/* Gabriel, 2026-12-29: número junto do título, imagem
                    maior embaixo dele na proporção do formato, "Abrir"
                    sobre a imagem no hover/pressionar, cor do sistema. */}
                <div className="portal-report-post-head">
                  <span className="portal-report-rank" style={{ background: color }}>{i + 1}</span>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <strong className="portal-report-post-title">{post.displayTitle}</strong>
                    <small>
                      {post.network === 'instagram' ? 'Instagram' : 'Facebook'}
                      {post.publishedAt ? ` · ${formatDateFull(post.publishedAt)}` : ''}
                    </small>
                    <div className="portal-report-rank-bar" aria-hidden="true">
                      <span style={{
                        width: `${((post.interactions ?? 0) / maxInteractions) * 100}%`,
                        background: color,
                      }} />
                    </div>
                  </div>
                </div>
                <div className="portal-report-post-body">
                  {post.permalink ? (
                    <a className={`portal-report-thumb-link${post.mediaType === 'VIDEO' ? ' tall' : ''}`}
                      href={post.permalink} target="_blank" rel="noreferrer"
                      aria-label="Abrir publicação">
                      {post.thumbnailUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={post.thumbnailUrl} alt="" loading="lazy" />
                      ) : <span className="portal-report-thumb-empty"><Icon name="image" size={22} /></span>}
                      <span className="portal-report-open">Abrir</span>
                    </a>
                  ) : (
                    <span className={`portal-report-thumb-link${post.mediaType === 'VIDEO' ? ' tall' : ''}`}>
                      {post.thumbnailUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={post.thumbnailUrl} alt="" loading="lazy" />
                      ) : <span className="portal-report-thumb-empty"><Icon name="image" size={22} /></span>}
                    </span>
                  )}
                <div className="portal-report-post-grid">
                  {([
                    ['Alcance', 'chart', fmt(post.reach)],
                    ['Visualizações', 'play', fmt(post.views)],
                    ['Curtidas', 'heart', fmt(post.likes)],
                    ['Comentários', 'message', fmt(post.comments)],
                    ['Compartilhamentos', 'shareArrow', fmt(post.shares)],
                    ['Salvamentos', 'bookmark', fmt(post.saved)],
                    ['Visitas ao perfil', 'eye', fmt(post.profileVisits)],
                    ['Novos seguidores', 'users', fmt(post.follows)],
                    ['Toques no link da bio', 'link', fmt(post.bioLinkClicks)],
                    ['Reposts', 'repeat', fmt(post.reposts)],
                    ['Taxa de engajamento', 'zap', fmtRate(post.engagementRate)],
                  ] as Array<[string, string, string]>).map(([label, icon, value]) => (
                    <div key={label} className="portal-report-post-stat">
                      <small><Icon name={icon} size={12} />{label}</small>
                      <strong>{value}</strong>
                    </div>
                  ))}
                  <div className="portal-report-post-stat total"
                    style={{ background: color }}>
                    <small><Icon name="heart" size={12} />Interações</small>
                    <strong>{fmt(post.interactions)}</strong>
                  </div>
                </div>
                </div>
              </article>
            ))}
          </div>
        </>) : null}
        {data.stories.length ? (<>
          <h3 className="portal-report-subtitle">
            Stories no período · {data.stories.length} {data.stories.length === 1 ? 'Story' : 'Stories'}
          </h3>
          <div className="portal-report-kpis stories">
            {([
              ['Alcance', 'chart', fmt(data.storiesReach)],
              ['Visualizações', 'play', fmt(data.storiesViews)],
              ['Respostas', 'message', fmt(data.storiesReplies)],
            ] as Array<[string, string, string]>).map(([label, icon, value]) => (
              <article key={label} className="portal-report-kpi">
                <div className="portal-report-kpi-top">
                  <small>{label}</small>
                  <span className="portal-report-kpi-icon"><Icon name={icon} size={16} /></span>
                </div>
                <strong>{value}</strong>
                <span>nos Stories</span>
              </article>
            ))}
          </div>
          <div className="portal-report-posts">
            {data.stories.slice(0, 5).map((story) => (
              <article key={story.id} className="portal-report-post">
                {story.thumbnailUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={story.thumbnailUrl} alt="" loading="lazy" />
                ) : <span className="portal-report-thumb-empty"><Icon name="smartphone" size={18} /></span>}
                <div className="grow" style={{ minWidth: 0 }}>
                  <strong>Story{story.publishedAt ? ` · ${formatDateFull(story.publishedAt)}` : ''}</strong>
                  <div className="portal-report-post-grid stories">
                    {([
                      ['Alcance', 'chart', fmt(story.reach)],
                      ['Visualizações', 'play', fmt(story.views)],
                      ['Respostas', 'message', fmt(story.replies)],
                      ['Avançou', 'chevronRight', fmt(story.tapsForward)],
                      ['Voltou', 'chevronLeft', fmt(story.tapsBack)],
                      ['Saídas', 'x', fmt(story.exits)],
                      ['Visitas ao perfil', 'eye', fmt(story.profileVisits)],
                      ['Novos seguidores', 'users', fmt(story.follows)],
                    ] as Array<[string, string, string]>).map(([label, icon, value]) => (
                      <div key={label} className="portal-report-post-stat">
                        <small><Icon name={icon} size={12} />{label}</small>
                        <strong>{value}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              </article>
            ))}
          </div>
        </>) : null}
      </>)}
    </section>
  );
}


/**
 * Calendário visual do mês do link (Gabriel, 29/12): domingo a sábado,
 * dias com conteúdo marcados na cor do cliente (miniatura da arte ou
 * logo), hoje destacado, captações marcadas; clicar no dia filtra a
 * lista abaixo, clicar de novo limpa. Mobile sem rolagem horizontal.
 */
function MonthCalendar({ month, posts, captures, color, logoUrl, clientName, selected, onSelect }: {
  month: string;
  posts: Array<{ id: string; scheduled_at: string | null; media_url: string | null; title: string }>;
  captures: Array<{ id: string; date: string; title: string }>;
  color: string; logoUrl: string | null; clientName: string;
  selected: string | null; onSelect: (day: string | null) => void;
}) {
  const [year, mon] = month.split('-').map(Number);
  const firstWeekday = new Date(year, mon - 1, 1).getDay(); // 0 = domingo
  const daysInMonth = new Date(year, mon, 0).getDate();
  const today = todayKey();
  const dayKey = (iso: string) => {
    const d = new Date(iso);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const byDay = new Map<string, { posts: typeof posts; captures: typeof captures }>();
  posts.forEach((post) => {
    if (!post.scheduled_at) return;
    const key = dayKey(post.scheduled_at);
    const entry = byDay.get(key) ?? { posts: [], captures: [] };
    entry.posts.push(post); byDay.set(key, entry);
  });
  captures.forEach((capture) => {
    const entry = byDay.get(capture.date) ?? { posts: [], captures: [] };
    entry.captures.push(capture); byDay.set(capture.date, entry);
  });
  const thumbOf = (post: (typeof posts)[number]) => {
    const url = post.media_url ?? '';
    return /\.(png|jpe?g|webp|gif)(\?|$)/i.test(url) ? url : null;
  };
  const cells: Array<string | null> = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) =>
      `${month}-${String(i + 1).padStart(2, '0')}`),
  ];
  return (
    <section className="card reveal portal-month-cal" aria-label={`Calendário de ${monthLabel(month)}`}>
      <div className="portal-month-cal-head">
        <h3>{monthLabel(month)}</h3>
        {selected ? (
          <button type="button" className="portal-month-cal-clear"
            onClick={() => onSelect(null)}>
            Mostrando dia {Number(selected.slice(8, 10))} · limpar
          </button>
        ) : (
          <span>Toque num dia marcado pra ver só ele</span>
        )}
      </div>
      <div className="portal-month-cal-week" aria-hidden="true">
        {['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'].map((d) => <span key={d}>{d}</span>)}
      </div>
      <div className="portal-month-cal-grid">
        {cells.map((key, i) => {
          if (!key) return <span key={`blank-${i}`} className="portal-month-cal-blank" />;
          const entry = byDay.get(key);
          const count = (entry?.posts.length ?? 0) + (entry?.captures.length ?? 0);
          const firstPost = entry?.posts[0];
          const thumb = firstPost ? thumbOf(firstPost) : null;
          const isToday = key === today;
          const isSelected = key === selected;
          return (
            <button key={key} type="button"
              className={`portal-month-cal-day${count ? ' has' : ''}${isToday ? ' today' : ''}${isSelected ? ' selected' : ''}`}
              style={isSelected ? { background: color, borderColor: color }
                : count ? { borderColor: color } : undefined}
              aria-pressed={isSelected}
              aria-label={`Dia ${Number(key.slice(8, 10))}${count ? `, ${count} item(ns)` : ''}${isToday ? ', hoje' : ''}`}
              onClick={() => onSelect(isSelected ? null : key)}>
              <span className="portal-month-cal-num"
                style={count && !isSelected ? { color } : undefined}>
                {Number(key.slice(8, 10))}
              </span>
              {count ? (
                <span className="portal-month-cal-mark">
                  {thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={thumb} alt="" loading="lazy" />
                  ) : logoUrl ? (
                    <span className="portal-month-cal-logo">
                      <ClientLogo src={logoUrl} bg={null} />
                    </span>
                  ) : (
                    <span className="portal-month-cal-initial"
                      style={{ background: color }}>
                      {clientName.slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  {entry?.captures.length ? (
                    <span className="portal-month-cal-capture" title="Dia de captação">📸</span>
                  ) : null}
                  {count > 1 ? <span className="portal-month-cal-count">+{count - 1}</span> : null}
                </span>
              ) : null}
              {isToday ? <span className="portal-month-cal-today">hoje</span> : null}
            </button>
          );
        })}
      </div>
    </section>
  );
}

export default function ApprovalPage() {
  const params = useParams<{ token: string }>();
  const token = cleanApprovalToken(params.token ?? '');
  const [tab, setTab] = useState<Tab>('aprovar');
  const [bundle, setBundle] = useState<ApprovalBundle | null>(null);
  const [error, setError] = useState('');
  const [errorRetryable, setErrorRetryable] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [notice, setNotice] = useState('');
  const [noticeKind, setNoticeKind] = useState<'approve' | 'adjust'>('approve');
  const [decided, setDecided] = useState<null | { id: string; kind: 'approve' | 'adjust' }>(null);
  const [busy, setBusy] = useState('');
  const [comments, setComments] = useState<Record<string, string>>({});
  const [observations, setObservations] = useState<Record<string, string>>({});
  /* Vários apontamentos por post, cada um preso à sua página. */
  const [pins, setPins] = useState<Record<string, DraftPin[]>>({});
  const [adjustOpen, setAdjustOpen] = useState<Record<string, boolean>>({});
  /* Post com opções (Gabriel, 30/12): abre com NENHUMA opção
     selecionada — a arte só exibe a primeira página. Tocar numa opção
     seleciona; no modo 2 escolhas, o primeiro toque é a principal
     (feed) e o segundo, numa diferente, é a secundária (grupos
     internos). O botão verde só libera com a(s) escolha(s) feita(s),
     sem botão intermediário de selecionar vencedora. */
  const [viewOption, setViewOption] = useState<Record<string, number>>({});
  const [secondaryOption, setSecondaryOption] = useState<Record<string, number>>({});
  const [displayOption, setDisplayOption] = useState<Record<string, number>>({});
  const persistChoice = useCallback((postId: string, principal?: number, secondary?: number) => {
    try {
      if (!principal) window.localStorage.removeItem(`ecossistema-choice-${postId}`);
      else window.localStorage.setItem(`ecossistema-choice-${postId}`,
        JSON.stringify({ p: principal, s: secondary ?? null }));
    } catch { /* escolha vale nesta sessão */ }
  }, []);
  const selectOption = useCallback((postId: string, option: number, choices: 1 | 2) => {
    setDisplayOption((prev) => ({ ...prev, [postId]: option }));
    if (choices === 1) {
      setViewOption((prev) => ({ ...prev, [postId]: option }));
      setSecondaryOption((prev) => { const next = { ...prev }; delete next[postId]; return next; });
      persistChoice(postId, option);
      return;
    }
    const principal = viewOption[postId];
    const secondary = secondaryOption[postId];
    if (!principal) {
      setViewOption((prev) => ({ ...prev, [postId]: option }));
      persistChoice(postId, option);
    } else if (option === principal) {
      /* Toque na principal de novo: mantém (trocar é tocar na secundária). */
      persistChoice(postId, principal, secondary);
    } else if (option === secondary) {
      /* Toque na secundária promove ela a principal (inverte). */
      setViewOption((prev) => ({ ...prev, [postId]: option }));
      setSecondaryOption((prev) => ({ ...prev, [postId]: principal }));
      persistChoice(postId, option, principal);
    } else {
      setSecondaryOption((prev) => ({ ...prev, [postId]: option }));
      persistChoice(postId, principal, option);
    }
  }, [persistChoice, secondaryOption, viewOption]);
  /* Erro da decisão DENTRO do card (30/12): erro só no topo da página
     é invisível pra quem está no card — aprovação falhava em silêncio
     aparente. */
  const [postError, setPostError] = useState<Record<string, string>>({});
  /* Aprovações do Mês: dia clicado no calendário filtra a lista abaixo. */
  const [calDay, setCalDay] = useState<string | null>(null);

  const load = useCallback(async (attempt = 0): Promise<ApprovalBundle | null> => {
    try {
      const fresh = await getApprovalBundle(token);
      setBundle(fresh); setError(''); setErrorRetryable(false);
      /* Só uma escolha já tocada neste aparelho sobrevive a
         fechar/reabrir o link. Sem toque anterior, abre sem seleção
         e o botão verde fica bloqueado. */
      const restoredPrincipal: Record<string, number> = {};
      const restoredSecondary: Record<string, number> = {};
      for (const post of fresh.pending) {
        const opts = activePostOptions(post);
        if (!opts) continue;
        try {
          const raw = window.localStorage.getItem(`ecossistema-choice-${post.id}`);
          if (!raw) continue;
          const parsed = raw.startsWith('{')
            ? JSON.parse(raw) as { p?: unknown; s?: unknown }
            : { p: Number(raw), s: null };
          const principal = Number(parsed.p);
          const secondary = Number(parsed.s);
          if (principal >= 1 && principal <= opts.count) {
            restoredPrincipal[post.id] = principal;
            if (opts.choices === 2 && secondary >= 1 && secondary <= opts.count
              && secondary !== principal) restoredSecondary[post.id] = secondary;
          }
        } catch { /* sem storage: escolha só nesta sessão */ }
      }
      setViewOption((prev) => ({ ...restoredPrincipal, ...prev }));
      setSecondaryOption((prev) => ({ ...restoredSecondary, ...prev }));
      setDisplayOption((prev) => ({ ...restoredPrincipal, ...prev }));
      return fresh;
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      // Falha temporária (rede/servidor): uma nova tentativa automática antes
      // de mostrar erro. Link inválido/expirado/revogado não tenta de novo —
      // mostra o estado certo na hora.
      if (!isKnownLinkError(message) && attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        return load(1);
      }
      setError(friendlyError(message));
      setErrorRetryable(!isKnownLinkError(message));
      return null;
    }
  }, [token]);
  useEffect(() => { load(); }, [load]);

  /* Aba do navegador só do portal do cliente: título "Portal de
     Aprovação" e favicon = logo cadastrada do cliente deste link
     (sem logo, padrão Kaules). Gestor/login/home intocados — ao sair
     da página, título e ícone anteriores voltam. */
  /* Logo da área do cliente: a própria (portalLogoUrl) manda; vazia,
     usa a principal — nos dois casos SEM a placa/cor de fundo. */
  const clientLogoUrl = bundle?.client.portalLogoUrl || bundle?.client.logoUrl || null;
  const clientColor = bundle?.client.color ?? null;
  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'Portal de Aprovação';
    /* Safari/mobile: a barra do topo acompanha a cor do cliente do
       link (banner contínuo até o topo, sem recorte de outra cor).
       O Safari ignora trocar o content do meta que já nasceu com a
       página — recriar o elemento é o que faz a barra repintar. E o
       fundo de html/body atrás do topo (overscroll/safe-area) vai na
       cor do cliente só no portal, em degradê chapado que termina
       atrás do banner: sensação de tela infinita só no topo, sem
       banner fixo e sem pintar o fim da página. */
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    const previousTheme = themeMeta?.getAttribute('content') ?? null;
    let portalThemeMeta: HTMLMetaElement | null = null;
    if (clientColor) {
      portalThemeMeta = document.createElement('meta');
      portalThemeMeta.name = 'theme-color';
      portalThemeMeta.content = clientColor;
      themeMeta?.remove();
      document.head.appendChild(portalThemeMeta);
    }
    /* Fundo do topo: NÃO pintar degradê via JS — o Safari novo amostra
       o background-color sólido do html (entregue pelo servidor no
       layout do portal) e o degradê em html/body repintava a cada
       frame, gerando ghosting/duplicação ao rolar sob o banner. */
    const root = document.documentElement;
    const previousRootBg = root.style.backgroundColor;
    if (clientColor) root.style.backgroundColor = clientColor;
    const favicon = document.getElementById('app-favicon') as HTMLLinkElement | null;
    const previousIcon = favicon
      ? { href: favicon.href, type: favicon.type, sizes: favicon.sizes.value }
      : null;
    if (favicon) {
      if (clientLogoUrl) {
        const lower = clientLogoUrl.toLowerCase();
        favicon.type = lower.startsWith('data:image/svg') || /\.svg($|\?)/.test(lower)
          ? 'image/svg+xml'
          : lower.startsWith('data:image/webp') || /\.webp($|\?)/.test(lower)
            ? 'image/webp'
            : lower.startsWith('data:image/jpeg') || /\.jpe?g($|\?)/.test(lower)
              ? 'image/jpeg'
              : 'image/png';
        favicon.removeAttribute('sizes');
        favicon.href = clientLogoUrl;
      } else {
        favicon.type = 'image/png';
        favicon.sizes.value = '192x192';
        favicon.href = '/pwa-icons/icon-192.png';
      }
    }
    return () => {
      document.title = previousTitle;
      if (portalThemeMeta) {
        portalThemeMeta.remove();
        if (themeMeta) document.head.appendChild(themeMeta);
        else if (previousTheme) {
          const restored = document.createElement('meta');
          restored.name = 'theme-color';
          restored.content = previousTheme;
          document.head.appendChild(restored);
        }
      }
      root.style.backgroundColor = previousRootBg;
      if (favicon && previousIcon) {
        favicon.type = previousIcon.type;
        if (previousIcon.sizes) favicon.sizes.value = previousIcon.sizes;
        else favicon.removeAttribute('sizes');
        favicon.href = previousIcon.href;
      }
    };
  }, [clientLogoUrl, clientColor]);

  async function act(
    post: ApprovalBundle['pending'][number], kind: 'approve' | 'adjust',
  ): Promise<boolean> {
    const postId = post.id;
    const draftPins = pins[postId] ?? [];
    const postOpts = activePostOptions(post);
    if (kind === 'approve' && postOpts
      && (!viewOption[postId] || (postOpts.choices === 2 && !secondaryOption[postId]))) {
      const msg = postOpts.choices === 2 && viewOption[postId]
        ? 'Falta a secundária: toque numa opção diferente da principal — aí o botão verde libera.'
        : postOpts.choices === 2
          ? 'Toque na opção principal primeiro e depois na secundária (diferente) — aí o botão verde libera.'
          : 'Toque numa opção primeiro — aí o botão verde de aprovação libera.';
      setError(msg); setPostError((prev) => ({ ...prev, [postId]: msg })); return false;
    }
    if (kind === 'adjust' && !(comments[postId] ?? '').trim()
      && !draftPins.some((pin) => pin.note?.trim())) {
      const msg = 'Escreva o que precisa ajustar (no comentário geral ou num dos pontos) antes de enviar.';
      setError(msg); setPostError((prev) => ({ ...prev, [postId]: msg })); return false;
    }
    setBusy(postId); setNotice(''); setError('');
    setPostError((prev) => ({ ...prev, [postId]: '' }));
    try {
      if (kind === 'approve') {
        const selectedOption = viewOption[postId]!;
        const selectedSecondary = secondaryOption[postId];
        await approvePostByToken(token, postId, postOpts?.choices === 2 && selectedSecondary
          ? observationWithChoices(observations[postId] ?? '', selectedOption, selectedSecondary)
          : postOpts
            ? observationWithChoice(observations[postId] ?? '', selectedOption)
            : observations[postId]);
        setNotice(postOpts?.choices === 2 && selectedSecondary
          ? `Principal Opção ${selectedOption} e secundária Opção ${selectedSecondary} aprovadas! A equipe já foi avisada no painel.`
          : postOpts
            ? `Opção ${selectedOption} aprovada! A equipe já foi avisada no painel.`
          : (observations[postId] ?? '').trim()
            ? 'Post aprovado com sua observação! A equipe já foi avisada no painel.'
            : 'Post aprovado! A equipe já foi avisada no painel.');
      } else {
        const viewed = viewOption[postId];
        const viewedSecondary = secondaryOption[postId];
        const body = (comments[postId] ?? '').trim()
          || 'Ajustes apontados nos pontos marcados.';
        await requestAdjustmentByToken(token, postId,
          postOpts?.choices === 2 && viewed
            ? `Ajuste (principal Opção ${viewed}${viewedSecondary ? ` · secundária Opção ${viewedSecondary}` : ''}): ${body}`
            : postOpts && viewed ? `Ajuste na Opção ${viewed}: ${body}` : body,
          draftPins);
        setNotice('Ajuste solicitado! Seu comentário já chegou para a equipe.');
      }
      /* Verificação concreta (30/12): só comemora depois de reler o
         servidor e o post ter SAÍDO da fila de aguardando. RPC ok mas
         post ainda pendente = erro visível no card, nunca sucesso falso. */
      const fresh = await getApprovalBundle(token).catch(() => null);
      if (fresh && fresh.pending.some((p) => p.id === postId)) {
        throw new Error('DECISION_NOT_CONFIRMED');
      }
      try { window.localStorage.removeItem(`ecossistema-choice-${postId}`); } catch { /* ok */ }
      setNoticeKind(kind);
      /* Feedback animado no próprio card (check / ajuste) antes de ele
         sair da fila — a decisão não some de repente da tela. */
      setDecided({ id: postId, kind });
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        await new Promise((resolve) => setTimeout(resolve, 680));
      }
      if (fresh) setBundle(fresh); else await load();
      setDecided(null);
      return true;
    } catch (err) {
      setDecided(null); setNotice('');
      const raw = err instanceof Error ? err.message : '';
      const msg = raw.includes('DECISION_NOT_CONFIRMED')
        ? 'A decisão ainda NÃO foi confirmada no servidor — o post continua aguardando. Toque de novo para enviar; sua escolha continua marcada.'
        : friendlyError(raw);
      setError(msg);
      setPostError((prev) => ({ ...prev, [postId]: msg }));
      document.getElementById(`decision-${postId}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return false;
    }
    finally { setBusy(''); }
  }

  if (error && !bundle) return (
    <main className="portal"><div className="portal-inner" style={{ paddingTop: 48 }}>
      <div className="empty reveal"><span className="big"><Icon name="link" size={34} /></span>
        <h1>Link de aprovação</h1><p>{error}</p>
        {errorRetryable ? (
          <button type="button" className="button" disabled={retrying}
            onClick={async () => { setRetrying(true); await load(1); setRetrying(false); }}>
            {retrying ? 'Tentando…' : 'Tentar de novo'}
          </button>
        ) : null}
      </div>
    </div></main>
  );
  if (!bundle) return (
    <main className="portal"><div className="portal-inner" style={{ paddingTop: 48 }} aria-busy="true">
      <p className="muted" style={{ textAlign: 'center' }}>Carregando seu ecossistema…</p>
      <div className="skeleton-stack" aria-hidden="true">
        <span className="skeleton tall" />
        <span className="skeleton" style={{ width: '64%' }} />
        <span className="skeleton tall" />
      </div>
    </div></main>
  );

  const { client, pending, approved } = bundle;
  const portalView = resolvePortalView(client.portalView);
  const visibleTabs: Tab[] = (['aprovar', 'calendario', 'relatorios'] as Tab[])
    .filter((t) => portalView[t]);
  const activeTab: Tab = visibleTabs.includes(tab) ? tab : visibleTabs[0];
  const bundleComments = bundle.comments ?? [];
  /* Critério do link (Gabriel, 29/12): Relatórios = últimos 7 dias até
     a geração DESTE link; Aprovações do Mês = mês vigente da geração.
     Link antigo usa a data dele. Sem linkCreatedAt (banco sem o SQL
     novo), degrada pro mês atual com aviso nos Relatórios. */
  const linkMonth = bundle.linkCreatedAt
    ? linkMonthKey(bundle.linkCreatedAt) : todayKey().slice(0, 7);
  const monthApproved = approved.filter((p) => inLinkMonth(p.scheduled_at, linkMonth));
  /* Dia de Captação: banner = próxima futura; Aprovações do Mês =
     captações daquele mês. Só se a Visualização do Cliente permitir. */
  const allCaptures = portalView.captacao
    ? [...(bundle.captures ?? [])]
      .sort((a, b) => `${a.date}T${a.startTime || '99:99'}`
        .localeCompare(`${b.date}T${b.startTime || '99:99'}`))
    : [];
  const captures = allCaptures.filter((c) => c.date >= todayKey());
  const monthCaptures = allCaptures.filter((c) => c.date.slice(0, 7) === linkMonth);
  const nextCapture = captures[0];
  const report = bundle.report ? computePortalReport(bundle.report) : null;

  return (
    <main className="portal"
      style={{ '--portal-client': client.color } as import('react').CSSProperties}>
      <header className="portal-head"
        style={{ background: client.color }}>
        <div className="head-row">
          <span className={`avatar${clientLogoUrl ? ' has-logo' : ''}`}>
            {clientLogoUrl ? <ClientLogo src={clientLogoUrl} bg={null} /> : client.name.slice(0, 1).toUpperCase()}
          </span>
          <div className="grow">
            <p className="micro">Portal de Aprovação · Link Mágico</p>
            <h1>{client.name}</h1>
            <p className="sub">{[client.handle, client.niche].filter(Boolean).join(' · ') || 'Conteúdos para sua aprovação'}</p>
          </div>
        </div>
        <p className="greet">
          {portalView.aprovar
            ? 'Olá! Aqui você aprova os próximos conteúdos em um toque ou pede ajuste comentando.'
            : 'Olá! Aqui você acompanha seus conteúdos e resultados.'}
        </p>
        {portalView.pdf ? (
          <div className="head-actions">
            <button type="button" className="pdf-pill no-print" onClick={() => window.print()}>
              <Icon name="printer" size={15} /> Imprimir / Salvar PDF para Cliente
            </button>
          </div>
        ) : null}
        <nav className="portal-tabs no-print" aria-label="Áreas do portal"
          style={{ gridTemplateColumns: `repeat(${visibleTabs.length}, 1fr)` }}>
          <span aria-hidden="true" className="portal-tabs-indicator"
            style={{
              width: `calc((100% - ${(visibleTabs.length - 1) * 6}px) / ${visibleTabs.length})`,
              transform: `translateX(calc(${visibleTabs.indexOf(activeTab) * 100}% + ${visibleTabs.indexOf(activeTab) * 6}px))`,
            }} />
          {portalView.aprovar ? (
            <button className={activeTab === 'aprovar' ? 'active' : ''} onClick={() => setTab('aprovar')}
              aria-label={pending.length ? `Para Aprovar, ${pending.length} ${pending.length === 1 ? 'publicação' : 'publicações'}` : 'Para Aprovar'}>
              Para Aprovar
              {pending.length ? <span className="portal-tab-count" aria-hidden="true">{pending.length}</span> : null}
            </button>
          ) : null}
          {portalView.calendario ? (
            <button className={activeTab === 'calendario' ? 'active' : ''} onClick={() => setTab('calendario')}>
              Aprovações do Mês
            </button>
          ) : null}
          {portalView.relatorios ? (
            <button className={activeTab === 'relatorios' ? 'active' : ''} onClick={() => setTab('relatorios')}>
              Relatórios
            </button>
          ) : null}
        </nav>
      </header>

      <div className="portal-inner portal-body">
        {notice ? (
          <p className={`success feedback-notice ${noticeKind}`} role="status">
            <span className="feedback-check" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
                strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                {noticeKind === 'approve'
                  ? <path className="feedback-check-path" d="M4 12.5l5 5L20 6.5" />
                  : <path className="feedback-check-path" d="M17 3l4 4L8 20l-5 1 1-5L17 3z" />}
              </svg>
            </span>
            {notice}
          </p>
        ) : null}
        {error ? <p className="error" role="alert">{error}</p> : null}

        {nextCapture ? (
          <section className="portal-capture reveal" aria-label="Próxima captação">
            <span className="capture-icon" aria-hidden="true"><Icon name="camera" size={22} /></span>
            <div className="grow" style={{ minWidth: 0 }}>
              <h2>📸 Próxima captação</h2>
              <p className="capture-when">
                {captureDateLabel(nextCapture.date)}
                {captureTimeLabel({ startTime: nextCapture.startTime ?? '', endTime: nextCapture.endTime ?? '' })
                  ? ` · ${captureTimeLabel({ startTime: nextCapture.startTime ?? '', endTime: nextCapture.endTime ?? '' })}` : ''}
              </p>
              {nextCapture.location ? <p>📍 {nextCapture.location}</p> : null}
              {nextCapture.agenda ? <p>{nextCapture.agenda}</p> : null}
              {captures.length > 1 ? (
                <p className="muted small" style={{ marginTop: 4 }}>
                  + {captures.length - 1} captação(ões) agendada(s) — veja em Aprovações do Mês.
                </p>
              ) : null}
            </div>
          </section>
        ) : null}

        {activeTab === 'aprovar' && (
          pending.length === 0 ? (
            <div className="empty reveal">
              <span className="big" style={{ color: 'var(--green)' }}><Icon name="check" size={40} /></span>
              <h2>Tudo aprovado por aqui 🎉</h2>
              <p>Não há posts aguardando sua aprovação neste momento. Quando houver novidade, este mesmo link mostra.</p>
            </div>
          ) : (<>
            <p className="portal-pending-intro">
              <strong>
                {pending.length === 1
                  ? '1 publicação esperando sua decisão'
                  : `${pending.length} publicações esperando sua decisão`}
              </strong>
              <span>Aprove em um clique ou solicite um ajuste comentando no conteúdo.</span>
            </p>
            {pending.map((post, postIndex) => {
              const postComments = bundleComments.filter((c) => c.post_id === post.id);
              const scriptId = portalView.roteiro && isScriptFormat(post.format)
                ? postScriptId(post.checklist) : null;
              const script = scriptId
                ? (bundle.scripts ?? []).find((sc) => sc.id === scriptId) : undefined;
              const agencyComment = portalView.comentario
                ? visibleClientComment(post.checklist) : null;
              const adjusting = Boolean(adjustOpen[post.id]);
              const postOpts = activePostOptions(post);
              const selectedOption = viewOption[post.id];
              const selectedSecondary = secondaryOption[post.id];
              const viewedOption = displayOption[post.id] ?? selectedOption ?? 1;
              const approveReady = !postOpts || (Boolean(selectedOption)
                && (postOpts.choices === 1 || Boolean(selectedSecondary)));
              const approveLabel = !postOpts ? 'Aprovar Post'
                : postOpts.choices === 2
                  ? selectedOption && selectedSecondary
                    ? `Aprovar Principal ${selectedOption} + Secundária ${selectedSecondary}`
                    : selectedOption ? 'Falta a secundária' : 'Selecione principal e secundária'
                  : selectedOption ? `Aprovar Opção ${selectedOption}` : 'Selecione uma opção';
              const previewPost = postOpts?.legacy && viewedOption === 2
                ? { ...post, media_url: postOpts.option2Media,
                    checklist: withPostPages(post.checklist, postOpts.option2Pages) }
                : post;
              const savedPinCount = postComments
                .reduce((sum, c) => sum + commentPins(c.body, c.pin_x, c.pin_y).length, 0);
              return (
                <section key={post.id}
                  className={`approval-card${decided?.id === post.id ? ` decided ${decided.kind}` : ''}`}
                  aria-label={`Conteúdo ${postIndex + 1} de ${pending.length}: ${post.title}`}>
                  {decided?.id === post.id ? (
                    <div className="decision-overlay" aria-hidden="true">
                      <span className="decision-seal">
                        <svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor"
                          strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                          {decided.kind === 'approve'
                            ? <path className="feedback-check-path" d="M4 12.5l5 5L20 6.5" />
                            : <path className="feedback-check-path" d="M17 3l4 4L8 20l-5 1 1-5L17 3z" />}
                        </svg>
                      </span>
                      <strong>{decided.kind === 'approve' ? 'Aprovado!' : 'Ajuste enviado!'}</strong>
                    </div>
                  ) : null}
                  <div className="portal-card-head">
                    <span className="content-count">Conteúdo {postIndex + 1} de {pending.length}</span>
                    <h2 style={{ fontSize: 17, marginTop: 8 }}>{post.title}</h2>
                    <small>{networkLabel(post.network)} · {post.format} · {formatDateFull(post.scheduled_at)}</small>
                    <span className="badge pink" style={{ marginTop: 8 }}><i />Aguardando Aprovação</span>
                    <span className="portal-card-progress" aria-hidden="true">
                      <i style={{ width: `${((postIndex + 1) / pending.length) * 100}%` }} />
                    </span>
                  </div>
                  {(post.caption || post.hashtags || post.cta) ? (
                    <div className="portal-card-caption">
                      <h3>Legenda</h3>
                      {post.caption ? <p>{post.caption}</p> : null}
                      {post.hashtags ? <p className="portal-card-tags">{post.hashtags}</p> : null}
                      {post.cta ? <p className="portal-card-cta">CTA: {post.cta}</p> : null}
                    </div>
                  ) : (
                    <div className="portal-card-caption is-empty">
                      <span className="portal-empty-icon"><Icon name="message" size={18} /></span>
                      <div>
                        <h3>Sem legenda neste conteúdo</h3>
                        <p>{post.format === 'Stories'
                          ? 'Stories aparece direto na tela de quem segue, sem legenda de feed — é só conferir a arte.'
                          : 'Nenhuma legenda, hashtag ou CTA cadastrados para este post — a decisão é pela arte.'}</p>
                      </div>
                    </div>
                  )}
                  {/* Detalhes do post (só desktop): preenche a coluna com o
                      que já existe, sem inventar dado. */}
                  <div className="portal-card-details">
                    <div className="portal-detail">
                      <span className="portal-detail-icon"><Icon name="calendar" size={17} /></span>
                      <div><small>Publicação</small>
                        <strong>{formatDateFull(post.scheduled_at)}</strong></div>
                    </div>
                    <div className="portal-detail">
                      <span className="portal-detail-icon">
                        <Icon name={post.format === 'Stories' || post.format === 'Reels' ? 'smartphone'
                          : post.format === 'Vídeo' || post.format === 'Live' ? 'clapper' : 'image'} size={17} />
                      </span>
                      <div><small>Formato</small>
                        <strong>{post.format}
                          {(parsePostPages(post.checklist) ?? 1) > 1
                            ? ` · ${parsePostPages(post.checklist)} páginas` : ''}</strong></div>
                    </div>
                    <div className="portal-detail">
                      <span className="portal-detail-icon"><Icon name="share" size={17} /></span>
                      <div><small>Redes</small>
                        <span className="portal-net-pills">
                          {parseNetworks(post.network).map((network) => (
                            <span key={network} className="portal-net-pill">
                              <Icon name={networkIcon(network)} size={13} />
                              {networkShortLabel(network)}
                            </span>
                          ))}
                        </span></div>
                    </div>
                    <div className="portal-detail">
                      <span className="portal-detail-icon"><Icon name="eye" size={17} /></span>
                      <div><small>Status</small>
                        <strong>Aguardando sua decisão</strong></div>
                    </div>
                  </div>
                  {postOpts ? (
                    <div className="portal-options no-print">
                      <p className="portal-options-title">
                        <Icon name="sparkles" size={15} /> Este conteúdo tem {postOpts.count} opções — {postOpts.choices === 2
                          ? 'escolha a principal (feed) e a secundária (grupos internos)'
                          : 'só uma vence'}
                      </p>
                      <div className="portal-options-row" role="radiogroup"
                        aria-label={`Selecionar entre as ${postOpts.count} opções`}>
                        {Array.from({ length: postOpts.count }, (_, i) => i + 1).map((n) => (
                          <button key={n} type="button" role="radio"
                            aria-checked={selectedOption === n || selectedSecondary === n}
                            className={`portal-option-btn${selectedOption === n ? ' viewing chosen' : selectedSecondary === n ? ' viewing chosen secondary' : ''}`}
                            onClick={() => selectOption(post.id, n, postOpts.choices)}>
                            <strong>Opção {n}</strong>
                            <small>{selectedOption === n
                              ? postOpts.choices === 2 ? '🏆 principal' : '✓ selecionada'
                              : selectedSecondary === n ? '🥈 secundária'
                              : postOpts.choices === 2
                                ? selectedOption ? 'toque pra secundária' : 'toque pra principal'
                                : 'toque pra selecionar'}</small>
                          </button>
                        ))}
                      </div>
                      <p className="muted small" style={{ margin: 0 }}>
                        {postOpts.choices === 2
                          ? selectedOption && selectedSecondary
                            ? <>Principal Opção {selectedOption} e secundária Opção {selectedSecondary} —
                              é só tocar no botão verde abaixo. Tocar na secundária inverte os papéis;
                              tocar numa outra troca a secundária.</>
                            : selectedOption
                              ? <>Principal Opção {selectedOption} escolhida — agora toque numa opção
                                <strong> diferente</strong> pra ser a secundária.</>
                              : 'Nenhuma selecionada ainda — toque primeiro na principal (feed) e depois numa diferente pra secundária (grupos internos).'
                          : selectedOption
                            ? <>A Opção {selectedOption} está selecionada — é só tocar em
                              “Aprovar Opção {selectedOption}” no botão verde abaixo,
                              ou pedir ajuste indicando a opção.</>
                            : 'Nenhuma opção selecionada ainda — toque numa opção acima pra liberar o botão verde de aprovação, ou peça ajuste.'}
                      </p>
                    </div>
                  ) : null}
                  <div className="portal-card-preview">
                  <PostPreview post={previewPost} clientName={client.name} handle={client.handle} avatarUrl={clientLogoUrl ?? undefined} avatarBg={null}
                    color={client.color} pinMode={adjusting} variant="portal"
                    pageOverride={postOpts && !postOpts.legacy ? viewedOption : undefined}
                    onPageChange={postOpts && !postOpts.legacy
                      ? (page) => postOpts.choices === 2
                        ? setDisplayOption((prev) => ({ ...prev, [post.id]: page }))
                        : selectOption(post.id, page, 1) : undefined}
                    pins={(() => {
                      const saved = postComments.flatMap((c) =>
                        commentPins(c.body, c.pin_x, c.pin_y)
                          .map((pin) => ({ ...pin, resolved: c.resolved })));
                      return [
                        ...saved.map((pin, i) => ({ ...pin, label: i + 1 })),
                        ...(pins[post.id] ?? []).map((pin, i) => ({
                          ...pin, label: saved.length + i + 1, removable: true,
                        })),
                      ];
                    })()}
                    onPin={(pin) => {
                      setPins({
                        ...pins,
                        [post.id]: [...(pins[post.id] ?? []),
                          { ...pin, id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}` }],
                      });
                      setAdjustOpen({ ...adjustOpen, [post.id]: true });
                    }}
                    onPinRemove={(id) => setPins({
                      ...pins,
                      [post.id]: (pins[post.id] ?? []).filter((pin) => pin.id !== id),
                    })}
                    fullscreenActions={(close) => decided?.id === post.id ? (
                      <div className="fs-confirmation" role="status">
                        <span className="fs-confirmation-seal" aria-hidden="true">
                          <Icon name={decided.kind === 'approve' ? 'check' : 'pencil'} size={22} />
                        </span>
                        <strong>{decided.kind === 'approve' ? 'Aprovado!' : 'Ajuste enviado!'}</strong>
                        <span>A equipe já foi avisada no painel.</span>
                      </div>
                    ) : adjusting ? (<>
                      <div className="fs-adjust-panel">
                        <p className="fs-adjust-hint">
                          <Icon name="pin" size={14} />
                          {(pins[post.id] ?? []).length
                            ? `${(pins[post.id] ?? []).length} ${(pins[post.id] ?? []).length === 1 ? 'ponto marcado' : 'pontos marcados'} — clique na arte para marcar mais, em qualquer página.`
                            : 'Clique na arte para marcar os pontos do ajuste — pode marcar vários, em qualquer página.'}
                        </p>
                        {(pins[post.id] ?? []).map((pin, pinIndex) => (
                          <div key={pin.id} className="fs-pin-row">
                            <span className="pin-num">{savedPinCount + pinIndex + 1}</span>
                            <span className="fs-pin-page">Página {pin.page}</span>
                            <input type="text" value={pin.note ?? ''}
                              placeholder="O que mudar aqui? (opcional)"
                              aria-label={`Recado do ponto ${pinIndex + 1}, página ${pin.page}`}
                              onChange={(e) => setPins({
                                ...pins,
                                [post.id]: (pins[post.id] ?? []).map((item) =>
                                  item.id === pin.id ? { ...item, note: e.target.value } : item),
                              })} />
                            <button type="button" className="fs-pin-remove"
                              aria-label={`Remover o ponto ${pinIndex + 1} da página ${pin.page}`}
                              title="Remover este ponto"
                              onClick={() => setPins({
                                ...pins,
                                [post.id]: (pins[post.id] ?? []).filter((item) => item.id !== pin.id),
                              })}>
                              <Icon name="x" size={15} />
                            </button>
                          </div>
                        ))}
                        <label className="fs-observation">
                          <span className="sr-only">Comentário do ajuste</span>
                          <textarea rows={2}
                            placeholder={(pins[post.id] ?? []).length
                              ? 'O que deve mudar nos pontos marcados?'
                              : 'Qual ajuste você quer neste post?'}
                            value={comments[post.id] ?? ''}
                            onChange={(e) => setComments({ ...comments, [post.id]: e.target.value })} />
                        </label>
                        {error ? <p className="fs-error" role="alert">{error}</p> : null}
                      </div>
                      <div className="fs-decision-buttons">
                        <button type="button" className="button red"
                          disabled={busy === post.id || (!(comments[post.id] ?? '').trim()
                            && !(pins[post.id] ?? []).some((pin) => pin.note?.trim()))}
                          onClick={async () => { if (await act(post, 'adjust')) close(); }}>
                          <Icon name="pencil" size={16} /> {busy === post.id ? 'Enviando…'
                            : (pins[post.id] ?? []).length
                              ? `Enviar ajuste (${(pins[post.id] ?? []).length} ${(pins[post.id] ?? []).length === 1 ? 'ponto' : 'pontos'})`
                              : 'Enviar ajuste'}
                        </button>
                        <button type="button" className="button ghost" disabled={busy === post.id}
                          onClick={() => setAdjustOpen({ ...adjustOpen, [post.id]: false })}>
                          Voltar
                        </button>
                      </div>
                    </>) : (<>
                      <div className="fs-adjust-panel">
                        <label className="fs-observation">
                          <span className="sr-only">Observação ou comentário (opcional)</span>
                          <textarea rows={2}
                            placeholder="Observação ou comentário (opcional)…"
                            value={observations[post.id] ?? ''}
                            onChange={(e) => setObservations({ ...observations, [post.id]: e.target.value })} />
                        </label>
                        {error ? <p className="fs-error" role="alert">{error}</p> : null}
                      </div>
                      <div className="fs-decision-buttons">
                        <button type="button" className="button green"
                          disabled={busy === post.id || !approveReady}
                          onClick={async () => { if (await act(post, 'approve')) close(); }}>
                          <Icon name="check" size={18} /> {busy === post.id ? 'Enviando…'
                            : approveLabel}
                        </button>
                        <button type="button" className="button red" disabled={busy === post.id}
                          onClick={() => {
                            /* Sem redirecionar: o modo ajuste abre DENTRO da
                               tela cheia (pins por clique + comentário).
                               Texto já escrito vira o comentário, sem perder. */
                            const written = (observations[post.id] ?? '').trim();
                            if (written && !(comments[post.id] ?? '').trim()) {
                              setComments({ ...comments, [post.id]: observations[post.id] });
                            }
                            setError('');
                            setAdjustOpen({ ...adjustOpen, [post.id]: true });
                          }}>
                          <Icon name="pencil" size={16} /> Solicitar Ajuste
                        </button>
                      </div>
                    </>)} />
                  </div>
                  {agencyComment ? (
                    <div className="portal-agency-comment portal-card-agency">
                      <div className="portal-agency-head">
                        <Icon name="message" size={17} />
                        <strong>Comentário</strong>
                      </div>
                      <p>{agencyComment}</p>
                    </div>
                  ) : null}
                  {script ? (
                    <div className="portal-script portal-card-script">
                      <div className="portal-script-head">
                        <Icon name="clapper" size={18} />
                        <div>
                          <strong>Roteiro Associado</strong>
                          <small>{script.title} · {script.format}</small>
                        </div>
                      </div>
                      {script.sections.map((section, i) => (
                        <div key={i} className="portal-script-section">
                          <h3>{section.title}</h3>
                          {section.body.trim() ? <p>{section.body.trim()}</p> : null}
                        </div>
                      ))}
                    </div>
                  ) : null}
                  {postComments.length ? (
                    <div className="grid portal-card-comments" style={{ gap: 10 }}>
                      {postComments.map((c, i) => {
                        const savedPins = commentPins(c.body, c.pin_x, c.pin_y);
                        return (
                        <div key={c.id} className="comment-bubble">
                          <div className="row" style={{ flexWrap: 'nowrap' }}>
                            {savedPins.length
                              ? <span className={`pin-num ${c.resolved ? 'resolved' : ''}`}>{i + 1}</span>
                              : <span style={{ color: 'var(--accent2)' }}><Icon name="message" size={16} /></span>}
                            <strong style={{ fontSize: 12 }}>{c.author}</strong>
                            {c.resolved ? <span className="badge green">resolvido</span> : null}
                          </div>
                          <p style={{ margin: 0 }}>{stripChoiceMarker(stripPinMarker(c.body))}</p>
                          {savedPins.length ? (
                            <ul className="pin-list-read">
                              {savedPins.map((pin, pinIndex) => (
                                <li key={pinIndex}>
                                  <span className={`pin-num ${c.resolved ? 'resolved' : ''}`}>{pinIndex + 1}</span>
                                  <span>Página {pin.page}{pin.note ? ` — ${pin.note}` : ''}</span>
                                </li>
                              ))}
                            </ul>
                          ) : null}
                        </div>
                        );
                      })}
                    </div>
                  ) : null}
                  <div className={`portal-card-actions${postOpts ? ' choice-pending' : ''}`}
                    id={`decision-${post.id}`}>
                  {postError[post.id] ? (
                    <p className="error" role="alert" style={{ margin: 0 }}>{postError[post.id]}</p>
                  ) : null}
                  {postOpts && !adjusting ? (
                    <p className="portal-choice-pending" role="status">
                      {postOpts.choices === 2
                        ? selectedOption && selectedSecondary
                          ? `🏆 Principal Opção ${selectedOption} · Secundária Opção ${selectedSecondary} — confirme no botão verde abaixo.`
                          : selectedOption
                            ? `Principal Opção ${selectedOption} escolhida — falta tocar na secundária (diferente).`
                            : 'Toque na principal e depois na secundária pra liberar o botão verde.'
                        : selectedOption
                          ? `✓ Opção ${selectedOption} selecionada — confirme no botão verde abaixo.`
                          : 'Toque numa opção acima pra liberar o botão verde de aprovação.'}
                    </p>
                  ) : null}
                  <p className="portal-decision-title no-print">
                    <Icon name="zap" size={15} /> Sua decisão
                    <span>aprovar ou pedir ajuste, sem sair desta tela</span>
                  </p>
                  {adjusting ? (
                    <div className="form no-print adjust-form">
                      <label>
                        {(pins[post.id] ?? []).length ? 'O que deve mudar nos pontos marcados?' : 'Qual ajuste você quer neste post?'}
                        <textarea rows={3} autoFocus
                          placeholder="Ex.: trocar a foto, corrigir o preço, deixar o título maior…"
                          value={comments[post.id] ?? ''}
                          onChange={(e) => setComments({ ...comments, [post.id]: e.target.value })} />
                      </label>
                      {(pins[post.id] ?? []).length ? (
                        <div className="pin-editor" aria-label="Pontos marcados para ajuste">
                          <p className="pin-editor-title">
                            <Icon name="pin" size={14} />
                            {(pins[post.id] ?? []).length === 1
                              ? '1 ponto novo marcado — toque na arte para marcar mais, em qualquer página.'
                              : `${(pins[post.id] ?? []).length} pontos novos marcados — toque na arte para marcar mais, em qualquer página.`}
                          </p>
                          {(pins[post.id] ?? []).map((pin, pinIndex) => (
                            <div key={pin.id} className="pin-editor-row">
                              <span className="pin-num">{savedPinCount + pinIndex + 1}</span>
                              <span className="pin-editor-page">Página {pin.page}</span>
                              <input type="text" value={pin.note ?? ''}
                                placeholder="O que mudar aqui? (opcional)"
                                aria-label={`Recado do ponto ${pinIndex + 1}, página ${pin.page}`}
                                onChange={(e) => setPins({
                                  ...pins,
                                  [post.id]: (pins[post.id] ?? []).map((item) =>
                                    item.id === pin.id ? { ...item, note: e.target.value } : item),
                                })} />
                              <button type="button" className="pin-editor-remove"
                                aria-label={`Remover o ponto ${pinIndex + 1} da página ${pin.page}`}
                                title="Remover este ponto"
                                onClick={() => setPins({
                                  ...pins,
                                  [post.id]: (pins[post.id] ?? []).filter((item) => item.id !== pin.id),
                                })}>
                                <Icon name="x" size={15} />
                              </button>
                            </div>
                          ))}
                          <p className="muted small" style={{ margin: 0 }}>
                            Cada ponto fica só na página onde foi marcado. Para remover, toque no × aqui ou no próprio ponto na arte.
                          </p>
                        </div>
                      ) : (
                        <p className="muted small" style={{ margin: 0 }}>
                          Quer apontar detalhes? Toque na arte para marcar os pontos do ajuste — pode marcar vários, em qualquer página.
                        </p>
                      )}
                      <div className="decision-row">
                        <button className="button red" disabled={busy === post.id}
                          onClick={() => act(post, 'adjust')}>
                          {busy === post.id ? 'Enviando…' : 'Enviar ajuste'}
                        </button>
                        <button className="button ghost" disabled={busy === post.id}
                          onClick={() => setAdjustOpen({ ...adjustOpen, [post.id]: false })}>
                          Voltar
                        </button>
                      </div>
                      <button className="button" disabled={busy === post.id || !approveReady}
                        style={{ background: 'transparent', color: 'var(--green)', border: '2px solid var(--green)', borderRadius: 16, padding: 13 }}
                        onClick={() => act(post, 'approve')}>
                        {postOpts ? approveReady ? `Na verdade, ${approveLabel}` : approveLabel : 'Na verdade, Aprovar Post'}
                      </button>
                    </div>
                  ) : (<>
                    <label className="approve-observation no-print">
                      Observação (opcional)
                      <textarea rows={2}
                        placeholder="Quer deixar algum recado junto com a aprovação? Escreva aqui — ou aprove direto, sem escrever nada."
                        value={observations[post.id] ?? ''}
                        onChange={(e) => setObservations({ ...observations, [post.id]: e.target.value })} />
                    </label>
                    <div className="decision-row no-print">
                      <button className="button green"
                        disabled={busy === post.id || !approveReady}
                        onClick={() => act(post, 'approve')}>
                        <Icon name="check" size={19} /> {busy === post.id ? 'Enviando…'
                          : approveLabel}
                      </button>
                      <button className="button red" disabled={busy === post.id}
                        onClick={() => setAdjustOpen({ ...adjustOpen, [post.id]: true })}>
                        <Icon name="pencil" size={17} /> Solicitar Ajuste
                      </button>
                    </div>
                  </>)}
                  </div>
                  {/* Guia rápido (só desktop): bloco na cor do cliente que
                      fecha a coluna e explica a decisão com pins. */}
                  <div className="portal-card-guide no-print">
                    <h3>Como decidir por aqui</h3>
                    <div className="portal-guide-steps">
                      <div className="portal-guide-step">
                        <span className="portal-guide-icon"><Icon name="eye" size={18} /></span>
                        <strong>Veja com calma</strong>
                        <p>Navegue pelas páginas da arte ou abra em tela cheia pra conferir cada detalhe.</p>
                      </div>
                      <div className="portal-guide-step">
                        <span className="portal-guide-icon"><Icon name="check" size={18} /></span>
                        <strong>Aprove em um clique</strong>
                        <p>Gostou? Aprove direto — e, se quiser, deixe uma observação junto.</p>
                      </div>
                      <div className="portal-guide-step">
                        <span className="portal-guide-icon"><Icon name="pin" size={18} /></span>
                        <strong>Ou peça ajuste</strong>
                        <p>Toque na arte pra marcar os pontos que precisam mudar — vários, em qualquer página.</p>
                      </div>
                    </div>
                  </div>
                </section>
              );
            })}
          </>)
        )}

        {activeTab === 'calendario' && (() => {
          type CalItem =
            | { kind: 'post'; key: string; sort: string; tie: string; post: (typeof approved)[number] }
            | { kind: 'capture'; key: string; sort: string; tie: string; capture: (typeof captures)[number] };
          const items: CalItem[] = [
            ...monthApproved.map((post): CalItem => ({
              kind: 'post', key: `post-${post.id}`,
              sort: post.scheduled_at ?? '9999',
              // Empate de data: primeiro salve primeiro; id fecha a estabilidade.
              tie: `${post.created_at ?? ''}|${post.id}`, post,
            })),
            ...monthCaptures.map((capture): CalItem => ({
              kind: 'capture', key: `capture-${capture.id}`,
              sort: `${capture.date}T${capture.startTime || '12:00'}:00`,
              tie: capture.id, capture,
            })),
          ].sort((a, b) => a.sort.localeCompare(b.sort) || a.tie.localeCompare(b.tie));
          const monthHead = (
            <div className="portal-section-head reveal">
              <h2>Aprovações de {monthLabel(linkMonth)}</h2>
              <p>Conteúdos aprovados, agendados e publicados do mês em que este link foi gerado.</p>
            </div>
          );
          const calendar = (
            <MonthCalendar month={linkMonth} posts={monthApproved}
              captures={monthCaptures} color={client.color}
              logoUrl={clientLogoUrl} clientName={client.name}
              selected={calDay} onSelect={setCalDay} />
          );
          const visibleItems = calDay
            ? items.filter((item) => (item.kind === 'capture'
              ? item.capture.date === calDay
              : item.post.scheduled_at
                && new Date(item.post.scheduled_at).toLocaleDateString('en-CA') === calDay))
            : items;
          if (items.length === 0) return (<>
            {monthHead}
            {calendar}
            <div className="empty reveal">
              <span className="big"><Icon name="calendar" size={36} /></span>
              <h2>Nenhum conteúdo aprovado neste mês ainda</h2>
              <p>Assim que você aprovar um conteúdo de {monthLabel(linkMonth).toLowerCase()}, ele aparece aqui.</p>
            </div>
          </>);
          return <>{monthHead}{calendar}
            {calDay && visibleItems.length === 0 ? (
              <div className="empty reveal">
                <span className="big"><Icon name="calendar" size={36} /></span>
                <h2>Nada neste dia</h2>
                <p>Toque no dia de novo ou em “limpar” pra ver o mês inteiro.</p>
              </div>
            ) : null}
            {visibleItems.map((item) => {
            if (item.kind === 'capture') {
              const capture = item.capture;
              const d = new Date(`${capture.date}T12:00:00`);
              const time = captureTimeLabel({
                startTime: capture.startTime ?? '', endTime: capture.endTime ?? '',
              });
              return (
                <article key={item.key} className="cal-approved-row capture-row-portal reveal">
                  <span className="date-block" style={{ background: '#d97706' }}>
                    <strong>{d.getDate()}</strong>
                    <span>{new Intl.DateTimeFormat('pt-BR', { month: 'short' }).format(d).replace('.', '')}</span>
                  </span>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <strong style={{ fontSize: 15 }}>📸 {capture.title}</strong>
                    <small>
                      Dia de captação · {captureDateLabel(capture.date)}
                      {time ? ` · ${time}` : ''}
                      {capture.location ? ` · 📍 ${capture.location}` : ''}
                    </small>
                    {capture.agenda
                      ? <p className="muted clamp2" style={{ margin: '6px 0 0', fontSize: 13 }}>{capture.agenda}</p>
                      : null}
                  </div>
                  <span className="badge capture-badge"><i />Captação</span>
                </article>
              );
            }
            const post = item.post;
            const d = post.scheduled_at ? new Date(post.scheduled_at) : null;
            const color = STATUS_COLOR[post.status] ?? '#16a34a';
            return (
              <article key={item.key} className="cal-approved-row reveal">
                <span className="date-block" style={{ background: client.color }}>
                  <strong>{d ? d.getDate() : '—'}</strong>
                  <span>{d ? new Intl.DateTimeFormat('pt-BR', { month: 'short' }).format(d).replace('.', '') : 'sem data'}</span>
                </span>
                <div className="grow">
                  <strong style={{ fontSize: 15 }}>{post.title}</strong>
                  <small>{networkLabel(post.network)} · {post.format} · {formatDateFull(post.scheduled_at)}</small>
                  {post.caption ? <p className="muted clamp2" style={{ margin: '6px 0 0', fontSize: 13 }}>{post.caption}</p> : null}
                </div>
                <span className="row" style={{ gap: 6 }}>
                  {(() => {
                    const winnerLabel = activePostOptions(post)
                      ? choicesLabel(winningChoices(bundleComments.filter((c) => c.post_id === post.id))) : null;
                    return winnerLabel ? (
                      <span className="badge" style={{ background: '#16a34a22', color: '#16a34a' }}>
                        <i />{winnerLabel}
                      </span>
                    ) : null;
                  })()}
                  <span className="badge" style={{ background: `${color}22`, color }}><i />{postStatusLabel(post.status)}</span>
                </span>
              </article>
            );
          })}</>;
        })()}

        {activeTab === 'relatorios' && (
          report ? (<>
            <div className="portal-section-head reveal">
              <h2>Relatório dos últimos 7 dias</h2>
              <p>{report.periodLabel}. Cada rede separada — o total, quando aparece, diz de quais redes ele soma.</p>
            </div>
            {report.networks.length === 0 ? (
              <div className="empty reveal">
                <span className="big"><Icon name="chart" size={36} /></span>
                <h2>Relatório em preparação</h2>
                <p>Assim que as contas forem conectadas e sincronizadas pela equipe, os números dos últimos 7 dias aparecem aqui, rede por rede.</p>
              </div>
            ) : report.networks.map((net) => (
              <NetworkReportSection key={net.network} data={net} color={client.color} />
            ))}
            {report.total ? (
              <NetworkReportSection data={report.total} color={client.color} />
            ) : null}
            {report.manual ? (
              <article className="card reveal">
                <h2 style={{ marginBottom: 8 }}>Cliques e leads (lançamento da equipe)</h2>
                <p style={{ margin: 0, lineHeight: 1.7, fontSize: 14 }}>
                  {report.manual.clicks > 0 ? <><strong>{num(report.manual.clicks)}</strong> cliques</> : null}
                  {report.manual.clicks > 0 && report.manual.leads > 0 ? ' · ' : null}
                  {report.manual.leads > 0 ? <><strong>{num(report.manual.leads)}</strong> leads</> : null}
                  {' '}registrados em {monthLabel(report.manual.month.slice(0, 7)).toLowerCase()}.
                </p>
              </article>
            ) : null}
            {report.networks.length ? (
              <section className="card reveal portal-report-glossary" aria-label="O que significa cada número">
                <h2>O que significa cada número</h2>
                <dl>
                  {REPORT_GLOSSARY.map(([term, icon, meaning]) => (
                    <div key={term}>
                      <dt><span className="portal-report-glossary-icon"><Icon name={icon} size={14} /></span>{term}</dt>
                      <dd>{meaning}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ) : null}
          </>) : (
            <div className="empty reveal">
              <span className="big"><Icon name="chart" size={36} /></span>
              <h2>Relatório em preparação</h2>
              <p>Os números dos últimos 7 dias, separados por rede, aparecem aqui assim que a equipe concluir a atualização do portal. Peça um link novo em instantes.</p>
            </div>
          )
        )}

        {portalView.pdf ? (
          <button type="button" className="button ghost wide no-print" onClick={() => window.print()}>
            <Icon name="printer" size={16} /> Imprimir / Salvar PDF para Cliente
          </button>
        ) : null}
      </div>
    </main>
  );
}
