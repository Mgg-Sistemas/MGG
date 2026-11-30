import { supabase } from '@/shared/lib/supabase';
import { traducirErrorAuth } from '@/shared/lib/funcionesError';
import type { Role, Usuario } from '@/shared/lib/types';
import { listRoles, type CustomRole } from './roles.repository';
import { addTaxonomia, deleteTaxonomia, listTaxonomia, renameTaxonomia } from '@/shared/lib/taxonomias';
import { renombrarDepartamentoEnDestinatarios } from '@/shared/lib/recordatorioJornada.repo';

const TABLE = 'usuarios';

/** Opciones por defecto del dropdown (sistema). Se complementan con los roles dinámicos. */
export const ROLES_FORM: Array<{ value: Role; label: string }> = [
  { value: 'analista', label: 'Analista' },
  { value: 'admin', label: 'Administrador' },
  { value: 'obrero', label: 'Personal de Planta' },
];

let labelCache: Record<string, string> = {
  admin: 'Administrador',
  analista: 'Analista',
  obrero: 'Personal de Planta / Obrero',
};
let colorCache: Record<string, string> = {};

export function labelRol(role: Role | string | null | undefined): string {
  if (!role) return '—';
  return labelCache[String(role)] ?? String(role);
}

/** Color del rol (`custom_roles.color`), si el caché ya se cargó. */
export function colorRol(role: Role | string | null | undefined): string | undefined {
  if (!role) return undefined;
  return colorCache[String(role)];
}

/** Refresca el caché de etiquetas y colores (llamar tras cargar roles dinámicos). */
export function setRolesCache(roles: CustomRole[]): void {
  labelCache = roles.reduce<Record<string, string>>((acc, r) => {
    acc[r.key] = r.label;
    return acc;
  }, {});
  colorCache = roles.reduce<Record<string, string>>((acc, r) => {
    if (r.color) acc[r.key] = r.color;
    return acc;
  }, {});
}

export async function loadRolesAndCache(): Promise<CustomRole[]> {
  const roles = await listRoles();
  setRolesCache(roles);
  return roles;
}

export async function listUsuarios(): Promise<Usuario[]> {
  const { data, error } = await supabase
    .from(TABLE)
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as Usuario[];
}

export async function getUsuario(id: string): Promise<Usuario | null> {
  const { data, error } = await supabase
    .from(TABLE)
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return (data ?? null) as Usuario | null;
}

export interface CrearUsuarioInput {
  nombre: string;
  apellido: string;
  ci: string;
  email: string;
  role: Role | string;
  telefono?: string;
  departamento?: string;
}

/* ──────────── Departamentos (taxonomía) ──────────── */

const DEPTOS_DEFAULT = [
  'Administración', 'Operaciones', 'Compras', 'Laboratorio', 'Logística', 'Sistemas',
];

export async function getDepartamentos(fromUsuarios: Usuario[] = []): Promise<string[]> {
  const set = new Set<string>();
  try {
    const extras = await listTaxonomia('usuario.departamento');
    extras.forEach((d) => set.add(d));
  } catch { /* falla silenciosa */ }
  fromUsuarios.forEach((u) => { if (u.departamento) set.add(u.departamento); });
  if (set.size === 0) DEPTOS_DEFAULT.forEach((d) => set.add(d));
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
}

export async function addDepartamento(nombre: string, actorEmail?: string): Promise<string | null> {
  return addTaxonomia('usuario.departamento', nombre, actorEmail);
}

/** Renombra un departamento en cascada: actualiza taxonomías + re-etiqueta `usuarios.departamento`. */
export async function renombrarDepartamento(oldNombre: string, newNombre: string, actorEmail?: string): Promise<number> {
  const oldClean = oldNombre.trim();
  const newClean = newNombre.trim();
  if (!oldClean || !newClean) throw new Error('Nombres vacíos');
  if (oldClean === newClean) return 0;
  await renameTaxonomia('usuario.departamento', oldClean, newClean, actorEmail);
  const { data, error } = await supabase
    .from(TABLE)
    .update({ departamento: newClean })
    .eq('departamento', oldClean)
    .select('id');
  if (error) throw error;
  try {
    await renombrarDepartamentoEnDestinatarios(oldClean, newClean, actorEmail);
  } catch { /* best-effort: no bloquea el renombrado del departamento */ }
  return (data ?? []).length;
}

