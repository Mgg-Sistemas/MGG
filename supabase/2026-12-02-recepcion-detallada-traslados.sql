begin;

create sequence if not exists public.traslados_transito_seq;

create table if not exists public.traslados_transito (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,
  origen text not null,
  destino text not null,
  -- [{producto_id, nombre, sku, unidad, categoria, cantidad, costo, codigo}] (lo arma la base)
  items jsonb not null default '[]'::jsonb,
  nota text,
  fotos_envio jsonb not null default '[]'::jsonb,
  enviado_por text,
  enviado_por_nombre text,
  created_at timestamptz not null default now(),
  estado text not null default 'en_transito' check (estado in ('en_transito', 'recibido', 'anulado')),
  recibido_por text,
  recibido_por_nombre text,
  recibido_en timestamptz,
  nota_recepcion text,
  fotos_recepcion jsonb not null default '[]'::jsonb,
  -- Por producto, cómo quedó al recibir: [{codigo, producto_destino_id, sku_destino, creado_en_destino, stock_destino}]
  resultado jsonb,
  anulado_por text,
  anulado_en timestamptz,
  motivo_anulacion text
);
create index if not exists traslados_transito_destino_idx on public.traslados_transito (destino, estado, created_at desc);
create index if not exists traslados_transito_origen_idx on public.traslados_transito (origen, estado, created_at desc);

-- MGG conserva un producto único con existencias por almacén.
create or replace function public._traslado_mgg_acceso(p_almacen text, p_nivel text)
returns boolean language sql stable security definer set search_path=public,pg_temp as $$
  select coalesce(exists (
    select 1 from public.usuarios u
    join public.almacenes a on a.nombre=p_almacen and a.estado='activo'
    where u.id=auth.uid() and u.estado='activo' and not coalesce(u.must_change_password,false)
      and (public.puede_modulo('inventario',p_nivel)
           or (p_nivel='lectura' and public.puede_modulo('inventario','escritura')))
      and (
        (u.sedes_asignadas is not null and not exists (
          select 1 from unnest(u.sedes_asignadas) s where nullif(btrim(s),'') is not null
        ))
        or (u.sedes_asignadas is null and lower(btrim(coalesce(u.email,''))) not in
          ('almacen.pzo.lospinos@gmail.com','almacenmatanzas2026@gmail.com'))
        or exists (
          select 1 from unnest(coalesce(u.sedes_asignadas, case lower(btrim(coalesce(u.email,'')))
            when 'almacen.pzo.lospinos@gmail.com' then array['LOS PINOS']::text[]
            when 'almacenmatanzas2026@gmail.com' then array['CENTRO DE FUNDICION - MATANZAS']::text[]
            else array[]::text[] end)) s
          where nullif(btrim(s),'') = coalesce(nullif(btrim(a.sede),''),'Sin sede')
        )
      )
  ),false);
$$;
revoke all on function public._traslado_mgg_acceso(text,text) from public, anon;
grant execute on function public._traslado_mgg_acceso(text,text) to authenticated;

alter table public.traslados_transito enable row level security;
drop policy if exists traslado_mgg_leer on public.traslados_transito;
create policy traslado_mgg_leer on public.traslados_transito for select to authenticated using (
  public._traslado_mgg_acceso(origen,'lectura') or public._traslado_mgg_acceso(destino,'lectura')
);
grant select on public.traslados_transito to authenticated;
revoke all on public.traslados_transito from anon;
-- Valida el renglón contra el producto y la cantidad del envío.
create or replace function public._conteo_traslado(p_item jsonb, p_conteo jsonb)
returns jsonb language plpgsql immutable set search_path=pg_catalog as $$
declare
  enviado numeric := (p_item->>'cantidad')::numeric;
  recibido numeric;
  motivo text := nullif(btrim(p_conteo->>'motivo'), '');
begin
  if jsonb_typeof(p_conteo) is distinct from 'object'
     or (p_conteo->>'producto_id') is distinct from (p_item->>'producto_id')
     or jsonb_typeof(p_conteo->'cantidad_recibida') is distinct from 'number' then
    raise exception 'Confirma cuánto llegó de %.', p_item->>'nombre' using errcode='23514';
  end if;
  recibido := (p_conteo->>'cantidad_recibida')::numeric;
  if recibido < 0 or recibido > enviado or round(recibido,4) <> recibido then
    raise exception 'Cantidad recibida inválida para %.', p_item->>'nombre' using errcode='23514';
  end if;
  if recibido < enviado and (motivo is null or length(motivo)>500) then
    raise exception 'Indica el motivo del faltante de %.', p_item->>'nombre' using errcode='23514';
  end if;
  return jsonb_build_object('producto_id',p_item->>'producto_id','cantidad_recibida',recibido,
    'faltante',enviado-recibido,'motivo',case when recibido < enviado then motivo end);
