-- ============================================================
-- Módulo: retenciones
-- Archivo: revision-detalle-permisos-y-config-retenciones.sql
-- Estado: DIAGNÓSTICO (SOLO LECTURA · NO MODIFICA DATOS)
-- ------------------------------------------------------------
-- MGG · Micro-inspección antes de aplicar migración en producción:
--   1. Contenido real de tablas fiscales ya pobladas en MGG:
--      `retencion_config`, `admin_empresas`, `retencion_impuestos`,
--      `retencion_entes`, `retencion_tarifas`, `retencion_tarifa_tramos`,
--      `retencion_parametro_claves`, `retencion_parametro_valores`,
--      `retencion_agente_imagenes`, `retencion_reglas`, `retencion_regla_versiones`,
--      `retencion_interruptores`, `retencion_conceptos`.
--   2. Definición exacta (`pg_get_functiondef`) de las funciones clave
--      de permiso, registro, anulación y generación de períodos en MGG
--      para validar compatibilidad con `empresa_id` y RLS.
--
-- CÓMO USAR:
--   Pegar en Supabase SQL Editor, presionar "Run" una sola vez y exportar
--   el resultado (JSON / CSV / Markdown).
-- ============================================================

WITH
funcs (nombre) AS (
  VALUES
    ('retencion_registrar'),
    ('retencion_anular'),
    ('retencion_periodos_generar'),
    ('retenciones_anfitrion_permiso'),
    ('retenciones_puede_configurar'),
    ('retenciones_cuenta_activa'),
    ('retenciones_anfitrion_bucket'),
    ('retenciones_anfitrion_sesion'),
    ('is_operativo'),
    ('puede_modulo')
),
funcs_def AS (
  SELECT
    f.nombre::text AS objeto,
    CASE WHEN count(p.oid) > 0 THEN 'OK (' || count(p.oid)::text || ')' ELSE 'NO EXISTE' END AS estatus,
    coalesce(
      string_agg(pg_get_functiondef(p.oid), E'\n\n--- OVERLOAD ---\n\n' ORDER BY p.oid),
      'Función no encontrada'
    ) AS detalle
  FROM funcs f
  LEFT JOIN pg_namespace n ON n.nspname = 'public'
  LEFT JOIN pg_proc p ON p.pronamespace = n.oid AND p.proname = f.nombre
  GROUP BY f.nombre
),
tablas_snap (orden, seccion, tabla, query_sql) AS (
  VALUES
    (10, '1. CONFIG Y EMPRESAS', 'retencion_config',
      'SELECT coalesce(jsonb_agg(to_jsonb(t))::text, ''[]'') AS val FROM public.retencion_config t'),
    (11, '1. CONFIG Y EMPRESAS', 'admin_empresas',
      'SELECT coalesce(jsonb_agg(to_jsonb(t))::text, ''[]'') AS val FROM public.admin_empresas t'),
    (12, '1. CONFIG Y EMPRESAS', 'retencion_interruptores',
      'SELECT coalesce(jsonb_agg(to_jsonb(t))::text, ''[]'') AS val FROM public.retencion_interruptores t'),
    (13, '1. CONFIG Y EMPRESAS', 'retencion_agente_imagenes',
      'SELECT coalesce(jsonb_agg(jsonb_build_object(''id'', to_jsonb(t)->''id'', ''clase'', to_jsonb(t)->''clase'', ''desde'', to_jsonb(t)->''desde'', ''activo'', to_jsonb(t)->''activo'', ''archivo_path'', to_jsonb(t)->''archivo_path''))::text, ''[]'') AS val FROM public.retencion_agente_imagenes t'),
    (20, '2. MOTOR FISCAL ACTUAL', 'retencion_impuestos',
      'SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)->''orden'')::text, ''[]'') AS val FROM public.retencion_impuestos t'),
    (21, '2. MOTOR FISCAL ACTUAL', 'retencion_entes',
      'SELECT coalesce(jsonb_agg(to_jsonb(t))::text, ''[]'') AS val FROM public.retencion_entes t'),
    (22, '2. MOTOR FISCAL ACTUAL', 'retencion_parametro_claves',
      'SELECT coalesce(jsonb_agg(to_jsonb(t))::text, ''[]'') AS val FROM public.retencion_parametro_claves t'),
    (23, '2. MOTOR FISCAL ACTUAL', 'retencion_parametro_valores',
      'SELECT coalesce(jsonb_agg(to_jsonb(t))::text, ''[]'') AS val FROM public.retencion_parametro_valores t'),
    (24, '2. MOTOR FISCAL ACTUAL', 'retencion_tarifas',
      'SELECT coalesce(jsonb_agg(to_jsonb(t))::text, ''[]'') AS val FROM public.retencion_tarifas t'),
    (25, '2. MOTOR FISCAL ACTUAL', 'retencion_tarifa_tramos',
      'SELECT coalesce(jsonb_agg(to_jsonb(t))::text, ''[]'') AS val FROM public.retencion_tarifa_tramos t'),
    (26, '2. MOTOR FISCAL ACTUAL', 'retencion_reglas',
      'SELECT coalesce(jsonb_agg(to_jsonb(t))::text, ''[]'') AS val FROM public.retencion_reglas t'),
    (27, '2. MOTOR FISCAL ACTUAL', 'retencion_regla_versiones',
      'SELECT coalesce(jsonb_agg(to_jsonb(t))::text, ''[]'') AS val FROM public.retencion_regla_versiones t'),
    (28, '2. MOTOR FISCAL ACTUAL', 'retencion_conceptos (muestra)',
      'SELECT coalesce(jsonb_agg(jsonb_build_object(''tipo'', to_jsonb(t)->''tipo'', ''codigo'', to_jsonb(t)->''codigo'', ''nombre'', to_jsonb(t)->''nombre'', ''sujeto'', to_jsonb(t)->''sujeto'', ''porcentaje'', to_jsonb(t)->''porcentaje'', ''activo'', to_jsonb(t)->''activo'') ORDER BY to_jsonb(t)->''orden'')::text, ''[]'') AS val FROM public.retencion_conceptos t')
),
tablas_res AS (
  SELECT
    ts.orden,
    ts.seccion,
    ts.tabla AS objeto,
    CASE WHEN to_regclass('public.' || ts.tabla) IS NOT NULL THEN 'EXISTE' ELSE 'NO EXISTE' END AS estatus,
    coalesce(x.val, 'Tabla ausente') AS detalle
  FROM tablas_snap ts
  LEFT JOIN LATERAL xmltable(
    '/row'
    PASSING CASE
      WHEN to_regclass('public.' || ts.tabla) IS NOT NULL THEN
        query_to_xml(ts.query_sql, false, true, '')
    END
    COLUMNS val text PATH 'val'
  ) x ON true
),
reporte AS (
  SELECT orden, seccion, objeto, estatus, detalle FROM tablas_res
  UNION ALL
  SELECT 30 AS orden, '3. DEFINICIÓN FUNCIONES' AS seccion, objeto, estatus, detalle FROM funcs_def
)
SELECT seccion, objeto, estatus, detalle
FROM reporte
ORDER BY orden, seccion, objeto;
