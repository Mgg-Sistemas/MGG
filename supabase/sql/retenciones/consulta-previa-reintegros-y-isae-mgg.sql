-- ============================================================
-- Módulo: retenciones
-- Archivo: consulta-previa-reintegros-y-isae-mgg.sql
-- Estado: DIAGNÓSTICO PREVIO (SOLO LECTURA · NO MODIFICA DATOS)
-- ------------------------------------------------------------
-- Verifica en Supabase si el script
-- `retencion-reintegros-y-isae-mgg.sql` ya fue ejecutado total,
-- parcialmente o aún está pendiente, sin alterar ninguna tabla ni fila.
--
-- CÓMO USAR:
--   1. Pega este archivo completo en Supabase SQL Editor y presiona Run.
--   2. Revisa la columna `estado` / `detalle` y la fila inicial
--      `00_RESUMEN_VEREDICTO`.
-- ============================================================

WITH
tablas_esperadas (nombre) AS (
  VALUES
    ('retencion_reintegros'),
    ('retencion_reintegros_importados')
),
tablas_estado AS (
  SELECT
    te.nombre,
    c.oid IS NOT NULL AS existe,
    coalesce(c.relrowsecurity, false) AS rls_activo,
    (
      SELECT count(*)
      FROM pg_policies p
      WHERE p.schemaname = 'public' AND p.tablename = te.nombre
    ) AS num_policies,
    EXISTS (
      SELECT 1
      FROM pg_publication_tables pt
      WHERE pt.pubname = 'supabase_realtime'
        AND pt.schemaname = 'public'
        AND pt.tablename = te.nombre
    ) AS en_realtime,
    cnt.val AS filas
  FROM tablas_esperadas te
  LEFT JOIN pg_namespace n ON n.nspname = 'public'
  LEFT JOIN pg_class c ON c.relnamespace = n.oid AND c.relname = te.nombre AND c.relkind IN ('r', 'p')
  LEFT JOIN LATERAL xmltable(
    '/row'
    PASSING CASE
      WHEN c.oid IS NOT NULL THEN
        query_to_xml('SELECT count(*)::text AS val FROM public.' || quote_ident(te.nombre), false, true, '')
    END
    COLUMNS val text PATH 'val'
  ) cnt ON true
),
indices_esperados (nombre) AS (
  VALUES
    ('idx_retencion_reintegros_empresa'),
    ('idx_retencion_reintegros_imp_id')
),
indices_estado AS (
  SELECT
    ie.nombre,
    i.indexname IS NOT NULL AS existe,
    i.tablename AS tabla
  FROM indices_esperados ie
  LEFT JOIN pg_indexes i ON i.schemaname = 'public' AND i.indexname = ie.nombre
),
rpcs_esperados (nombre, args_esperados) AS (
  VALUES
    ('retencion_reintegro_guardar', 'p_datos jsonb, p_original jsonb'),
    ('tesoreria_cobrar_reintegro_retencion', 'p_id uuid, p_caja uuid, p_cuenta text, p_referencia text, p_comprobante text, p_monto numeric, p_moneda text, p_fecha text'),
    ('tesoreria_vincular_reintegro_retencion', 'p_id uuid, p_movimiento uuid'),
    ('tesoreria_revisar_reintegro_retencion', 'p_id uuid, p_monto numeric, p_motivo text')
),
rpcs_estado AS (
  SELECT
    re.nombre,
    count(p.oid) AS firmas_count,
    string_agg(
      format('%s(%s) -> %s [definer=%s]',
        p.proname,
        pg_get_function_identity_arguments(p.oid),
        pg_get_function_result(p.oid),
        p.prosecdef
      ),
      ' | '
      ORDER BY pg_get_function_identity_arguments(p.oid)
    ) AS firma_detectada
  FROM rpcs_esperados re
  LEFT JOIN pg_namespace n ON n.nspname = 'public'
  LEFT JOIN pg_proc p ON p.pronamespace = n.oid AND p.proname = re.nombre
  GROUP BY re.nombre
),
snap_empresas AS (
  SELECT x.val
  FROM (SELECT 1) _
  LEFT JOIN LATERAL xmltable(
    '/row'
    PASSING CASE
      WHEN to_regclass('public.retencion_empresas_receptoras') IS NOT NULL THEN
        query_to_xml(
          'SELECT coalesce(jsonb_agg(jsonb_build_object(
            ''id'', to_jsonb(t)->''id'',
            ''clave'', to_jsonb(t)->''clave'',
            ''nombre'', to_jsonb(t)->''nombre'',
            ''es_contribuyente_especial'', to_jsonb(t)->''es_contribuyente_especial'',
            ''es_agente_iva'', to_jsonb(t)->''es_agente_iva'',
            ''es_agente_retencion_iva'', to_jsonb(t)->''es_agente_retencion_iva'',
            ''retiene_islr'', to_jsonb(t)->''retiene_islr'',
            ''retiene_municipal'', to_jsonb(t)->''retiene_municipal''
          ))::text, ''[]'') AS val
          FROM public.retencion_empresas_receptoras t
          WHERE t.id = ''empresa-mgg'' OR lower(coalesce(to_jsonb(t)->>''clave'', '''')) = ''mgg''',
          false, true, ''
        )
    END
    COLUMNS val text PATH 'val'
  ) x ON true
),
snap_ret_config AS (
  SELECT x.val
  FROM (SELECT 1) _
  LEFT JOIN LATERAL xmltable(
    '/row'
    PASSING CASE
      WHEN to_regclass('public.retencion_config') IS NOT NULL THEN
        query_to_xml(
          'SELECT coalesce(jsonb_agg(jsonb_build_object(
            ''id'', to_jsonb(t)->''id'',
            ''es_contribuyente_especial'', to_jsonb(t)->''es_contribuyente_especial'',
            ''retiene_municipal'', to_jsonb(t)->''retiene_municipal'',
            ''retiene_estadal'', to_jsonb(t)->''retiene_estadal'',
            ''retiene_islr'', to_jsonb(t)->''retiene_islr'',
            ''alicuota_municipal'', to_jsonb(t)->''alicuota_municipal''
          ))::text, ''[]'') AS val FROM public.retencion_config t',
          false, true, ''
        )
    END
    COLUMNS val text PATH 'val'
  ) x ON true
),
snap_config_json AS (
  SELECT x.val
  FROM (SELECT 1) _
  LEFT JOIN LATERAL xmltable(
    '/row'
    PASSING CASE
      WHEN to_regclass('public.config') IS NOT NULL THEN
        query_to_xml(
          'SELECT coalesce(jsonb_agg(value)::text, ''[]'') AS val FROM public.config WHERE key = ''retenciones.parametros''',
          false, true, ''
        )
    END
    COLUMNS val text PATH 'val'
  ) x ON true
),
snap_condicion_municipal AS (
  SELECT x.val
  FROM (SELECT 1) _
  LEFT JOIN LATERAL xmltable(
    '/row'
    PASSING CASE
      WHEN to_regclass('public.retencion_agente_condiciones') IS NOT NULL THEN
        query_to_xml(
          'SELECT coalesce(jsonb_agg(to_jsonb(t))::text, ''[]'') AS val
          FROM public.retencion_agente_condiciones t
          WHERE impuesto_clave = ''MUNICIPAL''',
          false, true, ''
        )
    END
    COLUMNS val text PATH 'val'
  ) x ON true
),
conteos AS (
  SELECT
    (SELECT count(*) FROM tablas_estado WHERE existe) AS tablas_ok,
    (SELECT count(*) FROM rpcs_estado WHERE firmas_count > 0) AS rpcs_ok,
    (SELECT count(*) FROM tablas_estado WHERE nombre = 'retencion_reintegros' AND existe AND en_realtime) AS realtime_ok
)
SELECT seccion, elemento, estado, detalle FROM (
  -- 0. Veredicto consolidado
  SELECT
    1 AS ord,
    '00_RESUMEN_VEREDICTO' AS seccion,
    'retencion-reintegros-y-isae-mgg.sql' AS elemento,
    CASE
      WHEN tablas_ok = 2 AND rpcs_ok = 4 AND realtime_ok = 1 THEN 'OK · INFRAESTRUCTURA YA INSTALADA'
      WHEN tablas_ok > 0 OR rpcs_ok > 0 THEN 'PARCIAL · FALTA COMPLETAR OBJETOS'
      ELSE 'PENDIENTE · NO SE HA EJECUTADO TODAVÍA'
    END AS estado,
    format(
      'Tablas reintegros: %s/2 · RPCs: %s/4 · Realtime retencion_reintegros: %s/1. Revisa abajo los flags de ISAE (retiene_municipal).',
      tablas_ok, rpcs_ok, realtime_ok
    ) AS detalle
  FROM conteos

  UNION ALL

  -- 1. Tablas
  SELECT
    2 AS ord,
    '01_TABLA' AS seccion,
    nombre AS elemento,
    CASE WHEN existe THEN 'EXISTE' ELSE 'NO EXISTE' END AS estado,
    CASE
      WHEN existe THEN format('RLS=%s · policies=%s · realtime=%s · filas=%s', rls_activo, num_policies, en_realtime, coalesce(filas, '0'))
      ELSE 'Falta crear tabla con retencion-reintegros-y-isae-mgg.sql'
    END AS detalle
  FROM tablas_estado

  UNION ALL

  -- 2. Índices
  SELECT
    3 AS ord,
    '02_INDICE' AS seccion,
    nombre AS elemento,
    CASE WHEN existe THEN 'EXISTE' ELSE 'NO EXISTE' END AS estado,
    CASE WHEN existe THEN 'Tabla: ' || tabla ELSE 'Pendiente de crear' END AS detalle
  FROM indices_estado

  UNION ALL

  -- 3. Funciones / RPCs
  SELECT
    4 AS ord,
    '03_RPC' AS seccion,
    nombre AS elemento,
    CASE WHEN firmas_count > 0 THEN 'EXISTE' ELSE 'NO EXISTE' END AS estado,
    coalesce(firma_detectada, 'Pendiente de crear') AS detalle
  FROM rpcs_estado

  UNION ALL

  -- 4. Configuración ISAE / Régimen MGG actual
  SELECT
    5 AS ord,
    '04_ISAE_EMPRESA_MGG' AS seccion,
    'retencion_empresas_receptoras' AS elemento,
    CASE
      WHEN to_regclass('public.retencion_empresas_receptoras') IS NULL THEN 'TABLA NO EXISTE'
      WHEN coalesce((val::jsonb -> 0 ->> 'retiene_municipal')::boolean, false) THEN 'ISAE ACTIVO (true)'
      ELSE 'ISAE NO ACTIVO / NULL (revisar detalle)'
    END AS estado,
    coalesce(val, 'tabla ausente') AS detalle
  FROM snap_empresas

  UNION ALL

  SELECT
    6 AS ord,
    '05_ISAE_RETENCION_CONFIG' AS seccion,
    'retencion_config' AS elemento,
    CASE
      WHEN to_regclass('public.retencion_config') IS NULL THEN 'TABLA NO EXISTE'
      WHEN coalesce((val::jsonb -> 0 ->> 'retiene_municipal')::boolean, false) THEN 'ISAE ACTIVO (true)'
      ELSE 'ISAE NO ACTIVO / NULL (revisar detalle)'
    END AS estado,
    coalesce(val, 'tabla ausente') AS detalle
  FROM snap_ret_config

  UNION ALL

  SELECT
    7 AS ord,
    '06_CONFIG_PARAMETROS_JSON' AS seccion,
    'config (retenciones.parametros)' AS elemento,
    CASE
      WHEN to_regclass('public.config') IS NULL THEN 'TABLA NO EXISTE'
      WHEN coalesce((val::jsonb -> 0 ->> 'retiene_municipal')::boolean, false) THEN 'retiene_municipal = true'
      ELSE 'retiene_municipal ausente o false'
    END AS estado,
    coalesce(val, '[]') AS detalle
  FROM snap_config_json

  UNION ALL

  SELECT
    8 AS ord,
    '07_AGENTE_CONDICIONES_ISAE' AS seccion,
    'retencion_agente_condiciones (MUNICIPAL)' AS elemento,
    CASE
      WHEN to_regclass('public.retencion_agente_condiciones') IS NULL THEN 'TABLA NO EXISTE (nativo MGG)'
      WHEN jsonb_array_length(coalesce(val::jsonb, '[]'::jsonb)) > 0 THEN 'CON CONDICIÓN REGISTRADA'
      ELSE 'SIN FILA MUNICIPAL'
    END AS estado,
    coalesce(val, 'tabla ausente') AS detalle
  FROM snap_condicion_municipal
) t
ORDER BY ord, seccion, elemento;
