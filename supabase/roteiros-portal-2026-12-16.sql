-- Ecossistema Social Media — Roteiros no portal + Visualização do Cliente
-- Rode UMA vez no Supabase: SQL Editor → cole tudo → Run.
-- Idempotente e sem segredos: rodar de novo (ou depois dos SQLs
-- separados de observação/visualização) não apaga nem duplica nada.
-- Este arquivo é cumulativo: inclui a observação opcional ao aprovar,
-- a Visualização do Cliente (com os checks "Roteiro Associado",
-- "Dia de Captação" e "Comentário da agência"), os roteiros dos
-- posts pendentes e as captações
-- futuras/agendadas no bundle do portal, a cor de fundo da logo, a logo
-- própria da área do cliente (portalLogoUrl; vazia = logo principal
-- sem fundo no portal), os Relatórios do portal por rede dos últimos
-- 7 dias até a geração do link, título do conteúdo nas publicações
-- em destaque + Aprovações do Mês (mês vigente da
-- geração do link) e os aparelhos
-- com acesso (sessões do gestor: listar ao vivo e desconectar de verdade).
-- Antes de rodar: o portal segue como hoje (sem roteiro no card, sem
-- captação no portal e Relatórios em preparação) e nada quebra;
-- Roteiros e o Dia de Captação do
-- gestor (calendário/Início) funcionam sem este SQL. O comentário da
-- agência escrito no post já aparece no portal mesmo antes deste SQL
-- (viaja no checklist do post); só o check para escondê-lo por cliente
-- passa a valer no link depois de rodar.

-- Teto do bucket de mídia (22/12): logo sobe original byte a byte, sem
-- compressão — o limite de 5 MB derrubava SVG/PNG grande. Sobe pra
-- 20 MB (só barrar absurdo). Idempotente; sem bucket, não faz nada.
update storage.buckets set file_size_limit = 20971520 where id = 'media';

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
  v_comentario boolean := true;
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
      v_comentario := coalesce((v_raw ->> 'comentario')::boolean, true);
    end if;
  end if;
  if not v_aprovar and not v_calendario and not v_relatorios then
    v_aprovar := true;
  end if;
  return jsonb_build_object('aprovar', v_aprovar, 'calendario', v_calendario,
                            'relatorios', v_relatorios, 'pdf', v_pdf, 'roteiro', v_roteiro,
                            'captacao', v_captacao, 'comentario', v_comentario);
exception when others then
  return jsonb_build_object('aprovar', true, 'calendario', true,
                            'relatorios', true, 'pdf', true, 'roteiro', true,
                            'captacao', true, 'comentario', true);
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

-- Logo da área do cliente (22/12): logo própria do portal guardada nos
-- metadados (chave portalLogoUrl). Vazia/ausente = portal usa a logo
-- principal, porém sem a cor de fundo — regra aplicada no front.
create or replace function public.ecossistema_meta_portal_logo_url(p_notes text)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare v_url text;
begin
  if p_notes like '__ECOSSISTEMA_META_V1__{%' then
    v_url := substring(p_notes from 24)::jsonb ->> 'portalLogoUrl';
    if v_url is not null and length(trim(v_url)) > 0 then return trim(v_url); end if;
  end if;
  return null;
exception when others then
  return null;
end;
$$;
revoke all on function public.ecossistema_meta_portal_logo_url(text) from public, anon, authenticated;

-- Extras diários da conta (visitas ao perfil, novos seguidores, toques
-- nos links do perfil) guardados pelo sync com marcador no unavailable
-- do snapshot, sem coluna nova. Ausente/corrompido vira nulls.
create or replace function public.ecossistema_meta_daily_extra(p_unavailable jsonb, p_key text)
returns bigint
language plpgsql
immutable
set search_path = public
as $$
declare v_item text;
begin
  select item into v_item
  from jsonb_array_elements_text(coalesce(p_unavailable, '[]'::jsonb)) as item
  where item like '__DAILY_EXTRA__{%'
  limit 1;
  if v_item is null then return null; end if;
  return (substring(v_item from 16)::jsonb ->> p_key)::bigint;
