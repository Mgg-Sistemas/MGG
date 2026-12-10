-- MGG · Delivery · CONSULTA PREVIA, sin modificaciones
-- Versión: 1.0
-- Creado: 2026-12-10 (America/Caracas)
-- Aplicado (migración asociada): PENDIENTE. No equivale a ejecutar esta consulta.
-- Ejecutar antes de delivery-recorridos-proteccion-2026-12-10.sql.
-- Revisar resultados y guardar las definiciones de funciones devueltas.
begin read only;
set local statement_timeout = '30s';

-- 1. Dependencias: todas las filas deben indicar compatible=true.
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
)
select tabla,columna, exists(select 1 from information_schema.columns c
  where c.table_schema='public' and c.table_name=r.tabla and c.column_name=r.columna) as compatible
from requeridas r order by tabla,columna;

select firma, to_regprocedure(firma) is not null as compatible from (values
  ('auth.uid()'),('public.delivery_tomar(uuid,text)'),('public.delivery_puede(text)'),
  ('public.flota_puede(text,text)'),('public.puede_modulo(text,text)'),
  ('public.delivery_cambiar_vehiculo(uuid,uuid)')
) f(firma);
select rol, exists(select 1 from pg_roles where rolname=rol) as compatible
from (values('anon'),('authenticated')) r(rol);

-- 2. Diagnóstico de datos. Solo cuenta: no imprime fotos, correos ni pedidos.
-- Si el esquema es incompatible, este bloque informa la causa y no cambia nada.
do $$
declare total bigint; con_evidencia bigint; activos bigint; admins bigint; formatos bigint;
begin
  select count(*), count(*) filter(where estado in ('aceptado','en_ruta')),
    count(*) filter(where estado='entregado' or jsonb_array_length(fotos_recibo)>0
      or jsonb_array_length(fotos_factura)>0 or jsonb_array_length(fotos_entrega)>0
      or exists(select 1 from jsonb_array_elements(historial) h where h->>'evento' in ('fotos_factura','entregado')))
    into total,activos,con_evidencia from public.delivery_pedidos;
  select count(*) into admins from public.usuarios where lower(role) in ('admin','administrador') and estado='activo';
  select count(*) into formatos from public.delivery_pedidos where fotos_recibo is null or fotos_factura is null
    or fotos_entrega is null or historial is null or jsonb_typeof(fotos_recibo)<>'array'
    or jsonb_typeof(fotos_factura)<>'array' or jsonb_typeof(fotos_entrega)<>'array' or jsonb_typeof(historial)<>'array';
  raise notice 'Pedidos totales: %. En curso: %. Con evidencia identificable: %. Administradores activos por rol: %. Formatos a revisar: %.',total,activos,con_evidencia,admins,formatos;
exception when others then raise notice 'DETENER: revisar compatibilidad antes de aplicar: %',sqlerrm;
end $$;

-- 3. Conservar estas definiciones como respaldo antes de reemplazar funciones.
select p.oid::regprocedure as funcion, pg_get_functiondef(p.oid) as definicion_actual
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname in ('delivery_cambiar_vehiculo','delivery_admin_por_rol',
  'delivery_proteger_evidencia','delivery_proteger_modalidad','delivery_liberar_admin','delivery_tomar_recorrido')
order by p.proname;

-- 4. Triggers actuales: revisar otras automatizaciones que puedan intervenir.
select tgrelid::regclass as tabla,tgname,pg_get_triggerdef(oid) as definicion
from pg_trigger where not tgisinternal and tgrelid in (to_regclass('public.delivery_pedidos'),to_regclass('public.ordenes'))
order by tabla,tgname;
commit;