export async function contarUsuariosPorDepartamento(): Promise<Record<string, number>> {
  const { data, error } = await supabase.from(TABLE).select('departamento');
  if (error) throw error;
  return (data ?? []).reduce<Record<string, number>>((acc, row) => {
    const d = (row as { departamento: string | null }).departamento;
    if (d) acc[d] = (acc[d] ?? 0) + 1;
    return acc;
  }, {});
}

export async function eliminarDepartamento(nombre: string): Promise<void> {
  const counts = await contarUsuariosPorDepartamento();
  if ((counts[nombre] ?? 0) > 0) {
    throw new Error(`No se puede eliminar: ${counts[nombre]} usuario(s) usan este departamento`);
  }
  await deleteTaxonomia('usuario.departamento', nombre);
}

/** Llama a la Edge Function crear-usuario. Devuelve la clave inicial que puso (mgg2026;
 *  la vieja 123456 la rechaza la protección de claves filtradas). */
export async function crearUsuario(input: CrearUsuarioInput): Promise<{ id: string; claveTemporal: string | null }> {
  const { data, error } = await supabase.functions.invoke<
    { ok: true; id: string; email: string; clave_temporal?: string } | { error: string }
  >('crear-usuario', { body: input });
  if (error) throw new Error(error.message ?? 'Error al crear usuario');
  if (!data || 'error' in data) throw new Error((data && 'error' in data && data.error) || 'Respuesta inválida');
  return { id: data.id, claveTemporal: data.clave_temporal ?? null };
}

export interface ActualizarUsuarioInput {
  nombre?: string;
  apellido?: string;
  ci?: string;
  telefono?: string;
  departamento?: string;
  role?: Role | string;
  /** Sectorización de almacén: sedes donde puede MOVER inventario ([] = sin restricción). */
  sedes_asignadas?: string[] | null;
  /** Almacén destino por defecto al recepcionar compras. */
  almacen_recepcion?: string | null;
  /** Obligatorio si cambia el nombre o el apellido: por qué se renombra (queda en el historial). */
  motivo_cambio_nombre?: string | null;
  /** Quién hace el cambio (para el historial de nombres). */
  cambiado_por?: { email: string; nombre?: string | null } | null;
}

/** Una línea del historial de nombres de un usuario. */
export interface CambioNombreUsuario {
  id: string;
  usuario_id: string;
  email: string;
  nombre_anterior: string;
  nombre_nuevo: string;
  motivo: string;
  cambiado_por: string | null;
  cambiado_por_nombre: string | null;
  created_at: string;
}

export const MOTIVO_NOMBRE_MINIMO = 3;

/** «Nombre Apellido» tal como se muestra en todo el sistema. */
export function nombreCompleto(u: { nombre?: string | null; apellido?: string | null }): string {
  return `${u.nombre ?? ''} ${u.apellido ?? ''}`.replace(/\s+/g, ' ').trim();
}

/** ¿El cambio renombra a la persona? Compara «Nombre Apellido» sin espacios de más. */
export function cambiaNombre(actual: { nombre?: string | null; apellido?: string | null }, nuevo: { nombre?: string | null; apellido?: string | null }): boolean {
  return nombreCompleto(actual) !== nombreCompleto(nuevo);
}

/** Todo el historial de renombres, del más nuevo al más viejo. */
export async function listHistorialNombresTodos(): Promise<CambioNombreUsuario[]> {
  const { data, error } = await supabase.from('usuarios_nombre_historial').select('*').order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as CambioNombreUsuario[];
}

export async function listHistorialNombres(usuarioId: string): Promise<CambioNombreUsuario[]> {
  const { data, error } = await supabase.from('usuarios_nombre_historial').select('*')
    .eq('usuario_id', usuarioId).order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as CambioNombreUsuario[];
}

/**
 * Actualiza datos editables del usuario (no toca email ni password).
 * Si cambia el nombre o el apellido, exige el motivo y deja una línea en el
 * historial de nombres (de qué a qué, cuándo, por qué y quién).
 */
