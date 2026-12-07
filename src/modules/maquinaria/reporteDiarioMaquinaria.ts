/* ============================================================
   Mineral Group Guayana · Control de Maquinaria · Reporte del Día (WhatsApp)
   Consolida altas de equipos, mantenimientos, órdenes de servicio,
   cambios de estado, lecturas, lavados y resumen documental en Caracas (-04:00).
   ============================================================ */
import { fechaEnCaracas, formatoFechaCorta } from '@/shared/lib/recordatorioJornada';
import { ESTADOS_EQUIPO, ORDEN_ESTADOS } from './flota';
import type { MaquinariaEquipo } from './maquinariaEquipos.repository';
import type { MantenimientoMaquinaria } from './maquinariaMant.repository';
import type { EventoEstado, LavadoEquipo, OrdenServicio } from './flota.repository';
import type { DocumentoEquipo } from './maquinariaDocumentos.repository';

export type EquipoJornada = Pick<MaquinariaEquipo, 'id' | 'equipo' | 'placa' | 'propietario' | 'created_at' | 'created_by'>;
export type DocumentoJornada = Pick<DocumentoEquipo, 'id' | 'equipo_id' | 'created_at' | 'updated_at'>;

export interface LecturaJornada {
  id: string;
  equipo_id: string;
  fecha: string;
  created_at: string;
  horometro: number | null;
  kilometraje: number | null;
  nota: string | null;
  es_correccion: boolean;
  actor: string | null;
  actor_name: string | null;
}

export interface DatosJornadaMaquinaria {
  equipos: EquipoJornada[];
  mantenimientos: MantenimientoMaquinaria[];
  ordenes: OrdenServicio[];
  estados: EventoEstado[];
  lavados: LavadoEquipo[];
  lecturas: LecturaJornada[];
  documentos: DocumentoJornada[];
}

export const CATEGORIAS_JORNADA = {
  alta: 'Altas de equipos',
  mantenimiento: 'Mantenimientos',
  orden: 'Órdenes de servicio',
  estado: 'Cambios de estado',
  lectura: 'Lecturas',
  lavado: 'Lavados',
  documento: 'Documentación',
};

export type CategoriaJornada = keyof typeof CATEGORIAS_JORNADA;

export interface ActividadMaquinaria {
  id: string;
  equipoId: string;
  categoria: CategoriaJornada;
  instante: string;
  detalle: string;
  actor: string | null;
  correo?: string | null;
  titulo?: string;
  estado?: string;
  responsable?: string | null;
  fechaActividad?: string;
  estadoActual?: boolean;
}

const limpio = (s?: string | null) => (s || '').replace(/[\r\n]+/g, ' ').trim();
const medidores = (r: { horometro: number | null; kilometraje: number | null }) =>
  [
    r.horometro != null ? `Horómetro: ${Number(r.horometro).toLocaleString('es-VE')} h` : '',
    r.kilometraje != null ? `Odómetro: ${Number(r.kilometraje).toLocaleString('es-VE')} km` : '',
  ]
    .filter(Boolean)
    .join(' · ');
const tipoVisible = (s?: string | null) => limpio(s).replace(/_/g, ' ');

/** Documentos únicos, según carga y última actualización; sin detalles de archivos. */
export function resumirDocumentosJornada(
  documentos: readonly DocumentoJornada[],
  fecha: string,
  equipoId = '',
): { cargados: number; editados: number; equipoIds: string[] } {
  let cargados = 0;
  let editados = 0;
  const equipos = new Set<string>();
  for (const d of new Map(documentos.map((d) => [d.id, d])).values()) {
    if (equipoId && d.equipo_id !== equipoId) continue;
    const carga = fechaEnCaracas(d.created_at) === fecha;
    // updated_at se inicializa también al insertar: eso no es una edición.
    const edicion =
      !!d.updated_at &&
      fechaEnCaracas(d.updated_at) === fecha &&
      new Date(d.updated_at).getTime() > new Date(d.created_at).getTime();
    if (carga) cargados++;
    if (edicion) editados++;
    if (carga || edicion) equipos.add(d.equipo_id);
  }
  return { cargados, editados, equipoIds: [...equipos] };
}

