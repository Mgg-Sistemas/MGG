-- ============================================================
-- MGG · Retenciones · Incluir columna "MONTO EXENTO"
-- en los formatos guardados de IVA e ISLR en Supabase
-- Fecha: 2026-12-16
--
-- Columnas reales de public.retencion_formatos:
--   id, impuesto_clave, documento, desde, hasta, de_fabrica, columnas
-- Además contempla alias MGG (`monto_exento` / `base_imponible`) y
-- canónicos (`exento` / `base`).
-- ============================================================

-- 1) Consulta previa (solo lectura)
select
  id,
  impuesto_clave,
  documento,
  desde,
  hasta,
  de_fabrica,
  exists (
    select 1
    from jsonb_array_elements(coalesce(columnas, '[]'::jsonb)) as c
    where c->>'campo' in ('exento', 'monto_exento')
  ) as tiene_exento,
  (
    select c->>'campo'
    from jsonb_array_elements(coalesce(columnas, '[]'::jsonb)) as c
    where c->>'campo' in ('exento', 'monto_exento')
    limit 1
  ) as campo_exento,
  (
    select c->>'visible'
    from jsonb_array_elements(coalesce(columnas, '[]'::jsonb)) as c
    where c->>'campo' in ('exento', 'monto_exento')
    limit 1
  ) as exento_visible
from public.retencion_formatos
where upper(impuesto_clave) in ('IVA', 'ISLR')
  and documento = 'comprobante'
order by impuesto_clave, desde desc;

-- 2) Actualización idempotente (ejecutar tras revisar la consulta previa)
begin;

do $$
declare
  v_rec record;
  v_cols jsonb;
  v_nuevas jsonb := '[]'::jsonb;
  v_item jsonb;
  v_insertado boolean;
  v_orden int;
  v_usa_alias_mgg boolean;
  v_campo_exento text;
begin
  -- Asegurar que `exento` / `monto_exento` sea imprimible si existe tabla retencion_formato_campos
  if to_regclass('public.retencion_formato_campos') is not null then
    update public.retencion_formato_campos
       set imprimible = true,
           activo = true
     where campo in ('exento', 'monto_exento');
  end if;

  for v_rec in
    select id, columnas
    from public.retencion_formatos
    where upper(impuesto_clave) in ('IVA', 'ISLR')
      and documento = 'comprobante'
      and coalesce(de_fabrica, false) = false
      and columnas is not null
      and jsonb_typeof(columnas) = 'array'
  loop
    v_cols := v_rec.columnas;
    v_nuevas := '[]'::jsonb;
    v_insertado := false;
    v_orden := 1;

    -- Detectar si el formato usa claves MGG (`base_imponible`, `factura_numero`) o canónicas (`base`, `factura`)
    v_usa_alias_mgg := exists (
      select 1
      from jsonb_array_elements(v_cols) as x
      where x->>'campo' in ('base_imponible', 'factura_numero', 'monto_retenido')
    );
    v_campo_exento := case when v_usa_alias_mgg then 'monto_exento' else 'exento' end;

    -- Si ya existe `exento` o `monto_exento`, solo nos aseguramos de dejarlo visible = true
    if exists (
      select 1
      from jsonb_array_elements(v_cols) as x
      where x->>'campo' in ('exento', 'monto_exento')
    ) then
      for v_item in select value from jsonb_array_elements(v_cols) loop
        if v_item->>'campo' in ('exento', 'monto_exento') then
          v_item := jsonb_set(v_item, '{visible}', 'true'::jsonb, true);
        end if;
        v_nuevas := v_nuevas || jsonb_build_array(v_item);
      end loop;
    else
      -- Insertar `exento`/`monto_exento` justo antes de `base`/`base_imponible` (o al final)
      for v_item in
        select value
        from jsonb_array_elements(v_cols)
        order by coalesce((value->>'orden')::int, 999)
      loop
        if not v_insertado and v_item->>'campo' in ('base', 'base_imponible') then
          v_nuevas := v_nuevas || jsonb_build_array(
            jsonb_build_object(
              'campo', v_campo_exento,
              'rotulo', 'MONTO EXENTO',
              'visible', true,
              'orden', v_orden,
              'ancho', null
            )
          );
          v_orden := v_orden + 1;
          v_insertado := true;
        end if;
        v_item := jsonb_set(v_item, '{orden}', to_jsonb(v_orden), true);
        v_nuevas := v_nuevas || jsonb_build_array(v_item);
        v_orden := v_orden + 1;
      end loop;

      if not v_insertado then
        v_nuevas := v_nuevas || jsonb_build_array(
          jsonb_build_object(
            'campo', v_campo_exento,
            'rotulo', 'MONTO EXENTO',
            'visible', true,
            'orden', v_orden,
            'ancho', null
          )
        );
      end if;
    end if;

    update public.retencion_formatos
       set columnas = v_nuevas
     where id = v_rec.id
       and columnas is distinct from v_nuevas;
  end loop;
end $$;

commit;
