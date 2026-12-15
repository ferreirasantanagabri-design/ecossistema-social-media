-- Ecossistema Social Media — CORREÇÃO do portal de aprovação (15/12/2026)
-- Sintoma: link válido caía em "Não foi possível carregar agora".
-- Causa: get_approval_bundle extraía a logo com substring(notes from 23),
-- mas o prefixo '__ECOSSISTEMA_META_V1__' tem 23 caracteres — o JSON começa
-- no caractere 24. O '_' extra quebrava o cast para jsonb (erro 22P02)
-- para todo cliente com metadados salvos.
-- Correção: offset 24 + extração protegida (notes malformado = logo null,
-- nunca derruba o portal). Links já gerados voltam a funcionar; não precisa
-- gerar link novo.
-- Como rodar: Supabase → SQL Editor → colar tudo → Run. Idempotente:
-- rodar de novo não apaga nada.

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
      select jsonb_agg(to_jsonb(p) order by p.scheduled_at nulls last, p.created_at)
      from public.posts p
      where p.client_id = v_link.client_id and p.status = 'Aguardando Aprovação'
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

-- Grants mínimos do portal (reafirmados; idempotente).
revoke all on function public.get_approval_bundle(text) from public;
grant execute on function public.get_approval_bundle(text) to anon, authenticated;
