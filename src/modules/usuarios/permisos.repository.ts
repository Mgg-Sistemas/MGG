import { normalizarPushRol, type ConfigPushRol } from '@/shared/lib/pushRol';
import { supabase } from '@/shared/lib/supabase';

export type RoleKey = string;
export type ModuleKey =
  | 'dashboard'
  | 'solicitud_pedido'
  | 'pedidos'
  | 'proveedores'
  | 'delivery'
  | 'carga_pesada'
  | 'inventario'
  | 'deposito'
  | 'produccion'
  | 'refinacion'
  | 'salidas'
  | 'cocina'
  | 'combustible'
  | 'acopio'
  | 'acopio_reporte'
  | 'acopio_gmt'
  | 'acopio_peramanal'
  | 'acopio_esmeralda'
  | 'acopio_pijiguaos'
  | 'maquinaria'
  | 'choferes'
  | 'ventas'
  | 'tesoreria'
  | 'administracion'
  | 'retenciones'
  | 'conciliacion'
  | 'recepciones'
  | 'rrhh'
  | 'asignaciones'
  | 'documentacion'
  | 'contabilidad'
  | 'usuarios'
  | 'auditoria'
  | 'ajustes'
  | 'respaldo';

export interface ModulePermission {
  lectura: boolean;
  escritura: boolean;
  full: boolean;
  vaciar_papelera?: boolean;
}

export type RolePermisos = Record<ModuleKey, ModulePermission>;
export type AllPermisos = Record<RoleKey, RolePermisos>;

/** Lista canónica de módulos del sistema. Fuente única para la matriz, el menú y los guards.
 *  `path` (opcional) = ruta bajo `/app/` cuando NO coincide con la key (submódulos anidados). */
export const MODULES: { key: ModuleKey; label: string; path?: string }[] = [
  { key: 'dashboard',   label: 'Dashboard' },
  // 31-10-2026 (regla de la administradora): dos permisos. «Solicitud de Pedido» lo tienen
  // TODOS por defecto y solo deja crear y seguir SP; «Compras» (la key vieja 'pedidos')
  // es el resto del módulo: OC, servicios, compras directas, reportes. Las dos abren /app/pedidos.
  { key: 'solicitud_pedido', label: 'Solicitud de Pedido', path: 'pedidos' },
  { key: 'pedidos',     label: 'Compras' },
  { key: 'proveedores', label: 'Proveedores' },
  // Delivery (30-10-2026): la OC pagada la toma un motorizado y la entrega en el almacén.
  { key: 'delivery',    label: 'Delivery' },
  // Carga pesada (04-11-2026): como Delivery, otra flota; cada una ve solo sus pedidos.
  { key: 'carga_pesada', label: 'Carga pesada' },
  { key: 'inventario',  label: 'Inventario' },
  { key: 'deposito',    label: 'Depósito', path: 'deposito' },
  { key: 'produccion',  label: 'Fundición' },
  { key: 'refinacion',  label: 'Refinación de Material', path: 'refinacion' },
  { key: 'salidas',     label: 'Salidas / Traslados' },
  { key: 'cocina',      label: 'Control de Alimentación (Cocina)' },
  { key: 'combustible', label: 'Combustible' },
  { key: 'acopio',          label: 'C. Costo · La Esperanza' },
  { key: 'acopio_reporte',  label: 'C. Costo · Reporte Preliminar', path: 'acopio/reporte-preliminar' },
  { key: 'acopio_gmt',      label: 'C. Costo · Global Mineral TIN', path: 'acopio/global-mineral-tin' },
  { key: 'acopio_peramanal',label: 'C. Costo · Peramanal (Ender Mejías)', path: 'acopio/peramanal-ender' },
  { key: 'acopio_esmeralda',label: 'C. Costo · La Esmeralda (Alí)', path: 'acopio/esmeralda-ali' },
  { key: 'acopio_pijiguaos',label: 'C. Costo · Los Pijiguaos', path: 'acopio/los-pijiguaos' },
  { key: 'maquinaria',  label: 'Control de Maquinaria y Vehículos' },
  { key: 'choferes',    label: 'Choferes / Conductores' },
  { key: 'ventas',      label: 'Ventas' },
  { key: 'tesoreria',   label: 'Tesorería' },
  { key: 'administracion', label: 'Administración' },
  { key: 'retenciones', label: 'Retenciones' },
  { key: 'conciliacion', label: 'Conciliación' },
  { key: 'recepciones', label: 'Recepciones' },
  { key: 'rrhh',        label: 'RRHH / Nómina' },
  { key: 'asignaciones',label: 'Asignaciones al Personal' },
  { key: 'documentacion', label: 'Documentación' },
  { key: 'contabilidad', label: 'Contabilidad' },
  { key: 'usuarios',    label: 'Usuarios' },
  { key: 'auditoria',   label: 'Auditoría de Usuarios' },
  { key: 'ajustes',     label: 'Ajustes' },
  { key: 'respaldo',    label: 'Respaldo de Base de Datos' },
];

