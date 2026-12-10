-- MGG · Delivery · recorridos y protección de evidencias
-- Versión: 1.1
-- Creado: 2026-12-10 (America/Caracas)
-- Aplicado: 2026-12-10 (America/Caracas), confirmado por el responsable.
-- Verificación recibida: toma_multiple, liberacion_por_rol, protege_evidencias,
-- protege_modalidad y cancelacion_atomica = true.
-- Consulta previa: delivery-recorridos-proteccion-2026-12-10-consulta.sql
-- Ejecutar el archivo COMPLETO, después de revisar la consulta previa.
-- Si una sentencia falla, la transacción completa se revierte. No continuar
-- ejecutando fragmentos; usar ROLLBACK si el editor mantiene la sesión abortada.
-- No borra fotos, pedidos ni historial. La interfaz se publica después de aplicar.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

alter table public.delivery_pedidos add column if not exists evidencia_registrada_en timestamptz;
update public.delivery_pedidos set evidencia_registrada_en = coalesce(entregado_en, updated_at, now())
where evidencia_registrada_en is null and (estado = 'entregado'
  or jsonb_array_length(fotos_recibo) > 0 or jsonb_array_length(fotos_entrega) > 0
  or jsonb_array_length(fotos_factura) > 0
  or exists(select 1 from jsonb_array_elements(historial) h where h->>'evento' in ('fotos_factura','entregado')));

-- No usar is_admin(): algunas instalaciones incluyen excepciones por correo.
create or replace function public.delivery_admin_por_rol() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.usuarios where id = auth.uid()
    and lower(role) in ('admin','administrador') and estado = 'activo');
$$;
revoke all on function public.delivery_admin_por_rol() from public, anon;
grant execute on function public.delivery_admin_por_rol() to authenticated;

create table if not exists public.delivery_liberaciones_admin (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references public.delivery_pedidos(id),
  actor_id uuid not null,
  motivo text not null check(length(btrim(motivo)) >= 5),
  estado_anterior text not null,
  creada_en timestamptz not null default now(),
  usada boolean not null default false
);
alter table public.delivery_liberaciones_admin enable row level security;
revoke all on public.delivery_liberaciones_admin from anon, authenticated;
grant select on public.delivery_liberaciones_admin to authenticated;
drop policy if exists delivery_liberaciones_admin_lectura on public.delivery_liberaciones_admin;
create policy delivery_liberaciones_admin_lectura on public.delivery_liberaciones_admin
for select to authenticated using (public.delivery_admin_por_rol());

create or replace function public.delivery_proteger_evidencia() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_autorizacion uuid; v_nueva boolean;
begin
  if tg_op = 'DELETE' then
    raise exception 'Los pedidos de Delivery se conservan para trazabilidad.' using errcode = '23514';
  end if;
  v_nueva := jsonb_array_length(new.fotos_recibo) > 0 or jsonb_array_length(new.fotos_factura) > 0
    or jsonb_array_length(new.fotos_entrega) > 0 or new.estado = 'entregado';
  if tg_op = 'UPDATE' then
    new.evidencia_registrada_en := old.evidencia_registrada_en;
    if old.evidencia_registrada_en is not null and (new.flota is distinct from old.flota or new.repartidor_id is distinct from old.repartidor_id) then
      raise exception 'Este pedido tiene evidencias registradas y no se puede reasignar.' using errcode = '23514';
    end if;
    if old.estado = 'cancelado' and (new.fotos_recibo is distinct from old.fotos_recibo
      or new.fotos_factura is distinct from old.fotos_factura or new.fotos_entrega is distinct from old.fotos_entrega
      or new.estado <> 'cancelado') then
      raise exception 'El pedido ya no está en curso. Actualiza la pantalla.' using errcode = '23514';
    end if;
  else
    new.evidencia_registrada_en := null;
  end if;
  if v_nueva then new.evidencia_registrada_en := coalesce(new.evidencia_registrada_en, now()); end if;
  if tg_op = 'UPDATE' and new.estado = 'cancelado' and old.estado <> 'cancelado'
    and (new.evidencia_registrada_en is not null or old.estado = 'entregado') then
    if public.delivery_admin_por_rol() then
      select id into v_autorizacion from public.delivery_liberaciones_admin
      where pedido_id = old.id and actor_id = auth.uid() and not usada for update;
    end if;
    if v_autorizacion is null then
      raise exception 'Este pedido tiene evidencias registradas y no se puede cancelar.' using errcode = '23514';
    end if;
    update public.delivery_liberaciones_admin set usada = true where id = v_autorizacion;
  end if;
  return new;
