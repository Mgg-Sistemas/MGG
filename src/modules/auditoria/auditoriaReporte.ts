import { fmtDuracion, type SesionRow } from '@/modules/usuarios/actividadUsuarios';
import { describirEvento, moduloDe, type AuditoriaEvento } from './auditoria.repository';

export type AccionAuditoria = AuditoriaEvento['accion'];
export type ModoReporteAuditoria = 'detallado' | 'usuario' | 'modulo' | 'modulo_usuario' | 'accion' | 'dia' | 'tabla';

export interface FiltroReporteAuditoria {
  usuarios?: string[];
  modulos?: string[];
  acciones?: AccionAuditoria[];
  tablas?: string[];
  texto?: string;
}

export interface EventoEnriquecido {
  evento: AuditoriaEvento;
  userKey: string;
  usuarioNombre: string;
  usuarioEmail: string;
  modulo: string;
  icono: string;
  accion: AccionAuditoria;
  accionLabel: string;
  tabla: string;
  fecha: string;
  hora: string;
  titulo: string;
  referencia: string;
  detalleTexto: string;
}

export interface ColumnaReporteAuditoria {
  key: string;
  label: string;
  align?: 'left' | 'right' | 'center';
}

export type FilaReporteAuditoria = Record<string, string | number>;

export interface ResumenAccionesAuditoria {
  total: number;
  creaciones: number;
  ediciones: number;
  eliminaciones: number;
  usuariosDistintos: number;
  modulosDistintos: number;
}

const ACCION_TEXTO: Record<AccionAuditoria, string> = {
  insert: 'Creó',
  update: 'Editó',
  delete: 'Eliminó',
};

const normTxt = (s: string) =>
  s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

export function fechaCaracasIso(isoDateTime: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Caracas',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(isoDateTime));
}

export function fechaLegibleAuditoria(isoDate: string): string {
  const [y, m, d] = isoDate.split('-');
  return d && m && y ? `${d}/${m}/${y}` : isoDate;
}

export function enriquecerEvento(e: AuditoriaEvento): EventoEnriquecido {
  const desc = describirEvento(e);
  const { modulo, icono } = moduloDe(e.tabla);
  const dt = new Date(e.at);
  return {
    evento: e,
    userKey: e.user_id ?? '—sistema—',
    usuarioNombre: e.nombre || e.email || 'Sistema',
    usuarioEmail: e.email || '',
    modulo,
    icono,
    accion: e.accion,
    accionLabel: ACCION_TEXTO[e.accion],
    tabla: e.tabla,
    fecha: fechaCaracasIso(e.at),
    hora: dt.toLocaleTimeString('es-VE', { timeZone: 'America/Caracas', hour: '2-digit', minute: '2-digit' }),
    titulo: desc.titulo,
    referencia: e.etiqueta || desc.referencia || '',
    detalleTexto: desc.detalle.join(' · '),
  };
}

export function filtrarEventosAuditoria(
  eventos: readonly AuditoriaEvento[],
  filtro: FiltroReporteAuditoria,
): AuditoriaEvento[] {
  const users = filtro.usuarios?.length ? new Set(filtro.usuarios) : null;
  const mods = filtro.modulos?.length ? new Set(filtro.modulos) : null;
  const accs = filtro.acciones?.length ? new Set(filtro.acciones) : null;
  const tabs = filtro.tablas?.length ? new Set(filtro.tablas) : null;
  const q = filtro.texto ? normTxt(filtro.texto) : '';

  return eventos.filter((e) => {
    const userKey = e.user_id ?? '—sistema—';
    if (users && !users.has(userKey)) return false;
    if (accs && !accs.has(e.accion)) return false;
    if (tabs && !tabs.has(e.tabla)) return false;
    const { modulo } = moduloDe(e.tabla);
    if (mods && !mods.has(modulo)) return false;
    if (q) {
      const desc = describirEvento(e);
      const bolsa = normTxt(
        `${e.nombre ?? ''} ${e.email ?? ''} ${modulo} ${e.tabla} ${ACCION_TEXTO[e.accion]} ${desc.titulo} ${e.etiqueta ?? ''} ${desc.referencia ?? ''} ${desc.detalle.join(' ')}`,
      );
      if (!bolsa.includes(q)) return false;
    }
    return true;
  });
}