/** Ruta bajo `/app/` de un módulo (usa `path` si está; si no, la propia key). */
export function modulePath(key: ModuleKey): string {
  return MODULES.find((m) => m.key === key)?.path ?? key;
}

/* ───────────────────── El surtidor, que solo usa el teléfono ─────────────────────
   El rol `combustible` es el del muchacho que surte en la mina: carga lo que
   despacha desde el teléfono, con botones grandes, y no tiene nada que hacer en
   el módulo de escritorio —ni en el libro mayor del tanque, ni en los costos, ni
   en los catálogos—. Por eso entra directo a la vista de teléfono y el menú le
   muestra esa, no la otra.

   La clave y la ruta viven acá, con el resto de los permisos, y no adentro de la
   pantalla: el redirector de inicio necesita saberlo antes de cargar ningún
   módulo de combustible, y hacerlo al revés obligaba a bajar el chunk entero del
   escritorio nada más que para rebotar. */

/** El rol que trabaja SOLO desde la vista de teléfono del surtidor. */
export const ROL_SURTIDOR: RoleKey = 'combustible';

/** A dónde entra ese rol, bajo `/app/`. */
export const RUTA_SURTIDOR = 'combustible/surtidor';

/** ¿Este rol vive en la vista de teléfono? */
export function esRolSurtidor(role: RoleKey | null | undefined): boolean {
  return (role ?? '').trim().toLowerCase() === ROL_SURTIDOR;
}

/* ───────────── El cocinero, que también usa solo el teléfono (02-10-2026) ─────────────
   Mismo molde que el surtidor: el rol `cocina` carga desayuno, almuerzo y cena
   desde el celular (personas, consumo, fotos, WhatsApp) y no tiene nada que hacer
   en el módulo de escritorio, que es donde la analista verifica y corrige. */

/** El rol que trabaja SOLO desde la vista de teléfono de Alimentación. */
export const ROL_COCINA: RoleKey = 'cocina';

/** A dónde entra ese rol, bajo `/app/`. */
export const RUTA_COCINA_TELEFONO = 'cocina/telefono';

/** ¿Este rol vive en la vista de teléfono de la cocina? */
export function esRolCocina(role: RoleKey | null | undefined): boolean {
  return (role ?? '').trim().toLowerCase() === ROL_COCINA;
}

/* ───────────── Carga de facturas (vista de teléfono) (29-10-2026) ─────────────
   El rol `facturas` es para el personal de compras o campo fuera de las oficinas:
   solo carga o elimina facturas desde el celular con su soporte (fotos/PDF) y envía
   el resumen por WhatsApp. */

/** El rol que trabaja SOLO desde la vista de teléfono de Retenciones/Facturas. */
export const ROL_FACTURAS: RoleKey = 'facturas';

/** A dónde entra ese rol, bajo `/app/`. */
export const RUTA_RETENCIONES_TELEFONO = 'retenciones/telefono';

/** ¿Este rol vive en la vista de teléfono de facturas? */
export function esRolFacturas(role: RoleKey | null | undefined): boolean {
  return (role ?? '').trim().toLowerCase() === ROL_FACTURAS;
}

/* ───────────── Pantallas de teléfono por rol (13-10-2026, traído de Golden Touch) ─────────────
   Las pantallas (surtidor, comidas, maquinaria, retenciones) se dan POR ROL en Roles y Permisos y viven en
   `roles_permisos.vistas_telefono`; ya no salen solas del permiso del módulo.
   El registro de pantallas y la regla de acceso están en auth/vistasTelefono.ts.
   La marca «solo teléfono» sigue en el rol (custom_roles.solo_telefono). */

