/* ============================================================
   MGG · RRHH · Personal (ficha)
   "Usuarios" son los del login; "Personal" engloba a TODO el personal
   a pagar (tengan o no usuario). El sueldo base es MENSUAL (USD).
   ============================================================ */
import { supabase } from '@/shared/lib/supabase';
import { todasLasFilas } from '@/shared/lib/todasLasFilas';
import { accionesAdjuntosPapelera } from '@/shared/lib/papeleraAdjuntos';
import type { AccionesPapelera } from '@/shared/ui/PapeleraRegistros';
import type { Personal } from '@/shared/lib/types';
import { aCentavos, huboCambioSueldo, validarCambioSueldo, type TipoCambioSueldo } from './cambioSueldo';
import {
  TIPO_OTRO, errorEtiquetaDocumento, nombreSeguro, validarArchivoDocumento,
  type TipoDocumentoPersonal, mensajeErrorDocumento,
} from './documentosPersonal';
import { EMPRESA_POR_DEFECTO, normalizarEmpresa, type Empresa } from './empresa';
import { normalizarSalud } from './condicionesSalud';
import { gradoMasAlto, GRADOS_INSTRUCCION } from './fichaPersonal';

/** Las casillas marcadas, sin repetidos, sin basura y en el orden del catálogo. */
function normalizarGrados(grados: string[] | null | undefined): string[] {
  const orden = GRADOS_INSTRUCCION.map((g) => g.key as string);
  return [...new Set(grados ?? [])]
    .filter((g) => orden.includes(g))
    .sort((a, b) => orden.indexOf(a) - orden.indexOf(b));
}
import { normalizarCorreo, type Genero, type Parentesco } from './fichaPersonal';
import { esCargoDeChofer } from '@/modules/choferes/choferes';
import { leerCuentas, type CuentaPago } from './datosBancarios';
import { errorCambioCargo, huboCambioCargo, ordenarCambiosCargo, type CambioCargo } from './cambiosCargo';
import {
  combinarDatosPagoConFichaBancaria,
  resumenDireccionFichaBancaria,
  type FichaBancariaPersonal,
} from './cargaMasivaNomina';

const TABLE = 'personal';
const TABLA_SUELDOS = 'personal_sueldos';
const TABLA_DOCS = 'personal_documentos';
const TABLA_FAMILIA = 'personal_carga_familiar';

/**
 * Lista el personal, ordenado por departamento y nombre.
 *
 * Sigue filtrando por empresa si se especifica; pasar 'TODAS' para consultar
 * todo el personal sin importar a qué empresa pertenezca.
 */
export async function listPersonal(soloActivos = false, empresa: Empresa | 'TODAS' = EMPRESA_POR_DEFECTO, administrativo = false): Promise<Personal[]> {
  const campos = administrativo ? 'id,nombre,apellido,cedula,activo,cargo,departamento,telefono,numero_ficha' : '*';
  let q = supabase.from(TABLE).select(campos)
    .order('departamento', { ascending: true, nullsFirst: false })
    .order('nombre', { ascending: true });
  if (empresa && empresa !== 'TODAS') q = q.eq('empresa', empresa);
  if (soloActivos) q = q.eq('activo', true);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as unknown as Personal[];
}

/** Todo el personal de la organización, de cualquier empresa. */
export async function listTodoPersonal(soloActivos = false): Promise<Personal[]> {
  return listPersonal(soloActivos, 'TODAS');
}

export interface PersonalInput {
  /**
   * A qué empresa pertenece. Hoy hay una sola —MGG— y la pone la pantalla, no
   * el formulario. La columna queda porque cada ficha la lleva y porque los
   * anticipos, las vacaciones y los renglones de nómina la heredan por trigger.
   */
  empresa?: Empresa;
  nombre: string;
  apellido?: string;
  cedula?: string | null;
  rif?: string | null;
  cargo?: string | null;
  departamento?: string | null;
  /** N° de ficha. Se manda SOLO cuando se asigna o cuando un admin lo corrige. */
  numero_ficha?: string | null;
  /* ── Ficha técnica ── */
  genero?: string | null;
  estado_civil?: string | null;
  fecha_nacimiento?: string | null;
  grupo_sanguineo?: string | null;
  /** Lo marcan las casillas. `grado_instruccion` se deriva de acá al guardar. */
  grados_instruccion?: string[] | null;
  grado_instruccion?: string | null;
  titulo_obtenido?: string | null;
  /* ── El último trabajo antes de entrar ── */
  trabajo_anterior_empresa?: string | null;
  trabajo_anterior_cargo?: string | null;
  trabajo_anterior_duracion?: string | null;
  trabajo_anterior_sueldo?: number | null;
  trabajo_anterior_moneda?: string | null;
  /* ── Condiciones de salud. Las cuatro viajan juntas o no viaja ninguna. ── */
  tiene_alergias?: boolean | null;
  alergias_detalle?: string | null;
  tiene_enfermedad?: boolean | null;
  enfermedad_detalle?: string | null;
  nacionalidad?: string | null;
  direccion?: string | null;
  contacto_emergencia_parentesco?: string | null;
  sueldo_base?: number;
  fecha_ingreso?: string | null;
  /** Hasta cuándo vale el carnet (aaaa-mm-dd). */
  carnet_vence?: string | null;
  telefono?: string | null;
  correo?: string | null;
  contacto_emergencia?: string | null;
  contacto_emergencia_tlf?: string | null;
  foto_url?: string | null;
  /** Encuadre de la foto del carnet: posición 0..1 (default 0,5) y zoom ≥1 (default 1). */
  foto_pos_x?: number | null;
  foto_pos_y?: number | null;
  foto_zoom?: number | null;
  /** Dirección desglosada y parámetros bancarios para Carga Masiva - Nómina (`datos_pago.ficha_bancaria`). */
  ficha_bancaria?: FichaBancariaPersonal | null;
}

const BUCKET_FOTOS = 'carnet-fotos';

/** Acota un valor entre min y max. */
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

const cacheUrlFotoCarnet = new Map<string, { url: string; vence: number }>();
const TTL_FOTO_CARNET_SEG = 3600;

