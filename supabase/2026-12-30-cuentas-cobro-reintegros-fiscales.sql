create table if not exists public.cuentas_cobro_reintegros_fiscales (
  empresa_id text primary key,
  titular text not null,
  cuentas jsonb not null check (jsonb_typeof(cuentas) = 'array')
);

alter table public.cuentas_cobro_reintegros_fiscales enable row level security;
revoke all on table public.cuentas_cobro_reintegros_fiscales from public, anon, authenticated;
grant select on table public.cuentas_cobro_reintegros_fiscales to authenticated;

drop policy if exists cuentas_cobro_fiscal_lectura on public.cuentas_cobro_reintegros_fiscales;
create policy cuentas_cobro_fiscal_lectura on public.cuentas_cobro_reintegros_fiscales
  for select to authenticated
  using ((select auth.uid()) is not null and (public.is_admin() or public.puede_modulo('pedidos','lectura') or public.puede_modulo('retenciones','lectura') or public.puede_modulo('tesoreria','lectura') or public.puede_modulo('conciliacion','lectura')));
