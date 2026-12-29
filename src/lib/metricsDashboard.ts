/**
 * Cálculo do Dashboard sincronizado de métricas (Meta) — puro e testável.
 * Regra de ouro: número que a Meta não entregou fica null e a tela diz
 * "não veio da Meta"; variação vs período anterior só existe com base
 * real dos dois lados. Nada aqui inventa métrica.
 */

export interface DashConnection {
  id: string;
  asset_type: 'instagram' | 'facebook_page';
  asset_name: string;
  asset_handle: string | null;
  client_id: string | null;
  status: string;
  last_sync_at: string | null;
  last_error: string | null;
}
export interface DashSnapshot {
  connection_id: string;
  snapshot_date: string;
  followers: number | null;
  posts_count: number | null;
  reach: number | null;
  views: number | null;
  engagement: number | null;
  unavailable: string[];
}
export interface DashPost {
  id: string;
  connection_id: string;
  caption: string | null;
  permalink: string | null;
  media_type: string | null;
  thumbnail_url: string | null;
  published_at: string | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
}

export type MetricField = 'reach' | 'views' | 'engagement';

export interface KpiValue {
  value: number | null;
  /** Variação percentual vs período anterior; null sem base real. */
  deltaPct: number | null;
  /** Diferença absoluta vs período anterior; null sem base real. */
  deltaAbs: number | null;
}

export interface DayPoint {
  date: string;
  reach: number | null;
  views: number | null;
  engagement: number | null;
  followers: number | null;
}

export interface AccountSummary {
  profileVisits: number | null;
  newFollowers: number | null;
  bioLinkClicks: number | null;
  bioLinkClicksSource?: 'publicações' | 'conta' | null;
  reposts: number | null;
  profileLinksTaps: number | null;
  conn: DashConnection;
  followers: number | null;
  followersDelta: number | null;
  reach: number | null;
  views: number | null;
  engagement: number | null;
  engagementRate: number | null;
  /** Alcance diário no período (null = dia sem leitura), pra sparkline. */
  spark: Array<number | null>;
  /** Sincronizou mas a Meta não entregou número nenhum no recorte. */
  empty: boolean;
  unavailable: string[];
}

export interface ManualPostAudience {
  date: string;
  followersPct: number | null;
  nonFollowersPct: number | null;
  age: AudienceSlice[]; gender: AudienceSlice[];
  city: AudienceSlice[]; country: AudienceSlice[];
}
export interface PostAudienceData {
  reachFollowers: number | null; reachNonFollowers: number | null;
  reachUnknown: number | null; viewsFollowers: number | null;
  viewsNonFollowers: number | null; viewsUnknown: number | null;
  age: AudienceSlice[]; gender: AudienceSlice[];
  city: AudienceSlice[]; country: AudienceSlice[];
  manual?: ManualPostAudience | null;
}
export interface RankedPost extends DashPost {
  score: number | null;
  /** Insights da publicação (null = Meta não entregou / sync antigo). */
  reach: number | null;
  views: number | null;
  saved: number | null;
  totalInteractions: number | null;
  profileVisits: number | null;
  follows: number | null;
  bioLinkClicks: number | null;
  reposts: number | null;
  /** Audiência da publicação (modo Audiência só no interno). */
  audience: PostAudienceData | null;
  /** Conversões derivadas do próprio post (rotuladas na tela). */
  visitToFollowerRate: number | null;
  reachToVisitRate: number | null;
  visitToBioLinkRate: number | null;
  /** Engajamento ÷ alcance do post (%); null sem alcance real. */
  engagementRate: number | null;
}

export interface StoryItem extends DashPost {
  reach: number | null;
  views: number | null;
  replies: number | null;
  tapsForward: number | null;
  tapsBack: number | null;
  exits: number | null;
  profileVisits: number | null;
  follows: number | null;
}

export interface StoriesSummary {
  items: StoryItem[];
  count: number;
  reach: number | null;
  views: number | null;
  replies: number | null;
}

/** Resumo concreto de uma série diária, só com dias que têm leitura. */
export interface SeriesSummary {
  total: number | null;
  /** Média por dia com leitura entregue. */
  avgPerDay: number | null;
  peak: number | null;
  peakDate: string | null;
  /** Dias do recorte com leitura (null não conta). */
  readingDays: number;
}

