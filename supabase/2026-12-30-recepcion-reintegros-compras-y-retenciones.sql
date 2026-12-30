alter table public.compras_reintegros add column if not exists aviso_compras jsonb;

create or replace function public.puede_aviso_reintegro_compra(p_id text, p_escritura boolean)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (public.is_admin() or public.puede_modulo('pedidos') or public.puede_modulo('retenciones','escritura')
    or (not p_escritura and (public.puede_modulo('pedidos', 'lectura') or public.puede_modulo('retenciones', 'lectura') or public.puede_modulo('tesoreria','lectura') or public.puede_modulo('tesoreria'))))
    and exists (select 1 from public.compras_reintegros r where r.id::text = p_id and r.monto>0
      and (not p_escritura or (r.estado='pendiente' and r.movimiento_id is null
        and (r.aviso_compras is null or r.aviso_compras->>'recibido'='false'))));
$$;
revoke all on function public.puede_aviso_reintegro_compra(text,boolean) from public, anon;
grant execute on function public.puede_aviso_reintegro_compra(text,boolean) to authenticated;

create policy avisos_reintegro_compra_insert on storage.objects for insert to authenticated
with check (bucket_id='avisos-reintegro-proveedor' and public.puede_aviso_reintegro_compra(split_part(name,'/',1),true));
create policy avisos_reintegro_compra_select on storage.objects for select to authenticated
using (bucket_id='avisos-reintegro-proveedor' and public.puede_aviso_reintegro_compra(split_part(name,'/',1),false));
create policy avisos_reintegro_compra_delete on storage.objects for delete to authenticated
using (bucket_id='avisos-reintegro-proveedor' and owner_id=auth.uid()::text
  and public.puede_aviso_reintegro_compra(split_part(name,'/',1),true));

