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

-- Cor de fundo da logo (19/12): hex escolhido no cadastro ou null =
-- transparente. Guardada nos metadados do cliente (chave logoBg).
create or replace function public.ecossistema_meta_logo_bg(p_notes text)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare v_bg text;
begin
  if p_notes like '__ECOSSISTEMA_META_V1__{%' then
    v_bg := substring(p_notes from 24)::jsonb ->> 'logoBg';
    if v_bg ~ '^#[0-9a-fA-F]{6}$' then return lower(v_bg); end if;
  end if;
  return null;
exception when others then
  return null;
end;
$$;
revoke all on function public.ecossistema_meta_logo_bg(text) from public, anon, authenticated;


-- Visualização do Cliente (Configurações, por cliente): o que consta no
-- portal de aprovação dele. Guardado nos metadados do cliente
-- (clients.notes, chave portalView). Sem config = tudo visível.
-- Qualquer notes malformado vira "tudo visível", nunca erro no portal.
create or replace function public.ecossistema_meta_portal_view(p_notes text)
returns jsonb
language plpgsql
immutable
set search_path = public
as $$
declare
  v_raw jsonb;
  v_aprovar boolean := true;
  v_calendario boolean := true;
  v_relatorios boolean := true;
  v_pdf boolean := true;
  v_roteiro boolean := true;
  v_captacao boolean := true;
begin
  if p_notes like '__ECOSSISTEMA_META_V1__{%' then
    v_raw := substring(p_notes from 24)::jsonb -> 'portalView';
    if v_raw is not null and jsonb_typeof(v_raw) = 'object' then
      v_aprovar := coalesce((v_raw ->> 'aprovar')::boolean, true);
      v_calendario := coalesce((v_raw ->> 'calendario')::boolean, true);
      v_relatorios := coalesce((v_raw ->> 'relatorios')::boolean, true);
      v_pdf := coalesce((v_raw ->> 'pdf')::boolean, true);
      v_roteiro := coalesce((v_raw ->> 'roteiro')::boolean, true);
      v_captacao := coalesce((v_raw ->> 'captacao')::boolean, true);
    end if;
  end if;
  if not v_aprovar and not v_calendario and not v_relatorios then
    v_aprovar := true;
  end if;
  return jsonb_build_object('aprovar', v_aprovar, 'calendario', v_calendario,
                            'relatorios', v_relatorios, 'pdf', v_pdf, 'roteiro', v_roteiro,
                            'captacao', v_captacao);
exception when others then
  return jsonb_build_object('aprovar', true, 'calendario', true,
                            'relatorios', true, 'pdf', true, 'roteiro', true,
                            'captacao', true);
end;
$$;
revoke all on function public.ecossistema_meta_portal_view(text) from public, anon, authenticated;

-- JSON de metadado sem derrubar o portal: conteúdo corrompido vira {}
-- (a captação simplesmente não aparece), nunca erro no bundle.
create or replace function public.ecossistema_meta_json(p_content text, p_prefix_len int)
returns jsonb
language plpgsql
immutable
set search_path = public
as $$
begin
  return substring(p_content from p_prefix_len + 1)::jsonb;
exception when others then
  return '{}'::jsonb;
end;
$$;
revoke all on function public.ecossistema_meta_json(text, int) from public, anon, authenticated;