export function filtrarSesionesAuditoria(
  sesiones: readonly SesionRow[],
  usuarios?: readonly string[],
): SesionRow[] {
  if (!usuarios?.length) return [...sesiones];
  const set = new Set(usuarios);
  return sesiones.filter((s) => set.has(s.user_id));
}

export function resumirAcciones(eventos: readonly AuditoriaEvento[]): ResumenAccionesAuditoria {
  let creaciones = 0;
  let ediciones = 0;
  let eliminaciones = 0;
  const usuarios = new Set<string>();
  const modulos = new Set<string>();

  for (const e of eventos) {
    if (e.accion === 'insert') creaciones += 1;
    else if (e.accion === 'update') ediciones += 1;
    else if (e.accion === 'delete') eliminaciones += 1;
    usuarios.add(e.user_id ?? '—sistema—');
    modulos.add(moduloDe(e.tabla).modulo);
  }

  return {
    total: eventos.length,
    creaciones,
    ediciones,
    eliminaciones,
    usuariosDistintos: usuarios.size,
    modulosDistintos: modulos.size,
  };
}

export const MODOS_REPORTE_AUDITORIA: { id: ModoReporteAuditoria; label: string; desc: string }[] = [
  { id: 'detallado', label: 'Detallado', desc: 'Cada acción registrada con usuario, módulo, referencia y cambios' },
  { id: 'usuario', label: 'Por Usuario', desc: 'Totales por persona: sesiones, tiempo conectado y acciones por tipo' },
  { id: 'modulo', label: 'Por Módulo', desc: 'Actividad agrupada por módulo del sistema, usuarios participantes y tipo de operación' },
  { id: 'modulo_usuario', label: 'Módulo × Usuario', desc: 'Qué usuarios actuaron en cada módulo, cuántas veces y en qué horario' },
  { id: 'accion', label: 'Por Acción', desc: 'Distribución entre Creó, Editó y Eliminó' },
  { id: 'dia', label: 'Por Día', desc: 'Evolución diaria de acciones, usuarios activos y tiempo conectado' },
  { id: 'tabla', label: 'Por Tabla BD', desc: 'Desglose técnico por tabla de base de datos' },
];

