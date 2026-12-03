begin;
alter table public.ordenes add column if not exists anticipo_por_pagar jsonb;
alter table public.cuentas_por_pagar add column if not exists anticipo_por_pagar jsonb;

create or replace function public.destino_anticipo_binance_valido(p_metodo text, p_destino jsonb)
returns boolean language sql immutable set search_path=pg_catalog as $$
  select coalesce(p_metodo='usdt' and jsonb_typeof(p_destino)='object' and
    case p_destino->>'tipo'
      when 'usuario' then trim(p_destino->>'valor') ~ '^[^[:cntrl:]]{1,120}$'
      when 'binance_id' then trim(p_destino->>'valor') ~ '^[0-9]{4,24}$'
      when 'trc20' then trim(p_destino->>'valor') ~ '^T[1-9A-HJ-NP-Za-km-z]{33}$'
      when 'erc20' then trim(p_destino->>'valor') ~ '^0x[0-9a-fA-F]{40}$'
      when 'bep20' then trim(p_destino->>'valor') ~ '^0x[0-9a-fA-F]{40}$'
      else false
    end,false);
$$;
revoke all on function public.destino_anticipo_binance_valido(text,jsonb) from public, anon, authenticated;

drop function if exists public.programar_anticipo_orden(uuid,numeric,text,text,numeric);
create or replace function public.programar_anticipo_orden(p_id uuid, p_monto numeric, p_moneda text, p_metodo text, p_tasa numeric default null, p_destino jsonb default null)
returns void language plpgsql security definer set search_path = pg_catalog as $fn$
declare
  o public.ordenes%rowtype;
  v_moneda text;
  v_monto numeric;
  v_pagado numeric;
  v_plan jsonb;
  v_legacy numeric := 0;
  v_actor text;
