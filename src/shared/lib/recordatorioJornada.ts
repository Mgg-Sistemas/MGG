/* ============================================================
   Mineral Group Guayana · Recordatorio de Reporte Diario de Jornada
   Evalúa horarios en hora oficial de Venezuela (America/Caracas, -04:00),
   de lunes a sábado, con dos avisos configurables (4:00 PM y 4:30 PM por defecto).
   ============================================================ */

export type ModuloReporteDiario = 'retenciones' | 'administracion' | 'acopio';

export interface ConfigDestinatariosModulo {
  /** Nombres de departamentos autorizados a recibir el aviso de fin de jornada. */
  departamentos: string[];
  /** Si los administradores del sistema también reciben el aviso. */
  incluirAdmins: boolean;
}

export type MapaDestinatariosJornada = Record<ModuloReporteDiario, ConfigDestinatariosModulo>;

export const DESTINATARIOS_DEFECTO_JORNADA: MapaDestinatariosJornada = {
  retenciones: { departamentos: ['ARCHIVO E IMPUESTOS'], incluirAdmins: true },
  administracion: { departamentos: ['ARCHIVO E IMPUESTOS'], incluirAdmins: true },
  acopio: { departamentos: ['LABORATORIO'], incluirAdmins: true },
};

export function normalizarTextoDepto(s?: string | null): string {
  return (s ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

/** Pueden configurar el aviso (hora, pruebas Push y departamentos):
 *  los administradores del sistema y usuarios del departamento Sistemas. */
export function puedeConfigurarRecordatorioJornada({
  isAdmin,
  departamento,
}: {
  isAdmin: boolean;
  departamento?: string | null;
}): boolean {
  if (isAdmin) return true;
  const depNorm = normalizarTextoDepto(departamento);
  return depNorm === 'sistemas' || depNorm === 'departamento de sistemas';
}

function clonarDefectoModulo(m: ModuloReporteDiario): ConfigDestinatariosModulo {
  return {
    departamentos: [...DESTINATARIOS_DEFECTO_JORNADA[m].departamentos],
    incluirAdmins: DESTINATARIOS_DEFECTO_JORNADA[m].incluirAdmins,
  };
}

export function normalizarDestinatariosMapa(raw: unknown): MapaDestinatariosJornada {
  const base: MapaDestinatariosJornada = {
    retenciones: clonarDefectoModulo('retenciones'),
    administracion: clonarDefectoModulo('administracion'),
    acopio: clonarDefectoModulo('acopio'),
  };
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;
  for (const mod of ['retenciones', 'administracion', 'acopio'] as const) {
    const val = obj[mod];
    if (!val || typeof val !== 'object') continue;
    const item = val as { departamentos?: unknown; incluirAdmins?: unknown };
    const deptos = Array.isArray(item.departamentos)
      ? item.departamentos
          .filter((d): d is string => typeof d === 'string' && d.trim().length > 0)
          .map((d) => d.trim())
      : base[mod].departamentos;
    base[mod] = {
      departamentos: Array.from(new Set(deptos)),
      incluirAdmins: typeof item.incluirAdmins === 'boolean' ? item.incluirAdmins : true,
    };
  }
  return base;
}

/** Reemplaza en cascada un departamento renombrado dentro del mapa de destinatarios. */
export function reemplazarDepartamentoEnMapa(
  mapa: MapaDestinatariosJornada,
  oldNombre: string,
  newNombre: string,
): { mapa: MapaDestinatariosJornada; cambio: boolean } {
  const oldNorm = normalizarTextoDepto(oldNombre);
  const newClean = newNombre.trim();
  if (!oldNorm || !newClean) return { mapa, cambio: false };

  let cambio = false;
  const out = { ...mapa };
  for (const mod of ['retenciones', 'administracion', 'acopio'] as const) {
    const lista = mapa[mod].departamentos;
    const nuevaLista: string[] = [];
    let modCambio = false;
    for (const d of lista) {
      if (normalizarTextoDepto(d) === oldNorm) {
        if (!nuevaLista.some((x) => normalizarTextoDepto(x) === normalizarTextoDepto(newClean))) {
          nuevaLista.push(newClean);
        }
        modCambio = true;
      } else {
        nuevaLista.push(d);
      }
    }
    if (modCambio) {
      cambio = true;
      out[mod] = { ...mapa[mod], departamentos: nuevaLista };
    }
  }
  return { mapa: out, cambio };
}

/** Solo reciben el aviso de fin de jornada los usuarios con permiso de escritura que
 *  pertenezcan a alguno de los departamentos configurados para ese módulo o sean admins. */
export function esDestinatarioReporteJornada({
  modulo = 'retenciones',
  tieneEscritura,
  isAdmin,
  departamento,
  destinatarios = DESTINATARIOS_DEFECTO_JORNADA,
}: {
  modulo?: ModuloReporteDiario;
  tieneEscritura: boolean;
  isAdmin: boolean;
  departamento?: string | null;
  destinatarios?: MapaDestinatariosJornada;
}): boolean {
  if (!tieneEscritura) return false;
  const regla = destinatarios[modulo] ?? DESTINATARIOS_DEFECTO_JORNADA[modulo];
  if (regla.incluirAdmins && isAdmin) return true;
  const depNorm = normalizarTextoDepto(departamento);
  if (!depNorm) return false;
  return regla.departamentos.some((d) => normalizarTextoDepto(d) === depNorm);
}

export interface ConfigRecordatorioJornada {
  /** Hora primer aviso en formato HH:MM (24h). Defecto: '16:00' (4:00 PM). */
  hora1: string;
  /** Hora segundo aviso en formato HH:MM (24h). Defecto: '16:30' (4:30 PM). */
  hora2: string;
  /** Si también se permite activar el aviso los domingos (útil para pruebas). */
  incluirDomingo: boolean;
}

export interface EstadoRecordatorioDia {
  hito1Notificado: boolean;
  hito2Notificado: boolean;
  enviado: boolean;
  pospuestoHito?: 1 | 2 | null;
}

export interface EvaluacionRecordatorio {
  fechaVe: string;
  diaSemana: number; // 0 = Dom .. 6 = Sab
  minutosActuales: number;
  esDiaHabil: boolean;
  /** 0 = antes del primer aviso, 1 = en ventana del 1er aviso, 2 = en ventana del 2do aviso. */
  hitoAlcanzado: 0 | 1 | 2;
  /** True si estamos en horario de aviso y el reporte aún no fue enviado hoy. */
  avisoActivo: boolean;
  /** True si corresponde mostrar el banner superior (aviso activo y no pospuesto para el hito actual). */
  mostrarBanner: boolean;
  /** Qué hito debe disparar notificación Push en este tick (null si ya se notificó o no aplica). */
  hitoANotificar: 1 | 2 | null;
}

export const CONFIG_DEFECTO_JORNADA: ConfigRecordatorioJornada = {
  hora1: '16:00',
  hora2: '16:30',
  incluirDomingo: false,
};

export const ESTADO_VACIO_DIA: EstadoRecordatorioDia = {
  hito1Notificado: false,
  hito2Notificado: false,
  enviado: false,
  pospuestoHito: null,
};

const KEY_CONFIG = (m: ModuloReporteDiario) => `mgg.reporte_diario.config.${m}`;
const KEY_DIA = (m: ModuloReporteDiario, fechaVe: string) => `mgg.reporte_diario.dia.${m}.${fechaVe}`;
export const EVENTO_RECORDATORIO_JORNADA = 'mgg:recordatorio-jornada';

function notificarCambioRecordatorio(modulo: ModuloReporteDiario): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(EVENTO_RECORDATORIO_JORNADA, { detail: { modulo } }));
  } catch { /* ignore */ }
}