create or replace function public.get_approval_bundle(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_link public.approval_links;
  v_view jsonb;
  v_result jsonb;
begin
  v_link := public.resolve_approval_link(p_token);
  select public.ecossistema_meta_portal_view(c.notes) into v_view
    from public.clients c where c.id = v_link.client_id;
  -- Aba oculta na Visualização do Cliente nem viaja no bundle:
  -- não aparece e não é acessível pelo link.
  select jsonb_build_object(
    'client', (
      select jsonb_build_object('id', c.id, 'name', c.name, 'handle', c.handle,
                                'niche', c.niche, 'color', c.color,
                                'logoUrl', public.ecossistema_meta_logo_url(c.notes),
                                'logoBg', public.ecossistema_meta_logo_bg(c.notes),
                                'portalView', v_view)
      from public.clients c where c.id = v_link.client_id
    ),
    'pending', case when (v_view ->> 'aprovar')::boolean then coalesce((
      select jsonb_agg(to_jsonb(p) order by
               array_position(v_link.post_ids, p.id) nulls last,
               p.scheduled_at nulls last, p.created_at)
      from public.posts p
      where p.client_id = v_link.client_id
        and p.status = 'Aguardando Aprovação'
        and (v_link.post_ids is null or p.id = any (v_link.post_ids))
    ), '[]'::jsonb) else '[]'::jsonb end,
    'approved', case when (v_view ->> 'calendario')::boolean then coalesce((
      select jsonb_agg(to_jsonb(p) order by p.scheduled_at nulls last, p.created_at, p.id)
      from public.posts p
      where p.client_id = v_link.client_id
        and p.status in ('Aprovado','Agendado','Publicado')
    ), '[]'::jsonb) else '[]'::jsonb end,
    'metrics', case when (v_view ->> 'relatorios')::boolean then coalesce((
      select jsonb_agg(to_jsonb(m) order by m.month desc)
      from (select * from public.metrics
            where client_id = v_link.client_id order by month desc limit 6) m
    ), '[]'::jsonb) else '[]'::jsonb end,
    'comments', case when (v_view ->> 'aprovar')::boolean then coalesce((
      select jsonb_agg(to_jsonb(ac) order by ac.created_at desc)
      from public.approval_comments ac
      where ac.client_id = v_link.client_id
    ), '[]'::jsonb) else '[]'::jsonb end,
    -- Roteiro Associado: só viaja se a Visualização do Cliente permitir
    -- e só os roteiros dos posts pendentes deste link (Stories/vídeo).
    'scripts', case when (v_view ->> 'aprovar')::boolean
                      and coalesce((v_view ->> 'roteiro')::boolean, true)
      then coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', a.id,
          'title', coalesce(nullif(substring(a.content from 28)::jsonb ->> 'title', ''), a.title),
          'format', coalesce(substring(a.content from 28)::jsonb ->> 'format', 'Vídeo'),
          'sections', coalesce((
            select jsonb_agg(jsonb_build_object(
              'title', coalesce(sec ->> 'title', 'Seção'),
              'body', coalesce(sec ->> 'body', '')) order by ord)
            from jsonb_array_elements(
              case when jsonb_typeof(substring(a.content from 28)::jsonb -> 'sections') = 'array'
                   then substring(a.content from 28)::jsonb -> 'sections'
                   else '[]'::jsonb end) with ordinality as t(sec, ord)
          ), '[]'::jsonb)))
        from public.assets a
        where a.client_id = v_link.client_id
          and a.kind = 'Roteiro'
          and a.content like '__ECOSSISTEMA_ROTEIRO_V1__:%'
          and exists (
            select 1 from public.posts p
            where p.client_id = v_link.client_id
              and p.status = 'Aguardando Aprovação'
              and p.format in ('Stories','Reels','Vídeo','Live')
              and (v_link.post_ids is null or p.id = any (v_link.post_ids))
              and p.checklist @> jsonb_build_array(
                    '__ECOSSISTEMA_ROTEIRO_POST_V1__:' || a.id::text)
          )
      ), '[]'::jsonb) else '[]'::jsonb end,
    -- Dia de Captação: só futuras/agendadas deste cliente e só o
    -- combinado (data/hora/local/pauta). Observações internas, status
    -- e vínculos nunca viajam. Desligado na Visualização do Cliente,
    -- nem viaja no bundle.
    'captures', case when coalesce((v_view ->> 'captacao')::boolean, true)
      then coalesce((
        select jsonb_agg(cap order by cap_date, cap_start)
        from (
          select jsonb_build_object(
                   'id', a.id,
                   'title', coalesce(nullif(x.j ->> 'title', ''), a.title, 'Dia de captação'),
                   'date', x.j ->> 'date',
                   'startTime', nullif(x.j ->> 'startTime', ''),
                   'endTime', nullif(x.j ->> 'endTime', ''),
                   'location', nullif(x.j ->> 'location', ''),
                   'agenda', nullif(x.j ->> 'agenda', '')) as cap,
                 (x.j ->> 'date') as cap_date,
                 coalesce(nullif(x.j ->> 'startTime', ''), '99:99') as cap_start
          from public.assets a
          cross join lateral (select public.ecossistema_meta_json(a.content, 28) as j) x
          where a.client_id = v_link.client_id
            and a.kind = 'Captação'
            and a.content like '__ECOSSISTEMA_CAPTACAO_V1__:%'
            and coalesce(x.j ->> 'status', 'Agendada') = 'Agendada'
            and (x.j ->> 'date') ~ '^\d{4}-\d{2}-\d{2}$'
            and (x.j ->> 'date') >= to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM-DD')
          order by cap_date, cap_start
          limit 12
        ) caps
      ), '[]'::jsonb) else '[]'::jsonb end
  ) into v_result;
  return v_result;
