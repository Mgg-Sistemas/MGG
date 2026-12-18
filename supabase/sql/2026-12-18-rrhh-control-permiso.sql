alter table public.rrhh_eventos
  add column if not exists control_permiso jsonb;