create or replace function public.reporte_reintegros_gestion(p_desde date, p_hasta date, p_retenciones boolean)
returns table (
  id uuid, fecha date, origen text, codigo text, proveedor text, rif text,
  factura text, comprobante text, monto numeric, moneda text, estado text,
  fecha_ingreso text, referencia text, cruce text, orden_id uuid, aviso jsonb, fecha_emision text
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if auth.uid() is null or not (public.is_admin() or case when p_retenciones
    then (public.puede_modulo('retenciones', 'lectura')) else (public.puede_modulo('pedidos', 'lectura')) end) then
    raise exception 'Sin permiso para consultar reintegros' using errcode = '42501';
  end if;
  if p_desde is null or p_hasta is null or p_desde > p_hasta then
    raise exception 'Rango inválido' using errcode = '22023';
  end if;

  return query
  with reintegros as (
    select r.id, r.created_at, 'Compras'::text as origen, r.orden_id,
      '{}'::jsonb as datos, r.monto, r.moneda::text as moneda, r.estado::text as estado,
      (r.recibido_at at time zone 'America/Caracas')::date::text as fecha_ingreso,
      r.referencia, r.movimiento_id, r.aviso_compras
    from public.compras_reintegros r
    where r.monto > 0
      and r.created_at >= p_desde::timestamp at time zone 'America/Caracas'
      and r.created_at < (p_hasta + 1)::timestamp at time zone 'America/Caracas'
    union all
    select r.id, r.created_at, 'Retenciones', r.orden_id, r.datos,
      case when r.moneda = 'Bs' then r.monto_bs else r.monto end, r.moneda,
      r.estado, r.fecha_reintegro::text, r.referencia, r.movimiento_id, r.aviso_compras
    from public.retencion_reintegros r
    where r.empresa_id = 'empresa-mgg'
      and (p_retenciones or not public.reintegro_es_documento_fuera_de_compras(r.documento_id, r.empresa_id, r.orden_id))
      and case when r.moneda = 'Bs' then r.monto_bs else r.monto end > 0
      and r.created_at >= p_desde::timestamp at time zone 'America/Caracas'
      and r.created_at < (p_hasta + 1)::timestamp at time zone 'America/Caracas'
  )
  select r.id, (r.created_at at time zone 'America/Caracas')::date, r.origen,
    case when r.origen = 'Compras' then
      coalesce(
        case when btrim(o.oc_codigo) ~* '^(OC|SV|CS)-' then btrim(o.oc_codigo) end,
        case when btrim(o.codigo) ~* '^(OC|SV|CS)-' then btrim(o.codigo) end
      )
    else coalesce(nullif(o.oc_codigo, ''), nullif(r.datos->>'codigoOc', ''), o.codigo)
    end::text,
    coalesce(nullif(r.datos->>'proveedor', ''), p.razon_social)::text,
    coalesce(nullif(r.datos->>'proveedorRif', ''), p.rif)::text,
    case when jsonb_typeof(r.datos->'facturas') = 'array' then
      (select string_agg(f.numero, ', ' order by f.posicion)
       from jsonb_array_elements_text(r.datos->'facturas') with ordinality f(numero, posicion))
    end,
    r.datos->>'numeroComprobante', r.monto, r.moneda,
    case r.estado when 'recibido' then 'Reintegrado'
      when 'historico_por_verificar' then 'Histórico por verificar' else 'Pendiente' end,
    r.fecha_ingreso, r.referencia,
    case
      when r.estado = 'pendiente' and r.movimiento_id is null and o.id is not null then 'Sin ingreso'
      when o.id is null or r.estado = 'historico_por_verificar' then 'Por verificar'
      when r.estado = 'recibido' and m.id is not null and m.tipo::text = 'ingreso'
        and m.monto = r.monto and lower(m.moneda::text) = lower(r.moneda)
        and (m.ref_orden_id is null or m.ref_orden_id = o.id)
        and to_jsonb(m)->>'revertido_en' is null
        and to_jsonb(m)->>'reverso_de_id' is null
        and to_jsonb(m)->>'eliminado_en' is null then 'Verificado'
      else 'Por verificar'
    end, o.id, r.aviso_compras - 'registradoPor',
    case when r.datos->>'fechaEmision' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then r.datos->>'fechaEmision' end
  from reintegros r
  left join public.ordenes o on o.id = r.orden_id
  left join public.proveedores p on p.id = o.proveedor_id
  left join public.movimientos_caja m on m.id = r.movimiento_id;
end;
$$;

revoke all on function public.reporte_reintegros_gestion(date, date, boolean) from public, anon;
grant execute on function public.reporte_reintegros_gestion(date, date, boolean) to authenticated;

create or replace function public.reporte_reintegros_proveedores_compras(p_desde date, p_hasta date)
returns table (id uuid, fecha date, origen text, codigo text, proveedor text, rif text,
  factura text, comprobante text, monto numeric, moneda text, estado text, fecha_ingreso text,
  referencia text, cruce text, orden_id uuid)
language sql stable set search_path = '' as $$
  select r.id,r.fecha,r.origen,r.codigo,r.proveedor,r.rif,r.factura,r.comprobante,r.monto,r.moneda,
    r.estado,r.fecha_ingreso,r.referencia,r.cruce,r.orden_id
  from public.reporte_reintegros_gestion(p_desde,p_hasta,false) r
$$;
revoke all on function public.reporte_reintegros_proveedores_compras(date,date) from public, anon;
grant execute on function public.reporte_reintegros_proveedores_compras(date,date) to authenticated;

create or replace function public.registrar_seguimiento_reintegro_compra(p_id uuid, p_recibido boolean, p_fecha date, p_soportes jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_aviso jsonb;
begin
  if not public.puede_aviso_reintegro_compra(p_id::text, true) then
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
  update public.compras_reintegros r
  set aviso_compras = jsonb_build_object('recibido', p_recibido, 'fecha', p_fecha, 'referencia', '',
    'soportes', p_soportes, 'registradoEn', now(), 'registradoPor', auth.uid())
  where r.id=p_id and r.estado='pendiente' and r.movimiento_id is null and r.monto>0
    and (r.aviso_compras is null or r.aviso_compras->>'recibido'='false')
  returning r.aviso_compras into v_aviso;
  if not found then raise exception 'El reintegro cambió. Actualiza la lista.' using errcode = '40001'; end if;
  return v_aviso - 'registradoPor';
end;
$$;

revoke all on function public.registrar_seguimiento_reintegro_compra(uuid, boolean, date, jsonb) from public, anon;
grant execute on function public.registrar_seguimiento_reintegro_compra(uuid, boolean, date, jsonb) to authenticated;
notify pgrst, 'reload schema';

create or replace function public.contar_reintegros_pendientes_retenciones()
returns bigint language sql stable set search_path = '' as $$
  select count(*)
  from public.reporte_reintegros_gestion(date '1900-01-01',
    (now() at time zone 'America/Caracas')::date, true) r
  where r.estado = 'Pendiente';
$$;
revoke all on function public.contar_reintegros_pendientes_retenciones() from public, anon;
grant execute on function public.contar_reintegros_pendientes_retenciones() to authenticated;
