create or replace function public.compras_contar_reintegros_gestion()
returns table (reintegros bigint, faltantes bigint)
language sql stable security invoker set search_path = ''
as $$
  select
    (select count(*) from public.reporte_reintegros_proveedores_compras(
      date '1900-01-01', (now() at time zone 'America/Caracas')::date
    ) r where r.estado = 'Pendiente'),
    (select count(*) from public.ordenes o
      where o.recibida_en is not null and coalesce(o.clase, 'producto') = 'producto'
        and not exists (select 1 from public.compras_faltantes_descartados d where d.orden_id = o.id)
        and exists (
          select 1 from jsonb_array_elements(coalesce(to_jsonb(o.items), '[]'::jsonb)) i
          where case when (i->>'cantidad_recibida') ~ '^[0-9]+([.][0-9]+)?$'
            and (i->>'cantidad') ~ '^[0-9]+([.][0-9]+)?$'
            then (i->>'cantidad_recibida')::numeric < (i->>'cantidad')::numeric else false end
        ))
$$;
revoke all on function public.compras_contar_reintegros_gestion() from public, anon;
grant execute on function public.compras_contar_reintegros_gestion() to authenticated;
notify pgrst, 'reload schema';
