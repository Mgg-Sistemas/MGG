begin;

insert into storage.buckets (id, name, public)
values ('admin-documentos', 'admin-documentos', false)
on conflict (id) do nothing;

drop policy if exists admin_documentos_leer on storage.objects;
create policy admin_documentos_leer on storage.objects for select to authenticated
using (bucket_id = 'admin-documentos' and (
  (select public.puede_modulo('administracion', 'lectura'))
  or (select public.puede_modulo('administracion', 'escritura'))
));

drop policy if exists admin_documentos_subir on storage.objects;
create policy admin_documentos_subir on storage.objects for insert to authenticated
with check (bucket_id = 'admin-documentos' and (select public.puede_modulo('administracion', 'escritura')));

drop policy if exists admin_documentos_editar on storage.objects;
create policy admin_documentos_editar on storage.objects for update to authenticated
using (bucket_id = 'admin-documentos' and (select public.puede_modulo('administracion', 'escritura')))
with check (bucket_id = 'admin-documentos' and (select public.puede_modulo('administracion', 'escritura')));

drop policy if exists admin_documentos_borrar on storage.objects;
create policy admin_documentos_borrar on storage.objects for delete to authenticated
using (bucket_id = 'admin-documentos' and (select public.puede_modulo('administracion', 'escritura')));

commit;
