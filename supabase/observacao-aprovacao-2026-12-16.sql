-- Observação opcional ao aprovar pelo Link Mágico (16/12/2026)
-- Rodar UMA vez no SQL Editor do Supabase. Idempotente, sem segredos,
-- não apaga nem altera nada existente.
-- Substitui a função pela versão com observação approve_post_by_token(token, post, observação):
-- aprova igual à função atual e, se houver observação, registra em
-- approval_comments identificada como "✅ Observação da aprovação: …"
-- (resolved=true para não contar como ajuste aberto). Push/sino no
-- formato atual: o evento continua post_approved.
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
