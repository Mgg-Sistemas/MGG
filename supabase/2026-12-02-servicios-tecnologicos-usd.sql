begin;
alter table public.proveedores alter column rif drop not null;
alter table public.proveedores drop constraint if exists proveedores_rif_requerido;
alter table public.proveedores add constraint proveedores_rif_requerido check (
  rif is not null or (origen='internacional' and 'SERVICIOS TECNOLÓGICOS USD'=any(categorias))
);


insert into public.proveedores (id, razon_social, rif, origen, categorias)
select md5('proveedor-tecnologico:' || nombre)::uuid, nombre, null, 'internacional', array['SERVICIOS TECNOLÓGICOS USD']
from (values ('PROVEEDOR DE SERVICIO - BASE DE DATOS (SUPABASE)'),
             ('PROVEEDOR DE SERVICIO - SERVIDORES (DIGITAL OCEANS)'), ('PROVEEDOR DE IA')) v(nombre)
on conflict (id) do nothing;

do $$
begin
  if to_regclass('public.servicios_catalogo') is not null then
    insert into public.servicios_catalogo(categoria,nombre)
    values ('OTRO','BASE DE DATOS SUPABASE'), ('OTRO','SERVIDOR DIGITAL OCEANS'), ('OTRO','HERRAMIENTAS DE IA')
    on conflict (categoria,nombre) do update set activo=true;
  else
    insert into public.catalogos_pedido(scope,nombre)
    values ('servicio_categoria','SERVICIOS TECNOLÓGICOS'), ('servicio_tipo','BASE DE DATOS SUPABASE'),
           ('servicio_tipo','SERVIDOR DIGITAL OCEANS'), ('servicio_tipo','HERRAMIENTAS DE IA')
    on conflict do nothing;
  end if;
end $$;

create or replace function public.servicio_tecnologico_usd(fila jsonb)
returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select coalesce(fila->>'descripcion','') ~* '(BASE DE DATOS SUPABASE|SERVIDOR DIGITAL OCEANS|HERRAMIENTAS DE IA)'
 or exists (select 1 from public.proveedores p where p.id::text=fila->>'proveedor_id'
   and 'SERVICIOS TECNOLÓGICOS USD'=any(p.categorias))
 or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(fila->'items')='array' then fila->'items' else '[]'::jsonb end) i
   where concat_ws(' ',i->>'nombre',i->>'descripcion',i->>'servicio_tipo',i->>'tipo') ~* '(BASE DE DATOS SUPABASE|SERVIDOR DIGITAL OCEANS|HERRAMIENTAS DE IA)');
$$;
revoke all on function public.servicio_tecnologico_usd(jsonb) from public, anon;

create or replace function public.validar_pago_servicio_tecnologico()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare
  fila jsonb := to_jsonb(new);
  metodos jsonb := coalesce(nullif(fila->'metodo_pago','null'::jsonb), nullif(fila->'pago_legs','null'::jsonb),'[]'::jsonb);
begin
  if not public.servicio_tecnologico_usd(fila)
     and not (tg_table_name='ofertas_proveedor' and exists (
       select 1 from public.ordenes o where o.id::text=fila->>'orden_id' and public.servicio_tecnologico_usd(to_jsonb(o))
     )) then return new; end if;

  if exists (select 1 from unnest(array[fila->>'moneda',fila->>'moneda_cotizacion',fila->>'total_moneda',fila->>'anticipo_moneda']) m
       where nullif(btrim(m),'') is not null and upper(btrim(m)) not in ('USD','$','US$'))
     or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(metodos)='array' then metodos else '[]'::jsonb end) leg
       where upper(coalesce(leg->>'moneda','')) not in ('USD','$','US$')
          or coalesce(leg->>'metodo','') in ('pago_movil','efectivo_bs','transferencia_bs')) then
    raise exception 'Los servicios de Supabase, Digital Oceans y herramientas de IA solo se cotizan y pagan en USD.' using errcode='23514';
  end if;
  if tg_table_name='ordenes' then
    if fila->>'modalidad_pago'='bs' and tg_op='UPDATE'
       and to_jsonb(old)->>'modalidad_pago' is distinct from fila->>'modalidad_pago' then
      raise exception 'Selecciona pago en USD para este servicio tecnológico.' using errcode='23514';
    end if;
    new := jsonb_populate_record(new, jsonb_build_object('pago_en_divisa',true,'modalidad_pago','usd'));
  end if;
  return new;
end;
$$;
revoke all on function public.validar_pago_servicio_tecnologico() from public, anon;

do $$
declare tabla text;
begin
  foreach tabla in array array['ordenes','ofertas_proveedor','servicios_directos'] loop
    execute format('drop trigger if exists trg_servicio_tecnologico_usd on public.%I',tabla);
    execute format('create trigger trg_servicio_tecnologico_usd before insert or update on public.%I for each row execute function public.validar_pago_servicio_tecnologico()',tabla);
  end loop;
end $$;
commit;