/** Extrae la ruta interna del bucket `carnet-fotos` tanto de una ruta relativa como de una URL histórica pública/firmada. */
export function extraerPathFotoCarnet(valor: string | null | undefined): string | null {
  const raw = (valor ?? '').trim();
  if (!raw || raw.startsWith('data:') || raw.startsWith('blob:')) return null;
  const marca = `/${BUCKET_FOTOS}/`;
  const i = raw.indexOf(marca);
  if (i >= 0) {
    const resto = raw.slice(i + marca.length).split(/[?#]/)[0];
    try { return decodeURIComponent(resto) || null; } catch { return resto || null; }
  }
  if (/^https?:\/\//i.test(raw)) return null;
  return raw.split(/[?#]/)[0] || null;
}

/** Resuelve una URL firmada temporal para mostrar la foto del carnet (soporta rutas nuevas y URLs públicas históricas). */
export async function resolverUrlFotoCarnet(valor: string | null | undefined): Promise<string | null> {
  const raw = (valor ?? '').trim();
  if (!raw) return null;
  const path = extraerPathFotoCarnet(raw);
  if (!path) return raw;
  const ahora = Date.now();
  const hit = cacheUrlFotoCarnet.get(path);
  if (hit && hit.vence > ahora) return hit.url;
  const { data, error } = await supabase.storage.from(BUCKET_FOTOS).createSignedUrl(path, TTL_FOTO_CARNET_SEG);
  if (error || !data?.signedUrl) return null;
  // Renueva 10 minutos antes de vencer.
  cacheUrlFotoCarnet.set(path, { url: data.signedUrl, vence: ahora + (TTL_FOTO_CARNET_SEG - 600) * 1000 });
  return data.signedUrl;
}

/** Sube la foto del carnet a Storage privado y devuelve su ruta interna. Valida que sea imagen ≤ 5 MB. */
export async function subirFotoCarnet(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('La foto debe ser una imagen (JPG o PNG).');
  if (file.size > 5 * 1024 * 1024) throw new Error('La foto no puede superar 5 MB.');
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const rand = (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.round(Math.random() * 1e9)}`);
  const path = `fotos/${rand}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET_FOTOS).upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw error;
  return path;
}

/** Borra del Storage la foto del carnet (ruta interna o URL pública histórica). No lanza si ya no existe. */
export async function borrarFotoCarnet(valor: string): Promise<void> {
  const path = extraerPathFotoCarnet(valor);
  if (!path) return;
  cacheUrlFotoCarnet.delete(path);
  try { await supabase.storage.from(BUCKET_FOTOS).remove([path]); } catch { /* el Storage no bloquea */ }
}

/** Quita del objeto los campos que no vinieron. Ver `payload`. */
function soloLoQueVino<T extends Record<string, unknown>>(o: T): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) if (v !== undefined) out[k] = v;
  return out as Partial<T>;
}

/**
 * Los campos de la ficha, SIN el sueldo.
 *
 * El sueldo no viaja en el update común a propósito: la base lo rechaza si no
 * viene con su motivo (`cambiar_sueldo_personal`). Ver `cambiarSueldo`.
 *
 * Un campo que NO viene en el input se OMITE del update, en vez de escribirse
 * como null. Vaciarlo a mano (cadena vacía → null) sigue funcionando; lo que
 * ya no puede pasar es que un formulario que se olvidó de cargar un campo lo
 * borre de la base sin que nadie lo haya pedido.
 */
function payload(input: PersonalInput) {
  return soloLoQueVino({
    empresa: normalizarEmpresa(input.empresa),
    nombre: input.nombre.trim(),
    apellido: (input.apellido ?? '').trim(),
    cedula: input.cedula?.trim() || null,
    rif: input.rif?.trim() || null,
    cargo: input.cargo?.trim() || null,
    departamento: input.departamento?.trim() || null,
    // Solo viaja si vino. En una edición normal el campo ni se manda, así que no
    // hay forma de pisar por accidente una ficha ya asignada.
    numero_ficha: input.numero_ficha === undefined ? undefined : ((input.numero_ficha ?? '').trim().toUpperCase() || null),
    // Los campos de la ficha técnica van vacíos (null) y no en blanco: una
    // cadena vacía pasaría la restricción de la base y luego no se sabría
    // si el dato falta o alguien escribió nada.
    genero: input.genero === undefined ? undefined : (input.genero?.trim() || null),
    estado_civil: input.estado_civil === undefined ? undefined : (input.estado_civil?.trim() || null),
    fecha_nacimiento: input.fecha_nacimiento === undefined ? undefined : (input.fecha_nacimiento || null),
    grupo_sanguineo: input.grupo_sanguineo === undefined ? undefined : (input.grupo_sanguineo?.trim() || null),
    // Las casillas mandan: `grado_instruccion` se deriva del más alto marcado y
    // no se guarda aparte. Así la ficha técnica, la constancia y los reportes
    // —que leen el campo viejo— nunca discrepan de lo que muestra la hoja.
    ...(input.grados_instruccion === undefined ? {} : {
      grados_instruccion: normalizarGrados(input.grados_instruccion),
      grado_instruccion: gradoMasAlto(input.grados_instruccion),
    }),
    titulo_obtenido: input.titulo_obtenido === undefined ? undefined : (input.titulo_obtenido?.trim() || null),
    trabajo_anterior_empresa: input.trabajo_anterior_empresa === undefined ? undefined : (input.trabajo_anterior_empresa?.trim() || null),
    trabajo_anterior_cargo: input.trabajo_anterior_cargo === undefined ? undefined : (input.trabajo_anterior_cargo?.trim() || null),
    trabajo_anterior_duracion: input.trabajo_anterior_duracion === undefined ? undefined : (input.trabajo_anterior_duracion?.trim() || null),
    // Un sueldo en cero es «no cobraba» o «no lo dijo»: se guarda vacío, no 0,
    // que en un reporte se lee como un sueldo de verdad.
    trabajo_anterior_sueldo: input.trabajo_anterior_sueldo === undefined
      ? undefined
      : (Number(input.trabajo_anterior_sueldo) > 0 ? Number(input.trabajo_anterior_sueldo) : null),
    trabajo_anterior_moneda: input.trabajo_anterior_moneda === undefined ? undefined : (input.trabajo_anterior_moneda?.trim().toUpperCase() || null),
    // Las cuatro columnas de salud van juntas y ya normalizadas: el detalle
    // solo sobrevive si la respuesta es «sí». La base tiene el mismo `check`,
    // así que mandarlas por separado la haría rechazar el update a mitad de
    // camino —«no» con detalle viejo— sin que nadie hubiera pedido eso.
    ...(input.tiene_alergias === undefined && input.tiene_enfermedad === undefined
      ? {}
      : normalizarSalud(input)),
    nacionalidad: input.nacionalidad === undefined ? undefined : (input.nacionalidad?.trim().toUpperCase() || null),
    direccion: input.direccion === undefined
      ? (input.ficha_bancaria ? (resumenDireccionFichaBancaria(input.ficha_bancaria) || undefined) : undefined)
      : (input.direccion?.trim() || resumenDireccionFichaBancaria(input.ficha_bancaria) || null),
    contacto_emergencia_parentesco: input.contacto_emergencia_parentesco === undefined ? undefined : (input.contacto_emergencia_parentesco?.trim() || null),
    fecha_ingreso: input.fecha_ingreso || null,
    carnet_vence: input.carnet_vence === undefined ? undefined : (input.carnet_vence || null),
    telefono: input.telefono?.trim() || null,
    // En minúsculas siempre: nadie escribe su correo dos veces igual, y así
    // «J.Perez@Gmail.com» y «j.perez@gmail.com» no quedan como dos personas.
    correo: input.correo === undefined ? undefined : (normalizarCorreo(input.correo) || null),
    contacto_emergencia: input.contacto_emergencia?.trim() || null,
    contacto_emergencia_tlf: input.contacto_emergencia_tlf?.trim() || null,
    foto_url: input.foto_url?.trim() || null,
    // Encuadre de la foto (lo ajusta el usuario): posición 0..1 y zoom entre 1 y 4.
    foto_pos_x: clamp(Number(input.foto_pos_x ?? 0.5), 0, 1),
    foto_pos_y: clamp(Number(input.foto_pos_y ?? 0.5), 0, 1),
    foto_zoom: clamp(Number(input.foto_zoom ?? 1), 1, 4),
  });
}

/* ── Datos bancarios (03/11/2026, como en GT): personal.datos_pago = { cuentas: CuentaPago[] } ── */

/** Las formas de pago de una persona (pago móvil, transferencia, Binance, TRC20). */
export async function listCuentasPago(id: string): Promise<CuentaPago[]> {
  const { data, error } = await supabase.from(TABLE).select('datos_pago').eq('id', id).maybeSingle();
  if (error) throw error;
  return leerCuentas((data as { datos_pago?: unknown } | null)?.datos_pago);
}

/** Reemplaza la lista completa preservando `ficha_bancaria` en `datos_pago`. Pide la fila de vuelta: sin permiso la base no toca nada y no da error. */
export async function guardarCuentasPago(id: string, cuentas: CuentaPago[]): Promise<void> {
  const { data: previo } = await supabase.from(TABLE).select('datos_pago').eq('id', id).maybeSingle();
  const prevDatosPago = (previo as { datos_pago?: unknown } | null)?.datos_pago;
  const baseObj =
    prevDatosPago && typeof prevDatosPago === 'object' && !Array.isArray(prevDatosPago)
      ? { ...(prevDatosPago as Record<string, unknown>) }
      : {};
  const { data, error } = await supabase.from(TABLE).update({ datos_pago: { ...baseObj, cuentas } }).eq('id', id).select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('No se pudieron guardar los datos bancarios: no tienes permiso de escritura en RRHH.');
}

const BUCKET_DOCS = 'personal-docs';

/* ───────── Documentación del trabajador (cédula, RIF, currículum) ───────── */

export interface DocumentoPersonal {
  id: string;
  personalId: string;
  /** Uno de los tres fijos, o `'otro'` para un papel agregado a mano. */
  tipo: TipoDocumentoPersonal | 'otro';
  path: string;
  nombre: string;
  /** Nombre con el que se muestra. En los `'otro'` es lo único que los distingue. */
  etiqueta: string | null;
  mime: string | null;
  tamano: number | null;
  subidoPor: string | null;
  subidoPorNombre: string | null;
  createdAt: string;
}

function aDocumento(r: Record<string, unknown>): DocumentoPersonal {
  return {
    id: String(r.id),
    personalId: String(r.personal_id),
    tipo: r.tipo as TipoDocumentoPersonal | 'otro',
    path: String(r.path),
    nombre: String(r.nombre ?? ''),
    etiqueta: (r.etiqueta as string) ?? null,
    mime: (r.mime as string) ?? null,
    tamano: r.tamano == null ? null : Number(r.tamano),
    subidoPor: (r.subido_por as string) ?? null,
    subidoPorNombre: (r.subido_por_nombre as string) ?? null,
    createdAt: String(r.created_at ?? ''),
  };
}

/** Los papeles de una persona. */
export async function listDocumentosPersonal(personalId: string): Promise<DocumentoPersonal[]> {
  const { data, error } = await supabase.from(TABLA_DOCS).select('*')
    .eq('personal_id', personalId).order('tipo', { ascending: true });
  if (error) throw error;
  return (data ?? []).map((r) => aDocumento(r as Record<string, unknown>));
}

/**
 * Los papeles de TODO el personal, para poder marcar en el listado quién los
 * tiene completos. Por páginas: Supabase corta en 1.000 filas sin avisar, y
 * un documento que no llega parecería un papel que falta.
 */
export async function listDocumentosDeTodos(): Promise<DocumentoPersonal[]> {
  const filas = await todasLasFilas<Record<string, unknown>>((d, h) =>
    supabase.from(TABLA_DOCS).select('*').order('personal_id').order('tipo').range(d, h));
  return filas.map((r) => aDocumento(r));
}

/**
 * Sube (o reemplaza) un documento. El bucket es PRIVADO: son papeles de
 * identidad, no van al bucket público donde vive la foto del carnet.
 *
 * Reemplazar borra el archivo viejo del Storage DESPUÉS de que la fila nueva
 * quedó guardada. Al revés se corre el riesgo de quedarse sin ninguno de los
 * dos si algo falla en el medio.
 */
export async function subirDocumentoPersonal(
  personalId: string,
  tipo: TipoDocumentoPersonal | 'otro',
  file: File,
  quien: { actor?: string | null; actorName?: string | null; etiqueta?: string | null; reemplazaId?: string | null } = {},
): Promise<DocumentoPersonal> {
  const falla = validarArchivoDocumento(file);
  if (falla) throw new Error(falla);

  // Un papel extra no reemplaza a otro por su tipo —puede haber varios— así que
  // solo hay algo previo que borrar cuando se está reemplazando uno concreto.
  const previo = tipo === TIPO_OTRO
    ? (quien.reemplazaId ? await documentoPorId(quien.reemplazaId).catch(() => null) : null)
    : await documentoDe(personalId, tipo).catch(() => null);

  const rand = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
  const path = `${tipo}/${personalId}/${rand}_${nombreSeguro(file.name)}`;
  const { error: errSubir } = await supabase.storage.from(BUCKET_DOCS)
    .upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false });
  if (errSubir) throw new Error(mensajeErrorDocumento(errSubir));

  const fila = {
    personal_id: personalId, tipo, path, nombre: file.name,
    etiqueta: (quien.etiqueta ?? '').trim() || null,
    mime: file.type || null, tamano: file.size ?? null,
    subido_por: quien.actor ?? null, subido_por_nombre: quien.actorName ?? null,
    created_at: new Date().toISOString(),
  };
  /* Si ya había uno (el fijo de esa persona, o el extra que se reemplaza) se
     ACTUALIZA esa fila; si no, se inserta. Antes los fijos iban con «upsert por
     (persona, tipo)», pero desde el 24-09 ese índice único es PARCIAL (excluye
     los «otro») y Postgres no acepta ON CONFLICT contra un índice parcial:
     ninguna cédula, RIF ni currículum se pudo cargar hasta el 05-10. */
  const q = previo
    ? supabase.from(TABLA_DOCS).update(fila).eq('id', previo.id)
    : supabase.from(TABLA_DOCS).insert(fila);
  const { data, error } = await q.select('*').single();
  if (error) {
    // La fila no quedó: el archivo recién subido sobra, se limpia.
    await supabase.storage.from(BUCKET_DOCS).remove([path]).catch(() => { /* el Storage no bloquea */ });
    throw new Error(mensajeErrorDocumento(error));
  }

  if (previo && previo.path !== path) {
    await supabase.storage.from(BUCKET_DOCS).remove([previo.path]).catch(() => { /* quedó huérfano, no rompe */ });
  }
  return aDocumento(data as Record<string, unknown>);
}

