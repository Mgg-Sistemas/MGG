-- ============================================================
-- Módulo: retenciones
-- Archivo: alineacion-multiempresa-buzon-push-mgg.sql
-- Estado: LISTO PARA APLICAR EN PRODUCCIÓN (IDEMPOTENTE)
-- ------------------------------------------------------------
-- MGG · Alineación de BD detectada en auditoría integral:
--   1. `retencion_empresas_receptoras`: agrega las 5 columnas fiscales
--      usadas por el editor multi-empresa (`logo_url`, `pct_iva_especial`,
--      `pct_igtf`, `iva_alicuota`, `alicuota_municipal`) y siembra la ficha
--      anfitriona `empresa-mgg` tomando los valores reales de `retencion_config`
--      (sin sobrescribir cambios posteriores).
--   2. `retenciones`: agrega `empresa_id` + índice para aislamiento estricto
--      de comprobantes emitidos/recibidos por empresa.
--   3. `custom_roles` y `roles_permisos`: asegura el rol móvil `'facturas'`
--      con vista de teléfono `["retenciones"]`.
--   4. `push_subscriptions`: crea la tabla + RLS para persistir suscripciones
--      Web Push del navegador usadas por `src/shared/lib/webpush.ts`.
--
-- NOTA:
--   * No modifica `retencion_registrar` ni las políticas RLS nativas hasta
--     confirmar su definición actual con `revision-detalle-permisos-y-config-retenciones.sql`.
--   * Las empresas secundarias adicionales (ej. Golden Touch, Minería TS, etc.)
--     pueden crearse luego desde UI (⚙ Parámetros → Gestión de empresas) o
--     desde "Sincronizar con Administración".
-- ============================================================

begin;

-- 1. Columnas fiscales faltantes en `retencion_empresas_receptoras`
alter table public.retencion_empresas_receptoras add column if not exists logo_url text;
alter table public.retencion_empresas_receptoras add column if not exists pct_iva_especial numeric(5,2) default 100;
alter table public.retencion_empresas_receptoras add column if not exists pct_igtf numeric(5,2) default 3;
alter table public.retencion_empresas_receptoras add column if not exists iva_alicuota numeric(5,2) default 16;
alter table public.retencion_empresas_receptoras add column if not exists alicuota_municipal numeric(5,2);

-- Semilla segura de la empresa anfitriona MGG usando los datos reales de `retencion_config`
insert into public.retencion_empresas_receptoras (
  id, clave, nombre, nombre_corto, rif, color_badge, activo, orden,
  direccion_fiscal, municipio, estado,
  es_agente_iva, es_contribuyente_especial, retiene_islr, retiene_municipal,
  pct_iva_general, pct_iva_especial, pct_igtf, iva_alicuota, imprimir_original_y_copia
)
select
  'empresa-mgg',
  'mgg',
  coalesce(nullif(btrim(rc.razon_social), ''), 'Mineral Group Guayana, C.A.'),
  'MGG',
  coalesce(nullif(btrim(rc.rif), ''), 'J-50221930-7'),
  '#2563eb',
  true,
  1,
  nullif(btrim(rc.direccion_fiscal), ''),
  coalesce(nullif(btrim(rc.municipio), ''), 'Caroní'),
  coalesce(nullif(btrim(rc.estado), ''), 'Bolívar'),
  true,
  coalesce(rc.es_contribuyente_especial, true),
  true,
  false,
  coalesce(rc.pct_iva_general, 75),
  coalesce(rc.pct_iva_especial, 100),
  coalesce(rc.pct_igtf, 3),
  16,
  true
from public.retencion_config rc
where rc.id = true
on conflict (id) do nothing;

-- Respaldo si `retencion_config` aún no tuviera fila con id = true
insert into public.retencion_empresas_receptoras (
  id, clave, nombre, nombre_corto, rif, color_badge, activo, orden,
  municipio, estado, es_agente_iva, es_contribuyente_especial, retiene_islr,
  pct_iva_general, pct_iva_especial, pct_igtf, iva_alicuota, imprimir_original_y_copia
)
values (
  'empresa-mgg', 'mgg', 'Mineral Group Guayana, C.A.', 'MGG', 'J-50221930-7',
  '#2563eb', true, 1, 'Caroní', 'Bolívar', true, true, true,
  75, 100, 3, 16, true
)
on conflict (id) do nothing;

-- 2. Columna `empresa_id` en `retenciones` para aislamiento multi-empresa
alter table public.retenciones add column if not exists empresa_id text;
create index if not exists idx_retenciones_empresa_id on public.retenciones (empresa_id);

-- 3. Semilla idempotente del rol móvil `'facturas'` (Buzón de facturas externas)
insert into public.custom_roles (key, label, descripcion, color, sistema, solo_telefono, created_by)
values (
  'facturas',
  'Facturas',
  'Personal de campo o compras que carga y envía facturas externas desde el celular',
  '#f59e0b',
  true,
  true,
  'sistema · vista teléfono retenciones'
)
on conflict (key) do update set
  solo_telefono = true,
  descripcion = excluded.descripcion;

insert into public.roles_permisos (role, permisos, vistas_telefono, updated_by)
values (
  'facturas',
  jsonb_build_object(
    'retenciones', jsonb_build_object('lectura', true, 'escritura', true, 'full', false),
    'dashboard',   jsonb_build_object('lectura', true, 'escritura', false, 'full', false)
  ),
  '["retenciones"]'::jsonb,
  'sistema · vista teléfono facturas'
)
on conflict (role) do update set
  vistas_telefono = case
    when not (roles_permisos.vistas_telefono @> '["retenciones"]'::jsonb)
    then coalesce(roles_permisos.vistas_telefono, '[]'::jsonb) || '["retenciones"]'::jsonb
    else roles_permisos.vistas_telefono
  end;

-- 4. Tabla `push_subscriptions` para suscripciones Web Push del navegador
create table if not exists public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  endpoint   text not null unique,
  p256dh     text,
  auth       text,
  user_id    uuid,
  user_email text,
  user_agent text,
  activo     boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_push_subscriptions_user_id on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon;
grant select, insert, update, delete on public.push_subscriptions to authenticated;

drop policy if exists "push_subs_own_select" on public.push_subscriptions;
create policy "push_subs_own_select" on public.push_subscriptions
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists "push_subs_own_insert" on public.push_subscriptions;
create policy "push_subs_own_insert" on public.push_subscriptions
  for insert to authenticated
  with check (user_id is null or user_id = auth.uid() or public.is_admin());

drop policy if exists "push_subs_own_update" on public.push_subscriptions;
create policy "push_subs_own_update" on public.push_subscriptions
  for update to authenticated
  using (user_id is null or user_id = auth.uid() or public.is_admin())
  with check (user_id is null or user_id = auth.uid() or public.is_admin());

drop policy if exists "push_subs_own_delete" on public.push_subscriptions;
create policy "push_subs_own_delete" on public.push_subscriptions
  for delete to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- 5. Generación idempotente de períodos fiscales 2026 (no exige auth.uid())
select public.retencion_periodos_generar(2026);

notify pgrst, 'reload schema';

commit;
