-- ============================================================
-- MGG · Retenciones · Diagnóstico previo de retencion_formatos
-- NO modifica datos. Muestra en un solo resultado:
--   1. Tablas o vistas en cualquier esquema con "formato" en el nombre.
--   2. Funciones/triggers que validan `retencion_formato_campos` o "no es imprimible".
--   3. Triggers activos sobre `retencion_formatos` y su estructura de columnas.
-- ============================================================

with secciones as (
  -- 1. Tablas / vistas relacionadas con formatos en cualquier esquema
  select
    '01_TABLAS_FORMATOS' as seccion,
    format('%s.%s (%s)', table_schema, table_name, table_type) as detalle
  from information_schema.tables
  where table_name ilike '%formato%'
     or table_name ilike '%retencion%'

  union all

  -- 2. Columnas actuales de retencion_formatos (en cualquier esquema)
  select
    '02_COLUMNAS_RETENCION_FORMATOS' as seccion,
    format('%s.%s.%s (%s, nullable=%s)', table_schema, table_name, column_name, data_type, is_nullable) as detalle
  from information_schema.columns
  where table_name = 'retencion_formatos'

  union all

  -- 3. Funciones/triggers cuyo código nombra retencion_formato_campos o "no es imprimible"
  select
    '03_FUNCIONES_VALIDADORAS' as seccion,
    format('%s.%s => %s', n.nspname, p.proname, pg_get_functiondef(p.oid)) as detalle
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where p.prokind in ('f', 'p')
    and (
      pg_get_functiondef(p.oid) ilike '%retencion_formato_campos%'
      or pg_get_functiondef(p.oid) ilike '%no es imprimible%'
      or p.proname ilike '%formato%'
    )

  union all

  -- 4. Triggers sobre cualquier tabla llamada retencion_formatos
  select
    '04_TRIGGERS_FORMATOS' as seccion,
    format('%s.%s -> %s: %s', n.nspname, c.relname, t.tgname, pg_get_triggerdef(t.oid)) as detalle
  from pg_trigger t
  join pg_class c on c.oid = t.tgrelid
  join pg_namespace n on n.oid = c.relnamespace
  where not t.tgisinternal
    and c.relname = 'retencion_formatos'
)
select seccion, detalle
from secciones
order by seccion, detalle;
