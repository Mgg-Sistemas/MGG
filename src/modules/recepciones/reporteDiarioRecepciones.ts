/* ============================================================
   Mineral Group Guayana · Recepciones · Reporte del Día (WhatsApp)
   Detalla puntualmente la actividad del día (creó, modificó, eliminó,
   cerró, reabrió, guardó copia, eliminó copia) por centro de recepción
   o «No hubo actividad», en horario de Caracas (-04:00).
   ============================================================ */
import { fechaEnCaracas, formatoFechaCorta } from '@/shared/lib/recordatorioJornada';

export const ACCIONES_RECEPCION = {
  creo: { emoji: '➕', label: 'Creó' },
  modifico: { emoji: '✏', label: 'Modificó' },
  elimino: { emoji: '🗑', label: 'Eliminó' },
  cerro: { emoji: '🔒', label: 'Cerró' },
  reabrio: { emoji: '🔓', label: 'Reabrió' },
  guardo_copia: { emoji: '💾', label: 'Guardó copia' },
  elimino_copia: { emoji: '🗑', label: 'Eliminó copia' },
} as const;

export type AccionActividadRecepcion = keyof typeof ACCIONES_RECEPCION;

export const CLAVE_GENERAL_RECEPCION = '__general__';

export interface CentroRecepcionDiario {
  id: string;
  nombre: string;
  esGeneral?: boolean;
}

export interface EventoActividadRecepcion {
  id: string;
  tabla: string;
  registroId?: string | null;
  grupoId?: string | null;
  grupoNombre?: string | null;
  accion: AccionActividadRecepcion;
  seccion: string;
  resumen: string;
  detalle?: string | null;
  actor?: string | null;
  actorName?: string | null;
  instante: string;
}

export interface DatosJornadaRecepciones {
  grupos: CentroRecepcionDiario[];
  eventos: EventoActividadRecepcion[];
  usandoBitacora: boolean;
}

export interface ResumenCentroActividad {
  clave: string;
  nombre: string;
  eventosHoy: number;
}

export interface OpcionesReporteDiarioRecepciones {
  fechaVe: string;
  datos: DatosJornadaRecepciones;
  centrosSeleccionados?: ReadonlySet<string>;
  accionesSeleccionadas?: ReadonlySet<AccionActividadRecepcion>;
  resolverActor?: (guardado: string | null, correo?: string | null) => string;
}

export interface ResultadoReporteDiarioRecepciones {
  texto: string;
  totalEventos: number;
  centrosConActividad: number;
  centrosSinActividad: number;
  conteosPorAccion: Record<AccionActividadRecepcion, number>;
}

const limpio = (s?: string | null) => (s || '').replace(/[\r\n]+/g, ' ').trim();

const todasAcciones = (): Set<AccionActividadRecepcion> =>
  new Set(Object.keys(ACCIONES_RECEPCION) as AccionActividadRecepcion[]);

function claveCentroEvento(
  e: Pick<EventoActividadRecepcion, 'grupoId' | 'grupoNombre'>,
  grupos: readonly CentroRecepcionDiario[],
): { clave: string; nombre: string } {
  const general = grupos.find((g) => g.esGeneral);
  if (e.grupoId) {
    const found = grupos.find((g) => g.id === e.grupoId);
    if (found) return { clave: found.esGeneral ? CLAVE_GENERAL_RECEPCION : found.id, nombre: found.nombre };
    if (general && e.grupoId === general.id) return { clave: CLAVE_GENERAL_RECEPCION, nombre: general.nombre };
    return { clave: e.grupoId, nombre: limpio(e.grupoNombre) || 'Centro sin nombre' };
  }
  const nom = limpio(e.grupoNombre).toUpperCase();
  if (nom && !nom.includes('GENERAL')) {
    const porNombre = grupos.find((g) => !g.esGeneral && g.nombre.trim().toUpperCase() === nom);
    if (porNombre) return { clave: porNombre.id, nombre: porNombre.nombre };
    return { clave: `nombre:${nom}`, nombre: limpio(e.grupoNombre) };
  }
  return { clave: CLAVE_GENERAL_RECEPCION, nombre: general?.nombre || 'RECEPCIÓN GENERAL' };
}

