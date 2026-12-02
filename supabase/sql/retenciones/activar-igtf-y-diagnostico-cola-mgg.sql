-- ============================================================
-- Módulo: retenciones / libroFiscal
-- Archivo: activar-igtf-y-diagnostico-cola-mgg.sql
-- Estado: LISTO PARA APLICAR EN PRODUCCIÓN (IDEMPOTENTE)
-- ------------------------------------------------------------
-- MGG · Atiende 2 puntos detectados en pantalla:
--   1. Activa `igtf` en `public.retencion_impuestos` si la empresa
--      opera como Contribuyente Especial (`retencion_config`),
--      evitando que IGTF se omita en el filtro `Impuesto` de
--      Control de Retenciones y en «Tributos a retener».
--   2. Devuelve diagnóstico en tiempo real de `retencion_impuestos`,
--      las 80 OCs pendientes en `public.ordenes` por tipo de soporte,
--      y la disponibilidad de tablas de P03 (`adjuntos_directos`, etc.).
-- ============================================================

begin;

update public.retencion_impuestos
   set activo = true
 where lower(clave) = 'igtf'
   and coalesce(activo, false) = false
   and exists (
     select 1
       from public.retencion_config cfg
      where cfg.id = true
        and cfg.es_contribuyente_especial = true
   );

commit;

-- Diagnóstico seguro (no referencia tablas opcionales en FROM estático)
select
  'impuesto' as seccion,
  clave::text as detalle,
  jsonb_build_object(
    'activo', activo,
    'admite_practicada', admite_practicada,
    'admite_recibida', to_jsonb(retencion_impuestos) -> 'admite_recibida',
    'admite_sufrida', to_jsonb(retencion_impuestos) -> 'admite_sufrida',
    'numera', numera
  )::text as valor
from public.retencion_impuestos

union all

select
  'ordenes_pendientes_retencion' as seccion,
  'conteo_por_soporte' as detalle,
  jsonb_build_object(
    'total_comprobante_factura_o_recepcion', count(*),
    'con_factura_recepcion_path', count(*) filter (where nullif(to_jsonb(ordenes) ->> 'factura_recepcion_path', '') is not null),
    'con_facturas_almacen', count(*) filter (where jsonb_typeof(to_jsonb(ordenes) -> 'facturas_almacen') = 'array' and jsonb_array_length(to_jsonb(ordenes) -> 'facturas_almacen') > 0),
    'con_facturas_delivery', count(*) filter (where jsonb_typeof(to_jsonb(ordenes) -> 'facturas_delivery') = 'array' and jsonb_array_length(to_jsonb(ordenes) -> 'facturas_delivery') > 0),
    'con_factura_path', count(*) filter (where nullif(to_jsonb(ordenes) ->> 'factura_path', '') is not null),
    'sin_ningun_archivo_en_orden', count(*) filter (
      where nullif(to_jsonb(ordenes) ->> 'factura_recepcion_path', '') is null
        and not (jsonb_typeof(to_jsonb(ordenes) -> 'facturas_almacen') = 'array' and jsonb_array_length(to_jsonb(ordenes) -> 'facturas_almacen') > 0)
        and not (jsonb_typeof(to_jsonb(ordenes) -> 'facturas_delivery') = 'array' and jsonb_array_length(to_jsonb(ordenes) -> 'facturas_delivery') > 0)
        and nullif(to_jsonb(ordenes) ->> 'factura_path', '') is null
    )
  )::text as valor
from public.ordenes
where (comprobante_tipo = 'factura' or nullif(to_jsonb(ordenes) ->> 'factura_recepcion_path', '') is not null)
  and coalesce(retencion_finalizada, false) = false
  and estado not in ('cancelada', 'desistida_proveedor', 'rechazada')
  and created_at >= '2026-09-25T00:00:00Z'

union all

select
  'tablas_p03' as seccion,
  'existencia' as detalle,
  jsonb_build_object(
    'adjuntos_directos', to_regclass('public.adjuntos_directos') is not null,
    'origen_facturas_adjuntos_estado', to_regclass('public.origen_facturas_adjuntos_estado') is not null,
    'compras_directas', to_regclass('public.compras_directas') is not null,
    'servicios_directos', to_regclass('public.servicios_directos') is not null
  )::text as valor;