/** Convierte una fecha/hora ISO o Date al día YYYY-MM-DD en Caracas (-04:00). */
export function fechaEnCaracas(valor: Date | string = new Date()): string {
  const d = typeof valor === 'string' ? new Date(valor) : valor;
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Caracas',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

/** Formatea YYYY-MM-DD como DD/MM/YYYY. */
export function formatoFechaCorta(isoDate: string): string {
  const [y, m, d] = isoDate.slice(0, 10).split('-');
  return y && m && d ? `${d}/${m}/${y}` : isoDate;
}

/** Devuelve fecha YYYY-MM-DD, hora:minutos y día de semana (0=Dom..6=Sab) en Caracas. */
export function instanteEnCaracas(ahora: Date = new Date()): {
  fechaVe: string;
  hora: number;
  minuto: number;
  minutosActuales: number;
  diaSemana: number;
} {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Caracas',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    weekday: 'short',
  }).formatToParts(ahora);

  const map = new Map(parts.map((p) => [p.type, p.value]));
  const year = map.get('year') ?? '2026';
  const month = map.get('month') ?? '01';
  const day = map.get('day') ?? '01';
  let hour = Number(map.get('hour') ?? '0');
  if (hour === 24) hour = 0;
  const minute = Number(map.get('minute') ?? '0');
  const wd = (map.get('weekday') ?? 'Mon').toLowerCase();
  const dias: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };

  return {
    fechaVe: `${year}-${month}-${day}`,
    hora: hour,
    minuto: minute,
    minutosActuales: hour * 60 + minute,
    diaSemana: dias[wd] ?? 1,
  };
}

/** Convierte 'HH:MM' en minutos desde medianoche. */
export function parseHoraAMinutos(hhmm: string, fallbackMinutos: number): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec((hhmm ?? '').trim());
  if (!m) return fallbackMinutos;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min) || h < 0 || h > 23 || min < 0 || min > 59) {
    return fallbackMinutos;
  }
  return h * 60 + min;
}

