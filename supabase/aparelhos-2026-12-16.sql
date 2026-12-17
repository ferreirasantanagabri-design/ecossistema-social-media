-- Ecossistema Social Media — Aparelhos com acesso (sessões do gestor)
-- Rode UMA vez no Supabase: SQL Editor → cole tudo → Run.
-- Idempotente e SEM segredos: rodar de novo não apaga nem duplica nada.
-- Também já está somado ao SQL cumulativo
-- (ecossistema-social-media-roteiros-portal.sql): rodar qualquer um dos
-- dois resolve; rodar os dois também é seguro.
--
-- O que isto libera em Configurações → Notificações push:
--  * "Aparelhos com acesso": cada navegador/aparelho logado se registra
--    (heartbeat), com primeiro acesso, última atividade e "online agora",
--    atualizando ao vivo na lista.
--  * "Desconectar acesso": revoga aquele aparelho de verdade — na próxima
--    checagem (segundos, ou ao focar a aba) ele cai para a tela de login
--    e não usa mais o sistema até entrar de novo com e-mail e senha.
--  * Vínculo entre a assinatura de push e o aparelho (device_key), pra
--    lista separar claramente acesso × notificações.
-- Antes de rodar: nada quebra — o push atual segue funcionando e a tela
-- mostra o aviso de que falta este SQL para listar/revogar acessos.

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
