-- ============================================================================
-- Mineral Group Guayana · Maquinaria · Históricos y Correlativos de Bitácora
-- Soporta:
--   1. Carga de data histórica (Mantenimiento y Servicio SRV-XXX / Repuestos COD-XXX)
--   2. Anclas de correlativo sincronizadas con los registros siguientes
--   3. Bucket privado `maquinaria-bitacora-facturas` (PDF e imágenes hasta 10 MB)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.maquinaria_bitacora_historicos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo_reporte text NOT NULL CHECK (tipo_reporte IN ('mantenimiento_servicio', 'repuestos_insumos')),
  correlativo_num integer,
  correlativo_fijo boolean NOT NULL DEFAULT false,
  codigo text NOT NULL DEFAULT '',
  equipo_id uuid NOT NULL REFERENCES public.maquinaria_equipos(id) ON DELETE CASCADE,
  fecha date NOT NULL,
  tipo_mantenimiento text,
  servicio_realizado text,
  taller_o_mecanico text,
  proveedor text,
  solicitado_por text,
  analista_solicitud text,
  costo numeric(14, 2),
  moneda text NOT NULL DEFAULT 'USD',
  datos_pago text,
  numero_comprobante text,
  fecha_proximo_mantenimiento date,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  factura_bucket text,
  factura_path text,
  factura_nombre text,
  notas text,
  created_by text,
  actor_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_maq_bit_hist_equipo_tipo_fecha
  ON public.maquinaria_bitacora_historicos (equipo_id, tipo_reporte, fecha DESC);

CREATE INDEX IF NOT EXISTS idx_maq_bit_hist_tipo_codigo
  ON public.maquinaria_bitacora_historicos (tipo_reporte, codigo);

CREATE TABLE IF NOT EXISTS public.maquinaria_bitacora_correlativos (
  registro_key text PRIMARY KEY,
  tipo_reporte text NOT NULL CHECK (tipo_reporte IN ('mantenimiento_servicio', 'repuestos_insumos')),
  correlativo_num integer NOT NULL CHECK (correlativo_num > 0),
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_maq_bit_corr_tipo
  ON public.maquinaria_bitacora_correlativos (tipo_reporte);

ALTER TABLE public.maquinaria_bitacora_historicos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.maquinaria_bitacora_correlativos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS maq_bit_hist_select ON public.maquinaria_bitacora_historicos;
CREATE POLICY maq_bit_hist_select
  ON public.maquinaria_bitacora_historicos
  FOR SELECT
  USING ((SELECT auth.role()) = 'authenticated');

DROP POLICY IF EXISTS maq_bit_hist_write ON public.maquinaria_bitacora_historicos;
CREATE POLICY maq_bit_hist_write
  ON public.maquinaria_bitacora_historicos
  FOR ALL
  USING ((SELECT is_operativo()))
  WITH CHECK ((SELECT is_operativo()));

DROP POLICY IF EXISTS maq_bit_corr_select ON public.maquinaria_bitacora_correlativos;
CREATE POLICY maq_bit_corr_select
  ON public.maquinaria_bitacora_correlativos
  FOR SELECT
  USING ((SELECT auth.role()) = 'authenticated');

DROP POLICY IF EXISTS maq_bit_corr_write ON public.maquinaria_bitacora_correlativos;
CREATE POLICY maq_bit_corr_write
  ON public.maquinaria_bitacora_correlativos
  FOR ALL
  USING ((SELECT is_operativo()))
  WITH CHECK ((SELECT is_operativo()));

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'maquinaria-bitacora-facturas',
  'maquinaria-bitacora-facturas',
  false,
  10485760,
  ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "maq-bit-facturas read" ON storage.objects;
CREATE POLICY "maq-bit-facturas read"
  ON storage.objects
  FOR SELECT
  USING (bucket_id = 'maquinaria-bitacora-facturas' AND (SELECT auth.role()) = 'authenticated');

DROP POLICY IF EXISTS "maq-bit-facturas insert" ON storage.objects;
CREATE POLICY "maq-bit-facturas insert"
  ON storage.objects
  FOR INSERT
  WITH CHECK (bucket_id = 'maquinaria-bitacora-facturas' AND (SELECT is_operativo()));

DROP POLICY IF EXISTS "maq-bit-facturas update" ON storage.objects;
CREATE POLICY "maq-bit-facturas update"
  ON storage.objects
  FOR UPDATE
  USING (bucket_id = 'maquinaria-bitacora-facturas' AND (SELECT is_operativo()))
  WITH CHECK (bucket_id = 'maquinaria-bitacora-facturas' AND (SELECT is_operativo()));

DROP POLICY IF EXISTS "maq-bit-facturas delete" ON storage.objects;
CREATE POLICY "maq-bit-facturas delete"
  ON storage.objects
  FOR DELETE
  USING (bucket_id = 'maquinaria-bitacora-facturas' AND (SELECT is_operativo()));
