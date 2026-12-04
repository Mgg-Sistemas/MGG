create or replace function public.recepcion_sincronizar_numero()
returns trigger language plpgsql set search_path = public as $$
declare
  contraparte text := case when tg_table_name = 'recepcion_conciliaciones' then 'recepcion_totales' else 'recepcion_conciliaciones' end;
  alcance text := ' and grupo_id = $3';
  coincidencias integer;
  ocupadas integer;
begin
  if pg_trigger_depth() > 1 or new.numero is not distinct from old.numero then
    return new;
  end if;
  execute format('select count(*) from public.%I where numero = $1%s', contraparte, alcance)
    into coincidencias using old.numero, new.numero, new.grupo_id;
  if coincidencias = 0 then return new; end if;
  execute format('select count(*) from public.%I where numero = $2%s', contraparte, alcance)
    into ocupadas using old.numero, new.numero, new.grupo_id;
  if coincidencias > 1 or ocupadas > 0 then
    raise exception 'El número de recepción ya está en uso o tiene documentos duplicados.' using errcode = '23505';
  end if;
  execute format('update public.%I set numero = $2, updated_at = now() where numero = $1%s', contraparte, alcance)
    using old.numero, new.numero, new.grupo_id;
  return new;
end;
$$;
drop trigger if exists recepcion_sincronizar_numero on public.recepcion_conciliaciones;
create trigger recepcion_sincronizar_numero after update of numero on public.recepcion_conciliaciones
  for each row execute function public.recepcion_sincronizar_numero();
drop trigger if exists recepcion_sincronizar_numero on public.recepcion_totales;
create trigger recepcion_sincronizar_numero after update of numero on public.recepcion_totales
  for each row execute function public.recepcion_sincronizar_numero();