export interface FollowersSummary {
  /** Total no início do recorte (primeira leitura conhecida). */
  start: number | null;
  /** Total no fim do recorte (última leitura conhecida). */
  end: number | null;
  /** Variação líquida no recorte; null sem base real. */
  delta: number | null;
  /** Dias distintos com leitura de seguidores no recorte. */
  readings: number;
  firstDate: string | null;
  lastDate: string | null;
}

/** Audiência da conta (só gestor; fora do portal/PDF do cliente). */
export interface AudienceSlice { label: string; value: number }
export interface AudienceBreakdowns {
  age: AudienceSlice[]; gender: AudienceSlice[];
  city: AudienceSlice[]; country: AudienceSlice[];
}
export interface AudienceData {
  date: string;
  followers: AudienceBreakdowns;
  engaged: AudienceBreakdowns;
  reached?: AudienceBreakdowns;
  followType: {
    reachFollowers: number | null; reachNonFollowers: number | null;
    reachUnknown: number | null; viewsFollowers: number | null;
    viewsNonFollowers: number | null; viewsUnknown: number | null;
  } | null;
  notes: string[];
}
export interface AccountAudience {
  conn: DashConnection;
  audience: AudienceData | null;
}

export interface DashboardData {
  scoped: DashConnection[];
  range: { start: string; end: string; prevStart: string; prevEnd: string; days: number };
  followers: KpiValue;
  reach: KpiValue;
  views: KpiValue;
  engagement: KpiValue;
  postsInPeriod: KpiValue;
  engagementRate: KpiValue;
  /** Visitas ao perfil: conta quando a Meta entrega; senão soma das
   * publicações do período, rotulada pela fonte. */
  profileVisits: KpiValue;
  profileVisitsSource: 'conta' | 'publicações' | null;
  newFollowers: KpiValue;
  newFollowersSource: 'conta' | 'publicações' | 'variação' | null;
  /** Toques no link da bio vindos das publicações do período. */
  bioLinkClicks: KpiValue;
  bioLinkClicksSource: 'publicações' | 'conta' | null;
  /** Toques nos links/botões do perfil (conta, profile_links_taps). */
  profileLinksTaps: KpiValue;
  reposts: KpiValue;
  repostsSource: 'conta' | 'publicações' | null;
  daily: DayPoint[];
  byAccount: AccountSummary[];
  /** Audiência por conta (leitura mais recente sincronizada). */
  audience: AccountAudience[];
  ranking: RankedPost[];
  unavailable: string[];
  lastSync: string | null;
  stories: StoriesSummary;
  summaries: {
    reach: SeriesSummary;
    views: SeriesSummary;
    engagement: SeriesSummary;
    followers: FollowersSummary;
  };
}

const DAY_MS = 24 * 3600 * 1000;

export function dateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDays(key: string, days: number): string {
  return dateKey(new Date(new Date(`${key}T00:00:00Z`).getTime() + days * DAY_MS));
}

function sumField(snaps: DashSnapshot[], field: MetricField): number | null {
  const values = snaps.map((s) => s[field]).filter((v): v is number => v !== null);
  return values.length ? values.reduce((a, b) => a + b, 0) : null;
}

type ExtraField = 'profileVisits' | 'newFollowers' | 'profileLinksTaps' | 'reposts';
const EXTRA_MARKER = '__DAILY_EXTRA__';
export function snapshotExtra(snap: DashSnapshot): Partial<Record<ExtraField, number>> {
  const item = (snap.unavailable ?? []).find((i) => i.startsWith(EXTRA_MARKER));
  if (!item) return {};
  try {
    const parsed = JSON.parse(item.slice(EXTRA_MARKER.length)) as Record<string, unknown>;
    const out: Partial<Record<ExtraField, number>> = {};
    for (const field of ['profileVisits', 'newFollowers', 'profileLinksTaps', 'reposts'] as ExtraField[]) {
      if (typeof parsed[field] === 'number') out[field] = parsed[field] as number;
    }
    return out;
  } catch { return {}; }
}
/** Audiência guardada no marcador do snapshot (sync novo). */
export function snapshotAudience(snap: DashSnapshot): AudienceData | null {
  const item = (snap.unavailable ?? []).find((i) => i.startsWith(EXTRA_MARKER));
  if (!item) return null;
  try {
    const parsed = JSON.parse(item.slice(EXTRA_MARKER.length)) as {
      audience?: AudienceData | null;
    };
    return parsed.audience && typeof parsed.audience === 'object'
      ? parsed.audience : null;
  } catch { return null; }
}
export function cleanUnavailable(items: string[] | null | undefined): string[] {
  return (items ?? []).filter((i) => !i.startsWith(EXTRA_MARKER));
}
function sumExtra(snaps: DashSnapshot[], field: ExtraField): number | null {
  const values = snaps.map((snap) => snapshotExtra(snap)[field])
    .filter((v): v is number => typeof v === 'number');
  return values.length ? values.reduce((a, b) => a + b, 0) : null;
}