export const COLUMNAS_POR_MODO: Record<ModoReporteAuditoria, ColumnaReporteAuditoria[]> = {
  detallado: [
    { key: 'fecha', label: 'Fecha' },
    { key: 'hora', label: 'Hora' },
    { key: 'usuario', label: 'Usuario' },
    { key: 'correo', label: 'Correo' },
    { key: 'accion', label: 'Acción' },
    { key: 'modulo', label: 'Módulo' },
    { key: 'titulo', label: 'Descripción' },
    { key: 'referencia', label: 'Referencia' },
    { key: 'detalle', label: 'Cambios / Detalle' },
    { key: 'tabla', label: 'Tabla BD' },
  ],
  usuario: [
    { key: 'usuario', label: 'Usuario' },
    { key: 'correo', label: 'Correo' },
    { key: 'sesiones', label: 'Sesiones', align: 'right' },
    { key: 'tiempo', label: 'Tiempo conectado', align: 'right' },
    { key: 'acciones', label: 'Total acciones', align: 'right' },
    { key: 'creaciones', label: 'Creó', align: 'right' },
    { key: 'ediciones', label: 'Editó', align: 'right' },
    { key: 'eliminaciones', label: 'Eliminó', align: 'right' },
    { key: 'modulos', label: 'Módulos usados' },
    { key: 'ultimaAccion', label: 'Última acción' },
  ],
  modulo: [
    { key: 'modulo', label: 'Módulo' },
    { key: 'acciones', label: 'Total acciones', align: 'right' },
    { key: 'creaciones', label: 'Creó', align: 'right' },
    { key: 'ediciones', label: 'Editó', align: 'right' },
    { key: 'eliminaciones', label: 'Eliminó', align: 'right' },
    { key: 'usuarios', label: 'Usuarios distintos', align: 'right' },
    { key: 'usuariosDetalle', label: 'Usuarios (acciones)' },
    { key: 'porcentaje', label: '% del total', align: 'right' },
  ],
  modulo_usuario: [
    { key: 'modulo', label: 'Módulo' },
    { key: 'usuario', label: 'Usuario' },
    { key: 'acciones', label: 'Total acciones', align: 'right' },
    { key: 'creaciones', label: 'Creó', align: 'right' },
    { key: 'ediciones', label: 'Editó', align: 'right' },
    { key: 'eliminaciones', label: 'Eliminó', align: 'right' },
    { key: 'primeraAccion', label: 'Primera acción' },
    { key: 'ultimaAccion', label: 'Última acción' },
  ],
  accion: [
    { key: 'accion', label: 'Tipo de acción' },
    { key: 'acciones', label: 'Total acciones', align: 'right' },
    { key: 'porcentaje', label: '% del total', align: 'right' },
    { key: 'usuarios', label: 'Usuarios distintos', align: 'right' },
    { key: 'modulos', label: 'Módulos involucrados', align: 'right' },
  ],
  dia: [
    { key: 'fecha', label: 'Fecha' },
    { key: 'acciones', label: 'Total acciones', align: 'right' },
    { key: 'creaciones', label: 'Creó', align: 'right' },
    { key: 'ediciones', label: 'Editó', align: 'right' },
    { key: 'eliminaciones', label: 'Eliminó', align: 'right' },
    { key: 'usuarios', label: 'Usuarios activos', align: 'right' },
    { key: 'tiempo', label: 'Tiempo conectado', align: 'right' },
  ],
  tabla: [
    { key: 'tabla', label: 'Tabla BD' },
    { key: 'modulo', label: 'Módulo' },
    { key: 'acciones', label: 'Total acciones', align: 'right' },
    { key: 'creaciones', label: 'Creó', align: 'right' },
    { key: 'ediciones', label: 'Editó', align: 'right' },
    { key: 'eliminaciones', label: 'Eliminó', align: 'right' },
    { key: 'usuarios', label: 'Usuarios distintos', align: 'right' },
  ],
};

export const COLUMNAS_DEFECTO_POR_MODO: Record<ModoReporteAuditoria, string[]> = {
  detallado: ['fecha', 'hora', 'usuario', 'accion', 'modulo', 'titulo', 'referencia', 'detalle'],
  usuario: ['usuario', 'correo', 'sesiones', 'tiempo', 'acciones', 'creaciones', 'ediciones', 'eliminaciones', 'modulos'],
  modulo: ['modulo', 'acciones', 'creaciones', 'ediciones', 'eliminaciones', 'usuarios', 'usuariosDetalle', 'porcentaje'],
  modulo_usuario: ['modulo', 'usuario', 'acciones', 'creaciones', 'ediciones', 'eliminaciones', 'primeraAccion', 'ultimaAccion'],
  accion: ['accion', 'acciones', 'porcentaje', 'usuarios', 'modulos'],
  dia: ['fecha', 'acciones', 'creaciones', 'ediciones', 'eliminaciones', 'usuarios', 'tiempo'],
  tabla: ['tabla', 'modulo', 'acciones', 'creaciones', 'ediciones', 'eliminaciones', 'usuarios'],
};

