import { getSupabaseBrowser } from '@/lib/supabase/browser';
import { sortPosts } from '@/lib/postOrder';
import {
  parseClientMeta, serializeClientMeta, DEFAULT_ONBOARDING,
  type Activity, type ApprovalComment, type Asset, type Automation,
  type Client, type Metric, type Post,
} from '@/types/domain';

async function ownerId(): Promise<string> {
  const { data } = await getSupabaseBrowser().auth.getUser();
  if (!data.user) throw new Error('Faça login para continuar.');
  return data.user.id;
}
function fail(error: { message: string } | null) { if (error) throw new Error(error.message); }

export interface WorkspaceData {
  clients: Client[]; posts: Post[]; assets: Asset[]; metrics: Metric[];
  automations: Automation[]; comments: ApprovalComment[]; activity: Activity[];
}
export async function loadWorkspace(): Promise<WorkspaceData> {
  const sb = getSupabaseBrowser();
  const [clients, posts, assets, metrics, automations, comments, activity] = await Promise.all([
    sb.from('clients').select('*').order('created_at', { ascending: false }),
    sb.from('posts').select('*')
      .order('scheduled_at', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: true })
      .order('id', { ascending: true }),
    sb.from('assets').select('*').order('created_at', { ascending: false }),
    sb.from('metrics').select('*').order('month', { ascending: false }),
    sb.from('automations').select('*').order('created_at', { ascending: false }),
    sb.from('approval_comments').select('*').order('created_at', { ascending: false }),
    sb.from('activity').select('*').order('created_at', { ascending: false }).limit(80),
  ]);
  [clients, posts, assets, metrics, automations, comments, activity].forEach((r) => fail(r.error));
  return {
    clients: (clients.data ?? []) as Client[],
    // Ordem estável: publicação, depois primeiro salve (created_at), depois id.
    // Editar/salvar de novo nunca reordena (updated_at fora da conta).
    posts: sortPosts((posts.data ?? []) as Post[]),
    assets: (assets.data ?? []) as Asset[], metrics: (metrics.data ?? []) as Metric[],
    automations: (automations.data ?? []) as Automation[],
    comments: (comments.data ?? []) as ApprovalComment[],
    activity: (activity.data ?? []) as Activity[],
  };
}

