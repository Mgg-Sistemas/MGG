-- ============================================================
-- Módulo: delivery
-- Archivo: delivery-vehiculos-2026-12-09.sql
-- Estatus: aplicado (valores: pendiente | aplicado)
-- Creado: 2026-12-09
-- Ejecutado: 2026-12-09 11:53:24 (VE)
-- ------------------------------------------------------------
-- MGG · Delivery · catálogo propio de vehículos (09-12-2026)
--
-- Pedido de la administradora:
--   · Delivery deja de depender de Choferes y lleva su propio catálogo de
--     vehículos, tipos y grupos (flotas organizativas opcionales).
--   · El pedido muestra «Vehículo actual» y solo se puede cambiar a un
--     vehículo disponible (sin otro pedido en curso).
--   · Cada vehículo puede tener icono y color propios para el mapa.
--   · El kilometraje / combustible se registra en Delivery, aparte de
--     Maquinaria y Combustible.
--   · El chat por pedido conserva mensajes y eventos en orden cronológico
--     (tipo 'mensaje' | 'evento') al cancelar, retomar o reasignar.
--
-- Seguridad transaccional e idempotencia:
--   · Todo el script corre dentro de BEGIN ... COMMIT: si cualquier paso
--     falla, PostgreSQL revierte todo sin dañar la base ni los datos.
--   · Verifica qué existe previamente en la base (delivery_pedidos,
--     orden_mensajes, delivery_puede, flota_puede, supabase_realtime).
--   · No borra, trunca ni sobreescribe filas existentes.
--   · Maquinaria es fuente OPCIONAL de solo lectura (maquinaria_equipo_id).
-- ============================================================

begin;

-- Verificación previa de dependencias base de Delivery
do $$
begin
  if to_regclass('public.delivery_pedidos') is null then
    raise exception 'Falta la tabla public.delivery_pedidos. Aplica primero delivery-2026-10-30.sql.';
  end if;
  if to_regprocedure('public.delivery_puede(text)') is null then
    raise exception 'Falta la función public.delivery_puede(text). Aplica primero delivery-2026-10-30.sql.';
  end if;
  if to_regprocedure('public.flota_puede(text,text)') is null then
    raise exception 'Falta la función public.flota_puede(text,text). Aplica primero delivery-carga-pesada-2026-11-04.sql.';
  end if;
end $$;

-- ────────────────────────────────────────────────────────────
-- 0 · Helper de permisos (Delivery + Carga pesada)
-- ────────────────────────────────────────────────────────────
create or replace function public.delivery_vehiculos_puede(p_nivel text default 'lectura')
returns boolean
language sql stable security definer set search_path = '' as $$
  select public.delivery_puede(p_nivel) or public.flota_puede('carga_pesada', p_nivel);
$$;
revoke all on function public.delivery_vehiculos_puede(text) from public, anon;
grant execute on function public.delivery_vehiculos_puede(text) to authenticated;

