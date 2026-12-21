-- Fuente canónica Mgg-Sistemas/Golden-Touch-1127-CA @ 3189f56985809fe38ed28f911fb97cec697d50f3
-- Núcleo compartido Binance v2. Una muestra inmutable por fecha y turno.
create table if not exists public.binance_turno_v2 (
  fecha date not null,
  hora integer not null check (hora in (8,12,16)),
  at timestamptz not null,
  tasa numeric not null check (tasa > 0),
  buy numeric check (buy > 0),
  sell numeric check (sell > 0),
  primary key (fecha, hora)
);
alter table public.binance_turno_v2 enable row level security;
revoke all on public.binance_turno_v2 from public, anon, authenticated, service_role;
grant select on public.binance_turno_v2 to authenticated;
grant select, insert on public.binance_turno_v2 to service_role;
create policy binance_turnos_recientes on public.binance_turno_v2 for select
  using (fecha >= (current_timestamp at time zone 'America/Caracas')::date - 1);

create or replace function public.guardar_binance_turno_v2(
  p_fecha date, p_hora integer, p_at timestamptz, p_tasa numeric, p_buy numeric, p_sell numeric
) returns boolean language plpgsql set search_path = ''
as $$
declare
  inicio timestamptz := (p_fecha + make_time(p_hora,0,0)) at time zone 'America/Caracas';
begin
  if p_at < inicio or p_at >= inicio + interval '4 hours' or p_at > current_timestamp then
    raise exception 'Fecha de muestra Binance fuera de turno';
  end if;
  perform pg_advisory_xact_lock(843921);
  insert into public.binance_turno_v2 (fecha,hora,at,tasa,buy,sell)
    values (p_fecha,p_hora,p_at,p_tasa,p_buy,p_sell)
    on conflict (fecha,hora) do nothing;
  if not found then return false; end if;

  insert into public.tasa_snapshot (par,tasa,fuente,at)
  select v.par,v.tasa,'binance_p2p',p_at
  from (values ('USDT_VES',p_tasa),('USDT_VES_BUY',p_buy),('USDT_VES_SELL',p_sell)) v(par,tasa)
  where v.tasa is not null and not exists (
    select 1 from public.tasa_snapshot s where s.par=v.par and s.at=p_at and s.fuente='binance_p2p' and s.tasa=v.tasa
  );

  if not exists (select 1 from public.binance_turno_v2 where fecha=p_fecha and hora>p_hora) then
    insert into public.tasa_cambio (fecha,moneda,tasa,fuente,at)
      values (p_fecha,'USDT',p_tasa,'binance_p2p',p_at)
      on conflict (fecha,moneda,fuente) do update set tasa=excluded.tasa, at=excluded.at;
  end if;
  return true;
end;
$$;
revoke all on function public.guardar_binance_turno_v2(date,integer,timestamptz,numeric,numeric,numeric)
  from public, anon, authenticated;
grant execute on function public.guardar_binance_turno_v2(date,integer,timestamptz,numeric,numeric,numeric)
  to service_role;

create or replace function tasa_binance_interna.reintentar()
returns void language plpgsql set search_path = ''
as $$
declare
  local timestamp := statement_timestamp() at time zone 'America/Caracas';
begin
  if extract(hour from local) in (8,12,16) and not exists (
    select 1 from public.binance_turno_v2 where fecha=local::date and hora=extract(hour from local)
  ) then
    perform tasa_binance_interna.solicitar();
  end if;
end;
$$;

-- El primer intento lo mantienen los jobs AM, mediodía y PM.
select cron.schedule('tasa-binance-reintentos', '1-59 12,16,20 * * *',
  'select tasa_binance_interna.reintentar();');
