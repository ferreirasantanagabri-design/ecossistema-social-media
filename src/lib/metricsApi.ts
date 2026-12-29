'use client';

import { getSupabaseBrowser } from '@/lib/supabase/browser';

/** Tipos e chamadas das métricas Meta, compartilhados entre o
 *  dashboard (Métricas) e o Conectar contas dentro do cadastro
 *  do cliente (Gabriel, 2026-12-28). */

export interface MetricsConnection {
  id: string; asset_type: 'instagram' | 'facebook_page'; asset_id: string;
  asset_name: string; asset_handle: string | null; client_id: string | null;
  status: string; last_sync_at: string | null; last_error: string | null;
}
export interface MetricsSnapshot {
  id: string; connection_id: string; client_id: string | null;
  snapshot_date: string; followers: number | null; following: number | null;
  posts_count: number | null; reach: number | null; views: number | null;
  engagement: number | null; unavailable: string[]; captured_at: string;
}
export interface MetricsPostRow {
  id: string; connection_id: string; caption: string | null;
  permalink: string | null; media_type: string | null;
  thumbnail_url: string | null; published_at: string | null;
  likes: number | null; comments: number | null; shares: number | null;
}
export interface MetricsStatusPayload {
  ok: boolean; configured: boolean; missing: string[];
  redirectUri: string | null; configIdPresent?: boolean; sqlPending: boolean;
  connections: MetricsConnection[]; snapshots: MetricsSnapshot[]; posts: MetricsPostRow[];
}

export async function metricsCallApi(
  path: string, init?: RequestInit,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const { data } = await getSupabaseBrowser().auth.getSession();
  const token = data.session?.access_token;
  const res = await fetch(path, {
    ...init,
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const body = await res.json().catch(() => ({})) as Record<string, unknown>;
  return { status: res.status, body };
}

export async function fetchMetricsStatus(since?: string): Promise<MetricsStatusPayload | null> {
  const query = `?${since ? `since=${encodeURIComponent(since)}&` : ''}_=${Date.now()}`;
  const { body } = await metricsCallApi(`/api/metrics/meta/status${query}`);
  return body.ok ? body as unknown as MetricsStatusPayload : null;
}

/**
 * Volta do OAuth: erro guardado em sessionStorage (leitura única) e
 * conclusão da conexão pendente. Retorna a mensagem de erro, se houver,
 * e quantos ativos foram salvos.
 */
export async function completePendingMetaConnection(): Promise<{
  error: string; saved: number;
}> {
  const params = new URLSearchParams(window.location.search);
  let storedError = '';
  try {
    storedError = sessionStorage.getItem('ecossistema-meta-error') ?? '';
    if (storedError) sessionStorage.removeItem('ecossistema-meta-error');
  } catch { /* sem storage */ }
  let error = storedError || params.get('meta_error') || '';
  if (params.has('meta_error') || params.has('meta_connected')) {
    params.delete('meta_error');
    params.delete('meta_connected');
    const query = params.toString();
    window.history.replaceState(
      null, '', `${window.location.pathname}${query ? `?${query}` : ''}`,
    );
  }
  let pending: string | null = null;
  try { pending = sessionStorage.getItem('ecossistema-meta-pending'); } catch { /* ok */ }
  if (!pending) return { error, saved: 0 };
  try { sessionStorage.removeItem('ecossistema-meta-pending'); } catch { /* ok */ }
  const { body } = await metricsCallApi('/api/metrics/meta/complete', {
    method: 'POST', body: JSON.stringify({ blob: pending }),
  });
  if (body.ok && Number(body.saved ?? 0) > 0) {
    return { error: '', saved: Number(body.saved) };
  }
  if (body.ok) {
    error = 'A autorização voltou da Meta, mas nenhuma conta foi salva. '
      + 'Clique em Conectar Meta de novo e confira se Página/Instagram '
      + 'foram selecionados no menuzinho da Meta.';
  } else if (typeof body.message === 'string') {
    error = body.message;
  }
  return { error, saved: 0 };
}
