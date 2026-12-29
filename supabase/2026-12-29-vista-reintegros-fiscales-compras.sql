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
    where r.empresa_id = 'empresa-mgg' and coalesce(r.monto_bs, 0) > 0;
end;
$$;
revoke all on function public.listar_reintegros_fiscales_desde_compras() from public, anon;
grant execute on function public.listar_reintegros_fiscales_desde_compras() to authenticated;
notify pgrst, 'reload schema';
