-- ============================================================
-- Módulo: retenciones / usuarios
-- Archivo: retencion-registrar-y-push-rol-mgg.sql
-- Estado: LISTO PARA APLICAR EN PRODUCCIÓN (IDEMPOTENTE)
-- ------------------------------------------------------------
-- MGG · Parche complementario tras inspeccionar `retencion_registrar`
--       y portar notificaciones push por rol desde GT:
--   1. `public.retenciones.empresa_id`: asegura la columna e índice.
--   2. `public.retencion_registrar`: incluye `'empresa_id'` en `v_permitidas`
--      para que el RPC nativo de MGG acepte e inserte `empresa_id` mediante
--      `retencion_insertar_fila` sin lanzar `RET_REGISTRO_CAMPO`.
--   3. `public.roles_permisos.notificaciones_push`: columna JSONB para
--      gobernar avisos push por rol y módulo desde Ajustes.
-- ============================================================

begin;

-- 1. Asegurar columna `empresa_id` en `retenciones`
alter table public.retenciones add column if not exists empresa_id text;
create index if not exists idx_retenciones_empresa_id on public.retenciones (empresa_id);

-- 2. Actualizar `retencion_registrar` para permitir `empresa_id` en `p_datos`
create or replace function public.retencion_registrar(
  p_datos jsonb,
  p_actor text,
  p_actor_name text,
  p_numero text default null::text,
  p_editar_numero boolean default false,
  p_sin_numero boolean default false
)
returns public.retenciones
language plpgsql
security definer
set search_path to ''
as $function$
declare
  r        public.retenciones;
  v_permitidas text[] := array['tipo', 'direccion', 'doc_kind', 'doc_id', 'doc_codigo',
                               'contraparte_id', 'contraparte_rif', 'contraparte_nombre', 'contraparte_sujeto',
                               'factura_numero', 'factura_control', 'factura_fecha', 'periodo', 'quincena',
                               'concepto_id', 'concepto_nombre', 'moneda', 'tasa', 'base_imponible', 'alicuota',
                               'impuesto', 'porcentaje', 'sustraendo', 'monto_retenido', 'observacion',
                               'valor_ut', 'motivos_iva_cien', 'tasa_fecha', 'tasa_origen', 'documento_tipo',
                               -- v-series (14/10): lo que llega con los paquetes del día (si su columna no existe
                               -- todavía, retencion_insertar_fila da RET_REGISTRO_CAMPO, «o falta su paquete»)
                               'documento_afectado', 'monto_total_documento', 'monto_exento', 'monto_iva_documento',
                               'clase_operacion', 'contraparte_direccion', 'contraparte_licencia', 'contraparte_numero_id',
                               'contraparte_actividad_codigo', 'contraparte_tipo_contribuyente', 'iva_supuesto_100',
                               'reemplaza_a', 'numero_origen', 'operacion_numero',
                               'afecta_a',
                               'empresa_id'];   -- Multi-empresa MGG
  k        text;
  v_tipo   text := p_datos ->> 'tipo';
  v_dir    text := p_datos ->> 'direccion';
  v_numero text := nullif(btrim(p_numero), '');
  v_numera boolean;
  v_motor  text;                    -- v-M1
  v_fecha  date;
  v_fila   jsonb;
  v_id     uuid;
  v_n      text;