-- ────────────────────────────────────────────────────────────
-- 1 · Tipos de vehículo (configurables, sin tocar código)
-- ────────────────────────────────────────────────────────────
create table if not exists public.delivery_tipos_vehiculo (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  icono text not null default '🚚',
  orden integer not null default 0,
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists delivery_tipos_vehiculo_nombre_uq
  on public.delivery_tipos_vehiculo (lower(btrim(nombre)));

-- Tipos iniciales sugeridos (idempotente; sin constructor VALUES en FROM para compatibilidad de dialecto).
insert into public.delivery_tipos_vehiculo (nombre, icono, orden)
select 'Moto', '🏍', 10
where not exists (select 1 from public.delivery_tipos_vehiculo t where lower(btrim(t.nombre)) = 'moto');

insert into public.delivery_tipos_vehiculo (nombre, icono, orden)
select 'Moto-carga', '🏍', 20
where not exists (select 1 from public.delivery_tipos_vehiculo t where lower(btrim(t.nombre)) = 'moto-carga');

insert into public.delivery_tipos_vehiculo (nombre, icono, orden)
select 'Camioneta', '🛻', 30
where not exists (select 1 from public.delivery_tipos_vehiculo t where lower(btrim(t.nombre)) = 'camioneta');

insert into public.delivery_tipos_vehiculo (nombre, icono, orden)
select 'Camión', '🚚', 40
where not exists (select 1 from public.delivery_tipos_vehiculo t where lower(btrim(t.nombre)) = 'camión');

insert into public.delivery_tipos_vehiculo (nombre, icono, orden)
select 'Furgón', '🚐', 50
where not exists (select 1 from public.delivery_tipos_vehiculo t where lower(btrim(t.nombre)) = 'furgón');

insert into public.delivery_tipos_vehiculo (nombre, icono, orden)
select 'Otro', '🚗', 90
where not exists (select 1 from public.delivery_tipos_vehiculo t where lower(btrim(t.nombre)) = 'otro');

-- ────────────────────────────────────────────────────────────
-- 2 · Grupos / flotas organizativas (opcionales)
-- ────────────────────────────────────────────────────────────
create table if not exists public.delivery_grupos (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  color text not null default '#38bdf8',
  descripcion text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists delivery_grupos_nombre_uq
  on public.delivery_grupos (lower(btrim(nombre)));

-- ────────────────────────────────────────────────────────────
-- 3 · Vehículos de Delivery
-- ────────────────────────────────────────────────────────────
create table if not exists public.delivery_vehiculos (
  id uuid primary key default gen_random_uuid(),
  -- Flota operativa del sistema (no confundir con los grupos organizativos).
  flota text not null default 'delivery' check (flota in ('delivery', 'carga_pesada')),
  tipo_id uuid references public.delivery_tipos_vehiculo(id) on delete set null,
  grupo_id uuid references public.delivery_grupos(id) on delete set null,
  placa text,
  marca text,
  modelo text,
  capacidad text,
  icono text,
  color text,
  etiqueta_mapa text,
  conductor_habitual_email text,
  estado text not null default 'disponible'
    check (estado in ('disponible', 'en_ruta', 'taller', 'inactivo')),
  notas text,
  origen text not null default 'delivery' check (origen in ('delivery', 'maquinaria')),
  maquinaria_equipo_id uuid,
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists delivery_vehiculos_flota_idx on public.delivery_vehiculos (flota, estado);
create index if not exists delivery_vehiculos_grupo_idx on public.delivery_vehiculos (grupo_id);
create unique index if not exists delivery_vehiculos_placa_uq
  on public.delivery_vehiculos (flota, upper(btrim(placa)))
  where placa is not null and btrim(placa) <> '' and activo;

-- ────────────────────────────────────────────────────────────
-- 4 · Pedido: vehículo actual + tipo requerido
-- ────────────────────────────────────────────────────────────
alter table public.delivery_pedidos
  add column if not exists vehiculo_id uuid references public.delivery_vehiculos(id) on delete set null;
alter table public.delivery_pedidos
  add column if not exists tipo_vehiculo_id uuid references public.delivery_tipos_vehiculo(id) on delete set null;

create index if not exists delivery_pedidos_vehiculo_idx
  on public.delivery_pedidos (vehiculo_id) where estado in ('aceptado', 'en_ruta');

-- ────────────────────────────────────────────────────────────
-- 5 · Kilometraje / combustible (registro propio de Delivery)
-- ────────────────────────────────────────────────────────────
create table if not exists public.delivery_vehiculo_registros (
  id uuid primary key default gen_random_uuid(),
  vehiculo_id uuid not null references public.delivery_vehiculos(id) on delete cascade,
  pedido_id uuid references public.delivery_pedidos(id) on delete set null,
  odometro numeric,
  litros numeric,
  monto numeric,
  moneda text not null default 'USD',
  nota text,
  registrado_por uuid,
  registrado_por_email text,
  created_at timestamptz not null default now()
);
create index if not exists delivery_vehiculo_registros_vehiculo_idx
  on public.delivery_vehiculo_registros (vehiculo_id, created_at desc);

-- ────────────────────────────────────────────────────────────
-- 6 · Chat: eventos dentro del mismo hilo de la orden
-- ────────────────────────────────────────────────────────────
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'orden_mensajes') then
    alter table public.orden_mensajes add column if not exists tipo text not null default 'mensaje';
    alter table public.orden_mensajes add column if not exists evento text;
    alter table public.orden_mensajes add column if not exists meta jsonb;
  end if;
end $$;

-- ────────────────────────────────────────────────────────────
-- 7 · RLS: lectura para Delivery/Carga pesada; escritura por funciones
-- ────────────────────────────────────────────────────────────
alter table public.delivery_tipos_vehiculo enable row level security;
alter table public.delivery_grupos enable row level security;
alter table public.delivery_vehiculos enable row level security;
alter table public.delivery_vehiculo_registros enable row level security;

revoke all on public.delivery_tipos_vehiculo from anon;
revoke all on public.delivery_grupos from anon;
revoke all on public.delivery_vehiculos from anon;
revoke all on public.delivery_vehiculo_registros from anon;

drop policy if exists "delivery_tipos_vehiculo read" on public.delivery_tipos_vehiculo;
create policy "delivery_tipos_vehiculo read" on public.delivery_tipos_vehiculo
  for select to authenticated using ((select public.delivery_vehiculos_puede('lectura')));

drop policy if exists "delivery_grupos read" on public.delivery_grupos;
create policy "delivery_grupos read" on public.delivery_grupos
  for select to authenticated using ((select public.delivery_vehiculos_puede('lectura')));

drop policy if exists "delivery_vehiculos read" on public.delivery_vehiculos;
create policy "delivery_vehiculos read" on public.delivery_vehiculos
  for select to authenticated using ((select public.delivery_vehiculos_puede('lectura')));

drop policy if exists "delivery_vehiculo_registros read" on public.delivery_vehiculo_registros;
create policy "delivery_vehiculo_registros read" on public.delivery_vehiculo_registros
  for select to authenticated using ((select public.delivery_vehiculos_puede('lectura')));

-- ────────────────────────────────────────────────────────────
-- 8 · Listado / catálogo (con en_viaje calculado en la base)
-- ────────────────────────────────────────────────────────────
create or replace function public.delivery_vehiculos_listado(p_flota text default null)
returns table (
  id uuid, flota text, tipo_id uuid, tipo_nombre text, tipo_icono text,
  grupo_id uuid, grupo_nombre text, grupo_color text,
  placa text, marca text, modelo text, capacidad text,
  icono text, color text, etiqueta_mapa text,
  conductor_habitual_email text, estado text, notas text,
  origen text, maquinaria_equipo_id uuid, activo boolean, en_viaje boolean
)
language sql stable security definer set search_path = '' as $$
  select v.id, v.flota, v.tipo_id, t.nombre, t.icono,
         v.grupo_id, g.nombre, g.color,
         v.placa, v.marca, v.modelo, v.capacidad,
         coalesce(nullif(btrim(v.icono), ''), t.icono) as icono,
         v.color, v.etiqueta_mapa,
         v.conductor_habitual_email, v.estado, v.notas,
         v.origen, v.maquinaria_equipo_id, v.activo,
         exists (
           select 1 from public.delivery_pedidos d
            where d.vehiculo_id = v.id and d.estado in ('aceptado', 'en_ruta')
         ) as en_viaje
    from public.delivery_vehiculos v
    left join public.delivery_tipos_vehiculo t on t.id = v.tipo_id
    left join public.delivery_grupos g on g.id = v.grupo_id
   where public.delivery_vehiculos_puede('lectura')
     and (p_flota is null or btrim(p_flota) = '' or v.flota = (case when p_flota = 'carga_pesada' then 'carga_pesada' else 'delivery' end))
   order by (v.activo is false), coalesce(g.nombre, ''), coalesce(nullif(btrim(v.etiqueta_mapa), ''), nullif(btrim(v.placa), ''), coalesce(t.nombre, 'Vehículo'));
$$;
revoke all on function public.delivery_vehiculos_listado(text) from public, anon;
grant execute on function public.delivery_vehiculos_listado(text) to authenticated;

-- Vehículo actual de una lista de pedidos (para no reescribir delivery_pedidos_listado).
create or replace function public.delivery_vehiculo_de_pedidos(p_pedido_ids uuid[])
returns table (
  pedido_id uuid, vehiculo_id uuid, vehiculo_etiqueta text, vehiculo_placa text,
  vehiculo_icono text, vehiculo_color text, tipo_vehiculo_nombre text,
  tipo_requerido_id uuid, tipo_requerido_nombre text
)
language sql stable security definer set search_path = '' as $$
  select d.id, d.vehiculo_id,
         coalesce(nullif(btrim(v.etiqueta_mapa), ''), nullif(btrim(v.placa), ''), nullif(btrim(v.modelo), ''), 'Vehículo'),
         v.placa,
         coalesce(nullif(btrim(v.icono), ''), t.icono),
         v.color,
         t.nombre,
         d.tipo_vehiculo_id,
         tr.nombre
    from public.delivery_pedidos d
    left join public.delivery_vehiculos v on v.id = d.vehiculo_id
    left join public.delivery_tipos_vehiculo t on t.id = v.tipo_id
    left join public.delivery_tipos_vehiculo tr on tr.id = d.tipo_vehiculo_id
   where public.delivery_vehiculos_puede('lectura')
     and d.id = any(p_pedido_ids);
$$;
revoke all on function public.delivery_vehiculo_de_pedidos(uuid[]) from public, anon;
grant execute on function public.delivery_vehiculo_de_pedidos(uuid[]) to authenticated;

-- ────────────────────────────────────────────────────────────
-- 9 · Cambiar el vehículo actual (solo a uno disponible)
-- ────────────────────────────────────────────────────────────
create or replace function public.delivery_cambiar_vehiculo(p_pedido_id uuid, p_vehiculo_id uuid)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_ped public.delivery_pedidos; v_veh public.delivery_vehiculos; v_ocupado boolean;
begin
  if not public.delivery_vehiculos_puede('escritura') then
    raise exception 'No tienes permiso de escritura en Delivery.' using errcode = '42501';
  end if;

  select * into v_ped from public.delivery_pedidos where id = p_pedido_id for update;
  if v_ped.id is null then
    raise exception 'No se encontró el pedido.' using errcode = '23503';
  end if;
  if v_ped.estado not in ('aceptado', 'en_ruta') then
    raise exception 'Solo se cambia el vehículo de un pedido en curso.' using errcode = '23514';
  end if;

  select * into v_veh from public.delivery_vehiculos where id = p_vehiculo_id for update;
  if v_veh.id is null or not v_veh.activo then
    raise exception 'El vehículo no existe o está inactivo.' using errcode = '23503';
  end if;
  if v_veh.flota <> v_ped.flota then
    raise exception 'El vehículo es de otra flota.' using errcode = '23514';
  end if;
  if v_veh.estado <> 'disponible' then
    raise exception 'El vehículo no está disponible (%).', v_veh.estado using errcode = '23514';
  end if;
  if v_veh.id = v_ped.vehiculo_id then
    return v_veh.id;
  end if;

  select exists (
    select 1 from public.delivery_pedidos d
     where d.vehiculo_id = v_veh.id and d.estado in ('aceptado', 'en_ruta') and d.id <> v_ped.id
  ) into v_ocupado;
  if v_ocupado then
    raise exception 'El vehículo está en viaje con otro pedido.' using errcode = '23505';
  end if;

  -- Libera el vehículo anterior si ya no tiene otro pedido activo.
  if v_ped.vehiculo_id is not null then
    update public.delivery_vehiculos
       set estado = 'disponible', updated_at = now()
     where id = v_ped.vehiculo_id
       and not exists (
         select 1 from public.delivery_pedidos d
          where d.vehiculo_id = v_ped.vehiculo_id and d.estado in ('aceptado', 'en_ruta') and d.id <> v_ped.id
       );
  end if;

  update public.delivery_vehiculos
     set estado = 'en_ruta', updated_at = now()
   where id = v_veh.id;

  update public.delivery_pedidos
     set vehiculo_id = v_veh.id, updated_at = now()
   where id = v_ped.id;

  return v_veh.id;
end $$;
revoke all on function public.delivery_cambiar_vehiculo(uuid, uuid) from public, anon;
grant execute on function public.delivery_cambiar_vehiculo(uuid, uuid) to authenticated;

-- Pedido: tipo de vehículo requerido (aviso, nunca bloqueo).
create or replace function public.delivery_pedido_tipo_vehiculo(p_pedido_id uuid, p_tipo_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.delivery_vehiculos_puede('escritura') then
    raise exception 'No tienes permiso de escritura en Delivery.' using errcode = '42501';
  end if;
  update public.delivery_pedidos set tipo_vehiculo_id = p_tipo_id, updated_at = now() where id = p_pedido_id;
end $$;
revoke all on function public.delivery_pedido_tipo_vehiculo(uuid, uuid) from public, anon;
grant execute on function public.delivery_pedido_tipo_vehiculo(uuid, uuid) to authenticated;

-- ────────────────────────────────────────────────────────────
-- 10 · Administración: tipos, grupos y vehículos
-- ────────────────────────────────────────────────────────────
create or replace function public.delivery_tipo_guardar(
  p_id uuid default null, p_nombre text default null, p_icono text default '🚚',
  p_orden integer default 0, p_activo boolean default true
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.delivery_vehiculos_puede('escritura') then
    raise exception 'No tienes permiso de escritura en Delivery.' using errcode = '42501';
  end if;
  if nullif(btrim(p_nombre), '') is null then
    raise exception 'El nombre del tipo es obligatorio.' using errcode = '23514';
  end if;
  if p_id is null then
    insert into public.delivery_tipos_vehiculo (nombre, icono, orden, activo)
    values (btrim(p_nombre), coalesce(nullif(btrim(p_icono), ''), '🚚'), coalesce(p_orden, 0), coalesce(p_activo, true))
    returning id into v_id;
  else
    update public.delivery_tipos_vehiculo
       set nombre = btrim(p_nombre), icono = coalesce(nullif(btrim(p_icono), ''), icono),
           orden = coalesce(p_orden, orden), activo = coalesce(p_activo, activo), updated_at = now()
     where id = p_id returning id into v_id;
  end if;
  return v_id;
end $$;
revoke all on function public.delivery_tipo_guardar(uuid, text, text, integer, boolean) from public, anon;
grant execute on function public.delivery_tipo_guardar(uuid, text, text, integer, boolean) to authenticated;

create or replace function public.delivery_tipo_eliminar(p_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.delivery_vehiculos_puede('escritura') then
    raise exception 'No tienes permiso de escritura en Delivery.' using errcode = '42501';
  end if;
  update public.delivery_vehiculos set tipo_id = null, updated_at = now() where tipo_id = p_id;
  delete from public.delivery_tipos_vehiculo where id = p_id;
end $$;
revoke all on function public.delivery_tipo_eliminar(uuid) from public, anon;
grant execute on function public.delivery_tipo_eliminar(uuid) to authenticated;

create or replace function public.delivery_grupo_guardar(
  p_id uuid default null, p_nombre text default null, p_color text default '#38bdf8', p_descripcion text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not public.delivery_vehiculos_puede('escritura') then
    raise exception 'No tienes permiso de escritura en Delivery.' using errcode = '42501';
  end if;
  if nullif(btrim(p_nombre), '') is null then
    raise exception 'El nombre del grupo es obligatorio.' using errcode = '23514';
  end if;
  if p_id is null then
    insert into public.delivery_grupos (nombre, color, descripcion)
    values (btrim(p_nombre), coalesce(nullif(btrim(p_color), ''), '#38bdf8'), nullif(btrim(p_descripcion), ''))
    returning id into v_id;
  else
    update public.delivery_grupos
       set nombre = btrim(p_nombre), color = coalesce(nullif(btrim(p_color), ''), color),
           descripcion = nullif(btrim(p_descripcion), ''), updated_at = now()
     where id = p_id returning id into v_id;
  end if;
  return v_id;
end $$;
revoke all on function public.delivery_grupo_guardar(uuid, text, text, text) from public, anon;
grant execute on function public.delivery_grupo_guardar(uuid, text, text, text) to authenticated;

create or replace function public.delivery_grupo_eliminar(p_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.delivery_vehiculos_puede('escritura') then
    raise exception 'No tienes permiso de escritura en Delivery.' using errcode = '42501';
  end if;
  update public.delivery_vehiculos set grupo_id = null, updated_at = now() where grupo_id = p_id;
  delete from public.delivery_grupos where id = p_id;
end $$;
revoke all on function public.delivery_grupo_eliminar(uuid) from public, anon;
grant execute on function public.delivery_grupo_eliminar(uuid) to authenticated;

create or replace function public.delivery_vehiculo_guardar(
  p_id uuid default null,
  p_flota text default 'delivery',
  p_tipo_id uuid default null,
  p_grupo_id uuid default null,
  p_placa text default null,
  p_marca text default null,
  p_modelo text default null,
  p_capacidad text default null,
  p_icono text default null,
  p_color text default null,
  p_etiqueta_mapa text default null,
  p_conductor_habitual_email text default null,
  p_estado text default 'disponible',
  p_notas text default null,
  p_origen text default 'delivery',
  p_maquinaria_equipo_id uuid default null,
  p_activo boolean default true
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_flota text; v_estado text; v_origen text;
begin
  if not public.delivery_vehiculos_puede('escritura') then
    raise exception 'No tienes permiso de escritura en Delivery.' using errcode = '42501';
  end if;
  v_flota := case when p_flota = 'carga_pesada' then 'carga_pesada' else 'delivery' end;
  v_estado := case when p_estado in ('disponible', 'en_ruta', 'taller', 'inactivo') then p_estado else 'disponible' end;
  v_origen := case when p_origen = 'maquinaria' then 'maquinaria' else 'delivery' end;

  if p_id is null then
    insert into public.delivery_vehiculos (
      flota, tipo_id, grupo_id, placa, marca, modelo, capacidad, icono, color, etiqueta_mapa,
      conductor_habitual_email, estado, notas, origen, maquinaria_equipo_id, activo
    ) values (
      v_flota, p_tipo_id, p_grupo_id, nullif(btrim(p_placa), ''), nullif(btrim(p_marca), ''),
      nullif(btrim(p_modelo), ''), nullif(btrim(p_capacidad), ''), nullif(btrim(p_icono), ''),
      nullif(btrim(p_color), ''), nullif(btrim(p_etiqueta_mapa), ''),
      nullif(btrim(p_conductor_habitual_email), ''), v_estado, nullif(btrim(p_notas), ''),
      v_origen, p_maquinaria_equipo_id, coalesce(p_activo, true)
    ) returning id into v_id;
  else
    update public.delivery_vehiculos
       set flota = v_flota, tipo_id = p_tipo_id, grupo_id = p_grupo_id,
           placa = nullif(btrim(p_placa), ''), marca = nullif(btrim(p_marca), ''),
           modelo = nullif(btrim(p_modelo), ''), capacidad = nullif(btrim(p_capacidad), ''),
           icono = nullif(btrim(p_icono), ''), color = nullif(btrim(p_color), ''),
           etiqueta_mapa = nullif(btrim(p_etiqueta_mapa), ''),
           conductor_habitual_email = nullif(btrim(p_conductor_habitual_email), ''),
           estado = v_estado, notas = nullif(btrim(p_notas), ''),
           origen = v_origen, maquinaria_equipo_id = p_maquinaria_equipo_id,
           activo = coalesce(p_activo, true), updated_at = now()
     where id = p_id returning id into v_id;
  end if;
  return v_id;
end $$;
revoke all on function public.delivery_vehiculo_guardar(uuid, text, uuid, uuid, text, text, text, text, text, text, text, text, text, text, text, uuid, boolean) from public, anon;
grant execute on function public.delivery_vehiculo_guardar(uuid, text, uuid, uuid, text, text, text, text, text, text, text, text, text, text, text, uuid, boolean) to authenticated;

create or replace function public.delivery_vehiculo_eliminar(p_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.delivery_vehiculos_puede('escritura') then
    raise exception 'No tienes permiso de escritura en Delivery.' using errcode = '42501';
  end if;
  if exists (select 1 from public.delivery_pedidos d where d.vehiculo_id = p_id and d.estado in ('aceptado', 'en_ruta')) then
    raise exception 'El vehículo tiene un pedido en curso: no se puede eliminar.' using errcode = '23514';
  end if;
  update public.delivery_vehiculos set activo = false, estado = 'inactivo', updated_at = now() where id = p_id;
end $$;
revoke all on function public.delivery_vehiculo_eliminar(uuid) from public, anon;
grant execute on function public.delivery_vehiculo_eliminar(uuid) to authenticated;

-- ────────────────────────────────────────────────────────────
-- 11 · Kilometraje / combustible: registrar y consultar
-- ────────────────────────────────────────────────────────────
create or replace function public.delivery_registrar_vehiculo_registro(
  p_vehiculo_id uuid,
  p_pedido_id uuid default null,
  p_odometro numeric default null,
  p_litros numeric default null,
  p_monto numeric default null,
  p_moneda text default 'USD',
  p_nota text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_email text;
begin
  if not public.delivery_vehiculos_puede('escritura') then
    raise exception 'No tienes permiso de escritura en Delivery.' using errcode = '42501';
  end if;
  if p_odometro is null and p_litros is null and p_monto is null then
    raise exception 'Registra al menos odómetro, litros o monto.' using errcode = '23514';
  end if;
  v_email := coalesce(
    (select u.email from public.usuarios u where u.id = auth.uid()),
    auth.jwt() ->> 'email'
  );
  insert into public.delivery_vehiculo_registros
    (vehiculo_id, pedido_id, odometro, litros, monto, moneda, nota, registrado_por, registrado_por_email)
  values
    (p_vehiculo_id, p_pedido_id, p_odometro, p_litros, p_monto, coalesce(nullif(btrim(p_moneda), ''), 'USD'),
     nullif(btrim(p_nota), ''), auth.uid(), v_email)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.delivery_registrar_vehiculo_registro(uuid, uuid, numeric, numeric, numeric, text, text) from public, anon;
grant execute on function public.delivery_registrar_vehiculo_registro(uuid, uuid, numeric, numeric, numeric, text, text) to authenticated;

create or replace function public.delivery_registros_vehiculo(
  p_vehiculo_id uuid, p_desde date default null, p_hasta date default null
)
returns table (
  id uuid, vehiculo_id uuid, pedido_id uuid, odometro numeric, litros numeric,
  monto numeric, moneda text, nota text, registrado_por_email text, created_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select r.id, r.vehiculo_id, r.pedido_id, r.odometro, r.litros, r.monto, r.moneda,
         r.nota, r.registrado_por_email, r.created_at
    from public.delivery_vehiculo_registros r
   where public.delivery_vehiculos_puede('lectura')
     and r.vehiculo_id = p_vehiculo_id
     and (p_desde is null or r.created_at >= (p_desde::timestamptz))
     and (p_hasta is null or r.created_at < ((p_hasta + 1)::timestamptz))
   order by r.created_at desc;
$$;
revoke all on function public.delivery_registros_vehiculo(uuid, date, date) from public, anon;
grant execute on function public.delivery_registros_vehiculo(uuid, date, date) to authenticated;

-- ────────────────────────────────────────────────────────────
-- 12 · Eventos del pedido dentro del chat (mismo hilo de la orden)
-- ────────────────────────────────────────────────────────────
create or replace function public.delivery_evento_chat(
  p_orden_id uuid, p_evento text, p_texto text, p_meta jsonb default '{}'::jsonb
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_orden_id is null or nullif(btrim(p_texto), '') is null then return; end if;
  if to_regclass('public.orden_mensajes') is null then return; end if;
  insert into public.orden_mensajes (orden_id, autor_email, autor_nombre, mensaje, tipo, evento, meta)
  values (p_orden_id, 'sistema@mgg.com', 'Sistema', btrim(p_texto), 'evento', p_evento, coalesce(p_meta, '{}'::jsonb));
exception when others then
  -- El evento nunca debe tumbar la acción principal (tomar, cambiar, entregar…).
  null;
end $$;
revoke all on function public.delivery_evento_chat(uuid, text, text, jsonb) from public, anon;
grant execute on function public.delivery_evento_chat(uuid, text, text, jsonb) to authenticated;

-- Sincroniza el estado del vehículo y anota eventos al cambiar el pedido.
create or replace function public.delivery_pedido_vehiculo_sync()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_veh public.delivery_vehiculos; v_texto text;
begin
  if tg_op = 'INSERT' then
    if new.vehiculo_id is not null then
      update public.delivery_vehiculos set estado = 'en_ruta', updated_at = now()
       where id = new.vehiculo_id and estado = 'disponible';
    end if;
    perform public.delivery_evento_chat(new.orden_id, 'pedido_tomado', 'Pedido tomado',
      jsonb_build_object(
        'repartidor', new.repartidor_nombre,
        'flota', to_jsonb(new) ->> 'flota',
        'tipo', to_jsonb(new) ->> 'tipo'
      ));
    return new;
  end if;

  if new.vehiculo_id is distinct from old.vehiculo_id then
    if new.vehiculo_id is not null then
      select * into v_veh from public.delivery_vehiculos where id = new.vehiculo_id;
      perform public.delivery_evento_chat(new.orden_id, 'cambio_vehiculo', 'Cambio de vehículo',
        jsonb_build_object('vehiculo_id', new.vehiculo_id, 'etiqueta', coalesce(v_veh.etiqueta_mapa, v_veh.placa),
                           'placa', v_veh.placa, 'anterior_id', old.vehiculo_id));
    end if;
    if old.vehiculo_id is not null then
      update public.delivery_vehiculos
         set estado = 'disponible', updated_at = now()
       where id = old.vehiculo_id
         and not exists (
           select 1 from public.delivery_pedidos d
            where d.vehiculo_id = old.vehiculo_id and d.estado in ('aceptado', 'en_ruta') and d.id <> new.id
         );
    end if;
  end if;

  if new.estado is distinct from old.estado then
    if new.estado in ('entregado', 'cancelado') then
      if new.vehiculo_id is not null then
        update public.delivery_vehiculos
           set estado = 'disponible', updated_at = now()
         where id = new.vehiculo_id
           and not exists (
             select 1 from public.delivery_pedidos d
              where d.vehiculo_id = new.vehiculo_id and d.estado in ('aceptado', 'en_ruta') and d.id <> new.id
           );
      end if;
      v_texto := case when new.estado = 'entregado' then 'Pedido entregado' else 'Pedido cancelado' end;
      if new.estado = 'cancelado' and nullif(btrim(new.motivo_cancel), '') is not null then
        v_texto := v_texto || ' · ' || btrim(new.motivo_cancel);
      end if;
      perform public.delivery_evento_chat(new.orden_id, new.estado, v_texto,
        jsonb_build_object('repartidor', new.repartidor_nombre, 'motivo', new.motivo_cancel));
    elsif new.estado = 'en_ruta' then
      perform public.delivery_evento_chat(new.orden_id, 'en_ruta', 'En ruta',
        jsonb_build_object('repartidor', new.repartidor_nombre, 'flota', to_jsonb(new) ->> 'flota'));
    end if;
  end if;

  return new;
end $$;

drop trigger if exists delivery_pedidos_vehiculo_sync_trg on public.delivery_pedidos;
create trigger delivery_pedidos_vehiculo_sync_trg
  after insert or update of estado, vehiculo_id on public.delivery_pedidos
  for each row execute function public.delivery_pedido_vehiculo_sync();

-- ────────────────────────────────────────────────────────────
-- 13 · Realtime para el catálogo y los registros
-- ────────────────────────────────────────────────────────────
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'delivery_vehiculos') then
      alter publication supabase_realtime add table public.delivery_vehiculos;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'delivery_tipos_vehiculo') then
      alter publication supabase_realtime add table public.delivery_tipos_vehiculo;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'delivery_grupos') then
      alter publication supabase_realtime add table public.delivery_grupos;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'delivery_vehiculo_registros') then
      alter publication supabase_realtime add table public.delivery_vehiculo_registros;
    end if;
  end if;
end $$;

commit;

select
  'aplicado'::text as estatus,
  (now() at time zone 'America/Caracas')::timestamp(0) as ejecutado_ve,
  (select count(*) from public.delivery_tipos_vehiculo) as tipos_vehiculo,
  (select count(*) from public.delivery_grupos) as grupos,
  (select count(*) from public.delivery_vehiculos) as vehiculos;
