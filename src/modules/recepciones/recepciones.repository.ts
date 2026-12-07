/* ============================================================
   MGG · RECEPCIONES (paso intermedio acopio → inventario)
   Al cerrar la caja de un centro/aliado de acopio, el SALDO EN KG de
   casiterita NO entra directo al inventario: se crea una RECEPCIÓN
   (peso + procedencia). El laboratorio carga aparte sus análisis
   (RECEPCIÓN GLOBAL LABORATORIO) por mineral configurable.
   ============================================================ */
import type { FechaResumenOrigen } from './fechaRecepcion';
import { numeroRecepcionParaResumen } from './numeroRecepcion';
import { supabase } from '@/shared/lib/supabase';
import { registrarMovimiento } from '@/modules/inventario/movimientos.repository';
import { createProducto, findBySku } from '@/modules/inventario/inventario.repository';
import type { AccionActividadRecepcion } from './reporteDiarioRecepciones';

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
/** Redondeo a 2 decimales, half-up (el 3.º decimal ≥ 5 sube). Se aplica en Totales. */
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const fmtKgAct = (v: unknown) => `${num(v).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kg`;

export interface ActorActividadOpt {
  actor?: string | null;
  actorName?: string | null;
}

async function resolverActorLog(opt?: ActorActividadOpt): Promise<{ actor: string | null; actorName: string | null }> {
  const actorDirecto = opt?.actor?.trim() || null;
  const nombreDirecto = opt?.actorName?.trim() || null;
  if (actorDirecto) return { actor: actorDirecto, actorName: nombreDirecto };
  try {
    const { data } = await supabase.auth.getUser();
    const u = data?.user;
    if (!u) return { actor: null, actorName: nombreDirecto };
    const metaNombre =
      (u.user_metadata && typeof u.user_metadata === 'object' && 'nombre' in u.user_metadata
        ? String((u.user_metadata as { nombre?: unknown }).nombre ?? '').trim()
        : '') || null;
    return { actor: u.email ?? u.id, actorName: nombreDirecto || metaNombre };
  } catch {
    return { actor: null, actorName: nombreDirecto };
  }
}

async function resolverNombreGrupoLog(grupoId?: string | null, grupoNombre?: string | null): Promise<string | null> {
  if (grupoNombre?.trim()) return grupoNombre.trim();
  if (!grupoId) return null;
  try {
    const { data } = await supabase.from('recepcion_grupos').select('nombre').eq('id', grupoId).maybeSingle();
    return (data as { nombre?: string | null } | null)?.nombre?.trim() || null;
  } catch {
    return null;
  }
}

async function leerPrevioLog<T>(tabla: string, id: string, cols = '*'): Promise<T | null> {
  try {
    const { data } = await supabase.from(tabla).select(cols).eq('id', id).maybeSingle();
    return (data as T | null) ?? null;
  } catch {
    return null;
  }
}

/** Bitácora puntual best-effort: nunca bloquea ni falla la operación principal si la tabla aún no existe. */
async function registrarActividadRecepcion(
  entry: {
    tabla: string;
    registroId?: string | null;
    grupoId?: string | null;
    grupoNombre?: string | null;
    accion: AccionActividadRecepcion;
    seccion: string;
    resumen: string;
    detalle?: string | null;
  },
  opt?: ActorActividadOpt,
): Promise<void> {
  try {
    const [who, nomGrupo] = await Promise.all([
      resolverActorLog(opt),
      resolverNombreGrupoLog(entry.grupoId, entry.grupoNombre),
    ]);
    await supabase.from('recepcion_actividad_log').insert({
      tabla: entry.tabla,
      registro_id: entry.registroId ?? null,
      grupo_id: entry.grupoId ?? null,
      grupo_nombre: nomGrupo,
      accion: entry.accion,
      seccion: entry.seccion,
      resumen: entry.resumen,
      detalle: entry.detalle?.trim() || null,
      actor: who.actor,
      actor_name: who.actorName,
    });
  } catch {
    /* best-effort */
  }
}

/* ───────────── Grupos (tarjetas de recepción) ─────────────
   La vista es por tarjeta (como Combustible). Hay una GENERAL y se pueden añadir más;
   todas las tablas de datos llevan grupo_id. Los minerales (columnas del laboratorio)
   son compartidos por todas las tarjetas. */
export interface RecepcionGrupo {
  id: string;
  nombre: string;
  orden: number;
  es_general: boolean;
  nota?: string | null;
  actor?: string | null;
  actor_name?: string | null;
  created_at: string;
  updated_at?: string | null;
}

export async function listGrupos(): Promise<RecepcionGrupo[]> {
  const { data, error } = await supabase.from('recepcion_grupos').select('*').order('es_general', { ascending: false }).order('orden', { ascending: true }).order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []) as RecepcionGrupo[];
}

/** Id del grupo GENERAL (lo crea si por algún motivo no existe). */
export async function grupoGeneralId(): Promise<string> {
  const { data } = await supabase.from('recepcion_grupos').select('id').eq('es_general', true).order('created_at', { ascending: true }).limit(1).maybeSingle();
  if (data?.id) return String((data as { id: string }).id);
  const { data: nuevo, error } = await supabase.from('recepcion_grupos').insert({ nombre: 'RECEPCIÓN GENERAL', orden: 0, es_general: true }).select('id').single();
  if (error) throw error;
  return String((nuevo as { id: string }).id);
}

export async function crearGrupo(nombre: string, actor: string, actorName?: string | null): Promise<RecepcionGrupo> {
  const n = nombre.trim();
  if (!n) throw new Error('Indicá el nombre de la recepción.');
  const { data: last } = await supabase.from('recepcion_grupos').select('orden').order('orden', { ascending: false }).limit(1).maybeSingle();
  const orden = (num((last as { orden?: number } | null)?.orden) || 0) + 1;
  const { data, error } = await supabase.from('recepcion_grupos').insert({ nombre: n, orden, es_general: false, actor, actor_name: actorName ?? null }).select('*').single();
  if (error) throw error;
  const created = data as RecepcionGrupo;
  await registrarActividadRecepcion(
    { tabla: 'recepcion_grupos', registroId: created.id, grupoId: created.id, grupoNombre: created.nombre, accion: 'creo', seccion: 'Centros', resumen: `Centro «${created.nombre}»` },
    { actor, actorName },
  );
  return created;
}

export async function actualizarGrupo(id: string, patch: { nombre?: string; nota?: string | null }, opt?: ActorActividadOpt): Promise<void> {
  const previo = await leerPrevioLog<{ nombre?: string; nota?: string | null }>('recepcion_grupos', id, 'nombre,nota');
  const p: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.nombre !== undefined) { const n = patch.nombre.trim(); if (!n) throw new Error('El nombre no puede estar vacío.'); p.nombre = n; }
  if (patch.nota !== undefined) p.nota = patch.nota?.trim() || null;
  const { error } = await supabase.from('recepcion_grupos').update(p).eq('id', id);
  if (error) throw error;
  const cambios: string[] = [];
  if (patch.nombre !== undefined && previo?.nombre && previo.nombre !== p.nombre) cambios.push(`Nombre: ${previo.nombre} → ${String(p.nombre)}`);
  if (patch.nota !== undefined && (previo?.nota ?? null) !== (p.nota ?? null)) cambios.push(`Nota: ${previo?.nota || '—'} → ${String(p.nota ?? '—')}`);
  await registrarActividadRecepcion(
    { tabla: 'recepcion_grupos', registroId: id, grupoId: id, grupoNombre: String(p.nombre ?? previo?.nombre ?? ''), accion: 'modifico', seccion: 'Centros', resumen: `Centro «${String(p.nombre ?? previo?.nombre ?? id)}»`, detalle: cambios.join(' · ') || null },
    opt,
  );
}

/** Borra una tarjeta de recepción (y todos sus datos por cascada). No se puede borrar la GENERAL. */
export async function eliminarGrupo(id: string, opt?: ActorActividadOpt): Promise<void> {
  const { data } = await supabase.from('recepcion_grupos').select('nombre,es_general').eq('id', id).maybeSingle();
  const prev = data as { nombre?: string; es_general?: boolean } | null;
  if (prev?.es_general) throw new Error('No se puede borrar la RECEPCIÓN GENERAL.');
  const { error } = await supabase.from('recepcion_grupos').delete().eq('id', id);
  if (error) throw error;
  await registrarActividadRecepcion(
    { tabla: 'recepcion_grupos', registroId: id, grupoId: id, grupoNombre: prev?.nombre ?? null, accion: 'elimino', seccion: 'Centros', resumen: `Centro «${prev?.nombre ?? id}»` },
    opt,
  );
}

/* ───────────── Resumen General (SOLO LECTURA: todas las recepciones) ─────────────
   La tarjeta RECEPCIÓN GENERAL no se edita: muestra un resumen por centro de TODAS
   las recepciones (todas las tarjetas locales) y, vía puente inter-sistema, las del
   OTRO sistema (Golden Touch) en solo lectura. */
export interface ResumenCentro {
  id: string;
  nombre: string;
  numeroRecepcion?: number | null;
  nRecepciones: number;
  totalKg: number;      // Σ peso_kg de las recepciones del centro
  netoHumedo: number;   // Σ total_neto_humedo de los pesajes
  netoSeco: number;     // Σ total_neto_seco de los pesajes (lo que entra al inventario)
}

/** Una recepción individual, con el nombre de su centro, para el listado consolidado. */
export interface RecepcionFila {
  id: string;
  centroId?: string;
  item: number;
  fecha: string;
  peso_kg: number;
  procedencia: string;
  centro: string;
  nota: string;   // identificación / tipo de embalaje (para el reporte por centro)
}

export interface ResumenGeneralData {
  centros: ResumenCentro[];
  recepciones: RecepcionFila[];
  numeroRecepcion: number | null;
}

const COLUMNAS_NUMERO_RECEPCION = 'numero, created_at, updated_at';

export async function leerNumeroRecepcionActivo(): Promise<number | null> {
  const [conciliaciones, totales] = await Promise.all([
    supabase.from('recepcion_conciliaciones').select(COLUMNAS_NUMERO_RECEPCION),
    supabase.from('recepcion_totales').select(COLUMNAS_NUMERO_RECEPCION),
  ]);
  if (conciliaciones.error) throw conciliaciones.error;
  if (totales.error) throw totales.error;
  return numeroRecepcionParaResumen(conciliaciones.data ?? [], totales.data ?? []);
}

/** Resumen local de la tarjeta RECEPCIÓN GENERAL: agrega por centro (tarjeta NO general)
 *  el total recibido (Kg) y los netos de pesaje, y devuelve además TODAS las recepciones
 *  individuales (para el listado consolidado). Solo lectura. */
