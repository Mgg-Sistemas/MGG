begin;
-- Solo las hojas abiertas se sincronizan. Los cierres y sus copias quedan en otras tablas.
create or replace function public.recepcion_propagar_numero_activo(p_numero integer)
returns void language plpgsql set search_path = public, pg_temp as $$
begin
  if p_numero is null or p_numero < 1 then return; end if;
  update public.recepcion_conciliaciones d
     set numero = p_numero, updated_at = now()
   where d.numero is distinct from p_numero
     and d.id in (
       select distinct on (grupo_id) id from public.recepcion_conciliaciones
       order by grupo_id, coalesce(updated_at, created_at) desc nulls last, id desc
     );
  update public.recepcion_totales d
     set numero = p_numero, updated_at = now()
   where d.numero is distinct from p_numero
     and d.id in (
       select distinct on (grupo_id) id from public.recepcion_totales
       order by grupo_id, coalesce(updated_at, created_at) desc nulls last, id desc
     );
end;
$$;
revoke all on function public.recepcion_propagar_numero_activo(integer) from public, anon, authenticated;

create or replace function public.recepcion_bloquear_numero_activo()
returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('recepcion_numero_activo', 0));
  return null;
end;
$$;

create or replace function public.recepcion_sincronizar_numero()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if pg_trigger_depth() > 1 or (tg_op = 'UPDATE' and new.numero is not distinct from old.numero) then return new; end if;
  perform public.recepcion_propagar_numero_activo(new.numero);
  return new;
end;
$$;
revoke all on function public.recepcion_sincronizar_numero() from public, anon, authenticated;

drop trigger if exists recepcion_bloquear_numero_activo on public.recepcion_conciliaciones;
create trigger recepcion_bloquear_numero_activo before insert or update of numero on public.recepcion_conciliaciones
  for each statement execute function public.recepcion_bloquear_numero_activo();
drop trigger if exists recepcion_sincronizar_numero on public.recepcion_conciliaciones;
create trigger recepcion_sincronizar_numero after insert or update of numero on public.recepcion_conciliaciones
  for each row execute function public.recepcion_sincronizar_numero();
drop trigger if exists recepcion_bloquear_numero_activo on public.recepcion_totales;
create trigger recepcion_bloquear_numero_activo before insert or update of numero on public.recepcion_totales
  for each statement execute function public.recepcion_bloquear_numero_activo();
drop trigger if exists recepcion_sincronizar_numero on public.recepcion_totales;
create trigger recepcion_sincronizar_numero after insert or update of numero on public.recepcion_totales
  for each row execute function public.recepcion_sincronizar_numero();
-- Adopta el número de la conciliación vigente para documentos abiertos ya existentes.
select public.recepcion_propagar_numero_activo(coalesce(
  (select numero from public.recepcion_conciliaciones where numero > 0 order by coalesce(updated_at, created_at) desc nulls last, id desc limit 1),
  (select numero from public.recepcion_totales where numero > 0 order by coalesce(updated_at, created_at) desc nulls last, id desc limit 1)
));
commit;
