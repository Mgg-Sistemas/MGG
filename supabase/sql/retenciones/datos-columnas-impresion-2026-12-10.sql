-- Versión: retenciones-datos-columnas-2026-12-10 v1.0
-- Creado: 2026-12-10 (America/Caracas).
-- Aplicado: 2026-12-10 17:01:54 America/Caracas (21:01:54 UTC).
-- Confirmación del usuario: versión v1.0, protege_columnas = true.
-- Consultas previas verificadas por el usuario el 2026-12-10:
--   consulta-previa-columnas-impresion-2026-12-10.sql
--   consulta-previa-datos-impresion-2026-12-10.sql
-- Agrega tres datos independientes sin modificar registros anteriores.
-- Conserva permisos, numeración, validaciones y protección de comprobantes.
-- Todo es una transacción: cualquier error revierte TODOS estos cambios.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $precondiciones$
BEGIN
  IF to_regclass('public.retenciones') IS NULL
     OR to_regprocedure('public.retencion_registrar(jsonb,text,text,text,boolean,boolean)') IS NULL
     OR to_regprocedure('public.retencion_insertar_fila(jsonb)') IS NULL
     OR to_regprocedure('public.retencion_campos_impresos(jsonb)') IS NULL THEN
    RAISE EXCEPTION 'Falta el esquema verificado de retenciones. No se aplica ningún cambio.';
  END IF;
END $precondiciones$;

ALTER TABLE public.retenciones
  ADD COLUMN IF NOT EXISTS impuesto_causado numeric,
  ADD COLUMN IF NOT EXISTS monto_sin_derecho_credito_iva numeric,
  ADD COLUMN IF NOT EXISTS operacion_numero integer;

DO $columnas$
DECLARE c record;
BEGIN
  FOR c IN SELECT * FROM (VALUES
    ('impuesto_causado', 'numeric'),
    ('monto_sin_derecho_credito_iva', 'numeric'),
    ('operacion_numero', 'integer')
  ) AS esperadas(nombre, tipo) LOOP
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'retenciones'
        AND column_name = c.nombre AND data_type = c.tipo AND is_nullable = 'YES') THEN
      RAISE EXCEPTION 'La columna % no tiene el tipo esperado. Se revierte la transacción.', c.nombre;
    END IF;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.retenciones'::regclass
    AND conname = 'retenciones_datos_impresion_no_negativos') THEN
    ALTER TABLE public.retenciones ADD CONSTRAINT retenciones_datos_impresion_no_negativos CHECK (
      (impuesto_causado IS NULL OR impuesto_causado >= 0)
      AND (monto_sin_derecho_credito_iva IS NULL OR monto_sin_derecho_credito_iva >= 0)
      AND (operacion_numero IS NULL OR operacion_numero >= 0)
    );
  END IF;
END $columnas$;

-- Modifica únicamente la lista de campos admitidos. No reemplaza la lógica del RPC.
DO $registro$
DECLARE
  def text := pg_get_functiondef('public.retencion_registrar(jsonb,text,text,text,boolean,boolean)'::regprocedure);
  ancla text := $a$'impuesto', 'porcentaje', 'sustraendo', 'monto_retenido', 'observacion'$a$;
BEGIN
  IF position($a$'impuesto_causado'$a$ IN def) = 0
     AND position($a$'monto_sin_derecho_credito_iva'$a$ IN def) = 0 THEN
    IF position(ancla IN def) = 0 THEN
      RAISE EXCEPTION 'Cambió retencion_registrar: revisar su versión. No se aplica ningún cambio.';
    END IF;
    EXECUTE replace(def, ancla,
      $a$'impuesto', 'impuesto_causado', 'monto_sin_derecho_credito_iva', 'porcentaje', 'sustraendo', 'monto_retenido', 'observacion'$a$);
  ELSIF position($a$'impuesto_causado'$a$ IN def) = 0
     OR position($a$'monto_sin_derecho_credito_iva'$a$ IN def) = 0 THEN
    RAISE EXCEPTION 'El RPC contiene una actualización parcial: revisar antes de aplicar.';
  END IF;
END $registro$;

-- Incluye los nuevos importes en la misma protección y trazabilidad de lo impreso.
DO $proteccion$
DECLARE
  def text := pg_get_functiondef('public.retencion_campos_impresos(jsonb)'::regprocedure);
  ancla text := $a$'monto_exento', 'monto_iva_documento'$a$;
BEGIN
  IF position($a$'impuesto_causado'$a$ IN def) = 0
     AND position($a$'monto_sin_derecho_credito_iva'$a$ IN def) = 0 THEN
    IF position(ancla IN def) = 0 THEN
      RAISE EXCEPTION 'Cambió retencion_campos_impresos: revisar su versión. Se revierte todo.';
    END IF;
    EXECUTE replace(def, ancla,
      $a$'monto_exento', 'monto_iva_documento', 'impuesto_causado', 'monto_sin_derecho_credito_iva'$a$);
  ELSIF position($a$'impuesto_causado'$a$ IN def) = 0
     OR position($a$'monto_sin_derecho_credito_iva'$a$ IN def) = 0 THEN
    RAISE EXCEPTION 'La protección de impresión está parcialmente actualizada. Se revierte todo.';
  END IF;
  IF public.retencion_campos_impresos('{"impuesto_causado":23,"monto_sin_derecho_credito_iva":47,"operacion_numero":7}'::jsonb)
       @> '{"impuesto_causado":23,"monto_sin_derecho_credito_iva":47,"operacion_numero":7}'::jsonb IS NOT TRUE THEN
    RAISE EXCEPTION 'No se verificó la protección de los datos nuevos. Se revierte todo.';
  END IF;
END $proteccion$;

NOTIFY pgrst, 'reload schema';
-- Resultado de comprobación, solo lectura. Informar al aplicar para registrar la fecha.
SELECT 'retenciones-datos-columnas-2026-12-10 v1.0' AS version,
       current_timestamp AS verificado_en,
       public.retencion_campos_impresos('{"impuesto_causado":23,"monto_sin_derecho_credito_iva":47,"operacion_numero":7}'::jsonb)
         @> '{"impuesto_causado":23,"monto_sin_derecho_credito_iva":47,"operacion_numero":7}'::jsonb AS protege_columnas;

COMMIT;
