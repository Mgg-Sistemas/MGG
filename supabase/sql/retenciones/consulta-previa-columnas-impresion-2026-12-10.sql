-- Versión: retenciones-columnas-impresion-2026-12-10 v1.0 / CONSULTA PREVIA
-- Creado: 2026-12-10 (America/Caracas).
-- Ejecutado: 2026-12-10 16:50:50 America/Caracas; resultado confirmado por el usuario.
-- Aplicado: no aplica; esta consulta NO modifica la base.
-- Solo estructura, funciones de registro/validación y configuración de formatos.
-- No consulta nombres, RIF, importes ni documentos de contribuyentes.
-- Si falla o excede el tiempo, no hay cambios que revertir.
BEGIN TRANSACTION READ ONLY;
SET LOCAL statement_timeout = '15s';
SET LOCAL lock_timeout = '3s';

WITH estructuras AS (
  SELECT table_name AS tabla, column_name AS columna, data_type AS tipo,
         is_nullable AS permite_nulo, column_default AS valor_por_defecto
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name IN ('retenciones', 'retencion_documentos', 'retencion_formatos')
), funciones AS (
  SELECT p.oid::regprocedure::text AS funcion, pg_get_functiondef(p.oid) AS definicion
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.prokind = 'f'
    AND (p.proname LIKE 'retencion_formato%'
      OR p.proname IN ('retencion_registrar', 'retencion_actualizar', 'retencion_editar')
      OR p.oid IN (
        SELECT t.tgfoid FROM pg_trigger t
        JOIN pg_class c ON c.oid = t.tgrelid
        JOIN pg_namespace ns ON ns.oid = c.relnamespace
        WHERE ns.nspname = 'public' AND NOT t.tgisinternal
          AND c.relname IN ('retencion_formatos', 'retenciones')
      ))
), restricciones AS (
  SELECT c.relname AS tabla, con.conname AS nombre,
         pg_get_constraintdef(con.oid) AS definicion
  FROM pg_constraint con
  JOIN pg_class c ON c.oid = con.conrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname = 'retencion_formatos'
)
SELECT jsonb_build_object(
  'version', 'retenciones-columnas-impresion-2026-12-10 v1.0',
  'solo_lectura', true,
  'consultado_en', current_timestamp,
  'columnas', COALESCE((SELECT jsonb_agg(to_jsonb(e) ORDER BY tabla, columna) FROM estructuras e), '[]'::jsonb),
  'funciones', COALESCE((SELECT jsonb_agg(to_jsonb(f) ORDER BY funcion) FROM funciones f), '[]'::jsonb),
  'restricciones', COALESCE((SELECT jsonb_agg(to_jsonb(r) ORDER BY nombre) FROM restricciones r), '[]'::jsonb)
) AS consulta_previa_columnas_impresion;

ROLLBACK;
