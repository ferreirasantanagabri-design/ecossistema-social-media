import { getSupabaseBrowser } from '@/lib/supabase/browser';
import type { Client } from '@/types/domain';

export async function listClients(): Promise<Client[]> {
  const { data, error } = await getSupabaseBrowser()
    .from('clients').select('*').order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as Client[];
}
export async function createClient(input: {
  name: string; handle?: string; niche?: string; color?: string;
}): Promise<Client> {
  const supabase = getSupabaseBrowser();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Faça login para cadastrar clientes.');
  const { data, error } = await supabase.from('clients').insert({
    owner_id: auth.user.id, name: input.name,
    handle: input.handle || null, niche: input.niche || null,
    color: input.color || '#11114e', stage: 'Ativo',
  }).select('*').single();
  if (error) throw error;
  return data as Client;
}
