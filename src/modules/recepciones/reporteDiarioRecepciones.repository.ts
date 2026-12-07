/* ============================================================
   Mineral Group Guayana · Recepciones · Repositorio de Jornada
   Combina la bitácora puntual (`recepcion_actividad_log`, que captura
   creó / modificó / eliminó / cerró / reabrió / copias guardadas)
   con una lectura de respaldo de las tablas operativas del día en curso
   para que la actividad previa a la migración también quede visible sin duplicados.
   ============================================================ */
import type { PostgrestError } from '@supabase/supabase-js';
import { supabase } from '@/shared/lib/supabase';
import { todasLasFilas } from '@/shared/lib/todasLasFilas';
import { fechaEnCaracas } from '@/shared/lib/recordatorioJornada';
import type {
  AccionActividadRecepcion,
  CentroRecepcionDiario,
  DatosJornadaRecepciones,
  EventoActividadRecepcion,
} from './reporteDiarioRecepciones';

export function rangoJornadaRecepciones(fecha: string): { desde: string; hasta: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) throw new Error('Selecciona una fecha válida.');
  const inicio = new Date(`${fecha}T00:00:00-04:00`);
  if (!Number.isFinite(inicio.getTime()) || inicio.toISOString().slice(0, 10) !== fecha) {
    throw new Error('Selecciona una fecha válida.');
  }
  return { desde: inicio.toISOString(), hasta: new Date(inicio.getTime() + 86400000).toISOString() };
}

const fmtKg = (n: unknown): string => {
  const v = Number(n);
  if (!Number.isFinite(v)) return '0,00 kg';
  return `${v.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kg`;
};

function esTablaInexistente(e: unknown): boolean {
  if (!e || typeof e !== 'object') return false;
  const err = e as { code?: string; message?: string };
  return err.code === '42P01' || err.code === 'PGRST205' || /does not exist|schema cache/i.test(String(err.message ?? ''));
}

const tsEnRango = (ts: string | null | undefined, fecha: string) => (ts ? fechaEnCaracas(ts) === fecha : false);
const fueEditadoDespues = (created: string | null | undefined, updated: string | null | undefined) =>
  Boolean(created && updated && new Date(updated).getTime() > new Date(created).getTime() + 1000);

interface FilaBitacora {
  id: string;
  tabla: string;
  registro_id: string | null;
  grupo_id: string | null;
  grupo_nombre: string | null;
  accion: AccionActividadRecepcion;
  seccion: string;
  resumen: string;
  detalle: string | null;
  actor: string | null;
  actor_name: string | null;
  created_at: string;
}

