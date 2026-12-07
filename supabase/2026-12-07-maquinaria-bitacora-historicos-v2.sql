-- ============================================================================
-- Maquinaria · Históricos de Bitácora v2 (Paridad completa con Drive de Flota)
-- Agrega:
--   - costo_bs: monto simultáneo en Bolívares (junto con USD)
--   - numero_factura: número de factura escrito (independiente del archivo)
--   - kilometraje / horometro: lectura al momento del servicio histórico
-- ============================================================================

ALTER TABLE public.maquinaria_bitacora_historicos
  ADD COLUMN IF NOT EXISTS costo_bs numeric(14, 2),
  ADD COLUMN IF NOT EXISTS numero_factura text,
  ADD COLUMN IF NOT EXISTS kilometraje numeric(14, 2),
  ADD COLUMN IF NOT EXISTS horometro numeric(14, 2);
