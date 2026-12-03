begin;
create table if not exists public.asignaciones_categorias (
  alcance text not null check (alcance in ('bienes','dotacion','vehiculo','vehiculos')),
  nombre text not null check (char_length(nombre) between 1 and 80 and nombre=upper(btrim(nombre))),
  created_at timestamptz not null default now(),
  primary key (alcance,nombre)
);
alter table public.asignaciones_categorias enable row level security;
revoke all on public.asignaciones_categorias from public, anon, authenticated;
grant select,insert on public.asignaciones_categorias to authenticated;
drop policy if exists asignaciones_cat_leer on public.asignaciones_categorias;
create policy asignaciones_cat_leer on public.asignaciones_categorias for select to authenticated using (public.is_admin() or public.puede_modulo('asignaciones','lectura'));
drop policy if exists asignaciones_cat_insertar on public.asignaciones_categorias;
create policy asignaciones_cat_insertar on public.asignaciones_categorias for insert to authenticated with check (public.is_admin() or public.puede_modulo('asignaciones','escritura'));
alter table public.asignaciones add column if not exists categoria_personalizada text;
alter table public.asignaciones add column if not exists serial_linea text;
alter table public.asignaciones add column if not exists operador text;
notify pgrst, 'reload schema';
commit;
