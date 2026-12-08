-- ============================================================
-- Módulo: retenciones
-- Archivo: consulta-previa-sanear-020542.sql
-- Estado: DIAGNÓSTICO (SOLO LECTURA · NO MODIFICA DATOS)
-- ------------------------------------------------------------
-- Consulta previa antes de ejecutar `sanear-factura-020542-iva-y-total.sql`:
--   1. Estado actual de las retenciones de la factura `020542` (`impuesto`, `alicuota`).
--   2. Flags de Contribuyente Especial / Agente IVA en `retencion_config`,
--      `retencion_empresas_receptoras` y `config` (`retenciones.parametros`).
--   3. Veredicto sobre si corresponde aplicar `sanear-factura-020542-iva-y-total.sql`.
-- ============================================================

with ret_020542 as (
  select
    count(*) filter (where coalesce(anulada, false) = false)::int as filas_activas,
    count(*) filter (where coalesce(anulada, false) = false and lower(tipo) = 'islr' and coalesce(impuesto, 0) = 0)::int as islr_en_cero,
    count(*) filter (where coalesce(anulada, false) = false and lower(tipo) = 'iva')::int as iva_registrada,
    coalesce(jsonb_agg(jsonb_build_object(
      'id', id,
      'tipo', tipo,
      'numero_comprobante', numero_comprobante,
      'factura_numero', factura_numero,
      'base_imponible', base_imponible,
      'alicuota', alicuota,
      'impuesto', impuesto,
      'monto_retenido', monto_retenido,
      'anulada', anulada,
      'estado', estado
    ) order by created_at) filter (where id is not null), '[]'::jsonb) as detalle
  from public.retenciones
  where factura_numero = '020542'
),
cfg_mgg as (
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', to_jsonb(t)->'id',
    'es_contribuyente_especial', to_jsonb(t)->'es_contribuyente_especial',
    'municipio', to_jsonb(t)->'municipio',
    'valor_ut', to_jsonb(t)->'valor_ut'
  )), '[]'::jsonb) as detalle
  from public.retencion_config t
),
emp_mgg as (
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', to_jsonb(t)->'id',
    'clave', to_jsonb(t)->'clave',
    'es_contribuyente_especial', to_jsonb(t)->'es_contribuyente_especial',
    'es_agente_iva', to_jsonb(t)->'es_agente_iva',
    'es_agente_retencion_iva', to_jsonb(t)->'es_agente_retencion_iva',
    'retiene_islr', to_jsonb(t)->'retiene_islr',
    'retiene_municipal', to_jsonb(t)->'retiene_municipal',
    'alicuota_municipal', to_jsonb(t)->'alicuota_municipal'
  )), '[]'::jsonb) as detalle
  from public.retencion_empresas_receptoras t
  where id = 'empresa-mgg' or lower(coalesce(clave, '')) = 'mgg'
),
cfg_json as (
  select coalesce(jsonb_agg(jsonb_build_object(
    'contribuyente_especial', value->'contribuyente_especial',
    'agente_retencion_iva', value->'agente_retencion_iva',
    'retiene_islr', value->'retiene_islr',
    'retiene_municipal', value->'retiene_municipal',
    'municipal_alicuota', value->'municipal_alicuota'
  )), '[]'::jsonb) as detalle
  from public.config
  where key = 'retenciones.parametros'
)
select
  '00_RESUMEN_VEREDICTO' as seccion,
  case
    when r.islr_en_cero > 0 then 'PENDIENTE · EJECUTAR sanear-factura-020542-iva-y-total.sql'
    when r.filas_activas = 0 then 'SIN FILAS PARA FACTURA 020542'
    else 'OK · FACTURA 020542 YA TIENE IVA/IMPUESTO REGISTRADO'
  end as estado,
  format('activas=%s | islr_impuesto_cero=%s | iva_registrada=%s', r.filas_activas, r.islr_en_cero, r.iva_registrada)::text as detalle
from ret_020542 r
union all
select '01_FACTURA_020542', 'DIAGNOSTICO', r.detalle::text from ret_020542 r
union all
select '02_RETENCION_CONFIG', 'DIAGNOSTICO', c.detalle::text from cfg_mgg c
union all
select '03_EMPRESA_MGG', 'DIAGNOSTICO', e.detalle::text from emp_mgg e
union all
select '04_CONFIG_JSON', 'DIAGNOSTICO', j.detalle::text from cfg_json j;