/** Un documento por su id. Hace falta para reemplazar uno de los extra, que no
 *  se pueden buscar por tipo porque puede haber varios. */
export async function documentoPorId(id: string): Promise<DocumentoPersonal | null> {
  const { data, error } = await supabase.from(TABLA_DOCS).select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data ? aDocumento(data as Record<string, unknown>) : null;
}

/**
 * Le cambia el nombre a un documento. No toca el archivo.
 *
 * El nombre es lo único que distingue a dos papeles extra de la misma persona,
 * así que se revisa contra los que ya tiene; la base lo garantiza además con un
 * índice único, por si dos pantallas guardan a la vez.
 */
export async function renombrarDocumentoPersonal(doc: DocumentoPersonal, etiqueta: string): Promise<void> {
  const hermanos = (await listDocumentosPersonal(doc.personalId))
    .filter((d) => d.id !== doc.id && d.tipo === TIPO_OTRO)
    .map((d) => d.etiqueta ?? '');
  const falla = errorEtiquetaDocumento(etiqueta, doc.tipo === TIPO_OTRO ? hermanos : []);
  if (falla) throw new Error(falla);
  const { error } = await supabase.from(TABLA_DOCS)
    .update({ etiqueta: etiqueta.trim() }).eq('id', doc.id);
  if (error) throw error;
}

