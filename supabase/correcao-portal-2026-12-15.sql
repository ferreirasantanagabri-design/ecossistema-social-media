-- Ecossistema Social Media — SQL UNIFICADO do portal de aprovação (15/12/2026)
-- Rodar UMA vez resolve as duas coisas:
--  1) CORREÇÃO: link válido caía em "Não foi possível carregar agora".
--     Causa: get_approval_bundle extraía a logo com substring(notes from 23),
--     mas o prefixo '__ECOSSISTEMA_META_V1__' tem 23 caracteres — o JSON
--     começa no caractere 24. O '_' extra quebrava o cast para jsonb
--     (erro 22P02) para todo cliente com metadados salvos.
--  2) SELEÇÃO DE CONTEÚDOS no link: nova coluna approval_links.post_ids.
--     Link gerado com seleção mostra em "Para Aprovar" SOMENTE os posts
--     selecionados; aprovar/pedir ajuste só aceita post da seleção.
--     Links antigos (post_ids null) continuam mostrando todos os
--     "Aguardando Aprovação" do cliente — nada quebra.
-- Como rodar: Supabase → SQL Editor → colar tudo → Run. Idempotente:
-- rodar de novo não apaga nada. Links já gerados voltam a funcionar.

-- ---------------------------------------------------------------------------
-- 1) Seleção de conteúdos por link
-- ---------------------------------------------------------------------------
alter table public.approval_links
  add column if not exists post_ids uuid[];

comment on column public.approval_links.post_ids is
  'Posts selecionados para este link. Null = link antigo, mostra todos os Aguardando Aprovação do cliente.';

-- ---------------------------------------------------------------------------
-- 2) Logo do cliente no portal, sem nunca quebrar (offset 24 + protegido)
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- 3) Bundle do portal: Para Aprovar respeita a seleção do link
-- ---------------------------------------------------------------------------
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
      select jsonb_agg(to_jsonb(p) order by p.scheduled_at nulls last, p.created_at, p.id)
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

-- ---------------------------------------------------------------------------
-- 4) Aprovar / pedir ajuste: só post do cliente e dentro da seleção do link
-- ---------------------------------------------------------------------------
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

-- Grants mínimos do portal (reafirmados; idempotente).
revoke all on function public.get_approval_bundle(text) from public;
revoke all on function public.approve_post_by_token(text, uuid) from public;
revoke all on function public.request_adjustment_by_token(text, uuid, text, numeric, numeric) from public;
grant execute on function public.get_approval_bundle(text) to anon, authenticated;
grant execute on function public.approve_post_by_token(text, uuid) to anon, authenticated;
grant execute on function public.request_adjustment_by_token(text, uuid, text, numeric, numeric)
  to anon, authenticated;
