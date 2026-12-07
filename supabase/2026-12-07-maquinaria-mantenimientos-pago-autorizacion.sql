-- ============================================================================
-- Maquinaria · Bitácora · Campos de pago, factura y autorización
-- Permite registrar desde Bitácora (+ Nuevo registro):
--   - N° de ref. de pago (ref_pago)
--   - N° de factura (numero_factura)
--   - Monto + Moneda (monto, moneda)
--   - Quién hizo la solicitud (solicitado_por)
--   - Quién autorizó (autorizado_por)
-- ============================================================================

ALTER TABLE public.maquinaria_mantenimientos
  ADD COLUMN IF NOT EXISTS ref_pago text,
  ADD COLUMN IF NOT EXISTS numero_factura text,
  ADD COLUMN IF NOT EXISTS monto numeric(14, 2),
  ADD COLUMN IF NOT EXISTS moneda text DEFAULT 'USD',
  ADD COLUMN IF NOT EXISTS solicitado_por text,
  ADD COLUMN IF NOT EXISTS autorizado_por text;

ALTER TABLE public.maquinaria_bitacora_historicos
  ADD COLUMN IF NOT EXISTS autorizado_por text;