export async function resumenGeneralLocal(): Promise<ResumenGeneralData> {
  const [gRes, rRes, pRes, numeroRecepcion] = await Promise.all([
    supabase.from('recepcion_grupos').select('id, nombre, es_general'),
    supabase.from('recepciones').select('grupo_id, item, fecha, peso_kg, procedencia, nota').order('fecha', { ascending: false }),
    supabase.from('recepcion_pesajes').select('grupo_id, total_neto_humedo, total_neto_seco'),
    leerNumeroRecepcionActivo(),
  ]);
  if (gRes.error) throw gRes.error;
  if (rRes.error) throw rRes.error;
  if (pRes.error) throw pRes.error;
  const nombreDe = new Map<string, string>();
  const byId = new Map<string, ResumenCentro>();
  for (const g of (gRes.data ?? []) as Array<{ id: string; nombre: string; es_general: boolean }>) {
    if (g.es_general) continue;
    nombreDe.set(g.id, g.nombre);
    byId.set(g.id, { id: g.id, nombre: g.nombre, nRecepciones: 0, totalKg: 0, netoHumedo: 0, netoSeco: 0 });
  }
  const recepciones: RecepcionFila[] = [];
  for (const r of (rRes.data ?? []) as Array<{ grupo_id: string; item: number; fecha: string; peso_kg: number; procedencia: string; nota: string | null }>) {
    const c = byId.get(r.grupo_id);
    if (!c) continue;   // recepciones de la tarjeta general (no debería haber) se ignoran
    c.nRecepciones += 1; c.totalKg += num(r.peso_kg);
    recepciones.push({ id: `${r.grupo_id}-${r.item}`, centroId: r.grupo_id, item: num(r.item), fecha: r.fecha, peso_kg: num(r.peso_kg), procedencia: r.procedencia ?? '', centro: nombreDe.get(r.grupo_id) ?? '—', nota: r.nota ?? '' });
  }
  for (const p of (pRes.data ?? []) as Array<{ grupo_id: string; total_neto_humedo: number | null; total_neto_seco: number | null }>) {
    const c = byId.get(p.grupo_id); if (c) { c.netoHumedo += num(p.total_neto_humedo); c.netoSeco += num(p.total_neto_seco); }
  }
  const centros = [...byId.values()]
    .map((c) => ({
      ...c, totalKg: round2(c.totalKg), netoHumedo: round2(c.netoHumedo), netoSeco: round2(c.netoSeco),
      numeroRecepcion,
    }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  return { centros, recepciones, numeroRecepcion };
}

export interface ResumenExterno {
  sistema: string;
  label: string;
  grupos: ResumenCentro[];
  recepciones: RecepcionFila[];
  at: string;
}

/** Trae, vía Edge Function `recepciones-externas`, el resumen de recepciones de OTRO
 *  sistema puente (Golden Touch) en SOLO LECTURA. Las credenciales del otro sistema
 *  viven como secretos del servidor (GT_URL / GT_SERVICE_KEY); nunca llegan al navegador. */
export async function fetchRecepcionesExternas(sistema = 'golden-touch'): Promise<ResumenExterno> {
  const { data, error } = await supabase.functions.invoke('recepciones-externas', { body: { sistema } });
  if (error) throw new Error(error.message ?? 'No se pudo leer el sistema externo.');
  const d = data as { grupos?: ResumenCentro[]; recepciones?: RecepcionFila[]; label?: string; error?: string; at?: string } | null;
  if (!d || d.error) throw new Error(d?.error || 'Respuesta inválida del sistema externo.');
  return {
    sistema,
    label: d.label ?? sistema,
    grupos: (d.grupos ?? []).map((g) => ({
      id: String(g.id), nombre: String(g.nombre),
      numeroRecepcion: num(g.numeroRecepcion) || null,
      nRecepciones: num(g.nRecepciones), totalKg: round2(num(g.totalKg)),
      netoHumedo: round2(num(g.netoHumedo)), netoSeco: round2(num(g.netoSeco)),
    })),
    recepciones: (d.recepciones ?? []).map((r) => ({
      id: String(r.id), item: num(r.item), fecha: String(r.fecha),
      peso_kg: round2(num(r.peso_kg)), procedencia: String(r.procedencia ?? ''), centro: String(r.centro ?? '—'),
      nota: String((r as RecepcionFila).nota ?? ''),
    })),
    at: d.at ?? new Date().toISOString(),
  };
}

/* ───────────── Alias LOCAL de centros de un sistema EXTERNO (puente) ─────────────
   Renombrar SOLO para mostrar (Resumen General + reporte) un centro que llega del
   otro sistema, sin tocar el sistema de origen (solo lectura). Clave: (sistema,
   nombre_original). Guardado en Supabase con realtime → multiusuario. */

/** Devuelve el mapa { nombre_original → alias } de un sistema externo. */
export async function getAliasExternos(sistema = 'golden-touch'): Promise<Record<string, string>> {
  const { data, error } = await supabase
    .from('recepciones_centro_alias')
    .select('nombre_original, alias')
    .eq('sistema', sistema);
  if (error) throw error;
  const m: Record<string, string> = {};
  for (const r of (data ?? []) as Array<{ nombre_original: string; alias: string }>) m[r.nombre_original] = r.alias;
  return m;
}

/** Define (o borra, si `alias` queda vacío) el alias local de un centro externo. */
export async function setAliasExterno(
  sistema: string, nombreOriginal: string, alias: string, actor?: string, actorName?: string | null,
): Promise<void> {
  const a = (alias ?? '').trim();
  const orig = (nombreOriginal ?? '').trim();
  if (!orig) throw new Error('Falta el centro a renombrar.');
  if (!a) {
    // Vaciar = quitar el alias (vuelve a mostrarse el nombre original del sistema externo).
    const { error } = await supabase.from('recepciones_centro_alias').delete().eq('sistema', sistema).eq('nombre_original', orig);
    if (error) throw error;
    await registrarActividadRecepcion(
      { tabla: 'recepciones_centro_alias', grupoNombre: 'RECEPCIÓN GENERAL', accion: 'elimino', seccion: 'Alias externo', resumen: `${orig} → (nombre original)` },
      { actor, actorName },
    );
    return;
  }
  const { error } = await supabase.from('recepciones_centro_alias').upsert(
    { sistema, nombre_original: orig, alias: a, actor: actor ?? null, actor_name: actorName ?? null, updated_at: new Date().toISOString() },
    { onConflict: 'sistema,nombre_original' },
  );
  if (error) throw error;
  await registrarActividadRecepcion(
    { tabla: 'recepciones_centro_alias', grupoNombre: 'RECEPCIÓN GENERAL', accion: 'modifico', seccion: 'Alias externo', resumen: `${orig} → ${a}` },
    { actor, actorName },
  );
}

/* ───────────── "Guardar recepción": histórico de snapshots del RESUMEN GENERAL ─────────────
   Congela, en un instante, el resumen por centro de TODAS las recepciones (MGG local +
   sistema externo puente) para consultarlo/descargarlo luego, aun si el sistema externo
   (Golden Touch) ya cerró/limpió su recepción. Solo se GUARDA (no se edita). */
export interface ResumenSnapshotDatos {
  numeroRecepcion?: number | null;
  local: ResumenCentro[];             // centros MGG (con nRecepciones/totales)
  externoLabel: string | null;        // etiqueta del sistema externo (ej. Golden Touch)
  externoGrupos: ResumenCentro[];     // centros del externo (alias YA aplicado)
  externoAt: string | null;           // instante del dato externo traído
  recepciones: Array<RecepcionFila & { origen?: string }>;  // historial consolidado congelado
}
export interface ResumenSnapshot {
  id: string;
  numero: number;
  fecha: string;
  datos: ResumenSnapshotDatos;
  total_kg: number | null;
  total_seco: number | null;
  n_centros: number | null;
  n_recepciones: number | null;
  nota?: string | null;
  actor?: string | null;
  actor_name?: string | null;
  created_at: string;
}

export async function listResumenSnapshots(): Promise<ResumenSnapshot[]> {
  const { data, error } = await supabase.from('recepcion_resumen_snapshots').select('*').order('numero', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) => ({ ...(r as ResumenSnapshot), datos: ((r as ResumenSnapshot).datos ?? {}) as ResumenSnapshotDatos }));
}

/** Siguiente número de snapshot (global): último + 1. */
export async function nextNumeroResumenSnapshot(): Promise<number> {
  const { data } = await supabase.from('recepcion_resumen_snapshots').select('numero').order('numero', { ascending: false }).limit(1).maybeSingle();
  return (num((data as { numero?: number } | null)?.numero) || 0) + 1;
}

/** Guarda un snapshot del RESUMEN GENERAL. Denormaliza totales para la lista. */
export async function guardarResumenSnapshot(
  datos: ResumenSnapshotDatos, nota: string | null, actor: string, actorName?: string | null,
): Promise<ResumenSnapshot> {
  const numero = await nextNumeroResumenSnapshot();
  const centros = [...(datos.local ?? []), ...(datos.externoGrupos ?? [])];
  const totalKg = round2(centros.reduce((a, c) => a + num(c.totalKg), 0));
  const totalSeco = round2(centros.reduce((a, c) => a + num(c.netoSeco), 0));
  const nCentros = centros.filter((c) => num(c.nRecepciones) > 0).length;
  const nRecepciones = (datos.recepciones ?? []).length;
  const row = {
    numero, fecha: new Date().toISOString(), datos,
    total_kg: totalKg, total_seco: totalSeco, n_centros: nCentros, n_recepciones: nRecepciones,
    nota: nota?.trim() || null, actor, actor_name: actorName ?? null,
  };
  const { data, error } = await supabase.from('recepcion_resumen_snapshots').insert(row).select('*').single();
  if (error) throw error;
  const created = { ...(data as ResumenSnapshot), datos: ((data as ResumenSnapshot).datos ?? {}) as ResumenSnapshotDatos };
  await registrarActividadRecepcion(
    {
      tabla: 'recepcion_resumen_snapshots',
      registroId: created.id,
      grupoNombre: 'RECEPCIÓN GENERAL',
      accion: 'guardo_copia',
      seccion: 'Recepciones guardadas',
      resumen: `Copia N° ${numero}${datos.numeroRecepcion != null ? ` (Recepción N° ${datos.numeroRecepcion})` : ''} · ${fmtKgAct(totalKg)} · ${nCentros} centros`,
    },
    { actor, actorName },
  );
  return created;
}

export async function eliminarResumenSnapshot(id: string, opt?: ActorActividadOpt): Promise<void> {
  const prev = await leerPrevioLog<{ numero?: number; total_kg?: number | null; datos?: { numeroRecepcion?: number | null } | null }>('recepcion_resumen_snapshots', id, 'numero,total_kg,datos');
  const { error } = await supabase.from('recepcion_resumen_snapshots').delete().eq('id', id);
  if (error) throw error;
  const numRec = prev?.datos?.numeroRecepcion;
  await registrarActividadRecepcion(
    {
      tabla: 'recepcion_resumen_snapshots',
      registroId: id,
      grupoNombre: 'RECEPCIÓN GENERAL',
      accion: 'elimino_copia',
      seccion: 'Recepciones guardadas',
      resumen: `Copia N° ${prev?.numero ?? '—'}${numRec != null ? ` (Recepción N° ${numRec})` : ''}${prev?.total_kg != null ? ` · ${fmtKgAct(prev.total_kg)}` : ''}`,
    },
    opt,
  );
}

/** Tarjeta de un centro de costo: "RECEPCIÓN <CENTRO>". La crea la 1ª vez y la reutiliza luego. */
export async function grupoParaCentro(nombreCentro: string, actor: string, actorName?: string | null): Promise<string> {
  const nombre = `RECEPCIÓN ${(nombreCentro || '').trim().toUpperCase()}`.trim();
  const { data } = await supabase.from('recepcion_grupos').select('id').eq('nombre', nombre).limit(1).maybeSingle();
  if (data?.id) return String((data as { id: string }).id);
  const g = await crearGrupo(nombre, actor, actorName);
  return g.id;
}

/* ───────────── Recepciones (tabla de arriba) ───────────── */
export interface Recepcion {
  id: string;
  item: number;
  fecha: string;
  peso_kg: number;
  tasa?: number | null;   // tasa del cierre (USD/Kg) → precarga el Precio/Tasa en Totales
  procedencia: string;
  centro_nombre?: string | null;
  origen: 'cierre_caja' | 'cierre_aliado' | 'manual';
  ref_caja_id?: string | null;
  ref_aliado_id?: string | null;
  nota?: string | null;
  actor?: string | null;
  actor_name?: string | null;
  created_at: string;
  updated_at?: string | null;
}

export async function listRecepciones(grupoId: string): Promise<Recepcion[]> {
  const { data, error } = await supabase.from('recepciones').select('*').eq('grupo_id', grupoId).order('item', { ascending: true });
  if (error) throw error;
  return (data ?? []) as Recepcion[];
}

/** Siguiente Item (correlativo): mayor item + 1, arranca en 1. Por grupo. */
export async function nextItemRecepcion(grupoId: string): Promise<number> {
  const { data } = await supabase.from('recepciones').select('item').eq('grupo_id', grupoId).order('item', { ascending: false }).limit(1).maybeSingle();
  return (num((data as { item?: number } | null)?.item) || 0) + 1;
}

export interface RecepcionInput {
  item?: number | null;
  fecha?: string | null;
  peso_kg: number;
  tasa?: number | null;
  procedencia: string;
  centro_nombre?: string | null;
  origen?: Recepcion['origen'];
  ref_caja_id?: string | null;
  ref_aliado_id?: string | null;
  nota?: string | null;
  grupo_id: string;
}

export async function crearRecepcion(input: RecepcionInput, actor: string, actorName?: string | null): Promise<Recepcion> {
  const item = input.item != null && Number(input.item) > 0 ? Math.floor(Number(input.item)) : await nextItemRecepcion(input.grupo_id);
  const row = {
    grupo_id: input.grupo_id,
    item,
    fecha: input.fecha || new Date().toISOString(),
    peso_kg: num(input.peso_kg),
    tasa: input.tasa != null && Number.isFinite(Number(input.tasa)) ? Number(input.tasa) : null,
    procedencia: (input.procedencia || '').trim().toUpperCase(),
    centro_nombre: input.centro_nombre?.trim() || null,
    origen: input.origen ?? 'manual',
    ref_caja_id: input.ref_caja_id ?? null,
    ref_aliado_id: input.ref_aliado_id ?? null,
    nota: input.nota?.trim() || null,
    actor, actor_name: actorName ?? null,
  };
  const { data, error } = await supabase.from('recepciones').insert(row).select('*').single();
  if (error) throw error;
  const created = data as Recepcion;
  await registrarActividadRecepcion(
    {
      tabla: 'recepciones',
      registroId: created.id,
      grupoId: input.grupo_id,
      accion: 'creo',
      seccion: 'Recepciones',
      resumen: `Ítem #${created.item} · ${fmtKgAct(created.peso_kg)}${created.procedencia ? ` · ${created.procedencia}` : ''}`,
      detalle: created.nota?.trim() || (created.origen !== 'manual' ? `Origen: ${created.origen}` : null),
    },
    { actor, actorName },
  );
  return created;
}

export async function actualizarRecepcion(id: string, patch: Partial<RecepcionInput>, opt?: ActorActividadOpt): Promise<void> {
  const prev = await leerPrevioLog<Recepcion & { grupo_id?: string | null }>('recepciones', id, 'grupo_id,item,peso_kg,procedencia,fecha,nota');
  const p: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.item !== undefined) p.item = Math.floor(Number(patch.item) || 0);
  if (patch.fecha !== undefined) p.fecha = patch.fecha;
  if (patch.peso_kg !== undefined) p.peso_kg = num(patch.peso_kg);
  if (patch.procedencia !== undefined) p.procedencia = (patch.procedencia || '').trim().toUpperCase();
  if (patch.centro_nombre !== undefined) p.centro_nombre = patch.centro_nombre?.trim() || null;
  if (patch.nota !== undefined) p.nota = patch.nota?.trim() || null;
  const { error } = await supabase.from('recepciones').update(p).eq('id', id);
  if (error) throw error;
  const cambios: string[] = [];
  if (prev && patch.peso_kg !== undefined && num(prev.peso_kg) !== num(p.peso_kg)) {
    cambios.push(`Peso: ${fmtKgAct(prev.peso_kg)} → ${fmtKgAct(p.peso_kg)}`);
  }
  if (prev && patch.procedencia !== undefined && (prev.procedencia || '') !== String(p.procedencia || '')) {
    cambios.push(`Procedencia: ${prev.procedencia || '—'} → ${String(p.procedencia || '—')}`);
  }
  if (prev && patch.item !== undefined && num(prev.item) !== num(p.item)) {
    cambios.push(`Ítem: #${prev.item} → #${String(p.item)}`);
  }
  if (prev && patch.nota !== undefined && (prev.nota ?? null) !== (p.nota ?? null)) {
    cambios.push(`Nota actualizada`);
  }
  const itemFin = patch.item !== undefined ? Math.floor(Number(patch.item) || 0) : prev?.item ?? '—';
  const pesoFin = patch.peso_kg !== undefined ? num(patch.peso_kg) : prev?.peso_kg ?? 0;
  const procFin = patch.procedencia !== undefined ? String(p.procedencia) : prev?.procedencia ?? '';
  await registrarActividadRecepcion(
    {
      tabla: 'recepciones',
      registroId: id,
      grupoId: prev?.grupo_id ?? patch.grupo_id ?? null,
      accion: 'modifico',
      seccion: 'Recepciones',
      resumen: `Ítem #${itemFin} · ${fmtKgAct(pesoFin)}${procFin ? ` · ${procFin}` : ''}`,
      detalle: cambios.join(' · ') || null,
    },
    opt,
  );
}

