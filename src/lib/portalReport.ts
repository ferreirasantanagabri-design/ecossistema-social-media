/**
 * Relatório do portal do cliente (Gabriel, 29/12/2026): últimos 7 dias
 * contados da data em que o LINK foi gerado (gerou terça, pega até a
 * terça anterior), separado por rede — Instagram e Facebook nunca se
 * misturam sem rótulo; total só existe rotulado "Instagram + Facebook".
 * Número que a Meta não entregou fica null e a tela mostra "—".
 * Puro e testável: nenhuma métrica é inventada aqui.
 */

export interface PortalReportSnapshot {
  date: string; // YYYY-MM-DD
  followers: number | null;
  postsCount: number | null;
  reach: number | null;
  views: number | null;
  engagement: number | null;
  profileVisits?: number | null;
  newFollowers?: number | null;
  profileLinksTaps?: number | null;
  reposts?: number | null;
}
export interface PortalReportPost {
  id: string;
  /** Título atribuído ao conteúdo no sistema, casado no bundle (SQL). */
  title?: string | null;
  caption: string | null;
  permalink: string | null;
  mediaType: string | null;
  thumbnailUrl: string | null;
  publishedAt: string | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  insights: {
    reach?: number | null; views?: number | null; saved?: number | null;
    totalInteractions?: number | null; likes?: number | null;
    comments?: number | null; shares?: number | null;
    profileVisits?: number | null; follows?: number | null;
    bioLinkClicks?: number | null; reposts?: number | null;
    replies?: number | null; tapsForward?: number | null;
    tapsBack?: number | null; exits?: number | null;
  } | null;
}
export interface PortalAudienceSlice { label: string; value: number }
export interface PortalAudienceBreakdowns {
  age: PortalAudienceSlice[]; gender: PortalAudienceSlice[];
  city: PortalAudienceSlice[]; country: PortalAudienceSlice[];
}
/** Audiência do cliente (Gabriel, 29/12): leitura mais recente
 * sincronizada, sem notas técnicas — dado antigo é irrelevante. */
export interface PortalAudience {
  date: string;
  followers: PortalAudienceBreakdowns;
  engaged: PortalAudienceBreakdowns;
  reached?: PortalAudienceBreakdowns;
  followType: {
    reachFollowers: number | null; reachNonFollowers: number | null;
    reachUnknown: number | null; viewsFollowers: number | null;
    viewsNonFollowers: number | null; viewsUnknown: number | null;
  } | null;
}
export interface PortalReportAccount {
  id: string;
  network: 'instagram' | 'facebook';
  name: string;
  handle: string | null;
  snapshots: PortalReportSnapshot[];
  posts: PortalReportPost[];
  /** Ausente = bundle antigo (SQL anterior): portal degrada sem o card. */
  audience?: PortalAudience | null;
}
export interface PortalReportData {
  linkCreatedAt: string;
  periodStart: string; // YYYY-MM-DD
  periodEnd: string; // YYYY-MM-DD (= dia da geração do link)
  accounts: PortalReportAccount[];
  /** Cliques/leads lançados à mão (mês mais recente); só exibidos se > 0. */
  manual: { month: string; clicks: number; leads: number } | null;
}

