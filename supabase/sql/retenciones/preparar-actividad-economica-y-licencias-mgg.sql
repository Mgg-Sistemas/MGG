-- ============================================================
-- Módulo: retenciones
-- Archivo: preparar-actividad-economica-y-licencias-mgg.sql
-- Propósito:
--   1. Sembrar tipos de licencia por defecto en `config['retenciones.parametros']`
--      si `licencia_tipos` aún no existe o está vacío (sin pisar configuraciones previas).
--   2. Permitir que usuarios con permiso de Retenciones (escritura/full) también puedan
--      añadir, modificar o deshabilitar códigos CIIU en `public.actividades_economicas`.
--   3. Agregar columnas opcionales a `public.retencion_perfil_proveedor` para guardar
--      el formulario completo de Licencia de actividad económica y Actividad de ordenanza.
--   4. Crear la clasificación base `Actividades Económicas · Municipio Caroní (ISAE)`
--      en `public.retencion_clasificaciones` (`ente = 'alcaldia_caroni'`, `impuesto = 'municipal'`)
--      y sembrar las 108 actividades oficiales de la Ordenanza ISAE de Caroní
--      (Gaceta Municipal Extraordinaria N° 018/2024, 02/02/2024) en
--      `public.retencion_clasificacion_filas` de forma idempotente.
-- Idempotente y seguro para ejecutar en Supabase SQL Editor.
-- ============================================================

begin;

-- 1. Tipos de licencia por defecto en config['retenciones.parametros']
insert into public.config (key, value)
values (
  'retenciones.parametros',
  jsonb_build_object(
    'licencia_tipos', jsonb_build_array(
      jsonb_build_object('id', 'lic-permanente', 'nombre', 'Permanente', 'activo', true),
      jsonb_build_object('id', 'lic-provisional', 'nombre', 'Provisional', 'activo', true),
      jsonb_build_object('id', 'lic-temporal', 'nombre', 'Temporal', 'activo', true)
    )
  )
)
on conflict (key) do update
set value = case
  when jsonb_typeof(config.value -> 'licencia_tipos') = 'array'
       and jsonb_array_length(config.value -> 'licencia_tipos') > 0
    then config.value
  else coalesce(config.value, '{}'::jsonb) || jsonb_build_object(
    'licencia_tipos', jsonb_build_array(
      jsonb_build_object('id', 'lic-permanente', 'nombre', 'Permanente', 'activo', true),
      jsonb_build_object('id', 'lic-provisional', 'nombre', 'Provisional', 'activo', true),
      jsonb_build_object('id', 'lic-temporal', 'nombre', 'Temporal', 'activo', true)
    )
  )
end;

-- 2. Habilitar gestión de `actividades_economicas` (CIIU) también desde Retenciones
do $$
begin
  if to_regclass('public.actividades_economicas') is not null then
    drop policy if exists "actividades write modulo" on public.actividades_economicas;
    create policy "actividades write modulo" on public.actividades_economicas for all
      using (
        (select public.puede_modulo('proveedores', 'escritura'))
        or (select public.puede_modulo('pedidos', 'escritura'))
        or (select public.puede_modulo('retenciones', 'escritura'))
      )
      with check (
        (select public.puede_modulo('proveedores', 'escritura'))
        or (select public.puede_modulo('pedidos', 'escritura'))
        or (select public.puede_modulo('retenciones', 'escritura'))
      );
  end if;
end $$;

-- 3. Columnas completas de Licencia y Actividad Económica en `retencion_perfil_proveedor`
alter table public.retencion_perfil_proveedor
  add column if not exists licencia_estado text default 'por_solicitar',
  add column if not exists licencia_tipo text,
  add column if not exists licencia_vence date,
  add column if not exists licencia_ente text,
  add column if not exists actividad_ente text,
  add column if not exists actividad_ordenanza text,
  add column if not exists actividad_descripcion text,
  add column if not exists observacion text;

-- 4. Clasificación ISAE Caroní + 108 códigos oficiales de la Gaceta Municipal N° 018/2024 (02/02/2024)
do $$
declare
  v_clasif_id uuid;