begin
  if auth.uid() is null or not (coalesce(public.is_admin(), false) or coalesce(public.puede_modulo('pedidos','escritura'),false)) then
    raise exception 'Se requiere permiso de escritura en Compras.' using errcode='42501';
  end if;
  select * into strict o from public.ordenes where id=p_id for update;
  if o.estado not in ('oc_creada','confirmada_metodo','oc_aprobada','cuenta_abierta') then
    raise exception 'El anticipo se programa en una orden con oferta aceptada y pendiente de pago.';
  end if;
  if o.total is null or o.total <= 0 or o.caja_mov_id is not null then
    raise exception 'La orden no tiene un saldo habilitado para anticipos.';
  end if;
  if p_monto>0 and p_moneda='Bs' and (
    exists (select from public.proveedores p where p.id=o.proveedor_id and 'SERVICIOS TECNOLÓGICOS USD'=any(p.categorias))
    or coalesce(o.items::text,'') ~* 'BASE DE DATOS SUPABASE|SERVIDOR DIGITAL OCEANS|HERRAMIENTAS DE IA'
  ) then raise exception 'Este servicio tecnológico se paga únicamente en USD.'; end if;
  v_actor := coalesce(auth.jwt()->>'email', auth.uid()::text);
  v_moneda := case when upper(coalesce(o.moneda,'')) in ('BS','VES','VEF') then 'Bs' else 'USD' end;
  v_pagado := coalesce(o.abonado_total,0);
  if o.credito_cxp_id is not null then
    select coalesce(abonado,0) into strict v_pagado from public.cuentas_por_pagar where id=o.credito_cxp_id for update;
  elsif coalesce(o.anticipo_monto,0)>0 then
    select coalesce(sum(monto),0) into v_legacy from public.abonos_credito
      where orden_id=p_id and caja_id is null and caja_mov_id is null and nota like 'Pago anticipado (no afecta caja)%';
    if v_legacy <= 0 then raise exception 'No se encontró el abono previo; revisa el registro original.'; end if;
    v_pagado := greatest(0,v_pagado-v_legacy);
    delete from public.abonos_credito where orden_id=p_id and caja_id is null and caja_mov_id is null and nota like 'Pago anticipado (no afecta caja)%';
    if not found then raise exception 'No tienes permiso para corregir el registro anterior.' using errcode='42501'; end if;
  end if;
  if p_monto is null or p_monto <= 0 then
    if o.anticipo_por_pagar is null then raise exception 'Indica un monto positivo.'; end if;
    if v_pagado > coalesce((o.anticipo_por_pagar->>'abonado_base')::numeric, 0) then
      raise exception 'El anticipo ya tiene pagos registrados en Tesorería.';
    end if;
    update public.ordenes set anticipo_por_pagar=null where id=p_id;
    if o.credito_cxp_id is not null then
      update public.cuentas_por_pagar set anticipo_por_pagar=null where id=o.credito_cxp_id;
    end if;
    return;
  end if;
  if p_metodo = 'ya_pagado' and o.anticipo_por_pagar is not null
    and v_pagado > coalesce((o.anticipo_por_pagar->>'abonado_base')::numeric,0) then
    raise exception 'Ya hay pagos asociados al anticipo en Tesorería.';
  end if;
  if p_moneda not in ('Bs','USD') or p_moneda is null or p_metodo is null
    or not (p_metodo = 'ya_pagado' or (p_moneda='Bs' and p_metodo='transferencia_bs')
      or (p_moneda='USD' and p_metodo in ('efectivo_usd','transferencia_usd','zelle','usdt'))) then
    raise exception 'Elige un método de pago compatible con la moneda del anticipo.';
  end if;
  if o.anticipo_por_pagar is not null and v_pagado > coalesce((o.anticipo_por_pagar->>'abonado_base')::numeric, 0) then
    raise exception 'El anticipo ya tiene pagos registrados en Tesorería.';
  end if;
  if p_destino is not null and not public.destino_anticipo_binance_valido(p_metodo,p_destino) then
    raise exception 'Revisa el tipo y el valor del destino de Binance.';
  end if;
  if p_moneda <> v_moneda and coalesce(p_tasa,0) <= 0 then raise exception 'Hace falta una tasa BCV para convertir el anticipo.'; end if;
  v_monto := round(case when p_moneda=v_moneda then p_monto when p_moneda='Bs' then p_monto/p_tasa else p_monto*p_tasa end, 2);
  if v_monto <= 0 or v_monto > round(o.total - v_pagado, 2) then
    raise exception 'El anticipo debe ser mayor que cero y no superar el saldo pendiente.';
  end if;
  if p_metodo='ya_pagado' then
    if o.credito_cxp_id is not null then
      update public.cuentas_por_pagar set monto=o.total-v_monto, anticipo_por_pagar=null,
        estado=case when v_pagado >= o.total-v_monto then 'saldada' else 'abierta' end, updated_at=now()
        where id=o.credito_cxp_id and moneda=v_moneda;
      if not found then raise exception 'No se pudo actualizar la cuenta por pagar vinculada.'; end if;
    else
    insert into public.abonos_credito (orden_id,monto,moneda,caja_id,caja_mov_id,saldo_restante,actor,nota)
      values (p_id,v_monto,v_moneda,null,null,o.total-v_pagado-v_monto,v_actor,'Pago anticipado (no afecta caja)');
    v_pagado := v_pagado+v_monto;
    end if;
    update public.ordenes set
      anticipo_por_pagar=null, anticipo_monto=round(p_monto,2), anticipo_moneda=p_moneda,
      anticipo_at=now(), abonado_total=v_pagado, condiciones_pago='credito',
      estado=case when estado in ('oc_aprobada','confirmada_metodo') then 'cuenta_abierta' else estado end,
      historial=coalesce(historial,'[]'::jsonb)||jsonb_build_array(jsonb_build_object(
        'at',now(),'evento','anticipo','actor',v_actor,'monto',p_monto,'moneda',p_moneda,'aplicado',v_monto,
        'saldo_restante',o.total-v_pagado-case when o.credito_cxp_id is not null then v_monto else 0 end))
    where id=p_id;
    if not found then raise exception 'No tienes permiso para registrar el abono.' using errcode='42501'; end if;
    return;
  end if;
  v_plan := jsonb_build_object('monto',round(p_monto,2),'moneda',p_moneda,'metodo',p_metodo,
    'monto_aplicado',v_monto,'moneda_orden',v_moneda,'abonado_base',v_pagado,
    'tasa',case when p_moneda <> v_moneda then p_tasa end,'destino',p_destino);
  if o.credito_cxp_id is not null then
    update public.cuentas_por_pagar set monto=o.total, anticipo_por_pagar=v_plan, estado='abierta', updated_at=now()
      where id=o.credito_cxp_id and moneda=v_moneda;
    if not found then raise exception 'No se pudo actualizar la cuenta por pagar vinculada.'; end if;
  end if;
  update public.ordenes set
    anticipo_por_pagar=v_plan, anticipo_monto=null, anticipo_moneda=null, anticipo_at=null,
    abonado_total=v_pagado,
    condiciones_pago='credito',
    estado=case when estado in ('oc_aprobada','confirmada_metodo') then 'cuenta_abierta' else estado end,
    historial=coalesce(historial,'[]'::jsonb)||jsonb_build_array(jsonb_build_object(
      'at',now(),'evento','anticipo_por_pagar','actor',v_actor,'monto',p_monto,'moneda',p_moneda,'metodo',p_metodo))
  where id=p_id;
  if not found then raise exception 'No tienes permiso para programar el anticipo.' using errcode='42501'; end if;