export async function actualizarUsuario(id: string, input: ActualizarUsuarioInput): Promise<void> {
  // Renombre: se compara contra lo que hay HOY en la base, no contra la pantalla.
  let cambioNombre: { anterior: string; nuevo: string; email: string } | null = null;
  if (input.nombre != null || input.apellido != null) {
    const { data: actual } = await supabase.from(TABLE).select('email, nombre, apellido').eq('id', id).maybeSingle();
    if (actual) {
      const nuevo = { nombre: input.nombre ?? actual.nombre, apellido: input.apellido ?? actual.apellido };
      if (cambiaNombre(actual, nuevo)) {
        const motivo = (input.motivo_cambio_nombre ?? '').trim();
        if (motivo.length < MOTIVO_NOMBRE_MINIMO) throw new Error('Para cambiar el nombre del usuario hay que indicar el motivo.');
        cambioNombre = { anterior: nombreCompleto(actual), nuevo: nombreCompleto(nuevo), email: String(actual.email ?? '') };
      }
    }
  }
  await actualizarUsuarioFila(id, input);
  if (cambioNombre) {
    const { error } = await supabase.from('usuarios_nombre_historial').insert({
      usuario_id: id, email: cambioNombre.email,
      nombre_anterior: cambioNombre.anterior, nombre_nuevo: cambioNombre.nuevo,
      motivo: (input.motivo_cambio_nombre ?? '').trim(),
      cambiado_por: input.cambiado_por?.email ?? null, cambiado_por_nombre: input.cambiado_por?.nombre ?? null,
    });
    if (error) throw new Error(`El usuario se renombró, pero no se pudo guardar el historial del cambio: ${error.message}`);
  }
}

async function actualizarUsuarioFila(id: string, input: ActualizarUsuarioInput): Promise<void> {
  const payload: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (input.nombre != null) payload.nombre = input.nombre.trim();
  if (input.apellido != null) payload.apellido = input.apellido.trim();
  if (input.ci != null) payload.ci = input.ci.trim();
  if (input.telefono != null) payload.telefono = input.telefono.trim() || null;
  if (input.departamento != null) payload.departamento = input.departamento.trim() || null;
  if (input.role != null) payload.role = String(input.role);
  // La lista vacía se guarda COMO LISTA VACÍA, no como null. Son cosas distintas:
  // `[]` es «un admin decidió que este usuario no tiene restricción» y `null` es
  // «nunca se configuró», que es lo único que deja entrar al respaldo por correo.
  // Guardando null, destildar todas las sedes de un almacenista no lo liberaba.
  if (input.sedes_asignadas !== undefined) {
    payload.sedes_asignadas = (input.sedes_asignadas ?? []).map((x) => String(x).trim()).filter(Boolean);
  }
  if (input.almacen_recepcion !== undefined) payload.almacen_recepcion = input.almacen_recepcion?.trim() || null;

  const { error } = await supabase.from(TABLE).update(payload).eq('id', id);
  if (!error) return;

  // Las dos columnas de sectorización son nuevas. Si el build llegó a un entorno donde
  // todavía no se corrió la migración, PostgREST rechaza el update entero (42703 /
  // PGRST204) y editar CUALQUIER usuario dejaría de funcionar. Se reintenta sin ellas
  // para no romper la pantalla; la asignación de almacenes es lo único que no se guarda.
  const faltaColumna = /sedes_asignadas|almacen_recepcion/.test(error.message ?? '')
    || error.code === '42703' || error.code === 'PGRST204';
  if (!faltaColumna) throw error;
  delete payload.sedes_asignadas;
  delete payload.almacen_recepcion;
  const { error: e2 } = await supabase.from(TABLE).update(payload).eq('id', id);
  if (e2) throw e2;
  if (input.sedes_asignadas !== undefined || input.almacen_recepcion !== undefined) {
    throw new Error(
      'Los datos se guardaron, pero los ALMACENES ASIGNADOS no: la base todavía no tiene esas columnas. '
      + 'Avisá a Sistemas para que corran la migración de sectorización.',
    );
  }
}

/** Llama a la Edge Function cambiar-correo (admin o rol con Usuarios escritura/full, nunca sobre un admin): cambia el correo en Auth
 *  (identidad de login) y en la tabla `usuarios` en una sola operación. */
export async function cambiarCorreoUsuario(userId: string, email: string): Promise<void> {
  const { data, error } = await supabase.functions.invoke<
    { ok: true; email: string } | { error: string }
  >('cambiar-correo', { body: { user_id: userId, email } });
  if (error) throw new Error(error.message ?? 'Error al cambiar el correo');
  if (!data || 'error' in data) throw new Error((data && 'error' in data && data.error) || 'Respuesta inválida');
}