export async function eliminarRecepcion(id: string, opt?: ActorActividadOpt): Promise<void> {
  const prev = await leerPrevioLog<Recepcion & { grupo_id?: string | null }>('recepciones', id, 'grupo_id,item,peso_kg,procedencia');
  const { error } = await supabase.from('recepciones').delete().eq('id', id);
  if (error) throw error;
  await registrarActividadRecepcion(
    {
      tabla: 'recepciones',
      registroId: id,
      grupoId: prev?.grupo_id ?? null,
      accion: 'elimino',
      seccion: 'Recepciones',
      resumen: prev ? `Ítem #${prev.item} · ${fmtKgAct(prev.peso_kg)}${prev.procedencia ? ` · ${prev.procedencia}` : ''}` : `Recepción ${id}`,
    },
    opt,
  );
}

/* ───────────── Minerales (columnas del laboratorio, configurables) ───────────── */
export interface RecepcionMineral {
  id: string;
  clave: string;
  nombre: string;
  subtitulo?: string | null;
  modo: 'abc' | 'prom';   // abc = A/B/C/Prom · prom = solo Prom (ej. UCV)
  color?: string | null;
  orden: number;
  activo: boolean;
  created_at: string;
}

export async function listMinerales(soloActivos = true): Promise<RecepcionMineral[]> {
  let q = supabase.from('recepcion_minerales').select('*').order('orden', { ascending: true });
  if (soloActivos) q = q.eq('activo', true);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as RecepcionMineral[];
}

export async function crearMineral(input: { nombre: string; subtitulo?: string | null; modo: 'abc' | 'prom'; color?: string | null }): Promise<RecepcionMineral> {
  const nombre = input.nombre.trim();
  if (!nombre) throw new Error('Indicá el nombre del mineral.');
  // clave estable a partir del nombre (única).
  const base = nombre.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'mineral';
  const { data: ex } = await supabase.from('recepcion_minerales').select('clave, orden');
  const claves = new Set((ex ?? []).map((m) => String((m as { clave: string }).clave)));
  let clave = base; let i = 2;
  while (claves.has(clave)) clave = `${base}_${i++}`;
  const orden = ((ex ?? []).reduce((mx, m) => Math.max(mx, num((m as { orden: number }).orden)), 0)) + 1;
  const { data, error } = await supabase.from('recepcion_minerales')
    .insert({ clave, nombre, subtitulo: input.subtitulo?.trim() || null, modo: input.modo, color: input.color || null, orden })
    .select('*').single();
  if (error) throw error;
  return data as RecepcionMineral;
}

export async function actualizarMineral(id: string, patch: { nombre?: string; subtitulo?: string | null; modo?: 'abc' | 'prom'; color?: string | null; orden?: number; activo?: boolean }): Promise<void> {
  const p: Record<string, unknown> = {};
  if (patch.nombre !== undefined) { const n = patch.nombre.trim(); if (!n) throw new Error('El nombre no puede estar vacío.'); p.nombre = n; }
  if (patch.subtitulo !== undefined) p.subtitulo = patch.subtitulo?.trim() || null;
  if (patch.modo !== undefined) p.modo = patch.modo;
  if (patch.color !== undefined) p.color = patch.color || null;
  if (patch.orden !== undefined) p.orden = Math.floor(Number(patch.orden) || 0);
  if (patch.activo !== undefined) p.activo = patch.activo;
  const { error } = await supabase.from('recepcion_minerales').update(p).eq('id', id);
  if (error) throw error;
}

/** Desactiva (o reactiva) un mineral: no se borra para no perder el histórico de análisis. */
export async function setMineralActivo(id: string, activo: boolean): Promise<void> {
  const { error } = await supabase.from('recepcion_minerales').update({ activo }).eq('id', id);
  if (error) throw error;
}

/* ───────────── Catálogo de PROCEDENCIAS (editable / borrable) ───────────── */
export interface RecepcionProcedencia {
  id: string;
  nombre: string;
  color?: string | null;
  orden: number;
  activo: boolean;
  created_at: string;
}
export async function listProcedencias(soloActivas = true): Promise<RecepcionProcedencia[]> {
  let q = supabase.from('recepcion_procedencias').select('*').order('orden', { ascending: true });
  if (soloActivas) q = q.eq('activo', true);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as RecepcionProcedencia[];
}
export async function crearProcedencia(input: { nombre: string; color?: string | null }): Promise<RecepcionProcedencia> {
  const nombre = input.nombre.trim().toUpperCase();
  if (!nombre) throw new Error('Indicá el nombre de la procedencia.');
  const { data: ex } = await supabase.from('recepcion_procedencias').select('nombre, orden');
  if ((ex ?? []).some((p) => String((p as { nombre: string }).nombre).trim().toUpperCase() === nombre)) throw new Error('Ya existe esa procedencia.');
  const orden = ((ex ?? []).reduce((mx, p) => Math.max(mx, num((p as { orden: number }).orden)), 0)) + 1;
  const { data, error } = await supabase.from('recepcion_procedencias')
    .insert({ nombre, color: input.color || null, orden }).select('*').single();
  if (error) throw error;
  return data as RecepcionProcedencia;
}
export async function actualizarProcedencia(id: string, patch: { nombre?: string; color?: string | null; activo?: boolean; orden?: number }): Promise<void> {
  const p: Record<string, unknown> = {};
  if (patch.nombre !== undefined) { const n = patch.nombre.trim().toUpperCase(); if (!n) throw new Error('El nombre no puede estar vacío.'); p.nombre = n; }
  if (patch.color !== undefined) p.color = patch.color || null;
  if (patch.activo !== undefined) p.activo = patch.activo;
  if (patch.orden !== undefined) p.orden = Math.floor(Number(patch.orden) || 0);
  const { error } = await supabase.from('recepcion_procedencias').update(p).eq('id', id);
  if (error) throw error;
}
export async function eliminarProcedencia(id: string): Promise<void> {
  const { error } = await supabase.from('recepcion_procedencias').delete().eq('id', id);
  if (error) throw error;
}

/* ───────────── Análisis de laboratorio (tabla de abajo) ───────────── */
/** Valores por mineral: { a, b, c } (modo abc) o { prom } (modo prom). */
export type ValorMineral = { a?: number | null; b?: number | null; c?: number | null; prom?: number | null };
export interface RecepcionAnalisis {
  id: string;
  n_analisis: number;
  fecha: string;
  valores: Record<string, ValorMineral>;
  numeros?: string | null;
  procedencia?: string | null;
  nota?: string | null;
  actor?: string | null;
  actor_name?: string | null;
  created_at: string;
  updated_at?: string | null;
}

export async function listAnalisis(grupoId: string): Promise<RecepcionAnalisis[]> {
  const { data, error } = await supabase.from('recepcion_analisis').select('*').eq('grupo_id', grupoId).order('n_analisis', { ascending: true });
  if (error) throw error;
  return (data ?? []).map((r) => ({ ...(r as RecepcionAnalisis), valores: ((r as RecepcionAnalisis).valores ?? {}) }));
}

export async function nextNAnalisis(grupoId: string): Promise<number> {
  const { data } = await supabase.from('recepcion_analisis').select('n_analisis').eq('grupo_id', grupoId).order('n_analisis', { ascending: false }).limit(1).maybeSingle();
  return (num((data as { n_analisis?: number } | null)?.n_analisis) || 0) + 1;
}

export async function crearAnalisis(grupoId: string, input: { n_analisis?: number | null; fecha?: string | null; valores?: Record<string, ValorMineral>; numeros?: string | null; procedencia?: string | null; nota?: string | null }, actor: string, actorName?: string | null): Promise<RecepcionAnalisis> {
  const n = input.n_analisis != null && Number(input.n_analisis) > 0 ? Math.floor(Number(input.n_analisis)) : await nextNAnalisis(grupoId);
  const { data, error } = await supabase.from('recepcion_analisis')
    .insert({ grupo_id: grupoId, n_analisis: n, fecha: input.fecha || new Date().toISOString(), valores: input.valores ?? {}, numeros: input.numeros?.trim() || null, procedencia: input.procedencia?.trim().toUpperCase() || null, nota: input.nota?.trim() || null, actor, actor_name: actorName ?? null })
    .select('*').single();
  if (error) throw error;
  const created = data as RecepcionAnalisis;
  await registrarActividadRecepcion(
    {
      tabla: 'recepcion_analisis',
      registroId: created.id,
      grupoId,
      accion: 'creo',
      seccion: 'Laboratorio',
      resumen: `Análisis #${created.n_analisis}${created.procedencia ? ` · ${created.procedencia}` : ''}`,
      detalle: created.numeros ? `#s: ${created.numeros}` : null,
    },
    { actor, actorName },
  );
  return created;
}

export async function actualizarAnalisis(id: string, patch: { n_analisis?: number; fecha?: string; valores?: Record<string, ValorMineral>; numeros?: string | null; procedencia?: string | null; nota?: string | null }, opt?: ActorActividadOpt): Promise<void> {
  const prev = await leerPrevioLog<RecepcionAnalisis & { grupo_id?: string | null }>('recepcion_analisis', id, 'grupo_id,n_analisis,procedencia,numeros');
  const p: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.n_analisis !== undefined) p.n_analisis = Math.floor(Number(patch.n_analisis) || 0);
  if (patch.fecha !== undefined) p.fecha = patch.fecha;
  if (patch.valores !== undefined) p.valores = patch.valores;
  if (patch.numeros !== undefined) p.numeros = patch.numeros?.trim() || null;
  if (patch.procedencia !== undefined) p.procedencia = patch.procedencia?.trim().toUpperCase() || null;
  if (patch.nota !== undefined) p.nota = patch.nota?.trim() || null;
  const { error } = await supabase.from('recepcion_analisis').update(p).eq('id', id);
  if (error) throw error;
  const proc = patch.procedencia !== undefined ? String(p.procedencia ?? '') : prev?.procedencia ?? '';
  await registrarActividadRecepcion(
    {
      tabla: 'recepcion_analisis',
      registroId: id,
      grupoId: prev?.grupo_id ?? null,
      accion: 'modifico',
      seccion: 'Laboratorio',
      resumen: `Análisis #${patch.n_analisis ?? prev?.n_analisis ?? '—'}${proc ? ` · ${proc}` : ''}`,
    },
    opt,
  );
}

export async function eliminarAnalisis(id: string, opt?: ActorActividadOpt): Promise<void> {
  const prev = await leerPrevioLog<RecepcionAnalisis & { grupo_id?: string | null }>('recepcion_analisis', id, 'grupo_id,n_analisis,procedencia');
  const { error } = await supabase.from('recepcion_analisis').delete().eq('id', id);
  if (error) throw error;
  await registrarActividadRecepcion(
    {
      tabla: 'recepcion_analisis',
      registroId: id,
      grupoId: prev?.grupo_id ?? null,
      accion: 'elimino',
      seccion: 'Laboratorio',
      resumen: prev ? `Análisis #${prev.n_analisis}${prev.procedencia ? ` · ${prev.procedencia}` : ''}` : `Análisis ${id}`,
    },
    opt,
  );
}

/* ───────────── Cálculos ───────────── */
/** Promedio de un mineral en una fila: Σ(lecturas presentes) / CANTIDAD de lecturas
 *  presentes (no fijo entre 3): 4 lecturas → ÷4, 6 → ÷6. `prom` devuelve el valor prom. */