export interface PortalDayPoint {
  date: string;
  reach: number | null;
  views: number | null;
  engagement: number | null;
  followers: number | null;
}
export interface PortalRankedPost extends PortalReportPost {
  /** Só o título do conteúdo (clean); sem título casado, 1ª linha curta. */
  displayTitle: string;
  network: 'instagram' | 'facebook';
  accountName: string;
  reach: number | null;
  views: number | null;
  saved: number | null;
  profileVisits: number | null;
  follows: number | null;
  bioLinkClicks: number | null;
  reposts: number | null;
  interactions: number | null;
  engagementRate: number | null;
}
export interface PortalStory extends PortalReportPost {
  reach: number | null;
  views: number | null;
  replies: number | null;
  tapsForward: number | null;
  tapsBack: number | null;
  exits: number | null;
  profileVisits: number | null;
  follows: number | null;
}
export interface PortalNetworkReport {
  network: 'instagram' | 'facebook' | 'total';
  label: string;
  accounts: Array<{ name: string; handle: string | null }>;
  reach: number | null;
  views: number | null;
  engagement: number | null;
  engagementRate: number | null;
  followers: number | null;
  followersDelta: number | null;
  profileVisits: number | null;
  newFollowers: number | null;
  bioLinkClicks: number | null;
  profileLinksTaps: number | null;
  reposts: number | null;
  postsCount: number | null;
  daily: PortalDayPoint[];
  /** Média de alcance por dia do período (só dias com leitura). */
  dailyReachAverage: number | null;
  dailyEngagementAverage: number | null;
  topPosts: PortalRankedPost[];
  stories: PortalStory[];
  storiesReach: number | null;
  storiesViews: number | null;
  storiesReplies: number | null;
  audiences: Array<{ name: string; handle: string | null; audience: PortalAudience | null }>;
  hasData: boolean;
}
export interface PortalReport {
  periodStart: string;
  periodEnd: string;
  periodLabel: string;
  networks: PortalNetworkReport[];
  total: PortalNetworkReport | null;
  manual: PortalReportData['manual'];
}

const DAY_MS = 24 * 3600 * 1000;
const TZ = 'America/Sao_Paulo';

/** Dia (YYYY-MM-DD) de um instante no fuso do Brasil. */
export function brazilDateKey(iso: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}
export function addDaysKey(key: string, days: number): string {
  return new Date(new Date(`${key}T00:00:00Z`).getTime() + days * DAY_MS)
    .toISOString().slice(0, 10);
}
/** Últimos 7 dias a partir da geração do link: [geração-7, geração]. */
export function linkReportPeriod(linkCreatedAt: string): { start: string; end: string } {
  const end = brazilDateKey(linkCreatedAt);
  return { start: addDaysKey(end, -7), end };
}
/** Mês vigente da geração do link (YYYY-MM) — aba Aprovações do Mês. */
export function linkMonthKey(linkCreatedAt: string): string {
  return brazilDateKey(linkCreatedAt).slice(0, 7);
}
/** Post entra em Aprovações do Mês se a data dele cai no mês do link. */
export function inLinkMonth(iso: string | null, monthKey: string): boolean {
  return Boolean(iso) && brazilDateKey(iso as string).slice(0, 7) === monthKey;
}
export function monthLabel(monthKey: string): string {
  const label = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' })
    .format(new Date(`${monthKey}-15T12:00:00Z`));
  return label.charAt(0).toUpperCase() + label.slice(1);
}
function dayLabel(key: string): string {
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' })
    .format(new Date(`${key}T12:00:00Z`));
}
export function periodLabel(start: string, end: string): string {
  return `${dayLabel(start)} a ${dayLabel(end)} · últimos 7 dias até a geração deste link`;
}

function sum(values: Array<number | null>): number | null {
  const present = values.filter((v): v is number => v !== null && v !== undefined);
  return present.length ? present.reduce((a, b) => a + b, 0) : null;
}
export function average(values: Array<number | null>): number | null {
  const present = values.filter((v): v is number => v !== null && v !== undefined);
  return present.length ? present.reduce((a, b) => a + b, 0) / present.length : null;
}

/**
 * Título da publicação em destaque (Gabriel, 29/12): só o título
 * atribuído ao conteúdo no sistema; sem título casado, a primeira linha
 * da legenda — completinha, sem reticências ("pode expor os titulos
 * completinhos ok? nao se acanhe"). A tela quebra a linha elegante.
 */
export function postDisplayTitle(post: { title?: string | null; caption: string | null }): string {
  const title = (post.title ?? '').trim();
  if (title) return title;
  const firstLine = (post.caption ?? '').split(/\r?\n/)
    .map((line) => line.trim()).find(Boolean) ?? '';
  return firstLine || 'Publicação sem título';
}

