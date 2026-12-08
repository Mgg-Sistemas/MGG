-- ============================================================
-- MGG · Retenciones · Persistencia de Reintegros Post-Pago,
-- Integración con Tesorería y Habilitación de ISAE (Municipal)
-- Idempotente y seguro para ejecutar en Producción.
-- ============================================================

-- 1. Tablas de reintegros fiscales
create table if not exists public.retencion_reintegros (
  id uuid primary key default gen_random_uuid(),
  empresa_id text not null,
  clave_origen text not null,
  orden_id uuid,
  documento_id uuid,
  datos jsonb not null default '{}'::jsonb,
  estado text not null default 'pendiente'
    check (estado in ('pendiente', 'recibido', 'historico_por_verificar')),
  monto numeric(18, 2) not null default 0,
  moneda text not null default 'Bs',
  monto_bs numeric(18, 2) not null default 0,
  monto_usd numeric(18, 2),
  movimiento_id uuid references public.movimientos_caja(id),
  caja_id uuid references public.cajas(id),
  cuenta text,
  referencia text,
  comprobante_path text,
  fecha_reintegro text,
  motivo_revision text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (empresa_id, clave_origen)
);

create index if not exists idx_retencion_reintegros_empresa
  on public.retencion_reintegros (empresa_id, estado);

create table if not exists public.retencion_reintegros_importados (
  id uuid primary key default gen_random_uuid(),
  reintegro_id uuid not null references public.retencion_reintegros(id) on delete cascade,
  original jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_retencion_reintegros_imp_id
  on public.retencion_reintegros_importados (reintegro_id);

-- 2. RLS y permisos de lectura
alter table public.retencion_reintegros enable row level security;
alter table public.retencion_reintegros_importados enable row level security;

drop policy if exists retencion_reintegros_select on public.retencion_reintegros;
create policy retencion_reintegros_select on public.retencion_reintegros
  for select to authenticated
  using (
    public.is_admin()
    or public.puede_modulo('retenciones', 'lectura')
    or public.puede_modulo('tesoreria', 'lectura')
    or public.puede_modulo('conciliacion', 'lectura')
    or public.puede_modulo('retenciones')
    or public.puede_modulo('tesoreria')
    or public.puede_modulo('conciliacion')
  );

drop policy if exists retencion_reintegros_imp_select on public.retencion_reintegros_importados;
create policy retencion_reintegros_imp_select on public.retencion_reintegros_importados
  for select to authenticated
  using (
    public.is_admin()
    or public.puede_modulo('retenciones', 'lectura')
    or public.puede_modulo('tesoreria', 'lectura')
    or public.puede_modulo('conciliacion', 'lectura')
    or public.puede_modulo('retenciones')
    or public.puede_modulo('tesoreria')
    or public.puede_modulo('conciliacion')
  );

grant select on public.retencion_reintegros to authenticated;
grant select on public.retencion_reintegros_importados to authenticated;

-- 3. Realtime idempotente
do $do$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'retencion_reintegros'
    ) then
      alter publication supabase_realtime add table public.retencion_reintegros;
    end if;
  end if;
end;
$do$;