end;
$$;

create or replace function public.approve_post_by_token(
  p_token text, p_post_id uuid, p_comment text default null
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
  v_link := public.resolve_approval_link(p_token);
  update public.posts
     set status = 'Aprovado'
   where id = p_post_id
     and client_id = v_link.client_id
     and status = 'Aguardando Aprovação'
     and (v_link.post_ids is null or id = any (v_link.post_ids))
  returning * into v_post;
  if not found then raise exception 'POST_NOT_PENDING'; end if;
  if p_comment is not null and length(trim(p_comment)) > 0 then
    insert into public.approval_comments(owner_id, client_id, post_id, author, body, resolved)
    values (v_link.owner_id, v_link.client_id, v_post.id, 'Cliente',
            '✅ Observação da aprovação: ' || trim(p_comment), true);
  end if;
  insert into public.activity(owner_id, client_id, post_id, event, detail)
  values (v_link.owner_id, v_link.client_id, v_post.id, 'post_approved',
          v_post.title || coalesce(' · 🏆 Opção '
            || substring(coalesce(p_comment, '') from 'ECOSSISTEMA_ESCOLHA_V1:([0-9]+)')
            || ' venceu', ''));
  return jsonb_build_object('ok', true, 'post_id', v_post.id, 'status', v_post.status);
end;
$$;

revoke all on function public.approve_post_by_token(text, uuid, text) from public;
grant execute on function public.approve_post_by_token(text, uuid, text) to anon, authenticated;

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
revoke all on function public.request_adjustment_by_token(text, uuid, text, numeric, numeric) from public;
grant execute on function public.get_approval_bundle(text) to anon, authenticated;
grant execute on function public.request_adjustment_by_token(text, uuid, text, numeric, numeric)
  to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Web Push (notificação com o app fechado)
--
-- Arquitetura, sem service_role e sem segredo no site/repositório:
--  1) O gestor ativa em Configurações → Notificações push; o navegador
--     assina e a assinatura cai em push_subscriptions (RLS: só as próprias,
--     vários aparelhos por usuário).
--  2) Cliente aprova/pede ajuste pelo link → RPC do portal grava em
--     activity (post_approved/adjustment_requested; decisão manual do
--     gestor usa outro evento e NÃO notifica) → trigger abaixo chama,
--     via pg_net, o endpoint /api/push/dispatch do site.
--  3) O endpoint confere o segredo forte (header) contra a env da Vercel
--     e de novo aqui dentro, na RPC claim_push_dispatch (security
--     definer), que reivindica o evento de forma atômica (idempotente:
--     chamada repetida não duplica) e devolve evento + assinaturas.
--  4) O site envia via Web Push (VAPID), apaga assinaturas mortas
--     (404/410) e marca o evento como despachado em finish_push_dispatch.
--
-- O segredo mora em push_dispatch_config (tabela trancada: RLS ligada,
-- sem policy, sem grant pra anon/authenticated — só as funções security
-- definer enxergam) e na env PUSH_DISPATCH_SECRET da Vercel. Os dois
-- precisam ser o MESMO valor.
-- ---------------------------------------------------------------------------