end $$;
revoke all on function public._conteo_traslado(jsonb,jsonb) from public, anon, authenticated;

create or replace function public.traslado_transito_enviar(p jsonb)
returns public.traslados_transito language plpgsql security definer set search_path=public,pg_temp as $$
declare
  v_email text := lower(nullif(auth.jwt()->>'email',''));
  v_origen text := nullif(btrim(p->>'origen'),'');
  v_destino text := nullif(btrim(p->>'destino'),'');
  v_t public.traslados_transito;
  v_src public.productos;
  v_item jsonb;
  v_cantidad numeric;
  v_costo numeric;
  v_items jsonb := '[]'::jsonb;
  v_codigo text;
  v_id uuid := gen_random_uuid();
begin
  if v_email is null or not public._traslado_mgg_acceso(v_origen,'escritura') then
    raise exception 'Sin permiso para despachar desde ese almacén.' using errcode='42501';
  end if;
  if v_destino is null or v_destino=v_origen or not exists(
    select 1 from public.almacenes where nombre=v_destino and estado='activo'
  ) then raise exception 'Elige un almacén de destino activo.' using errcode='23514'; end if;
  if jsonb_typeof(p->'items') is distinct from 'array' then
    raise exception 'Agrega los productos del traslado.' using errcode='23514';
  end if;
  if jsonb_array_length(p->'items') not between 1 and 30 then
    raise exception 'El traslado debe contener de 1 a 30 productos.' using errcode='23514';
  end if;
  if (select count(distinct x->>'producto_id') from jsonb_array_elements(p->'items') x) <> jsonb_array_length(p->'items') then
    raise exception 'Indica cada producto una sola vez.' using errcode='23514';
  end if;
  v_codigo := 'TRM-' || lpad(nextval('public.traslados_transito_seq')::text,5,'0');
  for v_item in select x from jsonb_array_elements(p->'items') with ordinality t(x,n) order by n loop
    select * into v_src from public.productos where id=(v_item->>'producto_id')::uuid and estado='activo' for update;
    if not found then raise exception 'Producto inexistente o inactivo.' using errcode='23503'; end if;
    if jsonb_typeof(v_item->'cantidad') is distinct from 'number' then
      raise exception 'Indica la cantidad de %.',v_src.nombre using errcode='23514';
    end if;
    v_cantidad := (v_item->>'cantidad')::numeric;
    if v_cantidad<=0 or round(v_cantidad,4)<>v_cantidad then
      raise exception 'Cantidad inválida para %.',v_src.nombre using errcode='23514';
    end if;
    select costo_promedio into v_costo from public.existencias where producto_id=v_src.id and almacen=v_origen for update;
    v_costo := coalesce(nullif(v_costo,0),v_src.precio,0);
    perform public.registrar_movimiento_stock(jsonb_build_object(
      'producto_id',v_src.id,'almacen',v_origen,'tipo','transferencia','delta',-v_cantidad,
      'actor',v_email,'actor_name',p->>'actor_name','ref_tipo','traslado_telefono','ref_codigo',v_codigo,
      'ref_id',v_id,'destino',v_destino,'detalle','Traslado '||v_codigo||' en tránsito hacia '||v_destino));
    v_items := v_items || jsonb_build_array(jsonb_build_object('producto_id',v_src.id,'nombre',v_src.nombre,
      'sku',v_src.sku,'unidad',v_src.unidad,'cantidad',v_cantidad,'costo',v_costo,'codigo',v_codigo));
  end loop;
  insert into public.traslados_transito(id,codigo,origen,destino,items,nota,enviado_por,enviado_por_nombre)
  values(v_id,v_codigo,v_origen,v_destino,v_items,nullif(btrim(p->>'nota'),''),v_email,p->>'actor_name') returning * into v_t;
  return v_t;
end $$;

create or replace function public.traslado_transito_recibir_detalle(p_id uuid, p jsonb)
returns public.traslados_transito language plpgsql security definer set search_path=public,pg_temp as $$
declare
  v_t public.traslados_transito;
  v_item jsonb;
  v_detalle jsonb;
  v_res jsonb := '[]'::jsonb;
  v_cantidad numeric;
  v_m public.movimientos;
  v_email text := lower(nullif(auth.jwt()->>'email',''));
