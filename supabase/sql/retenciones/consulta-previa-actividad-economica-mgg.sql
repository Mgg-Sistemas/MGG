-- ============================================================
-- MGG · Retenciones · Consulta previa para Perfil Fiscal y Actividad Económica
-- SOLO LECTURA · NO modifica datos.
-- Devuelve en un solo resultado:
--   01_COLUMNAS: columnas exactas en MGG de entes, clasificaciones, perfil y actividades.
--   02_ENTES: filas actuales de `retencion_entes`.
--   03_CLASIFICACIONES: filas actuales de `retencion_clasificaciones` y conteo de filas/códigos.
--   04_ACTIVIDADES_Y_CONFIG: `actividades_economicas`, `config` (retenciones), `retencion_perfil_proveedor`, `retencion_licencia_historial`.
-- ============================================================

with
cols as (
  select
    '01_COLUMNAS' as seccion,
    format('%s.%s (%s, nullable=%s)', table_name, column_name, data_type, is_nullable) as detalle
  from information_schema.columns
  where table_schema = 'public'
    and table_name in (
      'retencion_entes',
      'retencion_clasificaciones',
      'retencion_clasificacion_filas',
      'retencion_clasificacion_codigos',
      'retencion_perfil_proveedor',
      'retencion_perfil_proveedor_v',
      'retencion_contraparte_perfiles',
      'retencion_contraparte_actividades',
      'retencion_licencia_historial',
      'retencion_licencia_tipos',
      'actividades_economicas'
    )
),
snap_specs (seccion, tabla, sql_txt) as (
  values
    ('02_ENTES', 'retencion_entes',
      'select coalesce(jsonb_agg(to_jsonb(t))::text, ''[]'') as val from public.retencion_entes t'),
    ('03_CLASIFICACIONES', 'retencion_clasificaciones',
      'select coalesce(jsonb_agg(to_jsonb(t))::text, ''[]'') as val from public.retencion_clasificaciones t'),
    ('03_CLASIFICACIONES_FILAS_MUESTRA', 'retencion_clasificacion_filas',
      'select jsonb_build_object(''total'', (select count(*) from public.retencion_clasificacion_filas), ''muestra'', (select coalesce(jsonb_agg(to_jsonb(s)), ''[]''::jsonb) from (select * from public.retencion_clasificacion_filas limit 15) s))::text as val'),
    ('04_ACTIVIDADES_ECONOMICAS_MUESTRA', 'actividades_economicas',
      'select jsonb_build_object(''total'', (select count(*) from public.actividades_economicas), ''activas'', (select count(*) from public.actividades_economicas where coalesce(activa, true)), ''muestra'', (select coalesce(jsonb_agg(to_jsonb(s)), ''[]''::jsonb) from (select * from public.actividades_economicas order by codigo limit 15) s))::text as val'),
    ('04_CONFIG_RETENCIONES', 'config',
      'select coalesce(jsonb_agg(to_jsonb(t))::text, ''[]'') as val from public.config t where t.key ilike ''%retencion%'''),
    ('04_PERFIL_PROVEEDOR_CONTEO', 'retencion_perfil_proveedor',
      'select jsonb_build_object(''total'', count(*), ''con_actividad'', count(*) filter (where nullif(btrim(coalesce(actividad_codigo,'''')),'''') is not null), ''muestra'', coalesce((select jsonb_agg(to_jsonb(s)) from (select * from public.retencion_perfil_proveedor limit 5) s), ''[]''::jsonb))::text as val from public.retencion_perfil_proveedor'),
    ('04_LICENCIA_HISTORIAL_CONTEO', 'retencion_licencia_historial',
      'select jsonb_build_object(''total'', count(*))::text as val from public.retencion_licencia_historial')
),
snaps as (
  select
    sp.seccion,
    case when to_regclass('public.' || sp.tabla) is not null
      then sp.tabla || ' => ' || coalesce(x.val, '[]')
      else sp.tabla || ' => [NO EXISTE]'
    end as detalle
  from snap_specs sp
  left join lateral xmltable(
    '/row'
    passing case when to_regclass('public.' || sp.tabla) is not null then query_to_xml(sp.sql_txt, false, true, '') end
    columns val text path 'val'
  ) x on true
)
select seccion, detalle
from (
  select * from cols
  union all
  select * from snaps
) q
order by seccion, detalle;