-- pg_net: HTTP assíncrono a partir do banco. No Supabase ele vive no
-- schema extensions e expõe as funções no schema net. Se a extensão não
-- puder ser criada neste projeto, o trigger degrada em silêncio (a
-- aprovação do cliente nunca quebra por causa do push) e o sino interno
-- continua avisando; nesse caso, ative "pg_net" em Database → Extensions
-- no painel do Supabase e rode este SQL de novo.
do $$
begin
  create extension if not exists pg_net with schema extensions;
exception when others then
  raise notice 'pg_net não foi habilitado automaticamente (%). Ative em Database > Extensions e rode de novo.', sqlerrm;
end $$;

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique check (endpoint like 'https://%'),
  keys jsonb not null check (keys ? 'p256dh' and keys ? 'auth'),
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists push_subscriptions_owner_idx
  on public.push_subscriptions(owner_id);

-- Configuração privada do disparo (segredo + URL do endpoint).
-- Linha única (id = true). Ninguém lê/escreve via API: só SQL Editor e
-- as funções security definer abaixo.
create table if not exists public.push_dispatch_config (
  id boolean primary key default true check (id),
  secret text not null,
  endpoint text not null,
  updated_at timestamptz not null default now()
);

-- Controle de despacho no próprio evento (idempotência + varredura).
alter table public.activity
  add column if not exists push_claimed_at timestamptz,
  add column if not exists push_dispatched_at timestamptz;
create index if not exists activity_push_pending_idx
  on public.activity(owner_id, created_at)
  where push_dispatched_at is null
    and event in ('post_approved', 'adjustment_requested');

-- updated_at automático nas assinaturas (reaproveita set_updated_at).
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
drop trigger if exists push_subscriptions_set_updated_at on public.push_subscriptions;
create trigger push_subscriptions_set_updated_at
  before update on public.push_subscriptions
  for each row execute function public.set_updated_at();

-- RLS: gestor só enxerga/mexe nas próprias assinaturas.
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon;
grant select, insert, update, delete on public.push_subscriptions to authenticated;
drop policy if exists "push_subscriptions: dono" on public.push_subscriptions;
create policy "push_subscriptions: dono" on public.push_subscriptions
  for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- Config trancada: RLS ligada, nenhuma policy, nenhum grant.
alter table public.push_dispatch_config enable row level security;
revoke all on public.push_dispatch_config from public, anon, authenticated;

-- Segredo + endpoint do disparo.
-- ATENÇÃO (instalação nova): troque os dois valores abaixo antes de rodar,
-- ou rode depois um UPDATE nesta tabela. O segredo precisa ser forte
-- (32+ caracteres) e IGUAL à env PUSH_DISPATCH_SECRET da Vercel; o
-- endpoint é a URL pública do seu site + /api/push/dispatch.
-- "on conflict do nothing": rodar este schema de novo nunca sobrescreve
-- um segredo real já gravado pelo SQL privado de ativação.
insert into public.push_dispatch_config (id, secret, endpoint)
values (true, 'TROQUE-POR-UM-SEGREDO-FORTE-IGUAL-A-ENV-DA-VERCEL',
        'https://SEU-SITE.vercel.app/api/push/dispatch')
on conflict (id) do nothing;

-- Conferência do segredo (só uso interno das RPCs abaixo).
create or replace function public.push_dispatch_secret_ok(p_secret text)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.push_dispatch_config
    where id = true
      and secret not like 'TROQUE%'
      and length(secret) >= 32
      and encode(sha256(convert_to(secret, 'UTF8')), 'hex')
        = encode(sha256(convert_to(coalesce(p_secret, ''), 'UTF8')), 'hex')
  );
$$;
revoke all on function public.push_dispatch_secret_ok(text) from public, anon, authenticated;

