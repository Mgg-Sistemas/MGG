-- =====================================================================
-- MGG · Cocina · Reportes de diferencia de stock (Teléfono → PC)
-- Fecha: 23/12/2026
--
-- Cuando un cocinero detecta desde /app/cocina/telefono que el stock del
-- sistema no coincide con la existencia real, puede marcar el artículo y
-- el sistema notifica al analista (campana/push) y deja el reporte visible
-- en CocinaPage hasta que se marque como atendido.
-- =====================================================================

create table if not exists public.cocina_reportes_stock (
  id uuid primary key default gen_random_uuid(),
  cocina_id uuid,
  cocina_nombre text,
  producto_id uuid not null,
  sku text not null,
  nombre text not null,
  unidad text,
  stock_sistema numeric not null default 0,
  cantidad_real numeric,
  nota text,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'atendido', 'retirado')),
  resolucion text check (resolucion is null or resolucion in ('ajustado', 'atendido', 'retirado')),
  reportado_por text,
  reportado_por_nombre text,
  reportado_en timestamptz not null default now(),
  atendido_por text,
  atendido_en timestamptz
);

alter table public.cocina_reportes_stock
  add column if not exists resolucion text;
alter table public.cocina_reportes_stock
  add column if not exists cocina_id uuid;
alter table public.cocina_reportes_stock
  add column if not exists cocina_nombre text;

do $$
begin
  if exists (
    select 1 from pg_constraint
    where conrelid = 'public.cocina_reportes_stock'::regclass
      and conname = 'cocina_reportes_stock_estado_check'
  ) then
    alter table public.cocina_reportes_stock drop constraint cocina_reportes_stock_estado_check;
  end if;
  alter table public.cocina_reportes_stock
    add constraint cocina_reportes_stock_estado_check
    check (estado in ('pendiente', 'atendido', 'retirado'));
end $$;

create index if not exists cocina_reportes_stock_estado_idx
  on public.cocina_reportes_stock (estado, reportado_en desc);

alter table public.cocina_reportes_stock enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'cocina_reportes_stock' and policyname = 'cocina_reportes_stock read'
  ) then
    create policy "cocina_reportes_stock read" on public.cocina_reportes_stock
      for select to authenticated
      using (
        (select public.is_admin())
        or (select public.puede_modulo('cocina', 'lectura'))
        or (select public.puede_modulo('cocina', 'escritura'))
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'cocina_reportes_stock' and policyname = 'cocina_reportes_stock insert'
  ) then
    create policy "cocina_reportes_stock insert" on public.cocina_reportes_stock
      for insert to authenticated
      with check (
        (select public.is_admin())
        or (select public.puede_modulo('cocina', 'escritura'))
        or (select public.puede_modulo('cocina', 'lectura'))
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'cocina_reportes_stock' and policyname = 'cocina_reportes_stock update'
  ) then
    create policy "cocina_reportes_stock update" on public.cocina_reportes_stock
      for update to authenticated
      using ((select public.is_admin()) or (select public.puede_modulo('cocina', 'escritura')))
      with check ((select public.is_admin()) or (select public.puede_modulo('cocina', 'escritura')));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'cocina_reportes_stock' and policyname = 'cocina_reportes_stock retirar propio'
  ) then
    create policy "cocina_reportes_stock retirar propio" on public.cocina_reportes_stock
      for update to authenticated
      using (
        estado = 'pendiente'
        and lower(coalesce(reportado_por, '')) = lower(coalesce((select auth.jwt()->>'email'), ''))
      )
      with check (
        estado = 'retirado'
        and lower(coalesce(reportado_por, '')) = lower(coalesce((select auth.jwt()->>'email'), ''))
      );
  end if;
end $$;

revoke all on public.cocina_reportes_stock from anon;
grant select, insert, update on public.cocina_reportes_stock to authenticated;