export function promMineral(modo: 'abc' | 'prom', v?: ValorMineral | null): number | null {
  if (!v) return null;
  if (modo === 'prom') return v.prom != null && Number.isFinite(Number(v.prom)) ? Number(v.prom) : null;
  const xs = [v.a, v.b, v.c].filter((x) => x != null && Number.isFinite(Number(x))).map(Number);
  if (!xs.length) return null;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

/** Promedio del lote de un mineral = Σ(prom de cada análisis con valor) / cantidad de análisis con valor. */
export function promedioDelLote(modo: 'abc' | 'prom', clave: string, analisis: RecepcionAnalisis[]): number | null {
  const proms = analisis.map((a) => promMineral(modo, a.valores?.[clave])).filter((x): x is number => x != null);
  if (!proms.length) return null;
  return proms.reduce((a, b) => a + b, 0) / proms.length;
}

/* ───────────── Alta de recepción desde el cierre de caja (acopio) ───────────── */
/** La usa el cierre de caja/aliado: crea la recepción con el saldo de Kg de casiterita. */
export async function crearRecepcionDesdeCierre(input: {
  pesoKg: number; tasa?: number | null; procedencia: string; centroNombre?: string | null;
  origen: 'cierre_caja' | 'cierre_aliado'; refCajaId?: string | null; refAliadoId?: string | null;
  gastos?: number | null;   // gastos del aliado/centro que se ARRASTRAN a la tarjeta (pre-llenan Totales)
  actor: string; actorName?: string | null;
}): Promise<Recepcion | null> {
  if (num(input.pesoKg) <= 0) return null;
  // Cada cierre entra a la tarjeta del centro: "RECEPCIÓN <CENTRO>" (se crea la 1ª vez, luego se reutiliza).
  const nombreCentro = input.centroNombre || input.procedencia || 'GENERAL';
  const grupoId = await grupoParaCentro(nombreCentro, input.actor, input.actorName ?? null);
  const rec = await crearRecepcion({
    grupo_id: grupoId,
    peso_kg: num(input.pesoKg), tasa: input.tasa ?? null, procedencia: input.procedencia, centro_nombre: input.centroNombre ?? null,
    origen: input.origen, ref_caja_id: input.refCajaId ?? null, ref_aliado_id: input.refAliadoId ?? null,
  }, input.actor, input.actorName ?? null);
  // Gastos arrastrados: se ACUMULAN en la tarjeta (recepcion_grupos.gastos_acopio) para
  // pre-llenar el campo Gastos de los Totales. Best-effort: no bloquea la recepción.
  const g = num(input.gastos);
  if (g > 0) {
    const { data } = await supabase.from('recepcion_grupos').select('gastos_acopio').eq('id', grupoId).maybeSingle();
    const prev = num((data as { gastos_acopio?: number } | null)?.gastos_acopio);
    await supabase.from('recepcion_grupos').update({ gastos_acopio: round2(prev + g), updated_at: new Date().toISOString() }).eq('id', grupoId);
  }
  return rec;
}

/** Gastos de acopio arrastrados a la tarjeta (Σ gastos de aliados al cerrar la caja
 *  del centro). Los Totales lo usan para pre-llenar el campo Gastos. */
export async function gastosAcopioDeGrupo(grupoId: string): Promise<number> {
  const { data } = await supabase.from('recepcion_grupos').select('gastos_acopio').eq('id', grupoId).maybeSingle();
  return num((data as { gastos_acopio?: number } | null)?.gastos_acopio);
}

/* ───────────── Humedad (dos tablas bajo la grilla de análisis) ─────────────
   El cuerpo son entradas manuales; el pie "Promedio del lote" promedia los % y
   suma la merma. Solo las columnas de humedad se muestran en %. */
export interface HumedadProv {
  id: string;
  orden: number;
  peso_humedo: number | null;   // Peso (Gr) Húmedos
  peso_seco: number | null;     // Peso (Gr) seco
  pct_humedad: number | null;   // % Humedad
  merma_h2o: number | null;     // Merma peso H2O
  actor?: string | null;
  actor_name?: string | null;
  created_at: string;
  updated_at?: string | null;
}
export interface HumedadFinal {
  id: string;
  orden: number;
  procedencia?: string | null;  // procedencia (A, B, …): una fila por procedencia (sync desde pesos)
  peso_kg: number | null;       // Peso (Kg) = neto húmedo de la procedencia
  peso_recogido: number | null; // Peso (Kg) recogido = neto SECO de la procedencia
  merma_h2o: number | null;     // Merma peso H2O (calculada: peso_kg - peso_recogido)
  pct_humedad: number | null;   // % Humedad final
  actor?: string | null;
  actor_name?: string | null;
  created_at: string;
  updated_at?: string | null;
}

/* — Humedad Provisional — */
export async function listHumedadProv(grupoId: string): Promise<HumedadProv[]> {
  const { data, error } = await supabase.from('recepcion_humedad_prov').select('*').eq('grupo_id', grupoId).order('orden', { ascending: true }).order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []) as HumedadProv[];
}
export async function crearHumedadProv(grupoId: string, actor: string, actorName?: string | null): Promise<HumedadProv> {
  const { data: last } = await supabase.from('recepcion_humedad_prov').select('orden').eq('grupo_id', grupoId).order('orden', { ascending: false }).limit(1).maybeSingle();
  const orden = (num((last as { orden?: number } | null)?.orden) || 0) + 1;
  const { data, error } = await supabase.from('recepcion_humedad_prov')
    .insert({ grupo_id: grupoId, orden, actor, actor_name: actorName ?? null }).select('*').single();
  if (error) throw error;
  const created = data as HumedadProv;
  await registrarActividadRecepcion(
    { tabla: 'recepcion_humedad_prov', registroId: created.id, grupoId, accion: 'creo', seccion: 'Humedad prov.', resumen: `Fila #${created.orden}` },
    { actor, actorName },
  );
  return created;
}
export async function actualizarHumedadProv(id: string, patch: Partial<Pick<HumedadProv, 'peso_humedo' | 'peso_seco' | 'pct_humedad' | 'merma_h2o'>>, opt?: ActorActividadOpt): Promise<void> {
  const prev = await leerPrevioLog<HumedadProv & { grupo_id?: string | null }>('recepcion_humedad_prov', id, 'grupo_id,orden,pct_humedad');
  const p: Record<string, unknown> = { updated_at: new Date().toISOString() };
  for (const k of ['peso_humedo', 'peso_seco', 'pct_humedad', 'merma_h2o'] as const) {
    if (patch[k] !== undefined) p[k] = patch[k];
  }
  const { error } = await supabase.from('recepcion_humedad_prov').update(p).eq('id', id);
  if (error) throw error;
  const pct = patch.pct_humedad !== undefined ? patch.pct_humedad : prev?.pct_humedad;
  await registrarActividadRecepcion(
    {
      tabla: 'recepcion_humedad_prov',
      registroId: id,
      grupoId: prev?.grupo_id ?? null,
      accion: 'modifico',
      seccion: 'Humedad prov.',
      resumen: `Fila #${prev?.orden ?? '—'}${pct != null ? ` · ${Number(pct).toLocaleString('es-VE', { maximumFractionDigits: 2 })}%` : ''}`,
    },
    opt,
  );
}
export async function eliminarHumedadProv(id: string, opt?: ActorActividadOpt): Promise<void> {
  const prev = await leerPrevioLog<HumedadProv & { grupo_id?: string | null }>('recepcion_humedad_prov', id, 'grupo_id,orden,pct_humedad');
  const { error } = await supabase.from('recepcion_humedad_prov').delete().eq('id', id);
  if (error) throw error;
  await registrarActividadRecepcion(
    {
      tabla: 'recepcion_humedad_prov',
      registroId: id,
      grupoId: prev?.grupo_id ?? null,
      accion: 'elimino',
      seccion: 'Humedad prov.',
      resumen: `Fila #${prev?.orden ?? '—'}${prev?.pct_humedad != null ? ` · ${Number(prev.pct_humedad).toLocaleString('es-VE', { maximumFractionDigits: 2 })}%` : ''}`,
    },
    opt,
  );
}

/* — Humedad Final — */
export async function listHumedadFinal(grupoId: string): Promise<HumedadFinal[]> {
  const { data, error } = await supabase.from('recepcion_humedad_final').select('*').eq('grupo_id', grupoId).order('orden', { ascending: true }).order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []) as HumedadFinal[];
}
export async function crearHumedadFinal(grupoId: string, actor: string, actorName?: string | null): Promise<HumedadFinal> {
  const { data: last } = await supabase.from('recepcion_humedad_final').select('orden').eq('grupo_id', grupoId).order('orden', { ascending: false }).limit(1).maybeSingle();
  const orden = (num((last as { orden?: number } | null)?.orden) || 0) + 1;
  const { data, error } = await supabase.from('recepcion_humedad_final')
    .insert({ grupo_id: grupoId, orden, actor, actor_name: actorName ?? null }).select('*').single();
  if (error) throw error;
  const created = data as HumedadFinal;
  await registrarActividadRecepcion(
    { tabla: 'recepcion_humedad_final', registroId: created.id, grupoId, accion: 'creo', seccion: 'Humedad final', resumen: `Fila #${created.orden}` },
    { actor, actorName },
  );
  return created;
}
export async function actualizarHumedadFinal(id: string, patch: Partial<Pick<HumedadFinal, 'procedencia' | 'peso_kg' | 'peso_recogido' | 'merma_h2o' | 'pct_humedad'>>, opt?: ActorActividadOpt): Promise<void> {
  const prev = await leerPrevioLog<HumedadFinal & { grupo_id?: string | null }>('recepcion_humedad_final', id, 'grupo_id,procedencia,pct_humedad');
  const p: Record<string, unknown> = { updated_at: new Date().toISOString() };
  for (const k of ['procedencia', 'peso_kg', 'peso_recogido', 'merma_h2o', 'pct_humedad'] as const) {
    if (patch[k] !== undefined) p[k] = patch[k];
  }
  const { error } = await supabase.from('recepcion_humedad_final').update(p).eq('id', id);
  if (error) throw error;
  const proc = patch.procedencia !== undefined ? patch.procedencia : prev?.procedencia;
  const pct = patch.pct_humedad !== undefined ? patch.pct_humedad : prev?.pct_humedad;
  await registrarActividadRecepcion(
    {
      tabla: 'recepcion_humedad_final',
      registroId: id,
      grupoId: prev?.grupo_id ?? null,
      accion: 'modifico',
      seccion: 'Humedad final',
      resumen: `${proc ? `${proc}` : 'Humedad final'}${pct != null ? ` · ${Number(pct).toLocaleString('es-VE', { maximumFractionDigits: 2 })}%` : ''}`,
    },
    opt,
  );
}
export async function eliminarHumedadFinal(id: string, opt?: ActorActividadOpt): Promise<void> {
  const prev = await leerPrevioLog<HumedadFinal & { grupo_id?: string | null }>('recepcion_humedad_final', id, 'grupo_id,procedencia,pct_humedad');
  const { error } = await supabase.from('recepcion_humedad_final').delete().eq('id', id);
  if (error) throw error;
  await registrarActividadRecepcion(
    {
      tabla: 'recepcion_humedad_final',
      registroId: id,
      grupoId: prev?.grupo_id ?? null,
      accion: 'elimino',
      seccion: 'Humedad final',
      resumen: `${prev?.procedencia ? prev.procedencia : 'Humedad final'}${prev?.pct_humedad != null ? ` · ${Number(prev.pct_humedad).toLocaleString('es-VE', { maximumFractionDigits: 2 })}%` : ''}`,
    },
    opt,
  );
}

/**
 * Sincroniza la Humedad Final a UNA FILA POR PROCEDENCIA desde los pesos: cada fila
 * lleva la procedencia, su `peso_kg` = neto HÚMEDO final y su `peso_recogido` = neto
 * SECO final (Σ pesos − factor×cant de esa procedencia). Merma = húmedo − seco y
 * % = merma ÷ húmedo. Reemplaza las filas previas (auto). Devuelve las procedencias sincronizadas.
 */
export async function sincronizarHumedadFinalPorProcedencia(grupoId: string, actor: string, actorName?: string | null): Promise<string[]> {
  const pesajes = await listPesajes(grupoId);
  const humedo = netoPorProcedenciaGrupo(pesajes, 'h');
  const seco = netoPorProcedenciaGrupo(pesajes, 's');
  // Universo de procedencias con datos en cualquiera de los dos lados.
  const procs = Array.from(new Set([...humedo.keys(), ...seco.keys()])).sort((a, b) => a.localeCompare(b));
  // Reemplaza: borra las filas actuales del grupo y crea una por procedencia.
  const { error: delErr } = await supabase.from('recepcion_humedad_final').delete().eq('grupo_id', grupoId);
  if (delErr) throw delErr;
  if (!procs.length) return [];
  const rows = procs.map((proc, i) => {
    const pesoKg = round2(humedo.get(proc) ?? 0);        // neto húmedo
    const recogido = round2(seco.get(proc) ?? 0);        // neto seco
    const merma = round2(pesoKg - recogido);
    const pct = pesoKg !== 0 ? round2((merma / pesoKg) * 100) : null;
    return {
      grupo_id: grupoId, orden: i + 1, procedencia: proc,
      peso_kg: pesoKg, peso_recogido: recogido, merma_h2o: merma, pct_humedad: pct,
      actor, actor_name: actorName ?? null,
    };
  });
  const { error } = await supabase.from('recepcion_humedad_final').insert(rows);
  if (error) throw error;
  return procs;
}

