create or replace function public.compras_datos_fiscales_reintegros(p_ids uuid[])
returns table (id uuid, aviso jsonb, fecha_emision text)
language sql stable security definer set search_path = '' as $$
  select r.id, r.aviso_compras - 'registradoPor',
    case when r.datos->>'fechaEmision' ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$'
      then r.datos->>'fechaEmision' end
  from public.retencion_reintegros r
  where r.empresa_id = 'empresa-mgg' and r.id = any(p_ids) and cardinality(p_ids) <= 200
    and public.puede_aviso_reintegro_proveedor(r.id::text, false);
$$;

revoke all on function public.compras_datos_fiscales_reintegros(uuid[]) from public, anon;
grant execute on function public.compras_datos_fiscales_reintegros(uuid[]) to authenticated;
notify pgrst, 'reload schema';
