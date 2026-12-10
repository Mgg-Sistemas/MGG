-- Versión: retenciones-datos-impresion-2026-12-10 v1.0 / CONSULTA PREVIA COMPLEMENTARIA
-- Creado: 2026-12-10 (America/Caracas).
-- Ejecutado: 2026-12-10; resultado confirmado por el usuario.
-- Aplicado: no aplica; solo lectura. No consulta registros de contribuyentes.
BEGIN TRANSACTION READ ONLY;
SET LOCAL statement_timeout = '15s';
SET LOCAL lock_timeout = '3s';
SELECT p.oid::regprocedure::text AS funcion, pg_get_functiondef(p.oid) AS definicion
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.prokind = 'f'
  AND p.proname IN ('retencion_insertar_fila', 'retencion_campos_impresos');
ROLLBACK;