/** Promedio (Σ ÷ cantidad) de los valores no nulos. Para los % del pie. */
export function promedioCol(vals: Array<number | null | undefined>): number | null {
  const xs = vals.filter((x): x is number => x != null && Number.isFinite(Number(x))).map(Number);
  if (!xs.length) return null;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}
/** Suma de los valores no nulos. Para la Merma peso H2O y el Peso recogido del pie. */
export function sumaCol(vals: Array<number | null | undefined>): number {
  return vals.reduce((acc: number, x) => acc + (x != null && Number.isFinite(Number(x)) ? Number(x) : 0), 0);
}

/* ───────────── Pesajes de bigbags (Pesos Húmedos / Pesos Secos) ─────────────
   Histórico modificable. Cada fila tiene procedencia + peso de cada lado, su
   categoría (big bag ×1,5 · saco ×0,06 · hielo ×0,05) y su cantidad.
   DESCUENTO = −Σ (factor × cantidad) de cada fila con peso (ej. 7 big bags → −1,5×7)
   TOTAL NETO = Σ pesos + DESCUENTO (permite negativos). */
/** Categoría (deducción) de cada fila del pesaje. En una misma corrida pueden convivir
 *  las 3: big bag (×1,5), saco (×0,06) y bolsa de hielo (×0,05). */
export type PesoModo = 'bigbag' | 'saco' | 'tobo' | 'hielo';
export const PESO_FACTOR: Record<PesoModo, number> = { bigbag: 1.5, saco: 0.06, tobo: 1, hielo: 0.03 };
export interface PesajeBigbag {
  proc_h: string | null;   // procedencia (húmedo): A, B, Ali, ...
  peso_h: number | null;   // peso húmedo
  proc_s: string | null;   // procedencia (seco)
  peso_s: number | null;   // peso seco
  solo_seco?: boolean;
  categoria?: PesoModo;    // (LEGADO) categoría única — se conserva como respaldo de datos viejos
  categoria_h?: PesoModo;  // categoría del lado HÚMEDO — independiente del seco
  categoria_s?: PesoModo;  // categoría del lado SECO — independiente del húmedo
  cant?: number;           // cantidad de la categoría (ej. 7 bigbags) → deducción = factor × cant (def. 1)
}
/** Categoría efectiva de un lado: la del lado si existe, si no la legado `categoria`, si no bigbag. */
export function catLado(b: PesajeBigbag, lado: 'h' | 's'): PesoModo {
  return ((lado === 'h' ? b.categoria_h : b.categoria_s) ?? b.categoria ?? 'bigbag') as PesoModo;
}
export interface RecepcionPesaje {
  id: string;
  item: number;
  fecha: string;
  bigbags: PesajeBigbag[];
  factor: number;
  modo: PesoModo;
  total_neto_humedo: number | null;
  total_neto_seco: number | null;
  nota?: string | null;
  actor?: string | null;
  actor_name?: string | null;
  created_at: string;
  updated_at?: string | null;
}

export async function listPesajes(grupoId: string): Promise<RecepcionPesaje[]> {
  const { data, error } = await supabase.from('recepcion_pesajes').select('*').eq('grupo_id', grupoId).order('item', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) => ({ ...(r as RecepcionPesaje), bigbags: ((r as RecepcionPesaje).bigbags ?? []) as PesajeBigbag[] }));
}

export async function nextItemPesaje(grupoId: string): Promise<number> {
  const { data } = await supabase.from('recepcion_pesajes').select('item').eq('grupo_id', grupoId).order('item', { ascending: false }).limit(1).maybeSingle();
  return (num((data as { item?: number } | null)?.item) || 0) + 1;
}

/** Deducción del lado = −Σ (factor × cantidad) de cada fila CON peso (según su categoría).
 *  Ej.: 7 big bags → −1,5 × 7. Filas sin categoría (datos viejos) cuentan como big bag (×1,5);
 *  sin cantidad, cuentan como 1. */
export function bigBagLado(bigbags: PesajeBigbag[], lado: 'h' | 's'): number {
  return -bigbags.reduce((a, b) => {
    const peso = num(lado === 'h' ? b.peso_h : b.peso_s);
    if (peso <= 0) return a;
    const factor = PESO_FACTOR[catLado(b, lado)] ?? PESO_FACTOR.bigbag;
    const cant = num(b.cant) > 0 ? num(b.cant) : 1;
    return a + factor * cant;
  }, 0);
}
/** Σ pesos del lado + deducción (puede ser negativo). */
export function totalNetoLado(bigbags: PesajeBigbag[], lado: 'h' | 's'): number {
  const suma = bigbags.reduce((a, b) => a + num(lado === 'h' ? b.peso_h : b.peso_s), 0);
  return suma + bigBagLado(bigbags, lado);
}

/**
 * Peso final NETO por procedencia (misma fórmula): para cada procedencia,
 * neto = Σ pesos − Σ(factor × cantidad) de sus filas CON peso. `lado` = 'h' (húmedo)
 * o 's' (seco). Devuelve Map<procedenciaMAYUS, neto>. Las filas sin procedencia se ignoran.
 */
export function netoPorProcedencia(bigbags: PesajeBigbag[], lado: 'h' | 's'): Map<string, number> {
  const acc = new Map<string, number>();
  for (const b of bigbags) {
    const proc = ((lado === 'h' ? b.proc_h : b.proc_s) ?? '').toString().trim().toUpperCase();
    if (!proc) continue;
    const peso = num(lado === 'h' ? b.peso_h : b.peso_s);
    let neto = peso;
    if (peso > 0) {
      const factor = PESO_FACTOR[catLado(b, lado)] ?? PESO_FACTOR.bigbag;
      const cant = num(b.cant) > 0 ? num(b.cant) : 1;
      neto = peso - factor * cant;
    }
    acc.set(proc, (acc.get(proc) ?? 0) + neto);
  }
  return acc;
}

/** Igual que `netoPorProcedencia` pero sobre TODOS los pesajes de un grupo (acumula). */
export function netoPorProcedenciaGrupo(pesajes: RecepcionPesaje[], lado: 'h' | 's'): Map<string, number> {
  const acc = new Map<string, number>();
  for (const p of pesajes) {
    for (const [proc, neto] of netoPorProcedencia(p.bigbags ?? [], lado)) {
      acc.set(proc, (acc.get(proc) ?? 0) + neto);
    }
  }
  return acc;
}

export interface PesajeInput {
  grupo_id: string;
  item?: number | null;
  fecha?: string | null;
  bigbags: PesajeBigbag[];
  factor?: number;
  modo?: PesoModo;
  nota?: string | null;
}

function limpiarBigbags(bigbags: PesajeBigbag[]): PesajeBigbag[] {
  return bigbags.map((b) => ({
    ...(b.solo_seco ? { solo_seco: true } : {}),
    proc_h: b.solo_seco ? null : b.proc_h?.toString().trim() || null,
    peso_h: !b.solo_seco && b.peso_h != null && Number.isFinite(Number(b.peso_h)) ? Number(b.peso_h) : null,
    proc_s: b.proc_s?.toString().trim() || null,
    peso_s: b.peso_s != null && Number.isFinite(Number(b.peso_s)) ? Number(b.peso_s) : null,
    categoria_h: catLado(b, 'h'),
    categoria_s: catLado(b, 's'),
    cant: b.cant != null && Number.isFinite(Number(b.cant)) && Number(b.cant) > 0 ? Number(b.cant) : 1,
  }));
}

export async function crearPesaje(input: PesajeInput, actor: string, actorName?: string | null): Promise<RecepcionPesaje> {
  const item = input.item != null && Number(input.item) > 0 ? Math.floor(Number(input.item)) : await nextItemPesaje(input.grupo_id);
  const bigbags = limpiarBigbags(input.bigbags);
  const row = {
    grupo_id: input.grupo_id,
    item, fecha: input.fecha || new Date().toISOString(), bigbags, factor: 1.5,
    modo: input.modo ?? 'bigbag',
    total_neto_humedo: totalNetoLado(bigbags, 'h'),
    total_neto_seco: totalNetoLado(bigbags, 's'),
    nota: input.nota?.trim() || null, actor, actor_name: actorName ?? null,
  };
  const { data, error } = await supabase.from('recepcion_pesajes').insert(row).select('*').single();
  if (error) throw error;
  const created = data as RecepcionPesaje;
  await registrarActividadRecepcion(
    {
      tabla: 'recepcion_pesajes',
      registroId: created.id,
      grupoId: input.grupo_id,
      accion: 'creo',
      seccion: 'Pesajes',
      resumen: `Pesaje Ítem #${created.item} · Húmedo ${fmtKgAct(created.total_neto_humedo)} · Seco ${fmtKgAct(created.total_neto_seco)}`,
      detalle: `${bigbags.length} fila(s)${created.nota ? ` · ${created.nota}` : ''}`,
    },
    { actor, actorName },
  );
  return created;
}

export async function actualizarPesaje(id: string, patch: Partial<PesajeInput>, opt?: ActorActividadOpt): Promise<void> {
  const prev = await leerPrevioLog<RecepcionPesaje & { grupo_id?: string | null }>('recepcion_pesajes', id, 'grupo_id,item,total_neto_humedo,total_neto_seco,nota');
  const p: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.item !== undefined) p.item = Math.floor(Number(patch.item) || 0);
  if (patch.fecha !== undefined) p.fecha = patch.fecha;
  if (patch.nota !== undefined) p.nota = patch.nota?.trim() || null;
  if (patch.modo !== undefined) p.modo = patch.modo;
  if (patch.bigbags !== undefined) {
    const bigbags = limpiarBigbags(patch.bigbags);
    p.bigbags = bigbags;
    p.total_neto_humedo = totalNetoLado(bigbags, 'h');
    p.total_neto_seco = totalNetoLado(bigbags, 's');
  }
  const { error } = await supabase.from('recepcion_pesajes').update(p).eq('id', id);
  if (error) throw error;
  const cambios: string[] = [];
  if (prev && p.total_neto_humedo !== undefined && num(prev.total_neto_humedo) !== num(p.total_neto_humedo)) {
    cambios.push(`Neto húmedo: ${fmtKgAct(prev.total_neto_humedo)} → ${fmtKgAct(p.total_neto_humedo)}`);
  }
  if (prev && p.total_neto_seco !== undefined && num(prev.total_neto_seco) !== num(p.total_neto_seco)) {
    cambios.push(`Neto seco: ${fmtKgAct(prev.total_neto_seco)} → ${fmtKgAct(p.total_neto_seco)}`);
  }
  const itemFin = patch.item !== undefined ? Math.floor(Number(patch.item) || 0) : prev?.item ?? '—';
  const hFin = p.total_neto_humedo !== undefined ? p.total_neto_humedo : prev?.total_neto_humedo;
  const sFin = p.total_neto_seco !== undefined ? p.total_neto_seco : prev?.total_neto_seco;
  await registrarActividadRecepcion(
    {
      tabla: 'recepcion_pesajes',
      registroId: id,
      grupoId: prev?.grupo_id ?? patch.grupo_id ?? null,
      accion: 'modifico',
      seccion: 'Pesajes',
      resumen: `Pesaje Ítem #${itemFin} · Húmedo ${fmtKgAct(hFin)} · Seco ${fmtKgAct(sFin)}`,
      detalle: cambios.join(' · ') || null,
    },
    opt,
  );
}

export async function eliminarPesaje(id: string, opt?: ActorActividadOpt): Promise<void> {
  const prev = await leerPrevioLog<RecepcionPesaje & { grupo_id?: string | null }>('recepcion_pesajes', id, 'grupo_id,item,total_neto_humedo,total_neto_seco');
  const { error } = await supabase.from('recepcion_pesajes').delete().eq('id', id);
  if (error) throw error;
  await registrarActividadRecepcion(
    {
      tabla: 'recepcion_pesajes',
      registroId: id,
      grupoId: prev?.grupo_id ?? null,
      accion: 'elimino',
      seccion: 'Pesajes',
      resumen: prev ? `Pesaje Ítem #${prev.item} · Húmedo ${fmtKgAct(prev.total_neto_humedo)} · Seco ${fmtKgAct(prev.total_neto_seco)}` : `Pesaje ${id}`,
    },
    opt,
  );
}

/* ───────────── Conciliación de Centros de Acopio ─────────────
   Toma los nombres de los centros/aliados y sus Saldos en Kg (del cierre de caja).
   Total Reportado = Σ saldos · Kg Faltante = Peso KG TOTAL − Total Reportado
   Kg No Llegó = Faltante + Bolsas + Muestras · % no llegó = No Llegó ÷ Total Reportado × 100. */