export const emptyPermission: ModulePermission = { lectura: false, escritura: false, full: false };
export const MODULOS_CON_PAPELERA: ReadonlySet<ModuleKey> = new Set(['rrhh', 'retenciones', 'documentacion', 'choferes', 'asignaciones', 'salidas', 'tesoreria', 'inventario', 'deposito']);

/** Permisos por defecto de un rol cuando la matriz aún no tiene fila guardada en BD. */
export function defaultsFor(role: RoleKey): RolePermisos {
  const all: RolePermisos = MODULES.reduce<RolePermisos>((acc, m) => {
    acc[m.key] = { ...emptyPermission };
    return acc;
  }, {} as RolePermisos);

  if (role === 'admin') {
    MODULES.forEach(({ key }) => {
      all[key] = { lectura: true, escritura: true, full: true, vaciar_papelera: MODULOS_CON_PAPELERA.has(key) };
    });
  } else if (role === 'analista') {
    (['dashboard', 'pedidos', 'proveedores', 'inventario', 'deposito', 'produccion', 'refinacion', 'salidas', 'combustible', 'cocina', 'ajustes'] as ModuleKey[]).forEach((k) => {
      all[k] = { lectura: true, escritura: true, full: false };
    });
    all.usuarios = { lectura: true, escritura: false, full: false };
    all.tesoreria = { lectura: true, escritura: false, full: false };
    all.conciliacion = { lectura: true, escritura: false, full: false };
    all.retenciones = { lectura: true, escritura: true, full: false };
    all.recepciones = { lectura: true, escritura: true, full: false };
    all.rrhh = { lectura: true, escritura: true, full: false };
    all.asignaciones = { lectura: true, escritura: true, full: false };
    all.choferes = { lectura: true, escritura: true, full: false };
  } else if (role === ROL_SURTIDOR) {
    all.combustible = { lectura: true, escritura: true, full: false };
  } else if (role === ROL_COCINA) {
    all.cocina = { lectura: true, escritura: true, full: false };
  } else if (role === ROL_FACTURAS) {
    all.retenciones = { lectura: true, escritura: true, full: false };
    all.dashboard = { lectura: true, escritura: false, full: false };
  } else if (role === 'obrero') {
    all.dashboard  = { lectura: true, escritura: false, full: false };
    all.inventario = { lectura: true, escritura: true, full: false };
    all.deposito   = { lectura: true, escritura: true, full: false };
    all.produccion = { lectura: true, escritura: true, full: false };
    all.refinacion = { lectura: true, escritura: true, full: false };
    all.ajustes    = { lectura: true, escritura: false, full: false };
  } else {
    all.dashboard = { lectura: true, escritura: false, full: false };
  }
  // Solicitud de Pedido: por defecto en TODOS los roles (31-10-2026).
  all.solicitud_pedido = { lectura: true, escritura: true, full: false };
  return all;
}

/** Rellena los módulos faltantes de una fila parcial con `emptyPermission`. */
export function normalizeRolePermisos(stored: Partial<RolePermisos>): RolePermisos {
  return MODULES.reduce<RolePermisos>((acc, m) => {
    acc[m.key] = { ...emptyPermission, ...stored[m.key] };
    return acc;
  }, {} as RolePermisos);
}

const TABLE = 'roles_permisos';

interface Row {
  role: RoleKey;
  permisos: RolePermisos;
  updated_at?: string;
  updated_by?: string | null;
}

export async function loadPermisos(): Promise<AllPermisos | null> {
  const { data, error } = await supabase.from(TABLE).select('role, permisos');
  if (error) throw error;
  if (!data || !data.length) return null;
  return (data as Row[]).reduce<AllPermisos>((acc, row) => {
    acc[row.role] = row.permisos;
    return acc;
  }, {} as AllPermisos);
}

/** Carga la matriz de permisos de un rol concreto. `null` si la fila aún no existe. */
export async function loadRolePermisos(role: RoleKey): Promise<RolePermisos | null> {
  const { data, error } = await supabase.from(TABLE).select('permisos').eq('role', role).maybeSingle();
  if (error) throw error;
  return (data?.permisos as RolePermisos | undefined) ?? null;
}