export async function cargarJornadaRecepciones(fecha: string): Promise<DatosJornadaRecepciones> {
  const { desde, hasta } = rangoJornadaRecepciones(fecha);

  async function leer<T>(tabla: string, campo?: string, columnas = '*'): Promise<T[]> {
    return todasLasFilas<T>((inicio, fin) => {
      let q = supabase.from(tabla).select(columnas).order('created_at', { ascending: true });
      if (campo) q = q.gte(campo, desde).lt(campo, hasta);
      return q.range(inicio, fin) as unknown as PromiseLike<{ data: T[] | null; error: PostgrestError | null }>;
    });
  }

  async function leerRangoCreadoOActualizado<T extends { id: string }>(tabla: string, columnas = '*'): Promise<T[]> {
    const [creados, actualizados] = await Promise.all([
      leer<T>(tabla, 'created_at', columnas).catch((e) => {
        if (esTablaInexistente(e)) return [] as T[];
        throw e;
      }),
      leer<T>(tabla, 'updated_at', columnas).catch((e) => {
        if (esTablaInexistente(e)) return [] as T[];
        throw e;
      }),
    ]);
    return [...new Map([...creados, ...actualizados].map((r) => [r.id, r])).values()];
  }

  const gruposRaw = await todasLasFilas<{ id: string; nombre: string; es_general: boolean; created_at: string; updated_at: string | null; actor: string | null; actor_name: string | null }>((inicio, fin) =>
    supabase
      .from('recepcion_grupos')
      .select('id,nombre,es_general,created_at,updated_at,actor,actor_name')
      .order('es_general', { ascending: false })
      .order('orden', { ascending: true })
      .range(inicio, fin) as unknown as PromiseLike<{
        data: { id: string; nombre: string; es_general: boolean; created_at: string; updated_at: string | null; actor: string | null; actor_name: string | null }[] | null;
        error: PostgrestError | null;
      }>,
  );

  const grupos: CentroRecepcionDiario[] = gruposRaw.map((g) => ({
    id: g.id,
    nombre: g.nombre,
    esGeneral: g.es_general,
  }));

  let usandoBitacora = true;
  let bitacoraRows: FilaBitacora[] = [];
  try {
    bitacoraRows = await leer<FilaBitacora>('recepcion_actividad_log', 'created_at');
  } catch (e) {
    if (esTablaInexistente(e)) {
      usandoBitacora = false;
    } else {
      throw e;
    }
  }

  const eventosBitacora: EventoActividadRecepcion[] = bitacoraRows.map((b) => ({
    id: `log:${b.id}`,
    tabla: b.tabla,
    registroId: b.registro_id,
    grupoId: b.grupo_id,
    grupoNombre: b.grupo_nombre,
    accion: b.accion,
    seccion: b.seccion,
    resumen: b.resumen,
    detalle: b.detalle,
    actor: b.actor,
    actorName: b.actor_name,
    instante: b.created_at,
  }));

  const yaRegistrado = new Set(
    eventosBitacora
      .filter((e) => e.registroId)
      .map((e) => `${e.tabla}:${e.registroId}:${e.accion}`),
  );

  // Respaldo de filas vivas en el rango (cubre actividad ocurrida antes de aplicar la tabla de bitácora)
  const [
    recepciones,
    pesajes,
    analisis,
    humProv,
    humFinal,
    conciliaciones,
    totales,
    cierres,
    snapshots,
  ] = await Promise.all([
    leerRangoCreadoOActualizado<{ id: string; grupo_id: string | null; item: number; peso_kg: number; procedencia: string; actor: string | null; actor_name: string | null; created_at: string; updated_at: string | null }>(
      'recepciones',
      'id,grupo_id,item,peso_kg,procedencia,actor,actor_name,created_at,updated_at',
    ),
    leerRangoCreadoOActualizado<{ id: string; grupo_id: string | null; item: number; total_neto_humedo: number | null; total_neto_seco: number | null; actor: string | null; actor_name: string | null; created_at: string; updated_at: string | null }>(
      'recepcion_pesajes',
      'id,grupo_id,item,total_neto_humedo,total_neto_seco,actor,actor_name,created_at,updated_at',
    ),
    leerRangoCreadoOActualizado<{ id: string; grupo_id: string | null; n_analisis: number; procedencia: string | null; actor: string | null; actor_name: string | null; created_at: string; updated_at: string | null }>(
      'recepcion_analisis',
      'id,grupo_id,n_analisis,procedencia,actor,actor_name,created_at,updated_at',
    ),
    leerRangoCreadoOActualizado<{ id: string; grupo_id: string | null; orden: number; pct_humedad: number | null; actor: string | null; actor_name: string | null; created_at: string; updated_at: string | null }>(
      'recepcion_humedad_prov',
      'id,grupo_id,orden,pct_humedad,actor,actor_name,created_at,updated_at',
    ),
    leerRangoCreadoOActualizado<{ id: string; grupo_id: string | null; procedencia: string | null; pct_humedad: number | null; actor: string | null; actor_name: string | null; created_at: string; updated_at: string | null }>(
      'recepcion_humedad_final',
      'id,grupo_id,procedencia,pct_humedad,actor,actor_name,created_at,updated_at',
    ),
    leerRangoCreadoOActualizado<{ id: string; grupo_id: string | null; numero: number; total_reportado: number | null; actor: string | null; actor_name: string | null; created_at: string; updated_at: string | null }>(
      'recepcion_conciliaciones',
      'id,grupo_id,numero,total_reportado,actor,actor_name,created_at,updated_at',
    ),
    leerRangoCreadoOActualizado<{ id: string; grupo_id: string | null; numero: number; total_sno2_final: number | null; actor: string | null; actor_name: string | null; created_at: string; updated_at: string | null }>(
      'recepcion_totales',
      'id,grupo_id,numero,total_sno2_final,actor,actor_name,created_at,updated_at',
    ),
    leer<{ id: string; grupo_id: string | null; grupo_nombre: string | null; numero: number; neto_seco: number | null; actor: string | null; actor_name: string | null; created_at: string }>(
      'recepcion_cierres',
      'created_at',
      'id,grupo_id,grupo_nombre,numero,neto_seco,actor,actor_name,created_at',
    ).catch((e) => (esTablaInexistente(e) ? [] : Promise.reject(e))),
    leer<{ id: string; numero: number; total_kg: number | null; total_seco: number | null; n_centros: number | null; datos: { numeroRecepcion?: number | null } | null; actor: string | null; actor_name: string | null; created_at: string }>(
      'recepcion_resumen_snapshots',
      'created_at',
      'id,numero,total_kg,total_seco,n_centros,datos,actor,actor_name,created_at',
    ).catch((e) => (esTablaInexistente(e) ? [] : Promise.reject(e))),
  ]);

  const sintetizados: EventoActividadRecepcion[] = [];
  const pushFallback = (ev: Omit<EventoActividadRecepcion, 'id'>) => {
    const key = `${ev.tabla}:${ev.registroId ?? ''}:${ev.accion}`;
    if (ev.registroId && yaRegistrado.has(key)) return;
    yaRegistrado.add(key);
    sintetizados.push({ ...ev, id: `fb:${key}:${ev.instante}` });
  };

  for (const g of gruposRaw) {
    if (g.es_general) continue;
    if (tsEnRango(g.created_at, fecha)) {
      pushFallback({
        tabla: 'recepcion_grupos',
        registroId: g.id,
        grupoId: g.id,
        grupoNombre: g.nombre,
        accion: 'creo',
        seccion: 'Centros',
        resumen: `Centro «${g.nombre}»`,
        actor: g.actor,
        actorName: g.actor_name,
        instante: g.created_at,
      });
    }
    if (tsEnRango(g.updated_at, fecha) && fueEditadoDespues(g.created_at, g.updated_at)) {
      pushFallback({
        tabla: 'recepcion_grupos',
        registroId: g.id,
        grupoId: g.id,
        grupoNombre: g.nombre,
        accion: 'modifico',
        seccion: 'Centros',
        resumen: `Centro «${g.nombre}»`,
        actor: g.actor,
        actorName: g.actor_name,
        instante: g.updated_at!,
      });
    }
  }

  for (const r of recepciones) {
    const res = `Ítem #${r.item} · ${fmtKg(r.peso_kg)}${r.procedencia ? ` · ${r.procedencia}` : ''}`;
    if (tsEnRango(r.created_at, fecha)) {
      pushFallback({ tabla: 'recepciones', registroId: r.id, grupoId: r.grupo_id, accion: 'creo', seccion: 'Recepciones', resumen: res, actor: r.actor, actorName: r.actor_name, instante: r.created_at });
    }
    if (tsEnRango(r.updated_at, fecha) && fueEditadoDespues(r.created_at, r.updated_at)) {
      pushFallback({ tabla: 'recepciones', registroId: r.id, grupoId: r.grupo_id, accion: 'modifico', seccion: 'Recepciones', resumen: res, actor: r.actor, actorName: r.actor_name, instante: r.updated_at! });
    }
  }

  for (const p of pesajes) {
    const res = `Pesaje Ítem #${p.item} · Húmedo ${fmtKg(p.total_neto_humedo)} · Seco ${fmtKg(p.total_neto_seco)}`;
    if (tsEnRango(p.created_at, fecha)) {
      pushFallback({ tabla: 'recepcion_pesajes', registroId: p.id, grupoId: p.grupo_id, accion: 'creo', seccion: 'Pesajes', resumen: res, actor: p.actor, actorName: p.actor_name, instante: p.created_at });
    }
    if (tsEnRango(p.updated_at, fecha) && fueEditadoDespues(p.created_at, p.updated_at)) {
      pushFallback({ tabla: 'recepcion_pesajes', registroId: p.id, grupoId: p.grupo_id, accion: 'modifico', seccion: 'Pesajes', resumen: res, actor: p.actor, actorName: p.actor_name, instante: p.updated_at! });
    }
  }

  for (const a of analisis) {
    const res = `Análisis #${a.n_analisis}${a.procedencia ? ` · ${a.procedencia}` : ''}`;
    if (tsEnRango(a.created_at, fecha)) {
      pushFallback({ tabla: 'recepcion_analisis', registroId: a.id, grupoId: a.grupo_id, accion: 'creo', seccion: 'Laboratorio', resumen: res, actor: a.actor, actorName: a.actor_name, instante: a.created_at });
    }
    if (tsEnRango(a.updated_at, fecha) && fueEditadoDespues(a.created_at, a.updated_at)) {
      pushFallback({ tabla: 'recepcion_analisis', registroId: a.id, grupoId: a.grupo_id, accion: 'modifico', seccion: 'Laboratorio', resumen: res, actor: a.actor, actorName: a.actor_name, instante: a.updated_at! });
    }
  }

  for (const h of humProv) {
    const res = `Humedad prov. #${h.orden}${h.pct_humedad != null ? ` · ${Number(h.pct_humedad).toLocaleString('es-VE', { maximumFractionDigits: 2 })}%` : ''}`;
    if (tsEnRango(h.created_at, fecha)) {
      pushFallback({ tabla: 'recepcion_humedad_prov', registroId: h.id, grupoId: h.grupo_id, accion: 'creo', seccion: 'Humedad prov.', resumen: res, actor: h.actor, actorName: h.actor_name, instante: h.created_at });
    }
    if (tsEnRango(h.updated_at, fecha) && fueEditadoDespues(h.created_at, h.updated_at)) {
      pushFallback({ tabla: 'recepcion_humedad_prov', registroId: h.id, grupoId: h.grupo_id, accion: 'modifico', seccion: 'Humedad prov.', resumen: res, actor: h.actor, actorName: h.actor_name, instante: h.updated_at! });
    }
  }

  for (const h of humFinal) {
    const res = `Humedad final${h.procedencia ? ` · ${h.procedencia}` : ''}${h.pct_humedad != null ? ` · ${Number(h.pct_humedad).toLocaleString('es-VE', { maximumFractionDigits: 2 })}%` : ''}`;
    if (tsEnRango(h.created_at, fecha)) {
      pushFallback({ tabla: 'recepcion_humedad_final', registroId: h.id, grupoId: h.grupo_id, accion: 'creo', seccion: 'Humedad final', resumen: res, actor: h.actor, actorName: h.actor_name, instante: h.created_at });
    }
    if (tsEnRango(h.updated_at, fecha) && fueEditadoDespues(h.created_at, h.updated_at)) {
      pushFallback({ tabla: 'recepcion_humedad_final', registroId: h.id, grupoId: h.grupo_id, accion: 'modifico', seccion: 'Humedad final', resumen: res, actor: h.actor, actorName: h.actor_name, instante: h.updated_at! });
    }
  }

  for (const c of conciliaciones) {
    const res = `Conciliación N° ${c.numero}${c.total_reportado != null ? ` · Reportado ${fmtKg(c.total_reportado)}` : ''}`;
    if (tsEnRango(c.created_at, fecha)) {
      pushFallback({ tabla: 'recepcion_conciliaciones', registroId: c.id, grupoId: c.grupo_id, accion: 'creo', seccion: 'Conciliación', resumen: res, actor: c.actor, actorName: c.actor_name, instante: c.created_at });
    }
    if (tsEnRango(c.updated_at, fecha) && fueEditadoDespues(c.created_at, c.updated_at)) {
      pushFallback({ tabla: 'recepcion_conciliaciones', registroId: c.id, grupoId: c.grupo_id, accion: 'modifico', seccion: 'Conciliación', resumen: res, actor: c.actor, actorName: c.actor_name, instante: c.updated_at! });
    }
  }

  for (const t of totales) {
    const res = `Totales N° ${t.numero}${t.total_sno2_final != null ? ` · SnO₂ final ${fmtKg(t.total_sno2_final)}` : ''}`;
    if (tsEnRango(t.created_at, fecha)) {
      pushFallback({ tabla: 'recepcion_totales', registroId: t.id, grupoId: t.grupo_id, accion: 'creo', seccion: 'Totales', resumen: res, actor: t.actor, actorName: t.actor_name, instante: t.created_at });
    }
    if (tsEnRango(t.updated_at, fecha) && fueEditadoDespues(t.created_at, t.updated_at)) {
      pushFallback({ tabla: 'recepcion_totales', registroId: t.id, grupoId: t.grupo_id, accion: 'modifico', seccion: 'Totales', resumen: res, actor: t.actor, actorName: t.actor_name, instante: t.updated_at! });
    }
  }

  for (const c of cierres) {
    pushFallback({
      tabla: 'recepcion_cierres',
      registroId: c.id,
      grupoId: c.grupo_id,
      grupoNombre: c.grupo_nombre,
      accion: 'cerro',
      seccion: 'Cierres',
      resumen: `Recepción N° ${c.numero}${c.neto_seco != null ? ` · Neto seco ${fmtKg(c.neto_seco)}` : ''}`,
      actor: c.actor,
      actorName: c.actor_name,
      instante: c.created_at,
    });
  }

  for (const s of snapshots) {
    const numRec = s.datos?.numeroRecepcion;
    pushFallback({
      tabla: 'recepcion_resumen_snapshots',
      registroId: s.id,
      grupoId: null,
      grupoNombre: 'RECEPCIÓN GENERAL',
      accion: 'guardo_copia',
      seccion: 'Recepciones guardadas',
      resumen: `Copia N° ${s.numero}${numRec != null ? ` (Recepción N° ${numRec})` : ''} · ${fmtKg(s.total_kg)}${s.n_centros != null ? ` · ${s.n_centros} centros` : ''}`,
      actor: s.actor,
      actorName: s.actor_name,
      instante: s.created_at,
    });
  }

  const eventos = [...eventosBitacora, ...sintetizados].sort(
    (a, b) => new Date(a.instante).getTime() - new Date(b.instante).getTime() || a.id.localeCompare(b.id),
  );

  return { grupos, eventos, usandoBitacora };
}
