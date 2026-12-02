begin;

create or replace function public.acopio_editar_movimiento_aliado(
  p_id uuid, p_aliado_id uuid, p_esperado timestamptz, p_cambios jsonb
)
returns public.acopio_aliado_movimientos
language plpgsql security invoker set search_path = public, pg_temp
as $$
declare
  anterior public.acopio_aliado_movimientos%rowtype;
  cambios public.acopio_aliado_movimientos%rowtype;
  rotulo text;
begin
  if not public.is_operativo() then
    raise exception 'Sin permiso para editar movimientos de aliados.' using errcode = '42501';
  end if;
  select * into anterior from public.acopio_aliado_movimientos
    where id = p_id and aliado_id = p_aliado_id for update;
  if not found then raise exception 'El movimiento ya no está disponible.'; end if;
  if anterior.updated_at is distinct from p_esperado then
    raise exception 'El movimiento cambió. Cierra el formulario y vuelve a abrirlo.';
  end if;
  if exists (select 1 from public.acopio_aliado_cierres c
    where c.aliado_id = anterior.aliado_id and c.periodo >= anterior.periodo) then
    raise exception 'Esta caja del aliado ya está cerrada.';
  end if;

  cambios := jsonb_populate_record(anterior, p_cambios);
  if cambios.fecha is null or (cambios.corte is not null and cambios.corte < 1)
    or exists (select 1 from unnest(array[cambios.usd_entregado, cambios.kg_cerrados, cambios.precio_usd_kg,
      cambios.kg_recibidos, cambios.gastos]) n where n is null or n < 0 or n::text in ('NaN','Infinity','-Infinity'))
    or greatest(cambios.usd_entregado, cambios.kg_cerrados, cambios.kg_recibidos, cambios.gastos) <= 0 then
    raise exception 'Revisa la fecha, el corte y los valores del movimiento.';
  end if;
  if (anterior.reflejo_casiterita or anterior.recepcion_mov_id is not null)
    and cambios.kg_recibidos is distinct from anterior.kg_recibidos then
    raise exception 'Los Kg de este movimiento ya se registraron en Inventario CASITERITA.';
  end if;

  if anterior.caja_mov_id is not null and
    (cambios.fecha, cambios.corte, cambios.usd_entregado) is distinct from
    (anterior.fecha, anterior.corte, anterior.usd_entregado) then
    select 'CIERRE' || coalesce(' ' || cambios.corte::text, '') || ' · ' || nombre into rotulo
      from public.acopio_aliados where id = anterior.aliado_id;
    update public.acopio_caja_movimientos
       set fecha = cambios.fecha, traslado = cambios.usd_entregado,
           descripcion = rotulo, clasif_valor = rotulo, updated_at = now()
     where id = anterior.caja_mov_id;
    if not found then raise exception 'No se pudo actualizar el traslado de caja asociado.'; end if;
  end if;

  update public.acopio_aliado_movimientos
     set fecha = cambios.fecha, corte = cambios.corte, descripcion = nullif(btrim(cambios.descripcion),''),
         usd_entregado = cambios.usd_entregado, kg_cerrados = cambios.kg_cerrados,
         precio_usd_kg = cambios.precio_usd_kg, kg_recibidos = cambios.kg_recibidos, gastos = cambios.gastos,
         tipo = case when cambios.usd_entregado > 0 or cambios.kg_cerrados > 0 then 'cierre' else 'abono' end,
         updated_at = now()
   where id = anterior.id returning * into anterior;
  if not found then raise exception 'No se pudo guardar el movimiento.'; end if;
  return anterior;
end;
$$;

revoke all on function public.acopio_editar_movimiento_aliado(uuid, uuid, timestamptz, jsonb) from public, anon;
grant execute on function public.acopio_editar_movimiento_aliado(uuid, uuid, timestamptz, jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;
