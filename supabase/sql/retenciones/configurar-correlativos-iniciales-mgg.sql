-- ============================================================
-- Módulo: retenciones
-- Archivo: configurar-correlativos-iniciales-mgg.sql
-- Propósito:
--   1. Asegurar columnas de serie/formato en `public.retencion_impuestos`
--      para que Parámetros -> Impuestos guarde cambios sin revertir a 1.
--   2. Configurar continuidad real de correlativos en MGG (AAAAMM + 8 dígitos):
--      · IVA:  último 20261200000314 -> siguiente 20261200000315 (#315)
--      · ISLR: último 20261200000216 -> siguiente 20261200000217 (#217)
--      · ISAE: último 20261200000168 -> siguiente 20261200000169 (#169)
--   3. Actualizar `siguiente_comprobante_retencion(p_tipo, p_periodo)` y
--      `siguiente_comprobante_retencion(p_periodo)` para respetar
--      `serie_inicial` y `serie_ultimo_otro_sistema`.
-- Idempotente y seguro para ejecutar en Supabase SQL Editor.
-- ============================================================

do $do$
begin
  if to_regclass('public.retencion_impuestos') is not null then
    alter table public.retencion_impuestos add column if not exists nombre text;
    alter table public.retencion_impuestos add column if not exists serie_prefijo text not null default '';
    alter table public.retencion_impuestos add column if not exists serie_largo integer not null default 8;
    alter table public.retencion_impuestos add column if not exists serie_formato text;
    alter table public.retencion_impuestos add column if not exists serie_modo text not null default 'automatica';
    alter table public.retencion_impuestos add column if not exists serie_inicial bigint not null default 1;
    alter table public.retencion_impuestos add column if not exists serie_ultimo_otro_sistema bigint;
    alter table public.retencion_impuestos add column if not exists numera_operacion boolean not null default false;
    alter table public.retencion_impuestos add column if not exists agrupa boolean not null default false;
    alter table public.retencion_impuestos add column if not exists exporta text not null default 'ninguno';

    -- IVA: último en sistema anterior 20261200000314 -> arranca en 315 (20261200000315)
    update public.retencion_impuestos
    set nombre = coalesce(nullif(btrim(nombre), ''), 'Retención de IVA'),
        numera = true,
        serie_prefijo = 'AAAAMM',
        serie_largo = 8,
        serie_formato = 'AAAAMM8',
        serie_modo = 'automatica',
        serie_inicial = greatest(coalesce(serie_inicial, 1), 315),
        serie_ultimo_otro_sistema = greatest(coalesce(serie_ultimo_otro_sistema, 0), 314),
        activo = true
    where lower(clave) = 'iva';

    -- ISLR: último en sistema anterior 20261200000216 -> arranca en 217 (20261200000217)
    update public.retencion_impuestos
    set nombre = coalesce(nullif(btrim(nombre), ''), 'Retención de ISLR'),
        numera = true,
        serie_prefijo = 'AAAAMM',
        serie_largo = 8,
        serie_formato = 'AAAAMM8',
        serie_modo = 'automatica',
        serie_inicial = greatest(coalesce(serie_inicial, 1), 217),
        serie_ultimo_otro_sistema = greatest(coalesce(serie_ultimo_otro_sistema, 0), 216),
        activo = true
    where lower(clave) = 'islr';

    -- ISAE (municipal): último en sistema anterior 20261200000168 -> arranca en 169 (20261200000169)
    update public.retencion_impuestos
    set nombre = coalesce(nullif(btrim(nombre), ''), 'Retención municipal (ISAE)'),
        numera = true,
        serie_prefijo = 'AAAAMM',
        serie_largo = 8,
        serie_formato = 'AAAAMM8',
        serie_modo = 'automatica',
        serie_inicial = greatest(coalesce(serie_inicial, 1), 169),
        serie_ultimo_otro_sistema = greatest(coalesce(serie_ultimo_otro_sistema, 0), 168),
        activo = true
    where lower(clave) = 'municipal';
  end if;

  -- Si existiera la tabla auxiliar V2R `retencion_numeros`, alinear también su piso
  if to_regclass('public.retencion_numeros') is not null then
    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'retencion_numeros' and column_name = 'ultimo'
    ) and exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'retencion_numeros' and column_name = 'tipo'
    ) then
      update public.retencion_numeros set ultimo = greatest(coalesce(ultimo, 0), 314) where upper(tipo) = 'IVA';
      update public.retencion_numeros set ultimo = greatest(coalesce(ultimo, 0), 216) where upper(tipo) = 'ISLR';
      update public.retencion_numeros set ultimo = greatest(coalesce(ultimo, 0), 168) where upper(tipo) = 'MUNICIPAL';
    end if;
  end if;
end;
$do$;

-- Función unificada (2 argumentos): la usan `retencion_registrar` y el respaldo frontend
create or replace function public.siguiente_comprobante_retencion(
  p_tipo text,
  p_periodo text
) returns text
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_tipo text := lower(coalesce(nullif(btrim(p_tipo), ''), 'iva'));
  v_clave_mgg text := case when v_tipo = 'estadal' then 'regional' else v_tipo end;
  v_tipo_gt text := case when v_tipo = 'regional' then 'ESTADAL' else upper(v_tipo) end;
  v_prefijo text := '';
  v_largo integer := 8;
  v_formato text := null;
  v_inicial bigint := 1;
  v_ultimo_otro bigint := 0;
  v_max_ret bigint := 0;
  v_base bigint := 0;
  v_next bigint := 1;
begin
  if p_periodo !~ '^[0-9]{6}$' then
    raise exception 'El período debe ser AAAAMM (recibido: %)', p_periodo;
  end if;

  perform pg_advisory_xact_lock(hashtext('ret_num_' || v_clave_mgg || '_' || p_periodo));

  if to_regclass('public.retencion_impuestos') is not null then
    select
      coalesce((to_jsonb(t)->>'serie_prefijo'), ''),
      coalesce((to_jsonb(t)->>'serie_largo')::integer, 8),
      nullif(to_jsonb(t)->>'serie_formato', ''),
      coalesce((to_jsonb(t)->>'serie_inicial')::bigint, 1),
      coalesce((to_jsonb(t)->>'serie_ultimo_otro_sistema')::bigint, 0)
    into v_prefijo, v_largo, v_formato, v_inicial, v_ultimo_otro
    from public.retencion_impuestos t
    where lower(t.clave) in (v_clave_mgg, lower(v_tipo_gt))
    limit 1;
  end if;

  -- Si `serie_formato` o `serie_prefijo` usan AAAAMM8 (o por defecto IVA/ISLR/ISAE en MGG)
  if v_formato is null then
    if v_prefijo = 'AAAAMM' or v_clave_mgg in ('iva', 'islr', 'municipal') then
      v_formato := 'AAAAMM8';
    else
      v_formato := 'N10';
    end if;
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'retenciones' and column_name = 'numero_comprobante'
  ) then
    if v_formato = 'AAAAMM8' then
      select coalesce(max(substring(numero_comprobante from 7)::bigint), 0)
      into v_max_ret
      from public.retenciones
      where lower(tipo) in (v_clave_mgg, lower(v_tipo_gt))
        and numero_comprobante like p_periodo || '%'
        and substring(numero_comprobante from 7) ~ '^[0-9]+$';
    else
      select coalesce(max(numero_comprobante::bigint), 0)
      into v_max_ret
      from public.retenciones
      where lower(tipo) in (v_clave_mgg, lower(v_tipo_gt))
        and numero_comprobante ~ '^[0-9]+$';
    end if;
  elsif exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'retenciones' and column_name = 'comprobante_nro'
  ) then
    if v_formato = 'AAAAMM8' then
      select coalesce(max(substring(comprobante_nro from 7)::bigint), 0)
      into v_max_ret
      from public.retenciones
      where lower(tipo) in (v_clave_mgg, lower(v_tipo_gt))
        and comprobante_nro like p_periodo || '%'
        and substring(comprobante_nro from 7) ~ '^[0-9]+$';
    else
      select coalesce(max(comprobante_nro::bigint), 0)
      into v_max_ret
      from public.retenciones
      where lower(tipo) in (v_clave_mgg, lower(v_tipo_gt))
        and comprobante_nro ~ '^[0-9]+$';
    end if;
  end if;

  v_base := greatest(
    coalesce(v_max_ret, 0),
    coalesce(v_ultimo_otro, 0),
    greatest(coalesce(v_inicial, 1) - 1, 0)
  );
  v_next := v_base + 1;

  if v_formato = 'AAAAMM8' then
    return p_periodo || lpad(v_next::text, greatest(coalesce(v_largo, 8), 8), '0');
  end if;
  return lpad(v_next::text, greatest(coalesce(v_largo, 10), 10), '0');
end;
$fn$;

-- Compatibilidad con la firma heredada de 1 argumento (solo período -> IVA)
create or replace function public.siguiente_comprobante_retencion(
  p_periodo text
) returns text
language sql
security definer
set search_path = public
as $fn$
  select public.siguiente_comprobante_retencion('iva', p_periodo);
$fn$;

revoke execute on function public.siguiente_comprobante_retencion(text, text) from anon, public;
grant execute on function public.siguiente_comprobante_retencion(text, text) to authenticated, service_role;

revoke execute on function public.siguiente_comprobante_retencion(text) from anon, public;
grant execute on function public.siguiente_comprobante_retencion(text) to authenticated, service_role;

-- Verificación inmediata (solo lectura, no consume correlativos):
select
  clave,
  nombre,
  serie_formato,
  serie_prefijo,
  serie_largo,
  serie_inicial,
  serie_ultimo_otro_sistema,
  public.siguiente_comprobante_retencion(clave, '202612') as proximo_comprobante_202612
from public.retencion_impuestos
where lower(clave) in ('iva', 'islr', 'municipal')
order by orden, clave;