export interface CentroConcil {
  nombre: string | null;   // ej. "P-MGG04- A LOS PIJIGUAOS" (centro o aliado)
  saldo_kg: number | null; // Saldo en Kg
  /** Categoría del centro. 'resguardo' = NO suma; se RESTA del total y puede entrar al inventario. */
  categoria?: 'resguardo' | null;
  /** Solo resguardo: ¿ese Saldo de Kg entra al inventario REAL (casiterita)? */
  entra_inventario?: boolean | null;
  /** Solo resguardo que entra: almacén destino del inventario. */
  almacen?: string | null;
  /** Id del movimiento de inventario una vez ingresado (idempotencia: no se reingresa). */
  inventario_mov_id?: string | null;
}
export interface RecepcionConciliacion {
  id: string;
  numero: number;
  fecha: string;
  centros: CentroConcil[];
  peso_kg_total: number | null;
  kg_peso_bolsas: number | null;
  muestras_laboratorio: number | null;
  total_reportado: number | null;
  kg_faltante: number | null;
  kg_no_llego: number | null;
  pct_no_llego: number | null;
  /** Tasa USD/Kg con la que el TOTAL NETO seco entra al inventario. */
  tasa?: number | null;
  neto_seco?: number | null;        // Σ total_neto_seco de los pesajes que entró
  almacen_neto?: string | null;     // almacén destino del neto seco
  neto_seco_mov_id?: string | null; // idempotencia: ya entró
  nota?: string | null;
  actor?: string | null;
  actor_name?: string | null;
  created_at: string;
  updated_at?: string | null;
}

/** Σ de total_neto_seco de TODOS los pesajes de una tarjeta (lo que entra al inventario). */
export async function sumaNetoSecoGrupo(grupoId: string): Promise<number> {
  const { data, error } = await supabase.from('recepcion_pesajes').select('total_neto_seco').eq('grupo_id', grupoId);
  if (error) throw error;
  return (data ?? []).reduce((a, r) => a + num((r as { total_neto_seco?: number }).total_neto_seco), 0);
}

export async function listConciliaciones(grupoId: string): Promise<RecepcionConciliacion[]> {
  const { data, error } = await supabase.from('recepcion_conciliaciones').select('*').eq('grupo_id', grupoId).order('numero', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) => ({ ...(r as RecepcionConciliacion), centros: ((r as RecepcionConciliacion).centros ?? []) as CentroConcil[] }));
}

/** Siguiente número: último + 1 (arranca en 1; la 1ª vez el usuario puede cambiarlo). */
export async function nextNumeroConciliacion(): Promise<number> {
  const { data } = await supabase.from('recepcion_conciliaciones').select('numero').order('numero', { ascending: false }).limit(1).maybeSingle();
  return (num((data as { numero?: number } | null)?.numero) || 0) + 1;
}

/* — Cálculos — */
/** Los centros normales SUMAN; los de categoría 'resguardo' NO se toman en el cálculo
 *  de la conciliación (ni suman ni restan). El resguardo entra al inventario aparte. */
export function totalReportadoConcil(centros: CentroConcil[]): number {
  return centros.reduce((a, c) => (c.categoria === 'resguardo' ? a : a + num(c.saldo_kg)), 0);
}
export function kgFaltanteConcil(pesoKgTotal: number | null, totalReportado: number): number {
  return num(pesoKgTotal) - totalReportado;
}
/** Kg No Llegó = Reportado − Peso Total − Bolsas − Muestras (balance de masa: las bolsas y
 *  las muestras son retiros justificados, se RESTAN de lo faltante). Negativo = a favor
 *  (llegó/se justificó más de lo reportado). Como kgFaltante = Peso Total − Reportado:
 *  Kg No Llegó = −kgFaltante − bolsas − muestras. */
export function kgNoLlegoConcil(kgFaltante: number, bolsas: number | null, muestras: number | null): number {
  return round2(-num(kgFaltante) - num(bolsas) - num(muestras));
}
export function pctNoLlegoConcil(kgNoLlego: number, totalReportado: number): number | null {
  return totalReportado !== 0 ? (kgNoLlego / totalReportado) * 100 : null;
}

export interface ConciliacionInput {
  grupo_id: string;
  numero: number;
  fecha?: string | null;
  centros: CentroConcil[];
  peso_kg_total?: number | null;
  kg_peso_bolsas?: number | null;
  muestras_laboratorio?: number | null;
  tasa?: number | null;          // USD/Kg para valuar el TOTAL NETO seco al entrar al inventario
  almacen_neto?: string | null;  // almacén destino del neto seco
  nota?: string | null;
}

function snapshotConcil(input: ConciliacionInput) {
  const centros: CentroConcil[] = input.centros.map((c) => {
    const esResguardo = c.categoria === 'resguardo';
    const entra = esResguardo ? !!c.entra_inventario : false;
    return {
      nombre: c.nombre?.toString().trim() || null,
      saldo_kg: c.saldo_kg != null && Number.isFinite(Number(c.saldo_kg)) ? Number(c.saldo_kg) : null,
      categoria: esResguardo ? ('resguardo' as const) : null,
      entra_inventario: entra,
      almacen: entra ? (c.almacen?.toString().trim() || null) : null,
      inventario_mov_id: c.inventario_mov_id ?? null,
    };
  });
  const totalReportado = totalReportadoConcil(centros);
  const kgFaltante = kgFaltanteConcil(input.peso_kg_total ?? null, totalReportado);
  const kgNoLlego = kgNoLlegoConcil(kgFaltante, input.kg_peso_bolsas ?? null, input.muestras_laboratorio ?? null);
  const pctNoLlego = pctNoLlegoConcil(kgNoLlego, totalReportado);
  return { centros, totalReportado, kgFaltante, kgNoLlego, pctNoLlego };
}

/* — Entrada al inventario REAL de los resguardos (casiterita), SIN tasa — */
/** Producto único (casiterita) donde se acumulan los resguardos. Lo crea la 1ª vez. */
async function productoResguardoId(almacen: string): Promise<string> {
  const SKU = 'MIN-CASITERITA';
  const ex = await findBySku(SKU);
  if (ex) return ex.id;
  const prod = await createProducto({
    sku: SKU, nombre: 'CASITERITA', categoria: 'MINERALES', unidad: 'KG',
    stock: 0, stock_min: 0, precio: 0, almacen, estado: 'activo',
  });
  return prod.id;
}

/** Entrada de un resguardo al inventario REAL. SIN TASA: precio_unitario null → no altera el PMP. */
async function entrarResguardo(cantidadKg: number, almacen: string, refId: string | null, nombreCentro: string | null, actor: string, actorName: string | null): Promise<string> {
  const productoId = await productoResguardoId(almacen);
  const mov = await registrarMovimiento({
    producto_id: productoId, tipo: 'entrada', delta: num(cantidadKg), almacen,
    actor, actor_name: actorName ?? null,
    ref_tipo: 'recepcion_resguardo', ref_id: refId,
    detalle: `Resguardo de conciliación (sin tasa)${nombreCentro ? ` · ${nombreCentro}` : ''}`,
    precio_unitario: null,
  });
  return mov.id;
}

/** Entrada del TOTAL NETO seco (Σ pesajes) al inventario REAL, valuado a la TASA FINAL de Totales.
 *  Se dispara al CERRAR la recepción, en el almacén/subalmacén asignado en el cierre.
 *  precio_unitario = tasa → recalcula el PMP del almacén con ese costo.
 *  Si es COMPARTIDA (EL BURRO 50/50): entran TODOS los Kg (delta = 100%) pero solo
 *  la MITAD de la mercancía toma la tasa → precio_unitario = tasa/2 (valor = Kg/2 × tasa). */
async function entrarNetoSeco(cantidadKg: number, almacen: string, tasa: number, refId: string | null, actor: string, actorName: string | null, nombreCentro?: string | null, compartida = false): Promise<string> {
  const productoId = await productoResguardoId(almacen);
  const centro = nombreCentro?.toString().trim();
  const precioUnit = compartida ? num(tasa) / 2 : num(tasa);
  const mov = await registrarMovimiento({
    producto_id: productoId, tipo: 'entrada', delta: num(cantidadKg), almacen,
    actor, actor_name: actorName ?? null,
    ref_tipo: 'recepcion_neto_seco', ref_id: refId,
    detalle: `Neto seco al cerrar la recepción${centro ? ` · ${centro}` : ''} a ${tasa} USD/Kg${compartida ? ' (compartida 50/50: costo sobre la mitad)' : ''}`,
    precio_unitario: precioUnit > 0 ? precioUnit : null,
  });
  return mov.id;
}

/** Por cada resguardo que entra al inventario y aún no tiene movimiento, lo ingresa
 *  y le estampa el id (idempotente: no se reingresa si ya tiene inventario_mov_id). */
async function procesarResguardos(refId: string | null, centros: CentroConcil[], actor: string, actorName: string | null): Promise<{ centros: CentroConcil[]; cambio: boolean }> {
  let cambio = false;
  const out: CentroConcil[] = [];
  for (const c of centros) {
    if (c.categoria === 'resguardo' && c.entra_inventario && c.almacen && !c.inventario_mov_id && num(c.saldo_kg) > 0) {
      const movId = await entrarResguardo(num(c.saldo_kg), c.almacen, refId, c.nombre, actor, actorName);
      out.push({ ...c, inventario_mov_id: movId });
      cambio = true;
    } else {
      out.push(c);
    }
  }
  return { centros: out, cambio };
}

export async function crearConciliacion(input: ConciliacionInput, actor: string, actorName?: string | null): Promise<RecepcionConciliacion> {
  const s = snapshotConcil(input);
  const row = {
    grupo_id: input.grupo_id,
    numero: Math.floor(Number(input.numero) || 0),
    fecha: input.fecha || new Date().toISOString(),
    centros: s.centros,
    peso_kg_total: input.peso_kg_total ?? null,
    kg_peso_bolsas: input.kg_peso_bolsas ?? null,
    muestras_laboratorio: input.muestras_laboratorio ?? null,
    total_reportado: s.totalReportado, kg_faltante: s.kgFaltante, kg_no_llego: s.kgNoLlego, pct_no_llego: s.pctNoLlego,
    tasa: input.tasa ?? null, almacen_neto: input.almacen_neto?.trim() || null,
    nota: input.nota?.trim() || null, actor, actor_name: actorName ?? null,
  };
  const { data, error } = await supabase.from('recepcion_conciliaciones').insert(row).select('*').single();
  if (error) throw error;
  const created = data as RecepcionConciliacion;
  // Resguardos → inventario REAL (con el id ya disponible para la trazabilidad).
  // El TOTAL NETO seco YA NO entra aquí: entra al CERRAR la recepción, valuado a
  // la tasa_final de Totales y en el almacén/subalmacén que se asigna en el cierre.
  const res = await procesarResguardos(created.id, s.centros, actor, actorName ?? null);
  if (res.cambio) {
    await supabase.from('recepcion_conciliaciones').update({ centros: res.centros }).eq('id', created.id);
    created.centros = res.centros;
  }
  await registrarActividadRecepcion(
    {
      tabla: 'recepcion_conciliaciones',
      registroId: created.id,
      grupoId: input.grupo_id,
      accion: 'creo',
      seccion: 'Conciliación',
      resumen: `Conciliación N° ${created.numero} · Reportado ${fmtKgAct(created.total_reportado)}`,
      detalle: created.kg_faltante != null ? `Diferencia/Faltante: ${fmtKgAct(created.kg_faltante)}` : null,
    },
    { actor, actorName },
  );
  return created;
}

export async function actualizarConciliacion(id: string, input: ConciliacionInput, actor: string, actorName?: string | null): Promise<void> {
  const prev = await leerPrevioLog<{ numero?: number; total_reportado?: number | null }>('recepcion_conciliaciones', id, 'numero,total_reportado');
  const s = snapshotConcil(input);
  const res = await procesarResguardos(id, s.centros, actor, actorName ?? null);
  const p: Record<string, unknown> = {
    ...(input.fecha ? { fecha: input.fecha } : {}),
    numero: Math.floor(Number(input.numero) || 0),
    centros: res.centros,
    peso_kg_total: input.peso_kg_total ?? null,
    kg_peso_bolsas: input.kg_peso_bolsas ?? null,
    muestras_laboratorio: input.muestras_laboratorio ?? null,
    total_reportado: s.totalReportado, kg_faltante: s.kgFaltante, kg_no_llego: s.kgNoLlego, pct_no_llego: s.pctNoLlego,
    nota: input.nota?.trim() || null,
    updated_at: new Date().toISOString(),
  };
  if (input.tasa != null) p.tasa = input.tasa;
  const almacenNeto = input.almacen_neto?.trim();
  if (almacenNeto) p.almacen_neto = almacenNeto;
  const { error } = await supabase.from('recepcion_conciliaciones').update(p).eq('id', id);
  if (error) throw error;
  const det = prev && num(prev.total_reportado) !== num(s.totalReportado)
    ? `Reportado: ${fmtKgAct(prev.total_reportado)} → ${fmtKgAct(s.totalReportado)}`
    : null;
  await registrarActividadRecepcion(
    {
      tabla: 'recepcion_conciliaciones',
      registroId: id,
      grupoId: input.grupo_id,
      accion: 'modifico',
      seccion: 'Conciliación',
      resumen: `Conciliación N° ${p.numero} · Reportado ${fmtKgAct(s.totalReportado)}`,
      detalle: det,
    },
    { actor, actorName },
  );
}