-- Reivindica o evento (e varre pendentes recentes do mesmo dono, até 10,
-- janela de 24h) de forma atômica. Quem já foi despachado ou está
-- reivindicado há menos de 5 minutos não entra de novo.
create or replace function public.claim_push_dispatch(p_secret text, p_activity_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid;
  v_event text;
  v_events jsonb;
begin
  if not public.push_dispatch_secret_ok(p_secret) then
    raise exception 'PUSH_SECRET_MISMATCH';
  end if;
  select owner_id, event into v_owner, v_event
  from public.activity where id = p_activity_id;
  if not found then
    return jsonb_build_object('status', 'not_found', 'events', '[]'::jsonb);
  end if;
  if v_event not in ('post_approved', 'adjustment_requested') then
    return jsonb_build_object('status', 'not_notification', 'events', '[]'::jsonb);
  end if;

  with claimed as (
    update public.activity a
       set push_claimed_at = now()
     where a.id in (
       select id from public.activity
        where owner_id = v_owner
          and event in ('post_approved', 'adjustment_requested')
          and push_dispatched_at is null
          and (push_claimed_at is null
               or push_claimed_at < now() - interval '5 minutes')
          and (id = p_activity_id or created_at > now() - interval '24 hours')
        order by created_at
        limit 10
     )
    returning a.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'activity_id', c.id,
    'event', c.event,
    'client_id', c.client_id,
    'post_id', c.post_id,
    'client_name', (select name from public.clients where id = c.client_id),
    'post_title', (select title from public.posts where id = c.post_id),
    'detail', c.detail,
    'subscriptions', coalesce((
      select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'keys', s.keys))
      from public.push_subscriptions s where s.owner_id = c.owner_id
    ), '[]'::jsonb)
  ) order by c.created_at), '[]'::jsonb)
  into v_events
  from claimed c;

  return jsonb_build_object(
    'status', case when jsonb_array_length(v_events) > 0 then 'claimed' else 'already' end,
    'events', v_events
  );
end;
$$;

