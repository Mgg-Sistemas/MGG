-- ============================================================
-- Módulo: retenciones / conciliacion
-- Archivo: diagnostico-reintegros-en-cero.sql
-- Propósito: SOLO LECTURA — Inspeccionar por qué órdenes como
--   SV-2026-0039 y OC-2026-0241 muestran Bs 0,00 en Reintegros.
--   Usa `to_jsonb(ordenes)` para evitar errores 42703 en columnas
--   opcionales.
-- ============================================================

select
  coalesce(oc_codigo, codigo) as doc_codigo,
  codigo as sp_codigo,
  clase,
  estado,
  to_jsonb(ordenes) ->> 'moneda' as moneda,
  to_jsonb(ordenes) ->> 'total_moneda' as total_moneda,
  total,
  pagada_en,
  to_jsonb(ordenes) ->> 'retencion_momento' as retencion_momento,
  to_jsonb(ordenes) ->> 'retencion_modo' as retencion_modo,
  to_jsonb(ordenes) -> 'retencion_aplicada' as retencion_aplicada,
  to_jsonb(ordenes) -> 'retencion_monto' as retencion_monto,
  to_jsonb(ordenes) -> 'retencion_bs' as retencion_bs,
  to_jsonb(ordenes) -> 'retencion_usd' as retencion_usd,
  to_jsonb(ordenes) -> 'retencion_tasa' as retencion_tasa,
  to_jsonb(ordenes) -> 'reembolso_monto' as reembolso_monto,
  to_jsonb(ordenes) -> 'retenciones' as retenciones,
  to_jsonb(ordenes) ->> 'retencion_iva_path' as retencion_iva_path,
  to_jsonb(ordenes) ->> 'retencion_islr_path' as retencion_islr_path,
  to_jsonb(ordenes) ->> 'retencion_municipal_path' as retencion_municipal_path
from public.ordenes
where coalesce(oc_codigo, codigo) in ('SV-2026-0039', 'OC-2026-0241', 'OC-2026-0274', 'OC-2026-0253')
   or codigo in ('SV-2026-0039', 'OC-2026-0241')
order by created_at desc;