end;
$fn$;
revoke all on function public.programar_anticipo_orden(uuid,numeric,text,text,numeric,jsonb) from public, anon;
grant execute on function public.programar_anticipo_orden(uuid,numeric,text,text,numeric,jsonb) to authenticated;
notify pgrst, 'reload schema';
alter table public.servicios_directos add column if not exists anticipo_por_pagar jsonb;
drop function if exists public.programar_anticipo_servicio_directo(uuid,numeric,text,text,numeric);
create or replace function public.programar_anticipo_servicio_directo(p_id uuid, p_monto numeric, p_moneda text, p_metodo text, p_tasa numeric default null, p_destino jsonb default null)
returns void language plpgsql security definer set search_path = pg_catalog as $fn$
declare
  s public.servicios_directos%rowtype;
  v_total numeric;
  v_moneda text;
  v_monto numeric;
  v_pagado numeric := 0;
  v_saldo numeric;
  v_plan jsonb;
  v_actor text;
  v_cuenta uuid;
begin
  if auth.uid() is null or not (coalesce(public.is_admin(), false) or coalesce(public.puede_modulo('pedidos','escritura'),false)) then
    raise exception 'Se requiere permiso de escritura en Compras.' using errcode='42501';
  end if;
  select * into strict s from public.servicios_directos where id=p_id for update;
  if (s.estado <> 'por_pagar' and not (s.estado='finalizada' and s.credito_cxp_id is not null and coalesce(s.anticipo_monto,0)>0)) or s.caja_mov_id is not null or coalesce(s.pago_externo,false) then
    raise exception 'Solo se programa sobre un servicio por pagar sin reintegro a terceros.';
  end if;
  v_total := round(coalesce(s.gasto,0),2);
  v_moneda := case when upper(coalesce(s.moneda,'')) in ('BS','VES','VEF') then 'Bs' else 'USD' end;
  v_actor := coalesce(auth.jwt()->>'email', auth.uid()::text);
  v_cuenta := s.credito_cxp_id;
  if v_cuenta is not null then select coalesce(abonado,0) into strict v_pagado from public.cuentas_por_pagar where id=v_cuenta for update; end if;
  if s.anticipo_por_pagar is not null and v_pagado > coalesce((s.anticipo_por_pagar->>'abonado_base')::numeric,0) then
    raise exception 'El anticipo ya tiene pagos registrados en Tesorería.';
  end if;
  if p_monto is null or p_monto <= 0 then
    if s.anticipo_por_pagar is null then raise exception 'Indica un monto positivo.'; end if;
    update public.cuentas_por_pagar set anticipo_por_pagar=null, updated_at=now() where id=v_cuenta;
    if not found then raise exception 'No se pudo actualizar la cuenta vinculada.'; end if;
    update public.servicios_directos set anticipo_por_pagar=null where id=p_id;
    if not found then raise exception 'No tienes permiso para quitar el anticipo.' using errcode='42501'; end if;
    return;
  end if;
  if p_moneda not in ('USD','Bs') or p_moneda is null or p_metodo is null
    or not (p_metodo='ya_pagado' or (p_moneda='Bs' and p_metodo='transferencia_bs')
      or (p_moneda='USD' and p_metodo in ('efectivo_usd','transferencia_usd','zelle','usdt'))) then
    raise exception 'Elige un método de pago compatible con el anticipo.';
  end if;
  if p_moneda='Bs' and exists (
    select from public.proveedores p where p.id=s.proveedor_id and 'SERVICIOS TECNOLÓGICOS USD'=any(p.categorias)
  ) then raise exception 'Este servicio tecnológico se paga únicamente en USD.'; end if;
  if p_destino is not null and not public.destino_anticipo_binance_valido(p_metodo,p_destino) then
    raise exception 'Revisa el tipo y el valor del destino de Binance.';
  end if;
  if p_moneda<>v_moneda and coalesce(p_tasa,0)<=0 then raise exception 'Hace falta una tasa BCV para convertir el anticipo.'; end if;
  v_monto := round(case when p_moneda=v_moneda then p_monto when p_moneda='Bs' then p_monto/p_tasa else p_monto*p_tasa end,2);
  if v_monto<=0 or v_monto>round(v_total-v_pagado,2) then raise exception 'El anticipo debe ser positivo y no superar el saldo.'; end if;
  if p_metodo<>'ya_pagado' then
    v_plan := jsonb_build_object('monto',round(p_monto,2),'moneda',p_moneda,'metodo',p_metodo,
      'monto_aplicado',v_monto,'moneda_orden',v_moneda,'abonado_base',v_pagado,
      'tasa',case when p_moneda<>v_moneda then p_tasa end,'destino',p_destino);
  end if;
  v_saldo := v_total - v_pagado - case when p_metodo='ya_pagado' then v_monto else 0 end;
  if v_cuenta is null then
    insert into public.cuentas_por_pagar (tipo,contraparte,monto,abonado,moneda,estado,nota,actor,anticipo_por_pagar)
      values ('proveedor',coalesce(s.proveedor_nombre,s.descripcion,'Servicio directo'),v_saldo,0,v_moneda,
        case when v_saldo<=0 then 'saldada' else 'abierta' end,
        'Servicio directo '||coalesce(s.codigo,'')||' · '||coalesce(s.descripcion,''),v_actor,v_plan)
      returning id into v_cuenta;
  else
    update public.cuentas_por_pagar set monto=v_saldo+v_pagado, anticipo_por_pagar=v_plan,
      estado=case when v_saldo<=0 then 'saldada' else 'abierta' end, updated_at=now()
      where id=v_cuenta and moneda=v_moneda;
    if not found then raise exception 'No se pudo actualizar la cuenta vinculada.'; end if;
  end if;
  update public.servicios_directos set anticipo_por_pagar=v_plan, con_abonos=true, credito_cxp_id=v_cuenta,
    anticipo_monto=case when v_plan is null then round(p_monto,2) end,
    anticipo_moneda=case when v_plan is null then p_moneda end,
    anticipo_at=case when v_plan is null then now() end, updated_at=now(),
    estado=case when v_plan is null then 'finalizada' else 'por_pagar' end,
    finalizada_at=case when v_plan is null then coalesce(finalizada_at,now()) end,
    historial=coalesce(historial,'[]'::jsonb)||jsonb_build_array(jsonb_build_object('at',now(),
      'evento',case when v_plan is null then 'anticipo' else 'anticipo_por_pagar' end,
      'actor',v_actor,'monto',p_monto,'moneda',p_moneda,'metodo',p_metodo))
  where id=p_id;
  if not found then raise exception 'No tienes permiso para actualizar el servicio.' using errcode='42501'; end if;
