-- ============================================================
-- MGG · Proveedores / Retenciones · Ampliar códigos de actividad económica
-- Fecha: 2026-12-09
--
-- Corrige:
--   ERROR: new row for relation "actividades_economicas" violates check
--          constraint "actividades_economicas_codigo_check"
--
-- Causa:
--   `actividades_economicas` tenía `check (codigo ~ '^[0-9]{4}(-[0-9]{4})?$')`
--   (solo 4 dígitos o rango 4-4). Ahora admite:
--     - Códigos de 4 a 8 dígitos (ej. 5110, 12345678)
--     - Rangos de 4 a 8 dígitos (ej. 0100-0299)
--     - Códigos jerárquicos con puntos de hasta 8 dígitos (ej. 3.2.09.01)
-- ============================================================

begin;

do $$
declare
  v_con text;
begin
  if to_regclass('public.actividades_economicas') is null then
    raise exception 'La tabla public.actividades_economicas no existe.';
  end if;

  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.actividades_economicas'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%codigo%'
  loop
    execute format('alter table public.actividades_economicas drop constraint %I', v_con);
  end loop;

  alter table public.actividades_economicas
    add constraint actividades_economicas_codigo_check
    check (
      codigo ~ '^([0-9]{4,8}(-[0-9]{4,8})?|[0-9]+(\.[0-9]+){1,5})$'
      and (position('.' in codigo) = 0 or length(replace(codigo, '.', '')) between 2 and 8)
    );
end $$;

commit;

-- Verificación posterior:
select conname, pg_get_constraintdef(oid) as definicion
from pg_constraint
where conrelid = 'public.actividades_economicas'::regclass
  and contype = 'c';