begin
  select * into v_t from public.traslados_transito where id=p_id for update;
  if not found then raise exception 'Traslado inexistente.' using errcode='23503'; end if;
  if v_email is null or not public._traslado_mgg_acceso(v_t.destino,'escritura') then
    raise exception 'Sin permiso para recibir en ese almacén.' using errcode='42501';
  end if;
  if v_t.estado <> 'en_transito' then raise exception 'El traslado ya no está en tránsito.' using errcode='23514'; end if;
  if jsonb_typeof(p->'conteos') is distinct from 'array' then
    raise exception 'Confirma cada producto del traslado.' using errcode='23514';
  end if;
  if jsonb_array_length(p->'conteos') <> jsonb_array_length(v_t.items) then
    raise exception 'Confirma todos los productos del traslado.' using errcode='23514';
  end if;

  for i in 0 .. jsonb_array_length(v_t.items)-1 loop
    v_item := v_t.items->i;
    v_detalle := public._conteo_traslado(v_item,p->'conteos'->i);
    v_cantidad := (v_detalle->>'cantidad_recibida')::numeric;
    if v_cantidad > 0 then
      if not exists(select 1 from public.productos where id=(v_item->>'producto_id')::uuid and estado='activo' and unidad=v_item->>'unidad' for update) then
        raise exception 'Revisa el estado y la unidad de % antes de recibir.',v_item->>'nombre' using errcode='23514';
      end if;
      v_m := public.registrar_movimiento_stock(jsonb_build_object(
        'producto_id',v_item->>'producto_id','almacen',v_t.destino,'tipo','transferencia','delta',v_cantidad,
        'precio_unitario',v_item->>'costo','actor',v_email,'actor_name',p->>'actor_name',
        'ref_tipo','traslado_telefono','ref_codigo',v_t.codigo,'ref_id',v_t.id,
        'detalle','Recepción de '||v_t.codigo||' desde '||v_t.origen||
          coalesce(' · Faltante: '||(v_detalle->>'motivo'),'')
      ));
      v_detalle := v_detalle || jsonb_build_object('stock_destino',v_m.stock_despues);
    end if;
    v_res := v_res || jsonb_build_array(v_detalle);
  end loop;
  update public.traslados_transito set estado='recibido',recibido_por=v_email,recibido_por_nombre=p->>'actor_name',
    recibido_en=now(),nota_recepcion=nullif(btrim(p->>'nota'),''),resultado=v_res
  where id=p_id returning * into v_t;
  return v_t;
end $$;

create or replace function public.traslado_transito_anular(p_id uuid, p_motivo text, p_actor_name text default null)
returns public.traslados_transito language plpgsql security definer set search_path=public,pg_temp as $$
declare
  v_t public.traslados_transito;
  v_item jsonb;
  v_email text := lower(nullif(auth.jwt()->>'email',''));
begin
  select * into v_t from public.traslados_transito where id=p_id for update;
  if not found then raise exception 'Traslado inexistente.' using errcode='23503'; end if;
  if v_email is null or not public._traslado_mgg_acceso(v_t.origen,'escritura') then
    raise exception 'Sin permiso para anular en ese almacén.' using errcode='42501';
  end if;
  if v_t.estado <> 'en_transito' or coalesce(length(btrim(p_motivo)),0)<3 then
    raise exception 'Indica un motivo para anular un traslado en tránsito.' using errcode='23514';
  end if;
  for v_item in select x from jsonb_array_elements(v_t.items) x loop
    perform public.registrar_movimiento_stock(jsonb_build_object(
      'producto_id',v_item->>'producto_id','almacen',v_t.origen,'tipo','transferencia','delta',v_item->>'cantidad',
      'precio_unitario',v_item->>'costo','actor',v_email,'actor_name',p_actor_name,
      'ref_tipo','traslado_anulado','ref_codigo',v_t.codigo,'ref_id',v_t.id,
      'detalle','Traslado '||v_t.codigo||' anulado: '||btrim(p_motivo)
    ));
  end loop;
  update public.traslados_transito set estado='anulado',anulado_por=v_email,anulado_en=now(),motivo_anulacion=btrim(p_motivo)
  where id=p_id returning * into v_t;
  return v_t;
end $$;

revoke all on function public.traslado_transito_enviar(jsonb) from public, anon;
grant execute on function public.traslado_transito_enviar(jsonb) to authenticated;
revoke all on function public.traslado_transito_anular(uuid,text,text) from public, anon;
grant execute on function public.traslado_transito_anular(uuid,text,text) to authenticated;
-- Realtime: la Mina ve llegar el traslado sin recargar.
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
                 and schemaname = 'public' and tablename = 'traslados_transito') then
    alter publication supabase_realtime add table public.traslados_transito;
  end if;
end $$;
revoke all on function public.traslado_transito_recibir_detalle(uuid,jsonb) from public, anon;
grant execute on function public.traslado_transito_recibir_detalle(uuid,jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;
