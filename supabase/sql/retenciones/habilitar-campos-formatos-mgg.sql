-- ============================================================
-- MGG · Retenciones · Habilitar campos imprimibles de comprobantes
-- Resuelve el error de validación:
--   "El campo «factura» no es imprimible (ver retencion_formato_campos)."
--
-- Paso 1: Diagnostica la estructura actual de `retencion_formato_campos`
--         y las filas existentes.
-- Paso 2: Si alguna columna canónica del comprobante (factura, fecha,
--         control, concepto, total_factura, base, causado, sustraendo,
--         pct, monto, exento, operacion, nd, nc, clase, afectada,
--         sin_derecho, alicuota, iva) falta o tiene imprimible = false,
--         la habilita de forma idempotente respetando las columnas reales.
-- ============================================================

-- 1. Diagnóstico previo (solo lectura)
select
  column_name,
  data_type,
  is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name = 'retencion_formato_campos'
order by ordinal_position;

select * from public.retencion_formato_campos order by 1;

-- 2. Habilitar / insertar los 19 campos canónicos de comprobantes
do $$
declare
  v_col_campo text;
  v_tiene_imp boolean;
  v_tiene_act boolean;
  v_tiene_rot boolean;
  v_tiene_ori boolean;
  v_tiene_impuesto boolean;
  v_impuesto_not_null boolean := false;
  r record;
  v_campos text[][] := array[
    array['factura', 'Número de factura'],
    array['fecha', 'Fecha del documento'],
    array['control', 'Número de control'],
    array['concepto', 'Concepto'],
    array['total_factura', 'Total factura / nota de débito'],
    array['base', 'Base imponible'],
    array['causado', 'Impuesto causado'],
    array['iva', 'Impuesto causado (IVA)'],
    array['sustraendo', 'Sustraendo'],
    array['pct', '% Retención'],
    array['alicuota', 'Alícuota'],
    array['monto', 'Monto retenido'],
    array['exento', 'Monto exento'],
    array['sin_derecho', 'Sin derecho a crédito IVA'],
    array['operacion', 'N° de operación'],
    array['nd', 'Nota de débito'],
    array['nc', 'Nota de crédito'],
    array['clase', 'Clase de operación'],
    array['afectada', 'Factura afectada']
  ];
  i int;
  v_cols text[];
  v_vals text[];
begin
  if to_regclass('public.retencion_formato_campos') is null then
    raise notice 'Tabla public.retencion_formato_campos no existe; no aplica.';
    return;
  end if;

  select column_name into v_col_campo
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'retencion_formato_campos'
    and column_name in ('campo', 'clave', 'codigo', 'nombre')
  order by array_position(array['campo', 'clave', 'codigo', 'nombre'], column_name)
  limit 1;

  if v_col_campo is null then
    raise exception 'No se reconoció la columna clave en public.retencion_formato_campos.';
  end if;

  select exists(select 1 from information_schema.columns where table_schema='public' and table_name='retencion_formato_campos' and column_name='imprimible') into v_tiene_imp;
  select exists(select 1 from information_schema.columns where table_schema='public' and table_name='retencion_formato_campos' and column_name='activo') into v_tiene_act;
  select exists(select 1 from information_schema.columns where table_schema='public' and table_name='retencion_formato_campos' and column_name='rotulo') into v_tiene_rot;
  select exists(select 1 from information_schema.columns where table_schema='public' and table_name='retencion_formato_campos' and column_name='origen') into v_tiene_ori;
  select exists(select 1 from information_schema.columns where table_schema='public' and table_name='retencion_formato_campos' and column_name='impuesto') into v_tiene_impuesto;
  if v_tiene_impuesto then
    select is_nullable = 'NO' into v_impuesto_not_null
    from information_schema.columns
    where table_schema='public' and table_name='retencion_formato_campos' and column_name='impuesto';
  end if;

  -- Activar imprimible = true en los campos ya existentes
  if v_tiene_imp then
    execute 'update public.retencion_formato_campos set imprimible = true where imprimible is distinct from true';
  end if;
  if v_tiene_act then
    execute 'update public.retencion_formato_campos set activo = true where activo is distinct from true';
  end if;

  -- Insertar los campos canónicos faltantes cuando no existan aún
  if not v_impuesto_not_null then
    for i in 1..array_length(v_campos, 1) loop
      execute format('select 1 from public.retencion_formato_campos where %I = $1 limit 1', v_col_campo)
      into r using v_campos[i][1];
      if r is null then
        v_cols := array[format('%I', v_col_campo)];
        v_vals := array[quote_literal(v_campos[i][1])];
        if v_tiene_imp then v_cols := v_cols || 'imprimible'; v_vals := v_vals || 'true'; end if;
        if v_tiene_act then v_cols := v_cols || 'activo'; v_vals := v_vals || 'true'; end if;
        if v_tiene_rot then v_cols := v_cols || 'rotulo'; v_vals := v_vals || quote_literal(v_campos[i][2]); end if;
        if v_tiene_ori then v_cols := v_cols || 'origen'; v_vals := v_vals || quote_literal('comprobante'); end if;
        execute format(
          'insert into public.retencion_formato_campos (%s) values (%s) on conflict do nothing',
          array_to_string(v_cols, ', '),
          array_to_string(v_vals, ', ')
        );
      end if;
    end loop;
  end if;
end $$;

-- 3. Verificación posterior
select * from public.retencion_formato_campos order by 1;