export function construirFilasReporteAuditoria(
  modo: ModoReporteAuditoria,
  eventos: readonly AuditoriaEvento[],
  sesiones: readonly SesionRow[] = [],
): FilaReporteAuditoria[] {
  const enr = eventos.map(enriquecerEvento);

  if (modo === 'detallado') {
    return enr.map((x) => {
      const refLimpia = x.referencia && x.referencia !== x.titulo ? x.referencia : '—';
      return {
        fecha: fechaLegibleAuditoria(x.fecha),
        hora: x.hora,
        usuario: x.usuarioNombre,
        correo: x.usuarioEmail || '—',
        accion: x.accionLabel,
        modulo: `${x.icono} ${x.modulo}`,
        titulo: x.titulo,
        referencia: refLimpia,
        detalle: x.detalleTexto || '—',
        tabla: x.tabla,
      };
    });
  }

  if (modo === 'usuario') {
    const map = new Map<string, {
      usuario: string; correo: string; sesiones: number; min: number;
      acciones: number; creaciones: number; ediciones: number; eliminaciones: number;
      modulos: Set<string>; ultimaAt: string;
    }>();
    for (const s of sesiones) {
      const cur = map.get(s.user_id) ?? {
        usuario: s.nombre || s.email || 'Usuario', correo: s.email || '—',
        sesiones: 0, min: 0, acciones: 0, creaciones: 0, ediciones: 0, eliminaciones: 0,
        modulos: new Set<string>(), ultimaAt: '',
      };
      cur.sesiones += 1;
      cur.min += s.duracionMin;
      map.set(s.user_id, cur);
    }
    for (const x of enr) {
      const cur = map.get(x.userKey) ?? {
        usuario: x.usuarioNombre, correo: x.usuarioEmail || '—',
        sesiones: 0, min: 0, acciones: 0, creaciones: 0, ediciones: 0, eliminaciones: 0,
        modulos: new Set<string>(), ultimaAt: '',
      };
      if (x.usuarioNombre && !x.usuarioNombre.includes('@') && (!cur.usuario || cur.usuario.includes('@'))) {
        cur.usuario = x.usuarioNombre;
      }
      cur.acciones += 1;
      if (x.accion === 'insert') cur.creaciones += 1;
      else if (x.accion === 'update') cur.ediciones += 1;
      else if (x.accion === 'delete') cur.eliminaciones += 1;
      cur.modulos.add(x.modulo);
      if (!cur.ultimaAt || x.evento.at > cur.ultimaAt) cur.ultimaAt = x.evento.at;
      map.set(x.userKey, cur);
    }
    return Array.from(map.values())
      .sort((a, b) => b.acciones - a.acciones || b.min - a.min)
      .map((u) => ({
        usuario: u.usuario,
        correo: u.correo,
        sesiones: u.sesiones,
        tiempo: fmtDuracion(u.min),
        acciones: u.acciones,
        creaciones: u.creaciones,
        ediciones: u.ediciones,
        eliminaciones: u.eliminaciones,
        modulos: Array.from(u.modulos).join(', ') || '—',
        ultimaAccion: u.ultimaAt ? `${fechaLegibleAuditoria(fechaCaracasIso(u.ultimaAt))} ${new Date(u.ultimaAt).toLocaleTimeString('es-VE', { timeZone: 'America/Caracas', hour: '2-digit', minute: '2-digit' })}` : '—',
      }));
  }

  if (modo === 'modulo') {
    const total = Math.max(1, enr.length);
    const map = new Map<string, {
      modulo: string; acciones: number; creaciones: number; ediciones: number; eliminaciones: number;
      usuarios: Map<string, number>;
    }>();
    for (const x of enr) {
      const key = `${x.icono} ${x.modulo}`;
      const cur = map.get(key) ?? { modulo: key, acciones: 0, creaciones: 0, ediciones: 0, eliminaciones: 0, usuarios: new Map<string, number>() };
      cur.acciones += 1;
      if (x.accion === 'insert') cur.creaciones += 1;
      else if (x.accion === 'update') cur.ediciones += 1;
      else if (x.accion === 'delete') cur.eliminaciones += 1;
      cur.usuarios.set(x.usuarioNombre, (cur.usuarios.get(x.usuarioNombre) ?? 0) + 1);
      map.set(key, cur);
    }
    return Array.from(map.values())
      .sort((a, b) => b.acciones - a.acciones)
      .map((m) => ({
        modulo: m.modulo,
        acciones: m.acciones,
        creaciones: m.creaciones,
        ediciones: m.ediciones,
        eliminaciones: m.eliminaciones,
        usuarios: m.usuarios.size,
        usuariosDetalle: Array.from(m.usuarios.entries())
          .sort((a, b) => b[1] - a[1])
          .map(([nom, cnt]) => `${nom} (${cnt})`)
          .join(', ') || '—',
        porcentaje: `${((m.acciones / total) * 100).toFixed(1)}%`,
      }));
  }

  if (modo === 'modulo_usuario') {
    const fmtAt = (iso: string) =>
      `${fechaLegibleAuditoria(fechaCaracasIso(iso))} ${new Date(iso).toLocaleTimeString('es-VE', { timeZone: 'America/Caracas', hour: '2-digit', minute: '2-digit' })}`;
    const map = new Map<string, {
      modulo: string; usuario: string; acciones: number; creaciones: number; ediciones: number; eliminaciones: number;
      primeraAt: string; ultimaAt: string;
    }>();
    for (const x of enr) {
      const mod = `${x.icono} ${x.modulo}`;
      const key = `${mod}::${x.userKey}`;
      const cur = map.get(key) ?? {
        modulo: mod, usuario: x.usuarioNombre, acciones: 0, creaciones: 0, ediciones: 0, eliminaciones: 0,
        primeraAt: x.evento.at, ultimaAt: x.evento.at,
      };
      cur.acciones += 1;
      if (x.accion === 'insert') cur.creaciones += 1;
      else if (x.accion === 'update') cur.ediciones += 1;
      else if (x.accion === 'delete') cur.eliminaciones += 1;
      if (x.evento.at < cur.primeraAt) cur.primeraAt = x.evento.at;
      if (x.evento.at > cur.ultimaAt) cur.ultimaAt = x.evento.at;
      map.set(key, cur);
    }
    return Array.from(map.values())
      .sort((a, b) => a.modulo.localeCompare(b.modulo, 'es') || b.acciones - a.acciones)
      .map((r) => ({
        modulo: r.modulo,
        usuario: r.usuario,
        acciones: r.acciones,
        creaciones: r.creaciones,
        ediciones: r.ediciones,
        eliminaciones: r.eliminaciones,
        primeraAccion: fmtAt(r.primeraAt),
        ultimaAccion: fmtAt(r.ultimaAt),
      }));
  }

  if (modo === 'accion') {
    const total = Math.max(1, enr.length);
    const orden: AccionAuditoria[] = ['insert', 'update', 'delete'];
    return orden
      .map((acc) => {
        const sub = enr.filter((x) => x.accion === acc);
        return {
          accion: ACCION_TEXTO[acc],
          acciones: sub.length,
          porcentaje: `${((sub.length / total) * 100).toFixed(1)}%`,
          usuarios: new Set(sub.map((x) => x.userKey)).size,
          modulos: new Set(sub.map((x) => x.modulo)).size,
        };
      })
      .filter((r) => Number(r.acciones) > 0);
  }

  if (modo === 'dia') {
    const sesPorDia = new Map<string, number>();
    for (const s of sesiones) {
      const f = fechaCaracasIso(s.inicio);
      sesPorDia.set(f, (sesPorDia.get(f) ?? 0) + s.duracionMin);
    }
    const map = new Map<string, {
      fechaIso: string; acciones: number; creaciones: number; ediciones: number; eliminaciones: number; usuarios: Set<string>;
    }>();
    for (const x of enr) {
      const cur = map.get(x.fecha) ?? { fechaIso: x.fecha, acciones: 0, creaciones: 0, ediciones: 0, eliminaciones: 0, usuarios: new Set<string>() };
      cur.acciones += 1;
      if (x.accion === 'insert') cur.creaciones += 1;
      else if (x.accion === 'update') cur.ediciones += 1;
      else if (x.accion === 'delete') cur.eliminaciones += 1;
      cur.usuarios.add(x.userKey);
      map.set(x.fecha, cur);
    }
    return Array.from(map.values())
      .sort((a, b) => b.fechaIso.localeCompare(a.fechaIso))
      .map((d) => ({
        fecha: fechaLegibleAuditoria(d.fechaIso),
        acciones: d.acciones,
        creaciones: d.creaciones,
        ediciones: d.ediciones,
        eliminaciones: d.eliminaciones,
        usuarios: d.usuarios.size,
        tiempo: fmtDuracion(sesPorDia.get(d.fechaIso) ?? 0),
      }));
  }

  // tabla
  const map = new Map<string, {
    tabla: string; modulo: string; acciones: number; creaciones: number; ediciones: number; eliminaciones: number; usuarios: Set<string>;
  }>();
  for (const x of enr) {
    const cur = map.get(x.tabla) ?? {
      tabla: x.tabla, modulo: `${x.icono} ${x.modulo}`, acciones: 0, creaciones: 0, ediciones: 0, eliminaciones: 0, usuarios: new Set<string>(),
    };
    cur.acciones += 1;
    if (x.accion === 'insert') cur.creaciones += 1;
    else if (x.accion === 'update') cur.ediciones += 1;
    else if (x.accion === 'delete') cur.eliminaciones += 1;
    cur.usuarios.add(x.userKey);
    map.set(x.tabla, cur);
  }
  return Array.from(map.values())
    .sort((a, b) => b.acciones - a.acciones)
    .map((t) => ({
      tabla: t.tabla,
      modulo: t.modulo,
      acciones: t.acciones,
      creaciones: t.creaciones,
      ediciones: t.ediciones,
      eliminaciones: t.eliminaciones,
      usuarios: t.usuarios.size,
    }));
}

