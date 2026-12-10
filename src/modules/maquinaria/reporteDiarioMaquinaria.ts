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

export type EquipoJornada = Pick<MaquinariaEquipo, 'id' | 'equipo' | 'placa' | 'propietario' | 'created_at' | 'created_by'> & {
  tipo?: string | null;
  clase?: string | null;
  updated_at?: string | null;
};
export type DocumentoJornada = Pick<DocumentoEquipo, 'id' | 'equipo_id' | 'created_at' | 'updated_at'>;
export interface HistoricoJornada {
  id: string;
  equipo_id: string;
  tipo_reporte: string;
  codigo?: string | null;
  servicio_realizado?: string | null;
  tipo_mantenimiento?: string | null;
  created_at: string;
  updated_at?: string | null;
  created_by?: string | null;
  actor_name?: string | null;
}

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
  historicos?: HistoricoJornada[];
}

export const CATEGORIAS_JORNADA = {
  alta: 'Altas de equipos',
  actualizacion: 'Actualizaciones de equipos',
  mantenimiento: 'Mantenimientos',
  orden: 'Órdenes de servicio',
  estado: 'Cambios de estado',
  lectura: 'Lecturas',
  lavado: 'Lavados',
  documento: 'Documentación',
};

export type CategoriaJornada = keyof typeof CATEGORIAS_JORNADA;
export interface ResumenUsuarioDiario {
  usuario: string;
  cargados: number;
  actualizados: number;
  mantenimientos: number;
  ordenes: number;
  estados: number;
  lecturas: number;
  lavados: number;
  totalEventos: number;
  resumen: string;
}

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
    if (e.updated_at && new Date(e.updated_at).getTime() > new Date(e.created_at).getTime() + 1000) {
      agregar({
        id: `actualizacion:${e.id}`,
        equipoId: e.id,
        categoria: 'actualizacion',
        instante: e.updated_at,
        titulo: 'Equipo actualizado',
        detalle: 'Ficha de equipo actualizada',
        actor: e.created_by,
        correo: e.created_by,
      });
    }
  }
  for (const h of datos.historicos ?? []) {
    const esAct = !!(h.updated_at && new Date(h.updated_at).getTime() > new Date(h.created_at).getTime() + 1000 && fechaEnCaracas(h.updated_at) === fecha);
    const instante = esAct && h.updated_at ? h.updated_at : h.created_at;
    agregar({
      id: `historico:${h.id}`,
      equipoId: h.equipo_id,
      categoria: 'mantenimiento',
      instante,
      titulo: h.tipo_reporte === 'mantenimiento_servicio'
        ? `Mantenimiento histórico${h.codigo ? ` · ${h.codigo}` : ''}`
        : `Repuesto histórico${h.codigo ? ` · ${h.codigo}` : ''}`,
      detalle: [limpio(h.tipo_mantenimiento), limpio(h.servicio_realizado)].filter(Boolean).join(' · ') || 'Registro histórico',
      actor: h.actor_name || h.created_by || null,
      correo: h.created_by || null,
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

function clasePluralEquipo(e?: EquipoJornada): [string, string] {
  const txt = `${e?.clase ?? ''} ${e?.tipo ?? ''} ${e?.equipo ?? ''}`.toLowerCase();
  if (/\bmotos?\b|motocicleta/.test(txt)) return ['moto', 'motos'];
  if (/lancha|bote|embarcaci/.test(txt)) return ['lancha', 'lanchas'];
  if (/camion|camión|camioneta|vehiculo|vehículo|carro|pickup|autobus|bus|encava|gandola|volteo|chuto/.test(txt)) return ['vehículo', 'vehículos'];
  return ['máquina', 'máquinas'];
}

function formatearConteoPorClase(conteos: Map<string, number>): string {
  const partes: string[] = [];
  for (const [clave, n] of conteos.entries()) {
    const [sing, plur] = clave.split('|');
    partes.push(`${n} ${n === 1 ? sing : plur}`);
  }
  return partes.join(', ');
}

export function nombreLegibleActor(
  resolverActor: (guardado: string | null, correo?: string | null) => string,
  guardado: string | null,
  correo?: string | null,
  ausente = 'Autor no registrado',
): string {
  const resuelto = limpio(resolverActor(guardado, correo));
  return resuelto.includes('@') || /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(resuelto)
    ? 'Nombre no disponible'
    : resuelto || ausente;
}

export function resumirActividadPorUsuario(
  actividades: ActividadMaquinaria[],
  equipos: Map<string, EquipoJornada>,
  resolverActor: (guardado: string | null, correo?: string | null) => string = (guardado, correo) => limpio(guardado || correo),
): ResumenUsuarioDiario[] {
  const mapa = new Map<string, {
    cargadosMap: Map<string, number>;
    actualizadosMap: Map<string, number>;
    cargados: number;
    actualizados: number;
    mantenimientos: number;
    ordenes: number;
    estados: number;
    lecturas: number;
    lavados: number;
    totalEventos: number;
  }>();

  for (const a of actividades) {
    const usuario = nombreLegibleActor(resolverActor, a.actor, a.correo, 'Autor no registrado');
    let entry = mapa.get(usuario);
    if (!entry) {
      entry = {
        cargadosMap: new Map(),
        actualizadosMap: new Map(),
        cargados: 0,
        actualizados: 0,
        mantenimientos: 0,
        ordenes: 0,
        estados: 0,
        lecturas: 0,
        lavados: 0,
        totalEventos: 0,
      };
      mapa.set(usuario, entry);
    }
    entry.totalEventos++;
    const eq = equipos.get(a.equipoId);
    const [sing, plur] = clasePluralEquipo(eq);
    const clave = `${sing}|${plur}`;
    if (a.categoria === 'alta') {
      entry.cargados++;
      entry.cargadosMap.set(clave, (entry.cargadosMap.get(clave) ?? 0) + 1);
    } else if (a.categoria === 'actualizacion') {
      entry.actualizados++;
      entry.actualizadosMap.set(clave, (entry.actualizadosMap.get(clave) ?? 0) + 1);
    } else if (a.categoria === 'mantenimiento') {
      entry.mantenimientos++;
    } else if (a.categoria === 'orden') {
      entry.ordenes++;
    } else if (a.categoria === 'estado') {
      entry.estados++;
    } else if (a.categoria === 'lectura') {
      entry.lecturas++;
    } else if (a.categoria === 'lavado') {
      entry.lavados++;
    }
  }

  return [...mapa.entries()]
    .map(([usuario, d]) => {
      const partes: string[] = [];
      if (d.cargados > 0) partes.push(`cargó ${formatearConteoPorClase(d.cargadosMap)}`);
      if (d.actualizados > 0) partes.push(`actualizó ${formatearConteoPorClase(d.actualizadosMap)}`);
      if (d.mantenimientos > 0) partes.push(`${d.mantenimientos} ${d.mantenimientos === 1 ? 'mantenimiento' : 'mantenimientos'}`);
      if (d.ordenes > 0) partes.push(`${d.ordenes} ${d.ordenes === 1 ? 'orden de servicio' : 'órdenes de servicio'}`);
      if (d.estados > 0) partes.push(`${d.estados} ${d.estados === 1 ? 'cambio de estado' : 'cambios de estado'}`);
      if (d.lecturas > 0) partes.push(`${d.lecturas} ${d.lecturas === 1 ? 'lectura' : 'lecturas'}`);
      if (d.lavados > 0) partes.push(`${d.lavados} ${d.lavados === 1 ? 'lavado' : 'lavados'}`);
      return {
        usuario,
        cargados: d.cargados,
        actualizados: d.actualizados,
        mantenimientos: d.mantenimientos,
        ordenes: d.ordenes,
        estados: d.estados,
        lecturas: d.lecturas,
        lavados: d.lavados,
        totalEventos: d.totalEventos,
        resumen: partes.join(' · ') || `${d.totalEventos} evento(s)`,
      };
    })
    .sort((a, b) => b.totalEventos - a.totalEventos || a.usuario.localeCompare(b.usuario, 'es'));
}

export function armarReporteDiarioMaquinaria(
  datos: DatosJornadaMaquinaria,
  fecha: string,
  equipoId = '',
  categorias: ReadonlySet<CategoriaJornada> = new Set(Object.keys(CATEGORIAS_JORNADA) as CategoriaJornada[]),
  resolverActor: (guardado: string | null, correo?: string | null) => string = (guardado, correo) => limpio(guardado || correo),
  usuarioFiltro = '',
): {
  texto: string;
  registros: number;
  equipos: number;
  porUsuario: ResumenUsuarioDiario[];
  usuariosDisponibles: string[];
  actividades: ActividadMaquinaria[];
} {
  const equipos = new Map(datos.equipos.map((e) => [e.id, e]));
  const actividadesBase = actividadesDeJornada(datos, fecha).filter(
    (a) => (!equipoId || a.equipoId === equipoId) && categorias.has(a.categoria),
  );
  const usuariosDisponibles = [...new Set(actividadesBase.map((a) => nombreLegibleActor(resolverActor, a.actor, a.correo, 'Autor no registrado')))].sort((a, b) => a.localeCompare(b, 'es'));
  const actividades = usuarioFiltro
    ? actividadesBase.filter((a) => nombreLegibleActor(resolverActor, a.actor, a.correo, 'Autor no registrado') === usuarioFiltro)
    : actividadesBase;
  const porUsuario = resumirActividadPorUsuario(actividades, equipos, resolverActor);
  const documentos = resumirDocumentosJornada(categorias.has('documento') ? datos.documentos : [], fecha, equipoId);
  const totalActividad = actividades.length + (usuarioFiltro ? 0 : documentos.cargados + documentos.editados);
  const ids = [...new Set([...actividades.map((a) => a.equipoId), ...(usuarioFiltro ? [] : documentos.equipoIds)])];
  const lineas = [
    '📲 *REPORTE DEL DÍA · CONTROL DE MAQUINARIA Y VEHÍCULOS*',
    `📅 Fecha: ${formatoFechaCorta(fecha)}`,
    '📝 Actividad registrada en el sistema en la fecha seleccionada.',
    `🚜 Equipos con actividad: ${ids.length} · Eventos: ${totalActividad}`,
    equipoId ? `🔎 Equipo: ${limpio(equipos.get(equipoId)?.equipo) || 'Equipo seleccionado'}` : '🔎 Todos los equipos',
    usuarioFiltro ? `👤 Usuario: ${usuarioFiltro}` : '👤 Todos los usuarios',
    `📋 Incluye: ${[...categorias].map((c) => CATEGORIAS_JORNADA[c]).join(', ') || 'ninguna categoría'}`,
  ];
  for (const c of Object.keys(CATEGORIAS_JORNADA) as CategoriaJornada[]) {
    const n = actividades.filter((a) => a.categoria === c).length;
    if (n) lineas.push(`📌 ${CATEGORIAS_JORNADA[c]}: ${n}${c === 'orden' ? ' eventos' : ''}`);
  }
  if (categorias.has('documento') && !usuarioFiltro) {
    lineas.push(`📎 Documentación: cargas ${documentos.cargados} · actualizaciones ${documentos.editados} · equipos ${documentos.equipoIds.length}.`);
  }
  if (porUsuario.length > 0) {
    lineas.push('', '👥 *Resumen por usuario:*');
    for (const u of porUsuario) {
      lineas.push(`• *${u.usuario}:* ${u.resumen}`);
    }
  }
  if (!totalActividad) lineas.push('', '✅ Sin actividad registrada para la fecha y los filtros seleccionados.');
  const titulos: Record<CategoriaJornada, string> = {
    alta: 'Alta de equipo',
    actualizacion: 'Equipo actualizado',
    mantenimiento: 'Mantenimiento',
    orden: 'Orden de servicio',
    estado: 'Cambio de estado',
    lectura: 'Lectura',
    lavado: 'Lavado',
    documento: 'Documentación',
  };
  const nombreLegible = (guardado: string | null, correo?: string | null, ausente = 'No registrado') =>
    nombreLegibleActor(resolverActor, guardado, correo, ausente);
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
  return { texto: lineas.join('\n'), registros: totalActividad, equipos: ids.length, porUsuario, usuariosDisponibles, actividades };
}