/** Só as atividades recentes — usado pelo polling das notificações. */
export async function loadActivity(limit = 80): Promise<Activity[]> {
  const { data, error } = await getSupabaseBrowser()
    .from('activity').select('*').order('created_at', { ascending: false }).limit(limit);
  fail(error);
  return (data ?? []) as Activity[];
}
export async function saveClient(input: Partial<Client> & { name: string }): Promise<Client> {
  const sb = getSupabaseBrowser();
  const payload = {
    name: input.name, handle: input.handle || null, niche: input.niche || null,
    stage: input.stage || 'Ativo', color: input.color || '#11114e',
    tone_of_voice: input.tone_of_voice || null, persona: input.persona || null,
    notes: input.notes || null,
  };
  if (input.id) {
    const { data, error } = await sb.from('clients').update(payload).eq('id', input.id).select('*').single();
    fail(error); return data as Client;
  }
  const { data, error } = await sb.from('clients')
    .insert({ ...payload, owner_id: await ownerId() }).select('*').single();
  fail(error); return data as Client;
}
export async function deleteRow(table: string, id: string): Promise<void> {
  const { error } = await getSupabaseBrowser().from(table).delete().eq('id', id);
  fail(error);
}
export async function savePost(input: Partial<Post> & { client_id: string; title: string }): Promise<Post> {
  const sb = getSupabaseBrowser();
  const payload = {
    client_id: input.client_id, title: input.title, network: input.network || 'Instagram',
    format: input.format || 'Post', status: input.status || 'Ideia',
    scheduled_at: input.scheduled_at || null, caption: input.caption || null,
    hashtags: input.hashtags || null, cta: input.cta || null,
    media_url: input.media_url || null, checklist: input.checklist ?? [],
  };
  if (input.id) {
    const { data, error } = await sb.from('posts').update(payload).eq('id', input.id).select('*').single();
    fail(error); return data as Post;
  }
  const { data, error } = await sb.from('posts')
    .insert({ ...payload, owner_id: await ownerId() }).select('*').single();
  fail(error); return data as Post;
}
export async function updatePostFields(id: string, fields: Partial<Post>): Promise<void> {
  const { error } = await getSupabaseBrowser().from('posts').update(fields).eq('id', id);
  fail(error);
}
export async function saveAsset(input: Partial<Asset> & { client_id: string; title: string }): Promise<Asset> {
  const sb = getSupabaseBrowser();
  const payload = { client_id: input.client_id, kind: input.kind || 'Referência', title: input.title, content: input.content || null, url: input.url || null };
  if (input.id) {
    const { data, error } = await sb.from('assets').update(payload).eq('id', input.id).select('*').single();
    fail(error); return data as Asset;
  }
  const { data, error } = await sb.from('assets').insert({ ...payload, owner_id: await ownerId() }).select('*').single();
  fail(error); return data as Asset;
}
export async function saveMetricRow(input: Partial<Metric> & { client_id: string; month: string }): Promise<Metric> {
  const sb = getSupabaseBrowser();
  const payload = {
    client_id: input.client_id, month: input.month, reach: input.reach ?? 0,
    engagement: input.engagement ?? 0, followers: input.followers ?? 0,
    clicks: input.clicks ?? 0, leads: input.leads ?? 0,
  };
  if (input.id) {
    const { data, error } = await sb.from('metrics').update(payload).eq('id', input.id).select('*').single();
    fail(error); return data as Metric;
  }
  const { data, error } = await sb.from('metrics')
    .upsert({ ...payload, owner_id: await ownerId() }, { onConflict: 'client_id,month' })
    .select('*').single();
  fail(error); return data as Metric;
}
export async function saveAutomation(input: Partial<Automation> & { name: string; trigger_event: string; action: string }): Promise<Automation> {
  const sb = getSupabaseBrowser();
  const payload = { client_id: input.client_id || null, name: input.name, trigger_event: input.trigger_event, action: input.action, enabled: input.enabled ?? true };
  if (input.id) {
    const { data, error } = await sb.from('automations').update(payload).eq('id', input.id).select('*').single();
    fail(error); return data as Automation;
  }
  const { data, error } = await sb.from('automations').insert({ ...payload, owner_id: await ownerId() }).select('*').single();
  fail(error); return data as Automation;
}
export async function logActivity(event: string, detail: string, clientId?: string | null, postId?: string | null): Promise<void> {
  const { error } = await getSupabaseBrowser().from('activity').insert({
    owner_id: await ownerId(), client_id: clientId || null, post_id: postId || null, event, detail,
  });
  fail(error);
}
export async function resolveComment(id: string, resolved: boolean): Promise<void> {
  const { error } = await getSupabaseBrowser().from('approval_comments').update({ resolved }).eq('id', id);
  fail(error);
}

/** Executa automações ativas do evento. Retorna descrições do que disparou. */
export async function runAutomations(
  automations: Automation[], event: string,
  ctx: { clientId?: string | null; post?: Post | null; detail: string },
): Promise<string[]> {
  const fired: string[] = [];
  const matching = automations.filter((a) => a.enabled && a.trigger_event === event
    && (!a.client_id || !ctx.clientId || a.client_id === ctx.clientId));
  for (const auto of matching) {
    try {
      if (auto.action === 'schedule_approved' && ctx.post && ctx.post.status === 'Aprovado') {
        await updatePostFields(ctx.post.id, { status: 'Agendado' });
      } else if (auto.action === 'add_checklist' && ctx.post) {
        const task = `Automação: revisar “${ctx.post.title}”`;
        if (!ctx.post.checklist?.includes(task)) {
          await updatePostFields(ctx.post.id, { checklist: [...(ctx.post.checklist ?? []), task] });
        }
      }
      await logActivity(
        auto.action === 'notify_panel' ? 'automation_alert' : 'automation_executed',
        `${auto.name}: ${ctx.detail}`, ctx.clientId ?? auto.client_id, ctx.post?.id ?? null,
      );
      fired.push(auto.name);
    } catch { /* automação não pode quebrar a ação principal */ }
  }
  return fired;
}