function kpi(current: number | null, previous: number | null): KpiValue {
  if (current === null || previous === null) {
    return { value: current, deltaPct: null, deltaAbs: null };
  }
  return {
    value: current,
    deltaAbs: current - previous,
    deltaPct: previous > 0 ? ((current - previous) / previous) * 100 : null,
  };
}

/**
 * Variação líquida de seguidores no recorte: última leitura até o fim
 * menos a última leitura antes do início; sem leitura anterior, usa a
 * primeira do período se houver 2+ dias de leitura. Nunca bruto.
 */
function followersDelta(
  readings: Array<{ date: string; value: number }>,
  start: string,
  end: string,
): number | null {
  const upToEnd = readings.filter((r) => r.date <= end);
  if (!upToEnd.length) return null;
  const last = upToEnd[upToEnd.length - 1];
  const before = upToEnd.filter((r) => r.date < start);
  if (before.length) return last.value - before[before.length - 1].value;
  const inRange = upToEnd.filter((r) => r.date >= start);
  if (inRange.length > 1 && inRange[0].date !== last.date) {
    return last.value - inRange[0].value;
  }
  return null;
}


/** Total/média/pico de uma série diária, ignorando dia sem leitura. */
export function summarizeSeries(
  daily: DayPoint[], field: MetricField,
): SeriesSummary {
  let total: number | null = null;
  let peak: number | null = null;
  let peakDate: string | null = null;
  let readingDays = 0;
  for (const day of daily) {
    const value = day[field];
    if (value === null) continue;
    readingDays += 1;
    total = (total ?? 0) + value;
    if (peak === null || value > peak) { peak = value; peakDate = day.date; }
  }
  return {
    total,
    avgPerDay: total !== null && readingDays > 0 ? total / readingDays : null,
    peak,
    peakDate,
    readingDays,
  };
}

