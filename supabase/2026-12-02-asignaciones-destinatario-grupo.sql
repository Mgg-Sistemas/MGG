begin;
alter table public.asignaciones_actas
  add column if not exists destinatario_grupo text, alter column personal_id drop not null;
alter table public.asignaciones
  add column if not exists destinatario_grupo text, alter column personal_id drop not null;
alter table public.asignaciones_actas drop constraint if exists asignaciones_actas_destinatario_check;
alter table public.asignaciones_actas add constraint asignaciones_actas_destinatario_check check (
  (personal_id is not null and destinatario_grupo is null) or
  (personal_id is null and destinatario_grupo is not null and char_length(btrim(destinatario_grupo)) between 1 and 120)
);
alter table public.asignaciones drop constraint if exists asignaciones_destinatario_check;
alter table public.asignaciones add constraint asignaciones_destinatario_check check (
  (personal_id is not null and destinatario_grupo is null) or
  (personal_id is null and destinatario_grupo is not null and char_length(btrim(destinatario_grupo)) between 1 and 120)
);

create or replace function public.asignaciones_importar_acta(p jsonb)
returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare
  v_actor text := nullif(auth.jwt()->>'email','');
  v_empresa text := upper(btrim(p->>'empresa_clave'));
  v_numero text := btrim(p->>'numero');
  v_fecha date := (p->>'fecha')::date;
  v_personal uuid := nullif(p->>'personal_id','')::uuid;
  v_grupo text := nullif(btrim(p->>'destinatario_grupo'),'');
  v_acta public.asignaciones_actas;
  v_item jsonb;
  v_categoria text;
begin
  if v_actor is null or not exists(select 1 from public.usuarios where id=auth.uid() and estado='activo'
      and not coalesce(must_change_password,false)) then
    raise exception 'Sesión no válida.' using errcode='42501';
  end if;
  if not public.puede_modulo('asignaciones','escritura') then
    raise exception 'Sin permiso de Asignaciones.' using errcode='42501';
  end if;
  if v_numero is null or v_numero !~ '^[0-9]{3,}-[0-9]{4}$' or v_fecha is null
    or (v_grupo is null and not exists(select 1 from public.personal where id=v_personal))
    or (v_grupo is not null and (v_personal is not null or char_length(v_grupo)>120)) then raise exception 'Acta, fecha o destinatario inválidos.' using errcode='23514'; end if;
  if not exists(select 1 from public.admin_empresas where clave=v_empresa and activa) then
    raise exception 'Selecciona una empresa activa.' using errcode='23514';
  end if;
  if jsonb_typeof(p->'items') is distinct from 'array' then
    raise exception 'Agrega los renglones del acta.' using errcode='23514';
  end if;
  if jsonb_array_length(p->'items') not between 1 and 100 then
    raise exception 'Cada acta debe tener entre 1 y 100 renglones.' using errcode='23514';
  end if;
  insert into public.asignaciones_actas(numero,fecha,personal_id,destinatario_grupo,empresa_clave,entrega_nombre,entrega_cedula,entrega_cargo,observaciones,creado_por,historico)
  values(v_numero,v_fecha,v_personal,v_grupo,v_empresa,nullif(btrim(p->>'entrega_nombre'),''),nullif(btrim(p->>'entrega_cedula'),''),
    nullif(btrim(p->>'entrega_cargo'),''),nullif(btrim(p->>'observaciones'),''),v_actor,true) returning * into v_acta;
  for v_item in select value from jsonb_array_elements(p->'items') loop
    if coalesce(v_item->>'categoria','') not in ('linea','equipo','dotacion','epp','oficina','herramienta','otro')
       or nullif(btrim(v_item->>'descripcion'),'') is null
       or jsonb_typeof(v_item->'cantidad') is distinct from 'number'
       or (v_item->>'cantidad')::numeric <= 0
       or (v_item->>'categoria'='linea' and nullif(btrim(v_item->>'numero_linea'),'') is null) then
      raise exception 'Hay un renglón inválido en el acta %.',v_numero using errcode='23514';
    end if;
    v_categoria := case v_item->>'categoria' when 'linea' then 'linea_telefonica'
      when 'equipo' then 'equipo_electronico' when 'oficina' then 'material_oficina' else v_item->>'categoria' end;
    insert into public.asignaciones(personal_id,destinatario_grupo,fecha_asignacion,acta_id,empresa_clave,tipo,descripcion,cantidad,unidad,serial,numero_linea,
      retornable,estado,historico,descontado,observaciones,creado_por)
    values(v_personal,v_grupo,v_fecha,v_acta.id,v_empresa,v_categoria,btrim(v_item->>'descripcion'),(v_item->>'cantidad')::numeric,
      nullif(btrim(v_item->>'unidad'),''),nullif(btrim(v_item->>'serial'),''),nullif(btrim(v_item->>'numero_linea'),''),
      coalesce((v_item->>'retornable')::boolean,true),'asignado',true,false,'Importación histórica sin movimiento de stock.',v_actor);
  end loop;
  return v_acta.id;
end $$;
revoke all on function public.asignaciones_importar_acta(jsonb) from public, anon;
grant execute on function public.asignaciones_importar_acta(jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;
