create or replace function public.tesoreria_cobrar_reintegro_con_soportes(
  p_id uuid, p_caja uuid, p_cuenta text, p_referencia text, p_comprobante text,
  p_monto numeric, p_moneda text, p_fecha date, p_soportes jsonb
) returns uuid
language plpgsql security definer
set search_path = ''
as $fn$
declare
  reintegro public.retencion_reintegros%rowtype;
  movimiento uuid;
  imagenes integer;
  pdfs integer;
  codigo text;
begin
  if auth.uid() is null or not coalesce((public.is_admin() or public.puede_modulo('tesoreria')), false) then
    raise exception 'El ingreso debe confirmarlo Tesorería' using errcode = '42501';
  end if;

  if p_moneda is distinct from 'Bs' then raise exception 'Los reintegros por proveedor se registran en Bs'; end if;

  select * into reintegro from public.retencion_reintegros where id = p_id for update;
  if not found then raise exception 'Reintegro inexistente'; end if;
  if reintegro.estado = 'recibido' and reintegro.movimiento_id is not null
    and reintegro.soportes = p_soportes and reintegro.caja_id = p_caja
    and reintegro.cuenta = p_cuenta and reintegro.referencia = trim(p_referencia)
    and reintegro.fecha_reintegro::date = p_fecha
    and reintegro.monto = p_monto and reintegro.moneda = p_moneda then
    return reintegro.movimiento_id;
  end if;
  if reintegro.estado <> 'pendiente' then raise exception 'El reintegro ya no está pendiente'; end if;
  if reintegro.monto_bs is null or reintegro.monto_bs <= 0 or reintegro.monto_bs is distinct from p_monto then
    raise exception 'El importe verificado en Bs falta o cambió. Actualiza el listado.';
  end if;
  if p_fecha is null or p_fecha > (now() at time zone 'America/Caracas')::date then
    raise exception 'Indica una fecha de reintegro válida';
  end if;
  if jsonb_typeof(p_soportes) is distinct from 'array' then raise exception 'Adjunta un comprobante'; end if;
  if jsonb_array_length(p_soportes) not between 1 and 7
    or (p_soportes->0->>'path') is distinct from p_comprobante then
    raise exception 'Adjunta hasta seis imágenes y un PDF';
  end if;
  select count(*) filter (where a->>'tipo' like 'image/%'),
         count(*) filter (where a->>'tipo' = 'application/pdf')
    into imagenes, pdfs from jsonb_array_elements(p_soportes) a;
  if imagenes > 6 or pdfs > 1 or imagenes + pdfs <> jsonb_array_length(p_soportes) then
    raise exception 'Adjunta hasta seis imágenes y un PDF';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_soportes) a
    where nullif(trim(a->>'nombre'), '') is null or length(a->>'nombre') > 255
      or not exists (
        select 1 from storage.objects o
        where o.bucket_id = 'compras-oc' and o.name = a->>'path'
          and o.owner_id = auth.uid()::text and o.metadata->>'mimetype' = a->>'tipo'
      )
  ) then raise exception 'No se encontró uno de los soportes cargados'; end if;
  if (select count(distinct a->>'path') from jsonb_array_elements(p_soportes) a)
    <> jsonb_array_length(p_soportes) then raise exception 'Hay soportes duplicados'; end if;

  update public.retencion_reintegros set monto = reintegro.monto_bs, moneda = 'Bs' where id = p_id;
  movimiento := public.tesoreria_cobrar_reintegro_retencion(
    p_id, p_caja, p_cuenta, p_referencia, p_comprobante, p_monto, p_moneda, p_fecha::text
  );
  if movimiento is null then raise exception 'No se confirmó el ingreso'; end if;
  update public.retencion_reintegros set soportes = p_soportes where id = p_id;
  codigo := coalesce(nullif(reintegro.datos->>'codigoOc',''), nullif(reintegro.datos->>'numeroComprobante',''), reintegro.id::text);
  update public.movimientos_caja set motivo = concat_ws(' · ', 'REINTEGRO POR PROVEEDOR', codigo, nullif(reintegro.datos->>'proveedor',''), trim(p_referencia))
    where id = movimiento;
  return movimiento;
end;
$fn$;