export function computeDashboard(input: {
  connections: DashConnection[];
  snapshots: DashSnapshot[];
  posts: DashPost[];
  focusClientId: string;
  network: string;
  days?: number;
  /** Período personalizado (mini calendário): início/fim inclusivos. */
  range?: { start: string; end: string };
  now?: Date;
}): DashboardData {
  const { connections, snapshots, posts, focusClientId, network } = input;
  const today = dateKey(input.now ?? new Date());
  const custom = input.range && input.range.start <= input.range.end ? input.range : null;
  const end = custom ? custom.end : today;
  const start = custom ? custom.start : addDays(end, -((input.days ?? 30) - 1));
  const days = Math.max(1, Math.round(
    (new Date(`${end}T00:00:00Z`).getTime() - new Date(`${start}T00:00:00Z`).getTime()) / DAY_MS,
  ) + 1);
  const prevEnd = addDays(start, -1);
  const prevStart = addDays(prevEnd, -(days - 1));
  const range = { start, end, prevStart, prevEnd, days };

  const scoped = connections.filter(
    (c) => (focusClientId === 'all' || c.client_id === focusClientId)
      && (network === 'all' || c.asset_type === network),
  );
  const scopedIds = new Set(scoped.map((c) => c.id));
  const own = snapshots.filter((s) => scopedIds.has(s.connection_id));
  const inRange = (s: DashSnapshot, from: string, to: string) =>
    s.snapshot_date >= from && s.snapshot_date <= to;
  const current = own.filter((s) => inRange(s, start, end));
  const previous = own.filter((s) => inRange(s, prevStart, prevEnd));

  // Seguidores: leitura mais recente por conta + variação líquida somada
  // só das contas que têm base real (sem base, não entra na variação).
  let followersTotal: number | null = null;
  let followersDeltaTotal: number | null = null;
  const readingsByConn = new Map<string, Array<{ date: string; value: number }>>();
  for (const conn of scoped) {
    const readings = own
      .filter((s) => s.connection_id === conn.id && s.followers !== null)
      .map((s) => ({ date: s.snapshot_date, value: s.followers as number }))
      .sort((a, b) => a.date.localeCompare(b.date));
    readingsByConn.set(conn.id, readings);
    const upToEnd = readings.filter((r) => r.date <= end);
    if (upToEnd.length) {
      followersTotal = (followersTotal ?? 0) + upToEnd[upToEnd.length - 1].value;
    }
    const delta = followersDelta(readings, start, end);
    if (delta !== null) followersDeltaTotal = (followersDeltaTotal ?? 0) + delta;
  }
  const followers: KpiValue = {
    value: followersTotal,
    deltaAbs: followersDeltaTotal,
    deltaPct: followersTotal !== null && followersDeltaTotal !== null
      && followersTotal - followersDeltaTotal > 0
      ? (followersDeltaTotal / (followersTotal - followersDeltaTotal)) * 100
      : null,
  };

  const reach = kpi(sumField(current, 'reach'), sumField(previous, 'reach'));
  const views = kpi(sumField(current, 'views'), sumField(previous, 'views'));
  const engagement = kpi(
    sumField(current, 'engagement'), sumField(previous, 'engagement'),
  );

  // Taxa de engajamento sobre o alcance, só de números reais dos dois lados.
  const rate = (eng: number | null, rch: number | null) =>
    eng !== null && rch !== null && rch > 0 ? (eng / rch) * 100 : null;
  const engagementRate = kpi(
    rate(engagement.value, reach.value),
    rate(sumField(previous, 'engagement'), sumField(previous, 'reach')),
  );

  // Posts no período: delta do posts_count por conta quando a Meta
  // entrega; senão, contagem dos posts sincronizados publicados no
  // recorte (sem variação, porque a lista recente é truncada).
  const postsDelta = (from: string, to: string): number | null => {
    let total: number | null = null;
    for (const conn of scoped) {
      const readings = own
        .filter((s) => s.connection_id === conn.id && s.posts_count !== null)
        .map((s) => ({ date: s.snapshot_date, value: s.posts_count as number }))
        .sort((a, b) => a.date.localeCompare(b.date));
      const delta = followersDelta(readings, from, to);
      if (delta !== null) total = (total ?? 0) + delta;
    }
    return total;
  };
  const scopedPosts = posts.filter((p) => scopedIds.has(p.connection_id));
  const publishedIn = (from: string, to: string) => scopedPosts.filter((p) => {
    if (!p.published_at || p.media_type === 'STORY') return false;
    const day = p.published_at.slice(0, 10);
    return day >= from && day <= to;
  });
  const postsCurrent = postsDelta(start, end);
  const postsInPeriod: KpiValue = postsCurrent !== null
    ? kpi(postsCurrent, postsDelta(prevStart, prevEnd))
    : { value: publishedIn(start, end).length, deltaPct: null, deltaAbs: null };

  // Série diária completa do recorte; dia sem leitura fica null (buraco
  // honesto no gráfico, nunca zero inventado). Seguidores carregam a
  // última leitura conhecida de cada conta.
  const daily: DayPoint[] = [];
  for (let i = 0; i < days; i += 1) {
    const date = addDays(start, i);
    const daySnaps = current.filter((s) => s.snapshot_date === date);
    let followersDay: number | null = null;
    for (const conn of scoped) {
      const readings = (readingsByConn.get(conn.id) ?? []).filter((r) => r.date <= date);
      if (readings.length) {
        followersDay = (followersDay ?? 0) + readings[readings.length - 1].value;
      }
    }
    daily.push({
      date,
      reach: sumField(daySnaps, 'reach'),
      views: sumField(daySnaps, 'views'),
      engagement: sumField(daySnaps, 'engagement'),
      followers: followersDay,
    });
  }

  const decodeIns = (post: DashPost): Record<string, number | null> => {
    const marker = '\n__POST_INSIGHTS__';
    const idx = post.caption?.indexOf(marker) ?? -1;
    if (!post.caption || idx < 0) return {};
    try { return JSON.parse(post.caption.slice(idx + marker.length)); }
    catch { return {}; }
  };
  const postSum = (from: string, to: string, field: string): number | null => {
    const values = publishedIn(from, to).map((post) => decodeIns(post)[field])
      .filter((v): v is number => typeof v === 'number');
    return values.length ? values.reduce((a, b) => a + b, 0) : null;
  };
  const accountOrPosts = (
    field: ExtraField, postField: string,
  ): { kpi: KpiValue; source: 'conta' | 'publicações' | null } => {
    const accountNow = sumExtra(current, field);
    if (accountNow !== null) {
      return { kpi: kpi(accountNow, sumExtra(previous, field)), source: 'conta' };
    }
    const postsNow = postSum(start, end, postField);
    if (postsNow !== null) {
      return { kpi: kpi(postsNow, postSum(prevStart, prevEnd, postField)), source: 'publicações' };
    }
    return { kpi: { value: null, deltaPct: null, deltaAbs: null }, source: null };
  };
  const profileVisitsCalc = accountOrPosts('profileVisits', 'profileVisits');
  const repostsCalc = accountOrPosts('reposts', 'reposts');
  const newFollowersBase = accountOrPosts('newFollowers', 'follows');
  // Novos seguidores nunca "—" quando a série de seguidores já mostra
  // a variação líquida do período (West: +15 no card, KPI vazio).
  const newFollowersCalc = newFollowersBase.kpi.value !== null
    ? newFollowersBase
    : followersDeltaTotal !== null
      ? {
          kpi: { value: followersDeltaTotal, deltaPct: null, deltaAbs: null },
          source: 'variação' as const,
        }
      : newFollowersBase;
  const profileLinksTaps = kpi(
    sumExtra(current, 'profileLinksTaps'), sumExtra(previous, 'profileLinksTaps'),
  );
  // Por publicação quando a Meta entrega; senão total da conta
  // (profile_links_taps), rotulado — nunca atribuído a post.
  const bioPostsNow = postSum(start, end, 'bioLinkClicks');
  const bioLinkClicks = bioPostsNow !== null
    ? kpi(bioPostsNow, postSum(prevStart, prevEnd, 'bioLinkClicks'))
    : profileLinksTaps;
  const bioLinkClicksSource = bioPostsNow !== null
    ? 'publicações' as const
    : profileLinksTaps.value !== null ? 'conta' as const : null;

  const byAccount: AccountSummary[] = scoped.map((conn) => {
    const ownCurrent = current.filter((s) => s.connection_id === conn.id);
    const readings = readingsByConn.get(conn.id) ?? [];
    const upToEnd = readings.filter((r) => r.date <= end);
    const accountReach = sumField(ownCurrent, 'reach');
    const accountViews = sumField(ownCurrent, 'views');
    const accountEngagement = sumField(ownCurrent, 'engagement');
    const accountFollowers = upToEnd.length ? upToEnd[upToEnd.length - 1].value : null;
    const spark = daily.map((day) => sumField(
      ownCurrent.filter((s) => s.snapshot_date === day.date), 'reach',
    ));
    const hasNumber = [accountReach, accountViews, accountEngagement, accountFollowers]
      .some((v) => v !== null && v > 0);
    const ownPosts = publishedIn(start, end)
      .filter((post) => post.connection_id === conn.id);
    const ownPostSum = (field: string): number | null => {
      const values = ownPosts.map((post) => decodeIns(post)[field])
        .filter((v): v is number => typeof v === 'number');
      return values.length ? values.reduce((a, b) => a + b, 0) : null;
    };
    return {
      conn,
      profileVisits: sumExtra(ownCurrent, 'profileVisits') ?? ownPostSum('profileVisits'),
      newFollowers: sumExtra(ownCurrent, 'newFollowers') ?? ownPostSum('follows')
        ?? followersDelta(readings, start, end),
      bioLinkClicks: ownPostSum('bioLinkClicks') ?? sumExtra(ownCurrent, 'profileLinksTaps'),
      bioLinkClicksSource: ownPostSum('bioLinkClicks') !== null ? 'publicações' : sumExtra(ownCurrent, 'profileLinksTaps') !== null ? 'conta' : null,
      profileLinksTaps: sumExtra(ownCurrent, 'profileLinksTaps'),
      reposts: sumExtra(ownCurrent, 'reposts') ?? ownPostSum('reposts'),
      followers: accountFollowers,
      followersDelta: followersDelta(readings, start, end),
      reach: accountReach,
      views: accountViews,
      engagement: accountEngagement,
      engagementRate: rate(accountEngagement, accountReach),
      spark,
      empty: !hasNumber,
      unavailable: [...new Set(ownCurrent.flatMap((s) => cleanUnavailable(s.unavailable)))],
    };
  });

  const ranking: RankedPost[] = publishedIn(start, end)
    .map((post) => {
      // Insights por publicação viajam no fim do caption (sem SQL novo).
      let caption = post.caption;
      let ins: Record<string, number | null> & { audience?: PostAudienceData | null } = {};
      const marker = '\n__POST_INSIGHTS__';
      const idx = caption?.indexOf(marker) ?? -1;
      if (caption && idx >= 0) {
        try { ins = JSON.parse(caption.slice(idx + marker.length)); } catch { ins = {}; }
        caption = caption.slice(0, idx) || null;
      }
      const likes = ins.likes ?? post.likes;
      const comments = ins.comments ?? post.comments;
      const shares = ins.shares ?? post.shares;
      const saved = ins.saved ?? null;
      const totalInteractions = ins.totalInteractions ?? null;
      const parts = [likes, comments, shares, saved]
        .filter((v): v is number => v !== null);
      const score = totalInteractions
        ?? (parts.length ? parts.reduce((a, b) => a + b, 0) : null);
      const reach = ins.reach ?? null;
      return {
        ...post, caption, likes, comments, shares, score,
        reach, views: ins.views ?? null, saved, totalInteractions,
        profileVisits: ins.profileVisits ?? null,
        follows: ins.follows ?? null,
        bioLinkClicks: ins.bioLinkClicks ?? null,
        reposts: ins.reposts ?? null,
        audience: ins.audience && typeof ins.audience === 'object' ? ins.audience : null,
        engagementRate: score !== null && reach !== null && reach > 0
          ? (score / reach) * 100 : null,
        visitToFollowerRate: ins.follows != null && ins.profileVisits != null
          && ins.profileVisits > 0
          ? (ins.follows / ins.profileVisits) * 100 : null,
        reachToVisitRate: ins.profileVisits != null && reach !== null && reach > 0
          ? (ins.profileVisits / reach) * 100 : null,
        visitToBioLinkRate: ins.bioLinkClicks != null
          && ins.profileVisits != null && ins.profileVisits > 0
          ? (ins.bioLinkClicks / ins.profileVisits) * 100 : null,
      };
    })
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1)
      || (b.published_at ?? '').localeCompare(a.published_at ?? ''))
    .slice(0, 10);

  // Resumo de seguidores: início/fim/variação escritos no card e nº de
  // dias com leitura real no recorte (1 leitura = sem gráfico vazio).
  const followerReadingDates = [...new Set(
    current.filter((snap) => snap.followers !== null).map((snap) => snap.snapshot_date),
  )].sort();
  const dailyFollowers = daily.filter((d) => d.followers !== null);
  const followersSummary: FollowersSummary = {
    start: dailyFollowers.length ? dailyFollowers[0].followers : null,
    end: dailyFollowers.length
      ? dailyFollowers[dailyFollowers.length - 1].followers : null,
    delta: followers.deltaAbs,
    readings: followerReadingDates.length,
    firstDate: followerReadingDates[0] ?? null,
    lastDate: followerReadingDates[followerReadingDates.length - 1] ?? null,
  };

  // Stories sincronizados no recorte (insights decodificados do
  // caption; Story expira em 24h, o guardado continua valendo).
  const storyItems: StoryItem[] = scopedPosts
    .filter((post) => post.media_type === 'STORY' && post.published_at
      && post.published_at.slice(0, 10) >= start
      && post.published_at.slice(0, 10) <= end)
    .map((post) => {
      let parsed: Record<string, number | null> = {};
      if (post.caption?.startsWith('__STORY_INSIGHTS__')) {
        try { parsed = JSON.parse(post.caption.slice('__STORY_INSIGHTS__'.length)); }
        catch { parsed = {}; }
      }
      return {
        ...post,
        reach: parsed.reach ?? null,
        views: parsed.views ?? null,
        replies: parsed.replies ?? post.comments ?? null,
        tapsForward: parsed.tapsForward ?? null,
        tapsBack: parsed.tapsBack ?? null,
        exits: parsed.exits ?? null,
        profileVisits: parsed.profileVisits ?? null,
        follows: parsed.follows ?? null,
      };
    })
    .sort((a, b) => (b.published_at ?? '').localeCompare(a.published_at ?? ''));
  const storySum = (field: 'reach' | 'views' | 'replies'): number | null => {
    const values = storyItems.map((item) => item[field])
      .filter((v): v is number => v !== null);
    return values.length ? values.reduce((a, b) => a + b, 0) : null;
  };
  const stories: StoriesSummary = {
    items: storyItems,
    count: storyItems.length,
    reach: storySum('reach'),
    views: storySum('views'),
    replies: storySum('replies'),
  };

  const lastSync = scoped
    .map((c) => c.last_sync_at).filter((v): v is string => Boolean(v))
    .sort().reverse()[0] ?? null;

  // Diagnóstico guardado internamente (sem card na tela desde
  // 2026-12-29, Gabriel pediu pra tirar): além dos snapshots do
  // recorte, entra o unavailable do snapshot mais recente de cada
  // conta (mesmo fora do período) e um item concreto por conta se há
  // post em destaque sem alcance/visualizações sem motivo gravado.
  const latestUnavailable = scoped.flatMap((conn) => {
    const ownSnaps = own.filter((snap) => snap.connection_id === conn.id)
      .sort((a, b) => b.snapshot_date.localeCompare(a.snapshot_date));
    return cleanUnavailable(ownSnaps[0]?.unavailable);
  });
  const unavailableAll = [...new Set([
    ...current.flatMap((snap) => cleanUnavailable(snap.unavailable)),
    ...cleanUnavailable(latestUnavailable),
  ])];
  for (const post of ranking) {
    if (post.reach !== null || post.views !== null) continue;
    const conn = scoped.find((c) => c.id === post.connection_id);
    if (!conn) continue;
    const hasReason = unavailableAll.some((item) =>
      item.startsWith('Insights por publicação') && item.includes(`(${conn.asset_name})`));
    if (!hasReason) {
      unavailableAll.push(
        `Insights por publicação (${conn.asset_name}): a última sincronização `
        + 'gravada não trouxe alcance/visualizações nem motivo (sync anterior '
        + 'a esta leitura). Clique em Sincronizar agora; se persistir, '
        + 'Reconecte esta conta.',
      );
    }
  }

  for (const account of byAccount) {
    if (account.conn.asset_type !== 'instagram') continue;
    const missingProfile = account.profileVisits === null
      && account.bioLinkClicks === null && account.profileLinksTaps === null;
    if (!missingProfile) continue;
    const hasReason = unavailableAll.some((item) =>
      /Visitas ao perfil|link da bio|links do perfil/i.test(item));
    if (!hasReason) {
      unavailableAll.push(
        `Visitas ao perfil e toques no link da bio (${account.conn.asset_name}): `
        + 'a última sincronização gravada não trouxe essas métricas nem o '
        + 'motivo (sync anterior a esta leitura). A sincronização automática '
        + 'ao abrir Métricas busca de novo; se persistir, o motivo da Meta '
        + 'aparece aqui.',
      );
    }
  }

  // Audiência: só a leitura do snapshot mais recente de cada conta
  // (Gabriel, 2026-12-29: dado antigo é irrelevante, sem histórico) —
  // se o último sync não trouxe, estado honesto curto, nunca a
  // leitura de um dia anterior.
  const audience: AccountAudience[] = scoped.map((conn) => {
    const latest = own.filter((s) => s.connection_id === conn.id)
      .sort((a, b) => b.snapshot_date.localeCompare(a.snapshot_date))[0];
    return { conn, audience: latest ? snapshotAudience(latest) : null };
  });

  return {
    scoped,
    range,
    followers,
    reach,
    views,
    engagement,
    postsInPeriod,
    engagementRate,
    profileVisits: profileVisitsCalc.kpi,
    profileVisitsSource: profileVisitsCalc.source,
    newFollowers: newFollowersCalc.kpi,
    newFollowersSource: newFollowersCalc.source,
    bioLinkClicks,
    bioLinkClicksSource,
    profileLinksTaps,
    reposts: repostsCalc.kpi,
    repostsSource: repostsCalc.source,
    daily,
    byAccount,
    audience,
    ranking,
    unavailable: unavailableAll,
    stories,
    lastSync,
    summaries: {
      reach: summarizeSeries(daily, 'reach'),
      views: summarizeSeries(daily, 'views'),
      engagement: summarizeSeries(daily, 'engagement'),
      followers: followersSummary,
    },
  };
}