/** Llama a la Edge Function resetear-clave. Devuelve la clave inicial que puso (mgg2026). */
export async function resetearClave(userId: string): Promise<string | null> {
  const { data, error } = await supabase.functions.invoke<
    { ok: true; clave_temporal?: string } | { error: string }
  >('resetear-clave', { body: { user_id: userId } });
  if (error) throw new Error(error.message ?? 'Error al resetear');
  if (!data || 'error' in data) throw new Error((data && 'error' in data && data.error) || 'Respuesta inválida');
  return data.clave_temporal ?? null;
}

/** ¿El error de PostgREST es «esta columna no existe todavía»? Pasa cuando el build
 *  llegó a un entorno donde no se corrió la migración de archivo de usuarios. */
function faltaColumnaArchivo(error: { code?: string; message?: string | null }): boolean {
  return error.code === '42703' || error.code === 'PGRST204'
    || /archivado_en|archivado_por/.test(error.message ?? '');
}

export async function setEstadoUsuario(id: string, estado: 'activo' | 'inactivo'): Promise<void> {
  // Habilitar desarchiva: nunca queda un usuario activo escondido en el archivo.
  const payload: Record<string, unknown> = estado === 'activo'
    ? { estado, archivado_en: null, archivado_por: null }
    : { estado };
  const { error } = await supabase.from(TABLE).update(payload).eq('id', id);
  if (!error) return;
  // Sin la migración de archivo, habilitar/deshabilitar tiene que seguir funcionando.
  if (!faltaColumnaArchivo(error)) throw error;
  const { error: e2 } = await supabase.from(TABLE).update({ estado }).eq('id', id);
  if (e2) throw e2;
}

/** Archiva un usuario deshabilitado: sale de la tabla principal y pasa al apartado
 *  de archivados. Queda firmado: cuándo y quién lo archivó. */
export async function archivarUsuario(id: string, actorEmail?: string | null): Promise<void> {
  const { error } = await supabase.from(TABLE)
    .update({ archivado_en: new Date().toISOString(), archivado_por: actorEmail ?? null })
    .eq('id', id)
    .eq('estado', 'inactivo'); // regla de negocio: solo se archivan deshabilitados
  if (!error) return;
  if (faltaColumnaArchivo(error)) {
    throw new Error(
      'No se pudo archivar: la base todavía no tiene las columnas de archivo. '
      + 'Avisá a Sistemas para que corran la migración usuarios-archivo.sql.',
    );
  }
  throw error;
}

/** Desarchiva: el usuario vuelve a la tabla principal, todavía deshabilitado. */
export async function desarchivarUsuario(id: string): Promise<void> {
  const { error } = await supabase.from(TABLE)
    .update({ archivado_en: null, archivado_por: null })
    .eq('id', id);
  if (error) throw error;
}

/** Cambia la clave del usuario logueado y desactiva el flag must_change_password.
 *  El flag se limpia vía RPC `clear_must_change_password` (SECURITY DEFINER) porque
 *  las políticas RLS de `usuarios` no permiten que un usuario actualice su propia
 *  fila directamente — un UPDATE plano se rechazaba en silencio. */
export async function cambiarMiClave(nuevaClave: string): Promise<void> {
  const { error: pwErr } = await supabase.auth.updateUser({ password: nuevaClave });
  if (pwErr) throw new Error(traducirErrorAuth(pwErr.message));
  const { data, error: rpcErr } = await supabase.rpc('clear_must_change_password');
  if (rpcErr) {
    throw new Error(`Clave actualizada pero no se pudo limpiar la bandera de cambio obligatorio: ${rpcErr.message}`);
  }
  if (data === false) {
    throw new Error('No se encontró la ficha del usuario en el sistema para limpiar la bandera.');
  }
}

/** Desbloquea un usuario bloqueado por 3 intentos fallidos y resetea su clave. */
export async function desbloquearUsuario(id: string): Promise<string> {
  const { error } = await supabase.rpc('admin_desbloquear_usuario', { p_user_id: id });
  if (error) throw error;
  const clave = await resetearClave(id);
  return clave ?? 'mgg2026';
}

export const restaurarUsuario = desarchivarUsuario;
export const cambiarEmailUsuario = cambiarCorreoUsuario;
