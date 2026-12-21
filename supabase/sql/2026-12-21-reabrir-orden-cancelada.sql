-- Fuente canónica Mgg-Sistemas/Golden-Touch-1127-CA @ 79fe5e2c62e6744cfc78cc60332fa2b9d7c357f4
-- Línea de productos GT/MGG · reapertura de órdenes canceladas v1.
create or replace function public.reabrir_orden_cancelada(p_orden_id uuid, p_motivo text)
returns public.ordenes
language plpgsql
security invoker
set search_path = ''
as $$
declare
  orden public.ordenes;
  motivo_reapertura text := regexp_replace(coalesce(p_motivo, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g');
  actor text := auth.jwt() ->> 'email';
begin
  if auth.uid() is null or not (exists (select 1 from public.usuarios u where u.id = auth.uid()
      and u.estado = 'activo' and not u.must_change_password and u.role in ('admin', 'analista'))) then
    raise exception 'Solo Compras puede reabrir órdenes canceladas.' using errcode = '42501';
  end if;
  if motivo_reapertura = '' or char_length(motivo_reapertura) > 2000 then
    raise exception 'Indica un motivo de reapertura de hasta 2000 caracteres.';
  end if;

  select * into orden from public.ordenes where id = p_orden_id for update;
  if not found or orden.estado not in ('cancelada', 'anulada')  then
    raise exception 'La orden ya no está cancelada o no se encuentra disponible.';
  end if;
  if orden.pagada_en is not null or orden.recibida_en is not null
     or coalesce(orden.abonado_total, 0) > 0 or orden.retencion_pagada or orden.retencion_hecha_en is not null or orden.credito_cxp_id is not null then
    raise exception 'La orden tiene un pago, una recepción o una operación de Tesorería registrada.';
  end if;

  -- Los adjuntos, proveedores, precios e ítems de las ofertas quedan intactos.
  update public.ofertas_proveedor oferta
     set estado = 'pendiente', motivo_descarte = null, decidida_por_email = null, decidida_en = null
   where estado in ('aceptada', 'descartada') and (
     orden_id = orden.id
     or (orden_id = orden.parent_orden_id and proveedor_id = orden.proveedor_id
       and not exists (
         select 1 from public.ordenes hermana
         where hermana.parent_orden_id = orden.parent_orden_id and hermana.id <> orden.id
           and hermana.proveedor_id = oferta.proveedor_id and hermana.estado not in ('cancelada','anulada','reasignada','rechazada')
       ))
   );

  update public.ordenes
     set estado = 'aprobada',
         aprobada_por = coalesce(orden.aprobada_por, actor),
         aprobada_en = coalesce(orden.aprobada_en, statement_timestamp()),
         proveedor_id = null, condiciones_pago = null,
         oc_creada_por = null, oc_creada_en = null,
         oc_aprobada_por = null, oc_aprobada_en = null,
         oc_emitida_por = null, oc_emitida_en = null,
         metodo_pago = null, metodo_pago_por = null, metodo_pago_en = null,
         numero_administracion = null, comprobante_tipo = null,
         anticipo_por_pagar = null, pago_qr_path = null, pago_qr_nombre = null, descuento_pago = null, entrega_modalidad = null,
         historial = orden.historial || jsonb_build_array(jsonb_build_object(
           'at', statement_timestamp(), 'evento', 'cancelada_reabierta',
           'actor', actor, 'motivo', motivo_reapertura, 'estado_anterior', orden.estado,
           'proveedor_anterior_id', orden.proveedor_id
         ))
   where id = orden.id
   returning * into orden;
  if not found then
    raise exception 'No tienes permiso para reabrir esta orden.' using errcode = '42501';
  end if;
  return orden;
end;
$$;

revoke all on function public.reabrir_orden_cancelada(uuid, text) from public, anon;
grant execute on function public.reabrir_orden_cancelada(uuid, text) to authenticated;
