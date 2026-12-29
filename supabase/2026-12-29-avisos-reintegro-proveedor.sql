alter table public.retencion_reintegros add column if not exists aviso_compras jsonb;

create or replace function public.puede_aviso_reintegro_proveedor(p_id text, p_escritura boolean)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (
    public.is_admin()
    or (public.puede_modulo('pedidos'))
    or (not p_escritura and (public.puede_modulo('pedidos', 'lectura') or public.puede_modulo('tesoreria', 'lectura')
       or public.puede_modulo('tesoreria') or public.puede_modulo('retenciones', 'lectura')))
  ) and exists (
    select 1 from public.retencion_reintegros r
    where r.id::text = p_id and r.empresa_id = 'empresa-mgg'
      and (not p_escritura or (r.estado = 'pendiente' and r.moneda = 'Bs' and r.monto_bs > 0
        and r.aviso_compras is null))
  );
$$;

create or replace function public.compras_aviso_reintegro_proveedor(p_id uuid, p_fecha date, p_referencia text, p_soportes jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_aviso jsonb;
begin
  if not public.puede_aviso_reintegro_proveedor(p_id::text, true) then
    raise exception 'El reintegro ya fue registrado o no está disponible para Compras' using errcode = '42501';
  end if;
  if p_fecha is null or p_fecha > (now() at time zone 'America/Caracas')::date
    or length(btrim(coalesce(p_referencia, ''))) not between 1 and 160
    or jsonb_typeof(p_soportes) is distinct from 'array' then
    raise exception 'Indica una fecha válida y una referencia bancaria' using errcode = '22023';
  end if;
  if jsonb_array_length(p_soportes) > 7
    or (select count(*) from jsonb_array_elements(p_soportes) f where f->>'tipo' = 'application/pdf') > 1
    or (select count(*) from jsonb_array_elements(p_soportes) f where f->>'tipo' like 'image/%') > 6
    or exists (
      select 1 from jsonb_array_elements(p_soportes) f
      where (length(f->>'nombre') between 1 and 240
         and (f->>'tipo' in ('image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf'))
         and split_part(f->>'path', '/', 1) = p_id::text
         and exists (select 1 from storage.objects o where o.bucket_id = 'avisos-reintegro-proveedor'
           and o.name = f->>'path' and o.owner_id = auth.uid()::text
           and o.metadata->>'mimetype' = f->>'tipo')) is not true
    ) then
    raise exception 'Revisa los soportes adjuntos' using errcode = '22023';
  end if;
  update public.retencion_reintegros r
  set aviso_compras = jsonb_build_object('fecha', p_fecha, 'referencia', btrim(p_referencia),
    'soportes', p_soportes, 'registradoEn', now(), 'registradoPor', auth.uid())
  where r.id = p_id and r.empresa_id = 'empresa-mgg' and r.estado = 'pendiente'
    and r.movimiento_id is null and r.moneda = 'Bs' and r.monto_bs > 0 and r.aviso_compras is null
  returning r.aviso_compras into v_aviso;
  if not found then raise exception 'El reintegro cambió. Actualiza la lista.' using errcode = '40001'; end if;
  return v_aviso - 'registradoPor';
end;
$$;

create or replace function public.compras_listar_avisos_reintegros_proveedor(p_ids uuid[])
returns table (id uuid, aviso jsonb) language sql stable security definer set search_path = '' as $$
  select r.id, r.aviso_compras - 'registradoPor'
  from public.retencion_reintegros r
  where r.empresa_id = 'empresa-mgg' and r.id = any(p_ids)
    and cardinality(p_ids) <= 200 and r.aviso_compras is not null
    and public.puede_aviso_reintegro_proveedor(r.id::text, false);
$$;

revoke all on function public.puede_aviso_reintegro_proveedor(text, boolean),
  public.compras_aviso_reintegro_proveedor(uuid, date, text, jsonb),
  public.compras_listar_avisos_reintegros_proveedor(uuid[]) from public, anon;
grant execute on function public.puede_aviso_reintegro_proveedor(text, boolean),
  public.compras_aviso_reintegro_proveedor(uuid, date, text, jsonb),
  public.compras_listar_avisos_reintegros_proveedor(uuid[]) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avisos-reintegro-proveedor', 'avisos-reintegro-proveedor', false, 10485760,
  array['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do nothing;

create policy avisos_reintegro_proveedor_insert on storage.objects for insert to authenticated
with check (bucket_id = 'avisos-reintegro-proveedor'
  and public.puede_aviso_reintegro_proveedor(split_part(name, '/', 1), true));

create policy avisos_reintegro_proveedor_select on storage.objects for select to authenticated
using (bucket_id = 'avisos-reintegro-proveedor'
  and public.puede_aviso_reintegro_proveedor(split_part(name, '/', 1), false));

-- Los soportes registrados se conservan. Antes del registro el autor puede limpiar cargas fallidas.
create policy avisos_reintegro_proveedor_delete on storage.objects for delete to authenticated
using (bucket_id = 'avisos-reintegro-proveedor' and owner_id = auth.uid()::text
  and public.puede_aviso_reintegro_proveedor(split_part(name, '/', 1), true));

notify pgrst, 'reload schema';