-- 4. RPC: Guardar / migrar reintegro fiscal de manera idempotente
create or replace function public.retencion_reintegro_guardar(
  p_datos jsonb,
  p_original jsonb default null
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_emp text := nullif(trim(coalesce(p_datos->>'empresa_id', '')), '');
  v_clave text := nullif(trim(coalesce(p_datos->>'clave_origen', '')), '');
  v_orden uuid := nullif(trim(coalesce(p_datos->>'orden_id', '')), '')::uuid;
  v_doc uuid := nullif(trim(coalesce(p_datos->>'documento_id', '')), '')::uuid;
  v_moneda text := coalesce(nullif(trim(coalesce(p_datos->>'moneda', '')), ''), 'Bs');
  v_monto numeric := round(coalesce((p_datos->>'monto')::numeric, 0), 2);
  v_monto_bs numeric := round(coalesce((p_datos->>'monto_bs')::numeric, 0), 2);
  v_monto_usd numeric := case when p_datos->>'monto_usd' is not null and p_datos->>'monto_usd' <> '' then round((p_datos->>'monto_usd')::numeric, 2) else null end;
  v_datos jsonb := coalesce(p_datos->'datos', '{}'::jsonb);
  v_estado_sol text := case
    when (v_datos->>'estado') = 'por_verificar' then 'historico_por_verificar'
    when (v_datos->>'estado') = 'reintegrado' then 'historico_por_verificar'
    else 'pendiente'
  end;
  v_row public.retencion_reintegros%rowtype;
begin
  if not (public.is_admin() or public.puede_modulo('retenciones') or public.puede_modulo('tesoreria')) then
    raise exception 'Sin permiso para registrar reintegros fiscales';
  end if;
  if v_emp is null or v_clave is null then
    raise exception 'Empresa y clave de origen requeridas';
  end if;

  insert into public.retencion_reintegros (
    empresa_id, clave_origen, orden_id, documento_id, datos, estado,
    monto, moneda, monto_bs, monto_usd
  )
  values (
    v_emp, v_clave, v_orden, v_doc, v_datos, v_estado_sol,
    v_monto, v_moneda, v_monto_bs, v_monto_usd
  )
  on conflict (empresa_id, clave_origen) do update set
    orden_id = coalesce(public.retencion_reintegros.orden_id, excluded.orden_id),
    documento_id = coalesce(public.retencion_reintegros.documento_id, excluded.documento_id),
    datos = case
      when public.retencion_reintegros.estado = 'recibido' then public.retencion_reintegros.datos
      else excluded.datos
    end,
    estado = case
      when public.retencion_reintegros.estado = 'recibido' then 'recibido'
      when public.retencion_reintegros.estado = 'historico_por_verificar' or excluded.estado = 'historico_por_verificar' then 'historico_por_verificar'
      else 'pendiente'
    end,
    monto = case when public.retencion_reintegros.estado = 'recibido' then public.retencion_reintegros.monto else excluded.monto end,
    moneda = case when public.retencion_reintegros.estado = 'recibido' then public.retencion_reintegros.moneda else excluded.moneda end,
    monto_bs = case when public.retencion_reintegros.estado = 'recibido' then public.retencion_reintegros.monto_bs else excluded.monto_bs end,
    monto_usd = case when public.retencion_reintegros.estado = 'recibido' then public.retencion_reintegros.monto_usd else excluded.monto_usd end,
    updated_at = now()
  returning * into v_row;

  if p_original is not null then
    if not exists (
      select 1 from public.retencion_reintegros_importados
      where reintegro_id = v_row.id and original = p_original
    ) then
      insert into public.retencion_reintegros_importados (reintegro_id, original)
      values (v_row.id, p_original);
    end if;
  end if;

  return to_jsonb(v_row);
end;
$fn$;

-- 5. RPC: Confirmar cobro en Tesorería (acredita en caja y movimiento)
create or replace function public.tesoreria_cobrar_reintegro_retencion(
  p_id uuid,
  p_caja uuid,
  p_cuenta text,
  p_referencia text,
  p_comprobante text,
  p_monto numeric,
  p_moneda text,
  p_fecha text
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  r public.retencion_reintegros%rowtype;
  c record;
  s record;
  v_mov uuid;
  v_antes numeric;
  v_despues numeric;
  v_at timestamptz;
  v_codigo text;
begin
  if not (public.is_admin() or public.puede_modulo('tesoreria')) then
    raise exception 'Sin permiso de Tesorería';
  end if;
  select * into r from public.retencion_reintegros where id = p_id for update;
  if not found then raise exception 'Reintegro fiscal inexistente'; end if;
  if r.estado = 'recibido' then return r.movimiento_id; end if;

  if nullif(trim(p_referencia), '') is null or nullif(trim(p_comprobante), '') is null then
    raise exception 'Indica referencia bancaria y comprobante del ingreso';
  end if;
  if p_monto is null or p_monto <= 0 then
    raise exception 'El monto del ingreso debe ser mayor a cero';
  end if;

  select * into c from public.cajas where id = p_caja and estado::text = 'activo' for update;
  if not found or c.moneda <> p_moneda then
    raise exception 'Selecciona una caja activa en la moneda del reintegro';
  end if;
  if coalesce(c.externo, false) or c.tipo = 'centro_acopio' then
    raise exception 'Selecciona una cuenta de Tesorería';
  end if;

  select * into s from public.caja_saldos where caja_id = p_caja and cuenta = p_cuenta and moneda = p_moneda for update;
  if found then
    v_antes := s.saldo;
    v_despues := v_antes + round(p_monto, 2);
    update public.caja_saldos set saldo = v_despues, updated_at = now() where id = s.id;
  else
    if exists (select 1 from public.caja_saldos where caja_id = p_caja and moneda = p_moneda) or p_cuenta <> 'general' then
      raise exception 'Cuenta inválida';
    end if;
    v_antes := c.saldo;
    v_despues := v_antes + round(p_monto, 2);
  end if;

  update public.cajas set saldo = saldo + round(p_monto, 2) where id = p_caja;

  v_codigo := coalesce(nullif(r.datos->>'codigoOc', ''), nullif(r.datos->>'numeroComprobante', ''), 'RETENCIÓN');
  v_at := coalesce(nullif(trim(p_fecha), '')::date::text || ' 12:00:00-04', now()::text)::timestamptz;

  insert into public.movimientos_caja (
    caja_id, tipo, monto, moneda, saldo_antes, saldo_despues, cuenta,
    motivo, categoria, ref_orden_id, actor, nota_entrega, at
  )
  values (
    p_caja, 'ingreso', round(p_monto, 2), p_moneda, v_antes, v_despues, p_cuenta,
    'REINTEGRO RETENCIÓN ' || v_codigo || ' · ' || trim(p_referencia),
    'reintegro_retencion', r.orden_id, auth.jwt()->>'email', p_comprobante, v_at
  )
  returning id into v_mov;

  update public.retencion_reintegros
  set estado = 'recibido',
      movimiento_id = v_mov,
      caja_id = p_caja,
      cuenta = p_cuenta,
      referencia = trim(p_referencia),
      comprobante_path = p_comprobante,
      fecha_reintegro = p_fecha,
      updated_at = now()
  where id = p_id;

  return v_mov;
end;
$fn$;

-- 6. RPC: Vincular ingreso histórico existente (sin acreditar saldo)
create or replace function public.tesoreria_vincular_reintegro_retencion(
  p_id uuid,
  p_movimiento uuid
) returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  r public.retencion_reintegros%rowtype;
  m record;
begin
  if not (public.is_admin() or public.puede_modulo('tesoreria')) then
    raise exception 'Sin permiso de Tesorería';
  end if;
  select * into r from public.retencion_reintegros where id = p_id for update;
  if not found then raise exception 'Reintegro fiscal inexistente'; end if;
  select * into m from public.movimientos_caja where id = p_movimiento and tipo = 'ingreso';
  if not found then raise exception 'Movimiento de ingreso inexistente'; end if;

  update public.retencion_reintegros
  set estado = 'recibido',
      movimiento_id = p_movimiento,
      caja_id = m.caja_id,
      cuenta = m.cuenta,
      fecha_reintegro = to_char(m.at at time zone 'America/Caracas', 'YYYY-MM-DD'),
      updated_at = now()
  where id = p_id;

  return true;
end;
$fn$;

-- 7. RPC: Devolver histórico revisado a pendientes (sin modificar saldos)
create or replace function public.tesoreria_revisar_reintegro_retencion(
  p_id uuid,
  p_monto numeric,
  p_motivo text
) returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  r public.retencion_reintegros%rowtype;
begin
  if not (public.is_admin() or public.puede_modulo('tesoreria')) then
    raise exception 'Sin permiso de Tesorería';
  end if;
  if p_monto is null or p_monto <= 0 or length(trim(coalesce(p_motivo, ''))) < 10 then
    raise exception 'Indica el monto verificado y una explicación de la revisión';
  end if;
  select * into r from public.retencion_reintegros where id = p_id for update;
  if not found then raise exception 'Reintegro fiscal inexistente'; end if;
  if r.estado = 'recibido' then raise exception 'Este reintegro ya fue conciliado como recibido'; end if;

  update public.retencion_reintegros
  set estado = 'pendiente',
      monto = round(p_monto, 2),
      monto_bs = case when moneda = 'USD' then monto_bs else round(p_monto, 2) end,
      monto_usd = case when moneda = 'USD' then round(p_monto, 2) else monto_usd end,
      motivo_revision = trim(p_motivo),
      datos = jsonb_set(coalesce(datos, '{}'::jsonb), '{estado}', '"esperando_reintegro"'::jsonb, true),
      updated_at = now()
  where id = p_id;

  return true;
end;
$fn$;

revoke all on function public.retencion_reintegro_guardar(jsonb, jsonb) from public;
revoke all on function public.tesoreria_cobrar_reintegro_retencion(uuid, uuid, text, text, text, numeric, text, text) from public;
revoke all on function public.tesoreria_vincular_reintegro_retencion(uuid, uuid) from public;
revoke all on function public.tesoreria_revisar_reintegro_retencion(uuid, numeric, text) from public;

grant execute on function public.retencion_reintegro_guardar(jsonb, jsonb) to authenticated;
grant execute on function public.tesoreria_cobrar_reintegro_retencion(uuid, uuid, text, text, text, numeric, text, text) to authenticated;
grant execute on function public.tesoreria_vincular_reintegro_retencion(uuid, uuid) to authenticated;
grant execute on function public.tesoreria_revisar_reintegro_retencion(uuid, numeric, text) to authenticated;

-- 8. Alinear ISAE (Municipal) para MGG como Contribuyente Especial
-- En Parámetros -> Impuestos, MGG mantiene activos IVA, ISLR, ISAE e IGTF (solo Timbre Estadal inactivo).
do $do$
begin
  if to_regclass('public.retencion_empresas_receptoras') is not null then
    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'retencion_empresas_receptoras' and column_name = 'retiene_municipal'
    ) then
      update public.retencion_empresas_receptoras
      set retiene_municipal = true
      where id = 'empresa-mgg' or lower(coalesce(clave, '')) = 'mgg';
    end if;

    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'retencion_empresas_receptoras' and column_name = 'es_contribuyente_especial'
    ) then
      update public.retencion_empresas_receptoras
      set es_contribuyente_especial = true
      where id = 'empresa-mgg' or lower(coalesce(clave, '')) = 'mgg';
    end if;

    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'retencion_empresas_receptoras' and column_name = 'es_agente_iva'
    ) then
      update public.retencion_empresas_receptoras
      set es_agente_iva = true
      where id = 'empresa-mgg' or lower(coalesce(clave, '')) = 'mgg';
    end if;

    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'retencion_empresas_receptoras' and column_name = 'es_agente_retencion_iva'
    ) then
      update public.retencion_empresas_receptoras
      set es_agente_retencion_iva = true
      where id = 'empresa-mgg' or lower(coalesce(clave, '')) = 'mgg';
    end if;

    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'retencion_empresas_receptoras' and column_name = 'retiene_islr'
    ) then
      update public.retencion_empresas_receptoras
      set retiene_islr = true
      where id = 'empresa-mgg' or lower(coalesce(clave, '')) = 'mgg';
    end if;
  end if;

  if to_regclass('public.retencion_config') is not null then
    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'retencion_config' and column_name = 'retiene_municipal'
    ) then
      update public.retencion_config
      set retiene_municipal = true,
          es_contribuyente_especial = true;
    else
      update public.retencion_config
      set es_contribuyente_especial = true;
    end if;
  end if;

  if exists (select 1 from public.config where key = 'retenciones.parametros') then
    update public.config
    set value = coalesce(value, '{}'::jsonb)
      || jsonb_build_object(
        'contribuyente_especial', true,
        'agente_retencion_iva', true,
        'retiene_islr', true,
        'retiene_municipal', true
      )
    where key = 'retenciones.parametros';
  end if;

  if to_regclass('public.retencion_agente_condiciones') is not null then
    insert into public.retencion_agente_condiciones (empresa_id, impuesto_clave, condicion, valor, desde, motivo)
    select 'empresa-mgg', 'MUNICIPAL', 'agente_retencion', true, '2026-10-01', 'Alineación fiscal MGG · ISAE Municipal activo'
    where not exists (
      select 1 from public.retencion_agente_condiciones
      where (empresa_id = 'empresa-mgg' or empresa_id is null)
        and impuesto_clave = 'MUNICIPAL'
        and condicion = 'agente_retencion'
        and valor = true
    );
  end if;
end;
$do$;