export async function eliminarConciliacion(id: string, opt?: ActorActividadOpt): Promise<void> {
  const prev = await leerPrevioLog<RecepcionConciliacion & { grupo_id?: string | null }>('recepcion_conciliaciones', id, 'grupo_id,numero,total_reportado');
  const { error } = await supabase.from('recepcion_conciliaciones').delete().eq('id', id);
  if (error) throw error;
  await registrarActividadRecepcion(
    {
      tabla: 'recepcion_conciliaciones',
      registroId: id,
      grupoId: prev?.grupo_id ?? null,
      accion: 'elimino',
      seccion: 'Conciliación',
      resumen: prev ? `Conciliación N° ${prev.numero} · Reportado ${fmtKgAct(prev.total_reportado)}` : `Conciliación ${id}`,
    },
    opt,
  );
}

/* ───────────── Totales (PROMEDIO DE PRECIO DE COMPRA) ─────────────
   Por centro: Total Moneda = Total SnO2 × Precio/Tasa.
   PROMEDIO RECEPCIONADA: Tasa = Total Moneda ÷ Total Pesos Kg.
   PROMEDIO COSTO FINAL:  SnO2 = Pesos Kg + Humedad Prov + Humedad Final + Fe esteril
                          Total Moneda = (Σ 3 filas) ó, si es 0, el Total Moneda recepcionado
                          Tasa = Total Moneda ÷ SnO2. */
export interface CentroTotal {
  nombre: string | null;   // nombre del centro de costo
  sno2: number | null;     // Total SnO2 (saldo de Kg del cierre)
  precio: number | null;   // Precio / Tasa
}
export interface RecepcionTotales {
  id: string;
  numero: number;
  fecha: string;
  centros: CentroTotal[];
  gastos: number | null;
  pesos_kg: number | null;
  humedad_prov: number | null;
  humedad_final: number | null;
  fe_esteril: number | null;
  total_sno2: number | null;
  total_moneda: number | null;
  tasa_recepcionada: number | null;
  total_sno2_final: number | null;
  total_moneda_final: number | null;
  tasa_final: number | null;
  nota?: string | null;
  actor?: string | null;
  actor_name?: string | null;
  created_at: string;
  updated_at?: string | null;
}

export async function listTotales(grupoId: string): Promise<RecepcionTotales[]> {
  const { data, error } = await supabase.from('recepcion_totales').select('*').eq('grupo_id', grupoId).order('numero', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) => ({ ...(r as RecepcionTotales), centros: ((r as RecepcionTotales).centros ?? []) as CentroTotal[] }));
}

/* — Cálculos — */
export const totalMonedaCentro = (c: CentroTotal): number => num(c.sno2) * num(c.precio);
export const sumSnO2 = (centros: CentroTotal[]): number => centros.reduce((a, c) => a + num(c.sno2), 0);
export const sumMonedaCentros = (centros: CentroTotal[]): number => centros.reduce((a, c) => a + totalMonedaCentro(c), 0);
/** Total Moneda = Σ(sno2×precio) + gastos. */
export const totalMonedaTotal = (centros: CentroTotal[], gastos: number | null): number => sumMonedaCentros(centros) + num(gastos);
/** Tasa recepcionada (promedio de precio de compra) = Total Moneda ÷ Total SnO2. */
export const tasaRecepcionada = (totalMoneda: number, divisor: number | null): number | null => (num(divisor) !== 0 ? totalMoneda / num(divisor) : null);

/* ───────────── Recepciones COMPARTIDAS 50/50 (MGG ↔ socio) ─────────────
   Algunas recepciones (las de "EL BURRO": NAVIL y AUTANA) se reparten 50% MGG /
   50% con un socio (MONTOYA). Regla: la casiterita entra COMPLETA al inventario
   (100% de los Kg), PERO solo la MITAD de la mercancía se le toma la tasa/costo
   (la otra mitad es del socio). La tasa mostrada por Kg NO cambia (es la misma
   para ambas mitades); lo que cambia es el VALOR que MGG asume en inventario:
   valor = (Kg/2) × tasa  ⇒  al PMP se le pasa precio_unitario = tasa/2 sobre el
   100% de los Kg. El desglose 50/50 en pantalla/PDF sigue mostrando la misma tasa. */
/** Nombre del socio del reparto 50/50 en las recepciones compartidas. */
export const SOCIO_COMPARTIDO = 'MONTOYA';
/** ¿La recepción se reparte 50/50? Verdadero si el nombre del grupo/centro contiene
 *  "BURRO" (las de "EL BURRO"). Afecta la PRESENTACIÓN (desglose) y el COSTEO al
 *  inventario (la mitad de la mercancía toma la tasa). */
export function esRecepcionCompartida(nombre?: string | null): boolean {
  return /burro/i.test(String(nombre ?? ''));
}

export interface TotalesInput {
  grupo_id: string;
  numero: number;
  fecha?: string | null;
  centros: CentroTotal[];
  gastos?: number | null;
  pesos_kg?: number | null;
  humedad_prov?: number | null;
  humedad_final?: number | null;
  fe_esteril?: number | null;
  nota?: string | null;
}

function snapshotTotales(input: TotalesInput) {
  const centros = input.centros.map((c) => ({
    nombre: c.nombre?.toString().trim() || null,
    sno2: c.sno2 != null && Number.isFinite(Number(c.sno2)) ? Number(c.sno2) : null,
    precio: c.precio != null && Number.isFinite(Number(c.precio)) ? Number(c.precio) : null,
  }));
  // Todo a 2 decimales con redondeo half-up (el 3.º decimal ≥ 5 sube).
  const totalSnO2 = round2(sumSnO2(centros));
  const totalMoneda = round2(totalMonedaTotal(centros, input.gastos ?? null));
  const pesosKg = round2(num(input.pesos_kg));
  // Promedio de precio de compra recepcionada = Total Moneda ÷ Pesos Kg (neto seco de la fila).
  const tasaRecRaw = tasaRecepcionada(totalMoneda, pesosKg);
  const tasaRec = tasaRecRaw == null ? null : round2(tasaRecRaw);
  // Costo final: al peso húmedo se le RESTAN las mermas de agua (prov + adicional) y el Fe estéril.
  const deduc = round2(num(input.humedad_prov) + num(input.humedad_final) + num(input.fe_esteril));
  const totalSnO2Final = round2(pesosKg - deduc);
  const totalMonedaFinal = totalMoneda;   // mismo Total Moneda de la recepcionada
  const tasaFinal = totalSnO2Final !== 0 ? round2(totalMonedaFinal / totalSnO2Final) : null;
  return { centros, totalSnO2, totalMoneda, tasaRec, totalSnO2Final, totalMonedaFinal, tasaFinal };
}

export async function crearTotales(input: TotalesInput, actor: string, actorName?: string | null): Promise<RecepcionTotales> {
  const s = snapshotTotales(input);
  const row = {
    grupo_id: input.grupo_id,
    numero: Math.floor(Number(input.numero) || 0),
    fecha: input.fecha || new Date().toISOString(),
    centros: s.centros,
    gastos: input.gastos ?? null, pesos_kg: input.pesos_kg ?? null,
    humedad_prov: input.humedad_prov ?? null, humedad_final: input.humedad_final ?? null, fe_esteril: input.fe_esteril ?? null,
    total_sno2: s.totalSnO2, total_moneda: s.totalMoneda, tasa_recepcionada: s.tasaRec,
    total_sno2_final: s.totalSnO2Final, total_moneda_final: s.totalMonedaFinal, tasa_final: s.tasaFinal,
    nota: input.nota?.trim() || null, actor, actor_name: actorName ?? null,
  };
  const { data, error } = await supabase.from('recepcion_totales').insert(row).select('*').single();
  if (error) throw error;
  const created = data as RecepcionTotales;
  await registrarActividadRecepcion(
    {
      tabla: 'recepcion_totales',
      registroId: created.id,
      grupoId: input.grupo_id,
      accion: 'creo',
      seccion: 'Totales',
      resumen: `Totales N° ${created.numero} · SnO₂ final ${fmtKgAct(created.total_sno2_final)}`,
      detalle: created.tasa_final != null ? `Tasa final: $ ${Number(created.tasa_final).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/kg` : null,
    },
    { actor, actorName },
  );
  return created;
}

export async function actualizarFechaResumen(origen: FechaResumenOrigen, fecha: string, opt?: ActorActividadOpt): Promise<void> {
  const tablas = { conciliacion: 'recepcion_conciliaciones', totales: 'recepcion_totales', recepcion: 'recepciones' };
  const prev = await leerPrevioLog<{ grupo_id?: string | null; fecha?: string | null }>(tablas[origen.tipo], origen.id, 'grupo_id,fecha');
  const campo = 'fecha';
  const { error } = await supabase.from(tablas[origen.tipo]).update({ [campo]: fecha, updated_at: new Date().toISOString() }).eq('id', origen.id).select('id').single();
  if (error) throw new Error(error.message);
  await registrarActividadRecepcion(
    {
      tabla: tablas[origen.tipo],
      registroId: origen.id,
      grupoId: prev?.grupo_id ?? null,
      accion: 'modifico',
      seccion: 'Fecha de resumen',
      resumen: `Actualizó fecha del resumen (${origen.tipo})`,
      detalle: `${prev?.fecha?.slice(0, 10) ?? '—'} → ${fecha.slice(0, 10)}`,
    },
    opt,
  );
}

export async function actualizarTotales(id: string, input: TotalesInput, opt?: ActorActividadOpt): Promise<void> {
  const prev = await leerPrevioLog<{ total_sno2_final?: number | null; tasa_final?: number | null }>('recepcion_totales', id, 'total_sno2_final,tasa_final');
  const s = snapshotTotales(input);
  const p = {
    ...(input.fecha ? { fecha: input.fecha } : {}),
    numero: Math.floor(Number(input.numero) || 0),
    centros: s.centros,
    gastos: input.gastos ?? null, pesos_kg: input.pesos_kg ?? null,
    humedad_prov: input.humedad_prov ?? null, humedad_final: input.humedad_final ?? null, fe_esteril: input.fe_esteril ?? null,
    total_sno2: s.totalSnO2, total_moneda: s.totalMoneda, tasa_recepcionada: s.tasaRec,
    total_sno2_final: s.totalSnO2Final, total_moneda_final: s.totalMonedaFinal, tasa_final: s.tasaFinal,
    nota: input.nota?.trim() || null, updated_at: new Date().toISOString(),
  };
  const { error } = await supabase.from('recepcion_totales').update(p).eq('id', id);
  if (error) throw error;
  const det = prev && num(prev.total_sno2_final) !== num(s.totalSnO2Final)
    ? `SnO₂ final: ${fmtKgAct(prev.total_sno2_final)} → ${fmtKgAct(s.totalSnO2Final)}`
    : null;
  await registrarActividadRecepcion(
    {
      tabla: 'recepcion_totales',
      registroId: id,
      grupoId: input.grupo_id,
      accion: 'modifico',
      seccion: 'Totales',
      resumen: `Totales N° ${p.numero} · SnO₂ final ${fmtKgAct(s.totalSnO2Final)}`,
      detalle: det,
    },
    opt,
  );
}

export async function eliminarTotales(id: string, opt?: ActorActividadOpt): Promise<void> {
  const prev = await leerPrevioLog<RecepcionTotales & { grupo_id?: string | null }>('recepcion_totales', id, 'grupo_id,numero,total_sno2_final');
  const { error } = await supabase.from('recepcion_totales').delete().eq('id', id);
  if (error) throw error;
  await registrarActividadRecepcion(
    {
      tabla: 'recepcion_totales',
      registroId: id,
      grupoId: prev?.grupo_id ?? null,
      accion: 'elimino',
      seccion: 'Totales',
      resumen: prev ? `Totales N° ${prev.numero} · SnO₂ final ${fmtKgAct(prev.total_sno2_final)}` : `Totales ${id}`,
    },
    opt,
  );
}

/* ───────────── CERRAR RECEPCIÓN · snapshot de toda la tarjeta ───────────── */
export interface RecepcionCierre {
  id: string;
  grupo_id: string | null;
  grupo_nombre: string | null;
  numero: number;
  fecha: string;
  datos: Record<string, unknown>;
  // TOTAL NETO seco que entró al inventario al cerrar (valuado a tasa_final).
  neto_seco?: number | null;
  tasa_final?: number | null;
  almacen_neto?: string | null;
  neto_seco_mov_id?: string | null;
  nota?: string | null;
  actor?: string | null;
  actor_name?: string | null;
  created_at: string;
  updated_at?: string | null;
}

export async function listCierres(grupoId: string): Promise<RecepcionCierre[]> {
  const { data, error } = await supabase.from('recepcion_cierres').select('*').eq('grupo_id', grupoId).order('numero', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) => ({ ...(r as RecepcionCierre), datos: ((r as RecepcionCierre).datos ?? {}) }));
}

/** Todos los cierres de todas las tarjetas (para RECEPCIÓN GENERAL y el histórico global). */
export async function listTodosCierres(): Promise<RecepcionCierre[]> {
  const { data, error } = await supabase
    .from('recepcion_cierres')
    .select('*')
    .order('numero', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) => ({ ...(r as RecepcionCierre), datos: ((r as RecepcionCierre).datos ?? {}) }));
}