begin
  if to_regclass('public.retencion_clasificaciones') is null
     or to_regclass('public.retencion_clasificacion_filas') is null then
    return;
  end if;

  select id into v_clasif_id
  from public.retencion_clasificaciones
  where ente = 'alcaldia_caroni' and coalesce(impuesto, '') = 'municipal' and not oculto
  order by created_at asc
  limit 1;

  if v_clasif_id is null then
    insert into public.retencion_clasificaciones (
      ente, impuesto, nombre, territorio, fuente, activo, oculto
    ) values (
      'alcaldia_caroni',
      'municipal',
      'Actividades Económicas · Municipio Caroní (ISAE)',
      'Municipio Caroní, Edo. Bolívar',
      'Gaceta Municipal de Caroní Ed. Extraordinaria N° 018/2024 (02/02/2024)',
      true,
      false
    )
    returning id into v_clasif_id;
  end if;

  insert into public.retencion_clasificacion_filas (
    clasificacion_id, codigo, descripcion, sujeto, pct, base_pct,
    minimo, minimo_unidad, fuente, vigente_desde, activo, oculto
  )
  select
    v_clasif_id,
    v.codigo,
    v.descripcion,
    null,
    v.alicuota,
    100,
    v.mt,
    'mmv',
    'Gaceta Municipal de Caroní Ed. Extraordinaria N° 018/2024 (02/02/2024), Anexo Clasificador ISAE',
    date '2024-02-02',
    true,
    false
  from (values
    ('2.1.01',    'Industria de la carne', 1.00, 12),
    ('2.1.02',    'Industrias lácteas', 1.00, 12),
    ('2.1.03',    'Industria de conservación de frutas, hortalizas y similares', 1.00, 12),
    ('2.1.04',    'Fabricación de aceites y grasas animales y/o vegetales', 1.00, 12),
    ('2.1.05',    'Industrias de productos alimenticios diversos para el consumo humano', 1.70, 12),
    ('2.1.06',    'Industrias de alimentos y demás productos para el consumo animal', 1.70, 12),
    ('2.1.07',    'Fabricación de bebidas no alcohólicas', 2.00, 12),
    ('2.1.08',    'Fabricación de bebidas alcohólicas obtenidas por destilación de especies vegetales nacionales', 3.00, 12),
    ('2.1.09',    'Fabricación de las demás bebidas alcohólicas y licores', 4.00, 12),
    ('2.1.10',    'Manufactura de tabaco, cigarrillos y derivados', 5.00, 12),
    ('2.1.11',    'Industria textil', 1.50, 12),
    ('2.1.12',    'Fabricación de prendas de vestir y demás accesorios de vestir', 1.50, 12),
    ('2.1.13',    'Industria del cuero natural, sintéticos y conexas', 1.50, 12),
    ('2.1.14',    'Fabricación de calzado, artículos de talabartería y guarnicionería', 1.50, 12),
    ('2.1.15',    'Industrias de la madera y corcho', 1.50, 12),
    ('2.1.16',    'Fabricación de papel y cartón y productos de estas materias', 1.50, 12),
    ('2.1.17',    'Industria de impresión, reproducción, editorial y artes gráficas', 1.00, 12),
    ('2.1.18',    'Fabricación de envases, empaques, embalajes', 1.00, 12),
    ('2.1.19',    'Fabricación de productos a partir de los derivados del petróleo del caucho y plástico', 1.50, 12),
    ('2.1.20',    'Industrias químicas', 1.50, 12),
    ('2.1.21',    'Fabricación de productos farmacéuticos, sustancias químicas medicinales y productos botánicos de uso farmacéutico', 1.00, 12),
    ('2.1.22',    'Fabricación de productos de higiene, cosméticos y otros', 1.50, 12),
    ('2.1.23',    'Industria de la transformación de otros productos minerales no metálicos e insumos para la construcción', 2.00, 12),
    ('2.1.24',    'Industria metalúrgica y metalmecánica', 1.00, 12),
    ('2.1.25',    'Fabricación de productos elaborados de metal, excepto maquinarias y equipos', 1.50, 12),
    ('2.1.26',    'Fabricación de equipos, materiales e instrumentos de informática, electrónicos y eléctricos', 1.50, 12),
    ('2.1.27',    'Fabricación de maquinarias y otros equipos e instrumentos', 1.50, 12),
    ('2.1.28',    'Fabricación de mobiliario', 2.00, 12),
    ('2.1.29',    'Fabricación de utensilios de uso industrial y domestico', 2.00, 12),
    ('2.1.30',    'Fabricación y ensamblaje de vehículos de motor, remolque o semirremolque', 2.00, 12),
    ('2.1.31',    'Fabricación de otros equipos de transporte', 2.00, 12),
    ('2.1.32',    'Fabricación de autopartes y repuestos para vehículos terrestres', 2.00, 12),
    ('2.1.33',    'Otras industrias manufactureras', 2.00, 12),
    ('2.2.01',    'Construcción de viviendas y edificios', 1.50, 12),
    ('2.2.02',    'Obras de ingeniería civil', 1.50, 12),
    ('2.2.03',    'Actividades especializadas de construcción', 1.50, 12),
    ('2.3.01',    'Construcción y servicios a la industria petrolera, petroquímica y similares', 3.00, 12),
    ('3.1.01.01', 'Mayor de materias primas y similares', 1.50, 12),
    ('3.1.02.01', 'Mayor de alimentos', 1.70, 12),
    ('3.1.02.02', 'Mayor de bebidas no alcohólicas', 2.50, 12),
    ('3.1.03.01', 'Mayor de bebidas alcohólicas', 5.00, 12),
    ('3.1.03.02', 'Mayor de cigarrillos, tabacos y derivados', 2.50, 12),
    ('3.1.04.01', 'Mayor de productos textiles, del cuero, sintéticos, del calzado, deportivos, prendas, accesorios de vestir y conexos', 1.50, 12),
    ('3.1.05.01', 'Mayor de productos y derivados de madera, corcho y artes gráficas', 1.50, 12),
    ('3.1.06.01', 'Mayor de productos químicos, derivados del petróleo y afines', 1.50, 12),
    ('3.1.06.02', 'Mayor de cauchos', 1.50, 12),
    ('3.1.06.03', 'Mayor de productos plásticos y similares', 1.50, 12),
    ('3.1.07.01', 'Mayor de medicamentos, productos de uso farmacéuticos y similares', 1.00, 12),
    ('3.1.08.01', 'Mayor de productos de higiene, cosméticos y otros', 1.50, 12),
    ('3.1.09.01', 'Mayor de materiales y productos para la construcción, metálicos, no metálicos y otro', 1.50, 12),
    ('3.1.10.01', 'Mayor de productos, maquinaria y equipos diversos, así como sus repuestos y accesorios', 1.50, 12),
    ('3.1.11',    'Otras actividades de comercio al mayor', 2.00, 12),
    ('3.2.01.01', 'Detal de materias primas y similares', 1.50, 12),
    ('3.2.02.01', 'Detal de alimentos (Abastos y Bodegas)', 1.70, 12),
    ('3.2.02.02', 'Detal de bebidas no alcohólicas', 2.50, 12),
    ('3.2.03.01', 'Detal de bebidas alcohólicas', 5.00, 12),
    ('3.2.03.02', 'Detal de cigarrillos, tabacos y derivados', 3.00, 12),
    ('3.2.04.01', 'Detal de productos textiles, del cuero, sintéticos, del calzado, deportivos, prendas, accesorios de vestir y conexos', 2.00, 12),
    ('3.2.05.01', 'Detal de productos y derivados de madera, corcho y artes gráficas', 2.00, 12),
    ('3.2.06.01', 'Detal de productos químicos, derivados del petróleo y afines', 2.50, 12),
    ('3.2.06.02', 'Detal de cauchos', 2.00, 12),
    ('3.2.06.03', 'Detal de productos plásticos y similares', 2.00, 12),
    ('3.2.07.01', 'Detal de medicamentos, productos de uso farmacéuticos y similares', 1.00, 12),
    ('3.2.08.01', 'Detal de productos de higiene, cosméticos y otros', 1.70, 12),
    ('3.2.09.01', 'Detal de materiales y productos para la construcción, metálicos, no metálicos y otros', 2.00, 12),
    ('3.2.10.01', 'Detal de productos, maquinarias y equipos diversos, así como sus repuestos y accesorios', 2.00, 12),
    ('3.2.10.02', 'Detal de vehículos', 2.50, 12),
    ('3.2.10.03', 'Detal repuestos y accesorios', 2.00, 12),
    ('3.2.11.01', 'Detal de muebles, artefactos y artículos para la industria, comercio y domésticos', 2.00, 12),
    ('3.2.12',    'Detal de equipos e instrumentos diversos, eléctricos, electrónicos, de energía solar, así como sus repuestos, accesorios y consumibles', 2.50, 12),
    ('3.2.13',    'Detal de productos y artefactos diversos en general', 2.50, 12),
    ('3.2.14.01', 'Detal de productos y artículos y materiales diversos para animales', 2.00, 12),
    ('3.2.14.02', 'Detal de alimento para animales', 1.70, 12),
    ('3.2.14.03', 'Venta de joyas, relojes y piedras preciosas', 2.50, 12),
    ('3.2.14.04', 'Supermercados, hipermercados, automercados', 2.50, 18),
    ('3.2.14.05', 'Tiendas por departamento', 2.50, 18),
    ('3.2.15',    'Otras actividades de comercio al detal no especificadas en los sub-ramos anteriores', 2.50, 12),
    ('3.3.01',    'Servicio de alimentos y bebidas preparados', 3.50, 12),
    ('3.3.02',    'Servicio deportivo, de recreación y eventos', 3.00, 12),
    ('3.3.03',    'Juegos y Apuestas licitas', 3.00, 12),
    ('3.3.04',    'Hoteles y posadas', 2.00, 12),
    ('3.3.05',    'Pensiones y Afines', 1.50, 12),
    ('3.3.06',    'Transporte de pasajeros', 1.50, 12),
    ('3.3.07',    'Transporte de carga terrestre', 2.00, 12),
    ('3.3.08',    'Servicios de almacenaje', 2.00, 12),
    ('3.3.09',    'Estaciones surtidoras de combustibles', 0.25, 12),
    ('3.3.10',    'Servicios de salud', 1.50, 12),
    ('3.3.11',    'Servicios de estética, belleza y cuidados personales', 2.00, 12),
    ('3.3.12',    'Servicios de atención, cuidado y estética para animales', 1.50, 12),
    ('3.3.13',    'Limpieza, mantenimiento, ornato y fumigación', 1.70, 12),
    ('3.3.14',    'Servicios de formación, vigilancia y servicios diversos prestados por agencias especializadas', 2.50, 12),
    ('3.3.15',    'Servicio de estacionamiento', 2.00, 12),
    ('3.3.16',    'Arrendamientos diversos de maquinarias y equipos en general', 2.00, 18),
    ('3.3.17.1',  'Servicios radiodifusión', 0.50, 12),
    ('3.3.17.2',  'Servicios telecomunicaciones', 1.00, 12),
    ('3.3.18',    'Servicios de tecnología y medios de difusión', 2.00, 7.2),
    ('3.3.19',    'Servicios fotográficos, de imprenta y reproducción', 2.50, 12),
    ('3.3.20',    'Servicios de instalación y reparación de artefactos, equipos y accesorios', 1.50, 12),
    ('3.3.21',    'Servicios de mecánica, electricidad, gas y similares', 2.00, 12),
    ('3.3.22',    'Bancos universales e instituciones financieras', 3.00, 18),
    ('3.3.23',    'Instituciones de seguros y similares', 3.00, 18),
    ('3.3.24',    'Servicios inmobiliarios, de administración de inmuebles y actividades de índole similar', 3.00, 18),
    ('3.3.25',    'Servicio de publicidad', 2.00, 7.2),
    ('3.3.26',    'Servicio de mantenimiento y reparación a la industria petrolera', 2.50, 12),
    ('3.3.27',    'Servicio de mantenimiento y reparación a la industria gasífera y petroquímica', 3.00, 12),
    ('3.3.28',    'Servicio de mantenimiento preventivo y correctivo, remodelaciones menores y adecuaciones de obras civiles', 1.50, 12),
    ('3.3.29',    'Servicios de asesorías profesionales y técnicas (no prevé las actividades profesionales independientes de naturaleza civil)', 2.50, 12),
    ('3.4.01',    'Actividades industriales, comerciales, de servicios y de índole similar no especificadas en el clasificador de actividades económicas', 3.00, 18)
  ) as v(codigo, descripcion, alicuota, mt)
  where not exists (
    select 1 from public.retencion_clasificacion_filas f
    where f.clasificacion_id = v_clasif_id and f.codigo = v.codigo and not f.oculto
  );
end $$;

commit;
