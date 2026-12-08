-- ============================================================
-- Módulo: retenciones
-- Archivo: configurar-isae-2pct-mgg.sql
-- Propósito: Configurar el ISAE (Municipio Caroní) de MGG en 2 %
--            en el catálogo, ficha receptora, retencion_config y config JSON.
-- Idempotente y seguro para ejecutar en Supabase SQL Editor.
-- ============================================================

do $do$
begin
  -- 1. Catálogo de conceptos (`retencion_conceptos`): activar ISAE Caroní con 2 %
  if to_regclass('public.retencion_conceptos') is not null then
    if exists (select 1 from public.retencion_conceptos where tipo = 'municipal') then
      update public.retencion_conceptos
      set codigo = 'ISAE',
          nombre = 'Impuesto sobre Actividades Económicas (Caroní)',
          sujeto = 'todos',
          porcentaje = 2,
          base_pct = 100,
          aplica_sustraendo = false,
          base_minima_ut = 0,
          fundamento = 'Ordenanza de Impuesto sobre Actividades Económicas · Municipio Caroní (2 %)',
          activo = true
      where tipo = 'municipal';
    else
      insert into public.retencion_conceptos (
        tipo, codigo, nombre, sujeto, porcentaje, base_pct, aplica_sustraendo,
        base_minima_ut, fundamento, activo, orden
      ) values (
        'municipal',
        'ISAE',
        'Impuesto sobre Actividades Económicas (Caroní)',
        'todos',
        2,
        100,
        false,
        0,
        'Ordenanza de Impuesto sobre Actividades Económicas · Municipio Caroní (2 %)',
        true,
        310
      );
    end if;
  end if;

  -- 2. Ficha receptora anfitriona MGG (`retencion_empresas_receptoras`)
  if to_regclass('public.retencion_empresas_receptoras') is not null then
    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'retencion_empresas_receptoras' and column_name = 'alicuota_municipal'
    ) then
      update public.retencion_empresas_receptoras
      set alicuota_municipal = 2
      where id = 'empresa-mgg' or lower(coalesce(clave, '')) = 'mgg';
    end if;

    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'retencion_empresas_receptoras' and column_name = 'retiene_municipal'
    ) then
      update public.retencion_empresas_receptoras
      set retiene_municipal = true
      where id = 'empresa-mgg' or lower(coalesce(clave, '')) = 'mgg';
    end if;

    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'retencion_empresas_receptoras' and column_name = 'municipio'
    ) then
      update public.retencion_empresas_receptoras
      set municipio = coalesce(nullif(btrim(municipio), ''), 'Caroní')
      where id = 'empresa-mgg' or lower(coalesce(clave, '')) = 'mgg';
    end if;
  end if;

  -- 3. Configuración nativa (`retencion_config`)
  if to_regclass('public.retencion_config') is not null then
    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'retencion_config' and column_name = 'alicuota_municipal'
    ) then
      update public.retencion_config
      set alicuota_municipal = 2;
    end if;

    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'retencion_config' and column_name = 'retiene_municipal'
    ) then
      update public.retencion_config
      set retiene_municipal = true;
    end if;

    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'retencion_config' and column_name = 'municipio'
    ) then
      update public.retencion_config
      set municipio = coalesce(nullif(btrim(municipio), ''), 'Caroní');
    end if;
  end if;

  -- 4. JSON general de Parámetros (`public.config` · key = 'retenciones.parametros')
  if to_regclass('public.config') is not null then
    if exists (select 1 from public.config where key = 'retenciones.parametros') then
      update public.config
      set value = coalesce(value, '{}'::jsonb)
        || jsonb_build_object(
          'municipio', coalesce(nullif(btrim(value->>'municipio'), ''), 'Caroní'),
          'retiene_municipal', true,
          'municipal_alicuota', 2
        )
      where key = 'retenciones.parametros';
    end if;
  end if;
end;
$do$;

-- Verificación inmediata del resultado (usa to_jsonb para tolerar columnas opcionales):
select 'retencion_conceptos' as tabla,
       jsonb_agg(jsonb_build_object(
         'id', to_jsonb(t)->'id',
         'codigo', to_jsonb(t)->'codigo',
         'nombre', to_jsonb(t)->'nombre',
         'porcentaje', to_jsonb(t)->'porcentaje',
         'activo', to_jsonb(t)->'activo'
       )) as resultado
from public.retencion_conceptos t
where tipo = 'municipal'
union all
select 'retencion_empresas_receptoras',
       jsonb_agg(jsonb_build_object(
         'id', to_jsonb(t)->'id',
         'municipio', to_jsonb(t)->'municipio',
         'retiene_municipal', to_jsonb(t)->'retiene_municipal',
         'alicuota_municipal', to_jsonb(t)->'alicuota_municipal'
       ))
from public.retencion_empresas_receptoras t
where id = 'empresa-mgg' or lower(coalesce(clave, '')) = 'mgg'
union all
select 'retencion_config',
       jsonb_agg(jsonb_build_object(
         'municipio', to_jsonb(t)->'municipio',
         'retiene_municipal', to_jsonb(t)->'retiene_municipal',
         'alicuota_municipal', to_jsonb(t)->'alicuota_municipal'
       ))
from public.retencion_config t
union all
select 'config (retenciones.parametros)',
       jsonb_agg(jsonb_build_object(
         'municipio', value->'municipio',
         'retiene_municipal', value->'retiene_municipal',
         'municipal_alicuota', value->'municipal_alicuota'
       ))
from public.config
where key = 'retenciones.parametros';