/** Variação líquida de uma leitura acumulada (seguidores/posts). */
function accumulatedDelta(
  readings: Array<{ date: string; value: number }>, start: string, end: string,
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

function buildReport(
  network: PortalNetworkReport['network'],
  label: string,
  accounts: PortalReportAccount[],
  start: string,
  end: string,
): PortalNetworkReport {
  const inPeriod = (date: string) => date >= start && date <= end;
  const snaps = accounts.flatMap((a) => a.snapshots);
  const periodSnaps = snaps.filter((s) => inPeriod(s.date));
  const reach = sum(periodSnaps.map((s) => s.reach));
  const views = sum(periodSnaps.map((s) => s.views));
  const engagement = sum(periodSnaps.map((s) => s.engagement));
  const accountProfileVisits = sum(periodSnaps.map((s) => s.profileVisits ?? null));
  const accountNewFollowers = sum(periodSnaps.map((s) => s.newFollowers ?? null));
  const profileLinksTaps = sum(periodSnaps.map((s) => s.profileLinksTaps ?? null));
  const accountReposts = sum(periodSnaps.map((s) => s.reposts ?? null));

  let followers: number | null = null;
  let followersDelta: number | null = null;
  let postsDelta: number | null = null;
  for (const account of accounts) {
    const followerReadings = account.snapshots
      .filter((s) => s.followers !== null)
      .map((s) => ({ date: s.date, value: s.followers as number }))
      .sort((a, b) => a.date.localeCompare(b.date));
    const upToEnd = followerReadings.filter((r) => r.date <= end);
    if (upToEnd.length) followers = (followers ?? 0) + upToEnd[upToEnd.length - 1].value;
    const delta = accumulatedDelta(followerReadings, start, end);
    if (delta !== null) followersDelta = (followersDelta ?? 0) + delta;
    const postReadings = account.snapshots
      .filter((s) => s.postsCount !== null)
      .map((s) => ({ date: s.date, value: s.postsCount as number }))
      .sort((a, b) => a.date.localeCompare(b.date));
    const pDelta = accumulatedDelta(postReadings, start, end);
    if (pDelta !== null) postsDelta = (postsDelta ?? 0) + pDelta;
  }

  const periodPosts = accounts.flatMap((account) =>
    account.posts
      .filter((p) => p.publishedAt && inPeriod(brazilDateKey(p.publishedAt)))
      .map((p) => ({ post: p, account })));
  const feedPosts = periodPosts.filter(({ post }) => post.mediaType !== 'STORY');
  const postsCount = postsDelta !== null ? postsDelta : feedPosts.length;

  const daily: PortalDayPoint[] = [];
  for (let date = start; date <= end; date = addDaysKey(date, 1)) {
    const daySnaps = periodSnaps.filter((s) => s.date === date);
    // Seguidores do dia: última leitura de cada conta até aquela data.
    let dayFollowers: number | null = null;
    for (const account of accounts) {
      const readings = account.snapshots
        .filter((s) => s.followers !== null && s.date <= date)
        .sort((a, b) => a.date.localeCompare(b.date));
      if (readings.length) {
        dayFollowers = (dayFollowers ?? 0) + (readings[readings.length - 1].followers as number);
      }
    }
    daily.push({
      date,
      reach: sum(daySnaps.map((s) => s.reach)),
      views: sum(daySnaps.map((s) => s.views)),
      engagement: sum(daySnaps.map((s) => s.engagement)),
      followers: dayFollowers,
    });
  }

  const topPosts: PortalRankedPost[] = feedPosts.map(({ post, account }) => {
    const ins = post.insights ?? {};
    const likes = ins.likes ?? post.likes;
    const comments = ins.comments ?? post.comments;
    const shares = ins.shares ?? post.shares;
    const saved = ins.saved ?? null;
    const parts = [likes, comments, shares, saved]
      .filter((v): v is number => v !== null && v !== undefined);
    const interactions = ins.totalInteractions
      ?? (parts.length ? parts.reduce((a, b) => a + b, 0) : null);
    const postReach = ins.reach ?? null;
    return {
      ...post, displayTitle: postDisplayTitle(post), likes, comments, shares,
      network: account.network, accountName: account.name,
      reach: postReach, views: ins.views ?? null, saved, interactions,
      profileVisits: ins.profileVisits ?? null,
      follows: ins.follows ?? null,
      bioLinkClicks: ins.bioLinkClicks ?? null,
      reposts: ins.reposts ?? null,
      engagementRate: interactions !== null && postReach !== null && postReach > 0
        ? (interactions / postReach) * 100 : null,
    };
  }).sort((a, b) => (b.interactions ?? -1) - (a.interactions ?? -1)
    || (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''))
    .slice(0, 5);

  const stories: PortalStory[] = periodPosts
    .filter(({ post }) => post.mediaType === 'STORY')
    .map(({ post }) => {
      const ins = post.insights ?? {};
      return {
        ...post,
        reach: ins.reach ?? null, views: ins.views ?? null,
        replies: ins.replies ?? post.comments ?? null,
        tapsForward: ins.tapsForward ?? null, tapsBack: ins.tapsBack ?? null,
        exits: ins.exits ?? null,
        profileVisits: ins.profileVisits ?? null,
        follows: ins.follows ?? null,
      };
    })
    .sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''));

  return {
    network, label,
    accounts: accounts.map((a) => ({ name: a.name, handle: a.handle })),
    reach, views, engagement,
    engagementRate: engagement !== null && reach !== null && reach > 0
      ? (engagement / reach) * 100 : null,
    followers, followersDelta, postsCount, daily,
    // Conta quando a Meta entrega; senão soma real das publicações.
    profileVisits: accountProfileVisits
      ?? sum(feedPosts.map(({ post }) => post.insights?.profileVisits ?? null)),
    // Nunca vazio quando a série de seguidores mostra a variação.
    newFollowers: accountNewFollowers
      ?? sum(feedPosts.map(({ post }) => post.insights?.follows ?? null))
      ?? followersDelta,
    bioLinkClicks: sum(feedPosts.map(({ post }) => post.insights?.bioLinkClicks ?? null)) ?? profileLinksTaps,
    profileLinksTaps,
    reposts: accountReposts
      ?? sum(feedPosts.map(({ post }) => post.insights?.reposts ?? null)),
    dailyReachAverage: average(daily.map((d) => d.reach)),
    dailyEngagementAverage: average(daily.map((d) => d.engagement)),
    topPosts, stories,
    storiesReach: sum(stories.map((s) => s.reach)),
    storiesViews: sum(stories.map((s) => s.views)),
    storiesReplies: sum(stories.map((s) => s.replies)),
    // Audiência por conta, só nas seções por rede (total não duplica).
    audiences: network === 'total' ? [] : accounts
      .filter((a) => a.audience !== undefined)
      .map((a) => ({ name: a.name, handle: a.handle, audience: a.audience ?? null })),
    hasData: [reach, views, engagement, followers].some((v) => v !== null)
      || topPosts.length > 0 || stories.length > 0,
  };
}

export function computePortalReport(data: PortalReportData): PortalReport {
  const { start, end } = linkReportPeriod(data.linkCreatedAt);
  const instagram = data.accounts.filter((a) => a.network === 'instagram');
  const facebook = data.accounts.filter((a) => a.network === 'facebook');
  const networks: PortalNetworkReport[] = [];
  if (instagram.length) networks.push(buildReport('instagram', 'Instagram', instagram, start, end));
  if (facebook.length) networks.push(buildReport('facebook', 'Facebook', facebook, start, end));
  const total = instagram.length && facebook.length
    ? buildReport('total', 'Total (Instagram + Facebook)', data.accounts, start, end)
    : null;
  const manual = data.manual && (data.manual.clicks > 0 || data.manual.leads > 0)
    ? data.manual : null;
  return {
    periodStart: start, periodEnd: end,
    periodLabel: periodLabel(start, end),
    networks, total, manual,
  };
}
