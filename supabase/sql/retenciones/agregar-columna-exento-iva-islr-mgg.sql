-- ============================================================
-- MGG · Retenciones · Incluir y activar columna "MONTO EXENTO"
-- en los formatos guardados de IVA e ISLR en Supabase
-- Fecha: 2026-12-16
--
-- Verificado contra la tabla real `public.retencion_formatos`:
--   id, impuesto, documento, definicion->'columnas'
-- Diferencia `MONTO EXENTO` de `SIN DERECHO A CREDITO IVA` (que en IVA
-- también usa `campo = 'monto_exento'`) y ubica `MONTO EXENTO` visible
-- justo antes de `BASE IMPONIBLE`.
-- ============================================================

-- 1) Consulta previa (solo lectura)
select *
from public.retencion_formatos
where documento = 'comprobante'
order by 1;

-- 2) Actualización idempotente (ejecutar para aplicar)
begin;

do $$
declare
  v_col_id text;
  v_col_imp text;
  v_tiene_columnas boolean;
  v_tiene_definicion boolean;
  v_tiene_de_fabrica boolean;
  v_rec record;
  v_cols jsonb;
  v_nuevas jsonb;
  v_item jsonb;
  v_insertado boolean;
  v_orden int;
  v_usa_alias_mgg boolean;
  v_campo_exento text;
begin
  if to_regclass('public.retencion_formatos') is null then
    raise exception 'La tabla public.retencion_formatos no existe.';
  end if;

  select column_name into v_col_id
  from information_schema.columns
  where table_schema = 'public' and table_name = 'retencion_formatos'
    and column_name in ('id', 'formato_id')
  order by array_position(array['id', 'formato_id'], column_name)
  limit 1;

  select column_name into v_col_imp
  from information_schema.columns
  where table_schema = 'public' and table_name = 'retencion_formatos'
    and column_name in ('impuesto_clave', 'impuesto')
  order by array_position(array['impuesto_clave', 'impuesto'], column_name)
  limit 1;

  select exists(select 1 from information_schema.columns where table_schema='public' and table_name='retencion_formatos' and column_name='columnas') into v_tiene_columnas;
  select exists(select 1 from information_schema.columns where table_schema='public' and table_name='retencion_formatos' and column_name='definicion') into v_tiene_definicion;
  select exists(select 1 from information_schema.columns where table_schema='public' and table_name='retencion_formatos' and column_name='de_fabrica') into v_tiene_de_fabrica;

  if to_regclass('public.retencion_formato_campos') is not null then
    update public.retencion_formato_campos
       set imprimible = true,
           activo = true
     where campo in ('exento', 'monto_exento');
  end if;

  for v_rec in execute format(
    'select %I::text as rec_id, %s as cols_raw from public.retencion_formatos where upper(%I) in (''IVA'', ''ISLR'') and documento = ''comprobante''%s',
    v_col_id,
    case
      when v_tiene_columnas and v_tiene_definicion then 'coalesce(columnas, definicion->''columnas'')'
      when v_tiene_columnas then 'columnas'
      else 'definicion->''columnas'''
    end,
    v_col_imp,
    case when v_tiene_de_fabrica then ' and coalesce(de_fabrica, false) = false' else '' end
  )
  loop
    v_cols := v_rec.cols_raw;
    if v_cols is null or jsonb_typeof(v_cols) <> 'array' then
      continue;
    end if;

    v_nuevas := '[]'::jsonb;
    v_insertado := false;
    v_orden := 1;

    v_usa_alias_mgg := exists (
      select 1
      from jsonb_array_elements(v_cols) as x
      where x->>'campo' in ('base_imponible', 'factura_numero', 'monto_retenido')
    );
    v_campo_exento := case when v_usa_alias_mgg then 'monto_exento' else 'exento' end;

    -- Reconstruir la lista ubicando "MONTO EXENTO" (visible=true) justo antes de `base`/`base_imponible`
    for v_item in
      select value
      from jsonb_array_elements(v_cols)
      order by coalesce((value->>'orden')::int, 999)
    loop
      -- Saltar la entrada previa de MONTO EXENTO (si existía oculta o al final) para reubicarla antes de base
      if (v_item->>'campo' = 'exento')
         or (v_item->>'campo' = 'monto_exento' and upper(coalesce(v_item->>'rotulo', '')) not like '%SIN DERECHO%') then
        continue;
      end if;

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

    if v_nuevas is distinct from v_cols then
      if v_tiene_columnas then
        execute format('update public.retencion_formatos set columnas = $1 where %I::text = $2', v_col_id)
          using v_nuevas, v_rec.rec_id;
      elsif v_tiene_definicion then
        execute format('update public.retencion_formatos set definicion = jsonb_set(coalesce(definicion, ''{}''::jsonb), ''{columnas}'', $1, true) where %I::text = $2', v_col_id)
          using v_nuevas, v_rec.rec_id;
      end if;
    end if;
  end loop;
end $$;

commit;
