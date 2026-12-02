begin;
alter table public.roles_permisos
  add column if not exists notificaciones_push jsonb not null
  default '{"habilitado":true,"modulos":{}}'::jsonb;
comment on column public.roles_permisos.notificaciones_push is
  'Preferencias de avisos push por rol. Se aplican junto con los permisos y la preferencia del dispositivo.';
notify pgrst, 'reload schema';
commit;