/** El documento de un tipo, si está cargado. */
export async function documentoDe(personalId: string, tipo: TipoDocumentoPersonal): Promise<DocumentoPersonal | null> {
  const { data, error } = await supabase.from(TABLA_DOCS).select('*')
    .eq('personal_id', personalId).eq('tipo', tipo).maybeSingle();
  if (error) throw error;
  return data ? aDocumento(data as Record<string, unknown>) : null;
}

/** Enlace firmado (10 min). El bucket es privado a propósito. */
export async function urlDocumentoPersonal(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from(BUCKET_DOCS).createSignedUrl(path, 60 * 10);
  if (error) throw error;
  return data.signedUrl;
}

/** Envía el documento y conserva el archivo para poder recuperarlo. */
export async function archivarDocumentoPersonal(id: string, motivo: string): Promise<void> {
  const { error } = await supabase.rpc('rrhh_documento_papelera', { p_id: id, p_motivo: motivo });
  if (error) throw new Error(error.message);
}

export const papeleraDocumentosPersonal: AccionesPapelera = {
  modulo: 'rrhh',
  titulo: 'Papelera de documentos de RRHH',
  listar: () => todasLasFilas<{ id: string; titulo: string; eliminado_en: string; eliminado_motivo: string }>((d, h) =>
    supabase.rpc('rrhh_documento_papelera_listar').range(d, h)),
  async recuperar(id) {
    const { error } = await supabase.rpc('rrhh_documento_papelera', { p_id: id });
    if (error) throw new Error(error.message);
  },
  async vaciar(ids) {
    const { data, error } = await supabase.rpc('rrhh_documento_vaciar_papelera', { p_ids: ids });
    if (error) throw new Error(error.message);
    return Number(data) || 0;
  },
  ...accionesAdjuntosPapelera('rrhh_documentos_por_vaciar', [BUCKET_DOCS], async (_bucket, rutas) => {
    const { error } = await supabase.rpc('rrhh_documento_cerrar_limpieza', { p_rutas: rutas });
    if (error) throw new Error(error.message);
  }),
};

