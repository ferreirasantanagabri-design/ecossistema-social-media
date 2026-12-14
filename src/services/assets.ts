import { getSupabaseBrowser } from '@/lib/supabase/browser';
import type { Asset } from '@/types/domain';

export async function listAssets(): Promise<Asset[]> {
  const { data, error } = await getSupabaseBrowser()
    .from('assets').select('*').order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as Asset[];
}
export async function createAsset(input: {
  clientId: string; kind: string; title: string; content?: string; url?: string;
}): Promise<Asset> {
  const supabase = getSupabaseBrowser();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Faça login para cadastrar ativos.');
  const { data, error } = await supabase.from('assets').insert({
    owner_id: auth.user.id, client_id: input.clientId, kind: input.kind,
    title: input.title, content: input.content || null, url: input.url || null,
  }).select('*').single();
  if (error) throw error;
  return data as Asset;
}