end;
$fn$;
revoke all on function public.programar_anticipo_servicio_directo(uuid,numeric,text,text,numeric,jsonb) from public, anon;
grant execute on function public.programar_anticipo_servicio_directo(uuid,numeric,text,text,numeric,jsonb) to authenticated;
notify pgrst, 'reload schema';
create or replace function public.actualizar_servicio_anticipo_cxp()
returns trigger language plpgsql security definer set search_path=pg_catalog as $function$
begin
  if new.abonado is distinct from old.abonado then
    update public.ordenes set abonado_total=new.abonado
      where credito_cxp_id=new.id and anticipo_por_pagar is not null;
    update public.servicios_directos set
      estado=case when new.abonado>=new.monto then 'finalizada' else 'por_pagar' end,
      finalizada_at=case when new.abonado>=new.monto then coalesce(finalizada_at,now()) end
      where credito_cxp_id=new.id and anticipo_por_pagar is not null and estado in ('por_pagar','finalizada');
  end if;
  return new;
end;
$function$;
revoke all on function public.actualizar_servicio_anticipo_cxp() from public, anon, authenticated;
drop trigger if exists actualizar_servicio_anticipo_cxp on public.cuentas_por_pagar;
create trigger actualizar_servicio_anticipo_cxp after update of abonado on public.cuentas_por_pagar
for each row execute function public.actualizar_servicio_anticipo_cxp();
commit;
