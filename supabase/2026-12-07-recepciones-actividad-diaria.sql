-- ============================================================
-- Mineral Group Guayana · Recepciones · Bitácora puntual diaria
-- Registra puntualmente qué se creó, modificó, eliminó, cerró,
-- reabrió o guardó en copia en Recepciones (incluyendo borrados
-- físicos que las tablas operativas ya no conservan).
-- Idempotente y seguro para ejecutar múltiples veces.
-- ============================================================

create table if not exists public.recepcion_actividad_log (
  id uuid primary key default gen_random_uuid(),
  tabla text not null,
  registro_id text,
  grupo_id uuid,
  grupo_nombre text,
  accion text not null check (accion in ('creo','modifico','elimino','cerro','reabrio','guardo_copia','elimino_copia')),
  seccion text not null,
  resumen text not null,
  detalle text,
  actor text,
  actor_name text,
  created_at timestamptz not null default now()
);

create index if not exists idx_rec_actividad_fecha on public.recepcion_actividad_log(created_at desc);
create index if not exists idx_rec_actividad_grupo on public.recepcion_actividad_log(grupo_id, created_at desc);

alter table public.recepcion_actividad_log enable row level security;

drop policy if exists "rec_actividad read auth" on public.recepcion_actividad_log;
create policy "rec_actividad read auth" on public.recepcion_actividad_log
  for select using (auth.role() = 'authenticated');

drop policy if exists "rec_actividad write op" on public.recepcion_actividad_log;
create policy "rec_actividad write op" on public.recepcion_actividad_log
  for insert with check (public.is_operativo());

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'recepcion_actividad_log'
  ) then
    alter publication supabase_realtime add table public.recepcion_actividad_log;
  end if;
end $$;
