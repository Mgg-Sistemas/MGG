// PostgreSQL embebido y aislado. No conecta a producción.
// node scripts/check-delivery-recorridos-db.mjs <ruta a @electric-sql/pglite/dist/index.js>
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const { PGlite } = await import(process.argv[2] ? pathToFileURL(process.argv[2]).href : '@electric-sql/pglite');
const db = new PGlite();
const uid = n => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const esquema = `
create role anon; create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid',true),'')::uuid $$;
create table usuarios(id uuid primary key, role text, estado text);
create table ordenes(id uuid primary key, entrega_modalidad text, historial jsonb default '[]');
create table delivery_vehiculos(id uuid primary key, activo boolean default true, flota text default 'delivery', estado text default 'disponible', updated_at timestamptz);
create table delivery_pedidos(id uuid primary key default gen_random_uuid(), orden_id uuid references ordenes(id),
  tipo text default 'oc', flota text default 'delivery', estado text default 'en_ruta', repartidor_id uuid,
  vehiculo_id uuid, aceptado_en timestamptz default now(), entregado_en timestamptz, cancelado_en timestamptz,
  updated_at timestamptz default now(), motivo_cancel text, detalle_cancel text,
  fotos_recibo jsonb default '[]', fotos_factura jsonb default '[]', fotos_entrega jsonb default '[]', historial jsonb default '[]');
create unique index toma_unica on delivery_pedidos(orden_id,tipo) where estado <> 'cancelado';
create function delivery_a_historial_oc() returns trigger language plpgsql set search_path = public as $$
begin update ordenes set historial=historial || jsonb_build_array(jsonb_build_object('evento',new.estado)) where id=new.orden_id; return new; end $$;
create trigger trg_delivery_a_historial_oc after insert or update of estado on delivery_pedidos for each row execute function delivery_a_historial_oc();
create function delivery_puede(text) returns boolean language sql as $$ select auth.uid() is not null $$;
create function flota_puede(text,text) returns boolean language sql as $$ select auth.uid() is not null $$;
create function puede_modulo(text,text) returns boolean language sql as $$ select false $$;
create function delivery_cambiar_vehiculo(p_pedido_id uuid,p_vehiculo_id uuid) returns uuid language sql as $$ select null::uuid $$;
create function delivery_tomar(p_id uuid,p_tipo text) returns delivery_pedidos language plpgsql set search_path = public as $$
declare d delivery_pedidos; begin
  if (select entrega_modalidad from ordenes where id=p_id) <> 'delivery' then raise exception 'Ya no requiere delivery'; end if;
  insert into delivery_pedidos(orden_id,tipo,repartidor_id) values(p_id,p_tipo,auth.uid()) returning * into d; return d;
end $$;
`;
await db.exec(esquema);
const migracion = await readFile(new URL('../supabase/sql/delivery/delivery-recorridos-proteccion-2026-12-10.sql', import.meta.url), 'utf8');
const consulta = await readFile(new URL('../supabase/sql/delivery/delivery-recorridos-proteccion-2026-12-10-consulta.sql', import.meta.url), 'utf8');
const previo = await db.exec(consulta);
assert.equal(previo.find(r => r.rows?.[0]?.consulta_previa_delivery)?.rows[0].consulta_previa_delivery.compatible, true);
await db.exec(migracion);
await db.query('insert into usuarios values ($1,$2,$3),($4,$5,$6)', [uid(1),'delivery','activo',uid(2),'admin','activo']);
const asUser = id => db.query("select set_config('app.uid',$1,false)", [uid(id)]);
const create = async (id, fotos = '[]') => {
  await db.query('insert into ordenes(id,entrega_modalidad) values ($1,$2)', [uid(id),'delivery']);
  await db.query('insert into delivery_pedidos(id,orden_id,repartidor_id,fotos_recibo) values ($1,$1,$2,$3)', [uid(id),uid(1),fotos]);
};
let checks = 0;
async function rejects(sql, params, pattern) { await assert.rejects(db.query(sql,params), pattern); checks++; }
await asUser(1);
await create(10, '[{"path":"recibo"}]');
await rejects("update delivery_pedidos set estado='cancelado' where id=$1",[uid(10)], /evidencias/);
await db.query("update delivery_pedidos set fotos_recibo='[]',evidencia_registrada_en=null where id=$1",[uid(10)]);
await rejects("update delivery_pedidos set estado='cancelado' where id=$1",[uid(10)], /evidencias/);
await rejects("update ordenes set entrega_modalidad='proveedor' where id=$1",[uid(10)], /evidencias/);
await rejects('select delivery_liberar_admin($1,$2)',[uid(10),'Excepción probada'], /Operación no permitida/);
// Rol con full no adquiere la excepción. Tampoco una cuenta admin inactiva.
await db.exec("create or replace function puede_modulo(text,text) returns boolean language sql as $$ select true $$;");
await rejects('select delivery_liberar_admin($1,$2)',[uid(10),'Excepción probada'], /Operación no permitida/);
await asUser(2);
await rejects('select delivery_liberar_admin($1,$2)',[uid(10),''], /motivo/);
await db.query("update usuarios set estado='inactivo' where id=$1",[uid(2)]);
await rejects('select delivery_liberar_admin($1,$2)',[uid(10),'Excepción probada'], /Operación no permitida/);
await db.query("update usuarios set estado='activo' where id=$1",[uid(2)]);
await db.query('select delivery_liberar_admin($1,$2)',[uid(10),'Liberar por devolución documentada']);
assert.equal((await db.query('select estado from delivery_pedidos where id=$1',[uid(10)])).rows[0].estado,'cancelado'); checks++;
assert.equal((await db.query('select count(*)::int as n from delivery_liberaciones_admin where usada')).rows[0].n,1); checks++;
await db.query("update ordenes set entrega_modalidad='proveedor' where id=$1",[uid(10)]); checks++;
await asUser(1);
await create(11);
await db.query("update ordenes set entrega_modalidad='carga_pesada' where id=$1",[uid(11)]);
assert.equal((await db.query('select estado from delivery_pedidos where id=$1',[uid(11)])).rows[0].estado,'cancelado'); checks++;
await rejects("update delivery_pedidos set fotos_factura='[{\"path\":\"tardia\"}]' where id=$1",[uid(11)], /ya no está en curso/);
for (const n of [20,21,22]) await db.query('insert into ordenes(id,entrega_modalidad) values ($1,$2)',[uid(n),n === 21 ? 'proveedor' : 'delivery']);
const plan = ids => JSON.stringify(ids.map(n => ({orden_id:uid(n),tipo:'oc'})));
await rejects('select delivery_tomar_recorrido($1)',[plan([20,21])], /Ya no requiere/);
assert.equal((await db.query('select count(*)::int as n from delivery_pedidos where orden_id=$1',[uid(20)])).rows[0].n,0); checks++;
await db.query('select delivery_tomar_recorrido($1)',[plan([20,22])]);
assert.equal((await db.query('select count(*)::int as n from delivery_pedidos where orden_id=any($1)',[[uid(20),uid(22)]])).rows[0].n,2); checks++;
await rejects('select delivery_tomar_recorrido($1)',[JSON.stringify([{orden_id:uid(11),pedido_id:uid(11),tipo:'oc'}])], /retirado/);
await db.query('insert into delivery_vehiculos(id) values($1)',[uid(90)]);
const activo = (await db.query('select id from delivery_pedidos where orden_id=$1',[uid(20)])).rows[0].id;
await db.query('select delivery_cambiar_vehiculo($1,$2)',[activo,uid(90)]);
assert.equal((await db.query('select count(*)::int as n from delivery_pedidos where vehiculo_id=$1',[uid(90)])).rows[0].n,2); checks++;
await create(30);
await db.query('update delivery_pedidos set repartidor_id=$1 where id=$2',[uid(3),uid(30)]);
await asUser(3);
await rejects('select delivery_cambiar_vehiculo($1,$2)',[uid(30),uid(90)], /otro recorrido/);
await asUser(1);
// Auditoría invisible para roles operativos incluso consultando la tabla directamente.
await db.exec('grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated; set role authenticated;');
assert.equal((await db.query('select count(*)::int as n from delivery_liberaciones_admin')).rows[0].n,0); checks++;
await db.exec('reset role;');
await db.exec(consulta);
await db.close();
// Inyectar un fallo antes del COMMIT: ni columnas ni funciones deben sobrevivir.
const fallida = new PGlite(); await fallida.exec(esquema);
await assert.rejects(fallida.exec(migracion.replace("notify pgrst, 'reload schema';", "select 1/0;")), /division by zero/);
await fallida.exec('rollback;');
assert.equal((await fallida.query("select count(*)::int as n from information_schema.columns where table_name='delivery_pedidos' and column_name='evidencia_registrada_en'")).rows[0].n,0); checks++;
assert.equal((await fallida.query("select to_regprocedure('public.delivery_liberar_admin(uuid,text)') as f")).rows[0].f,null); checks++;
await fallida.close();
console.log(`PostgreSQL aislado: ${checks} verificaciones correctas.`);
