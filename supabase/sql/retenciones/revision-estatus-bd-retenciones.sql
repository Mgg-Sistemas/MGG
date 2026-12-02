-- ============================================================
-- Módulo: retenciones
-- Archivo: revision-estatus-bd-retenciones.sql
-- Estado: DIAGNÓSTICO (SOLO LECTURA · NO MODIFICA DATOS)
-- ------------------------------------------------------------
-- MGG · Retenciones + Libro Fiscal + Buzón Móvil + Papelera +
--       Multi-empresa + Reintegros · Revisión integral de BD.
--
-- QUÉ HACE ESTE SCRIPT:
--   Ejecuta una ÚNICA consulta `SELECT` consolidada (100% segura,
--   sin DDL/DML) diseñada para Supabase SQL Editor, de modo que
--   al presionar "Run" una sola vez devuelve toda la auditoría en
--   una sola tabla exportable (CSV / JSON / Markdown).
--
-- QUÉ VERIFICA:
--   1. Resumen ejecutivo de capacidades (Nativo MGG vs GT R1-R13,
--      V2R, P03, Buzón Móvil, Papelera, Multi-empresa, Reintegros,
--      Web Push).
--   2. Existencia, RLS, cantidad de políticas, Realtime y conteo
--      exacto de filas de las 50 tablas involucradas.
--   3. Vistas (`views`) esperadas por Libro Fiscal.
--   4. Columnas reales e índices clave en `retenciones`,
--      `retencion_config`, `retencion_empresas_receptoras`,
--      `retencion_facturas_externas`, `ordenes`, `proveedores`
--      y `compras_reintegros`.
--   5. Funciones / RPCs esperadas (y cualquier `retencion_%` /
--      `ret_%` adicional existente en `public`).
--   6. Triggers en tablas de retenciones/buzón/reintegros.
--   7. Políticas RLS activas (tablas de retenciones y Storage).
--   8. Storage buckets (`compras-oc`, `retenciones-facturas-externas`,
--      `retenciones-logos`, `comprobantes`).
--   9. Snapshot no sensible de configuración, empresas receptoras,
--      resúmenes de retenciones/buzón/conceptos/períodos/reintegros,
--      rol `facturas` y `push_subscriptions`.
--
-- CÓMO USAR:
--   1. Pegar todo el archivo en Supabase SQL Editor y ejecutar ("Run").
--   2. Exportar o copiar la tabla resultado (JSON / CSV / Markdown).
--   No falla aunque falten tablas, columnas o funciones del motor GT.
-- ============================================================

