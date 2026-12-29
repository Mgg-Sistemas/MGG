create or replace function public.reintegro_es_documento_fuera_de_compras(
  p_documento uuid, p_empresa text, p_orden uuid
)
returns boolean language plpgsql stable set search_path = '' as $$
declare
  marcado_buzon boolean;
  tiene_compra boolean;
begin
  if p_documento is null or to_regclass('public.retencion_documentos') is null then
    return false;
  end if;

  select coalesce(d.nota ~* 'procedente de buz[oó]n m[oó]vil', false),
    p_orden is not null or d.orden_id is not null or d.compra_directa_id is not null or d.servicio_directo_id is not null
  into marcado_buzon, tiene_compra
  from public.retencion_documentos d
  where d.id = p_documento and d.empresa_id = p_empresa;
  if not found then return false; end if;
  if marcado_buzon then return true; end if;
  if tiene_compra then return false; end if;

  -- Documentos externos anteriores a la etiqueta del buzón.
  if to_regclass('public.retencion_documento_origenes') is not null then
    return not exists (
      select 1 from public.retencion_documento_origenes o where o.documento_id = p_documento
    );
  end if;
  return true;
end;
$$;
revoke all on function public.reintegro_es_documento_fuera_de_compras(uuid, text, uuid) from public, anon, authenticated;

create or replace function public.reporte_reintegros_proveedores_compras(p_desde date, p_hasta date)
returns table (
  id uuid, fecha date, origen text, codigo text, proveedor text, rif text,
  factura text, comprobante text, monto numeric, moneda text, estado text,
  fecha_ingreso text, referencia text, cruce text, orden_id uuid
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if auth.uid() is null or not (public.is_admin() or public.puede_modulo('pedidos', 'lectura')) then
    raise exception 'Sin permiso de Compras' using errcode = '42501';
  end if;
  if p_desde is null or p_hasta is null or p_desde > p_hasta then
    raise exception 'Rango inválido' using errcode = '22023';
  end if;

  return query
  with reintegros as (
    select r.id, r.created_at, 'Compras'::text as origen, r.orden_id,
      '{}'::jsonb as datos, r.monto, r.moneda::text as moneda, r.estado::text as estado,
      (r.recibido_at at time zone 'America/Caracas')::date::text as fecha_ingreso,
      r.referencia, r.movimiento_id
    from public.compras_reintegros r
    where r.monto > 0
      and r.created_at >= p_desde::timestamp at time zone 'America/Caracas'
      and r.created_at < (p_hasta + 1)::timestamp at time zone 'America/Caracas'
    union all
    select r.id, r.created_at, 'Retenciones', r.orden_id, r.datos,
      case when r.moneda = 'Bs' then r.monto_bs else r.monto end, r.moneda,
      r.estado, r.fecha_reintegro::text, r.referencia, r.movimiento_id
    from public.retencion_reintegros r
    where r.empresa_id = 'empresa-mgg'
      and not public.reintegro_es_documento_fuera_de_compras(r.documento_id, r.empresa_id, r.orden_id)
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
      when o.id is null or r.estado = 'historico_por_verificar' then 'Por verificar'
      when r.estado = 'pendiente' and r.movimiento_id is null then 'Sin ingreso'
      when r.estado = 'recibido' and m.id is not null and m.tipo::text = 'ingreso'
        and m.monto = r.monto and lower(m.moneda::text) = lower(r.moneda)
        and (m.ref_orden_id is null or m.ref_orden_id = o.id)
        and to_jsonb(m)->>'revertido_en' is null
        and to_jsonb(m)->>'reverso_de_id' is null
        and to_jsonb(m)->>'eliminado_en' is null then 'Verificado'
      else 'Por verificar'
    end, o.id
  from reintegros r
  left join public.ordenes o on o.id = r.orden_id
  left join public.proveedores p on p.id = o.proveedor_id
  left join public.movimientos_caja m on m.id = r.movimiento_id;
end;
$$;

revoke all on function public.reporte_reintegros_proveedores_compras(date, date) from public, anon;
grant execute on function public.reporte_reintegros_proveedores_compras(date, date) to authenticated;
notify pgrst, 'reload schema';

create or replace function public.listar_reintegros_fiscales_desde_compras()
returns table (id uuid, created_at timestamptz, registro jsonb)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if auth.uid() is null or not (public.is_admin() or public.puede_modulo('pedidos', 'lectura') or public.puede_modulo('pedidos')) then
    raise exception 'Sin permiso de Compras' using errcode = '42501';
  end if;
  return query
    select r.id, r.created_at, jsonb_build_object(
      'id', r.id, 'empresa_id', r.empresa_id, 'orden_id', r.orden_id,
      'estado', r.estado, 'monto_bs', r.monto_bs, 'monto_usd', r.monto_usd, 'moneda', r.moneda,
      'fecha_reintegro', r.fecha_reintegro, 'aviso_compras', r.aviso_compras - 'registradoPor' - 'referencia',
      'datos', jsonb_build_object(
        'codigoOc', coalesce(nullif(o.oc_codigo, ''), nullif(r.datos->>'codigoOc', ''), o.codigo),
        'proveedor', coalesce(nullif(r.datos->>'proveedor', ''), p.razon_social, 'Proveedor'),
        'proveedorRif', coalesce(nullif(r.datos->>'proveedorRif', ''), p.rif),
        'facturas', coalesce(r.datos->'facturas', '[]'::jsonb),
        'numeroComprobante', r.datos->>'numeroComprobante',
        'fechaEmision', r.datos->>'fechaEmision',
        'tipoRetencion', r.datos->>'tipoRetencion',
        'registradoEn', r.created_at
      )
    )
    from public.retencion_reintegros r
    left join public.ordenes o on o.id = r.orden_id
    left join public.proveedores p on p.id = o.proveedor_id
    where r.empresa_id = 'empresa-mgg' and coalesce(r.monto_bs, 0) > 0
      and not public.reintegro_es_documento_fuera_de_compras(r.documento_id, r.empresa_id, r.orden_id);
end;
$$;
revoke all on function public.listar_reintegros_fiscales_desde_compras() from public, anon;
grant execute on function public.listar_reintegros_fiscales_desde_compras() to authenticated;
notify pgrst, 'reload schema';