/** Lista ordenada de centros seleccionables (General + tarjetas activas + centros históricos presentes hoy). */
export function listarCentrosReporteRecepciones(datos: DatosJornadaRecepciones, fechaVe: string): CentroRecepcionDiario[] {
  const mapa = new Map<string, CentroRecepcionDiario>();
  const general = datos.grupos.find((g) => g.esGeneral);
  mapa.set(CLAVE_GENERAL_RECEPCION, {
    id: CLAVE_GENERAL_RECEPCION,
    nombre: general?.nombre || 'RECEPCIÓN GENERAL',
    esGeneral: true,
  });
  for (const g of datos.grupos) {
    if (g.esGeneral) continue;
    mapa.set(g.id, { id: g.id, nombre: g.nombre, esGeneral: false });
  }
  for (const ev of datos.eventos) {
    if (fechaEnCaracas(ev.instante) !== fechaVe) continue;
    const { clave, nombre } = claveCentroEvento(ev, datos.grupos);
    if (!mapa.has(clave)) mapa.set(clave, { id: clave, nombre, esGeneral: clave === CLAVE_GENERAL_RECEPCION });
  }
  return [...mapa.values()];
}

export function actividadPorCentroRecepcion(
  datos: DatosJornadaRecepciones,
  fechaVe: string,
  acciones: ReadonlySet<AccionActividadRecepcion> = todasAcciones(),
): ResumenCentroActividad[] {
  const centros = listarCentrosReporteRecepciones(datos, fechaVe);
  const conteos = new Map<string, number>();
  for (const ev of datos.eventos) {
    if (fechaEnCaracas(ev.instante) !== fechaVe || !acciones.has(ev.accion)) continue;
    const { clave } = claveCentroEvento(ev, datos.grupos);
    conteos.set(clave, (conteos.get(clave) ?? 0) + 1);
  }
  return centros.map((c) => ({
    clave: c.id,
    nombre: c.nombre,
    eventosHoy: conteos.get(c.id) ?? 0,
  }));
}

function nombreActorLegible(
  guardado: string | null | undefined,
  correo: string | null | undefined,
  resolver?: (guardado: string | null, correo?: string | null) => string,
): string {
  const resuelto = limpio(resolver ? resolver(guardado ?? null, correo ?? null) : guardado || correo);
  if (!resuelto) return 'Autor no registrado';
  if (resuelto.includes('@') || /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(resuelto)) {
    return 'Nombre no disponible';
  }
  return resuelto;
}