/** Enlace firmado del RIF. Se conserva el nombre viejo: lo usa el listado. */
export async function urlDocumentoRif(path: string): Promise<string> {
  return urlDocumentoPersonal(path);
}

/* ───────── Carga familiar ─────────
   De acá sale, sin preguntarlo aparte, quién tiene hijos. Una casilla
   «¿tiene hijos?» abriría la puerta a que diga una cosa y la lista de
   familiares diga otra.                                                   */

export interface FamiliarPersonal {
  id: string;
  personalId: string;
  nombre: string;
  parentesco: Parentesco;
  fechaNacimiento: string | null;
  genero: Genero | null;
  observacion: string | null;
  createdAt: string;
}

function aFamiliar(r: Record<string, unknown>): FamiliarPersonal {
  return {
    id: String(r.id),
    personalId: String(r.personal_id),
    nombre: String(r.nombre ?? ''),
    parentesco: r.parentesco as Parentesco,
    fechaNacimiento: (r.fecha_nacimiento as string) ?? null,
    genero: (r.genero as Genero) ?? null,
    observacion: (r.observacion as string) ?? null,
    createdAt: String(r.created_at ?? ''),
  };
}

/** La familia de una persona: primero los hijos, que son los que más se miran. */
export async function listCargaFamiliar(personalId: string): Promise<FamiliarPersonal[]> {
  const { data, error } = await supabase.from(TABLA_FAMILIA).select('*')
    .eq('personal_id', personalId)
    .order('parentesco', { ascending: true })
    .order('fecha_nacimiento', { ascending: true, nullsFirst: false });
  if (error) throw error;
  return (data ?? []).map((r) => aFamiliar(r as Record<string, unknown>));
}

/**
 * La carga familiar de TODO el personal, para poder filtrar y agrupar por
 * «con hijos» sin preguntar persona por persona. Por páginas: Supabase corta
 * en 1.000 filas sin avisar, y un hijo que no llega es alguien que aparecería
 * como sin hijos.
 */
export async function listCargaFamiliarDeTodos(): Promise<FamiliarPersonal[]> {
  const filas = await todasLasFilas<Record<string, unknown>>((d, h) =>
    supabase.from(TABLA_FAMILIA).select('*').order('personal_id').order('id').range(d, h));
  return filas.map((r) => aFamiliar(r));
}

export interface FamiliarInput {
  nombre: string;
  parentesco: Parentesco;
  fechaNacimiento?: string | null;
  genero?: Genero | null;
  observacion?: string | null;
}

export async function agregarFamiliar(
  personalId: string, input: FamiliarInput, actor?: string | null,
): Promise<FamiliarPersonal> {
  const nombre = input.nombre.trim();
  if (!nombre) throw new Error('Indicá el nombre del familiar.');
  const { data, error } = await supabase.from(TABLA_FAMILIA).insert({
    personal_id: personalId,
    nombre,
    parentesco: input.parentesco,
    fecha_nacimiento: input.fechaNacimiento || null,
    genero: input.genero || null,
    observacion: input.observacion?.trim() || null,
    creado_por: actor ?? null,
  }).select('*').single();
  if (error) throw error;
  return aFamiliar(data as Record<string, unknown>);
}

export async function actualizarFamiliar(id: string, input: FamiliarInput): Promise<void> {
  const nombre = input.nombre.trim();
  if (!nombre) throw new Error('Indicá el nombre del familiar.');
  const { error } = await supabase.from(TABLA_FAMILIA).update({
    nombre,
    parentesco: input.parentesco,
    fecha_nacimiento: input.fechaNacimiento || null,
    genero: input.genero || null,
    observacion: input.observacion?.trim() || null,
  }).eq('id', id);
  if (error) throw error;
}

export async function eliminarFamiliar(id: string): Promise<void> {
  const { error } = await supabase.from(TABLA_FAMILIA).delete().eq('id', id);
  if (error) throw error;
}

/** Solo los dígitos: «V-12.345.678», «V12345678» y «12345678» son la misma persona. */
export const digitosCedula = (v: string | null | undefined): string =>
  String(v ?? '').replace(/[^0-9]/g, '');

/**
 * ¿Ya hay otra ficha con esa cédula? Devuelve a quién pertenece, para poder
 * decirlo con nombre y apellido en vez de un error seco.
 *
 * Se busca en toda la tabla, sin filtrar por empresa: una cédula repetida hay
 * que verla venga de donde venga, no esconderla.
 *
 * La guarda REAL es el índice único de la base (`personal_cedula_unica_idx`):
 * dos personas cargando a la vez desde dos máquinas pasan esta consulta al
 * mismo tiempo. Acá se consulta antes solo para dar un mensaje entendible.
 */
export async function personalConCedula(cedula: string, excluirId?: string): Promise<Personal | null> {
  const digitos = digitosCedula(cedula);
  if (!digitos) return null;
  // Por páginas: Supabase corta en 1.000 filas sin avisar, y una ficha que no
  // llega en la respuesta parecería una cédula libre que en realidad está tomada.
  const filas = await todasLasFilas<Pick<Personal, 'id' | 'nombre' | 'apellido' | 'cedula'>>((d, h) =>
    supabase.from(TABLE).select('id, nombre, apellido, cedula').not('cedula', 'is', null).order('id').range(d, h));
  const encontrado = filas.find((p) => digitosCedula(p.cedula) === digitos && p.id !== excluirId);
  return (encontrado as Personal) ?? null;
}

/** Traduce el choque del índice único a algo que se entienda. */
function errorCedulaRepetida(e: unknown, cedula: string | null | undefined): Error {
  const msg = e instanceof Error ? e.message : String(e);
  if (/personal_cedula_unica_idx|duplicate key/i.test(msg)) {
    return new Error(`Ya hay otra persona registrada con la cédula ${cedula ?? ''}. Revisá el listado: no puede haber dos fichas con la misma cédula.`);
  }
  return e instanceof Error ? e : new Error(msg);
}