exception when others then
  return null;
end;
$$;
revoke all on function public.ecossistema_meta_daily_extra(jsonb, text) from public, anon, authenticated;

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
  -- Critério do link (Gabriel, 29/12/2026): Relatórios = últimos 7 dias
  -- até a geração DESTE link; Aprovações do Mês = mês vigente da
  -- geração. Link antigo usa a data dele, nunca "hoje".
  v_link_date date;
  v_period_start date;
  v_month_start date;
  v_month_end date;
  v_report jsonb := null;
begin
  v_link := public.resolve_approval_link(p_token);
  v_link_date := (v_link.created_at at time zone 'America/Sao_Paulo')::date;
  v_period_start := v_link_date - 7;
  v_month_start := date_trunc('month', v_link_date)::date;
  v_month_end := (v_month_start + interval '1 month')::date;
  -- Relatório por rede: só contas vinculadas a ESTE cliente, sem token,
  -- sem erro interno, sem diagnóstico — número do cliente, nada mais.
  if to_regclass('public.metrics_connections') is not null
     and to_regclass('public.metrics_snapshots') is not null
     and to_regclass('public.metrics_posts') is not null then
    select jsonb_build_object(
      'linkCreatedAt', v_link.created_at,
      'periodStart', v_period_start,
      'periodEnd', v_link_date,
      'accounts', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', mc.id,
          'network', case when mc.asset_type = 'instagram' then 'instagram' else 'facebook' end,
          'name', mc.asset_name,
          'handle', mc.asset_handle,
          'snapshots', coalesce((
            select jsonb_agg(jsonb_build_object(
              'date', ms.snapshot_date, 'followers', ms.followers,
              'postsCount', ms.posts_count, 'reach', ms.reach,
              'views', ms.views, 'engagement', ms.engagement,
              'profileVisits', public.ecossistema_meta_daily_extra(ms.unavailable, 'profileVisits'),
              'newFollowers', public.ecossistema_meta_daily_extra(ms.unavailable, 'newFollowers'),
              'profileLinksTaps', public.ecossistema_meta_daily_extra(ms.unavailable, 'profileLinksTaps'),
              'reposts', public.ecossistema_meta_daily_extra(ms.unavailable, 'reposts'))
              order by ms.snapshot_date)
            from public.metrics_snapshots ms
            where ms.connection_id = mc.id
              -- 31 dias antes pra base de variação de seguidores/posts
              and ms.snapshot_date >= v_period_start - 31
              and ms.snapshot_date <= v_link_date
          ), '[]'::jsonb),
          'posts', coalesce((
            select jsonb_agg(jsonb_build_object(
              'id', mp.id,
              -- Título atribuído ao conteúdo no sistema (Gabriel, 29/12):
              -- casa a publicação sincronizada com o post do cliente pela
              -- legenda (a publicada começa com a legenda cadastrada,
              -- hashtags/CTA vêm depois). Sem casamento, null e o portal
              -- mostra só a primeira linha curta — nunca legenda inteira.
              'title', (
                select nullif(trim(p.title), '')
                from public.posts p
                where p.client_id = v_link.client_id
                  and nullif(trim(p.title), '') is not null
                  and length(trim(regexp_replace(lower(coalesce(p.caption, '')),
                        '[[:space:]]+', ' ', 'g'))) >= 12
                  and (
                    position(
                      trim(regexp_replace(lower(p.caption), '[[:space:]]+', ' ', 'g'))
                      in trim(regexp_replace(lower(coalesce(
                        nullif(split_part(mp.caption, E'\n__POST_INSIGHTS__', 1), ''),
                        '')), '[[:space:]]+', ' ', 'g'))) = 1
                    or (
                      p.scheduled_at is not null
                      and mp.published_at is not null
                      and abs(extract(epoch from (p.scheduled_at - mp.published_at))) <= 172800
                      and position(
                        left(trim(regexp_replace(lower(p.caption),
                          '[[:space:]]+', ' ', 'g')), 40)
                        in trim(regexp_replace(lower(coalesce(
                          nullif(split_part(mp.caption, E'\n__POST_INSIGHTS__', 1), ''),
                          '')), '[[:space:]]+', ' ', 'g'))) = 1
                    )
                  )
                order by length(coalesce(p.caption, '')) desc,
                         abs(extract(epoch from
                           (coalesce(p.scheduled_at, mp.published_at)
                            - coalesce(mp.published_at, p.scheduled_at)))) asc nulls last
                limit 1
              ),
              'caption', case
                when mp.media_type = 'STORY' then null
                when position(E'\n__POST_INSIGHTS__' in coalesce(mp.caption, '')) > 0
                  then nullif(split_part(mp.caption, E'\n__POST_INSIGHTS__', 1), '')
                else mp.caption end,
              'permalink', mp.permalink,
              'mediaType', mp.media_type,
              'thumbnailUrl', mp.thumbnail_url,
              'publishedAt', mp.published_at,
              'likes', mp.likes, 'comments', mp.comments, 'shares', mp.shares,
              'insights', case
                when mp.caption like '__STORY_INSIGHTS__%'
                  then public.ecossistema_meta_json(mp.caption, 18)
                when position(E'\n__POST_INSIGHTS__' in coalesce(mp.caption, '')) > 0
                  then public.ecossistema_meta_json(
                    substring(mp.caption from position(E'\n__POST_INSIGHTS__' in mp.caption)
                              + length(E'\n__POST_INSIGHTS__') - 1), 1)
                else null end)
              order by mp.published_at desc)
            from public.metrics_posts mp
            where mp.connection_id = mc.id
              and mp.published_at >= (v_period_start::timestamp at time zone 'America/Sao_Paulo')
              and mp.published_at < ((v_link_date + 1)::timestamp at time zone 'America/Sao_Paulo')
          ), '[]'::jsonb)
        ) order by mc.asset_type, mc.asset_name)
        from public.metrics_connections mc
        where mc.client_id = v_link.client_id
          and mc.owner_id = v_link.owner_id
          and mc.status = 'connected'
      ), '[]'::jsonb),
      'manual', (
        select jsonb_build_object('month', m.month, 'clicks', m.clicks, 'leads', m.leads)
        from public.metrics m
        where m.client_id = v_link.client_id
          and (m.clicks > 0 or m.leads > 0)
        order by m.month desc limit 1
      )
    ) into v_report;
  end if;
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
                                'portalLogoUrl', public.ecossistema_meta_portal_logo_url(c.notes),
                                'portalView', v_view)
      from public.clients c where c.id = v_link.client_id
    ),
    'linkCreatedAt', v_link.created_at,
    'report', case when (v_view ->> 'relatorios')::boolean then v_report else null end,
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
        and p.scheduled_at >= (v_month_start::timestamp at time zone 'America/Sao_Paulo')
        and p.scheduled_at < (v_month_end::timestamp at time zone 'America/Sao_Paulo')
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
            -- Aprovações do Mês (mês do link) + próximas futuras pro banner
            and (((x.j ->> 'date') >= to_char(v_month_start, 'YYYY-MM-DD')
                  and (x.j ->> 'date') < to_char(v_month_end, 'YYYY-MM-DD'))
                 or (x.j ->> 'date') >= to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM-DD'))
          order by cap_date, cap_start
          limit 12
        ) caps
      ), '[]'::jsonb) else '[]'::jsonb end
  ) into v_result;
  return v_result;
end;
$$;

drop function if exists public.approve_post_by_token(text, uuid);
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
