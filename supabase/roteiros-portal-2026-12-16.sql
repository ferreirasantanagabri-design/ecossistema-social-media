-- Ecossistema Social Media — Roteiros no portal + Visualização do Cliente
-- Rode UMA vez no Supabase: SQL Editor → cole tudo → Run.
-- Idempotente e sem segredos: rodar de novo (ou depois dos SQLs
-- separados de observação/visualização) não apaga nem duplica nada.
-- Este arquivo é cumulativo: inclui a observação opcional ao aprovar,
-- a Visualização do Cliente (com o check novo "Roteiro Associado") e
-- os roteiros dos posts pendentes no bundle do portal.
-- Antes de rodar: o portal segue como hoje (sem roteiro no card) e
-- nada quebra; a seção Roteiros do gestor funciona sem este SQL.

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
  values (v_link.owner_id, v_link.client_id, v_post.id, 'post_approved', v_post.title);
  return jsonb_build_object('ok', true, 'post_id', v_post.id, 'status', v_post.status);
end;
$$;

revoke all on function public.approve_post_by_token(text, uuid, text) from public;
grant execute on function public.approve_post_by_token(text, uuid, text) to anon, authenticated;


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