async function verificarCedulaLibre(cedula: string | null | undefined, excluirId?: string): Promise<void> {
  const digitos = digitosCedula(cedula);
  if (!digitos) return;
  const otro = await personalConCedula(digitos, excluirId).catch(() => null);
  if (otro) {
    const quien = `${otro.nombre} ${otro.apellido ?? ''}`.trim();
    throw new Error(`La cédula ${cedula} ya es de ${quien}. No puede haber dos fichas con la misma cédula.`);
  }
}

/**
 * Alta de una ficha. Acá el sueldo SÍ va en el insert: no hay un sueldo
 * anterior que pisar. El renglón inicial del historial lo escribe sola la
 * base (trigger `trg_personal_sueldo_inicial`).
 */
export async function crearPersonal(input: PersonalInput, actorEmail?: string): Promise<Personal> {
  if (!input.nombre.trim()) throw new Error('Indicá el nombre.');
  await verificarCedulaLibre(input.cedula);
  const datosPago = combinarDatosPagoConFichaBancaria(undefined, input.ficha_bancaria, {
    nombreCompleto: `${input.nombre} ${input.apellido ?? ''}`.trim(),
    cedula: input.cedula,
  });
  const { data, error } = await supabase.from(TABLE).insert({
    ...payload(input),
    ...(datosPago !== undefined ? { datos_pago: datosPago } : {}),
    sueldo_base: aCentavos(input.sueldo_base),
    created_by: actorEmail ?? null,
  }).select('*').single();
  if (error) throw errorCedulaRepetida(error, input.cedula);
  const persona = data as Personal;
  void sincronizarConductorDesdePersonal(persona, actorEmail);
  return persona;
}

/** Si la ficha tiene cargo de conductor/chofer, asegura que exista su expediente en Choferes. */
async function sincronizarConductorDesdePersonal(p: Personal, actorEmail?: string): Promise<void> {
  try {
    if (esCargoDeChofer(p)) {
      const { data } = await supabase.from('choferes_conductores').select('id, activo').eq('personal_id', p.id).maybeSingle();
      if (!data) {
        await supabase.from('choferes_conductores').insert({
          personal_id: p.id,
          tarifa_viaje_usd: 0,
          created_by: actorEmail ?? null,
          observaciones: 'Expediente creado automáticamente desde RRHH por cargo de chofer/conductor.',
          activo: p.activo,
        });
      } else if (data.activo !== p.activo) {
        await supabase.from('choferes_conductores').update({ activo: p.activo }).eq('id', data.id);
      }
    }
  } catch {
    // Si la tabla no está creada aún o falla la red, no bloquea el flujo de RRHH.
  }
}

/** Lo que hace falta para poder mover un sueldo. */
export interface CambioSueldoOpts {
  motivo?: string | null;
  tipo?: TipoCambioSueldo | null;
  /** Desde cuándo rige el nuevo sueldo. Por defecto, hoy. */
  vigenteDesde?: string | null;
  actor?: string | null;
  actorName?: string | null;
  /** Cambio de cargo (04-11-2026): fecha y motivo, obligatorios si el cargo cambió. */
  motivoCargo?: string | null;
  fechaCargo?: string | null;
}

/**
 * Edita la ficha. Si además cambió el sueldo, lo mueve por la puerta que exige
 * el motivo, en dos pasos deliberados:
 *
 * 1º el sueldo, porque ahí está la regla que puede rechazar el guardado;
 * 2º el resto de la ficha.
 *
 * Si el sueldo se rechaza (sin motivo, sin permiso), no se toca nada más: no
 * queda una ficha a medias. El paso del sueldo es atómico en la base — el
 * renglón del historial y el nuevo sueldo entran o no entran juntos.
 */
export async function actualizarPersonal(
  id: string,
  patch: PersonalInput,
  cambio: CambioSueldoOpts = {},
): Promise<Personal> {
  if (!patch.nombre.trim()) throw new Error('Indicá el nombre.');
  // Al editar se excluye la propia ficha: cambiar el cargo no puede chocar consigo misma.
  await verificarCedulaLibre(patch.cedula, id);

  // El sueldo anterior se lee de la BASE, no de la pantalla: si otro lo movió
  // mientras esta ficha estaba abierta, el historial tiene que decir la verdad.
  const { data: actual, error: errLeer } = await supabase
    .from(TABLE).select('sueldo_base, cargo, departamento, datos_pago').eq('id', id).maybeSingle();
  if (errLeer) throw errLeer;
  const anterior = Number(actual?.sueldo_base) || 0;
  // El cargo tampoco cambia en silencio (04-11-2026): con su fecha y su motivo, al histórico.
  const cargoAntes = (actual as { cargo?: string | null } | null)?.cargo ?? null;
  const depAntes = (actual as { departamento?: string | null } | null)?.departamento ?? null;
  const cambiaCargo = huboCambioCargo(cargoAntes, patch.cargo);
  if (cambiaCargo) {
    const falla = errorCambioCargo({ cargoNuevo: patch.cargo, fecha: cambio.fechaCargo, motivo: cambio.motivoCargo, hoy: new Date().toISOString().slice(0, 10) });
    if (falla) throw new Error(falla);
  }
  const nuevo = aCentavos(patch.sueldo_base);

  if (huboCambioSueldo(anterior, nuevo)) {
    const falla = validarCambioSueldo({ anterior, nuevo, motivo: cambio.motivo, vigenteDesde: cambio.vigenteDesde });
    if (falla) throw new Error(falla);
    await cambiarSueldo(id, nuevo, cambio);
  }

  const datosPagoActualizado =
    patch.ficha_bancaria === undefined
      ? undefined
      : (combinarDatosPagoConFichaBancaria(
          (actual as { datos_pago?: unknown } | null)?.datos_pago,
          patch.ficha_bancaria,
          {
            nombreCompleto: `${patch.nombre} ${patch.apellido ?? ''}`.trim(),
            cedula: patch.cedula,
          },
        ) ?? null);

  const { data, error } = await supabase
    .from(TABLE)
    .update({
      ...payload(patch),
      ...(datosPagoActualizado !== undefined ? { datos_pago: datosPagoActualizado } : {}),
    })
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw errorCedulaRepetida(error, patch.cedula);
  const persona = data as Personal;
  if (cambiaCargo) {
    await registrarCambioCargo({
      personal_id: id, cargo_anterior: cargoAntes, cargo_nuevo: (patch.cargo ?? '').trim(),
      departamento_anterior: depAntes, departamento_nuevo: patch.departamento?.trim() || null,
      fecha: cambio.fechaCargo!, motivo: cambio.motivoCargo!.trim(), origen: 'ficha',
      actor: cambio.actor ?? null, actor_name: cambio.actorName ?? null,
    });
  }
  void sincronizarConductorDesdePersonal(persona, cambio.actor ?? undefined);
  return persona;
}

