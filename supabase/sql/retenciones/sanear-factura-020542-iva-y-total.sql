-- ============================================================
-- Módulo: retenciones
-- Archivo: sanear-factura-020542-iva-y-total.sql
-- Propósito:
--   1. Completar `alicuota` (16 %) e `impuesto` (Bs 333.997,79) en el
--      registro ISLR ya emitido para la factura 020542 (`20261200000217`)
--      sobrescribiendo el 0 guardado antes del parche, de modo que su PDF
--      muestre el Total Factura (Bs 2.421.483,99) e Impuesto Causado.
--   2. Garantizar que MGG figura como Contribuyente Especial y Agente de
--      Retención de IVA en todas las tablas de configuración.
-- Idempotente y seguro para ejecutar en Supabase SQL Editor.
-- ============================================================

do $do$
begin
  if to_regclass('public.retenciones') is not null then
    update public.retenciones
    set alicuota = 16,
        impuesto = round(base_imponible * 0.16, 2)
    where factura_numero = '020542'
      and lower(tipo) = 'islr'
      and coalesce(anulada, false) = false
      and coalesce(impuesto, 0) = 0
      and base_imponible > 0;
  end if;

  if to_regclass('public.retencion_config') is not null then
    update public.retencion_config
    set es_contribuyente_especial = true;
  end if;

  if to_regclass('public.retencion_empresas_receptoras') is not null then
    update public.retencion_empresas_receptoras
    set es_contribuyente_especial = true,
        es_agente_iva = true
    where id = 'empresa-mgg' or lower(coalesce(clave, '')) = 'mgg';
  end if;

  if to_regclass('public.config') is not null then
    update public.config
    set value = coalesce(value, '{}'::jsonb)
      || jsonb_build_object(
        'contribuyente_especial', true,
        'agente_retencion_iva', true
      )
    where key = 'retenciones.parametros';
  end if;
end;
$do$;

select id, tipo, numero_comprobante, factura_numero, base_imponible, alicuota, impuesto, monto_retenido
from public.retenciones
where factura_numero = '020542'
  and coalesce(anulada, false) = false
order by created_at;
