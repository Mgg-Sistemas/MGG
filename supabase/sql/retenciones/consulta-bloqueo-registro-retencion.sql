-- ============================================================
-- Módulo: retenciones
-- Archivo: consulta-bloqueo-registro-retencion.sql
-- Estado: DIAGNÓSTICO (SOLO LECTURA · NO MODIFICA DATOS)
-- ------------------------------------------------------------
-- Lista TODAS las restricciones (CHECK, FK, UNIQUE, NOT NULL),
-- triggers, políticas RLS y el código de `retencion_registrar` /
-- `retencion_insertar_fila` en Supabase para identificar qué regla
-- exacta rechazó el registro («Un dato no cumple una regla de la base»).
-- ============================================================

WITH
constraints_ret AS (
  SELECT
    1 AS ord,
    '01_CONSTRAINT_' || upper(c.contype::text) AS seccion,
    c.conname AS elemento,
    CASE c.contype
      WHEN 'c' THEN 'CHECK'
      WHEN 'f' THEN 'FOREIGN_KEY'
      WHEN 'u' THEN 'UNIQUE'
      WHEN 'p' THEN 'PRIMARY_KEY'
      ELSE c.contype::text
    END AS estado,
    pg_get_constraintdef(c.oid, true) AS detalle
  FROM pg_constraint c
  JOIN pg_class t ON t.oid = c.conrelid
  JOIN pg_namespace n ON n.oid = t.relnamespace
  WHERE n.nspname = 'public'
    AND t.relname IN ('retenciones', 'retencion_documentos')
),
notnull_cols AS (
  SELECT
    2 AS ord,
    '02_NOT_NULL' AS seccion,
    table_name || '.' || column_name AS elemento,
    'NOT NULL' AS estado,
    data_type || coalesce(' · default=' || column_default, '') AS detalle
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name IN ('retenciones', 'retencion_documentos')
    AND is_nullable = 'NO'
),
triggers_ret AS (
  SELECT
    3 AS ord,
    '03_TRIGGER' AS seccion,
    t.tgname AS elemento,
    CASE WHEN t.tgenabled = 'D' THEN 'DESHABILITADO' ELSE 'ACTIVO' END AS estado,
    pg_get_triggerdef(t.oid, true) || ' || FN=' || p.proname AS detalle
  FROM pg_trigger t
  JOIN pg_class c ON c.oid = t.tgrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  JOIN pg_proc p ON p.oid = t.tgfoid
  WHERE n.nspname = 'public'
    AND c.relname IN ('retenciones', 'retencion_documentos')
    AND NOT t.tgisinternal
),
policies_ret AS (
  SELECT
    4 AS ord,
    '04_RLS_POLICY' AS seccion,
    p.tablename || ' · ' || p.policyname AS elemento,
    p.cmd AS estado,
    format('using=%s | with_check=%s', coalesce(p.qual, 'null'), coalesce(p.with_check, 'null')) AS detalle
  FROM pg_policies p
  WHERE p.schemaname = 'public'
    AND p.tablename IN ('retenciones', 'retencion_documentos')
),
impuestos_cat AS (
  SELECT
    5 AS ord,
    '05_RETENCION_IMPUESTOS' AS seccion,
    'retencion_impuestos' AS elemento,
    CASE WHEN to_regclass('public.retencion_impuestos') IS NOT NULL THEN 'EXISTE' ELSE 'NO EXISTE' END AS estado,
    coalesce(x.val, '[]') AS detalle
  FROM (SELECT 1) _
  LEFT JOIN LATERAL xmltable(
    '/row'
    PASSING CASE
      WHEN to_regclass('public.retencion_impuestos') IS NOT NULL THEN
        query_to_xml('SELECT coalesce(jsonb_agg(to_jsonb(t))::text, ''[]'') AS val FROM public.retencion_impuestos t', false, true, '')
    END
    COLUMNS val text PATH 'val'
  ) x ON true
),
funcs_def AS (
  SELECT
    6 AS ord,
    '06_FUNCION_BD' AS seccion,
    p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' AS elemento,
    'EXISTE' AS estado,
    pg_get_functiondef(p.oid) AS detalle
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND (
      p.proname IN ('retencion_registrar', 'retencion_insertar_fila', 'retencion_agente_valido', 'retencion_empresa_practica')
      OR p.oid IN (
        SELECT t.tgfoid
        FROM pg_trigger t
        JOIN pg_class c ON c.oid = t.tgrelid
        JOIN pg_namespace tn ON tn.oid = c.relnamespace
        WHERE tn.nspname = 'public'
          AND c.relname = 'retenciones'
          AND NOT t.tgisinternal
      )
    )
)
SELECT seccion, elemento, estado, detalle FROM (
  SELECT * FROM constraints_ret
  UNION ALL
  SELECT * FROM notnull_cols
  UNION ALL
  SELECT * FROM triggers_ret
  UNION ALL
  SELECT * FROM policies_ret
  UNION ALL
  SELECT * FROM impuestos_cat
  UNION ALL
  SELECT * FROM funcs_def
) q
ORDER BY ord, seccion, elemento;