/* ── Histórico de cambios de cargo (04-11-2026) ── */

/** Los cambios de cargo de una persona, o de todo el personal; del más nuevo al más viejo. */
export async function listCambiosCargo(personalId?: string): Promise<CambioCargo[]> {
  const filas = await todasLasFilas<CambioCargo>((d, h) => {
    let q = supabase.from('rrhh_cambios_cargo').select('*');
    if (personalId) q = q.eq('personal_id', personalId);
    return q.order('fecha', { ascending: false }).order('created_at', { ascending: false }).range(d, h);
  });
  return ordenarCambiosCargo(filas);
}

/**
 * Cambia el cargo de una persona (04-11-2026, como en GT: «🧭 Cambiar cargo»): actualiza
 * la ficha y anota el cambio con su fecha y motivo. El cargo anterior se lee de la BASE.
 */
export async function cambiarCargoPersona(d: {
  personalId: string; cargoNuevo: string; departamentoNuevo?: string | null; fecha: string; motivo: string;
  nota?: string | null; actor: string | null; actorName: string | null;
}): Promise<CambioCargo> {
  const { data: actual, error: e1 } = await supabase.from(TABLE).select('cargo, departamento').eq('id', d.personalId).maybeSingle();
  if (e1) throw e1;
  const cargoAntes = (actual as { cargo?: string | null } | null)?.cargo ?? null;
  const depAntes = (actual as { departamento?: string | null } | null)?.departamento ?? null;
  const cargoNuevo = d.cargoNuevo.trim().toUpperCase();
  const depNuevo = d.departamentoNuevo?.trim() ? d.departamentoNuevo.trim().toUpperCase() : depAntes;
  const falla = errorCambioCargo({ cargoNuevo, fecha: d.fecha, motivo: d.motivo, hoy: new Date().toISOString().slice(0, 10) });
  if (falla) throw new Error(falla);
  if (!huboCambioCargo(cargoAntes, cargoNuevo) && (depNuevo ?? '') === (depAntes ?? '')) throw new Error('El cargo nuevo es el mismo que tiene hoy.');
  const { data: upd, error: e2 } = await supabase.from(TABLE).update({ cargo: cargoNuevo, departamento: depNuevo }).eq('id', d.personalId).select('id');
  if (e2) throw e2;
  if (!upd?.length) throw new Error('No se pudo cambiar el cargo: no tienes permiso de escritura en RRHH.');
  return registrarCambioCargo({
    personal_id: d.personalId, cargo_anterior: cargoAntes, cargo_nuevo: cargoNuevo, departamento_anterior: depAntes, departamento_nuevo: depNuevo,
    fecha: d.fecha, motivo: d.motivo.trim(), nota: d.nota?.trim() || null, origen: 'ficha', actor: d.actor, actor_name: d.actorName,
  });
}

/** Borra un renglón del histórico (no cambia el cargo de hoy). */
export async function borrarCambioCargo(id: string): Promise<void> {
  const { error } = await supabase.from('rrhh_cambios_cargo').delete().eq('id', id);
  if (error) throw error;
}

/** Anota un cambio de cargo (desde la ficha o cargado a mano como histórico). */
export async function registrarCambioCargo(c: Omit<CambioCargo, 'id' | 'created_at'>): Promise<CambioCargo> {
  const { data, error } = await supabase.from('rrhh_cambios_cargo').insert(c).select('*').single();
  if (error) throw new Error(`El cargo se guardó, pero no se pudo anotar en el histórico: ${error.message}`);
  return data as CambioCargo;
}

/**
 * Mueve el sueldo de una persona. Es la ÚNICA forma: un `update` directo de
 * `sueldo_base` lo rechaza la base, justamente para que no exista un cambio
 * de sueldo sin su motivo y sin su renglón en el historial.
 */
export async function cambiarSueldo(id: string, sueldoNuevo: number, cambio: CambioSueldoOpts): Promise<Personal> {
  const { data, error } = await supabase.rpc('cambiar_sueldo_personal', {
    p_personal_id: id,
    p_sueldo_nuevo: aCentavos(sueldoNuevo),
    p_motivo: (cambio.motivo ?? '').trim(),
    p_tipo: cambio.tipo ?? null,
    p_vigente_desde: cambio.vigenteDesde || null,
    p_actor: cambio.actor ?? null,
    p_actor_name: cambio.actorName ?? null,
  });
  if (error) throw new Error(error.message || 'No se pudo cambiar el sueldo.');
  return data as Personal;
}

/* ───────── Historial de sueldos ───────── */

export interface SueldoHistoricoOpts {
  sueldoAnterior: number;
  sueldoNuevo: number;
  vigenteDesde: string;
  motivo: string;
  actor?: string | null;
  actorName?: string | null;
  /** Es el sueldo de hoy con su fecha real: corrige la carga inicial en vez de duplicarla. */
  esSueldoActual?: boolean;
}

/**
 * Carga un sueldo VIEJO al historial (el Excel de antes del sistema), sin
 * tocar el sueldo actual de la ficha. La base exige que rija antes del último
 * cambio real y nunca a futuro; el renglón queda tipo «historico». El renglón
 * del sueldo actual con su fecha real corrige la carga inicial (la semilla).
 */
