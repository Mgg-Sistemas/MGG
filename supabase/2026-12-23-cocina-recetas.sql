-- =====================================================================
-- MGG · Cocina · Recetas compartidas (catálogo digital)
-- Fecha: 23/12/2026
--
-- Permite agrupar artículos habituales de una comida (p. ej. «Pasta con
-- carne molida») con una imagen de portada opcional para elegirla como
-- catálogo digital. Al usar una receta en un registro de comida, las
-- cantidades arrancan vacías y se pueden añadir o quitar artículos sin
-- alterar la receta guardada.
--
-- Compartida para todos los usuarios del módulo Cocina:
--   · Lectura: admin o puede_leer('cocina')
--   · Escritura (crear / editar / eliminar): admin o puede('cocina')
-- Reutiliza el bucket privado existente `combustible-adjuntos` (carpeta `cocina-recetas/`).
-- =====================================================================

create table if not exists public.cocina_recetas (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (length(btrim(nombre)) > 0),
  tipo_sugerido text check (tipo_sugerido in ('desayuno', 'almuerzo', 'cena')),
  items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array'),
  foto_path text,
  creada_por text,
  creada_por_nombre text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists cocina_recetas_nombre_idx
  on public.cocina_recetas (lower(nombre));

create or replace function public.fn_cocina_recetas_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_cocina_recetas_updated_at on public.cocina_recetas;
create trigger trg_cocina_recetas_updated_at
  before update on public.cocina_recetas
  for each row execute function public.fn_cocina_recetas_updated_at();

alter table public.cocina_recetas enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'cocina_recetas' and policyname = 'cocina_recetas read'
  ) then
    create policy "cocina_recetas read" on public.cocina_recetas
      for select to authenticated
      using (
        (select public.is_admin())
        or (select public.puede_modulo('cocina', 'lectura'))
        or (select public.puede_modulo('cocina', 'escritura'))
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'cocina_recetas' and policyname = 'cocina_recetas insert'
  ) then
    create policy "cocina_recetas insert" on public.cocina_recetas
      for insert to authenticated
      with check ((select public.is_admin()) or (select public.puede_modulo('cocina', 'escritura')));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'cocina_recetas' and policyname = 'cocina_recetas update'
  ) then
    create policy "cocina_recetas update" on public.cocina_recetas
      for update to authenticated
      using ((select public.is_admin()) or (select public.puede_modulo('cocina', 'escritura')))
      with check ((select public.is_admin()) or (select public.puede_modulo('cocina', 'escritura')));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'cocina_recetas' and policyname = 'cocina_recetas delete'
  ) then
    create policy "cocina_recetas delete" on public.cocina_recetas
      for delete to authenticated
      using ((select public.is_admin()) or (select public.puede_modulo('cocina', 'escritura')));
  end if;
end $$;

revoke all on public.cocina_recetas from anon;
grant select, insert, update, delete on public.cocina_recetas to authenticated;

-- Auditoría estándar (si existe fn_auditar)
do $$
begin
  if exists (select 1 from pg_proc where proname = 'fn_auditar' and pronamespace = 'public'::regnamespace) then
    drop trigger if exists trg_aud_cocina_recetas on public.cocina_recetas;
    create trigger trg_aud_cocina_recetas
      after insert or update or delete on public.cocina_recetas
      for each row execute function public.fn_auditar();
  end if;
end $$;
