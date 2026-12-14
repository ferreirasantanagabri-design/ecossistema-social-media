import { getSupabaseBrowser } from '@/lib/supabase/browser';
import type { Post, PostStatus } from '@/types/domain';

export async function listPosts(): Promise<Post[]> {
  const { data, error } = await getSupabaseBrowser()
    .from('posts').select('*').order('scheduled_at', { ascending: true, nullsFirst: false });
  if (error) throw error;
  return (data ?? []) as Post[];
}
export async function createPost(input: {
  clientId: string; title: string; network: string; format: string;
  status: PostStatus; scheduledAt?: string; caption?: string;
}): Promise<Post> {
  const supabase = getSupabaseBrowser();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Faça login para cadastrar posts.');
  const { data, error } = await supabase.from('posts').insert({
    owner_id: auth.user.id, client_id: input.clientId, title: input.title,
    network: input.network, format: input.format, status: input.status,
    scheduled_at: input.scheduledAt ? new Date(input.scheduledAt).toISOString() : null,
    caption: input.caption || null, checklist: [],
  }).select('*').single();
  if (error) throw error;
  return data as Post;
}
export async function updatePostStatus(postId: string, status: PostStatus): Promise<void> {
  const { error } = await getSupabaseBrowser().from('posts').update({ status }).eq('id', postId);
  if (error) throw error;
}