end $$;
drop trigger if exists delivery_proteger_evidencia on public.delivery_pedidos;
create trigger delivery_proteger_evidencia before insert or update or delete on public.delivery_pedidos
for each row execute function public.delivery_proteger_evidencia();

create or replace function public.delivery_liberar_admin(p_pedido_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.delivery_pedidos;
begin
  if not public.delivery_admin_por_rol() then
    raise exception 'Operación no permitida.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_motivo,''))) < 5 then raise exception 'Indica el motivo de la liberación.'; end if;
  select * into d from public.delivery_pedidos where id = p_pedido_id for update;
  if d.id is null or d.estado = 'cancelado' then raise exception 'El pedido ya no está disponible para esta operación.'; end if;
  insert into public.delivery_liberaciones_admin(pedido_id,actor_id,motivo,estado_anterior)
  values(d.id,auth.uid(),btrim(p_motivo),d.estado);
  update public.delivery_pedidos set estado = 'cancelado', cancelado_en = now(),
    motivo_cancel = 'Pedido retirado del recorrido', detalle_cancel = null, updated_at = now(),
    historial = historial || jsonb_build_array(jsonb_build_object('at',now(),'evento','cancelado',
      'motivo','Pedido retirado del recorrido')) where id = d.id;
  -- El detalle y el rol del autorizante quedan en auditoría privada, no en el chat compartido.
  update public.delivery_liberaciones_admin set usada = true where pedido_id = d.id and not usada;
end $$;
revoke all on function public.delivery_liberar_admin(uuid,text) from public, anon;
grant execute on function public.delivery_liberar_admin(uuid,text) to authenticated;

-- Cambio de transporte atómico con la liberación de los pedidos sin evidencia.
create or replace function public.delivery_proteger_modalidad() returns trigger
language plpgsql security definer set search_path = '' as $$
declare d public.delivery_pedidos;
begin
  if new.entrega_modalidad is not distinct from old.entrega_modalidad then return new; end if;
  for d in select * from public.delivery_pedidos where orden_id = old.id and estado <> 'cancelado' order by id for update loop
    if d.evidencia_registrada_en is not null or d.estado = 'entregado' then
      raise exception 'No se puede cambiar el transporte: el pedido tiene evidencias registradas.' using errcode = '23514';
    end if;
    -- El historial de Delivery también actualiza la orden. Cancelar DESPUÉS
    -- de guardar la modalidad evita modificar la misma fila desde su BEFORE.
    if tg_when = 'AFTER' then
      update public.delivery_pedidos set estado = 'cancelado', cancelado_en = now(), updated_at = now(),
        motivo_cancel = 'Cambio de modalidad de entrega',
        historial = historial || jsonb_build_array(jsonb_build_object('at',now(),'evento','cancelado','actor',auth.uid(),
          'motivo','Cambio de modalidad de entrega')) where id = d.id;
    end if;
  end loop;
  return new;
end $$;
drop trigger if exists delivery_proteger_modalidad on public.ordenes;
create trigger delivery_proteger_modalidad before update of entrega_modalidad on public.ordenes
for each row execute function public.delivery_proteger_modalidad();
drop trigger if exists delivery_cancelar_por_modalidad on public.ordenes;
create trigger delivery_cancelar_por_modalidad after update of entrega_modalidad on public.ordenes
for each row execute function public.delivery_proteger_modalidad();

-- Una sola transacción: si una orden ya no está disponible no se toma ninguna.
create or replace function public.delivery_tomar_recorrido(p_pedidos jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare x jsonb; d public.delivery_pedidos; v_ids uuid[] := '{}'; v_vehiculo uuid; v_flota text;
begin
  if auth.uid() is null then raise exception 'Operación no permitida.' using errcode = '42501'; end if;
  if p_pedidos is null or jsonb_typeof(p_pedidos) <> 'array' or jsonb_array_length(p_pedidos) not between 1 and 30 then
    raise exception 'Selecciona entre 1 y 30 pedidos.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
  for x in select value from jsonb_array_elements(p_pedidos) order by value->>'orden_id', value->>'tipo' loop
    perform 1 from public.ordenes where id = (x->>'orden_id')::uuid for update;
    if x->>'tipo' not in ('oc','retiro_almacen') or x->>'tipo' is null then raise exception 'Tipo de pedido inválido.'; end if;
    select * into d from public.delivery_pedidos where orden_id = (x->>'orden_id')::uuid
      and tipo = x->>'tipo' and estado <> 'cancelado' for update;
    if nullif(x->>'pedido_id','') is not null and (d.id is null or d.id <> (x->>'pedido_id')::uuid) then
      raise exception 'Un pedido fue retirado del recorrido. Actualiza la selección.';
    end if;
    if d.id is not null then
      if d.repartidor_id <> auth.uid() or d.estado not in ('aceptado','en_ruta') then
        raise exception 'Un pedido ya no está disponible. Actualiza la selección.';
      end if;
    else
      select * into d from public.delivery_tomar((x->>'orden_id')::uuid,x->>'tipo');
    end if;
    if not public.flota_puede(d.flota,'escritura') then raise exception 'Operación no permitida.' using errcode = '42501'; end if;
    if v_flota is not null and v_flota <> d.flota then raise exception 'Los pedidos deben pertenecer a la misma flota.'; end if;
    v_flota := d.flota;
    v_ids := array_append(v_ids,d.id);
  end loop;
  select vehiculo_id into v_vehiculo from public.delivery_pedidos where repartidor_id = auth.uid()
    and flota = v_flota and estado in ('aceptado','en_ruta') and vehiculo_id is not null order by aceptado_en limit 1;
  if v_vehiculo is not null then
    perform public.delivery_cambiar_vehiculo(v_ids[1],v_vehiculo);
  end if;
end $$;
revoke all on function public.delivery_tomar_recorrido(jsonb) from public, anon;
grant execute on function public.delivery_tomar_recorrido(jsonb) to authenticated;

-- El vehículo transporta el recorrido del conductor, no una sola OC.
create or replace function public.delivery_cambiar_vehiculo(p_pedido_id uuid, p_vehiculo_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare d public.delivery_pedidos; v public.delivery_vehiculos;
begin
  select * into d from public.delivery_pedidos where id = p_pedido_id;
  if d.id is null or d.estado not in ('aceptado','en_ruta') then raise exception 'El pedido ya no está en curso.'; end if;
  if not public.flota_puede(d.flota,'escritura') or (d.repartidor_id <> auth.uid()
    and not public.delivery_admin_por_rol() and not public.puede_modulo(d.flota,'full')) then
    raise exception 'Operación no permitida.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(d.repartidor_id::text,0));
  perform 1 from public.delivery_pedidos where repartidor_id = d.repartidor_id and flota = d.flota
    and estado in ('aceptado','en_ruta') order by id for update;
  if not exists(select 1 from public.delivery_pedidos where id=p_pedido_id and estado in ('aceptado','en_ruta')) then
    raise exception 'El pedido ya no está en curso.';
  end if;
  select * into v from public.delivery_vehiculos where id = p_vehiculo_id for update;
  if v.id is null or not v.activo or v.flota <> d.flota or v.estado not in ('disponible','en_ruta') then
    raise exception 'El vehículo no está disponible.';
  end if;
  if exists(select 1 from public.delivery_pedidos where vehiculo_id = v.id and estado in ('aceptado','en_ruta')
    and (repartidor_id <> d.repartidor_id or flota <> d.flota)) then
    raise exception 'El vehículo está en otro recorrido.';
  end if;
  update public.delivery_pedidos set vehiculo_id = v.id, updated_at = now()
    where repartidor_id = d.repartidor_id and flota = d.flota and estado in ('aceptado','en_ruta');
  update public.delivery_vehiculos set estado = 'en_ruta', updated_at = now() where id = v.id;
  return v.id;
end $$;
revoke all on function public.delivery_cambiar_vehiculo(uuid,uuid) from public, anon;
grant execute on function public.delivery_cambiar_vehiculo(uuid,uuid) to authenticated;

notify pgrst, 'reload schema';

-- Verificación de instalación (solo lectura).
select 'delivery-recorridos-proteccion-2026-12-10 v1.1' as version,
  to_regprocedure('public.delivery_tomar_recorrido(jsonb)') is not null as toma_multiple,
  to_regprocedure('public.delivery_liberar_admin(uuid,text)') is not null as liberacion_por_rol,
  exists(select 1 from pg_trigger where tgname = 'delivery_proteger_evidencia' and not tgisinternal) as protege_evidencias,
  exists(select 1 from pg_trigger where tgname = 'delivery_proteger_modalidad' and not tgisinternal) as protege_modalidad,
  exists(select 1 from pg_trigger where tgname = 'delivery_cancelar_por_modalidad' and not tgisinternal) as cancelacion_atomica;
commit;