-- Finaliza: marca despachado e apaga assinaturas mortas (404/410).
create or replace function public.finish_push_dispatch(
  p_secret text, p_activity_ids uuid[], p_dead_endpoints text[]
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dispatched int;
  v_deleted int;
begin
  if not public.push_dispatch_secret_ok(p_secret) then
    raise exception 'PUSH_SECRET_MISMATCH';
  end if;
  update public.activity
     set push_dispatched_at = now(), push_claimed_at = null
   where id = any (coalesce(p_activity_ids, '{}'::uuid[]));
  get diagnostics v_dispatched = row_count;
  delete from public.push_subscriptions
   where endpoint = any (coalesce(p_dead_endpoints, '{}'::text[]));
  get diagnostics v_deleted = row_count;
  return jsonb_build_object('ok', true, 'dispatched', v_dispatched,
                            'dead_deleted', v_deleted);
end;
$$;

-- Falha no envio: libera a reivindicação pra próxima varredura tentar.
create or replace function public.fail_push_dispatch(
  p_secret text, p_activity_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.push_dispatch_secret_ok(p_secret) then
    raise exception 'PUSH_SECRET_MISMATCH';
  end if;
  update public.activity
     set push_claimed_at = null
   where id = any (coalesce(p_activity_ids, '{}'::uuid[]))
     and push_dispatched_at is null;
  return jsonb_build_object('ok', true);
end;
$$;

-- As RPCs são chamadas pelo site com a anon key + segredo no parâmetro;
-- sem o segredo certo elas só levantam PUSH_SECRET_MISMATCH.
revoke all on function public.claim_push_dispatch(text, uuid) from public;
revoke all on function public.finish_push_dispatch(text, uuid[], text[]) from public;
revoke all on function public.fail_push_dispatch(text, uuid[]) from public;
grant execute on function public.claim_push_dispatch(text, uuid) to anon, authenticated;
grant execute on function public.finish_push_dispatch(text, uuid[], text[]) to anon, authenticated;
grant execute on function public.fail_push_dispatch(text, uuid[]) to anon, authenticated;

-- Trigger: aprovação/ajuste do cliente chama o endpoint do site.
-- Qualquer falha aqui é engolida de propósito: push nunca pode derrubar
-- a aprovação do cliente nem a gravação do histórico.
create or replace function public.notify_push_dispatch()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_secret text;
  v_endpoint text;
begin
  select secret, endpoint into v_secret, v_endpoint
  from public.push_dispatch_config where id = true;
  if v_secret is null or v_secret like 'TROQUE%' or length(v_secret) < 32
     or v_endpoint is null or v_endpoint not like 'https://%'
     or v_endpoint like '%SEU-SITE%' then
    return new; -- push ainda não configurado: sino interno segue valendo
  end if;
  perform net.http_post(
    url := v_endpoint,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_secret
    ),
    body := jsonb_build_object('activity_id', new.id),
    timeout_milliseconds := 8000
  );
  return new;
exception when others then
  return new;
end;
$$;
revoke all on function public.notify_push_dispatch() from public, anon, authenticated;

drop trigger if exists activity_push_dispatch on public.activity;
create trigger activity_push_dispatch
  after insert on public.activity
  for each row
  when (new.event in ('post_approved', 'adjustment_requested'))
  execute function public.notify_push_dispatch();

-- Contratos/Orçamentos (15/12/2026): SEM tabela nova. Documento é linha em
-- public.assets (kind 'Contrato'/'Orçamento', content com prefixo
-- '__ECOSSISTEMA_DOC_V1__' + JSON tipado) e o modelo padrão por tipo é linha
-- reservada em public.automations (trigger_event 'document_template',
-- action com prefixo '__ECOSSISTEMA_DOC_TEMPLATE_V1__' + JSON). RLS do dono
-- já cobre os dois; nenhum SQL extra precisa ser rodado.


-- ---------------------------------------------------------------------------
-- Aparelhos com acesso (sessões do gestor) — somado em 2026-12-16.
-- Mesmo conteúdo do arquivo ecossistema-social-media-aparelhos.sql;
-- idempotente, sem segredos. Libera listar acessos ao vivo e
-- desconectar um aparelho de verdade (cai pra tela de login).
-- ---------------------------------------------------------------------------

create table if not exists public.manager_devices (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  device_key text not null check (length(device_key) between 8 and 80),
  user_agent text,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (owner_id, device_key)
);
create index if not exists manager_devices_owner_idx
  on public.manager_devices(owner_id, last_seen_at desc);

-- Leitura só das próprias linhas. Escrita SÓ pelas RPCs abaixo
-- (security definer): assim um aparelho revogado não consegue se
-- "des-revogar" direto pela API — só o gestor, logado, restaura.
alter table public.manager_devices enable row level security;
revoke all on public.manager_devices from anon;
revoke insert, update, delete on public.manager_devices from authenticated;
grant select on public.manager_devices to authenticated;
drop policy if exists "manager_devices: dono le" on public.manager_devices;
create policy "manager_devices: dono le" on public.manager_devices
  for select to authenticated
  using (owner_id = auth.uid());

-- Heartbeat: registra o aparelho na primeira vez, atualiza a última
-- atividade nas seguintes e devolve o estado. Aparelho revogado NÃO é
-- reativado pelo heartbeat — devolve status 'revoked' e o site desloga.
create or replace function public.manager_device_heartbeat(
  p_device_key text,
  p_user_agent text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid := auth.uid();
  v_row public.manager_devices;
begin
  if v_owner is null then
    raise exception 'NAO_AUTENTICADO';
  end if;
  if p_device_key is null or length(p_device_key) < 8 or length(p_device_key) > 80 then
    raise exception 'DEVICE_KEY_INVALIDA';
  end if;
  insert into public.manager_devices (owner_id, device_key, user_agent)
  values (v_owner, p_device_key, left(coalesce(p_user_agent, ''), 300))
  on conflict (owner_id, device_key) do update
    set last_seen_at = now(),
        user_agent = coalesce(nullif(left(coalesce(p_user_agent, ''), 300), ''),
                              public.manager_devices.user_agent)
    where public.manager_devices.revoked_at is null
  returning * into v_row;
  if v_row.id is null then
    select * into v_row from public.manager_devices
     where owner_id = v_owner and device_key = p_device_key;
  end if;
  return jsonb_build_object(
    'id', v_row.id,
    'status', case when v_row.revoked_at is null then 'active' else 'revoked' end,
    'first_seen_at', v_row.first_seen_at,
    'last_seen_at', v_row.last_seen_at,
    'revoked_at', v_row.revoked_at
  );
end;
$$;
revoke all on function public.manager_device_heartbeat(text, text) from public, anon;
grant execute on function public.manager_device_heartbeat(text, text) to authenticated;

-- Desconectar acesso: revoga o aparelho (só linhas do próprio gestor).
create or replace function public.manager_device_revoke(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid := auth.uid();
  v_row public.manager_devices;
begin
  if v_owner is null then
    raise exception 'NAO_AUTENTICADO';
  end if;
  update public.manager_devices
     set revoked_at = coalesce(revoked_at, now())
   where id = p_id and owner_id = v_owner
  returning * into v_row;
  if v_row.id is null then
    raise exception 'APARELHO_NAO_ENCONTRADO';
  end if;
  return jsonb_build_object('id', v_row.id, 'status', 'revoked',
                            'revoked_at', v_row.revoked_at);
end;
$$;
revoke all on function public.manager_device_revoke(uuid) from public, anon;
grant execute on function public.manager_device_revoke(uuid) to authenticated;

-- Restaurar acesso revogado por engano (o aparelho volta a poder entrar
-- com e-mail e senha sem trocar de identidade).
create or replace function public.manager_device_restore(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid := auth.uid();
  v_row public.manager_devices;
begin
  if v_owner is null then
    raise exception 'NAO_AUTENTICADO';
  end if;
  update public.manager_devices
     set revoked_at = null
   where id = p_id and owner_id = v_owner
  returning * into v_row;
  if v_row.id is null then
    raise exception 'APARELHO_NAO_ENCONTRADO';
  end if;
  return jsonb_build_object('id', v_row.id, 'status', 'active');
end;
$$;
revoke all on function public.manager_device_restore(uuid) from public, anon;
grant execute on function public.manager_device_restore(uuid) to authenticated;

-- Vínculo push × aparelho: a assinatura passa a saber de qual navegador
-- veio. Coluna opcional — assinaturas antigas seguem valendo e ganham o
-- vínculo na próxima sincronização silenciosa daquele aparelho.
do $$
begin
  if to_regclass('public.push_subscriptions') is not null then
    alter table public.push_subscriptions
      add column if not exists device_key text;
  end if;
end $$;

-- Login com senha reativa o PRÓPRIO aparelho: desconectar encerra a
-- sessão, mas entrar de novo com e-mail e senha devolve o acesso
-- (senão o aparelho ficaria preso em loop de login). Só o site chama,
-- logo após o login com senha dar certo — heartbeat nunca reativa.
create or replace function public.manager_device_reactivate_self(
  p_device_key text,
  p_user_agent text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid := auth.uid();
  v_row public.manager_devices;
begin
  if v_owner is null then
    raise exception 'NAO_AUTENTICADO';
  end if;
  if p_device_key is null or length(p_device_key) < 8 or length(p_device_key) > 80 then
    raise exception 'DEVICE_KEY_INVALIDA';
  end if;
  insert into public.manager_devices (owner_id, device_key, user_agent)
  values (v_owner, p_device_key, left(coalesce(p_user_agent, ''), 300))
  on conflict (owner_id, device_key) do update
    set revoked_at = null,
        last_seen_at = now(),
        user_agent = coalesce(nullif(left(coalesce(p_user_agent, ''), 300), ''),
                              public.manager_devices.user_agent)
  returning * into v_row;
  return jsonb_build_object('id', v_row.id, 'status', 'active');
end;
$$;
revoke all on function public.manager_device_reactivate_self(text, text) from public, anon;
grant execute on function public.manager_device_reactivate_self(text, text) to authenticated;
