/* ============================================================
   Control de Maquinaria · Reporte Dinámico de Bitácora
   Dos reportes moldeables en formato ficha técnica (1 a 1 o todos):
     1) MANTENIMIENTO Y SERVICIO (correlativo SRV-001, SRV-002…)
     2) REPUESTOS E INSUMOS estilo factura (correlativo COD-001, COD-002…)
   Cruza bitácora, órdenes de servicio, compras (OC/CS/SD), tesorería
   (comprobantes y datos de pago) e históricos cargados manualmente,
   sincronizando automáticamente los correlativos siguientes cuando
   se carga o modifica un registro.
   ============================================================ */

import { norm } from '@/shared/lib/texto';
import type { MaquinariaEquipo } from './maquinariaEquipos.repository';
import type { MantenimientoMaquinaria } from './maquinariaMant.repository';
import { TIPOS_MANTENIMIENTO } from './maquinariaMant.repository';
import {
  extraerDocumentosDeTexto,
  extraerManoObraDeTexto,
  extraerRepuestosDeObservacion,
  resumenTextoRepuestosBitacora,
  totalRepuestosBitacora,
} from './bitacoraRepuestos';
import type { LecturaVigente, OrdenServicio } from './flota.repository';
import { etiquetaServicio } from './flota';
import { avisoDeEquipo } from './avisoEquipo';

export type TipoReporteBitacora = 'mantenimiento_servicio' | 'repuestos_insumos';
export type AlcanceReporteBitacora = 'equipo' | 'todos';
export type PrefijoCorrelativoBitacora = 'SRV' | 'COD';

export interface FacturaAdjunto {
  bucket: 'compras-oc' | 'servicios-directos' | 'maquinaria-bitacora-facturas' | 'maquinaria-os-fotos';
  path: string;
  nombre: string;
  tipo: 'factura' | 'comprobante' | 'solicitud' | 'otro';
}

export interface DatosPagoResumen {
  metodoTexto: string;
  comprobanteNumero: string | null;
  fechaPago: string | null;
  cajaNombre: string | null;
  cuenta: string | null;
  montoPagado: number | null;
  monedaPagada: string | null;
}

export interface ItemRepuestoLinea {
  descripcion: string;
  categoria?: string | null;
  marca?: string | null;
  numeroFactura?: string | null;
  cantidad: number;
  unidad: string;
  precioUnitario: number | null;
  subtotal: number | null;
  precioUnitarioBs?: number | null;
  subtotalBs?: number | null;
  moneda: string;
  origen: 'compra' | 'almacen' | 'bitacora' | 'historico';
}

export interface RegistroMantenimientoServicio {
  id: string;
  /** Código correlativo sincronizado: SRV-001, SRV-002… */
  codigo: string;
  correlativoNum: number;
  correlativoFijo: boolean;
  equipoId: string;
  fecha: string;
  ordenTemporal: string;
  origen: 'bitacora' | 'orden_servicio' | 'solicitud_servicio' | 'servicio_directo' | 'historico';
  esHistorico: boolean;
  historicoId: string | null;
  codigoReferencia: string | null;
  tipoMantenimiento: string;
  servicioRealizado: string;
  tallerOMecanico: string | null;
  solicitadoPor: string | null;
  autorizadoPor?: string | null;
  analistaSolicitud: string | null;
  costoServicio: number | null;
  /** Monto simultáneo en Bolívares cuando el pago/factura lleva doble moneda ($ y Bs). */
  costoServicioBs: number | null;
  /** Costo adicional de mano de obra (opcional, se suma a los totales). */
  manoObraCosto?: number | null;
  manoObraDescripcion?: string | null;
  moneda: string;
  estadoCompra: string | null;
  numeroFactura: string | null;
  numeroComprobantePago: string | null;
  datosPago: DatosPagoResumen | null;
  facturas: FacturaAdjunto[];
  horometro: number | null;
  kilometraje: number | null;
  alertaKm: number | null;
  fechaProximoRegistro: string | null;
  /** Detalle de múltiples reparaciones/trabajos cargados en una sola orden de mantenimiento. */
  items?: ItemRepuestoLinea[];
  notas: string | null;
}

export interface RegistroRepuestosInsumos {
  id: string;
  /** Código correlativo sincronizado: COD-001, COD-002… */
  codigo: string;
  correlativoNum: number;
  correlativoFijo: boolean;
  equipoId: string;
  fecha: string;
  ordenTemporal: string;
  esHistorico: boolean;
  historicoId: string | null;
  codigoReferencia: string | null;
  solicitadoPor: string | null;
  autorizadoPor?: string | null;
  analistaSolicitud: string | null;
  proveedor: string | null;
  items: ItemRepuestoLinea[];
  total: number | null;
  /** Total simultáneo en Bolívares (cuando se registra en $ y Bs o solo en Bs). */
  totalBs: number | null;
  /** Costo adicional de mano de obra asociado a la instalación/montaje de repuestos. */
  manoObraCosto?: number | null;
  manoObraDescripcion?: string | null;
  moneda: string;
  datosPago: DatosPagoResumen | null;
  numeroFactura: string | null;
  numeroComprobantePago: string | null;
  facturas: FacturaAdjunto[];
  estadoCompra: string | null;
  notas: string | null;
}

export interface ProximoMantenimientoInfo {
  fechaEstimada: string | null;
  detalleLectura: string | null;
  etiqueta: string;
}

export interface FichaEquipoReporte {
  equipo: MaquinariaEquipo;
  mantenimientos: RegistroMantenimientoServicio[];
  repuestos: RegistroRepuestosInsumos[];
  totalesMantPorMoneda: Record<string, number>;
  totalesRepPorMoneda: Record<string, number>;
  /** Consolidado de Mantenimiento + Repuestos de esta unidad (paridad con hoja de Flota). */
  totalesConsolidadosPorMoneda: Record<string, number>;
  proximoMantenimiento: ProximoMantenimientoInfo;
}

export interface FiltroReporteDinamicoBitacora {
  tipoReporte: TipoReporteBitacora;
  alcance: AlcanceReporteBitacora;
  equipoId: string;
  desde: string;
  hasta: string;
  busqueda: string;
  tipoMantenimiento: string;
  proveedorOTaller: string;
  soloConCosto: boolean;
  soloConFactura: boolean;
  fechaProximoManual: string;
}

export const FILTRO_REPORTE_DINAMICO_INICIAL: FiltroReporteDinamicoBitacora = {
  tipoReporte: 'mantenimiento_servicio',
  alcance: 'todos',
  equipoId: '',
  desde: '',
  hasta: '',
  busqueda: '',
  tipoMantenimiento: '',
  proveedorOTaller: '',
  soloConCosto: false,
  soloConFactura: false,
  fechaProximoManual: '',
};

/* ───────────── Tipos crudos para el ensamblador puro ───────────── */

export interface HistoricoBitacoraItemCrudo {
  descripcion?: string | null;
  categoria?: string | null;
  marca?: string | null;
  numeroFactura?: string | null;
  cantidad?: number | null;
  unidad?: string | null;
  precioUnitario?: number | null;
  subtotal?: number | null;
  precioUnitarioBs?: number | null;
  subtotalBs?: number | null;
  moneda?: string | null;
}