/** Actividad registrada en la jornada VE; las fechas operativas distintas se hacen visibles. */
export function actividadesDeJornada(datos: DatosJornadaMaquinaria, fecha: string): ActividadMaquinaria[] {
  const out: ActividadMaquinaria[] = [];
  const agregar = (a: ActividadMaquinaria, operativa?: string | null) => {
    if (fechaEnCaracas(a.instante) !== fecha) return;
    const diaOperacion = operativa?.includes('T') ? fechaEnCaracas(operativa) : operativa?.slice(0, 10);
    out.push({ ...a, fechaActividad: diaOperacion && diaOperacion !== fecha ? diaOperacion : undefined });
  };
  for (const e of datos.equipos) {
    agregar({
      id: `alta:${e.id}`,
      equipoId: e.id,
      categoria: 'alta',
      instante: e.created_at,
      detalle: 'Equipo registrado en la flota',
      actor: e.created_by,
      correo: e.created_by,
    });
  }
  for (const m of datos.mantenimientos) {
    agregar(
      {
        id: `mantenimiento:${m.id}`,
        equipoId: m.equipo_id,
        categoria: 'mantenimiento',
        instante: m.created_at,
        responsable: m.mecanico,
        detalle: [
          'Mantenimiento',
          (m.tipos?.length ? m.tipos : [m.tipo]).map(tipoVisible).filter(Boolean).join(', '),
          limpio(m.trabajo),
          limpio(m.pieza),
          medidores(m),
          limpio(m.observacion),
        ]
          .filter(Boolean)
          .join(' · '),
        actor: m.actor_name || m.created_by,
        correo: m.created_by,
      },
      m.fecha,
    );
  }
  for (const o of datos.ordenes) {
    const estado = ORDEN_ESTADOS[o.estado]?.label || tipoVisible(o.estado);
    const trabajo =
      [
        limpio(o.descripcion),
        o.trabajos?.map(tipoVisible).join(', '),
        o.intervenciones?.map(tipoVisible).join(', '),
        medidores(o),
      ]
        .filter(Boolean)
        .join('; ') || tipoVisible(o.tipo);
    const contexto = { estado, estadoActual: true, responsable: o.responsable };
    agregar({
      id: `orden-alta:${o.id}`,
      equipoId: o.equipo_id,
      categoria: 'orden',
      instante: o.created_at,
      titulo: `Orden creada · ${o.codigo}`,
      detalle: trabajo,
      actor: o.actor_name || o.created_by,
      correo: o.created_by,
      ...contexto,
    });
    if (o.cerrada_at) {
      agregar({
        id: `orden-cierre:${o.id}`,
        equipoId: o.equipo_id,
        categoria: 'orden',
        instante: o.cerrada_at,
        titulo: `Orden cerrada · ${o.codigo}`,
        detalle: [limpio(o.nota_cierre), trabajo].filter(Boolean).join('; '),
        actor: null,
        ...contexto,
      });
    }
    // updated_at es la última modificación disponible; no se inventan transiciones intermedias.
    if (
      o.updated_at &&
      fechaEnCaracas(o.updated_at) !== fechaEnCaracas(o.created_at) &&
      (!o.cerrada_at || fechaEnCaracas(o.updated_at) !== fechaEnCaracas(o.cerrada_at))
    ) {
      agregar({
        id: `orden-cambio:${o.id}`,
        equipoId: o.equipo_id,
        categoria: 'orden',
        instante: o.updated_at,
        titulo: `Orden actualizada · ${o.codigo}`,
        detalle: trabajo,
        actor: null,
        ...contexto,
      });
    }
  }
  for (const e of datos.estados) {
    agregar({
      id: `estado:${e.id}`,
      equipoId: e.equipo_id,
      categoria: 'estado',
      instante: e.created_at,
      estado: ESTADOS_EQUIPO[e.estado]?.label || tipoVisible(e.estado),
      detalle: [
        'Estado',
        e.estado_anterior ? tipoVisible(e.estado_anterior) : '',
        ESTADOS_EQUIPO[e.estado]?.label || tipoVisible(e.estado),
        limpio(e.motivo),
        limpio(e.nota),
        e.material ? `Pendiente: ${limpio(e.material)}` : '',
      ]
        .filter(Boolean)
        .join(' · '),
      actor: e.actor_name || e.actor,
      correo: e.actor,
    });
  }
  for (const l of datos.lecturas) {
    agregar(
      {
        id: `lectura:${l.id}`,
        equipoId: l.equipo_id,
        categoria: 'lectura',
        instante: l.created_at,
        detalle: [l.es_correccion ? 'Corrección de lectura' : 'Lectura registrada', medidores(l), limpio(l.nota)]
          .filter(Boolean)
          .join(' · '),
        actor: l.actor_name || l.actor,
        correo: l.actor,
      },
      l.fecha,
    );
  }
  for (const l of datos.lavados) {
    agregar(
      {
        id: `lavado:${l.id}`,
        equipoId: l.equipo_id,
        categoria: 'lavado',
        instante: l.created_at,
        responsable: l.responsable,
        detalle: ['Lavado', tipoVisible(l.tipo), medidores(l), limpio(l.nota)].filter(Boolean).join(' · '),
        actor: l.actor_name || l.actor,
        correo: l.actor,
      },
      l.fecha,
    );
  }
  return [...new Map(out.map((a) => [a.id, a])).values()].sort(
    (a, b) => new Date(a.instante).getTime() - new Date(b.instante).getTime() || a.id.localeCompare(b.id),
  );
}

