-- Ecossistema Social Media — setup do Supabase Storage (rodar 1 vez)
-- Cole no SQL Editor do Supabase e clique em Run. É idempotente:
-- rodar de novo não apaga arquivos nem duplica policies.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'media', 'media', true, 20971520,
  array['image/webp', 'image/jpeg', 'image/png', 'image/gif', 'image/svg+xml']
)
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Leitura pública: o portal do cliente (sem login) precisa exibir a arte.
drop policy if exists "ecossistema media leitura publica" on storage.objects;
create policy "ecossistema media leitura publica"
  on storage.objects for select
  to public
  using (bucket_id = 'media');

-- Escrita/remoção: só autenticado, e só dentro da própria pasta
-- (primeiro segmento do caminho = id do usuário).
drop policy if exists "ecossistema media upload do dono" on storage.objects;
create policy "ecossistema media upload do dono"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "ecossistema media atualiza do dono" on storage.objects;
create policy "ecossistema media atualiza do dono"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'media'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "ecossistema media remove do dono" on storage.objects;
create policy "ecossistema media remove do dono"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
