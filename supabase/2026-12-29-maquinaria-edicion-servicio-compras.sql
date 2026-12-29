alter table public.maquinaria_ordenes_servicio
  add column if not exists finalidad_servicio_compras text,
  add column if not exists notas_servicio_compras text,
  add column if not exists detalle_servicio_compras jsonb;

create or replace function public.maquinaria_proyectar_detalle_servicio_compras(p_orden jsonb, p_variante text)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'parte', nullif(btrim(d.detalle->>'parte'), ''),
    'descripcion', nullif(btrim(d.detalle->>'descripcion'), ''),
    'cantidad', case when jsonb_typeof(d.detalle->'cantidad') = 'number' then d.detalle->'cantidad' end,
    'unidad', nullif(btrim(d.detalle->>'unidad'), '')
  )) order by d.item_pos, d.detalle_pos), '[]'::jsonb)
  from (
    select v.valor as detalle, 0::bigint as item_pos, v.pos as detalle_pos
    from jsonb_array_elements(case when p_variante = 'gt' and jsonb_typeof(p_orden->'detalle_servicio') = 'array'
      then p_orden->'detalle_servicio' else '[]'::jsonb end) with ordinality v(valor, pos)
    union all
    select v.valor, i.pos, v.pos
    from jsonb_array_elements(case when p_variante = 'mgg' and jsonb_typeof(p_orden->'items') = 'array'
      then p_orden->'items' else '[]'::jsonb end) with ordinality i(item, pos)
    cross join lateral jsonb_array_elements(case when jsonb_typeof(i.item->'detalle_items') = 'array'
      then i.item->'detalle_items' else '[]'::jsonb end) with ordinality v(valor, pos)
    where coalesce(i.item->>'comprar','true') <> 'false'
      and upper(coalesce(i.item->>'servicio_categoria','')) <> 'REPUESTOS'
      and coalesce(i.item->>'pieza_maquinaria','false') <> 'true'
  ) d
  where nullif(btrim(d.detalle->>'descripcion'), '') is not null
     or nullif(btrim(d.detalle->>'parte'), '') is not null;
$$;

create or replace function public.maquinaria_sincronizar_edicion_servicio_compras()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_orden jsonb := to_jsonb(new);
  v_detalle_nuevo jsonb;
  v_detalle_cambio boolean;
begin
  if v_orden->>tg_argv[0] is distinct from 'servicio' then return new; end if;
  if not exists (select 1 from public.maquinaria_ordenes_servicio s where s.orden_compra_id = new.id) then return new; end if;

  v_detalle_nuevo := public.maquinaria_proyectar_detalle_servicio_compras(v_orden, tg_argv[1]);
  v_detalle_cambio := v_detalle_nuevo is distinct from
    public.maquinaria_proyectar_detalle_servicio_compras(to_jsonb(old), tg_argv[1]);

  if not v_detalle_cambio and new.finalidad is not distinct from old.finalidad
    and new.notas is not distinct from old.notas and new.urgente is not distinct from old.urgente then return new; end if;

  update public.maquinaria_ordenes_servicio s
  set finalidad_servicio_compras = case when new.finalidad is distinct from old.finalidad
        then nullif(btrim(new.finalidad), '') else s.finalidad_servicio_compras end,
      notas_servicio_compras = case when new.notas is distinct from old.notas
        then nullif(btrim(new.notas), '') else s.notas_servicio_compras end,
      detalle_servicio_compras = case when v_detalle_cambio then v_detalle_nuevo else s.detalle_servicio_compras end,
      urgencia = case when new.urgente is distinct from old.urgente
        then case when new.urgente then 'urgente' else 'normal' end else s.urgencia end
  where s.orden_compra_id = new.id;
  return new;
end;
$$;

revoke all on function public.maquinaria_sincronizar_edicion_servicio_compras() from public, anon, authenticated;

create or replace trigger trg_maquinaria_edicion_servicio_compras
after update of finalidad, notas, urgente, items on public.ordenes
for each row execute function public.maquinaria_sincronizar_edicion_servicio_compras('clase','mgg');
