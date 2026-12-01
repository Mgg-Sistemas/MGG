-- ============================================================
-- Módulo: acopio
-- Archivo: acopio-caja-cerrada-agregar-2026-12-01.sql
-- Estado: APLICADO EN PRODUCCIÓN
-- ------------------------------------------------------------
-- MGG · Agregar un movimiento a una caja CERRADA de los centros de costo,
-- con motivo obligatorio (01-12-2026).
--
-- Complementa `acopio-caja-cerrada-edicion-2026-11-11.sql`:
--  · RPC `acopio_caja_cerrada_agregar(p_caja_id, p_mov, p_motivo)`:
--    inserta un movimiento nuevo dentro de una caja cerrada cuando el usuario
--    tiene permiso de escritura en Acopio y especifica un motivo (>= 5 letras).
--    Recalcula el saldo final ($), guarda el registro en `acopio_cajas.ediciones`
--    con accion = 'agregar' y propaga la diferencia a «SALDO INICIAL · viene del
--    cierre …» de las cajas siguientes.
-- ============================================================

create or replace function public.acopio_caja_cerrada_agregar(
  p_caja_id uuid, p_mov jsonb, p_motivo text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_caja public.acopio_cajas;
  v_sig public.acopio_cajas;
  v_nuevo public.acopio_caja_movimientos;
  v_actor text; v_actor_name text;
  v_saldo_antes numeric; v_saldo_desp numeric; v_delta numeric;
  v_orden int;
  v_fecha date;
  v_arrastres jsonb := '[]'::jsonb;
  v_guard int := 0;
begin
  if not public.puede_modulo('acopio', 'escritura') then
    raise exception 'No tienes permiso de escritura en Acopio / Centros de costo.';
  end if;
  if length(trim(coalesce(p_motivo, ''))) < 5 then
    raise exception 'Indica el motivo por el que se edita la caja cerrada (mínimo 5 letras).';
  end if;

  select * into v_caja from public.acopio_cajas where id = p_caja_id for update;
  if not found then raise exception 'La caja no existe.'; end if;
  if v_caja.estado is distinct from 'cerrada' then
    raise exception 'La caja no está cerrada: agrega el movimiento desde la vista normal.';
  end if;

  v_fecha := nullif(trim(coalesce(p_mov->>'fecha', '')), '')::date;
  if v_fecha is null then
    raise exception 'Indica la fecha del movimiento.';
  end if;

  select u.email, coalesce(nullif(trim(u.nombre), ''), u.email) into v_actor, v_actor_name
    from public.usuarios u where u.id = auth.uid();
  v_saldo_antes := public.acopio_caja_saldo_usd(v_caja.id);

  select coalesce(max(orden), 0) + 1 into v_orden
    from public.acopio_caja_movimientos where caja_id = v_caja.id;

  perform set_config('mgg.caja_cerrada_ok', '1', true);

  insert into public.acopio_caja_movimientos (
    caja_id, fecha, descripcion,
    usd_entregado, kg_cerrados, facturados, gastos, nominas, traslado,
    compra_material, compra_material_kg, compra_material_tasa, kg_recibidos,
    clasif_grupo, clasif_valor, costo_clasificacion, costo_subclasificacion, vehiculo,
    orden, created_by, actor_name
  ) values (
    v_caja.id,
    v_fecha,
    nullif(trim(coalesce(p_mov->>'descripcion', '')), ''),
    coalesce(nullif(p_mov->>'usd_entregado', '')::numeric, 0),
    coalesce(nullif(p_mov->>'kg_cerrados', '')::numeric, 0),
    coalesce(nullif(p_mov->>'facturados', '')::numeric, 0),
    coalesce(nullif(p_mov->>'gastos', '')::numeric, 0),
    coalesce(nullif(p_mov->>'nominas', '')::numeric, 0),
    coalesce(nullif(p_mov->>'traslado', '')::numeric, 0),
    coalesce(nullif(p_mov->>'compra_material', '')::numeric, 0),
    coalesce(nullif(p_mov->>'compra_material_kg', '')::numeric, 0),
    coalesce(nullif(p_mov->>'compra_material_tasa', '')::numeric, 0),
    coalesce(nullif(p_mov->>'kg_recibidos', '')::numeric, 0),
    nullif(trim(coalesce(p_mov->>'clasif_grupo', '')), ''),
    nullif(trim(coalesce(p_mov->>'clasif_valor', '')), ''),
    nullif(trim(coalesce(p_mov->>'costo_clasificacion', '')), ''),
    nullif(trim(coalesce(p_mov->>'costo_subclasificacion', '')), ''),
    nullif(trim(coalesce(p_mov->>'vehiculo', '')), ''),
    v_orden,
    coalesce(v_actor, 'sistema'),
    v_actor_name
  ) returning * into v_nuevo;

  v_saldo_desp := public.acopio_caja_saldo_usd(v_caja.id);
  v_delta := round(v_saldo_desp - v_saldo_antes, 2);

  update public.acopio_cajas set
    saldo_final = case when v_delta <> 0 then round(coalesce(saldo_final, v_saldo_antes) + v_delta, 2) else saldo_final end,
    ediciones = coalesce(ediciones, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
      'at', now(), 'actor', v_actor, 'actor_name', v_actor_name, 'motivo', trim(p_motivo),
      'accion', 'agregar', 'mov_id', v_nuevo.id, 'descripcion', v_nuevo.descripcion,
      'antes', null, 'despues', to_jsonb(v_nuevo),
      'saldo_antes', v_saldo_antes, 'saldo_despues', v_saldo_desp)),
    updated_at = now()
  where id = v_caja.id;

  -- El saldo en $ arrastrado a la caja siguiente se corrige por la diferencia.
  while v_delta <> 0 and v_guard < 50 loop
    v_guard := v_guard + 1;
    select * into v_sig from public.acopio_cajas c
     where c.centro_nombre is not distinct from v_caja.centro_nombre and c.id <> v_caja.id
       and exists (select 1 from public.acopio_caja_movimientos m
                    where m.caja_id = c.id and m.descripcion = 'SALDO INICIAL · viene del cierre ' || v_caja.numero)
     limit 1;
    exit when not found;
    update public.acopio_caja_movimientos
       set usd_entregado = round(coalesce(usd_entregado, 0) + v_delta, 2), updated_at = now()
     where caja_id = v_sig.id and descripcion = 'SALDO INICIAL · viene del cierre ' || v_caja.numero;
    v_arrastres := v_arrastres || jsonb_build_array(jsonb_build_object('caja', v_sig.numero, 'delta', v_delta));
    if v_sig.estado = 'cerrada' then
      update public.acopio_cajas set saldo_final = round(coalesce(saldo_final, 0) + v_delta, 2),
        ediciones = coalesce(ediciones, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
          'at', now(), 'actor', v_actor, 'actor_name', v_actor_name,
          'motivo', 'Arrastre por edición de la caja ' || v_caja.numero || ': ' || trim(p_motivo),
          'accion', 'arrastre', 'delta', v_delta)),
        updated_at = now()
      where id = v_sig.id;
      v_caja := v_sig;   -- sigue la cadena
    else
      exit;
    end if;
  end loop;

  return jsonb_build_object(
    'mov_id', v_nuevo.id,
    'saldo_antes', v_saldo_antes,
    'saldo_despues', v_saldo_desp,
    'delta', v_delta,
    'arrastres', v_arrastres
  );
end $$;

revoke all on function public.acopio_caja_cerrada_agregar(uuid, jsonb, text) from public, anon;
grant execute on function public.acopio_caja_cerrada_agregar(uuid, jsonb, text) to authenticated;

select 'ok' as listo;
