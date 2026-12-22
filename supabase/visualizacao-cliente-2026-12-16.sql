-- Ecossistema Social Media — Visualização do Cliente no portal
-- Rode UMA vez no Supabase: SQL Editor → cole tudo → Run.
-- Idempotente: rodar de novo não apaga nem duplica nada. Sem segredos.
-- Habilita Configurações → Visualização do Cliente: por cliente, quais
-- abas constam no portal dele (Para Aprovar / Calendário Aprovado /
-- Relatórios / botão Imprimir-PDF). Aba oculta nem viaja no bundle.
-- Antes de rodar, o portal segue como hoje (tudo visível).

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
begin
  if p_notes like '__ECOSSISTEMA_META_V1__{%' then
    v_raw := substring(p_notes from 24)::jsonb -> 'portalView';
    if v_raw is not null and jsonb_typeof(v_raw) = 'object' then
      v_aprovar := coalesce((v_raw ->> 'aprovar')::boolean, true);
      v_calendario := coalesce((v_raw ->> 'calendario')::boolean, true);
      v_relatorios := coalesce((v_raw ->> 'relatorios')::boolean, true);
      v_pdf := coalesce((v_raw ->> 'pdf')::boolean, true);
    end if;
  end if;
  if not v_aprovar and not v_calendario and not v_relatorios then
    v_aprovar := true;
  end if;
  return jsonb_build_object('aprovar', v_aprovar, 'calendario', v_calendario,
                            'relatorios', v_relatorios, 'pdf', v_pdf);
exception when others then
  return jsonb_build_object('aprovar', true, 'calendario', true,
                            'relatorios', true, 'pdf', true);
end;
$$;
revoke all on function public.ecossistema_meta_portal_view(text) from public, anon, authenticated;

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
    ), '[]'::jsonb) else '[]'::jsonb end
  ) into v_result;
  return v_result;
end;
$$;
