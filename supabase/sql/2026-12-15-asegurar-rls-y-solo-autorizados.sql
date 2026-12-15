-- =====================================================================
-- MGG · Seguridad (15/12/2026)
-- 1) Activa Row-Level Security (RLS) en TODAS las tablas de `public`
--    que aún no lo tengan (resuelve `rls_disabled_in_public`).
-- 2) Instala/asegura el Event Trigger para futuras tablas en `public`.
-- 3) Refuerza que SOLO los usuarios en `public.usuarios_autorizados`
--    puedan aprobar OC, Salidas y Despachos (sin bypass por rol admin).
-- =====================================================================

-- 1. Activar RLS en todas las tablas del esquema public sin RLS
do $$
declare
  r record;
  cnt integer := 0;
begin
  for r in (
    select tablename
    from pg_tables
    where schemaname = 'public'
      and not rowsecurity
  ) loop
    execute format('alter table public.%I enable row level security;', r.tablename);
    cnt := cnt + 1;
  end loop;
  raise notice 'RLS habilitado en % tabla(s) nueva(s) de public.', cnt;
end $$;

-- 2. Event Trigger para que toda tabla nueva en public nazca con RLS
create or replace function public.pgrst_enable_rls_on_create()
returns event_trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  obj record;
begin
  for obj in
    select * from pg_event_trigger_ddl_commands()
    where command_tag = 'CREATE TABLE'
      and object_type = 'table'
  loop
    if obj.schema_name = 'public' then
      execute format('alter table %s enable row level security', obj.object_identity);
    end if;
  end loop;
end;
$$;

do $$
begin
  drop event trigger if exists pgrst_enable_rls_on_create;
  create event trigger pgrst_enable_rls_on_create on ddl_command_end
  when tag in ('CREATE TABLE')
  execute function public.pgrst_enable_rls_on_create();
exception
  when others then
    raise notice 'No se pudo instalar el event trigger: %', sqlerrm;
end $$;

-- 3. Aprobar OC / Salidas / Despachos: SOLO usuarios en `usuarios_autorizados`
create or replace function public.puede_aprobar(p_que text)
returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from public.usuarios u
    join public.usuarios_autorizados a on a.email = lower(trim(u.email))
    where u.id = auth.uid() and u.estado = 'activo'
      and case p_que
        when 'oc' then a.aprobar_oc
        when 'salidas' then a.aprobar_salidas
        when 'despachos' then coalesce(a.aprobar_despachos, false)
        else false
      end
  );
$$;
grant execute on function public.puede_aprobar(text) to authenticated, anon, service_role, public;
