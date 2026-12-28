-- Ecossistema Social Media — Métricas Meta (Instagram + Facebook)
-- Rode UMA vez no Supabase: SQL Editor → colar tudo → Run.
-- Idempotente: pode rodar de novo sem apagar nada. Sem segredos aqui.
-- Tokens ficam criptografados (AES-256-GCM) na coluna token_encrypted;
-- a chave vive só na Vercel (METRICS_ENCRYPTION_KEY), nunca neste arquivo.

create table if not exists public.metrics_connections (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  provider text not null default 'meta',
  asset_type text not null check (asset_type in ('instagram', 'facebook_page')),
  asset_id text not null,
  asset_name text not null,
  asset_handle text,
  page_id text,
  client_id uuid references public.clients(id) on delete set null,
  token_encrypted text not null,
  status text not null default 'connected',
  last_sync_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, provider, asset_type, asset_id)
);

create table if not exists public.metrics_snapshots (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  connection_id uuid not null references public.metrics_connections(id) on delete cascade,
  client_id uuid references public.clients(id) on delete set null,
  snapshot_date date not null,
  followers bigint,
  following bigint,
  posts_count bigint,
  reach bigint,
  views bigint,
  engagement bigint,
  unavailable jsonb not null default '[]'::jsonb,
  captured_at timestamptz not null default now(),
  unique (connection_id, snapshot_date)
);

create table if not exists public.metrics_posts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  connection_id uuid not null references public.metrics_connections(id) on delete cascade,
  external_id text not null,
  caption text,
  permalink text,
  media_type text,
  thumbnail_url text,
  published_at timestamptz,
  likes bigint,
  comments bigint,
  shares bigint,
  updated_at timestamptz not null default now(),
  unique (connection_id, external_id)
);

create index if not exists metrics_connections_owner_idx
  on public.metrics_connections(owner_id);
create index if not exists metrics_snapshots_owner_date_idx
  on public.metrics_snapshots(owner_id, snapshot_date desc);
create index if not exists metrics_snapshots_client_idx
  on public.metrics_snapshots(client_id, snapshot_date desc);
create index if not exists metrics_posts_connection_idx
  on public.metrics_posts(connection_id, published_at desc);

alter table public.metrics_connections enable row level security;
alter table public.metrics_snapshots enable row level security;
alter table public.metrics_posts enable row level security;

-- Só o dono (gestor logado) enxerga/mexe. O portal do cliente NUNCA lê
-- estas tabelas: ele segue lendo a tabela metrics mensal já existente.
do $$
declare t text;
begin
  foreach t in array array['metrics_connections', 'metrics_snapshots', 'metrics_posts']
  loop
    execute format('drop policy if exists %I on public.%I', t || '_owner_all', t);
    execute format(
      'create policy %I on public.%I for all to authenticated '
      || 'using (owner_id = auth.uid()) with check (owner_id = auth.uid())',
      t || '_owner_all', t
    );
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- Conferência rápida (opcional): deve listar as 3 tabelas.
-- select table_name from information_schema.tables
--  where table_schema = 'public' and table_name like 'metrics_%';