export function armarReporteDiarioMaquinaria(
  datos: DatosJornadaMaquinaria,
  fecha: string,
  equipoId = '',
  categorias: ReadonlySet<CategoriaJornada> = new Set(Object.keys(CATEGORIAS_JORNADA) as CategoriaJornada[]),
  resolverActor: (guardado: string | null, correo?: string | null) => string = (guardado, correo) => limpio(guardado || correo),
): { texto: string; registros: number; equipos: number } {
  const actividades = actividadesDeJornada(datos, fecha).filter(
    (a) => (!equipoId || a.equipoId === equipoId) && categorias.has(a.categoria),
  );
  const documentos = resumirDocumentosJornada(categorias.has('documento') ? datos.documentos : [], fecha, equipoId);
  const totalActividad = actividades.length + documentos.cargados + documentos.editados;
  const ids = [...new Set([...actividades.map((a) => a.equipoId), ...documentos.equipoIds])];
  const equipos = new Map(datos.equipos.map((e) => [e.id, e]));
  const lineas = [
    '📲 *REPORTE DEL DÍA · CONTROL DE MAQUINARIA Y VEHÍCULOS*',
    `📅 Fecha: ${formatoFechaCorta(fecha)}`,
    '📝 Actividad registrada en el sistema en la fecha seleccionada.',
    `🚜 Equipos con actividad: ${ids.length} · Eventos: ${totalActividad}`,
    equipoId ? `🔎 Equipo: ${limpio(equipos.get(equipoId)?.equipo) || 'Equipo seleccionado'}` : '🔎 Todos los equipos',
    `📋 Incluye: ${[...categorias].map((c) => CATEGORIAS_JORNADA[c]).join(', ') || 'ninguna categoría'}`,
  ];
  for (const c of Object.keys(CATEGORIAS_JORNADA) as CategoriaJornada[]) {
    const n = actividades.filter((a) => a.categoria === c).length;
    if (n) lineas.push(`📌 ${CATEGORIAS_JORNADA[c]}: ${n}${c === 'orden' ? ' eventos' : ''}`);
  }
  if (categorias.has('documento')) {
    lineas.push(`📎 Documentación: cargas ${documentos.cargados} · actualizaciones ${documentos.editados} · equipos ${documentos.equipoIds.length}.`);
  }
  if (!totalActividad) lineas.push('', '✅ Sin actividad registrada para la fecha y los filtros seleccionados.');
  const titulos: Record<CategoriaJornada, string> = {
    alta: 'Alta de equipo',
    mantenimiento: 'Mantenimiento',
    orden: 'Orden de servicio',
    estado: 'Cambio de estado',
    lectura: 'Lectura',
    lavado: 'Lavado',
    documento: 'Documentación',
  };
  const nombreLegible = (guardado: string | null, correo?: string | null, ausente = 'No registrado') => {
    const resuelto = limpio(resolverActor(guardado, correo));
    return resuelto.includes('@') || /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(resuelto)
      ? 'Nombre no disponible'
      : resuelto || ausente;
  };
  actividades.forEach((a, indice) => {
    const e = equipos.get(a.equipoId);
    const hora = new Intl.DateTimeFormat('es-VE', { timeZone: 'America/Caracas', hour: '2-digit', minute: '2-digit' }).format(
      new Date(a.instante),
    );
    lineas.push(
      '',
      `*${indice + 1}. ${a.titulo || titulos[a.categoria]}*`,
      `Estado${a.estadoActual ? ' actual' : ''}: ${a.estado || 'Registrado'}`,
      `Equipo: ${limpio(e?.equipo) || 'Equipo no disponible'}${e?.placa ? ` · ${limpio(e.placa)}` : ''}`,
      `Actividad: ${a.detalle || 'Sin detalle adicional'}`,
      `Responsable: ${nombreLegible(a.responsable || null)}`,
      `Registrado por: ${nombreLegible(a.actor, a.correo, 'Autor no registrado')}`,
      `Hora: ${hora}`,
    );
    if (a.fechaActividad) lineas.push(`Fecha de actividad: ${formatoFechaCorta(a.fechaActividad)}`);
  });
  return { texto: lineas.join('\n'), registros: totalActividad, equipos: ids.length };
}