/** Evalúa determinísticamente el estado del recordatorio para un instante dado. */
export function evaluarRecordatorioJornada(
  ahora: Date,
  config: ConfigRecordatorioJornada,
  estadoDia: EstadoRecordatorioDia,
): EvaluacionRecordatorio {
  const inst = instanteEnCaracas(ahora);
  const esDiaHabil = config.incluirDomingo ? true : inst.diaSemana >= 1 && inst.diaSemana <= 6;

  const m1 = parseHoraAMinutos(config.hora1, 16 * 60);
  const m2Raw = parseHoraAMinutos(config.hora2, 16 * 60 + 30);
  const m2 = Math.max(m1, m2Raw);

  let hitoAlcanzado: 0 | 1 | 2 = 0;
  if (esDiaHabil) {
    if (inst.minutosActuales >= m2) hitoAlcanzado = 2;
    else if (inst.minutosActuales >= m1) hitoAlcanzado = 1;
  }

  const avisoActivo = esDiaHabil && hitoAlcanzado > 0 && !estadoDia.enviado;
  const pospuestoEsteHito = estadoDia.pospuestoHito != null && estadoDia.pospuestoHito >= hitoAlcanzado;
  const mostrarBanner = avisoActivo && !pospuestoEsteHito;

  let hitoANotificar: 1 | 2 | null = null;
  if (avisoActivo) {
    if (hitoAlcanzado === 2 && !estadoDia.hito2Notificado) hitoANotificar = 2;
    else if (hitoAlcanzado >= 1 && !estadoDia.hito1Notificado) hitoANotificar = 1;
  }

  return {
    fechaVe: inst.fechaVe,
    diaSemana: inst.diaSemana,
    minutosActuales: inst.minutosActuales,
    esDiaHabil,
    hitoAlcanzado,
    avisoActivo,
    mostrarBanner,
    hitoANotificar,
  };
}

export function leerConfigRecordatorio(modulo: ModuloReporteDiario): ConfigRecordatorioJornada {
  if (typeof window === 'undefined') return { ...CONFIG_DEFECTO_JORNADA };
  try {
    const raw = localStorage.getItem(KEY_CONFIG(modulo));
    if (!raw) return { ...CONFIG_DEFECTO_JORNADA };
    const parsed = JSON.parse(raw) as Partial<ConfigRecordatorioJornada>;
    return {
      hora1: typeof parsed.hora1 === 'string' && parsed.hora1 ? parsed.hora1 : CONFIG_DEFECTO_JORNADA.hora1,
      hora2: typeof parsed.hora2 === 'string' && parsed.hora2 ? parsed.hora2 : CONFIG_DEFECTO_JORNADA.hora2,
      incluirDomingo: Boolean(parsed.incluirDomingo),
    };
  } catch {
    return { ...CONFIG_DEFECTO_JORNADA };
  }
}

export function guardarConfigRecordatorio(modulo: ModuloReporteDiario, cfg: ConfigRecordatorioJornada): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(KEY_CONFIG(modulo), JSON.stringify(cfg));
    notificarCambioRecordatorio(modulo);
  } catch { /* ignore */ }
}

export function leerEstadoDia(modulo: ModuloReporteDiario, fechaVe: string): EstadoRecordatorioDia {
  if (typeof window === 'undefined') return { ...ESTADO_VACIO_DIA };
  try {
    const raw = localStorage.getItem(KEY_DIA(modulo, fechaVe));
    if (!raw) return { ...ESTADO_VACIO_DIA };
    const parsed = JSON.parse(raw) as Partial<EstadoRecordatorioDia>;
    return {
      hito1Notificado: Boolean(parsed.hito1Notificado),
      hito2Notificado: Boolean(parsed.hito2Notificado),
      enviado: Boolean(parsed.enviado),
      pospuestoHito: parsed.pospuestoHito === 1 || parsed.pospuestoHito === 2 ? parsed.pospuestoHito : null,
    };
  } catch {
    return { ...ESTADO_VACIO_DIA };
  }
}

export function guardarEstadoDia(modulo: ModuloReporteDiario, fechaVe: string, estado: EstadoRecordatorioDia): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(KEY_DIA(modulo, fechaVe), JSON.stringify(estado));
    notificarCambioRecordatorio(modulo);
  } catch { /* ignore */ }
}

export function limpiarEstadoDia(modulo: ModuloReporteDiario, fechaVe: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(KEY_DIA(modulo, fechaVe));
    notificarCambioRecordatorio(modulo);
  } catch { /* ignore */ }
}

/** Formatea una hora 'HH:MM' a etiqueta legible '4:00 p. m.'. */
export function formatearHora12(hhmm: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec((hhmm ?? '').trim());
  if (!m) return hhmm;
  const h = Number(m[1]);
  const min = m[2];
  const sufijo = h >= 12 ? 'p. m.' : 'a. m.';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${min} ${sufijo}`;
}
