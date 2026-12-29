import {
  decodePostCaption, encodePostCaption, type ManualPostAudience,
  type PostAudience,
} from '@/lib/metaMetrics';
import { metricsJson, requireManager } from '@/lib/metricsServer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Audiência micro importada do app (Gabriel, 2026-12-29, print Post
 * insights > Audience): a API oficial não entrega idade/gênero/país
 * por mídia em nenhum login (Facebook/Instagram/Unified) — demografia
 * documentada é de conta. Gabriel cola os % que o app mostra e ficam
 * guardados no JSON do post, rotulados como importados, preservados
 * nas sincronizações seguintes. Nada é inventado nem estimado.
 */
const pctOrNull = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v.replace(',', '.')) : Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n * 10) / 10 : null;
};
const slices = (v: unknown) => (Array.isArray(v) ? v : [])
  .map((item) => {
    const row = item as { label?: unknown; value?: unknown };
    const value = pctOrNull(row?.value);
    const label = typeof row?.label === 'string' ? row.label.trim().slice(0, 60) : '';
    return label && value !== null ? { label, value } : null;
  })
  .filter((x): x is { label: string; value: number } => x !== null)
  .slice(0, 12);

export async function POST(request: Request) {
  const auth = await requireManager(request);
  if ('response' in auth) return auth.response;
  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; }
  catch { return metricsJson({ ok: false, message: 'Dados inválidos.' }, 400); }
  const postId = typeof body.postId === 'string' ? body.postId : '';
  if (!postId) return metricsJson({ ok: false, message: 'Post não informado.' }, 400);

  const manual: ManualPostAudience = {
    date: new Date().toISOString().slice(0, 10),
    followersPct: pctOrNull(body.followersPct),
    nonFollowersPct: pctOrNull(body.nonFollowersPct),
    age: slices(body.age),
    gender: slices(body.gender),
    city: slices(body.city),
    country: slices(body.country),
  };
  const hasAny = manual.followersPct !== null || manual.nonFollowersPct !== null
    || manual.age.length || manual.gender.length
    || manual.city.length || manual.country.length;
  if (!hasAny) {
    return metricsJson({
      ok: false,
      message: 'Preencha pelo menos um percentual do app (seguidores, idade, gênero, país ou cidade).',
    }, 400);
  }

  const { data: post, error } = await auth.supabase.from('metrics_posts')
    .select('id, caption')
    .eq('id', postId).eq('owner_id', auth.userId).maybeSingle();
  if (error || !post) {
    return metricsJson({ ok: false, message: 'Post não encontrado nas suas métricas.' }, 404);
  }
  const decoded = decodePostCaption(post.caption as string | null);
  const insights = decoded.insights ?? {
    reach: null, views: null, likes: null, comments: null, shares: null,
    saved: null, totalInteractions: null, profileVisits: null,
    follows: null, bioLinkClicks: null, reposts: null, audience: null,
  };
  const audience: PostAudience = {
    v: insights.audience?.v ?? 2,
    reachFollowers: insights.audience?.reachFollowers ?? null,
    reachNonFollowers: insights.audience?.reachNonFollowers ?? null,
    reachUnknown: insights.audience?.reachUnknown ?? null,
    viewsFollowers: insights.audience?.viewsFollowers ?? null,
    viewsNonFollowers: insights.audience?.viewsNonFollowers ?? null,
    viewsUnknown: insights.audience?.viewsUnknown ?? null,
    age: insights.audience?.age ?? [],
    gender: insights.audience?.gender ?? [],
    city: insights.audience?.city ?? [],
    country: insights.audience?.country ?? [],
    manual,
  };
  const { error: updateError } = await auth.supabase.from('metrics_posts')
    .update({
      caption: encodePostCaption(decoded.caption, { ...insights, audience }),
      updated_at: new Date().toISOString(),
    })
    .eq('id', postId).eq('owner_id', auth.userId);
  if (updateError) {
    return metricsJson({ ok: false, message: 'Não consegui salvar a audiência importada.' }, 502);
  }
  return metricsJson({ ok: true, manual });
}
