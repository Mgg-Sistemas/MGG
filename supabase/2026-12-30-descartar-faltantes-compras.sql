create table if not exists public.compras_faltantes_descartados (
  orden_id uuid primary key references public.ordenes(id) on delete cascade,
  motivo text not null check (length(btrim(motivo)) between 1 and 500),
  descartado_en timestamptz not null default now(),
  descartado_por uuid not null
);

alter table public.compras_faltantes_descartados enable row level security;
revoke all on public.compras_faltantes_descartados from public, anon, authenticated;
grant select on public.compras_faltantes_descartados to authenticated;
drop policy if exists compras_faltantes_descartados_lectura on public.compras_faltantes_descartados;
create policy compras_faltantes_descartados_lectura on public.compras_faltantes_descartados
  for select to authenticated using (public.is_admin() or public.puede_modulo('pedidos', 'lectura') or public.puede_modulo('pedidos'));

create or replace function public.compras_descartar_faltante(p_orden_id uuid, p_motivo text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_descarte public.compras_faltantes_descartados%rowtype;
begin
  if auth.uid() is null or not (public.is_admin() or public.puede_modulo('pedidos')) then
    raise exception 'Sin permiso de Compras' using errcode = '42501';
  end if;
  if coalesce(length(btrim(p_motivo)), 0) not between 1 and 500 then
    raise exception 'Indica el motivo del descarte (máximo 500 caracteres)' using errcode = '22023';
  end if;
  perform 1 from public.ordenes o
  where o.id = p_orden_id and o.recibida_en is not null and coalesce(o.clase, 'producto') = 'producto'
    and to_jsonb(o)->>'eliminado_en' is null and exists (
      select 1 from jsonb_array_elements(coalesce(to_jsonb(o.items), '[]'::jsonb)) i
      where case when (i->>'cantidad_recibida') ~ '^[0-9]+(\.[0-9]+)?$' and (i->>'cantidad') ~ '^[0-9]+(\.[0-9]+)?$'
        then (i->>'cantidad_recibida')::numeric < (i->>'cantidad')::numeric else false end
    )
  for update;
  if not found then
    raise exception 'La orden ya no tiene faltantes por revisar' using errcode = '22023';
  end if;
  insert into public.compras_faltantes_descartados (orden_id, motivo, descartado_por)
    values (p_orden_id, btrim(p_motivo), auth.uid()) on conflict (orden_id) do nothing
    returning * into v_descarte;
  if not found then
    select * into strict v_descarte from public.compras_faltantes_descartados where orden_id = p_orden_id;
  end if;
  return to_jsonb(v_descarte) - 'descartado_por';
end;
$$;
revoke all on function public.compras_descartar_faltante(uuid, text) from public, anon;
grant execute on function public.compras_descartar_faltante(uuid, text) to authenticated;
notify pgrst, 'reload schema';