export interface TarjetaUsuarioAuditoria {
  userKey: string;
  usuario: string;
  correo: string;
  sesiones: number;
  tiempo: string;
  acciones: number;
  creaciones: number;
  ediciones: number;
  eliminaciones: number;
  modulosResumen: string;
  modulosDetalle: Array<{ modulo: string; icono: string; total: number }>;
  accionesRecientes: string[];
}

export function construirTarjetasUsuariosAuditoria(
  eventos: readonly AuditoriaEvento[],
  sesiones: readonly SesionRow[] = [],
): TarjetaUsuarioAuditoria[] {
  const enr = eventos.map(enriquecerEvento);
  const map = new Map<string, {
    userKey: string;
    usuario: string;
    correo: string;
    sesiones: number;
    min: number;
    acciones: number;
    creaciones: number;
    ediciones: number;
    eliminaciones: number;
    modulos: Map<string, { icono: string; total: number }>;
    recientes: string[];
  }>();

  for (const s of sesiones) {
    const cur = map.get(s.user_id) ?? {
      userKey: s.user_id,
      usuario: s.nombre || s.email || 'Usuario',
      correo: s.email || '',
      sesiones: 0,
      min: 0,
      acciones: 0,
      creaciones: 0,
      ediciones: 0,
      eliminaciones: 0,
      modulos: new Map<string, { icono: string; total: number }>(),
      recientes: [],
    };
    cur.sesiones += 1;
    cur.min += s.duracionMin;
    map.set(s.user_id, cur);
  }

  for (const x of enr) {
    const cur = map.get(x.userKey) ?? {
      userKey: x.userKey,
      usuario: x.usuarioNombre,
      correo: x.usuarioEmail || '',
      sesiones: 0,
      min: 0,
      acciones: 0,
      creaciones: 0,
      ediciones: 0,
      eliminaciones: 0,
      modulos: new Map<string, { icono: string; total: number }>(),
      recientes: [],
    };
    cur.acciones += 1;
    if (x.accion === 'insert') cur.creaciones += 1;
    else if (x.accion === 'update') cur.ediciones += 1;
    else if (x.accion === 'delete') cur.eliminaciones += 1;
    const prevMod = cur.modulos.get(x.modulo);
    cur.modulos.set(x.modulo, { icono: x.icono, total: (prevMod?.total ?? 0) + 1 });
    if (cur.recientes.length < 3) {
      const ref = x.referencia ? ` (${x.referencia})` : '';
      const det = x.detalleTexto ? ` — ${x.detalleTexto.slice(0, 65)}` : '';
      cur.recientes.push(`${fechaLegibleAuditoria(x.fecha)} ${x.hora} · ${x.accionLabel} ${x.modulo}${ref}${det}`);
    }
    map.set(x.userKey, cur);
  }

  return Array.from(map.values())
    .sort((a, b) => b.acciones - a.acciones || b.min - a.min || a.usuario.localeCompare(b.usuario, 'es'))
    .map((u) => {
      const modulosDetalle = Array.from(u.modulos.entries())
        .map(([modulo, info]) => ({ modulo, icono: info.icono, total: info.total }))
        .sort((a, b) => b.total - a.total);
      const modulosResumen = modulosDetalle
        .slice(0, 6)
        .map((m) => `${m.modulo} (${m.total})`)
        .join(', ') || 'Sin acciones en módulos';
      return {
        userKey: u.userKey,
        usuario: u.usuario,
        correo: u.correo,
        sesiones: u.sesiones,
        tiempo: fmtDuracion(u.min),
        acciones: u.acciones,
        creaciones: u.creaciones,
        ediciones: u.ediciones,
        eliminaciones: u.eliminaciones,
        modulosResumen,
        modulosDetalle,
        accionesRecientes: u.recientes,
      };
    });
}