/** Resume totales y recepciones individuales guardadas dentro del snapshot de un cierre. */
export function resumenDeCierre(c: RecepcionCierre): {
  centro: ResumenCentro;
  recepciones: RecepcionFila[];
} {
  const d = (c.datos ?? {}) as {
    recepciones?: Array<{ id?: string; item?: number; fecha?: string; peso_kg?: number; procedencia?: string; nota?: string | null }>;
    pesajes?: Array<{ total_neto_humedo?: number | null; total_neto_seco?: number | null }>;
  };
  const recs = Array.isArray(d.recepciones) ? d.recepciones : [];
  const pes = Array.isArray(d.pesajes) ? d.pesajes : [];
  const totalKg = round2(recs.reduce((a, r) => a + num(r.peso_kg), 0));
  const netoHumedo = round2(pes.reduce((a, p) => a + num(p.total_neto_humedo), 0));
  const netoSecoPes = round2(pes.reduce((a, p) => a + num(p.total_neto_seco), 0));
  const netoSeco = netoSecoPes > 0 ? netoSecoPes : round2(num(c.neto_seco));
  const nombreCentro = (c.grupo_nombre || 'Recepción').trim();
  const centroId = c.grupo_id ?? `cierre-${c.id}`;
  return {
    centro: {
      id: centroId,
      nombre: nombreCentro,
      numeroRecepcion: c.numero,
      nRecepciones: recs.length,
      totalKg,
      netoHumedo,
      netoSeco,
    },
    recepciones: recs.map((r, idx) => ({
      id: r.id ? `cierre-${c.id}-${r.id}` : `cierre-${c.id}-${idx}`,
      centroId,
      item: num(r.item) || idx + 1,
      fecha: String(r.fecha ?? c.fecha ?? ''),
      peso_kg: round2(num(r.peso_kg)),
      procedencia: String(r.procedencia ?? ''),
      centro: `${nombreCentro} (Cerrada N° ${c.numero})`,
      nota: String(r.nota ?? ''),
    })),
  };
}

/** Siguiente número de cierre (global): último + 1. La 1ª vez el usuario lo puede cambiar. */
export async function nextNumeroCierre(): Promise<number> {
  const { data } = await supabase.from('recepcion_cierres').select('numero').order('numero', { ascending: false }).limit(1).maybeSingle();
  return (num((data as { numero?: number } | null)?.numero) || 0) + 1;
}

export async function crearCierre(
  input: {
    grupoId: string; grupoNombre: string; numero: number; datos: Record<string, unknown>; nota?: string | null;
    // Al cerrar: el TOTAL NETO seco (Σ pesajes) entra al inventario valuado a la
    // tasa_final de Totales, en el almacén/subalmacén asignado en el cierre.
    tasaFinal?: number | null; almacenNeto?: string | null;
  },
  actor: string, actorName?: string | null,
): Promise<RecepcionCierre> {
  // 1) Entrada al inventario del neto seco (si hay tasa final + almacén y hay Kg).
  const netoSeco = await sumaNetoSecoGrupo(input.grupoId);
  let netoSecoMovId: string | null = null;
  const tasaFinal = num(input.tasaFinal);
  const almacenNeto = input.almacenNeto?.trim() || null;
  if (netoSeco > 0 && tasaFinal > 0 && almacenNeto) {
    netoSecoMovId = await entrarNetoSeco(netoSeco, almacenNeto, tasaFinal, null, actor, actorName ?? null, input.grupoNombre, esRecepcionCompartida(input.grupoNombre));
  }
  // 2) Snapshot del cierre (con la trazabilidad de la entrada al inventario).
  const row = {
    grupo_id: input.grupoId, grupo_nombre: input.grupoNombre,
    numero: Math.floor(Number(input.numero) || 0),
    fecha: new Date().toISOString(),
    datos: input.datos ?? {},
    neto_seco: netoSeco > 0 ? netoSeco : null,
    tasa_final: tasaFinal > 0 ? tasaFinal : null,
    almacen_neto: netoSecoMovId ? almacenNeto : null,
    neto_seco_mov_id: netoSecoMovId,
    nota: input.nota?.trim() || null, actor, actor_name: actorName ?? null,
  };
  const { data, error } = await supabase.from('recepcion_cierres').insert(row).select('*').single();
  if (error) throw error;
  // 3) Vaciar la tarjeta: el cierre ya guardó copia de TODO en el histórico (datos jsonb).
  //    Se borran solo las tablas por-tarjeta (grupo_id). NO se toca recepcion_minerales
  //    (config global de columnas de laboratorio, compartida por todas las tarjetas).
  await limpiarDatosGrupo(input.grupoId);
  const cierre = data as RecepcionCierre;
  await registrarActividadRecepcion(
    {
      tabla: 'recepcion_cierres',
      registroId: cierre.id,
      grupoId: input.grupoId,
      grupoNombre: input.grupoNombre,
      accion: 'cerro',
      seccion: 'Cierres',
      resumen: `Recepción N° ${cierre.numero}${netoSeco > 0 ? ` · Neto seco ${fmtKgAct(netoSeco)}` : ''}`,
      detalle: [almacenNeto && netoSecoMovId ? `Almacén: ${almacenNeto}` : '', input.nota?.trim() || ''].filter(Boolean).join(' · ') || null,
    },
    { actor, actorName },
  );
  return cierre;
}

/** Borra TODOS los datos por-tarjeta de un grupo (recepciones, laboratorio·lecturas,
 *  humedad prov/final, pesajes, conciliaciones, totales). Deja la tarjeta en blanco.
 *  La config global de minerales (columnas) y los cierres (histórico) se conservan. */
async function limpiarDatosGrupo(grupoId: string): Promise<void> {
  const tablas = [
    'recepciones', 'recepcion_analisis', 'recepcion_humedad_prov',
    'recepcion_humedad_final', 'recepcion_pesajes', 'recepcion_conciliaciones', 'recepcion_totales',
  ] as const;
  for (const t of tablas) {
    const { error } = await supabase.from(t).delete().eq('grupo_id', grupoId);
    if (error) throw error;
  }
}

export async function eliminarCierre(id: string, actor?: string, actorName?: string | null): Promise<void> {
  // Si el cierre entró neto seco al inventario, lo revertimos (salida) para no dejar stock fantasma.
  const { data: row } = await supabase
    .from('recepcion_cierres')
    .select('grupo_id, grupo_nombre, numero, neto_seco, almacen_neto, neto_seco_mov_id')
    .eq('id', id)
    .maybeSingle();
  const c = row as { grupo_id?: string | null; grupo_nombre?: string | null; numero?: number; neto_seco?: number | null; almacen_neto?: string | null; neto_seco_mov_id?: string | null } | null;
  if (c?.neto_seco_mov_id && c.almacen_neto && num(c.neto_seco) > 0) {
    const productoId = await productoResguardoId(c.almacen_neto);
    await registrarMovimiento({
      producto_id: productoId, tipo: 'salida', delta: -num(c.neto_seco), almacen: c.almacen_neto,
      actor: actor ?? 'sistema', actor_name: actorName ?? null,
      ref_tipo: 'recepcion_neto_seco_reversa', ref_id: id,
      detalle: `Reversa de neto seco · cierre N° ${c.numero ?? ''} eliminado`,
      precio_unitario: null,
    });
  }
  const { error } = await supabase.from('recepcion_cierres').delete().eq('id', id);
  if (error) throw error;
  await registrarActividadRecepcion(
    {
      tabla: 'recepcion_cierres',
      registroId: id,
      grupoId: c?.grupo_id ?? null,
      grupoNombre: c?.grupo_nombre ?? null,
      accion: 'elimino',
      seccion: 'Cierres',
      resumen: `Cierre N° ${c?.numero ?? '—'}${c?.neto_seco ? ` · Neto seco ${fmtKgAct(c.neto_seco)}` : ''}`,
    },
    { actor, actorName },
  );
}

/**
 * Reabre una recepción cerrada con MOTIVO obligatorio:
 * 1. Verifica que la tarjeta destino esté vacía para no mezclar datos.
 * 2. Reserva (borra) el cierre en `recepcion_cierres` (con rollback si algo falla).
 * 3. Revierte la entrada de neto seco en inventario (si entró al cerrarse), dejando el motivo.
 * 4. Restaura todas las tablas de la tarjeta desde `cierre.datos`.
 * 5. Registra el evento y motivo en auditoría (best-effort).
 */
export async function reabrirCierre(
  cierre: RecepcionCierre,
  input: { motivo: string; actor: string; actorName?: string | null },
): Promise<void> {
  const motivo = (input.motivo ?? '').trim();
  if (motivo.length < 3) {
    throw new Error('Debes indicar el motivo por el cual se vuelve a abrir la recepción.');
  }
  const grupoId = cierre.grupo_id;
  if (!grupoId) {
    throw new Error('Este cierre no tiene una tarjeta de recepción asociada.');
  }

  // 1) Guard: la tarjeta destino debe estar vacía
  const tablasCheck = ['recepciones', 'recepcion_pesajes', 'recepcion_conciliaciones', 'recepcion_totales'] as const;
  for (const t of tablasCheck) {
    const { count, error } = await supabase
      .from(t)
      .select('id', { count: 'exact', head: true })
      .eq('grupo_id', grupoId);
    if (error) throw error;
    if ((count ?? 0) > 0) {
      throw new Error(`La tarjeta «${cierre.grupo_nombre || 'Recepción'}» ya tiene datos cargados en curso. Ciérrala o vacíala antes de reabrir la Recepción N° ${cierre.numero}.`);
    }
  }

  // 2) Reserva atómica del cierre
  const { data: tomado, error: eTom } = await supabase
    .from('recepcion_cierres')
    .delete()
    .eq('id', cierre.id)
    .select('*');
  if (eTom) throw eTom;
  if (!tomado?.length) {
    throw new Error(`La Recepción N° ${cierre.numero} ya fue reabierta por otra persona. Actualiza la pantalla.`);
  }
  const filaRespaldo = tomado[0];

  try {
    // 3) Revertir entrada al inventario del neto seco si aplicó al cerrar
    if (cierre.neto_seco_mov_id && cierre.almacen_neto && num(cierre.neto_seco) > 0) {
      const productoId = await productoResguardoId(cierre.almacen_neto);
      await registrarMovimiento({
        producto_id: productoId,
        tipo: 'salida',
        delta: -num(cierre.neto_seco),
        almacen: cierre.almacen_neto,
        actor: input.actor || 'sistema',
        actor_name: input.actorName ?? null,
        ref_tipo: 'recepcion_reabrir',
        ref_id: String(cierre.numero),
        detalle: `Reversión por reapertura Recepción N° ${cierre.numero} (${cierre.grupo_nombre || 'Recepción'}) · Motivo: ${motivo}`,
        precio_unitario: null,
      });
    }

    // 4) Restaurar todas las tablas de la tarjeta desde `cierre.datos`
    const d = (cierre.datos ?? {}) as {
      recepciones?: Array<Record<string, unknown>>;
      analisis?: Array<Record<string, unknown>>;
      humProv?: Array<Record<string, unknown>>;
      humFinal?: Array<Record<string, unknown>>;
      pesajes?: Array<Record<string, unknown>>;
      conciliaciones?: Array<Record<string, unknown>>;
      totales?: Array<Record<string, unknown>>;
    };
    const restaurarTabla = async (tabla: string, filas?: Array<Record<string, unknown>>) => {
      if (!Array.isArray(filas) || !filas.length) return;
      const limpias = filas.map((f) => ({ ...f, grupo_id: grupoId }));
      const { error } = await supabase.from(tabla).insert(limpias as never);
      if (error) throw error;
    };

    await restaurarTabla('recepciones', d.recepciones);
    await restaurarTabla('recepcion_analisis', d.analisis);
    await restaurarTabla('recepcion_humedad_prov', d.humProv);
    await restaurarTabla('recepcion_humedad_final', d.humFinal);
    await restaurarTabla('recepcion_pesajes', d.pesajes);
    await restaurarTabla('recepcion_conciliaciones', d.conciliaciones);
    await restaurarTabla('recepcion_totales', d.totales);

    // 5) Auditoría puntual + motivo de reapertura
    await registrarActividadRecepcion(
      {
        tabla: 'recepcion_cierres',
        registroId: cierre.id,
        grupoId,
        grupoNombre: cierre.grupo_nombre,
        accion: 'reabrio',
        seccion: 'Reaperturas',
        resumen: `Recepción N° ${cierre.numero}`,
        detalle: `Motivo: ${motivo}`,
      },
      { actor: input.actor, actorName: input.actorName },
    );
    try {
      await supabase.from('audit_log').insert({
        actor: input.actor,
        actor_name: input.actorName ?? null,
        accion: 'reabrir_recepcion',
        entidad: 'recepcion_cierres',
        entidad_id: cierre.id,
        detalle: `Reapertura Recepción N° ${cierre.numero} (${cierre.grupo_nombre || ''}) · Motivo: ${motivo}`,
      } as never);
    } catch { /* best-effort */ }
  } catch (err) {
    // Rollback best-effort si falló la restauración
    try { await limpiarDatosGrupo(grupoId); } catch { /* best-effort */ }
    try { await supabase.from('recepcion_cierres').insert(filaRespaldo as never); } catch { /* best-effort */ }
    throw err;
  }
}
