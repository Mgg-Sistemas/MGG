-- MGG · Delivery · CONSULTA PREVIA, sin modificaciones
-- Versión: 1.1 · salida única para copiar desde el editor de Supabase
-- Creado: 2026-12-10 (America/Caracas)
-- Aplicado (migración asociada): 2026-12-10, confirmado por el responsable.
-- Ejecutar esta consulta no aplica cambios.
-- Ejecutar antes de delivery-recorridos-proteccion-2026-12-10.sql.
-- Compartir el resultado completo para revisar compatibilidad y automatizaciones.
begin read only;
set local statement_timeout = '30s';
with requeridas(tabla,columna) as (values
  ('usuarios','id'),('usuarios','role'),('usuarios','estado'),
  ('ordenes','id'),('ordenes','entrega_modalidad'),
  ('delivery_pedidos','id'),('delivery_pedidos','orden_id'),('delivery_pedidos','tipo'),
  ('delivery_pedidos','flota'),('delivery_pedidos','estado'),('delivery_pedidos','repartidor_id'),
  ('delivery_pedidos','vehiculo_id'),('delivery_pedidos','aceptado_en'),('delivery_pedidos','entregado_en'),
  ('delivery_pedidos','cancelado_en'),('delivery_pedidos','updated_at'),('delivery_pedidos','motivo_cancel'),
  ('delivery_pedidos','detalle_cancel'),('delivery_pedidos','fotos_recibo'),('delivery_pedidos','fotos_factura'),
  ('delivery_pedidos','fotos_entrega'),('delivery_pedidos','historial'),
  ('delivery_vehiculos','id'),('delivery_vehiculos','activo'),('delivery_vehiculos','flota'),
  ('delivery_vehiculos','estado'),('delivery_vehiculos','updated_at')
), columnas as (
  select tabla,columna, exists(select 1 from information_schema.columns c
    where c.table_schema='public' and c.table_name=r.tabla and c.column_name=r.columna) as compatible
  from requeridas r
), funciones as (
  select firma, to_regprocedure(firma) is not null as compatible from (values
    ('auth.uid()'),('public.delivery_tomar(uuid,text)'),('public.delivery_puede(text)'),
    ('public.flota_puede(text,text)'),('public.puede_modulo(text,text)'),
    ('public.delivery_cambiar_vehiculo(uuid,uuid)')
  ) f(firma)
), roles as (
  select rol, exists(select 1 from pg_roles where rolname=rol) as compatible
  from (values('anon'),('authenticated')) r(rol)
), datos as (
  select to_jsonb(d) as fila from public.delivery_pedidos d
), conteos as (
  select count(*) as pedidos_totales,
    count(*) filter(where fila->>'estado' in ('aceptado','en_ruta')) as pedidos_en_curso,
    count(*) filter(where fila->>'estado'='entregado' or exists(
      select 1 from (values(fila->'fotos_recibo'),(fila->'fotos_entrega'),(fila->'fotos_factura')) f(fotos)
      where case when jsonb_typeof(fotos)='array' then jsonb_array_length(fotos)>0 else false end
    )) as con_evidencia_actual,
    count(*) filter(where exists(
      select 1 from (values(fila->'fotos_recibo'),(fila->'fotos_entrega'),(fila->'fotos_factura'),(fila->'historial')) f(valor)
      where coalesce(jsonb_typeof(valor),'null') <> 'array'
    )) as formatos_a_revisar
  from datos
), respaldo as (
  select p.oid::regprocedure::text as funcion, pg_get_functiondef(p.oid) as definicion_actual
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname in ('delivery_cambiar_vehiculo','delivery_a_historial_oc',
    'delivery_pedido_vehiculo_sync','trg_fn_fotos_delivery_a_orden','delivery_proteger_evidencia',
    'delivery_proteger_modalidad','delivery_liberar_admin','delivery_tomar_recorrido')
), disparadores as (
  select tgrelid::regclass::text as tabla,tgname,pg_get_triggerdef(oid) as definicion
  from pg_trigger where not tgisinternal and tgrelid in (to_regclass('public.delivery_pedidos'),to_regclass('public.ordenes'))
)
select jsonb_build_object(
  'version','1.1','creado','2026-12-10','aplicado','2026-12-10 (confirmado por el responsable)',
  'compatible',(select bool_and(compatible) from columnas) and (select bool_and(compatible) from funciones)
    and (select bool_and(compatible) from roles) and (select formatos_a_revisar=0 from conteos),
  'columnas',(select jsonb_agg(to_jsonb(c) order by tabla,columna) from columnas c),
  'funciones',(select jsonb_agg(to_jsonb(f)) from funciones f),
  'roles',(select jsonb_agg(to_jsonb(r)) from roles r),
  'conteos',(select to_jsonb(c) from conteos c),
  'administradores_activos_por_rol',(select count(*) from public.usuarios u
    where lower(to_jsonb(u)->>'role') in ('admin','administrador') and to_jsonb(u)->>'estado'='activo'),
  'respaldo_funciones',(select coalesce(jsonb_agg(to_jsonb(r) order by funcion),'[]') from respaldo r),
  'triggers',(select coalesce(jsonb_agg(to_jsonb(t) order by tabla,tgname),'[]') from disparadores t)
) as consulta_previa_delivery;
commit;
