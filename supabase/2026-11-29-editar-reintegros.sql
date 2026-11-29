begin;

create or replace function public.compras_editar_reintegro(
 p_id uuid, p_monto numeric, p_moneda text, p_motivo text
) returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if not (coalesce(public.is_admin(),false) or coalesce(public.puede_modulo('pedidos'),false)
         or coalesce(public.puede_modulo('tesoreria'),false)) then
  raise exception 'Sin permiso de Compras o Tesorería';
 end if;
 if p_monto is null or p_monto::text in ('NaN','Infinity','-Infinity') or round(p_monto,2) <= 0
    or nullif(trim(p_motivo),'') is null then
  raise exception 'Indica un importe positivo y el motivo';
 end if;
 if p_moneda is null or p_moneda not in ('USD','Bs','USDT','COP','EUR','BRL') then
  raise exception 'Selecciona una moneda válida';
 end if;

 update public.compras_reintegros
 set monto=round(p_monto,2), moneda=p_moneda, motivo=trim(p_motivo)
 where id=p_id and estado='pendiente' and movimiento_id is null;
 if not found then
  raise exception 'El reintegro ya no está pendiente. Actualiza la lista.';
 end if;
end $$;

create or replace function public.tesoreria_confirmar_reintegro(
 p_id uuid, p_caja uuid, p_cuenta text, p_referencia text, p_comprobante text,
 p_monto numeric, p_moneda text
) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare
 r public.compras_reintegros%rowtype;
begin
 if not (coalesce(public.is_admin(),false) or coalesce(public.puede_modulo('tesoreria'),false)) then
  raise exception 'Sin permiso de Tesorería';
 end if;
 select * into r from public.compras_reintegros where id=p_id for update;
 if not found or r.estado <> 'pendiente' or r.movimiento_id is not null
    or r.monto is distinct from p_monto or r.moneda is distinct from p_moneda then
  raise exception using errcode='P4090', message='El reintegro cambió. Revisa los datos antes de confirmar el ingreso.';
 end if;
 return public.tesoreria_recibir_reintegro(p_id,p_caja,p_cuenta,p_referencia,p_comprobante);
end $$;

revoke all on function public.compras_editar_reintegro(uuid,numeric,text,text) from public;
revoke all on function public.tesoreria_confirmar_reintegro(uuid,uuid,text,text,text,numeric,text) from public;
grant execute on function public.compras_editar_reintegro(uuid,numeric,text,text) to authenticated;
grant execute on function public.tesoreria_confirmar_reintegro(uuid,uuid,text,text,text,numeric,text) to authenticated;
notify pgrst, 'reload schema';

commit;
