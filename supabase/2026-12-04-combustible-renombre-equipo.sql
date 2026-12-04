begin;
create or replace function public.combustible_clave_nombre_equipo(p_nombre text)
returns text
language sql immutable strict set search_path = pg_catalog as $$
  select upper(btrim(regexp_replace(
    regexp_replace(normalize(p_nombre, NFD), U&'[\0300-\036f]', '', 'g'),
    '[[:space:]]+', ' ', 'g')));
$$;

create or replace function public.combustible_propagar_nombre_equipo()
returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_anterior text := public.combustible_clave_nombre_equipo(old.nombre);
  v_nuevo text := public.combustible_clave_nombre_equipo(new.nombre);
begin
  perform pg_advisory_xact_lock(hashtextextended('combustible_renombre_equipo', 0));
  if v_nuevo is null or v_nuevo = '' then
    raise exception 'Indica el nombre del equipo.' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.combustible_vehiculos c
    where c.id <> new.id
      and public.combustible_clave_nombre_equipo(c.nombre) in (v_anterior, v_nuevo)
  ) then
    raise exception 'Otro equipo del catálogo usa el nombre anterior o el nuevo.' using errcode = '23505';
  end if;
  if v_nuevo <> v_anterior and exists (
    select 1 from public.maquinaria_equipos e
    where public.combustible_clave_nombre_equipo(e.combustible_equipo) = v_nuevo
  ) then
    raise exception 'El nombre nuevo ya se usa en una ficha de Maquinaria.' using errcode = '23505';
  end if;

  update public.combustible_tanque_movimientos
     set equipo = new.nombre
   where public.combustible_clave_nombre_equipo(equipo) = v_anterior;
  update public.combustible_solicitudes
     set destino = new.nombre
   where public.combustible_clave_nombre_equipo(destino) = v_anterior;
  update public.maquinaria_equipos
     set combustible_equipo = new.nombre, updated_at = now()
   where public.combustible_clave_nombre_equipo(combustible_equipo) = v_anterior;

  -- El vínculo automático puede reactivar el vehículo al actualizar la ficha.
  if new.estado = 'inactivo' then
    update public.combustible_vehiculos
       set estado = new.estado, updated_at = new.updated_at
     where id = new.id and estado <> new.estado;
  end if;

  return new;
end;
$$;
revoke all on function public.combustible_propagar_nombre_equipo() from public, anon, authenticated;
drop trigger if exists trg_combustible_propagar_nombre_equipo on public.combustible_vehiculos;
create trigger trg_combustible_propagar_nombre_equipo
  after update of nombre on public.combustible_vehiculos
  for each row when (old.nombre is distinct from new.nombre)
  execute function public.combustible_propagar_nombre_equipo();
commit;
