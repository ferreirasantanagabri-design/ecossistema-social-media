-- Ecossistema Social Media — schema completo para Supabase
-- Cole este arquivo inteiro no SQL Editor do Supabase e clique em Run.
-- Pode rodar de novo: ele usa IF NOT EXISTS / CREATE OR REPLACE onde é seguro.
-- Nenhum dado fictício é inserido por este arquivo.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  handle text,
  niche text,
  stage text not null default 'Ativo'
    check (stage in ('Lead','Onboarding','Produção','Aprovação','Ativo','Renovação')),
  color text not null default '#11114e',
  tone_of_voice text,
  persona text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  title text not null,
  network text not null default 'Instagram',
  format text not null default 'Post',
  status text not null default 'Ideia'
    check (status in (
      'Ideia','Roteiro/Copy','Design/Vídeo','Revisão Interna',
      'Aguardando Aprovação','Aprovado','Em Revisão (Ajuste Solicitado)',
      'Agendado','Publicado'
    )),
  scheduled_at timestamptz,
  caption text,
  hashtags text,
  cta text,
  media_url text,
  checklist jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.approval_links (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  -- Somente o hash SHA-256 (hex) do token. O token puro só existe na URL enviada ao cliente.
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  -- Posts selecionados para este link. Null = link sem seleção (mostra todos
  -- os "Aguardando Aprovação" do cliente).
  post_ids uuid[],
  expires_at timestamptz,
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.approval_comments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  author text not null default 'Cliente',
  body text not null,
  pin_x numeric check (pin_x is null or (pin_x >= 0 and pin_x <= 100)),
  pin_y numeric check (pin_y is null or (pin_y >= 0 and pin_y <= 100)),
  resolved boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.assets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  kind text not null default 'Referência',
  title text not null,
  content text,
  url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.metrics (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  month date not null,
  reach bigint not null default 0,
  engagement bigint not null default 0,
  followers bigint not null default 0,
  clicks bigint not null default 0,
  leads bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, month)
);

create table if not exists public.automations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid references public.clients(id) on delete cascade,
  name text not null,
  trigger_event text not null,
  action text not null,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.activity (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid references public.clients(id) on delete cascade,
  post_id uuid references public.posts(id) on delete cascade,
  event text not null,
  detail text,
  created_at timestamptz not null default now()
);

-- Bancos criados antes da seleção de conteúdos ganham a coluna aqui.
alter table public.approval_links add column if not exists post_ids uuid[];

create index if not exists clients_owner_idx on public.clients(owner_id);
create index if not exists posts_client_status_idx on public.posts(client_id, status);
create index if not exists posts_owner_idx on public.posts(owner_id);
create index if not exists approval_links_client_idx on public.approval_links(client_id);
create index if not exists approval_comments_post_idx on public.approval_comments(post_id);
create index if not exists assets_client_idx on public.assets(client_id);
create index if not exists metrics_client_month_idx on public.metrics(client_id, month desc);
create index if not exists activity_owner_created_idx on public.activity(owner_id, created_at desc);

-- ---------------------------------------------------------------------------
-- updated_at automático
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['profiles','clients','posts','approval_links','assets','metrics','automations']
  loop
    execute format('drop trigger if exists %I on public.%I', t || '_set_updated_at', t);
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.set_updated_at()',
      t || '_set_updated_at', t
    );
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- RLS: gestor autenticado só enxerga os próprios dados.
-- Visitante anônimo NÃO acessa tabelas direto; só chama as RPCs públicas abaixo.
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.clients enable row level security;
alter table public.posts enable row level security;
alter table public.approval_links enable row level security;
alter table public.approval_comments enable row level security;
alter table public.assets enable row level security;
alter table public.metrics enable row level security;
alter table public.automations enable row level security;
alter table public.activity enable row level security;

revoke all on public.profiles, public.clients, public.posts, public.approval_links,
  public.approval_comments, public.assets, public.metrics, public.automations, public.activity
  from anon;
grant select, insert, update, delete on public.profiles, public.clients, public.posts,
  public.approval_links, public.approval_comments, public.assets, public.metrics,
  public.automations, public.activity to authenticated;

drop policy if exists "profiles: dono" on public.profiles;
create policy "profiles: dono" on public.profiles
  for all to authenticated using (id = auth.uid()) with check (id = auth.uid());

do $$
declare t text;
begin
  foreach t in array array['clients','posts','approval_links','approval_comments','assets','metrics','automations','activity']
  loop
    execute format('drop policy if exists %I on public.%I', t || ': dono', t);
    execute format(
      'create policy %I on public.%I for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid())',
      t || ': dono', t
    );
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- RPCs públicas do Link Mágico (security definer, search_path travado)
-- O token é conferido pelo hash SHA-256. Link inválido/expirado/revogado
-- levanta erro com código legível para a interface mostrar o estado certo.
-- ---------------------------------------------------------------------------
create or replace function public.resolve_approval_link(p_token text)
returns public.approval_links
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hash text;
  v_link public.approval_links;
begin
  if p_token is null or length(p_token) < 20 then
    raise exception 'APPROVAL_LINK_INVALID';
  end if;
  v_hash := encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  select * into v_link from public.approval_links where token_hash = v_hash;
  if not found then raise exception 'APPROVAL_LINK_INVALID'; end if;
  if v_link.revoked_at is not null then raise exception 'APPROVAL_LINK_REVOKED'; end if;
  if v_link.expires_at is not null and v_link.expires_at < now() then
    raise exception 'APPROVAL_LINK_EXPIRED';
  end if;
  update public.approval_links set last_used_at = now() where id = v_link.id;
  return v_link;
