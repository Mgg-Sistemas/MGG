begin;
alter table public.maquinaria_entregas_almacen drop constraint maquinaria_entregas_almacen_estado_check;
alter table public.maquinaria_entregas_almacen add constraint maquinaria_entregas_almacen_estado_check
  check (estado in ('pendiente', 'registrada', 'rechazada', 'aceptada'));
create or replace function public.entrega_mantenimiento_aceptar_sin_servicio(p_id uuid)
returns public.maquinaria_entregas_almacen
language plpgsql security definer set search_path = public as $$
declare
  v_entrega public.maquinaria_entregas_almacen;
begin
  if auth.uid() is null or not coalesce((public.is_admin() or public.puede_modulo('maquinaria', 'escritura')), false) then
    raise exception 'Se requiere permiso de escritura en Maquinaria.' using errcode = '42501';
  end if;
  update public.maquinaria_entregas_almacen
     set estado = 'aceptada', atendida_por = lower(auth.jwt()->>'email'),
         atendida_por_nombre = public.maq_entregas_nombre_actual(), atendida_en = now()
   where id = p_id and estado = 'pendiente'
   returning * into v_entrega;
  if not found then
    raise exception 'La entrega ya fue atendida o no existe.' using errcode = '23514';
  end if;
  return v_entrega;
end;
$$;
revoke all on function public.entrega_mantenimiento_aceptar_sin_servicio(uuid) from public, anon;
grant execute on function public.entrega_mantenimiento_aceptar_sin_servicio(uuid) to authenticated;
commit;
