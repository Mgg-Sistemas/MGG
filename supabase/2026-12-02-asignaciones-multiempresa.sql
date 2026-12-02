begin;

alter table public.asignaciones add column if not exists empresa_clave text;
alter table public.asignaciones_actas add column if not exists empresa_clave text;

-- Clasifica el histórico por nómina registrada; si no coincide con una empresa
-- del catálogo, conserva el módulo bajo la empresa principal de este sistema.
update public.asignaciones_actas a
set empresa_clave=coalesce((
    select e.clave from public.personal p join public.admin_empresas e on e.clave=upper(btrim(p.empresa))
    where p.id=a.personal_id
  ), 'MGG')
where a.empresa_clave is null;

update public.asignaciones a
set empresa_clave=coalesce(
  (select x.empresa_clave from public.asignaciones_actas x where x.id=a.acta_id),
  (select e.clave from public.personal p join public.admin_empresas e on e.clave=upper(btrim(p.empresa))
   where p.id=a.personal_id), 'MGG')
where a.empresa_clave is null;

alter table public.asignaciones alter column empresa_clave set not null;
alter table public.asignaciones_actas alter column empresa_clave set not null;

do $$
begin
  if not exists(select 1 from pg_constraint where conname='asignaciones_empresa_clave_fk' and conrelid='public.asignaciones'::regclass) then
    alter table public.asignaciones add constraint asignaciones_empresa_clave_fk
      foreign key (empresa_clave) references public.admin_empresas(clave) on update restrict on delete restrict;
  end if;
  if not exists(select 1 from pg_constraint where conname='asignaciones_actas_empresa_clave_fk' and conrelid='public.asignaciones_actas'::regclass) then
    alter table public.asignaciones_actas add constraint asignaciones_actas_empresa_clave_fk
      foreign key (empresa_clave) references public.admin_empresas(clave) on update restrict on delete restrict;
  end if;
end $$;

create index if not exists asignaciones_empresa_clave_idx on public.asignaciones(empresa_clave);
create index if not exists asignaciones_actas_empresa_clave_idx on public.asignaciones_actas(empresa_clave);

create or replace function public.asignaciones_resolver_empresa()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare
  v_acta text;
begin
  if tg_table_name='asignaciones' then
    if new.acta_id is not null then
      select empresa_clave into v_acta from public.asignaciones_actas where id=new.acta_id;
      if v_acta is not null and new.empresa_clave is not null and new.empresa_clave<>v_acta then
        raise exception 'La asignación y el acta deben tener la misma empresa.' using errcode='23514';
      end if;
    end if;
  elsif tg_op='UPDATE' then
    if old.empresa_clave<>new.empresa_clave
       and exists(select 1 from public.asignaciones a where a.acta_id=new.id and a.empresa_clave<>new.empresa_clave) then
      raise exception 'El acta ya tiene asignaciones de otra empresa.' using errcode='23514';
    end if;
  end if;
  if tg_op='INSERT' then
    if new.empresa_clave is not null and not exists(
      select 1 from public.admin_empresas e where e.clave=new.empresa_clave and e.activa
    ) then raise exception 'Selecciona una empresa activa.' using errcode='23514'; end if;
    new.empresa_clave := coalesce(v_acta,new.empresa_clave,(
      select e.clave from public.personal p join public.admin_empresas e on e.clave=upper(btrim(p.empresa))
      where p.id=new.personal_id and e.activa
    ),'MGG');
  end if;
  return new;
end $$;
revoke all on function public.asignaciones_resolver_empresa() from public, anon, authenticated;

drop trigger if exists asignaciones_empresa_guard on public.asignaciones;
create trigger asignaciones_empresa_guard before insert or update of empresa_clave,acta_id
  on public.asignaciones for each row execute function public.asignaciones_resolver_empresa();
drop trigger if exists asignaciones_actas_empresa_guard on public.asignaciones_actas;
create trigger asignaciones_actas_empresa_guard before insert or update of empresa_clave
  on public.asignaciones_actas for each row execute function public.asignaciones_resolver_empresa();

-- El catálogo ya admite lectura de usuarios autenticados en MGG.
notify pgrst, 'reload schema';
commit;