begin
  -- a. El permiso «operar» (usuario 13:04): admin, o escritura o full en Retenciones, + cuenta activa
  if not coalesce(public.retenciones_anfitrion_permiso('operar'), false) then
    raise exception 'RET_REGISTRO_SIN_PERMISO: Registrar retenciones necesita permiso de escritura en Retenciones (o administrador) y la cuenta activa.'
      using errcode = '42501';
  end if;
  -- b. La forma
  if jsonb_typeof(p_datos) is distinct from 'object' then
    raise exception 'RET_REGISTRO_FORMA: Los datos de la retención llegan como un objeto.' using errcode = 'P0001';
  end if;
  for k in select jsonb_object_keys(p_datos) loop
    if not (k = any(v_permitidas)) then
      raise exception 'RET_REGISTRO_CAMPO: El campo «%» no se registra así (el número va en p_numero; quién, en p_actor).', k
        using errcode = 'P0001';
    end if;
  end loop;
  -- c. Las validaciones, con códigos estables
  if v_dir is null or v_dir not in ('practicada', 'recibida') then
    raise exception 'RET_REGISTRO_DIRECCION: La retención es practicada o recibida.' using errcode = 'P0001';
  end if;
  select i.numera, i.motor into v_numera, v_motor from public.retencion_impuestos i where i.clave = v_tipo and i.activo;
  if not found then
    raise exception 'RET_REGISTRO_TIPO: El impuesto «%» no existe o no está activo en el catálogo.', coalesce(v_tipo, '—')
      using errcode = 'P0001';
  end if;
  if nullif(p_datos ->> 'factura_fecha', '') is not null then
    begin
      v_fecha := (p_datos ->> 'factura_fecha')::date;
    exception when others then
      raise exception 'RET_REGISTRO_FECHA: La fecha de la factura no es una fecha válida: %.', p_datos ->> 'factura_fecha'
        using errcode = 'P0001';
    end;
  end if;
  begin
    if exists (select 1 from unnest(array['base_imponible', 'alicuota', 'impuesto', 'porcentaje', 'sustraendo', 'monto_retenido']) as c
                where (p_datos ->> c)::numeric < 0) then
      raise exception 'RET_REGISTRO_MONTO: La base, la alícuota, el impuesto, el %%, el sustraendo y el monto no pueden ser negativos.'
        using errcode = 'P0001';
    end if;
  exception when invalid_text_representation then
    raise exception 'RET_REGISTRO_MONTO: Un monto o un %% no es un número.' using errcode = 'P0001';
  end;
  if coalesce(p_datos ->> 'moneda', '') not in ('Bs', 'USD') then
    raise exception 'RET_REGISTRO_MONEDA: La moneda es Bs o USD.' using errcode = 'P0001';
  end if;

  -- v-M1: sin número, para emitirla después agrupada (M1). Solo si el impuesto agrupa (IVA, con el agrupado encendido)
  if coalesce(p_sin_numero, false) then
    if v_dir <> 'practicada' or v_numero is not null or p_editar_numero then
      raise exception 'RET_REGISTRO_SIN_NUMERO: «Sin número» es solo para una practicada, sin número escrito.' using errcode = 'P0001';
    end if;
    if not ((coalesce(v_motor = 'iva', false)
             and coalesce(public.retencion_interruptor('retenciones.agrupar') ->> v_tipo, 'por_factura') = 'agrupar')
            or coalesce(current_setting('retenciones.registrar_lineas', true), '') = 'on') then   -- v-lineas: las líneas de UNA factura (M1)
      raise exception 'RET_REGISTRO_SIN_AGRUPAR: % no se agrupa (el agrupado es solo para el IVA y arranca apagado): la retención se numera al registrarla.',
        upper(v_tipo) using errcode = 'P0001';
    end if;
  end if;

  -- e. El número que viene de fuera (recibida, o practicada escrita a mano)
  v_fila := p_datos || jsonb_build_object('estado', 'registrada', 'anulada', false,
                                          'actor', p_actor, 'actor_name', p_actor_name);
  if v_dir = 'recibida' then
    v_fila := v_fila || jsonb_build_object('numero_comprobante', v_numero);
  elsif p_editar_numero or v_numero is not null then   -- v-E21: un p_numero sin p_editar_numero es manual también si el impuesto numera
    if v_numero is null then
      raise exception 'RET_REGISTRO_NUMERO: Falta el número del comprobante.' using errcode = 'P0001';
    end if;
    if coalesce(v_numera, false) and public.retencion_secuencial(v_tipo, v_numero) is null then
      raise exception 'RET_NUMERO_FORMATO: El número % no tiene el formato de la serie de %.', v_numero, upper(v_tipo)
        using errcode = 'P0001';
    end if;
    v_fila := v_fila || jsonb_build_object('numero_comprobante', v_numero, 'numero_manual', true);
  end if;
  -- v-series: ya no hay RET_REGISTRO_SIN_SERIE: todo impuesto que numera lo numera A2-series (abajo).

  -- d. El INSERT (corren todas las guardas: D2 da RET_YA_REGISTRADA; D21b, RET_NUMERO_USADO…)
  v_id := public.retencion_insertar_fila(v_fila);

  -- e. Practicada que numera la base: primero la fila (arriba) y LUEGO la serie, el mismo orden que
  --    cualquier inserción (doble registro → serie). El número no puede repetirse: la serie está tomada.
  if v_dir = 'practicada' and coalesce(v_numera, false)                     -- v-series: cualquier impuesto que numera
     and not (p_editar_numero or v_numero is not null) and not coalesce(p_sin_numero, false) then   -- v-M1
    perform pg_advisory_xact_lock(hashtextextended('retenciones.serie|' || v_tipo, 0));
    v_n := public.siguiente_comprobante_retencion(v_tipo, p_datos ->> 'periodo');   -- A2-series: en modo manual avisa que lo da el otro sistema
    update public.retenciones t set numero_comprobante = v_n where t.id = v_id;
  end if;

  select * into r from public.retenciones t where t.id = v_id;
  return r;
end $function$;

-- 3. Preferencias de notificaciones push por rol en `roles_permisos`
alter table public.roles_permisos
  add column if not exists notificaciones_push jsonb not null
  default '{"habilitado":true,"modulos":{}}'::jsonb;

comment on column public.roles_permisos.notificaciones_push is
  'Preferencias de avisos push por rol. Se aplican junto con los permisos y la preferencia del dispositivo.';

notify pgrst, 'reload schema';

commit;