export function armarReporteDiarioRecepciones(o: OpcionesReporteDiarioRecepciones): ResultadoReporteDiarioRecepciones {
  const acciones = o.accionesSeleccionadas ?? todasAcciones();
  const centrosCatalogo = listarCentrosReporteRecepciones(o.datos, o.fechaVe);
  const seleccionados =
    o.centrosSeleccionados && o.centrosSeleccionados.size > 0
      ? centrosCatalogo.filter((c) => o.centrosSeleccionados!.has(c.id))
      : o.centrosSeleccionados && o.centrosSeleccionados.size === 0
        ? []
        : centrosCatalogo;

  const conteosPorAccion: Record<AccionActividadRecepcion, number> = {
    creo: 0,
    modifico: 0,
    elimino: 0,
    cerro: 0,
    reabrio: 0,
    guardo_copia: 0,
    elimino_copia: 0,
  };

  const L: string[] = [
    '📲 *REPORTE DEL DÍA · RECEPCIONES DE CASITERITA*',
    `📅 Fecha: *${formatoFechaCorta(o.fechaVe)}*`,
  ];

  if (seleccionados.length === 0) {
    L.push('', 'ℹ️ Selecciona al menos un centro para generar el reporte.', '', '🏢 *MINERAL GROUP GUAYANA, C.A.*');
    return { texto: L.join('\n'), totalEventos: 0, centrosConActividad: 0, centrosSinActividad: 0, conteosPorAccion };
  }

  const alcance =
    seleccionados.length === centrosCatalogo.length
      ? `Todos los centros (${seleccionados.length})`
      : seleccionados.length === 1
        ? seleccionados[0].nombre
        : `${seleccionados.length} centros seleccionados`;
  L.push(`🏭 Alcance: *${alcance}*`);

  const idsSel = new Set(seleccionados.map((c) => c.id));
  const eventosFiltrados = [...new Map(o.datos.eventos.map((e) => [e.id, e])).values()]
    .filter((ev) => {
      if (fechaEnCaracas(ev.instante) !== o.fechaVe) return false;
      if (!acciones.has(ev.accion)) return false;
      const { clave } = claveCentroEvento(ev, o.datos.grupos);
      return idsSel.has(clave);
    })
    .sort((a, b) => new Date(a.instante).getTime() - new Date(b.instante).getTime() || a.id.localeCompare(b.id));

  const porCentro = new Map<string, EventoActividadRecepcion[]>();
  const porUsuario = new Map<string, number>();

  for (const ev of eventosFiltrados) {
    conteosPorAccion[ev.accion] += 1;
    const { clave } = claveCentroEvento(ev, o.datos.grupos);
    const lista = porCentro.get(clave) ?? [];
    lista.push(ev);
    porCentro.set(clave, lista);
    const actorTxt = nombreActorLegible(ev.actorName, ev.actor, o.resolverActor);
    porUsuario.set(actorTxt, (porUsuario.get(actorTxt) ?? 0) + 1);
  }

  const activos = seleccionados.filter((c) => (porCentro.get(c.id)?.length ?? 0) > 0);
  const inactivos = seleccionados.filter((c) => (porCentro.get(c.id)?.length ?? 0) === 0);

  if (eventosFiltrados.length === 0) {
    L.push('', '⏸️ *No hubo actividad registrada* para la fecha y los centros seleccionados.');
  } else {
    const partesAccion = (Object.keys(ACCIONES_RECEPCION) as AccionActividadRecepcion[])
      .filter((k) => conteosPorAccion[k] > 0)
      .map((k) => `${ACCIONES_RECEPCION[k].emoji} ${ACCIONES_RECEPCION[k].label}: *${conteosPorAccion[k]}*`);
    L.push('', `📊 *Resumen de actividad (${eventosFiltrados.length} ${eventosFiltrados.length === 1 ? 'movimiento' : 'movimientos'})*`);
    if (partesAccion.length > 0) L.push(partesAccion.join(' · '));
  }

  // Detalle puntual por cada centro activo
  for (const c of activos) {
    const evs = porCentro.get(c.id) ?? [];
    L.push('', `🏭 *${c.nombre}* (${evs.length} ${evs.length === 1 ? 'actividad' : 'actividades'})`);
    for (const ev of evs) {
      const meta = ACCIONES_RECEPCION[ev.accion];
      const hora = new Intl.DateTimeFormat('es-VE', {
        timeZone: 'America/Caracas',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(ev.instante));
      const actorTxt = nombreActorLegible(ev.actorName, ev.actor, o.resolverActor);
      const secTxt = limpio(ev.seccion);
      const resTxt = limpio(ev.resumen) || 'Movimiento registrado';
      L.push(`${meta.emoji} *${meta.label}*${secTxt ? ` · ${secTxt}` : ''}: ${resTxt}`);
      if (limpio(ev.detalle)) L.push(`   📝 ${limpio(ev.detalle)}`);
      L.push(`   👤 ${actorTxt} · 🕒 ${hora}`);
    }
  }

  // Centros sin actividad declarados de forma explícita
  if (inactivos.length > 0) {
    L.push('', '⏸️ *Centros sin actividad en la jornada*');
    for (const c of inactivos) {
      L.push(`  ▫ *${c.nombre}*: No hubo actividad`);
    }
  }

  if (porUsuario.size > 0) {
    const uTxt = [...porUsuario.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([u, cnt]) => `${u} (${cnt})`)
      .join(', ');
    L.push('', `👥 Quién registró actividad: *${uTxt}*`);
  }

  L.push('', '🏢 *MINERAL GROUP GUAYANA, C.A.*');

  return {
    texto: L.join('\n'),
    totalEventos: eventosFiltrados.length,
    centrosConActividad: activos.length,
    centrosSinActividad: inactivos.length,
    conteosPorAccion,
  };
}
