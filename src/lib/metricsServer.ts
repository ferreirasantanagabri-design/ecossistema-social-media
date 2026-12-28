import { NextResponse } from 'next/server';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/** Helpers das rotas de métricas: sessão do gestor via Bearer + RLS. */

export function metricsJson(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function requireManager(request: Request): Promise<
  | { supabase: SupabaseClient; userId: string }
  | { response: NextResponse }
> {
  const header = request.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) {
    return { response: metricsJson({ ok: false, error: 'UNAUTHORIZED', message: 'Faça login para usar as métricas.' }, 401) };
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    return { response: metricsJson({ ok: false, error: 'SUPABASE_NOT_CONFIGURED', message: 'Supabase não configurado.' }, 503) };
  }
  const supabase = createClient(url, anonKey, {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) {
    return { response: metricsJson({ ok: false, error: 'UNAUTHORIZED', message: 'Sessão expirada. Faça login de novo.' }, 401) };
  }
  return { supabase, userId: data.user.id };
}

export function isMissingMetricsTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === '42P01' || error.code === 'PGRST205'
    || /metrics_connections|metrics_snapshots|metrics_posts/i.test(error.message ?? '');
}

export const METRICS_SQL_MESSAGE =
  'Falta rodar o SQL das métricas no Supabase (arquivo ecossistema-social-media-metricas-meta.sql). '
  + 'SQL Editor → colar tudo → Run. Depois volte aqui e conecte.';