const DEMO = [
  { key: 'demo-clinica', name: 'Clínica Aurora (demo)', handle: '@clinica.aurora.demo', niche: 'Estética e bem-estar', color: '#0f766e', stage: 'Ativo' as const },
  { key: 'demo-moda', name: 'Veste Bem (demo)', handle: '@vestebem.demo', niche: 'E-commerce de moda', color: '#b45309', stage: 'Produção' as const },
  { key: 'demo-tech', name: 'NuvemPro (demo)', handle: '@nuvempro.demo', niche: 'Tecnologia B2B', color: '#1d4ed8', stage: 'Onboarding' as const },
];
/** Importa demonstração fictícia uma única vez (chave demo no meta do cliente). */
export async function importDemoData(existing: Client[]): Promise<number> {
  const have = new Set(existing.map((c) => parseClientMeta(c.notes).demoKey).filter(Boolean));
  let created = 0;
  const now = new Date();
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  for (const d of DEMO) {
    if (have.has(d.key)) continue;
    const client = await saveClient({
      name: d.name, handle: d.handle, niche: d.niche, color: d.color, stage: d.stage,
      tone_of_voice: 'Claro, acolhedor e direto', persona: 'Cliente ideal da demonstração',
      notes: serializeClientMeta({
        demoKey: d.key, contact: 'Equipe demo', objectives: 'Crescer alcance e gerar conversas qualificadas',
        audience: 'Público fictício de demonstração', briefing: 'Dados fictícios importados para conhecer o sistema. Pode excluir quando quiser.',
        brandColors: d.color, brandFonts: 'Manrope / Inter',
        onboarding: DEFAULT_ONBOARDING.map((i, idx) => ({ ...i, done: idx < 3 })),
      }),
    });
    created += 1;
    const day = (offset: number, hour: number) => {
      const dt = new Date(now); dt.setDate(dt.getDate() + offset); dt.setHours(hour, 0, 0, 0);
      return dt.toISOString();
    };
    await savePost({ client_id: client.id, title: `Conteúdo de boas-vindas — ${d.name}`, network: 'Instagram', format: 'Carrossel', status: 'Aguardando Aprovação', scheduled_at: day(2, 10), caption: 'Post fictício aguardando aprovação no Link Mágico.', hashtags: '#demo #socialmedia', cta: 'Chame no WhatsApp', checklist: ['Arte revisada', 'Legenda revisada'] });
    await savePost({ client_id: client.id, title: `Bastidores da semana — ${d.name}`, network: 'Instagram', format: 'Reels', status: 'Design/Vídeo', scheduled_at: day(4, 18), caption: 'Roteiro fictício em produção.', hashtags: '#bastidores', cta: 'Salve este post', checklist: ['Gravar', 'Editar'] });
    await savePost({ client_id: client.id, title: `Oferta do mês — ${d.name}`, network: 'Instagram', format: 'Post', status: 'Aprovado', scheduled_at: day(6, 12), caption: 'Post fictício já aprovado.', hashtags: '#oferta', cta: 'Aproveite', checklist: [] });
    await saveAsset({ client_id: client.id, kind: 'Prompt de IA', title: 'Prompt de legenda demo', content: 'Escreva uma legenda curta, com gancho nos 3 primeiros segundos e CTA para WhatsApp.' });
    await saveAsset({ client_id: client.id, kind: 'Brandbook', title: 'Identidade demo', content: `Cor principal ${d.color}; tipografia Manrope/Inter; tom claro e direto.` });
    await saveMetricRow({ client_id: client.id, month, reach: 18400, engagement: 1320, followers: 3420, clicks: 486, leads: 37 });
  }
  if (created > 0) {
    await saveAutomation({ name: 'Aprovado vira agendado (demo)', trigger_event: 'post_approved', action: 'schedule_approved', enabled: true });
    await logActivity('demo_imported', `${created} cliente(s) de demonstração importados`);
  }
  return created;
}
