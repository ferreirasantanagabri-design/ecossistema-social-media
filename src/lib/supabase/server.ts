import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Cliente de servidor SEM service_role. Serve para RPCs públicas e leituras
 * permitidas por RLS. Nunca exponha SUPABASE_SERVICE_ROLE_KEY no navegador;
 * este pacote não precisa dela.
 */
export function getSupabaseServer(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) throw new Error('Variáveis do Supabase não configuradas.');
  return createClient(url, anonKey, { auth: { persistSession: false } });
}
