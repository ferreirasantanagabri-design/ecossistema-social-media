import { getSupabaseBrowser } from '@/lib/supabase/browser';
import type { Metric } from '@/types/domain';

export async function listMetrics(): Promise<Metric[]> {
  const { data, error } = await getSupabaseBrowser()
    .from('metrics').select('*').order('month', { ascending: false });
  if (error) throw error;
  return (data ?? []) as Metric[];
}
export async function saveMetric(input: {
  clientId: string; month: string; reach: number; engagement: number;
  followers: number; clicks: number; leads: number;
}): Promise<Metric> {
  const supabase = getSupabaseBrowser();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Faça login para cadastrar métricas.');
  const { data, error } = await supabase.from('metrics').upsert({
    owner_id: auth.user.id, client_id: input.clientId, month: input.month,
    reach: input.reach, engagement: input.engagement, followers: input.followers,
    clicks: input.clicks, leads: input.leads,
  }, { onConflict: 'client_id,month' }).select('*').single();
  if (error) throw error;
  return data as Metric;
}
