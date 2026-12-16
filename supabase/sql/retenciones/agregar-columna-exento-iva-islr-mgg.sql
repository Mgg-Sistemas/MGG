-- ============================================================
-- MGG · Retenciones · Incluir columna "MONTO EXENTO" (exento)
-- en los formatos guardados de IVA e ISLR en Supabase
-- Fecha: 2026-12-16
--
-- Nota:
--   El código (`columnasFabrica`) ya incluye `exento` por defecto,
--   pero si existen formatos guardados previamente en `retencion_formatos`,
--   esos registros JSONB en BD tienen prioridad sobre los valores de fábrica.
--   Este script agrega (o activa) `exento` justo antes de `base` y
--   renumera el `orden` secuencialmente.
-- ============================================================

-- 1) Consulta previa (solo lectura)
select
  id,
  empresa_id,
  impuesto_clave,
  tipo_formato,
  desde,
  activo,
  exists (
    select 1
    from jsonb_array_elements(coalesce(columnas, '[]'::jsonb)) as c
    where c->>'campo' = 'exento'
  ) as tiene_exento,
  (
    select c->>'visible'
    from jsonb_array_elements(coalesce(columnas, '[]'::jsonb)) as c
    where c->>'campo' = 'exento'
    limit 1
  ) as exento_visible
from public.retencion_formatos
where upper(impuesto_clave) in ('IVA', 'ISLR')
  and tipo_formato = 'comprobante'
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
begin
  -- Asegurar que `exento` sea imprimible si existe retencion_formato_campos
  if to_regclass('public.retencion_formato_campos') is not null then
    update public.retencion_formato_campos
       set imprimible = true,
           activo = true
     where campo = 'exento';
  end if;

  for v_rec in
    select id, columnas
    from public.retencion_formatos
    where upper(impuesto_clave) in ('IVA', 'ISLR')
      and tipo_formato = 'comprobante'
      and columnas is not null
      and jsonb_typeof(columnas) = 'array'
  loop
    v_cols := v_rec.columnas;
    v_nuevas := '[]'::jsonb;
    v_insertado := false;
    v_orden := 1;

    -- Si ya existe `exento`, solo nos aseguramos de dejarlo visible = true
    if exists (
      select 1
      from jsonb_array_elements(v_cols) as x
      where x->>'campo' = 'exento'
    ) then
      for v_item in select value from jsonb_array_elements(v_cols) loop
        if v_item->>'campo' = 'exento' then
          v_item := jsonb_set(v_item, '{visible}', 'true'::jsonb, true);
        end if;
        v_nuevas := v_nuevas || jsonb_build_array(v_item);
      end loop;
    else
      -- Insertar `exento` justo antes de `base` (o al final si no hubiera `base`)
      for v_item in
        select value
        from jsonb_array_elements(v_cols)
        order by coalesce((value->>'orden')::int, 999)
      loop
        if not v_insertado and v_item->>'campo' = 'base' then
          v_nuevas := v_nuevas || jsonb_build_array(
            jsonb_build_object(
              'campo', 'exento',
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
            'campo', 'exento',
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