/** Persiste los permisos de UN solo rol (autoguardado por celda en la matriz). */
export async function savePermisosRole(
  role: RoleKey,
  permisos: RolePermisos,
  actorEmail: string,
): Promise<void> {
  const { error } = await supabase.from(TABLE).upsert(
    { role, permisos, updated_at: new Date().toISOString(), updated_by: actorEmail },
    { onConflict: 'role' },
  );
  if (error) throw error;
}

export async function savePermisos(all: AllPermisos, actorEmail: string): Promise<void> {
  const rows = Object.keys(all).map((role) => ({
    role,
    permisos: all[role],
    updated_at: new Date().toISOString(),
    updated_by: actorEmail,
  }));
  const { error } = await supabase.from(TABLE).upsert(rows, { onConflict: 'role' });
  if (error) throw error;
}

export async function eliminarPermisosRol(role: RoleKey): Promise<void> {
  const { error } = await supabase.from(TABLE).delete().eq('role', role);
  if (error) throw error;
}

/* ───────── Pantallas de teléfono del rol (13-10-2026) ───────── */

interface FilaTelefono { role?: RoleKey; permisos?: RolePermisos; vistas_telefono?: unknown }
function vistasDe(r: FilaTelefono): string[] {
  return Array.isArray(r.vistas_telefono) ? r.vistas_telefono.filter((x): x is string => typeof x === 'string') : [];
}

/** Lo que la sesión necesita de su rol: la matriz y sus pantallas de teléfono. `null` si no hay fila. */
export async function loadAccesoRol(role: RoleKey): Promise<{ permisos: RolePermisos | null; push: ConfigPushRol; vistas: string[] } | null> {
  const { data, error } = await supabase.from(TABLE).select('permisos, notificaciones_push, vistas_telefono').eq('role', role).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const fila = data as FilaTelefono;
  return { permisos: fila.permisos ?? null, push: normalizarPushRol(data.notificaciones_push), vistas: vistasDe(fila) };
}

/** Las pantallas de teléfono de todos los roles, para el panel de Roles y Permisos. */
export async function loadTelefonoRoles(): Promise<Record<RoleKey, string[]>> {
  const { data, error } = await supabase.from(TABLE).select('role, vistas_telefono');
  if (error) throw error;
  const out: Record<RoleKey, string[]> = {};
  for (const r of (data ?? []) as FilaTelefono[]) if (r.role) out[r.role] = vistasDe(r);
  return out;
}

/**
 * Guarda las pantallas de teléfono de UN rol (autoguardado). Solo toca esa
 * columna: la matriz de módulos queda como está. Si el rol todavía no tiene fila,
 * se crea con `permisosSiFalta`.
 */
export async function saveTelefonoRol(role: RoleKey, vistas: string[], actorEmail: string, permisosSiFalta: RolePermisos): Promise<void> {
  const cambios = { vistas_telefono: [...new Set(vistas)], updated_at: new Date().toISOString(), updated_by: actorEmail };
  const { data, error } = await supabase.from(TABLE).update(cambios).eq('role', role).select('role');
  if (error) throw error;
  if (data?.length) return;
  const { error: eIns } = await supabase.from(TABLE).insert({ role, permisos: permisosSiFalta, ...cambios });
  if (eIns) throw eIns;
}

export async function loadPushRol(role: RoleKey): Promise<ConfigPushRol> {
  const { data, error } = await supabase.from(TABLE).select('notificaciones_push').eq('role', role).maybeSingle();
  if (error) throw error;
  return normalizarPushRol(data?.notificaciones_push);
}

export async function savePushRol(role: RoleKey, config: ConfigPushRol, actorEmail: string): Promise<void> {
  const cambios = { notificaciones_push: normalizarPushRol(config), updated_by: actorEmail, updated_at: new Date().toISOString() };
  const { data, error } = await supabase.from(TABLE).update(cambios).eq('role', role).select('role').maybeSingle();
  if (error) throw error;
  if (data) return;
  const { error: errorInsert } = await supabase.from(TABLE).insert({ role, permisos: defaultsFor(role), ...cambios });
  if (errorInsert) throw errorInsert;
}