export async function exportarAuditoriaExcel(params: {
  titulo: string;
  subtitulo: string;
  filtrosResumen: string;
  columnas: ColumnaReporteAuditoria[];
  filas: FilaReporteAuditoria[];
  nombreArchivo: string;
}): Promise<void> {
  const xlsx = await import('xlsx-js-style');
  const encabezado = params.columnas.map((c) => c.label);
  const cuerpo = params.filas.map((f) => params.columnas.map((c) => f[c.key] ?? ''));
  const aoa: unknown[][] = [
    [params.titulo],
    [params.subtitulo],
    [`Filtros: ${params.filtrosResumen}`],
    [],
    encabezado,
    ...cuerpo,
  ];
  const ws = xlsx.utils.aoa_to_sheet(aoa);
  ws['!cols'] = params.columnas.map((c) => ({
    wch: Math.min(48, Math.max(c.label.length + 4, ...params.filas.slice(0, 80).map((f) => String(f[c.key] ?? '').length + 2), 14)),
  }));
  const wb = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(wb, ws, 'Auditoria');
  xlsx.writeFile(wb, params.nombreArchivo.endsWith('.xlsx') ? params.nombreArchivo : `${params.nombreArchivo}.xlsx`);
}

export function exportarAuditoriaCsv(params: {
  columnas: ColumnaReporteAuditoria[];
  filas: FilaReporteAuditoria[];
  nombreArchivo: string;
}): void {
  const esc = (v: unknown) => {
    const s = String(v ?? '');
    return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lineas = [
    params.columnas.map((c) => esc(c.label)).join(','),
    ...params.filas.map((f) => params.columnas.map((c) => esc(f[c.key] ?? '')).join(',')),
  ];
  const blob = new Blob([`\uFEFF${lineas.join('\r\n')}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = params.nombreArchivo.endsWith('.csv') ? params.nombreArchivo : `${params.nombreArchivo}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