export async function registrarSueldoHistorico(personalId: string, o: SueldoHistoricoOpts): Promise<CambioSueldoRegistro> {
  const { data, error } = await supabase.rpc('registrar_sueldo_historico', {
    p_personal_id: personalId,
    p_sueldo_anterior: aCentavos(o.sueldoAnterior),
    p_sueldo_nuevo: aCentavos(o.sueldoNuevo),
    p_vigente_desde: o.vigenteDesde,
    p_motivo: o.motivo.trim(),
    p_actor: o.actor ?? null,
    p_actor_name: o.actorName ?? null,
    p_es_sueldo_actual: !!o.esSueldoActual,
  });
  if (error) throw new Error(error.message || 'No se pudo cargar el sueldo histórico.');
  return aCambio(data as Record<string, unknown>);
}

/** La carga del Excel, todo o nada. Devuelve cuántos renglones entraron. */
export async function cargarSueldosHistoricos(filas: Array<{
  fila: number; personalId: string; fecha: string; sueldo: number; motivo: string; nota?: string | null;
}>, actor?: string | null, actorName?: string | null): Promise<number> {
  const { data, error } = await supabase.rpc('cargar_sueldos_historicos', {
    p_filas: filas.map((f) => ({
      fila: f.fila, personal_id: f.personalId, fecha: f.fecha,
      sueldo: aCentavos(f.sueldo), motivo: f.motivo, nota: f.nota?.trim() || null,
    })),
    p_actor: actor ?? null,
    p_actor_name: actorName ?? null,
  });
  if (error) throw new Error(error.message || 'No se pudo cargar el Excel.');
  return Number(data) || 0;
}

/** Quita un renglón «historico» mal cargado. Solo administradores; los demás tipos no se borran nunca. */
export async function eliminarSueldoHistorico(id: string): Promise<void> {
  const { error } = await supabase.rpc('eliminar_sueldo_historico', { p_id: id });
  if (error) throw new Error(error.message || 'No se pudo quitar el renglón.');
}

export interface CambioSueldoRegistro {
  id: string;
  personalId: string;
  sueldoAnterior: number;
  sueldoNuevo: number;
  vigenteDesde: string;
  motivo: string;
  tipo: TipoCambioSueldo | null;
  actor: string | null;
  actorName: string | null;
  createdAt: string;
}

function aCambio(r: Record<string, unknown>): CambioSueldoRegistro {
  return {
    id: String(r.id),
    personalId: String(r.personal_id),
    sueldoAnterior: Number(r.sueldo_anterior) || 0,
    sueldoNuevo: Number(r.sueldo_nuevo) || 0,
    vigenteDesde: String(r.vigente_desde ?? '').slice(0, 10),
    motivo: String(r.motivo ?? ''),
    tipo: (r.tipo as TipoCambioSueldo) ?? null,
    actor: (r.actor as string) ?? null,
    actorName: (r.actor_name as string) ?? null,
    createdAt: String(r.created_at ?? ''),
  };
}

/** El historial de una persona, del cambio más nuevo al más viejo. */
export async function listHistorialSueldo(personalId: string): Promise<CambioSueldoRegistro[]> {
  const { data, error } = await supabase.from(TABLA_SUELDOS).select('*')
    .eq('personal_id', personalId)
    .order('vigente_desde', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) => aCambio(r as Record<string, unknown>));
}

/** Todos los cambios de sueldo, para ver el movimiento de la nómina completa. */
export async function listCambiosSueldo(desde?: string, hasta?: string): Promise<CambioSueldoRegistro[]> {
  const filas = await todasLasFilas<Record<string, unknown>>((d, h) => {
    let q = supabase.from(TABLA_SUELDOS).select('*')
      .order('vigente_desde', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(d, h);
    if (desde) q = q.gte('vigente_desde', desde);
    if (hasta) q = q.lte('vigente_desde', hasta);
    return q;
  });
  return filas.map((r) => aCambio(r));
}

/** Activa o desactiva (no borra: conserva el histórico de pagos). */
export async function setPersonalActivo(id: string, activo: boolean): Promise<void> {
  const { error } = await supabase.from(TABLE).update({ activo }).eq('id', id);
  if (error) throw error;
  try {
    await supabase.from('choferes_conductores').update({ activo }).eq('personal_id', id);
  } catch {
    /* si no existe la tabla o no es conductor, no bloquea */
  }
}

/**
 * Elimina definitivamente una persona del personal.
 *
 * Antes de borrar se mira si es conductor con historia en Choferes (viajes, viáticos o
 * pagos): esas tablas protegen al conductor (ON DELETE RESTRICT) y el borrado fallaba con
 * un «No se pudo eliminar» sin decir por qué. Acá se explica y se sugiere la baja (⏸),
 * que conserva el histórico. El error de la base, cuando lo hay, se muestra tal cual
 * (PostgREST no devuelve un `Error`, así que el toast perdía el mensaje).
 */
export async function eliminarPersonal(id: string): Promise<void> {
  const { data: cond } = await supabase.from('choferes_conductores').select('id').eq('personal_id', id);
  const conductorIds = ((cond ?? []) as { id: string }[]).map((c) => c.id);
  if (conductorIds.length) {
    const [viajes, viaticos, pagos] = await Promise.all([
      supabase.from('choferes_viajes').select('id', { count: 'exact', head: true }).in('chofer_id', conductorIds),
      supabase.from('choferes_viaticos').select('id', { count: 'exact', head: true }).in('chofer_id', conductorIds),
      supabase.from('choferes_pagos').select('id', { count: 'exact', head: true }).in('chofer_id', conductorIds),
    ]);
    const partes = [
      viajes.count ? `${viajes.count} viaje(s)` : '',
      viaticos.count ? `${viaticos.count} viático(s)` : '',
      pagos.count ? `${pagos.count} pago(s)` : '',
    ].filter(Boolean);
    if (partes.length) {
      throw new Error(`No se puede borrar: es conductor con ${partes.join(', ')} registrados en Choferes. Dale de baja (⏸) para conservar ese histórico.`);
    }
  }
  const { data, error } = await supabase.from(TABLE).delete().eq('id', id).select('id');
  if (error) throw new Error(error.message || 'No se pudo eliminar');
  if (!data || data.length === 0) throw new Error('No se pudo eliminar: sin permiso o ya no existía.');
}
