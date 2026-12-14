import { getSupabaseBrowser } from '@/lib/supabase/browser';
import type { Automation } from '@/types/domain';

/** Estrutura pronta: regras ficam salvas; o motor visual completo é expansão futura. */
export async function listAutomations(): Promise<Automation[]> {
  const { data, error } = await getSupabaseBrowser()
    .from('automations').select('*').order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as Automation[];
}
