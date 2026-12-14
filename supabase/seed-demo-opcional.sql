-- OPCIONAL. Não rode junto com o schema principal.
-- 1) Crie seu usuário em Authentication > Users.
-- 2) Troque o UUID abaixo pelo id do seu usuário.
-- 3) Rode este arquivo para criar 1 cliente e 1 post aguardando aprovação.
-- Depois, gere o link pela área do gestor.

do $$
declare
  v_owner uuid := '00000000-0000-0000-0000-000000000000'; -- TROQUE pelo seu user id
  v_client uuid;
begin
  if v_owner = '00000000-0000-0000-0000-000000000000'::uuid then
    raise exception 'Troque v_owner pelo id do seu usuário do Supabase Auth antes de rodar.';
  end if;
  insert into public.clients(owner_id, name, handle, niche, stage, color)
  values (v_owner, 'Clínica Exemplo', '@clinicaexemplo', 'Estética', 'Ativo', '#11114e')
  returning id into v_client;
  insert into public.posts(owner_id, client_id, title, network, format, status, scheduled_at, caption)
  values (v_owner, v_client, 'Post de exemplo para aprovação', 'Instagram', 'Carrossel',
          'Aguardando Aprovação', now() + interval '2 days', 'Legenda de exemplo.');
  insert into public.metrics(owner_id, client_id, month, reach, engagement, followers, clicks, leads)
  values (v_owner, v_client, date_trunc('month', now())::date, 12000, 940, 3200, 210, 18);
end $$;