export interface HistoricoBitacoraCrudo {
  id: string;
  tipo_reporte: TipoReporteBitacora;
  correlativo_num?: number | null;
  correlativo_fijo?: boolean | null;
  codigo?: string | null;
  equipo_id: string;
  fecha: string;
  tipo_mantenimiento?: string | null;
  servicio_realizado?: string | null;
  taller_o_mecanico?: string | null;
  proveedor?: string | null;
  solicitado_por?: string | null;
  autorizado_por?: string | null;
  analista_solicitud?: string | null;
  costo?: number | string | null;
  costo_bs?: number | string | null;
  moneda?: string | null;
  datos_pago?: string | null;
  numero_comprobante?: string | null;
  numero_factura?: string | null;
  kilometraje?: number | string | null;
  horometro?: number | string | null;
  fecha_proximo_mantenimiento?: string | null;
  items?: HistoricoBitacoraItemCrudo[] | null;
  factura_bucket?: string | null;
  factura_path?: string | null;
  factura_nombre?: string | null;
  notas?: string | null;
  created_by?: string | null;
  actor_name?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface AnclaCorrelativoCruda {
  registro_key: string;
  tipo_reporte: TipoReporteBitacora;
  correlativo_num: number;
}

export interface OrdenItemCrudo {
  nombre?: string | null;
  descripcion?: string | null;
  cantidad?: number | null;
  unidad?: string | null;
  precio?: number | null;
  precio_usd?: number | null;
  precio_eur?: number | null;
  equipo_id?: string | null;
  equipo_nombre?: string | null;
  categoria_servicio?: string | null;
  orden_servicio?: string | null;
  insumo_nombre?: string | null;
  insumo_producto_id?: string | null;
  productoId?: string | null;
  pieza_maquinaria?: boolean | null;
  sin_insumo?: boolean | null;
  es_servicio?: boolean | null;
  finalidad?: string | null;
}

export interface MetodoPagoCrudo {
  metodo?: string | null;
  moneda?: string | null;
  monto?: number | null;
  datos?: Record<string, unknown> | null;
}

export interface OrdenCrudaBitacora {
  id: string;
  codigo: string;
  oc_codigo?: string | null;
  /** En GT la columna se llama `tipo`; en MGG se llama `clase`. */
  tipo?: string | null;
  clase?: string | null;
  estado?: string | null;
  eliminado_en?: string | null;
  solicitante?: string | null;
  solicitante_email?: string | null;
  oc_creada_por?: string | null;
  oc_emitida_por?: string | null;
  aprobada_por?: string | null;
  proveedor_id?: string | null;
  total?: number | string | null;
  total_moneda?: string | null;
  moneda?: string | null;
  created_at: string;
  pagada_en?: string | null;
  caja_id?: string | null;
  caja_mov_id?: string | null;
  factura_path?: string | null;
  factura_nombre?: string | null;
  factura_recepcion_path?: string | null;
  factura_recepcion_nombre?: string | null;
  comprobantes_pago?: Array<{ path?: string; nombre?: string }> | null;
  metodo_pago?: MetodoPagoCrudo[] | null;
  items?: OrdenItemCrudo[] | null;
  motivo?: string | null;
  finalidad?: string | null;
  numero_administracion?: string | null;
}

export interface ServicioDirectoItemCrudo {
  descripcion?: string | null;
  cantidad?: number | null;
  gasto?: number | null;
  equipo_id?: string | null;
  equipo_nombre?: string | null;
  insumo_nombre?: string | null;
  insumo_producto_id?: string | null;
  sin_insumo?: boolean | null;
  categoria?: string | null;
}

export interface ServicioDirectoCrudo {
  id: string;
  codigo?: string | null;
  descripcion?: string | null;
  estado?: string | null;
  eliminado_en?: string | null;
  gasto?: number | string | null;
  moneda?: string | null;
  proveedor_id?: string | null;
  proveedor_nombre?: string | null;
  equipo_id?: string | null;
  equipo_nombre?: string | null;
  solicitante?: string | null;
  actor?: string | null;
  actor_name?: string | null;
  created_at: string;
  finalizada_at?: string | null;
  pagada_at?: string | null;
  caja_id?: string | null;
  caja_mov_id?: string | null;
  adjunto_path?: string | null;
  adjunto_nombre?: string | null;
  facturas?: Array<{ path?: string; nombre?: string }> | null;
  pago_legs?: Array<{ monto?: number; moneda?: string; cajaId?: string; cuenta?: string }> | null;
  pago_externo?: boolean | null;
  pago_externo_nombre?: string | null;
  items?: ServicioDirectoItemCrudo[] | null;
}

export interface EntregaAlmacenCruda {
  id: string;
  codigo: string;
  equipo_id: string;
  ref_codigo?: string | null;
  almacen?: string | null;
  items?: Array<{ nombre?: string; cantidad?: number; unidad?: string }> | null;
  entregado_por?: string | null;
  entregado_por_nombre?: string | null;
  created_at: string;
}

export interface MovimientoCajaCrudo {
  id: string;
  caja_id?: string | null;
  tipo?: string | null;
  monto?: number | string | null;
  moneda?: string | null;
  motivo?: string | null;
  cuenta?: string | null;
  beneficiario?: string | null;
  ref_orden_id?: string | null;
  nota_entrega?: string | null;
  gasto_correlativo?: string | null;
  at?: string | null;
}

export interface ContextoEnsamblajeBitacora {
  equipos: MaquinariaEquipo[];
  mantenimientos: MantenimientoMaquinaria[];
  ordenesServicio: OrdenServicio[];
  ordenesCompra: OrdenCrudaBitacora[];
  serviciosDirectos: ServicioDirectoCrudo[];
  entregasAlmacen: EntregaAlmacenCruda[];
  movimientosCaja: MovimientoCajaCrudo[];
  historicos?: HistoricoBitacoraCrudo[];
  anclasCorrelativo?: AnclaCorrelativoCruda[];
  cajasPorId: Map<string, string>;
  proveedoresPorId: Map<string, string>;
  lecturasPorEquipo: Map<string, LecturaVigente>;
  resolverNombre: (guardado?: string | null, correo?: string | null) => string;
}

/* ───────────── Correlativos SRV-XXX / COD-XXX sincronizados ───────────── */

export function prefijoDeReporte(tipo: TipoReporteBitacora): PrefijoCorrelativoBitacora {
  return tipo === 'mantenimiento_servicio' ? 'SRV' : 'COD';
}

export function formatearCodigoCorrelativo(prefijo: PrefijoCorrelativoBitacora, numero: number): string {
  const n = Math.max(1, Math.floor(Number.isFinite(numero) ? numero : 1));
  return `${prefijo}-${String(n).padStart(3, '0')}`;
}

export function parsearNumeroCorrelativo(valor: string | number | null | undefined): number | null {
  if (valor == null || valor === '') return null;
  if (typeof valor === 'number') {
    const n = Math.floor(valor);
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  const m = String(valor).trim().match(/(?:SRV|COD)?\s*-?\s*(\d+)/i);
  if (!m) return null;
  const n = parseInt(m[1], 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

interface ItemCorrelativo {
  id: string;
  fecha: string;
  ordenTemporal: string;
  correlativoNum: number;
  correlativoFijo: boolean;
  codigo: string;
}

/**
 * Asigna códigos correlativos (SRV-001… / COD-001…) a todos los registros de un
 * tipo de reporte y los sincroniza automáticamente con los siguientes:
 *  - Por defecto ordena cronológicamente (fecha ASC) y numera 001, 002, 003…
 *    Si se carga data vieja con fecha anterior, toma su posición cronológica y
 *    los registros siguientes se sincronizan automáticamente (+1).
 *  - Si un registro tiene un correlativo fijado/modificado manualmente (`anclas`
 *    o `correlativoFijo`), ese registro toma ese número y todos los registros
 *    siguientes continúan secuencialmente desde `N + 1` (sin duplicados ni huecos
 *    involuntarios). Si se fijó un número anterior a su posición cronológica, se
 *    reubica en ese puesto y desplaza a los siguientes en cascada.
 */
export function asignarCorrelativosSincronizados<T extends ItemCorrelativo>(
  registros: T[],
  prefijo: PrefijoCorrelativoBitacora,
  anclasPorId: Map<string, number>,
): T[] {
  if (!registros.length) return [];

  // 1. Orden base cronológico estable (más antiguo primero = 001)
  const ordenados = [...registros].sort((a, b) => {
    if (a.fecha !== b.fecha) return a.fecha < b.fecha ? -1 : 1;
    if (a.ordenTemporal !== b.ordenTemporal) return a.ordenTemporal < b.ordenTemporal ? -1 : 1;
    return a.id.localeCompare(b.id);
  });

  // 2. Si hay registros con ancla manual que apuntan a un puesto anterior a su índice actual,
  //    los reubicamos en orden creciente de ancla para que desplacen limpiamente a los siguientes.
  const conAncla = ordenados
    .map((r) => ({ r, ancla: anclasPorId.get(r.id) ?? (r.correlativoFijo && r.correlativoNum > 0 ? r.correlativoNum : null) }))
    .filter((x): x is { r: T; ancla: number } => x.ancla != null && x.ancla > 0)
    .sort((a, b) => a.ancla - b.ancla);

  for (const { r, ancla } of conAncla) {
    const idxActual = ordenados.indexOf(r);
    const destino = Math.min(ordenados.length - 1, Math.max(0, ancla - 1));
    if (idxActual > destino) {
      ordenados.splice(idxActual, 1);
      ordenados.splice(destino, 0, r);
    }
  }

  // 3. Recorrido lineal sincronizando cada registro y los siguientes
  let siguiente = 1;
  return ordenados.map((r) => {
    const ancla = anclasPorId.get(r.id) ?? (r.correlativoFijo && r.correlativoNum > 0 ? r.correlativoNum : null);
    const fijado = ancla != null && ancla > 0;
    const asignado = fijado ? Math.max(siguiente, ancla) : siguiente;
    siguiente = asignado + 1;
    return {
      ...r,
      correlativoNum: asignado,
      correlativoFijo: fijado,
      codigo: formatearCodigoCorrelativo(prefijo, asignado),
    };
  });
}

/**
 * Calcula qué correlativo tendría un registro nuevo con una fecha dada (y opcionalmente
 * un número manual) y cuántos registros existentes se sincronizarían después de él.
 */
export function previsualizarCorrelativoNuevo(
  existentes: Array<{ id: string; fecha: string; ordenTemporal: string; correlativoNum: number; correlativoFijo: boolean; codigo: string }>,
  prefijo: PrefijoCorrelativoBitacora,
  fechaNueva: string,
  anclasPorId: Map<string, number>,
  correlativoManual?: number | null,
): { codigoAsignado: string; numeroAsignado: number; desplazados: number } {
  const tempId = '__nuevo_preview__';
  const anclas = new Map(anclasPorId);
  const manual = parsearNumeroCorrelativo(correlativoManual);
  if (manual != null) anclas.set(tempId, manual);

  const antes = new Map(existentes.map((e) => [e.id, e.correlativoNum]));
  const simulado = asignarCorrelativosSincronizados(
    [
      ...existentes,
      {
        id: tempId,
        fecha: diaIso(fechaNueva) || '9999-12-31',
        ordenTemporal: '9999-12-31T23:59:59.999Z',
        correlativoNum: manual ?? 0,
        correlativoFijo: manual != null,
        codigo: '',
      },
    ],
    prefijo,
    anclas,
  );
  const nuevo = simulado.find((x) => x.id === tempId)!;
  let desplazados = 0;
  for (const x of simulado) {
    if (x.id === tempId) continue;
    if (antes.get(x.id) !== x.correlativoNum) desplazados += 1;
  }
  return {
    codigoAsignado: nuevo.codigo,
    numeroAsignado: nuevo.correlativoNum,
    desplazados,
  };
}

/* ───────────── Utilidades de formato y extracción ───────────── */

const METODO_LABEL: Record<string, string> = {
  transferencia: 'Transferencia',
  pago_movil: 'Pago móvil',
  efectivo_usd: 'Efectivo USD',
  efectivo_bs: 'Efectivo Bs',
  zelle: 'Zelle',
  binance_usdt: 'Binance USDT',
  usdt: 'USDT',
  credito: 'Crédito',
  cheque: 'Cheque',
};

const ESTADO_COMPRA_LABEL: Record<string, string> = {
  pendiente: 'Solicitado',
  aprobada: 'Aprobado',
  oc_creada: 'Por aprobación',
  cuenta_abierta: 'Crédito / cuenta abierta',
  confirmada_metodo: 'Confirmado (método)',
  oc_aprobada: 'Confirmado pagar',
  por_recibir: 'Por recibir',
  pagada: 'Pagado',
  recibida: 'Recibido / realizado',
  finalizada: 'Finalizado',
};

const num = (v: unknown): number | null => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const round2 = (n: number): number => Math.round(n * 100) / 100;

export function diaIso(iso?: string | null): string {
  if (!iso) return '';
  if (iso.length === 10 && /^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

export function fmtFechaCorta(iso?: string | null): string {
  const f = diaIso(iso);
  const [y, m, d] = f.split('-');
  return y && m && d ? `${d}/${m}/${y}` : f || '—';
}

export function normalizarMoneda(m?: string | null): string {
  const raw = (m ?? '').trim().toUpperCase();
  if (!raw || raw === '$' || raw === 'USD' || raw === 'DIVISA' || raw === 'DIVISAS') return 'USD';
  if (raw === 'USDT') return 'USDT';
  if (raw === 'BS' || raw === 'VES' || raw === 'BOLIVARES' || raw === 'BOLÍVARES') return 'Bs';
  if (raw === 'EUR' || raw === '€') return 'EUR';
  return raw;
}

export function fmtMontoMoneda(monto: number | null | undefined, moneda = 'USD'): string {
  if (monto == null || !Number.isFinite(monto)) return '—';
  const mon = normalizarMoneda(moneda);
  const numStr = Number(monto).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (mon === 'Bs') return `Bs ${numStr}`;
  if (mon === 'EUR') return `€ ${numStr}`;
  if (mon === 'USDT') return `${numStr} USDT`;
  return `$ ${numStr}`;
}

export function limpiarEmojisTexto(s: string): string {
  return s.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/gu, '').replace(/\s+/g, ' ').trim();
}

export function etiquetaTipoMantLimpia(tipo?: string | null, tipos?: string[] | null): string {
  const lista = Array.isArray(tipos) && tipos.length ? tipos : tipo ? [tipo] : [];
  if (!lista.length) return 'MANTENIMIENTO GENERAL';
  const nombres = [...new Set(lista.map((t) => {
    const found = TIPOS_MANTENIMIENTO.find((x) => x.value === t);
    return (found ? found.label : limpiarEmojisTexto(t)).toUpperCase();
  }).filter(Boolean))];
  return nombres.join(' · ') || 'MANTENIMIENTO GENERAL';
}

/**
 * Extrae el número de comprobante / referencia de pago desde los movimientos de
 * Tesorería (`movimientos_caja`) y/o los datos de la orden.
 */
export function extraerNumeroComprobanteTesoreria(
  movs: MovimientoCajaCrudo[],
  orden?: { numero_administracion?: string | null; oc_codigo?: string | null } | null,
): string | null {
  const refs: string[] = [];
  const agregar = (v?: string | null) => {
    const limpio = (v ?? '').trim();
    if (limpio && !refs.includes(limpio)) refs.push(limpio);
  };

  for (const m of movs) {
    if (m.gasto_correlativo) agregar(m.gasto_correlativo);
    if (m.nota_entrega) agregar(`NE ${m.nota_entrega}`);
    const motivo = m.motivo ?? '';
    const matches = motivo.matchAll(/(?:Ref\.\s*Bs|ID\s*Binance|Ref\.?\s*(?:Pago|Transf\.?)?|Comprobante\s*#?)\s*(?:\([^)]+\)\s*)?[A-Za-z0-9-]{3,}/gi);
    for (const match of matches) {
      agregar(match[0].replace(/\s+/g, ' ').trim());
    }
  }
  if (!refs.length && orden?.numero_administracion) {
    agregar(orden.numero_administracion);
  }
  return refs.length ? refs.join(' · ') : null;
}

/** Formatea los datos del pago uniendo Compras (`metodo_pago`) y Tesorería (`movimientos_caja`). */
export function construirDatosPago(
  metodoPago: MetodoPagoCrudo[] | null | undefined,
  movs: MovimientoCajaCrudo[],
  cajasPorId: Map<string, string>,
  ordenMeta?: {
    pagadaEn?: string | null;
    numeroAdministracion?: string | null;
    ocCodigo?: string | null;
    pagoLegs?: Array<{ monto?: number; moneda?: string; cajaId?: string; cuenta?: string }> | null;
    pagoExterno?: boolean | null;
    pagoExternoNombre?: string | null;
  },
): DatosPagoResumen | null {
  const movsReales = movs.filter((m) => !/^Comisi[oó]n bancaria/i.test((m.motivo ?? '').trim()));
  const comprobanteNumero = extraerNumeroComprobanteTesoreria(movsReales.length ? movsReales : movs, {
    numero_administracion: ordenMeta?.numeroAdministracion,
    oc_codigo: ordenMeta?.ocCodigo,
  });

  const partesMetodo: string[] = [];
  if (Array.isArray(metodoPago)) {
    for (const mp of metodoPago) {
      const lbl = METODO_LABEL[(mp.metodo ?? '').toLowerCase()] ?? (mp.metodo ?? '');
      const mon = mp.moneda ? normalizarMoneda(mp.moneda) : '';
      const datos = mp.datos ?? {};
      const detalleDato = [
        typeof datos.banco === 'string' ? datos.banco : '',
        typeof datos.telefono === 'string' ? datos.telefono : '',
        typeof datos.email_o_id === 'string' ? datos.email_o_id : '',
        typeof datos.titular === 'string' ? datos.titular : '',
      ].filter(Boolean).slice(0, 2).join(' · ');
      const txt = [lbl, mon, detalleDato].filter(Boolean).join(' ');
      if (txt) partesMetodo.push(txt);
    }
  }

  if (!partesMetodo.length && Array.isArray(ordenMeta?.pagoLegs)) {
    for (const leg of ordenMeta.pagoLegs) {
      const caja = leg.cajaId ? cajasPorId.get(leg.cajaId) : '';
      const txt = [caja, leg.cuenta, leg.moneda ? normalizarMoneda(leg.moneda) : ''].filter(Boolean).join(' · ');
      if (txt) partesMetodo.push(txt);
    }
  }

  if (!partesMetodo.length && ordenMeta?.pagoExterno) {
    partesMetodo.push(ordenMeta.pagoExternoNombre ? `Pago externo (${ordenMeta.pagoExternoNombre})` : 'Pago externo');
  }

  const movPrincipal = movsReales[0] ?? movs[0] ?? null;
  const cajaNombre = movPrincipal?.caja_id ? (cajasPorId.get(movPrincipal.caja_id) ?? null) : null;
  const cuenta = movPrincipal?.cuenta ?? null;
  const fechaPago = diaIso(movPrincipal?.at ?? ordenMeta?.pagadaEn) || null;
  const monedaPagada = movPrincipal?.moneda ? normalizarMoneda(movPrincipal.moneda) : null;
  const montoPagado = movsReales.length
    ? round2(movsReales.reduce((acc, m) => acc + (num(m.monto) ?? 0), 0))
    : null;

  if (!partesMetodo.length && !comprobanteNumero && !movPrincipal) return null;

  const metodoTexto = partesMetodo.length
    ? partesMetodo.join(' | ')
    : [cajaNombre, cuenta, monedaPagada].filter(Boolean).join(' · ') || 'Pagado en Tesorería';

  return {
    metodoTexto,
    comprobanteNumero,
    fechaPago,
    cajaNombre,
    cuenta,
    montoPagado,
    monedaPagada,
  };
}

/** Extrae las facturas y comprobantes adjuntos de una orden (`compras-oc`). */
export function extraerFacturasDeOrden(o: OrdenCrudaBitacora): FacturaAdjunto[] {
  const out: FacturaAdjunto[] = [];
  const vistos = new Set<string>();
  const agregar = (path: string | null | undefined, nombre: string | null | undefined, tipo: 'factura' | 'comprobante') => {
    const p = (path ?? '').trim();
    if (!p || vistos.has(p)) return;
    vistos.add(p);
    out.push({
      bucket: 'compras-oc',
      path: p,
      nombre: (nombre ?? '').trim() || p.split('/').pop() || (tipo === 'factura' ? 'Factura' : 'Comprobante'),
      tipo,
    });
  };
  agregar(o.factura_recepcion_path, o.factura_recepcion_nombre, 'factura');
  agregar(o.factura_path, o.factura_nombre, 'factura');
  if (Array.isArray(o.comprobantes_pago)) {
    for (const c of o.comprobantes_pago) agregar(c?.path, c?.nombre, 'comprobante');
  }
  return out;
}

/** Extrae facturas/adjuntos de un servicio directo (`servicios-directos`), compatible con GT y MGG. */
export function extraerFacturasDeServicioDirecto(sd: ServicioDirectoCrudo): FacturaAdjunto[] {
  const out: FacturaAdjunto[] = [];
  const vistos = new Set<string>();
  const agregar = (path?: string | null, nombre?: string | null) => {
    const p = (path ?? '').trim();
    if (!p || vistos.has(p)) return;
    vistos.add(p);
    out.push({
      bucket: 'servicios-directos',
      path: p,
      nombre: (nombre ?? '').trim() || p.split('/').pop() || 'Factura',
      tipo: 'factura',
    });
  };
  agregar(sd.adjunto_path, sd.adjunto_nombre);
  if (Array.isArray(sd.facturas)) {
    for (const f of sd.facturas) agregar(f?.path, f?.nombre);
  }
  return out;
}

function extraerFacturaDeHistorico(h: HistoricoBitacoraCrudo): FacturaAdjunto[] {
  const out: FacturaAdjunto[] = [];
  const vistos = new Set<string>();
  const normalizarBucket = (raw: string): FacturaAdjunto['bucket'] =>
    raw === 'compras-oc' || raw === 'servicios-directos' || raw === 'maquinaria-os-fotos'
      ? raw
      : 'maquinaria-bitacora-facturas';

  const docsExtra = extraerDocumentosDeTexto(h.notas).documentos;
  for (const d of docsExtra) {
    if (!d.path || vistos.has(d.path)) continue;
    vistos.add(d.path);
    out.push({
      bucket: normalizarBucket(d.bucket),
      path: d.path,
      nombre: d.nombre || d.path.split('/').pop() || 'Documento',
      tipo: d.tipo,
    });
  }

  const p = (h.factura_path ?? '').trim();
  if (p && !vistos.has(p)) {
    vistos.add(p);
    out.unshift({
      bucket: normalizarBucket((h.factura_bucket ?? '').trim()),
      path: p,
      nombre: (h.factura_nombre ?? '').trim() || p.split('/').pop() || 'Factura histórica',
      tipo: 'factura',
    });
  }
  return out;
}

/** Formatea una línea estilo factura: `- GOMA  4 UND  $ 3,40  TOTAL $ 13,60`. */
export function formatearLineaFacturaRepuesto(item: ItemRepuestoLinea): string {
  const cant = Number(item.cantidad || 0).toLocaleString('es-VE', { maximumFractionDigits: 2 });
  const unid = (item.unidad || 'UND').toUpperCase();
  const base = `- ${item.descripcion.toUpperCase()}  ${cant} ${unid}`;
  if (item.precioUnitario == null && item.subtotal == null) return base;
  const pUnit = item.precioUnitario != null ? fmtMontoMoneda(item.precioUnitario, item.moneda) : '—';
  const tot = item.subtotal != null ? fmtMontoMoneda(item.subtotal, item.moneda) : '—';
  return `${base}  ${pUnit}  TOTAL ${tot}`;
}

function esItemRepuesto(it: OrdenItemCrudo, ordenTipo?: string | null): boolean {
  if (ordenTipo === 'producto') return true;
  if (it.pieza_maquinaria === true) return true;
  if ((it.categoria_servicio ?? '').toUpperCase().includes('REPUESTO')) return true;
  if (it.insumo_producto_id || it.insumo_nombre) return true;
  if (it.sin_insumo === true || it.es_servicio === true) return false;
  return false;
}

function monedaDeOrden(o: OrdenCrudaBitacora, movs: MovimientoCajaCrudo[]): string {
  if (o.total_moneda) return normalizarMoneda(o.total_moneda);
  if (o.moneda) return normalizarMoneda(o.moneda);
  const mpMon = o.metodo_pago?.find((m) => m.moneda)?.moneda;
  if (mpMon) return normalizarMoneda(mpMon);
  const movMon = movs.find((m) => m.moneda)?.moneda;
  if (movMon) return normalizarMoneda(movMon);
  return 'USD';
}

function precioUnitarioDeItem(it: OrdenItemCrudo, moneda: string): number | null {
  if (moneda === 'EUR' && num(it.precio_eur) != null) return num(it.precio_eur);
  if ((moneda === 'USD' || moneda === 'USDT') && num(it.precio_usd) != null) return num(it.precio_usd);
  return num(it.precio);
}

function extraerCodigosTexto(texto?: string | null): { os?: string; ss?: string; cs?: string } {
  const t = texto ?? '';
  const os = t.match(/\bOS-\d{4}-\d+\b/i)?.[0]?.toUpperCase();
  const ss = t.match(/\bSS-\d{4}-\d+\b/i)?.[0]?.toUpperCase();
  const cs = t.match(/\bCS-\d{4}-\d+\b/i)?.[0]?.toUpperCase();
  return { os, ss, cs };
}

/**
 * Calcula la leyenda de PRÓXIMO MANTENIMIENTO del equipo.
 * Compatible con la firma de `avisoDeEquipo(equipo, lectura)` de toda la línea de productos (GT + MGG).
 */
export function calcularProximoMantenimiento(
  equipo: MaquinariaEquipo,
  lectura: LecturaVigente | null,
  mantenimientosEquipo: Array<{ fecha: string; fechaProximoRegistro?: string | null }>,
  fechaManual?: string | null,
): ProximoMantenimientoInfo {
  const manual = (fechaManual ?? '').trim();
  const av = avisoDeEquipo(equipo, lectura);

  const partesDetalle: string[] = [];
  if (av.avisoH && lectura?.horometro != null) {
    const metaH = Math.round(lectura.horometro + av.avisoH.restante);
    partesDetalle.push(`${metaH.toLocaleString('es-VE')} h (${av.avisoH.restante <= 0 ? `vencido ${Math.abs(av.avisoH.restante).toLocaleString('es-VE')} h` : `faltan ${av.avisoH.restante.toLocaleString('es-VE')} h`})`);
  } else if (Number(equipo.mantenimiento_cada_hrs) > 0) {
    partesDetalle.push(`cada ${Number(equipo.mantenimiento_cada_hrs).toLocaleString('es-VE')} h`);
  }
  if (av.avisoK && lectura?.kilometraje != null) {
    const metaK = Math.round(lectura.kilometraje + av.avisoK.restante);
    partesDetalle.push(`${metaK.toLocaleString('es-VE')} km (${av.avisoK.restante <= 0 ? `vencido ${Math.abs(av.avisoK.restante).toLocaleString('es-VE')} km` : `faltan ${av.avisoK.restante.toLocaleString('es-VE')} km`})`);
  } else if (Number(equipo.mantenimiento_cada_km) > 0) {
    partesDetalle.push(`cada ${Number(equipo.mantenimiento_cada_km).toLocaleString('es-VE')} km`);
  }
  const detalleLectura = partesDetalle.length ? partesDetalle.join(' · ') : null;

  if (manual) {
    return {
      fechaEstimada: manual,
      detalleLectura,
      etiqueta: `PRÓXIMO MANTENIMIENTO: ${fmtFechaCorta(manual)}`,
    };
  }

  // Si algún registro (ej. histórico cargado) define explícitamente la fecha del próximo mantenimiento, usar la más reciente
  const fechasProgramadas = mantenimientosEquipo
    .map((m) => diaIso(m.fechaProximoRegistro))
    .filter(Boolean)
    .sort();
  if (fechasProgramadas.length) {
    const ultimaProg = fechasProgramadas[fechasProgramadas.length - 1];
    return {
      fechaEstimada: ultimaProg,
      detalleLectura,
      etiqueta: `PRÓXIMO MANTENIMIENTO: ${fmtFechaCorta(ultimaProg)}`,
    };
  }

  const fechas = [...new Set(mantenimientosEquipo.map((m) => diaIso(m.fecha)).filter(Boolean))].sort();
  if (fechas.length >= 2) {
    const ultima = fechas[fechas.length - 1];
    const penultima = fechas[fechas.length - 2];
    const diffDias = Math.round((Date.parse(`${ultima}T12:00:00Z`) - Date.parse(`${penultima}T12:00:00Z`)) / 86_400_000);
    if (diffDias >= 7 && diffDias <= 180) {
      const est = new Date(`${ultima}T12:00:00Z`);
      est.setUTCDate(est.getUTCDate() + diffDias);
      const fechaEst = est.toISOString().slice(0, 10);
      return {
        fechaEstimada: fechaEst,
        detalleLectura,
        etiqueta: `PRÓXIMO MANTENIMIENTO: ${fmtFechaCorta(fechaEst)}`,
      };
    }
  }

  if (fechas.length === 1) {
    const ultima = fechas[0];
    const est = new Date(`${ultima}T12:00:00Z`);
    est.setUTCDate(est.getUTCDate() + 30);
    const fechaEst = est.toISOString().slice(0, 10);
    return {
      fechaEstimada: fechaEst,
      detalleLectura,
      etiqueta: detalleLectura
        ? `PRÓXIMO MANTENIMIENTO: ${fmtFechaCorta(fechaEst)} (${detalleLectura})`
        : `PRÓXIMO MANTENIMIENTO: ${fmtFechaCorta(fechaEst)}`,
    };
  }

  return {
    fechaEstimada: null,
    detalleLectura,
    etiqueta: detalleLectura
      ? `PRÓXIMO MANTENIMIENTO: ${detalleLectura.toUpperCase()}`
      : 'PRÓXIMO MANTENIMIENTO: POR PROGRAMAR',
  };
}

export function sumarTotalesPorMoneda(
  montos: Array<{ monto: number | null; moneda: string }>,
): Record<string, number> {
  const acc: Record<string, number> = {};
  for (const x of montos) {
    if (x.monto == null || !Number.isFinite(x.monto) || x.monto === 0) continue;
    const mon = normalizarMoneda(x.moneda);
    acc[mon] = round2((acc[mon] ?? 0) + x.monto);
  }
  return acc;
}

export function formatearTotalesPorMoneda(totales: Record<string, number>): string {
  const entradas = Object.entries(totales).filter(([, v]) => v > 0);
  if (!entradas.length) return '$ 0,00';
  return entradas.map(([mon, val]) => fmtMontoMoneda(val, mon)).join('  +  ');
}

/* ───────────── Buscador multi-término por todas las características ───────────── */

/** Determina el tipo de orden (`servicio` o `producto`), compatible con GT (`tipo`) y MGG (`clase`). */
function tipoDeOrden(o: OrdenCrudaBitacora): 'servicio' | 'producto' {
  const raw = (o.tipo || o.clase || '').trim().toLowerCase();
  if (raw === 'servicio') return 'servicio';
  if (raw === 'producto') return 'producto';
  const cod = (o.codigo || o.oc_codigo || '').trim().toUpperCase();
  if (cod.startsWith('SS-') || cod.startsWith('CS-')) return 'servicio';
  return 'producto';
}

function textoEquipoBuscable(eq: MaquinariaEquipo): string {
  const eqExt = eq as MaquinariaEquipo & {
    alias?: string | null;
    motor_serial?: string | null;
    motor_modelo?: string | null;
    estado_operativo?: string | null;
  };
  return [
    eq.equipo,
    eq.placa,
    eq.serial,
    eqExt.motor_serial,
    eqExt.motor_modelo,
    eq.marca,
    eq.modelo,
    eq.anio != null ? String(eq.anio) : '',
    eq.tipo,
    eq.color,
    eq.propietario,
    eq.ubicacion,
    eq.encargado_responsable,
    eq.combustible,
    eqExt.alias,
    eqExt.estado_operativo,
    eq.status,
  ].filter(Boolean).join(' ');
}

/** Verifica que TODOS los términos de la búsqueda coincidan en cualquier característica del equipo o registro. */
export function coincideBusquedaCompleta(busqueda: string, partes: Array<string | number | null | undefined>): boolean {
  const tokens = norm(busqueda).split(' ').filter(Boolean);
  if (!tokens.length) return true;
  const pajar = norm(partes.filter((p) => p != null && p !== '').map(String).join(' '));
  return tokens.every((tk) => pajar.includes(tk));
}

/* ───────────── Recolección base + correlativos sincronizados ───────────── */

export interface ColeccionRegistrosBitacora {
  mantenimientos: RegistroMantenimientoServicio[];
  repuestos: RegistroRepuestosInsumos[];
  anclasMant: Map<string, number>;
  anclasRep: Map<string, number>;
}

/**
 * Ensambla TODOS los registros (en vivo + históricos) y calcula sus correlativos
 * globales sincronizados (`SRV-001…` y `COD-001…`) antes de aplicar filtros de vista.
 */
export function recolectarRegistrosSincronizados(
  ctx: ContextoEnsamblajeBitacora,
): ColeccionRegistrosBitacora {
  const equiposPorId = new Map(ctx.equipos.map((e) => [e.id, e]));
  const ordenCompraPorId = new Map(ctx.ordenesCompra.map((o) => [o.id, o]));
  const ordenCompraPorCodigo = new Map<string, OrdenCrudaBitacora>();
  for (const o of ctx.ordenesCompra) {
    if (o.codigo) ordenCompraPorCodigo.set(o.codigo.toUpperCase(), o);
    if (o.oc_codigo) ordenCompraPorCodigo.set(o.oc_codigo.toUpperCase(), o);
  }
  const ordenServPorCodigo = new Map(ctx.ordenesServicio.map((os) => [os.codigo.toUpperCase(), os]));

  const movsPorOrdenId = new Map<string, MovimientoCajaCrudo[]>();
  const movPorId = new Map<string, MovimientoCajaCrudo>();
  for (const mc of ctx.movimientosCaja) {
    movPorId.set(mc.id, mc);
    if (mc.ref_orden_id) {
      const arr = movsPorOrdenId.get(mc.ref_orden_id) ?? [];
      arr.push(mc);
      movsPorOrdenId.set(mc.ref_orden_id, arr);
    }
  }

  const movsDeOrden = (o: OrdenCrudaBitacora): MovimientoCajaCrudo[] => {
    const arr = [...(movsPorOrdenId.get(o.id) ?? [])];
    if (o.caja_mov_id && movPorId.has(o.caja_mov_id) && !arr.some((x) => x.id === o.caja_mov_id)) {
      arr.push(movPorId.get(o.caja_mov_id)!);
    }
    return arr;
  };

  const movsDeSd = (sd: ServicioDirectoCrudo): MovimientoCajaCrudo[] => {
    const out: MovimientoCajaCrudo[] = [];
    if (sd.caja_mov_id && movPorId.has(sd.caja_mov_id)) out.push(movPorId.get(sd.caja_mov_id)!);
    return out;
  };

  const analistaDeOrden = (o: OrdenCrudaBitacora): string | null => {
    const email = o.oc_creada_por || o.oc_emitida_por || o.aprobada_por || null;
    if (!email) return null;
    return ctx.resolverNombre(null, email) || email;
  };

  const solicitanteDeOrden = (o: OrdenCrudaBitacora): string | null =>
    ctx.resolverNombre(o.solicitante, o.solicitante_email) || o.solicitante || null;

  const mantTodos: RegistroMantenimientoServicio[] = [];
  const repTodos: RegistroRepuestosInsumos[] = [];

  const osUsadasEnBitacora = new Set<string>();
  const ocUsadasEnMant = new Set<string>();

  // 1) Registros de Bitácora (`maquinaria_mantenimientos`)
  for (const m of ctx.mantenimientos) {
    if (!equiposPorId.has(m.equipo_id)) continue;
    const cods = extraerCodigosTexto(m.observacion);
    const os = cods.os ? ordenServPorCodigo.get(cods.os) : undefined;
    if (os) osUsadasEnBitacora.add(os.id);

    const oc = (os?.orden_compra_id ? ordenCompraPorId.get(os.orden_compra_id) : undefined)
      ?? (cods.ss ? ordenCompraPorCodigo.get(cods.ss) : undefined)
      ?? (cods.cs ? ordenCompraPorCodigo.get(cods.cs) : undefined);
    if (oc) ocUsadasEnMant.add(`${m.equipo_id}:${oc.id}`);

    const movs = oc ? movsDeOrden(oc) : [];
    const moneda = oc ? monedaDeOrden(oc, movs) : 'USD';
    const proveedor = oc?.proveedor_id ? (ctx.proveedoresPorId.get(oc.proveedor_id) ?? null) : null;
    const datosPago = oc
      ? construirDatosPago(oc.metodo_pago, movs, ctx.cajasPorId, {
          pagadaEn: oc.pagada_en,
          numeroAdministracion: oc.numero_administracion,
          ocCodigo: oc.oc_codigo,
        })
      : null;

    const repExtraido = extraerRepuestosDeObservacion(m.observacion, m.repuestos_items);
    const moExtraida = extraerManoObraDeTexto(repExtraido.observacionLimpia, m.costo_mano_obra, m.mano_obra_descripcion);
    const repItemsBit = repExtraido.items;
    const obsLimpiaBit = moExtraida.textoLimpio;
    const manoObraCostoBit = moExtraida.manoObra?.costo ?? null;
    const manoObraDescBit = moExtraida.manoObra?.descripcion ?? null;
    const resumenRepBit = repItemsBit.length ? resumenTextoRepuestosBitacora(repItemsBit) : '';

    const costoRaw = num(m.monto) ?? (repItemsBit.length ? totalRepuestosBitacora(repItemsBit) : null) ?? (oc ? num(oc.total) : null);
    const costoServicio = costoRaw != null && costoRaw > 0 ? round2(costoRaw) : null;
    const monedaFinal = num(m.monto) != null && m.moneda ? normalizarMoneda(m.moneda) : (m.moneda ? normalizarMoneda(m.moneda) : moneda);
    const codigosRef = [os?.codigo, oc?.oc_codigo || oc?.codigo].filter(Boolean).join(' · ') || null;
    const servicioRealizado = [
      (m.trabajo ?? '').trim(),
      m.pieza ? `Pieza: ${m.pieza}` : '',
      m.consumibles ? `Consumibles: ${m.consumibles}` : (resumenRepBit ? `Repuestos: ${resumenRepBit}` : ''),
    ].filter(Boolean).join('\n') || (os?.descripcion ?? 'Servicio registrado en bitácora');

    const tallerOMecanico = [
      (m.mecanico ?? '').trim(),
      proveedor && norm(proveedor) !== norm(m.mecanico ?? '') ? proveedor : '',
    ].filter(Boolean).join(' / ') || os?.responsable || null;

    const solicitadoPor = (m.solicitado_por ?? '').trim()
      || (oc ? solicitanteDeOrden(oc) : null)
      || (os ? ctx.resolverNombre(os.actor_name, os.created_by) : null)
      || ctx.resolverNombre(m.actor_name, m.created_by)
      || null;
    const autorizadoPor = (m.autorizado_por ?? '').trim()
      || (oc?.aprobada_por ? (ctx.resolverNombre(null, oc.aprobada_por) || oc.aprobada_por) : null)
      || null;

    const fecha = diaIso(m.fecha);
    const numFactBit = (m.numero_factura ?? '').trim() || null;
    const refPagoBit = (m.ref_pago ?? '').trim() || datosPago?.comprobanteNumero || null;

    // Si trae repuestos detallados en la misma factura, proyectarlos a REPUESTOS E INSUMOS (COD-XXX)
    if (repItemsBit.length > 0) {
      repTodos.push({
        id: `mant-rep-${m.id}`,
        codigo: '',
        correlativoNum: 0,
        correlativoFijo: false,
        equipoId: m.equipo_id,
        fecha,
        ordenTemporal: m.created_at || `${fecha}T00:00:00Z`,
        esHistorico: false,
        historicoId: null,
        codigoReferencia: codigosRef,
        solicitadoPor,
        autorizadoPor,
        analistaSolicitud: oc ? analistaDeOrden(oc) : null,
        proveedor: tallerOMecanico,
        items: repItemsBit.map((it) => ({
          descripcion: it.descripcion,
          marca: it.marca ?? null,
          numeroFactura: numFactBit,
          cantidad: it.cantidad,
          unidad: it.unidad,
          precioUnitario: it.precio_unitario,
          subtotal: it.subtotal,
          moneda: monedaFinal,
          origen: 'bitacora' as const,
        })),
        total: costoServicio,
        totalBs: monedaFinal === 'BS' ? costoServicio : null,
        manoObraCosto: manoObraCostoBit,
        manoObraDescripcion: manoObraDescBit,
        moneda: monedaFinal,
        datosPago,
        numeroFactura: numFactBit,
        numeroComprobantePago: refPagoBit,
        facturas: oc ? extraerFacturasDeOrden(oc) : [],
        estadoCompra: oc?.estado ? (ESTADO_COMPRA_LABEL[oc.estado] ?? oc.estado) : null,
        notas: obsLimpiaBit,
      });
    }

    const soloRepuestosPuro = m.tipo === 'repuestos'
      && repItemsBit.length > 0
      && num(m.aceite_lts) == null
      && num(m.refrigerante_lts) == null
      && num(m.gasoil_lts) == null;

    if (!soloRepuestosPuro) {
      mantTodos.push({
        id: `mant-${m.id}`,
        codigo: '',
        correlativoNum: 0,
        correlativoFijo: false,
        equipoId: m.equipo_id,
        fecha,
        ordenTemporal: m.created_at || `${fecha}T00:00:00Z`,
        origen: 'bitacora',
        esHistorico: false,
        historicoId: null,
        codigoReferencia: codigosRef,
        tipoMantenimiento: etiquetaTipoMantLimpia(m.tipo, m.tipos),
        servicioRealizado,
        tallerOMecanico,
        solicitadoPor,
        autorizadoPor,
        analistaSolicitud: oc ? analistaDeOrden(oc) : null,
        costoServicio,
        costoServicioBs: null,
        manoObraCosto: manoObraCostoBit,
        manoObraDescripcion: manoObraDescBit,
        moneda: monedaFinal,
        estadoCompra: oc?.estado ? (ESTADO_COMPRA_LABEL[oc.estado] ?? oc.estado) : null,
        numeroFactura: numFactBit,
        numeroComprobantePago: refPagoBit,
        datosPago,
        facturas: oc ? extraerFacturasDeOrden(oc) : [],
        horometro: num(m.horometro),
        kilometraje: num(m.kilometraje),
        alertaKm: num(m.alerta_km),
        fechaProximoRegistro: null,
        notas: obsLimpiaBit,
      });
    }
  }

  // 2) Órdenes de Servicio no reflejadas todavía en bitácora
  for (const os of ctx.ordenesServicio) {
    if (osUsadasEnBitacora.has(os.id) || os.estado === 'anulada' || !equiposPorId.has(os.equipo_id)) continue;
    const oc = os.orden_compra_id ? ordenCompraPorId.get(os.orden_compra_id) : undefined;
    if (oc) ocUsadasEnMant.add(`${os.equipo_id}:${oc.id}`);
    const movs = oc ? movsDeOrden(oc) : [];
    const moneda = oc ? monedaDeOrden(oc, movs) : 'USD';
    const proveedor = oc?.proveedor_id ? (ctx.proveedoresPorId.get(oc.proveedor_id) ?? null) : null;
    const datosPago = oc
      ? construirDatosPago(oc.metodo_pago, movs, ctx.cajasPorId, {
          pagadaEn: oc.pagada_en,
          numeroAdministracion: oc.numero_administracion,
          ocCodigo: oc.oc_codigo,
        })
      : null;
    const costoRaw = oc ? num(oc.total) : null;
    const fecha = diaIso(os.cerrada_at ?? os.created_at);

    mantTodos.push({
      id: `os-${os.id}`,
      codigo: '',
      correlativoNum: 0,
      correlativoFijo: false,
      equipoId: os.equipo_id,
      fecha,
      ordenTemporal: os.created_at || `${fecha}T00:00:00Z`,
      origen: 'orden_servicio',
      esHistorico: false,
      historicoId: null,
      codigoReferencia: [os.codigo, oc?.oc_codigo || oc?.codigo].filter(Boolean).join(' · '),
      tipoMantenimiento: limpiarEmojisTexto(etiquetaServicio(os.tipo, os.trabajos)).toUpperCase() || 'ORDEN DE SERVICIO',
      servicioRealizado: [os.trabajos?.join('\n'), os.descripcion, os.nota_cierre].filter(Boolean).join('\n') || 'Orden de servicio',
      tallerOMecanico: [os.responsable, proveedor].filter(Boolean).join(' / ') || null,
      solicitadoPor: (oc ? solicitanteDeOrden(oc) : null) || ctx.resolverNombre(os.actor_name, os.created_by) || null,
      analistaSolicitud: oc ? analistaDeOrden(oc) : null,
      costoServicio: costoRaw != null && costoRaw > 0 ? round2(costoRaw) : null,
      costoServicioBs: null,
      moneda,
      estadoCompra: oc?.estado ? (ESTADO_COMPRA_LABEL[oc.estado] ?? oc.estado) : null,
      numeroFactura: null,
      numeroComprobantePago: datosPago?.comprobanteNumero ?? null,
      datosPago,
      facturas: oc ? extraerFacturasDeOrden(oc) : [],
      horometro: num(os.horometro),
      kilometraje: num(os.kilometraje),
      alertaKm: null,
      fechaProximoRegistro: null,
      notas: os.nota_cierre ?? null,
    });
  }

  // 3) Órdenes de Compras (`ordenes`) ligadas a equipos
  for (const oc of ctx.ordenesCompra) {
    const items = Array.isArray(oc.items) ? oc.items : [];
    const itemsPorEquipo = new Map<string, OrdenItemCrudo[]>();
    for (const it of items) {
      if (!it.equipo_id || !equiposPorId.has(it.equipo_id)) continue;
      const arr = itemsPorEquipo.get(it.equipo_id) ?? [];
      arr.push(it);
      itemsPorEquipo.set(it.equipo_id, arr);
    }

    const movs = movsDeOrden(oc);
    const moneda = monedaDeOrden(oc, movs);
    const proveedor = oc.proveedor_id ? (ctx.proveedoresPorId.get(oc.proveedor_id) ?? null) : null;
    const datosPago = construirDatosPago(oc.metodo_pago, movs, ctx.cajasPorId, {
      pagadaEn: oc.pagada_en,
      numeroAdministracion: oc.numero_administracion,
      ocCodigo: oc.oc_codigo,
    });
    const facturas = extraerFacturasDeOrden(oc);
    const solicitadoPor = solicitanteDeOrden(oc);
    const analista = analistaDeOrden(oc);
    const estadoCompra = oc.estado ? (ESTADO_COMPRA_LABEL[oc.estado] ?? oc.estado) : null;
    const codigoRef = [oc.oc_codigo, oc.codigo].filter(Boolean).join(' · ') || oc.codigo;
    const fechaOc = diaIso(oc.pagada_en ?? oc.created_at);

    const ocTipo = tipoDeOrden(oc);
    for (const [eqId, eqItems] of itemsPorEquipo.entries()) {
      if (ocTipo === 'servicio' && !ocUsadasEnMant.has(`${eqId}:${oc.id}`)) {
        const soloServicio = eqItems.filter((it) => !esItemRepuesto(it, ocTipo) || it.es_servicio === true);
        const baseItems = soloServicio.length ? soloServicio : eqItems;
        const costoItems = baseItems.reduce((acc, it) => {
          const p = precioUnitarioDeItem(it, moneda);
          return acc + (p != null ? p * (num(it.cantidad) ?? 1) : 0);
        }, 0);
        const costo = costoItems > 0 ? round2(costoItems) : (itemsPorEquipo.size === 1 && (num(oc.total) ?? 0) > 0 ? round2(num(oc.total)!) : null);
        const tipoTxt = [...new Set(baseItems.map((it) => limpiarEmojisTexto(it.categoria_servicio || 'MANTENIMIENTO').toUpperCase()))].join(' · ');
        const desc = baseItems.map((it) => {
          const nombre = limpiarEmojisTexto(it.nombre || it.descripcion || 'Servicio');
          const fin = (it.finalidad ?? '').trim();
          return fin && norm(fin) !== norm(nombre) ? `${nombre} — ${fin}` : nombre;
        }).join('\n');

        mantTodos.push({
          id: `oc-mant-${oc.id}-${eqId}`,
          codigo: '',
          correlativoNum: 0,
          correlativoFijo: false,
          equipoId: eqId,
          fecha: fechaOc,
          ordenTemporal: oc.created_at || `${fechaOc}T00:00:00Z`,
          origen: 'solicitud_servicio',
          esHistorico: false,
          historicoId: null,
          codigoReferencia: codigoRef,
          tipoMantenimiento: tipoTxt || 'SERVICIO DE MANTENIMIENTO',
          servicioRealizado: desc || oc.finalidad || oc.motivo || 'Servicio de mantenimiento',
          tallerOMecanico: proveedor,
          solicitadoPor,
          analistaSolicitud: analista,
          costoServicio: costo,
          costoServicioBs: null,
          moneda,
          estadoCompra,
          numeroFactura: null,
          numeroComprobantePago: datosPago?.comprobanteNumero ?? null,
          datosPago,
          facturas,
          horometro: null,
          kilometraje: null,
          alertaKm: null,
          fechaProximoRegistro: null,
          notas: oc.motivo ?? oc.finalidad ?? null,
        });
      }

      const itemsRep = eqItems.filter((it) => esItemRepuesto(it, ocTipo));
      if (itemsRep.length) {
        const lineas: ItemRepuestoLinea[] = itemsRep.map((it) => {
          const cant = num(it.cantidad) ?? 1;
          const pUnit = precioUnitarioDeItem(it, moneda);
          const sub = pUnit != null ? round2(pUnit * cant) : null;
          return {
            descripcion: limpiarEmojisTexto(it.insumo_nombre || it.nombre || it.descripcion || 'Repuesto'),
            categoria: it.categoria_servicio ? limpiarEmojisTexto(it.categoria_servicio) : null,
            marca: null,
            numeroFactura: null,
            cantidad: cant,
            unidad: (it.unidad || 'UND').toUpperCase(),
            precioUnitario: pUnit != null && pUnit > 0 ? round2(pUnit) : null,
            subtotal: sub != null && sub > 0 ? sub : null,
            precioUnitarioBs: null,
            subtotalBs: null,
            moneda,
            origen: 'compra',
          };
        });
        const sumaLineas = round2(lineas.reduce((acc, l) => acc + (l.subtotal ?? 0), 0));
        const total = sumaLineas > 0
          ? sumaLineas
          : (itemsPorEquipo.size === 1 && (num(oc.total) ?? 0) > 0 ? round2(num(oc.total)!) : null);

        repTodos.push({
          id: `oc-rep-${oc.id}-${eqId}`,
          codigo: '',
          correlativoNum: 0,
          correlativoFijo: false,
          equipoId: eqId,
          fecha: fechaOc,
          ordenTemporal: oc.created_at || `${fechaOc}T00:00:00Z`,
          esHistorico: false,
          historicoId: null,
          codigoReferencia: codigoRef,
          solicitadoPor,
          analistaSolicitud: analista,
          proveedor,
          items: lineas,
          total,
          totalBs: null,
          moneda,
          datosPago,
          numeroFactura: null,
          numeroComprobantePago: datosPago?.comprobanteNumero ?? null,
          facturas,
          estadoCompra,
          notas: oc.motivo ?? oc.finalidad ?? null,
        });
      }
    }
  }

  // 4) Servicios Directos (`servicios_directos`)
  for (const sd of ctx.serviciosDirectos) {
    const items = Array.isArray(sd.items) ? sd.items : [];
    const equiposAfectados = new Set<string>();
    if (sd.equipo_id && equiposPorId.has(sd.equipo_id)) equiposAfectados.add(sd.equipo_id);
    for (const it of items) {
      if (it.equipo_id && equiposPorId.has(it.equipo_id)) equiposAfectados.add(it.equipo_id);
    }
    if (!equiposAfectados.size) continue;

    const movs = movsDeSd(sd);
    const moneda = normalizarMoneda(sd.moneda || movs[0]?.moneda || 'USD');
    const proveedor = (sd.proveedor_nombre ?? '').trim() || (sd.proveedor_id ? (ctx.proveedoresPorId.get(sd.proveedor_id) ?? null) : null);
    const datosPago = construirDatosPago(null, movs, ctx.cajasPorId, {
      pagadaEn: sd.pagada_at ?? sd.finalizada_at,
      pagoLegs: sd.pago_legs,
      pagoExterno: sd.pago_externo,
      pagoExternoNombre: sd.pago_externo_nombre,
    });
    const facturas = extraerFacturasDeServicioDirecto(sd);
    const solicitadoPor = (sd.solicitante ?? '').trim() || null;
    const analista = ctx.resolverNombre(sd.actor_name, sd.actor) || null;
    const estadoCompra = sd.estado ? (ESTADO_COMPRA_LABEL[sd.estado] ?? sd.estado) : null;
    const fechaSd = diaIso(sd.pagada_at ?? sd.finalizada_at ?? sd.created_at);

    for (const eqId of equiposAfectados) {
      const propios = items.filter((it) => it.equipo_id === eqId);
      const lineasSd = propios.length ? propios : (sd.equipo_id === eqId ? items : []);
      const costoSd = lineasSd.length
        ? round2(lineasSd.reduce((acc, it) => acc + (num(it.gasto) ?? 0), 0))
        : (num(sd.gasto) ?? null);
      const descSd = lineasSd.map((it) => limpiarEmojisTexto(it.descripcion || 'Servicio directo')).join('\n')
        || limpiarEmojisTexto(sd.descripcion || 'Servicio directo');

      mantTodos.push({
        id: `sd-mant-${sd.id}-${eqId}`,
        codigo: '',
        correlativoNum: 0,
        correlativoFijo: false,
        equipoId: eqId,
        fecha: fechaSd,
        ordenTemporal: sd.created_at || `${fechaSd}T00:00:00Z`,
        origen: 'servicio_directo',
        esHistorico: false,
        historicoId: null,
        codigoReferencia: sd.codigo ?? 'Servicio directo',
        tipoMantenimiento: limpiarEmojisTexto(lineasSd[0]?.categoria || 'SERVICIO DIRECTO').toUpperCase(),
        servicioRealizado: descSd,
        tallerOMecanico: proveedor,
        solicitadoPor: solicitadoPor ?? analista,
        analistaSolicitud: analista,
        costoServicio: costoSd != null && costoSd > 0 ? costoSd : null,
        costoServicioBs: null,
        moneda,
        estadoCompra,
        numeroFactura: null,
        numeroComprobantePago: datosPago?.comprobanteNumero ?? null,
        datosPago,
        facturas,
        horometro: null,
        kilometraje: null,
        alertaKm: null,
        fechaProximoRegistro: null,
        notas: sd.descripcion ?? null,
      });

      const repSd = lineasSd.filter((it) => !!(it.insumo_nombre || it.insumo_producto_id));
      if (repSd.length) {
        const repLineas: ItemRepuestoLinea[] = repSd.map((it) => {
          const cant = num(it.cantidad) ?? 1;
          const sub = num(it.gasto);
          return {
            descripcion: limpiarEmojisTexto(it.insumo_nombre || it.descripcion || 'Insumo'),
            cantidad: cant,
            unidad: 'UND',
            precioUnitario: sub != null && cant > 0 ? round2(sub / cant) : null,
            subtotal: sub != null && sub > 0 ? round2(sub) : null,
            moneda,
            origen: 'compra',
          };
        });
        const totalRep = round2(repLineas.reduce((acc, l) => acc + (l.subtotal ?? 0), 0));
        repTodos.push({
          id: `sd-rep-${sd.id}-${eqId}`,
          codigo: '',
          correlativoNum: 0,
          correlativoFijo: false,
          equipoId: eqId,
          fecha: fechaSd,
          ordenTemporal: sd.created_at || `${fechaSd}T00:00:00Z`,
          esHistorico: false,
          historicoId: null,
          codigoReferencia: sd.codigo ?? 'Servicio directo',
          solicitadoPor: solicitadoPor ?? analista,
          analistaSolicitud: analista,
          proveedor,
          items: repLineas,
          total: totalRep > 0 ? totalRep : null,
          totalBs: null,
          moneda,
          datosPago,
          numeroFactura: null,
          numeroComprobantePago: datosPago?.comprobanteNumero ?? null,
          facturas,
          estadoCompra,
          notas: sd.descripcion ?? null,
        });
      }
    }
  }

  // 5) Entregas de almacén
  for (const ent of ctx.entregasAlmacen) {
    if (!equiposPorId.has(ent.equipo_id)) continue;
    const items = Array.isArray(ent.items) ? ent.items : [];
    if (!items.length) continue;
    const fechaEnt = diaIso(ent.created_at);
    repTodos.push({
      id: `ent-rep-${ent.id}`,
      codigo: '',
      correlativoNum: 0,
      correlativoFijo: false,
      equipoId: ent.equipo_id,
      fecha: fechaEnt,
      ordenTemporal: ent.created_at || `${fechaEnt}T00:00:00Z`,
      esHistorico: false,
      historicoId: null,
      codigoReferencia: [ent.codigo, ent.ref_codigo].filter(Boolean).join(' · '),
      solicitadoPor: ctx.resolverNombre(ent.entregado_por_nombre, ent.entregado_por) || null,
      analistaSolicitud: null,
      proveedor: ent.almacen ? `Almacén (${ent.almacen})` : 'Almacén interno',
      items: items.map((it) => ({
        descripcion: limpiarEmojisTexto(it.nombre || 'Insumo'),
        cantidad: num(it.cantidad) ?? 1,
        unidad: (it.unidad || 'UND').toUpperCase(),
        precioUnitario: null,
        subtotal: null,
        moneda: 'USD',
        origen: 'almacen',
      })),
      total: null,
      totalBs: null,
      moneda: 'USD',
      datosPago: null,
      numeroFactura: null,
      numeroComprobantePago: null,
      facturas: [],
      estadoCompra: 'Entregado de almacén',
      notas: null,
    });
  }

  // 6) Registros históricos cargados manualmente (`maquinaria_bitacora_historicos`)
  for (const h of ctx.historicos ?? []) {
    if (!equiposPorId.has(h.equipo_id)) continue;
    const fecha = diaIso(h.fecha);
    const moneda = normalizarMoneda(h.moneda || 'USD');
    const facturas = extraerFacturaDeHistorico(h);
    const datosPago: DatosPagoResumen | null = (h.datos_pago || h.numero_comprobante)
      ? {
          metodoTexto: (h.datos_pago ?? '').trim() || 'Registro histórico',
          comprobanteNumero: (h.numero_comprobante ?? '').trim() || null,
          fechaPago: fecha || null,
          cajaNombre: null,
          cuenta: null,
          montoPagado: num(h.costo),
          monedaPagada: moneda,
        }
      : null;

    const corrNum = parsearNumeroCorrelativo(h.correlativo_num ?? h.codigo) ?? 0;
    const corrFijo = Boolean(h.correlativo_fijo && corrNum > 0);
    const regId = `hist-${h.id}`;
    const sinDocs = extraerDocumentosDeTexto(h.notas).textoLimpio;
    const moHist = extraerManoObraDeTexto(sinDocs, null, null);
    const notasHistLimpias = moHist.textoLimpio;
    const manoObraHistCosto = moHist.manoObra?.costo ?? null;
    const manoObraHistDesc = moHist.manoObra?.descripcion ?? null;

    const parsearItemsHist = (): ItemRepuestoLinea[] => {
      const itemsRaw = Array.isArray(h.items) ? h.items : [];
      return itemsRaw
        .filter((it) => (it.descripcion ?? '').trim())
        .map((it) => {
          const cant = num(it.cantidad) ?? 1;
          const pUnit = num(it.precioUnitario);
          const subRaw = num(it.subtotal);
          const sub = subRaw != null ? round2(subRaw) : (pUnit != null ? round2(pUnit * cant) : null);
          const pUnitBs = num(it.precioUnitarioBs);
          const subBsRaw = num(it.subtotalBs);
          const subBs = subBsRaw != null ? round2(subBsRaw) : (pUnitBs != null ? round2(pUnitBs * cant) : null);
          return {
            descripcion: limpiarEmojisTexto(it.descripcion || 'Ítem'),
            categoria: (it.categoria ?? '').trim() || null,
            marca: (it.marca ?? '').trim() || null,
            numeroFactura: (it.numeroFactura ?? '').trim() || null,
            cantidad: cant,
            unidad: (it.unidad || 'UND').toUpperCase(),
            precioUnitario: pUnit != null ? round2(pUnit) : null,
            subtotal: sub,
            precioUnitarioBs: pUnitBs != null ? round2(pUnitBs) : null,
            subtotalBs: subBs,
            moneda: normalizarMoneda(it.moneda || moneda),
            origen: 'historico',
          };
        });
    };

    if (h.tipo_reporte === 'mantenimiento_servicio') {
      const lineasMant = parsearItemsHist();
      const sumaMant = round2(lineasMant.reduce((acc, l) => acc + (l.subtotal ?? 0), 0));
      const sumaMantBs = round2(lineasMant.reduce((acc, l) => acc + (l.subtotalBs ?? 0), 0));
      const costoRaw = num(h.costo);
      const costoBsRaw = num(h.costo_bs);
      const costoServ = costoRaw != null && costoRaw > 0 ? round2(costoRaw) : (sumaMant > 0 ? sumaMant : null);
      const costoServBs = costoBsRaw != null && costoBsRaw > 0 ? round2(costoBsRaw) : (sumaMantBs > 0 ? sumaMantBs : null);
      mantTodos.push({
        id: regId,
        codigo: h.codigo || '',
        correlativoNum: corrNum,
        correlativoFijo: corrFijo,
        equipoId: h.equipo_id,
        fecha,
        ordenTemporal: h.created_at || `${fecha}T00:00:00Z`,
        origen: 'historico',
        esHistorico: true,
        historicoId: h.id,
        codigoReferencia: 'HISTÓRICO',
        tipoMantenimiento: limpiarEmojisTexto(h.tipo_mantenimiento || 'MANTENIMIENTO HISTÓRICO').toUpperCase(),
        servicioRealizado: (h.servicio_realizado ?? '').trim()
          || (lineasMant.length ? lineasMant.map((l) => l.descripcion).join(' · ') : 'Servicio histórico'),
        tallerOMecanico: (h.taller_o_mecanico ?? '').trim() || null,
        solicitadoPor: (h.solicitado_por ?? '').trim() || null,
        autorizadoPor: (h.autorizado_por ?? '').trim() || null,
        analistaSolicitud: (h.analista_solicitud ?? '').trim() || null,
        costoServicio: costoServ,
        costoServicioBs: costoServBs,
        manoObraCosto: manoObraHistCosto,
        manoObraDescripcion: manoObraHistDesc,
        moneda,
        estadoCompra: 'Histórico',
        numeroFactura: (h.numero_factura ?? '').trim() || null,
        numeroComprobantePago: (h.numero_comprobante ?? '').trim() || null,
        datosPago,
        facturas,
        horometro: num(h.horometro),
        kilometraje: num(h.kilometraje),
        alertaKm: null,
        fechaProximoRegistro: diaIso(h.fecha_proximo_mantenimiento) || null,
        items: lineasMant,
        notas: notasHistLimpias,
      });
    } else {
      const lineas = parsearItemsHist();
      const sumaLineas = round2(lineas.reduce((acc, l) => acc + (l.subtotal ?? 0), 0));
      const sumaLineasBs = round2(lineas.reduce((acc, l) => acc + (l.subtotalBs ?? 0), 0));
      const costoRaw = num(h.costo);
      const costoBsRaw = num(h.costo_bs);
      const total = sumaLineas > 0 ? sumaLineas : (costoRaw != null && costoRaw > 0 ? round2(costoRaw) : null);
      const totalBs = costoBsRaw != null && costoBsRaw > 0 ? round2(costoBsRaw) : (sumaLineasBs > 0 ? sumaLineasBs : null);

      repTodos.push({
        id: regId,
        codigo: h.codigo || '',
        correlativoNum: corrNum,
        correlativoFijo: corrFijo,
        equipoId: h.equipo_id,
        fecha,
        ordenTemporal: h.created_at || `${fecha}T00:00:00Z`,
        esHistorico: true,
        historicoId: h.id,
        codigoReferencia: 'HISTÓRICO',
        solicitadoPor: (h.solicitado_por ?? '').trim() || null,
        autorizadoPor: (h.autorizado_por ?? '').trim() || null,
        analistaSolicitud: (h.analista_solicitud ?? '').trim() || null,
        proveedor: (h.proveedor ?? '').trim() || null,
        items: lineas,
        total,
        totalBs,
        manoObraCosto: manoObraHistCosto,
        manoObraDescripcion: manoObraHistDesc,
        moneda,
        datosPago,
        numeroFactura: (h.numero_factura ?? '').trim() || null,
        numeroComprobantePago: (h.numero_comprobante ?? '').trim() || null,
        facturas,
        estadoCompra: 'Histórico',
        notas: notasHistLimpias,
      });
    }
  }

  // 7) Anclas manuales guardadas en `maquinaria_bitacora_correlativos`
  const anclasMant = new Map<string, number>();
  const anclasRep = new Map<string, number>();
  for (const a of ctx.anclasCorrelativo ?? []) {
    if (a.correlativo_num <= 0) continue;
    if (a.tipo_reporte === 'mantenimiento_servicio') anclasMant.set(a.registro_key, a.correlativo_num);
    else anclasRep.set(a.registro_key, a.correlativo_num);
  }

  // 8) Sincronizar correlativos SRV-001… y COD-001… en cascada
  const mantenimientos = asignarCorrelativosSincronizados(mantTodos, 'SRV', anclasMant);
  const repuestos = asignarCorrelativosSincronizados(repTodos, 'COD', anclasRep);

  return { mantenimientos, repuestos, anclasMant, anclasRep };
}

/* ───────────── Ensamblador principal filtrado para vista y PDF ───────────── */

export function ensamblarFichasReporteDinamico(
  ctx: ContextoEnsamblajeBitacora,
  filtro: FiltroReporteDinamicoBitacora,
): FichaEquipoReporte[] {
  const { mantenimientos, repuestos } = recolectarRegistrosSincronizados(ctx);

  const mantPorEquipo = new Map<string, RegistroMantenimientoServicio[]>();
  const repPorEquipo = new Map<string, RegistroRepuestosInsumos[]>();
  const fechasProximoPorEquipo = new Map<string, Array<{ fecha: string; fechaProximoRegistro?: string | null }>>();

  for (const r of mantenimientos) {
    const arr = mantPorEquipo.get(r.equipoId) ?? [];
    arr.push(r);
    mantPorEquipo.set(r.equipoId, arr);

    const arrF = fechasProximoPorEquipo.get(r.equipoId) ?? [];
    arrF.push({ fecha: r.fecha, fechaProximoRegistro: r.fechaProximoRegistro });
    fechasProximoPorEquipo.set(r.equipoId, arrF);
  }
  for (const r of repuestos) {
    const arr = repPorEquipo.get(r.equipoId) ?? [];
    arr.push(r);
    repPorEquipo.set(r.equipoId, arr);
  }

  const fTipo = norm(filtro.tipoMantenimiento);
  const fProv = norm(filtro.proveedorOTaller);
  const enRango = (f: string) => (!filtro.desde || f >= filtro.desde) && (!filtro.hasta || f <= filtro.hasta);

  const equiposObjetivo = filtro.alcance === 'equipo' && filtro.equipoId
    ? ctx.equipos.filter((e) => e.id === filtro.equipoId)
    : [...ctx.equipos].sort((a, b) => a.equipo.localeCompare(b.equipo, 'es'));

  const fichas: FichaEquipoReporte[] = [];

  for (const eq of equiposObjetivo) {
    const eqTxt = textoEquipoBuscable(eq);

    const mants = (mantPorEquipo.get(eq.id) ?? [])
      .filter((r) => enRango(r.fecha))
      .filter((r) => !fTipo || norm(r.tipoMantenimiento).includes(fTipo))
      .filter((r) => !fProv || norm(r.tallerOMecanico ?? '').includes(fProv))
      .filter((r) => !filtro.soloConCosto || (r.costoServicio != null && r.costoServicio > 0) || (r.costoServicioBs != null && r.costoServicioBs > 0) || (r.manoObraCosto != null && r.manoObraCosto > 0))
      .filter((r) => !filtro.soloConFactura || r.facturas.length > 0 || Boolean(r.numeroFactura))
      .filter((r) => coincideBusquedaCompleta(filtro.busqueda, [
        eqTxt,
        r.codigo,
        String(r.correlativoNum).padStart(3, '0'),
        r.codigoReferencia,
        r.fecha,
        fmtFechaCorta(r.fecha),
        r.tipoMantenimiento,
        r.servicioRealizado,
        r.tallerOMecanico,
        r.solicitadoPor,
        r.autorizadoPor,
        r.analistaSolicitud,
        r.costoServicio != null ? `${r.costoServicio} ${fmtMontoMoneda(r.costoServicio, r.moneda)}` : '',
        r.costoServicioBs != null ? `${r.costoServicioBs} ${fmtMontoMoneda(r.costoServicioBs, 'Bs')}` : '',
        r.moneda,
        r.estadoCompra,
        r.numeroFactura,
        r.numeroComprobantePago,
        r.kilometraje != null ? `${r.kilometraje} km` : '',
        r.horometro != null ? `${r.horometro} h` : '',
        r.datosPago?.metodoTexto,
        r.datosPago?.cajaNombre,
        r.datosPago?.cuenta,
        r.notas,
        r.esHistorico ? 'historico viejo' : '',
        ...r.facturas.map((f) => f.nombre),
      ]))
      .sort((a, b) => b.correlativoNum - a.correlativoNum);

    const reps = (repPorEquipo.get(eq.id) ?? [])
      .filter((r) => enRango(r.fecha))
      .filter((r) => !fProv || norm(r.proveedor ?? '').includes(fProv))
      .filter((r) => !filtro.soloConCosto || (r.total != null && r.total > 0) || (r.totalBs != null && r.totalBs > 0) || (r.manoObraCosto != null && r.manoObraCosto > 0))
      .filter((r) => !filtro.soloConFactura || r.facturas.length > 0 || Boolean(r.numeroFactura) || r.items.some((i) => Boolean(i.numeroFactura)))
      .filter((r) => coincideBusquedaCompleta(filtro.busqueda, [
        eqTxt,
        r.codigo,
        String(r.correlativoNum).padStart(3, '0'),
        r.codigoReferencia,
        r.fecha,
        fmtFechaCorta(r.fecha),
        r.proveedor,
        r.solicitadoPor,
        r.analistaSolicitud,
        r.total != null ? `${r.total} ${fmtMontoMoneda(r.total, r.moneda)}` : '',
        r.totalBs != null ? `${r.totalBs} ${fmtMontoMoneda(r.totalBs, 'Bs')}` : '',
        r.moneda,
        r.estadoCompra,
        r.numeroFactura,
        r.numeroComprobantePago,
        r.datosPago?.metodoTexto,
        r.datosPago?.cajaNombre,
        r.datosPago?.cuenta,
        r.notas,
        r.esHistorico ? 'historico viejo' : '',
        ...r.facturas.map((f) => f.nombre),
        ...r.items.flatMap((i) => [
          i.descripcion, i.categoria, i.marca, i.numeroFactura,
          i.cantidad, i.unidad, i.precioUnitario, i.subtotal, i.precioUnitarioBs, i.subtotalBs,
        ]),
      ]))
      .sort((a, b) => b.correlativoNum - a.correlativoNum);

    const tieneRegistros = filtro.tipoReporte === 'mantenimiento_servicio' ? mants.length > 0 : reps.length > 0;
    if (filtro.alcance === 'todos' && !tieneRegistros) continue;

    const proximo = calcularProximoMantenimiento(
      eq,
      ctx.lecturasPorEquipo.get(eq.id) ?? null,
      fechasProximoPorEquipo.get(eq.id) ?? [],
      filtro.alcance === 'equipo' ? filtro.fechaProximoManual : null,
    );

    const montosMant = mants.flatMap((m) => {
      const arr: Array<{ monto: number | null; moneda: string }> = [];
      if (m.costoServicio != null) arr.push({ monto: m.costoServicio, moneda: m.moneda });
      if (m.manoObraCosto != null && m.manoObraCosto > 0) arr.push({ monto: m.manoObraCosto, moneda: m.moneda });
      if (m.costoServicioBs != null && normalizarMoneda(m.moneda) !== 'Bs') {
        arr.push({ monto: m.costoServicioBs, moneda: 'Bs' });
      } else if (m.costoServicioBs != null && m.costoServicio == null) {
        arr.push({ monto: m.costoServicioBs, moneda: 'Bs' });
      }
      return arr;
    });
    const montosRep = reps.flatMap((r) => {
      const arr: Array<{ monto: number | null; moneda: string }> = [];
      if (r.total != null) arr.push({ monto: r.total, moneda: r.moneda });
      if (r.manoObraCosto != null && r.manoObraCosto > 0) arr.push({ monto: r.manoObraCosto, moneda: r.moneda });
      if (r.totalBs != null && normalizarMoneda(r.moneda) !== 'Bs') {
        arr.push({ monto: r.totalBs, moneda: 'Bs' });
      } else if (r.totalBs != null && r.total == null) {
        arr.push({ monto: r.totalBs, moneda: 'Bs' });
      }
      return arr;
    });

    const totalesMantPorMoneda = sumarTotalesPorMoneda(montosMant);
    const totalesRepPorMoneda = sumarTotalesPorMoneda(montosRep);
    const totalesConsolidadosPorMoneda = sumarTotalesPorMoneda([...montosMant, ...montosRep]);

    fichas.push({
      equipo: eq,
      mantenimientos: mants,
      repuestos: reps,
      totalesMantPorMoneda,
      totalesRepPorMoneda,
      totalesConsolidadosPorMoneda,
      proximoMantenimiento: proximo,
    });
  }

  return fichas;
}
