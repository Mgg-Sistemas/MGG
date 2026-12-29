create or replace function public.puede_aviso_reintegro_proveedor(p_id text, p_escritura boolean)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (
    public.is_admin()
    or (public.puede_modulo('pedidos'))
    or public.puede_modulo('retenciones', 'escritura')
    or (not p_escritura and (public.puede_modulo('pedidos', 'lectura') or public.puede_modulo('tesoreria', 'lectura')
       or public.puede_modulo('tesoreria') or public.puede_modulo('retenciones', 'lectura')))
  ) and exists (
    select 1 from public.retencion_reintegros r
    where r.id::text = p_id and r.empresa_id = 'empresa-mgg'
      and (not p_escritura or (r.estado = 'pendiente' and r.moneda = 'Bs' and r.monto_bs > 0
        and (r.aviso_compras is null or r.aviso_compras->>'recibido' = 'false')))
  );
$$;

create or replace function public.registrar_seguimiento_reintegro_proveedor(p_id uuid, p_recibido boolean, p_fecha date, p_soportes jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_aviso jsonb;
begin
  if not public.puede_aviso_reintegro_proveedor(p_id::text, true) then
    raise exception 'El reintegro ya fue registrado o no está disponible para seguimiento' using errcode = '42501';
  end if;
  if p_recibido is null
    or (p_recibido and (p_fecha is null or p_fecha > (now() at time zone 'America/Caracas')::date))
    or (not p_recibido and (p_fecha is not null or p_soportes is distinct from '[]'::jsonb))
    or jsonb_typeof(p_soportes) is distinct from 'array' then
    raise exception 'Revisa el estado y la fecha de recepción' using errcode = '22023';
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
  set aviso_compras = jsonb_build_object('recibido', p_recibido, 'fecha', p_fecha, 'referencia', '',
    'soportes', p_soportes, 'registradoEn', now(), 'registradoPor', auth.uid())
  where r.id = p_id and r.empresa_id = 'empresa-mgg' and r.estado = 'pendiente'
    and r.movimiento_id is null and r.moneda = 'Bs' and r.monto_bs > 0 and (r.aviso_compras is null or r.aviso_compras->>'recibido' = 'false')
  returning r.aviso_compras into v_aviso;
  if not found then raise exception 'El reintegro cambió. Actualiza la lista.' using errcode = '40001'; end if;
  return v_aviso - 'registradoPor';
end;
$$;

revoke all on function public.registrar_seguimiento_reintegro_proveedor(uuid, boolean, date, jsonb) from public, anon;
grant execute on function public.registrar_seguimiento_reintegro_proveedor(uuid, boolean, date, jsonb) to authenticated;
notify pgrst, 'reload schema';
