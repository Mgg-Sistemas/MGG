-- ============================================================
-- MGG · Retenciones · Habilitar campos imprimibles (seguro / sin 42P01)
-- Si prefieres diagnosticar antes sin escribir nada, ejecuta primero:
--   supabase/sql/retenciones/consulta-previa-formatos-mgg.sql
-- ============================================================

do $$
declare
  v_schema text;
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
  select table_schema into v_schema
  from information_schema.tables
  where table_name = 'retencion_formato_campos'
    and table_type = 'BASE TABLE'
  order by case when table_schema = 'public' then 0 else 1 end
  limit 1;

  if v_schema is null then
    raise exception 'La tabla retencion_formato_campos no existe como tabla base en ningún esquema. Ejecuta consulta-previa-formatos-mgg.sql para inspeccionar la función/trigger que valida retencion_formatos.';
  end if;

  select column_name into v_col_campo
  from information_schema.columns
  where table_schema = v_schema
    and table_name = 'retencion_formato_campos'
    and column_name in ('campo', 'clave', 'codigo', 'nombre')
  order by array_position(array['campo', 'clave', 'codigo', 'nombre'], column_name)
  limit 1;

  if v_col_campo is null then
    raise exception 'No se reconoció la columna clave en %.retencion_formato_campos.', v_schema;
  end if;

  select exists(select 1 from information_schema.columns where table_schema=v_schema and table_name='retencion_formato_campos' and column_name='imprimible') into v_tiene_imp;
  select exists(select 1 from information_schema.columns where table_schema=v_schema and table_name='retencion_formato_campos' and column_name='activo') into v_tiene_act;
  select exists(select 1 from information_schema.columns where table_schema=v_schema and table_name='retencion_formato_campos' and column_name='rotulo') into v_tiene_rot;
  select exists(select 1 from information_schema.columns where table_schema=v_schema and table_name='retencion_formato_campos' and column_name='origen') into v_tiene_ori;
  select exists(select 1 from information_schema.columns where table_schema=v_schema and table_name='retencion_formato_campos' and column_name='impuesto') into v_tiene_impuesto;
  if v_tiene_impuesto then
    select is_nullable = 'NO' into v_impuesto_not_null
    from information_schema.columns
    where table_schema=v_schema and table_name='retencion_formato_campos' and column_name='impuesto';
  end if;

  if v_tiene_imp then
    execute format('update %I.retencion_formato_campos set imprimible = true where imprimible is distinct from true', v_schema);
  end if;
  if v_tiene_act then
    execute format('update %I.retencion_formato_campos set activo = true where activo is distinct from true', v_schema);
  end if;

  if not v_impuesto_not_null then
    for i in 1..array_length(v_campos, 1) loop
      execute format('select 1 from %I.retencion_formato_campos where %I = $1 limit 1', v_schema, v_col_campo)
      into r using v_campos[i][1];
      if r is null then
        v_cols := array[format('%I', v_col_campo)];
        v_vals := array[quote_literal(v_campos[i][1])];
        if v_tiene_imp then v_cols := v_cols || 'imprimible'; v_vals := v_vals || 'true'; end if;
        if v_tiene_act then v_cols := v_cols || 'activo'; v_vals := v_vals || 'true'; end if;
        if v_tiene_rot then v_cols := v_cols || 'rotulo'; v_vals := v_vals || quote_literal(v_campos[i][2]); end if;
        if v_tiene_ori then v_cols := v_cols || 'origen'; v_vals := v_vals || quote_literal('comprobante'); end if;
        execute format(
          'insert into %I.retencion_formato_campos (%s) values (%s) on conflict do nothing',
          v_schema,
          array_to_string(v_cols, ', '),
          array_to_string(v_vals, ', ')
        );
      end if;
    end loop;
  end if;
end $$;