WITH
-- ------------------------------------------------------------
-- A. Catálogo esperado de tablas
-- ------------------------------------------------------------
tablas_esperadas (grupo, nombre) AS (
  VALUES
    -- Core / Nativo MGG
    ('1-Core MGG', 'retencion_config'),
    ('1-Core MGG', 'retencion_conceptos'),
    ('1-Core MGG', 'retenciones'),
    -- Multi-empresa, Buzón Móvil y Papelera
    ('2-Multi-empresa y Buzón', 'retencion_empresas_receptoras'),
    ('2-Multi-empresa y Buzón', 'retencion_facturas_externas'),
    ('2-Multi-empresa y Buzón', 'ret_factura_adjuntos_por_vaciar'),
    ('2-Multi-empresa y Buzón', 'admin_empresas'),
    -- Motor Fiscal GT (R1-R13 + V2R + P03)
    ('3-Motor Fiscal GT', 'retenciones_conceptos'),
    ('3-Motor Fiscal GT', 'retencion_impuestos'),
    ('3-Motor Fiscal GT', 'retencion_impuesto_versiones'),
    ('3-Motor Fiscal GT', 'retencion_parametro_claves'),
    ('3-Motor Fiscal GT', 'retencion_parametros'),
    ('3-Motor Fiscal GT', 'retencion_agente_condiciones'),
    ('3-Motor Fiscal GT', 'retencion_entes'),
    ('3-Motor Fiscal GT', 'retencion_ente_impuestos'),
    ('3-Motor Fiscal GT', 'retencion_ente_logos'),
    ('3-Motor Fiscal GT', 'retencion_agente_imagenes'),
    ('3-Motor Fiscal GT', 'retencion_contraparte_perfiles'),
    ('3-Motor Fiscal GT', 'retencion_perfil_proveedor'),
    ('3-Motor Fiscal GT', 'retencion_contraparte_actividades'),
    ('3-Motor Fiscal GT', 'retencion_clasificaciones'),
    ('3-Motor Fiscal GT', 'retencion_clasificacion_codigos'),
    ('3-Motor Fiscal GT', 'retencion_clasificacion_valores'),
    ('3-Motor Fiscal GT', 'retencion_tarifas'),
    ('3-Motor Fiscal GT', 'retencion_tarifa_versiones'),
    ('3-Motor Fiscal GT', 'retencion_tarifa_tramos'),
    ('3-Motor Fiscal GT', 'retencion_reglas'),
    ('3-Motor Fiscal GT', 'retencion_regla_condiciones'),
    ('3-Motor Fiscal GT', 'retencion_regla_pasos'),
    ('3-Motor Fiscal GT', 'retencion_formatos'),
    ('3-Motor Fiscal GT', 'retencion_documentos'),
    ('3-Motor Fiscal GT', 'retencion_documento_origenes'),
    ('3-Motor Fiscal GT', 'retencion_decisiones'),
    ('3-Motor Fiscal GT', 'retencion_periodos'),
    ('3-Motor Fiscal GT', 'retencion_numeros'),
    ('3-Motor Fiscal GT', 'retencion_motivos_no_aplica'),
    ('3-Motor Fiscal GT', 'retencion_supuestos'),
    ('3-Motor Fiscal GT', 'retencion_licencia_tipos'),
    ('3-Motor Fiscal GT', 'retencion_historial'),
    -- Tablas integradas (Compras, Proveedores, Reintegros, Config, Push, Roles)
    ('4-Integración', 'ordenes'),
    ('4-Integración', 'proveedores'),
    ('4-Integración', 'compras_directas'),
    ('4-Integración', 'servicios_directos'),
    ('4-Integración', 'adjuntos_directos'),
    ('4-Integración', 'compras_reintegros'),
    ('4-Integración', 'movimientos_caja'),
    ('4-Integración', 'config'),
    ('4-Integración', 'push_subscriptions'),
    ('4-Integración', 'custom_roles'),
    ('4-Integración', 'roles_permisos')
),
tablas_estado AS (
  SELECT
    te.grupo,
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

-- ------------------------------------------------------------
-- B. Vistas esperadas
-- ------------------------------------------------------------
vistas_esperadas (nombre) AS (
  VALUES
    ('retencion_contraparte_estado'),
    ('retencion_facturas_resumen'),
    ('retencion_documentos_por_origen'),
    ('origen_facturas_adjuntos_estado'),
    ('origenes_sin_factura')
),
vistas_estado AS (
  SELECT
    ve.nombre,
    c.oid IS NOT NULL AS existe,
    c.relkind::text AS relkind
  FROM vistas_esperadas ve
  LEFT JOIN pg_namespace n ON n.nspname = 'public'
  LEFT JOIN pg_class c ON c.relnamespace = n.oid AND c.relname = ve.nombre AND c.relkind IN ('v', 'm')
),

-- ------------------------------------------------------------
-- C. Funciones / RPCs esperadas y detectadas
-- ------------------------------------------------------------
rpcs_esperados (grupo, nombre) AS (
  VALUES
    ('1-Comprobante/Registro', 'siguiente_comprobante_retencion'),
    ('1-Comprobante/Registro', 'retencion_registrar'),
    ('1-Comprobante/Registro', 'retencion_lineas_registrar'),
    ('1-Comprobante/Registro', 'retencion_factura_registrar'),
    ('1-Comprobante/Registro', 'retencion_empresa_practica'),
    ('2-Motor Fiscal GT', 'retencion_agente_condicion'),
    ('2-Motor Fiscal GT', 'retencion_ente_logo_vigente'),
    ('2-Motor Fiscal GT', 'retencion_agente_imagen_vigente'),
    ('2-Motor Fiscal GT', 'retencion_formato_vigente'),
    ('2-Motor Fiscal GT', 'retencion_plazo_entrega'),
    ('2-Motor Fiscal GT', 'retencion_motivos_vigentes'),
    ('2-Motor Fiscal GT', 'retencion_supuestos_vigentes'),
    ('2-Motor Fiscal GT', 'retencion_parametro'),
    ('2-Motor Fiscal GT', 'retencion_clasificacion_valor'),
    ('2-Motor Fiscal GT', 'retencion_reglas_vigentes'),
    ('2-Motor Fiscal GT', 'retencion_regla_nueva_version'),
    ('2-Motor Fiscal GT', 'retencion_regla_activar'),
    ('2-Motor Fiscal GT', 'retencion_regla_retirar'),
    ('2-Motor Fiscal GT', 'retencion_tarifa_revisar'),
    ('2-Motor Fiscal GT', 'retencion_tarifa_aplicar'),
    ('3-Períodos', 'retencion_periodos_generar'),
    ('3-Períodos', 'retencion_periodo_declarar'),
    ('3-Períodos', 'retencion_periodo_reabrir'),
    ('3-Períodos', 'retencion_calendario_cargar'),
    ('4-Buzón y Papelera', 'ret_factura_papelera'),
    ('4-Buzón y Papelera', 'ret_factura_recuperar'),
    ('4-Buzón y Papelera', 'ret_factura_vaciar_papelera'),
    ('4-Buzón y Papelera', 'ret_factura_soporte_permitido'),
    ('4-Buzón y Papelera', 'ret_factura_soporte_legacy_vinculado'),
    ('5-Compras y Reintegros', 'compras_marcar_retencion'),
    ('5-Compras y Reintegros', 'conciliacion_entradas_reintegros'),
    ('5-Compras y Reintegros', 'compras_adjuntar_comprobantes_reintegro'),
    ('5-Compras y Reintegros', 'compras_pagos_detalle_reintegro'),
    ('5-Compras y Reintegros', 'compras_reintegro_al_recibir'),
    ('5-Compras y Reintegros', 'compras_solicitar_reintegro'),
    ('6-Seguridad', 'puede_modulo'),
    ('6-Seguridad', 'puede_vaciar_papelera'),
    ('6-Seguridad', 'is_admin')
),
rpcs_estado AS (
  SELECT
    re.grupo,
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
    ) AS firmas
  FROM rpcs_esperados re
  LEFT JOIN pg_namespace n ON n.nspname = 'public'
  LEFT JOIN pg_proc p ON p.pronamespace = n.oid AND p.proname = re.nombre
  GROUP BY re.grupo, re.nombre
),
rpcs_extra AS (
  SELECT
    p.proname AS nombre,
    pg_get_function_identity_arguments(p.oid) AS args,
    pg_get_function_result(p.oid) AS ret,
    p.prosecdef AS secdef
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND (p.proname LIKE 'retencion%' OR p.proname LIKE 'ret\_%' ESCAPE '\')
    AND NOT EXISTS (SELECT 1 FROM rpcs_esperados re WHERE re.nombre = p.proname)
),

-- ------------------------------------------------------------
-- D. Columnas reales en tablas clave + chequeo de columnas críticas
-- ------------------------------------------------------------
columnas_por_tabla AS (
  SELECT
    c.table_name::text AS table_name,
    count(*) AS total_cols,
    string_agg(c.column_name::text || ':' || c.udt_name::text, ', ' ORDER BY c.ordinal_position) AS lista_columnas
  FROM information_schema.columns c
  WHERE c.table_schema = 'public'
    AND c.table_name IN (
      'retenciones',
      'retencion_config',
      'retencion_empresas_receptoras',
      'retencion_facturas_externas',
      'retencion_conceptos',
      'retenciones_conceptos',
      'compras_reintegros'
    )
  GROUP BY c.table_name
),
columnas_filtradas_integracion AS (
  SELECT
    c.table_name::text AS table_name,
    string_agg(c.column_name::text || ':' || c.udt_name::text, ', ' ORDER BY c.ordinal_position) AS cols
  FROM information_schema.columns c
  WHERE c.table_schema = 'public'
    AND (
      (c.table_name = 'ordenes' AND (c.column_name LIKE '%retencion%' OR c.column_name LIKE '%comprobante%' OR c.column_name IN ('proveedor_id', 'moneda', 'tasa_bcv', 'estado', 'total', 'iva', 'pagada_en')))
      OR
      (c.table_name = 'proveedores' AND (c.column_name IN ('id', 'razon_social', 'rif', 'tipo_persona', 'es_contribuyente_especial', 'actividad_economica', 'email', 'direccion', 'telefono')))
    )
  GROUP BY c.table_name
),
columnas_criticas (tabla, columna, proposito) AS (
  VALUES
    ('retenciones', 'direccion', 'Libro Compras vs Ventas (MGG)'),
    ('retenciones', 'estado', 'Emitida vs Anulada'),
    ('retenciones', 'anulada', 'Bandera anulada (MGG)'),
    ('retenciones', 'empresa_id', 'Multi-empresa en retenciones emitidas'),
    ('retenciones', 'rol', 'Rol agente/sujeto (GT R1)'),
    ('retenciones', 'comprobante_periodo', 'Período AAAAMM (GT)'),
    ('retenciones', 'declarada_at', 'Marca de declaración (GT)'),
    ('retenciones', 'documento_id', 'Vínculo a retencion_documentos (GT)'),
    ('retenciones', 'comprobante_path', 'Ruta PDF comprobante firmado'),
    ('retencion_empresas_receptoras', 'logo_url', 'Logo por empresa en PDFs'),
    ('retencion_empresas_receptoras', 'es_agente_iva', 'Régimen IVA por empresa'),
    ('retencion_empresas_receptoras', 'es_contribuyente_especial', 'Contribuyente especial por empresa'),
    ('retencion_empresas_receptoras', 'retiene_islr', 'Régimen ISLR por empresa'),
    ('retencion_empresas_receptoras', 'retiene_municipal', 'Régimen ISAE por empresa'),
    ('retencion_empresas_receptoras', 'pct_iva_general', '% IVA por defecto por empresa'),
    ('retencion_empresas_receptoras', 'imprimir_original_y_copia', 'Doble copia PDF por empresa'),
    ('retencion_facturas_externas', 'empresa_id', 'FK lógica a empresa receptora'),
    ('retencion_facturas_externas', 'empresa_nombre', 'Nombre visible de empresa'),
    ('retencion_facturas_externas', 'descripcion', 'Observación/descripción ampliada'),
    ('retencion_facturas_externas', 'eliminado_en', 'Papelera soft-delete'),
    ('retencion_facturas_externas', 'eliminado_por', 'Actor papelera'),
    ('retencion_facturas_externas', 'eliminado_motivo', 'Motivo papelera'),
    ('ordenes', 'retenciones', 'JSONB retenciones por tipo en Compras'),
    ('ordenes', 'retencion_momento', 'antes | despues'),
    ('ordenes', 'retencion_hecha_en', 'Marca de retención realizada'),
    ('ordenes', 'retencion_previa', 'Descuento retenido antes de pagar')
),
columnas_criticas_estado AS (
  SELECT
    cc.tabla,
    cc.columna,
    cc.proposito,
    ic.column_name IS NOT NULL AS existe,
    ic.udt_name,
    ic.is_nullable,
    ic.column_default
  FROM columnas_criticas cc
  LEFT JOIN information_schema.columns ic
    ON ic.table_schema = 'public'
   AND ic.table_name = cc.tabla
   AND ic.column_name = cc.columna
),

-- ------------------------------------------------------------
-- E. Buckets de Storage (seguro con to_regclass)
-- ------------------------------------------------------------
buckets_esperados (nombre) AS (
  VALUES
    ('compras-oc'),
    ('retenciones-facturas-externas'),
    ('retenciones-logos'),
    ('comprobantes')
),
buckets_xml AS (
  SELECT x.val
  FROM (SELECT 1) _
  LEFT JOIN LATERAL xmltable(
    '/row'
    PASSING CASE
      WHEN to_regclass('storage.buckets') IS NOT NULL THEN
        query_to_xml(
          'SELECT coalesce(jsonb_agg(jsonb_build_object(''id'', id, ''name'', name, ''public'', public, ''file_size_limit'', file_size_limit, ''allowed_mime_types'', allowed_mime_types))::text, ''[]'') AS val FROM storage.buckets',
          false, true, ''
        )
    END
    COLUMNS val text PATH 'val'
  ) x ON true
),
buckets_parsed AS (
  SELECT
    be.nombre,
    b.item IS NOT NULL AS existe,
    b.item->>'public' AS es_publico,
    b.item->>'file_size_limit' AS size_limit,
    b.item->>'allowed_mime_types' AS mime_types
  FROM buckets_esperados be
  CROSS JOIN buckets_xml bx
  LEFT JOIN LATERAL jsonb_array_elements(coalesce(bx.val::jsonb, '[]'::jsonb)) b(item)
    ON b.item->>'id' = be.nombre OR b.item->>'name' = be.nombre
),

-- ------------------------------------------------------------
-- F. Snapshots no sensibles de configuración y resúmenes operativos
-- ------------------------------------------------------------
snap_config AS (
  SELECT x.val
  FROM (SELECT 1) _
  LEFT JOIN LATERAL xmltable(
    '/row'
    PASSING CASE
      WHEN to_regclass('public.config') IS NOT NULL THEN
        query_to_xml(
          'SELECT coalesce(jsonb_agg(jsonb_build_object(''key'', key, ''value'', value))::text, ''[]'') AS val FROM public.config WHERE key IN (''retenciones.parametros'', ''compras.revision_almacen'')',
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
            ''empresa_rif'', to_jsonb(t)->''empresa_rif'',
            ''empresa_nombre'', to_jsonb(t)->''empresa_nombre'',
            ''es_agente_iva'', to_jsonb(t)->''es_agente_iva'',
            ''es_contribuyente_especial'', to_jsonb(t)->''es_contribuyente_especial'',
            ''pct_iva_defecto'', to_jsonb(t)->''pct_iva_defecto'',
            ''ut_actual'', to_jsonb(t)->''ut_actual'',
            ''tiene_logo'', nullif(to_jsonb(t)->>''logo_url'', '''') IS NOT NULL,
            ''tiene_firma'', nullif(to_jsonb(t)->>''firma_url'', '''') IS NOT NULL,
            ''tiene_sello'', nullif(to_jsonb(t)->>''sello_url'', '''') IS NOT NULL
          ))::text, ''[]'') AS val FROM public.retencion_config t',
          false, true, ''
        )
    END
    COLUMNS val text PATH 'val'
  ) x ON true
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
            ''nombre_corto'', to_jsonb(t)->''nombre_corto'',
            ''rif'', to_jsonb(t)->''rif'',
            ''activo'', to_jsonb(t)->''activo'',
            ''es_agente_iva'', to_jsonb(t)->''es_agente_iva'',
            ''es_contribuyente_especial'', to_jsonb(t)->''es_contribuyente_especial'',
            ''retiene_islr'', to_jsonb(t)->''retiene_islr'',
            ''retiene_municipal'', to_jsonb(t)->''retiene_municipal'',
            ''pct_iva_general'', to_jsonb(t)->''pct_iva_general''
          ) ORDER BY to_jsonb(t)->''orden'')::text, ''[]'') AS val FROM public.retencion_empresas_receptoras t',
          false, true, ''
        )
    END
    COLUMNS val text PATH 'val'
  ) x ON true
),
snap_retenciones AS (
  SELECT x.val
  FROM (SELECT 1) _
  LEFT JOIN LATERAL xmltable(
    '/row'
    PASSING CASE
      WHEN to_regclass('public.retenciones') IS NOT NULL THEN
        query_to_xml(
          'SELECT jsonb_build_object(
            ''total'', count(*),
            ''anuladas_flag'', count(*) FILTER (WHERE coalesce((to_jsonb(t)->>''anulada'')::boolean, false) OR to_jsonb(t)->>''estado'' = ''anulada''),
            ''con_empresa_id'', count(*) FILTER (WHERE nullif(to_jsonb(t)->>''empresa_id'', '''') IS NOT NULL),
            ''con_documento_id'', count(*) FILTER (WHERE nullif(to_jsonb(t)->>''documento_id'', '''') IS NOT NULL),
            ''con_comprobante_path'', count(*) FILTER (WHERE nullif(to_jsonb(t)->>''comprobante_path'', '''') IS NOT NULL),
            ''por_tipo'', (SELECT coalesce(jsonb_object_agg(k, n), ''{}''::jsonb) FROM (SELECT coalesce(to_jsonb(x)->>''tipo'', ''null'') AS k, count(*) AS n FROM public.retenciones x GROUP BY 1) s1),
            ''por_direccion'', (SELECT coalesce(jsonb_object_agg(k, n), ''{}''::jsonb) FROM (SELECT coalesce(to_jsonb(x)->>''direccion'', ''null'') AS k, count(*) AS n FROM public.retenciones x GROUP BY 1) s2),
            ''fecha_min'', min(to_jsonb(t)->>''fecha_emision''),
            ''fecha_max'', max(to_jsonb(t)->>''fecha_emision'')
          )::text AS val FROM public.retenciones t',
          false, true, ''
        )
    END
    COLUMNS val text PATH 'val'
  ) x ON true
),
snap_conceptos AS (
  SELECT x.val
  FROM (SELECT 1) _
  LEFT JOIN LATERAL xmltable(
    '/row'
    PASSING CASE
      WHEN to_regclass('public.retencion_conceptos') IS NOT NULL THEN
        query_to_xml(
          'SELECT jsonb_build_object(
            ''total'', count(*),
            ''activos'', count(*) FILTER (WHERE coalesce((to_jsonb(t)->>''activo'')::boolean, true)),
            ''por_tipo'', (SELECT coalesce(jsonb_object_agg(k, n), ''{}''::jsonb) FROM (SELECT coalesce(to_jsonb(x)->>''tipo'', ''null'') AS k, count(*) AS n FROM public.retencion_conceptos x GROUP BY 1) s)
          )::text AS val FROM public.retencion_conceptos t',
          false, true, ''
        )
    END
    COLUMNS val text PATH 'val'
  ) x ON true
),
snap_buzon AS (
  SELECT x.val
  FROM (SELECT 1) _
  LEFT JOIN LATERAL xmltable(
    '/row'
    PASSING CASE
      WHEN to_regclass('public.retencion_facturas_externas') IS NOT NULL THEN
        query_to_xml(
          'SELECT jsonb_build_object(
            ''total'', count(*),
            ''activas'', count(*) FILTER (WHERE nullif(to_jsonb(t)->>''eliminado_en'', '''') IS NULL),
            ''en_papelera'', count(*) FILTER (WHERE nullif(to_jsonb(t)->>''eliminado_en'', '''') IS NOT NULL),
            ''con_empresa_id'', count(*) FILTER (WHERE nullif(to_jsonb(t)->>''empresa_id'', '''') IS NOT NULL),
            ''por_estado'', (SELECT coalesce(jsonb_object_agg(k, n), ''{}''::jsonb) FROM (SELECT coalesce(to_jsonb(x)->>''estado'', ''null'') AS k, count(*) AS n FROM public.retencion_facturas_externas x GROUP BY 1) s1),
            ''por_empresa'', (SELECT coalesce(jsonb_object_agg(k, n), ''{}''::jsonb) FROM (SELECT coalesce(to_jsonb(x)->>''empresa'', ''null'') AS k, count(*) AS n FROM public.retencion_facturas_externas x GROUP BY 1) s2)
          )::text AS val FROM public.retencion_facturas_externas t',
          false, true, ''
        )
    END
    COLUMNS val text PATH 'val'
  ) x ON true
),
snap_reintegros AS (
  SELECT x.val
  FROM (SELECT 1) _
  LEFT JOIN LATERAL xmltable(
    '/row'
    PASSING CASE
      WHEN to_regclass('public.compras_reintegros') IS NOT NULL THEN
        query_to_xml(
          'SELECT jsonb_build_object(
            ''total'', count(*),
            ''por_estado'', (SELECT coalesce(jsonb_object_agg(k, n), ''{}''::jsonb) FROM (SELECT coalesce(to_jsonb(x)->>''estado'', ''null'') AS k, count(*) AS n FROM public.compras_reintegros x GROUP BY 1) s)
          )::text AS val FROM public.compras_reintegros t',
          false, true, ''
        )
    END
    COLUMNS val text PATH 'val'
  ) x ON true
),
snap_ordenes_ret AS (
  SELECT x.val
  FROM (SELECT 1) _
  LEFT JOIN LATERAL xmltable(
    '/row'
    PASSING CASE
      WHEN to_regclass('public.ordenes') IS NOT NULL THEN
        query_to_xml(
          'SELECT jsonb_build_object(
            ''total_ordenes'', count(*),
            ''con_retencion_momento'', count(*) FILTER (WHERE nullif(to_jsonb(t)->>''retencion_momento'', '''') IS NOT NULL),
            ''momento_antes'', count(*) FILTER (WHERE to_jsonb(t)->>''retencion_momento'' = ''antes''),
            ''momento_despues'', count(*) FILTER (WHERE to_jsonb(t)->>''retencion_momento'' = ''despues''),
            ''retencion_hecha_en'', count(*) FILTER (WHERE nullif(to_jsonb(t)->>''retencion_hecha_en'', '''') IS NOT NULL),
            ''con_retenciones_jsonb'', count(*) FILTER (WHERE to_jsonb(t)->''retenciones'' IS NOT NULL AND to_jsonb(t)->''retenciones'' <> ''null''::jsonb),
            ''con_retencion_previa'', count(*) FILTER (WHERE to_jsonb(t)->''retencion_previa'' IS NOT NULL AND to_jsonb(t)->''retencion_previa'' <> ''null''::jsonb),
            ''con_comprobante_retencion_path'', count(*) FILTER (WHERE nullif(to_jsonb(t)->>''comprobante_retencion_path'', '''') IS NOT NULL)
          )::text AS val FROM public.ordenes t',
          false, true, ''
        )
    END
    COLUMNS val text PATH 'val'
  ) x ON true
),
snap_roles_push AS (
  SELECT
    xr.val AS rol_facturas,
    xp.val AS permisos_facturas,
    xps.val AS push_subs
  FROM (SELECT 1) _
  LEFT JOIN LATERAL xmltable(
    '/row'
    PASSING CASE WHEN to_regclass('public.custom_roles') IS NOT NULL THEN
      query_to_xml('SELECT coalesce(jsonb_agg(to_jsonb(t))::text, ''[]'') AS val FROM public.custom_roles t WHERE to_jsonb(t)->>''key'' = ''facturas''', false, true, '')
    END COLUMNS val text PATH 'val'
  ) xr ON true
  LEFT JOIN LATERAL xmltable(
    '/row'
    PASSING CASE WHEN to_regclass('public.roles_permisos') IS NOT NULL THEN
      query_to_xml('SELECT coalesce(jsonb_agg(to_jsonb(t))::text, ''[]'') AS val FROM public.roles_permisos t WHERE to_jsonb(t)->>''role'' = ''facturas''', false, true, '')
    END COLUMNS val text PATH 'val'
  ) xp ON true
  LEFT JOIN LATERAL xmltable(
    '/row'
    PASSING CASE WHEN to_regclass('public.push_subscriptions') IS NOT NULL THEN
      query_to_xml('SELECT jsonb_build_object(''total'', count(*), ''activas'', count(*) FILTER (WHERE coalesce((to_jsonb(t)->>''activo'')::boolean, true)))::text AS val FROM public.push_subscriptions t', false, true, '')
    END COLUMNS val text PATH 'val'
  ) xps ON true
),
snap_periodos_imgs AS (
  SELECT
    xp.val AS periodos,
    xi.val AS agente_imagenes
  FROM (SELECT 1) _
  LEFT JOIN LATERAL xmltable(
    '/row'
    PASSING CASE WHEN to_regclass('public.retencion_periodos') IS NOT NULL THEN
      query_to_xml(
        'SELECT jsonb_build_object(
          ''total'', count(*),
          ''por_impuesto'', (SELECT coalesce(jsonb_object_agg(k, n), ''{}''::jsonb) FROM (SELECT coalesce(to_jsonb(x)->>''impuesto_clave'', to_jsonb(x)->>''impuesto'', ''null'') AS k, count(*) AS n FROM public.retencion_periodos x GROUP BY 1) s1),
          ''por_estado'', (SELECT coalesce(jsonb_object_agg(k, n), ''{}''::jsonb) FROM (SELECT coalesce(to_jsonb(x)->>''estado'', ''null'') AS k, count(*) AS n FROM public.retencion_periodos x GROUP BY 1) s2)
        )::text AS val FROM public.retencion_periodos t',
        false, true, ''
      )
    END COLUMNS val text PATH 'val'
  ) xp ON true
  LEFT JOIN LATERAL xmltable(
    '/row'
    PASSING CASE WHEN to_regclass('public.retencion_agente_imagenes') IS NOT NULL THEN
      query_to_xml(
        'SELECT jsonb_build_object(
          ''total'', count(*),
          ''activas'', count(*) FILTER (WHERE coalesce((to_jsonb(t)->>''activo'')::boolean, true)),
          ''por_clase'', (SELECT coalesce(jsonb_object_agg(k, n), ''{}''::jsonb) FROM (SELECT coalesce(to_jsonb(x)->>''clase'', ''null'') AS k, count(*) AS n FROM public.retencion_agente_imagenes x GROUP BY 1) s)
        )::text AS val FROM public.retencion_agente_imagenes t',
        false, true, ''
      )
    END COLUMNS val text PATH 'val'
  ) xi ON true
),

-- ------------------------------------------------------------
-- G. Evaluación automática de capacidades (alineada a disponibilidad.ts)
-- ------------------------------------------------------------
capacidades AS (
  SELECT
    (SELECT count(*) FILTER (WHERE existe AND grupo = '1-Core MGG') FROM tablas_estado) AS core_ok,
    (SELECT count(*) FILTER (WHERE existe AND grupo = '3-Motor Fiscal GT') FROM tablas_estado) AS gt_tablas_ok,
    (SELECT count(*) FILTER (WHERE grupo = '3-Motor Fiscal GT') FROM tablas_estado) AS gt_tablas_total,
    (SELECT count(*) FILTER (WHERE firmas_count > 0 AND grupo = '2-Motor Fiscal GT') FROM rpcs_estado) AS gt_rpcs_ok,
    (SELECT count(*) FILTER (WHERE grupo = '2-Motor Fiscal GT') FROM rpcs_estado) AS gt_rpcs_total,
    (SELECT count(*) FILTER (WHERE existe) FROM vistas_estado) AS vistas_ok,
    (SELECT existe FROM tablas_estado WHERE nombre = 'retencion_empresas_receptoras') AS has_empresas,
    (SELECT existe FROM tablas_estado WHERE nombre = 'retencion_facturas_externas') AS has_buzon,
    (SELECT existe FROM tablas_estado WHERE nombre = 'ret_factura_adjuntos_por_vaciar') AS has_cola_vaciar,
    (SELECT existe FROM tablas_estado WHERE nombre = 'retencion_numeros') AS has_v2r,
    (SELECT existe FROM tablas_estado WHERE nombre = 'retencion_documento_origenes') AS has_p03,
    (SELECT existe FROM tablas_estado WHERE nombre = 'retencion_agente_condiciones') AS has_condiciones,
    (SELECT existe FROM tablas_estado WHERE nombre = 'compras_reintegros') AS has_reintegros,
    (SELECT existe FROM tablas_estado WHERE nombre = 'push_subscriptions') AS has_push,
    (SELECT existe FROM buckets_parsed WHERE nombre = 'retenciones-facturas-externas') AS has_bucket_buzon,
    (SELECT existe FROM buckets_parsed WHERE nombre = 'retenciones-logos') AS has_bucket_logos,
    (SELECT existe FROM buckets_parsed WHERE nombre = 'compras-oc') AS has_bucket_oc,
    (SELECT existe FROM columnas_criticas_estado WHERE tabla = 'retenciones' AND columna = 'empresa_id') AS ret_tiene_empresa_id,
    (SELECT existe FROM columnas_criticas_estado WHERE tabla = 'retencion_facturas_externas' AND columna = 'empresa_id') AS buzon_tiene_empresa_id,
    (SELECT existe FROM columnas_criticas_estado WHERE tabla = 'retencion_facturas_externas' AND columna = 'eliminado_en') AS buzon_tiene_papelera,
    (SELECT firmas_count > 0 FROM rpcs_estado WHERE nombre = 'ret_factura_papelera') AS has_rpc_papelera,
    (SELECT firmas_count > 0 FROM rpcs_estado WHERE nombre = 'ret_factura_vaciar_papelera') AS has_rpc_vaciar,
    (SELECT firmas_count > 0 FROM rpcs_estado WHERE nombre = 'conciliacion_entradas_reintegros') AS has_rpc_reintegros,
    (SELECT firmas_count > 0 FROM rpcs_estado WHERE nombre = 'compras_marcar_retencion') AS has_rpc_marcar_ret
),

-- ------------------------------------------------------------
-- H. Salida unificada
-- ------------------------------------------------------------
reporte AS (
  -- 1. Resumen de capacidades
  SELECT 10 AS orden, '1. RESUMEN CAPACIDADES' AS seccion, 'Arquitectura Fiscal' AS objeto,
    CASE
      WHEN core_ok = 3 AND gt_tablas_ok = 0 THEN 'MGG NATIVO (sin tablas R1-R13 de GT)'
      WHEN core_ok = 3 AND gt_tablas_ok = gt_tablas_total THEN 'GT COMPLETO / UNIFICADO'
      ELSE 'HÍBRIDO / PARCIAL'
    END AS estatus,
    format('Core MGG=%s/3 | Tablas GT=%s/%s | RPCs GT=%s/%s | Vistas=%s/5',
      core_ok, gt_tablas_ok, gt_tablas_total, gt_rpcs_ok, gt_rpcs_total, vistas_ok) AS detalle
  FROM capacidades

  UNION ALL
  SELECT 11, '1. RESUMEN CAPACIDADES', 'Multi-empresa',
    CASE
      WHEN has_empresas AND ret_tiene_empresa_id AND buzon_tiene_empresa_id THEN 'COMPLETO EN BD'
      WHEN has_empresas THEN 'PARCIAL (catálogo existe; falta retenciones.empresa_id)'
      ELSE 'PENDIENTE'
    END,
    format('retencion_empresas_receptoras=%s | retenciones.empresa_id=%s | buzon.empresa_id=%s | retencion_agente_condiciones=%s',
      has_empresas, ret_tiene_empresa_id, buzon_tiene_empresa_id, has_condiciones)
  FROM capacidades

  UNION ALL
  SELECT 12, '1. RESUMEN CAPACIDADES', 'Buzón Móvil + Papelera',
    CASE
      WHEN has_buzon AND has_bucket_buzon AND buzon_tiene_papelera AND has_rpc_papelera AND has_rpc_vaciar AND has_cola_vaciar THEN 'OPERATIVO COMPLETO'
      WHEN has_buzon THEN 'PARCIAL'
      ELSE 'NO INSTALADO'
    END,
    format('tabla=%s | bucket_buzon=%s | papelera_cols=%s | rpcs_papelera=(%s/%s) | cola_vaciar=%s',
      has_buzon, has_bucket_buzon, buzon_tiene_papelera, has_rpc_papelera, has_rpc_vaciar, has_cola_vaciar)
  FROM capacidades

  UNION ALL
  SELECT 13, '1. RESUMEN CAPACIDADES', 'Reintegros + Compras Flujo Retención',
    CASE WHEN has_reintegros AND has_rpc_reintegros AND has_rpc_marcar_ret THEN 'OPERATIVO COMPLETO' ELSE 'PARCIAL / REVISAR' END,
    format('compras_reintegros=%s | conciliacion_entradas_reintegros=%s | compras_marcar_retencion=%s',
      has_reintegros, has_rpc_reintegros, has_rpc_marcar_ret)
  FROM capacidades

  UNION ALL
  SELECT 14, '1. RESUMEN CAPACIDADES', 'Storage + V2R + P03 + Push',
    'INFO',
    format('bucket_oc=%s | bucket_logos=%s | V2R(retencion_numeros)=%s | P03(doc_origenes)=%s | push_subscriptions=%s',
      has_bucket_oc, has_bucket_logos, has_v2r, has_p03, has_push)
  FROM capacidades

  -- 2. Tablas
  UNION ALL
  SELECT
    20 AS orden,
    '2. TABLAS (' || grupo || ')' AS seccion,
    nombre AS objeto,
    CASE WHEN existe THEN 'EXISTE' ELSE 'NO EXISTE' END AS estatus,
    CASE
      WHEN existe THEN format('filas=%s | rls=%s | policies=%s | realtime=%s',
        coalesce(filas, '?'),
        CASE WHEN rls_activo THEN 'ON' ELSE 'OFF' END,
        num_policies,
        CASE WHEN en_realtime THEN 'SI' ELSE 'NO' END)
      ELSE 'Tabla ausente en schema public'
    END AS detalle
  FROM tablas_estado

  -- 3. Vistas
  UNION ALL
  SELECT
    30,
    '3. VISTAS',
    nombre,
    CASE WHEN existe THEN 'EXISTE' ELSE 'NO EXISTE' END,
    CASE WHEN existe THEN 'relkind=' || relkind::text ELSE 'Vista ausente en schema public' END
  FROM vistas_estado

  -- 4. Columnas críticas e inventario de columnas
  UNION ALL
  SELECT
    40,
    '4A. COLUMNAS CRÍTICAS',
    tabla || '.' || columna,
    CASE WHEN existe THEN 'EXISTE' ELSE 'FALTA' END,
    CASE
      WHEN existe THEN format('tipo=%s | nullable=%s | default=%s | uso=%s', udt_name, is_nullable, coalesce(column_default, 'null'), proposito)
      ELSE 'No existe · Uso: ' || proposito
    END
  FROM columnas_criticas_estado

  UNION ALL
  SELECT
    41,
    '4B. COLUMNAS COMPLETAS',
    table_name,
    total_cols::text || ' cols',
    lista_columnas
  FROM columnas_por_tabla

  UNION ALL
  SELECT
    42,
    '4C. COLUMNAS INTEGRACIÓN',
    table_name,
    'SELECCIÓN',
    cols
  FROM columnas_filtradas_integracion

  -- 5. Índices en tablas clave
  UNION ALL
  SELECT
    50,
    '5. ÍNDICES',
    tablename::text || '.' || indexname::text,
    'INDEX',
    indexdef::text
  FROM pg_indexes
  WHERE schemaname = 'public'
    AND (tablename LIKE 'retencion%' OR tablename LIKE 'ret\_%' ESCAPE '\' OR tablename = 'compras_reintegros')

  -- 6. RPCs / Funciones esperadas y extras
  UNION ALL
  SELECT
    60,
    '6A. RPCs (' || grupo || ')',
    nombre,
    CASE WHEN firmas_count > 0 THEN format('OK (%s)', firmas_count) ELSE 'NO EXISTE' END,
    coalesce(firmas, 'Función no encontrada en public')
  FROM rpcs_estado

  UNION ALL
  SELECT
    61,
    '6B. RPCs EXTRA RETENCIONES',
    nombre::text,
    'EXTRA',
    format('%s(%s) -> %s [definer=%s]', nombre, args, ret, secdef)
  FROM rpcs_extra

  -- 7. Triggers
  UNION ALL
  SELECT
    70,
    '7. TRIGGERS',
    c.relname::text || '.' || t.tgname::text,
    CASE WHEN t.tgenabled = 'D' THEN 'DESHABILITADO' ELSE 'ACTIVO' END,
    pg_get_triggerdef(t.oid)
  FROM pg_trigger t
  JOIN pg_class c ON c.oid = t.tgrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND NOT t.tgisinternal
    AND (
      c.relname LIKE 'retencion%'
      OR c.relname LIKE 'ret\_%' ESCAPE '\'
      OR c.relname = 'compras_reintegros'
      OR (c.relname = 'ordenes' AND t.tgname ILIKE '%ret%')
    )

  -- 8. Políticas RLS
  UNION ALL
  SELECT
    80,
    '8A. RLS TABLAS',
    p.tablename::text || ' :: ' || p.policyname::text,
    format('%s (%s)', p.cmd, p.permissive),
    format('roles=%s | using=%s | check=%s',
      array_to_string(p.roles, ','),
      coalesce(p.qual, 'null'),
      coalesce(p.with_check, 'null'))
  FROM pg_policies p
  WHERE p.schemaname = 'public'
    AND (
      p.tablename LIKE 'retencion%'
      OR p.tablename LIKE 'ret\_%' ESCAPE '\'
      OR p.tablename = 'compras_reintegros'
    )

  UNION ALL
  SELECT
    81,
    '8B. RLS STORAGE',
    'storage.objects :: ' || p.policyname::text,
    format('%s (%s)', p.cmd, p.permissive),
    format('roles=%s | using=%s | check=%s',
      array_to_string(p.roles, ','),
      coalesce(p.qual, 'null'),
      coalesce(p.with_check, 'null'))
  FROM pg_policies p
  WHERE p.schemaname = 'storage'
    AND p.tablename = 'objects'
    AND (
      coalesce(p.qual, '') || ' ' || coalesce(p.with_check, '') || ' ' || p.policyname::text
    ) ~* '(retencion|ret_|facturas_externas|compras-oc|comprobantes)'

  -- 9. Buckets de Storage
  UNION ALL
  SELECT
    90,
    '9. STORAGE BUCKETS',
    nombre,
    CASE WHEN existe THEN 'EXISTE' ELSE 'NO EXISTE' END,
    CASE
      WHEN existe THEN format('public=%s | size_limit=%s | mimes=%s',
        coalesce(es_publico, 'null'),
        coalesce(size_limit, 'null'),
        coalesce(mime_types, 'null'))
      ELSE 'Bucket no creado en storage.buckets'
    END
  FROM buckets_parsed

  -- 10. Snapshots de datos / configuración (sin secretos)
  UNION ALL
  SELECT 100, '10. SNAPSHOT DATOS', 'config (retenciones.parametros / revision_almacen)',
    CASE WHEN val IS NULL THEN 'SIN TABLA' ELSE 'OK' END, coalesce(val, 'null')
  FROM snap_config

  UNION ALL
  SELECT 101, '10. SNAPSHOT DATOS', 'retencion_config',
    CASE WHEN val IS NULL THEN 'SIN TABLA' ELSE 'OK' END, coalesce(val, 'null')
  FROM snap_ret_config

  UNION ALL
  SELECT 102, '10. SNAPSHOT DATOS', 'retencion_empresas_receptoras',
    CASE WHEN val IS NULL THEN 'SIN TABLA' ELSE 'OK' END, coalesce(val, 'null')
  FROM snap_empresas

  UNION ALL
  SELECT 103, '10. SNAPSHOT DATOS', 'retenciones (resumen)',
    CASE WHEN val IS NULL THEN 'SIN TABLA' ELSE 'OK' END, coalesce(val, 'null')
  FROM snap_retenciones

  UNION ALL
  SELECT 104, '10. SNAPSHOT DATOS', 'retencion_conceptos (resumen)',
    CASE WHEN val IS NULL THEN 'SIN TABLA' ELSE 'OK' END, coalesce(val, 'null')
  FROM snap_conceptos

  UNION ALL
  SELECT 105, '10. SNAPSHOT DATOS', 'retencion_facturas_externas (resumen)',
    CASE WHEN val IS NULL THEN 'SIN TABLA' ELSE 'OK' END, coalesce(val, 'null')
  FROM snap_buzon

  UNION ALL
  SELECT 106, '10. SNAPSHOT DATOS', 'compras_reintegros (resumen)',
    CASE WHEN val IS NULL THEN 'SIN TABLA' ELSE 'OK' END, coalesce(val, 'null')
  FROM snap_reintegros

  UNION ALL
  SELECT 107, '10. SNAPSHOT DATOS', 'ordenes · campos de retención (resumen)',
    CASE WHEN val IS NULL THEN 'SIN TABLA' ELSE 'OK' END, coalesce(val, 'null')
  FROM snap_ordenes_ret

  UNION ALL
  SELECT 108, '10. SNAPSHOT DATOS', 'Rol facturas y Web Push',
    'OK',
    format('custom_roles=%s | roles_permisos=%s | push_subscriptions=%s',
      coalesce(rol_facturas, 'sin_tabla'),
      coalesce(permisos_facturas, 'sin_tabla'),
      coalesce(push_subs, 'sin_tabla'))
  FROM snap_roles_push

  UNION ALL
  SELECT 109, '10. SNAPSHOT DATOS', 'retencion_periodos y retencion_agente_imagenes',
    'OK',
    format('retencion_periodos=%s | retencion_agente_imagenes=%s',
      coalesce(periodos, 'sin_tabla'),
      coalesce(agente_imagenes, 'sin_tabla'))
  FROM snap_periodos_imgs
)
SELECT seccion, objeto, estatus, detalle
FROM reporte
ORDER BY orden, seccion, objeto;