end;
$$;

-- Extrai a logo dos metadados do cliente sem nunca quebrar o portal:
-- prefixo '__ECOSSISTEMA_META_V1__' tem 23 caracteres, o JSON começa no 24.
-- (Bug corrigido em 15/12/2026: substring from 23 incluía o último '_'
-- e derrubava get_approval_bundle com erro 22P02 para todo cliente com
-- metadados.) Qualquer notes malformado vira logo null, não erro.
create or replace function public.ecossistema_meta_logo_url(p_notes text)
returns text
language plpgsql
immutable
set search_path = public
as $$
begin
  if p_notes like '__ECOSSISTEMA_META_V1__{%' then
    return (substring(p_notes from 24)::jsonb ->> 'logoUrl');
  end if;
  return null;
exception when others then
  return null;
end;
$$;
revoke all on function public.ecossistema_meta_logo_url(text) from public, anon, authenticated;

create or replace function public.get_approval_bundle(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_link public.approval_links;
  v_result jsonb;
begin
  v_link := public.resolve_approval_link(p_token);
  select jsonb_build_object(
    'client', (
      select jsonb_build_object('id', c.id, 'name', c.name, 'handle', c.handle,
                                'niche', c.niche, 'color', c.color,
                                'logoUrl', public.ecossistema_meta_logo_url(c.notes))
      from public.clients c where c.id = v_link.client_id
    ),
    'pending', coalesce((
      select jsonb_agg(to_jsonb(p) order by
               array_position(v_link.post_ids, p.id) nulls last,
               p.scheduled_at nulls last, p.created_at)
      from public.posts p
      where p.client_id = v_link.client_id
        and p.status = 'Aguardando Aprovação'
        and (v_link.post_ids is null or p.id = any (v_link.post_ids))
    ), '[]'::jsonb),
    'approved', coalesce((
      select jsonb_agg(to_jsonb(p) order by p.scheduled_at nulls last, p.created_at)
      from public.posts p
      where p.client_id = v_link.client_id
        and p.status in ('Aprovado','Agendado','Publicado')
    ), '[]'::jsonb),
    'metrics', coalesce((
      select jsonb_agg(to_jsonb(m) order by m.month desc)
      from (select * from public.metrics
            where client_id = v_link.client_id order by month desc limit 6) m
    ), '[]'::jsonb),
    'comments', coalesce((
      select jsonb_agg(to_jsonb(ac) order by ac.created_at desc)
      from public.approval_comments ac
      where ac.client_id = v_link.client_id
    ), '[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;

create or replace function public.approve_post_by_token(p_token text, p_post_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_link public.approval_links;
  v_post public.posts;
begin
  v_link := public.resolve_approval_link(p_token);
  update public.posts
     set status = 'Aprovado'
   where id = p_post_id
     and client_id = v_link.client_id
     and status = 'Aguardando Aprovação'
     and (v_link.post_ids is null or id = any (v_link.post_ids))
  returning * into v_post;
  if not found then raise exception 'POST_NOT_PENDING'; end if;
  insert into public.activity(owner_id, client_id, post_id, event, detail)
  values (v_link.owner_id, v_link.client_id, v_post.id, 'post_approved', v_post.title);
  return jsonb_build_object('ok', true, 'post_id', v_post.id, 'status', v_post.status);
end;
$$;

create or replace function public.request_adjustment_by_token(
  p_token text, p_post_id uuid, p_comment text,
  p_pin_x numeric default null, p_pin_y numeric default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_link public.approval_links;
  v_post public.posts;
begin
  if p_comment is null or length(trim(p_comment)) = 0 then
    raise exception 'COMMENT_REQUIRED';
  end if;
  v_link := public.resolve_approval_link(p_token);
  update public.posts
     set status = 'Em Revisão (Ajuste Solicitado)'
   where id = p_post_id
     and client_id = v_link.client_id
     and status = 'Aguardando Aprovação'
     and (v_link.post_ids is null or id = any (v_link.post_ids))
  returning * into v_post;
  if not found then raise exception 'POST_NOT_PENDING'; end if;
  insert into public.approval_comments(owner_id, client_id, post_id, author, body, pin_x, pin_y)
  values (v_link.owner_id, v_link.client_id, v_post.id, 'Cliente', trim(p_comment), p_pin_x, p_pin_y);
  insert into public.activity(owner_id, client_id, post_id, event, detail)
  values (v_link.owner_id, v_link.client_id, v_post.id, 'adjustment_requested', trim(p_comment));
  return jsonb_build_object('ok', true, 'post_id', v_post.id, 'status', v_post.status);
end;
$$;

-- Grants mínimos: público só executa as três RPCs do portal.
revoke all on function public.resolve_approval_link(text) from public, anon, authenticated;
revoke all on function public.get_approval_bundle(text) from public;
revoke all on function public.approve_post_by_token(text, uuid) from public;
revoke all on function public.request_adjustment_by_token(text, uuid, text, numeric, numeric) from public;
grant execute on function public.get_approval_bundle(text) to anon, authenticated;
grant execute on function public.approve_post_by_token(text, uuid) to anon, authenticated;
grant execute on function public.request_adjustment_by_token(text, uuid, text, numeric, numeric)
  to anon, authenticated;
