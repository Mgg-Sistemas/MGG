import { validarPagoTecnologico } from './serviciosTecnologicos';
/* ============================================================
   MGG · Servicio Directo (Supabase)
   Igual que la Compra Directa pero COMO SERVICIO: sin inventario.
   Varios servicios (categoría · tipo · equipo de maquinaria) sin
   precio al crear. NO lleva aprobación. Flujo: EN PROCESO → FINALIZADA.
   Al completar se adjunta la FACTURA, se colocan los montos por
   servicio y la CAJA de la que sale el dinero (pasa por Tesorería:
   egreso en el Libro Mayor). Queda vinculado al equipo de maquinaria
   (aparece en Control de Mantenimiento / bitácora del equipo).
   ============================================================ */
import { supabase } from '@/shared/lib/supabase';
import { registrarGasto, editarMovimientoCaja, getMovimientoCajaPorId } from '@/modules/tesoreria/tesoreria.repository';
import { egresarDivisa } from '@/modules/tesoreria/cajaSaldos.repository';
import {
  CATEGORIA_REEMBOLSO_OC, aPagarConRetencion, camposPagoDirecto, conceptoReembolsoDirecto, type RetencionDetalle,
} from '@/modules/tesoreria/reembolsoPago';
import { crearCuentaPorPagarDeuda } from '@/modules/tesoreria/cuentasPorPagar.repository';
import { registrarMovimiento } from '@/modules/inventario/movimientos.repository';
import type { PagoLeg, AdjuntoFactura } from './compras.repository';
import type { DetalleServicioItem, EventoHistorial } from '@/shared/lib/types';
import { getTasaHoy } from '@/modules/tesoreria/tasas.repository';

export type { AdjuntoFactura } from './compras.repository';

const BUCKET = 'compras-directas'; // se reutiliza el bucket existente (prefijo sd/)

export type EstadoServicioDirecto = 'en_proceso' | 'por_pagar' | 'finalizada';

export interface ServicioDirectoItem {
  servicio_categoria: string;
  servicio_tipo: string | null;
  equipo_id: string | null;
  equipo_nombre: string | null;
  descripcion: string;          // nombre del renglón (categoría · equipo · tipo)
  cantidad: number;
  /** Recarga (gas / oxígeno / extintores): nº de bombonas y KG a recargar. */
  bombonas?: number | null;
  kg_recarga?: number | null;
  /** Monto del renglón (se carga al finalizar). */
  gasto?: number | null;
  /** Repuesto tomado del inventario para este mantenimiento (si aplica): se descuenta
   *  del stock al crear el servicio y se restituye si el servicio se elimina. */
  producto_id?: string | null;
  producto_nombre?: string | null;
  producto_cantidad?: number | null;
  producto_almacen?: string | null;
  /** Detalle libre del renglón (piezas/reparaciones/trabajos). Opcional; sale en el PDF. */
  detalle_items?: DetalleServicioItem[] | null;
}

/** ¿La categoría es de recarga (gas / oxígeno / extintores)? → pide bombonas + KG. */
export function esRecargaGas(cat: string): boolean {
  return /gas|ox[ií]geno|extintor|bombona/i.test(cat);
}

/** ¿La categoría es de recarga de AGUA? (botellones, garrafones o cisterna) → cantidad × litros. */
export function esRecargaAgua(cat: string): boolean {
  return /\bagua\b|botell[oó]n|garraf|cisterna/i.test(cat);
}

/** Recarga en general (gas O agua): ambas piden cantidad + medida (KG o litros). */
export function esRecarga(cat: string): boolean {
  return esRecargaGas(cat) || esRecargaAgua(cat);
}

export interface ServicioDirecto {
  anticipo_por_pagar?: import('./anticipoTesoreria').AnticipoProgramado | null;
  id: string;
  codigo: string | null;
  descripcion: string;
  proveedor_id: string | null;
  proveedor_nombre: string | null;
  equipo_id: string | null;
  equipo_nombre: string | null;
  cantidad: number;
  items: ServicioDirectoItem[];
  estado: EstadoServicioDirecto;
  /** Moneda del servicio: 'USD' ($) o 'Bs'. */
  moneda: string;
  gasto: number | null;
  /** Etiquetas de gasto (se eligen al montar; Tesorería las usa al pagar). */
  gasto_categoria: string | null;
  gasto_subcategoria: string | null;
  /** Pago a externo: una persona externa YA pagó el servicio; MGG debe reintegrarle. */
  pago_externo: boolean;
  /** Datos de la persona externa que pagó (nombre, contacto, CI…). */
  pago_externo_datos: string | null;
  /** Nota / motivo libre del servicio (se ve en el detalle, en Tesorería y en el PDF). */
  nota: string | null;
  /** El servicio se salda CON ABONOS (a crédito): en vez de pagarse completo, genera
   *  una Cuenta por Pagar en Tesorería que se abona en el tiempo. */
  con_abonos: boolean;
  abonado_total?: number | null;
  /** Cuenta por pagar (Tesorería) que respalda el servicio a crédito. */
  credito_cxp_id: string | null;
  /** Pago anticipado: monto + moneda del anticipo (solo se registra, no mueve caja real).
   *  Genera un crédito por el pendiente = total − anticipo (convertido con tasa BCV si difiere la moneda). */
  anticipo_monto: number | null;
  anticipo_moneda: string | null;
  anticipo_at: string | null;
  /** Trazabilidad de eventos del servicio (anticipo, crédito, etc.). */
  historial: EventoHistorial[];
  /** Retención que Tesorería RESTÓ del total al pagar (en la moneda del servicio), con su
   *  detalle en Bs, $ y la tasa. */
  ret_pago_monto: number;
  ret_pago_bs: number | null;
  ret_pago_usd: number | null;
  ret_pago_tasa: number | null;
  /** Lo pagado de más al pagar: salió aparte como «REEMBOLSO DE SERVICIO DIRECTO …». */
  reembolso_monto: number;
  reembolso_moneda: string | null;
  caja_id: string | null;
  caja_mov_id: string | null;
  adjunto_path: string | null;
  adjunto_nombre: string | null;
  /** Facturas adjuntas (PDF o imagen). La primera se refleja en adjunto_path/nombre. */
  facturas: AdjuntoFactura[];
  solicitante: string | null;
  solicitante_persona: string | null;
  unidad_solicitante?: string | null;
  actor: string | null;
  actor_name: string | null;
  /** Materialización de un GASTO FIJO de Administración (empresa y plantilla origen). */
  empresa_clave?: string | null;
  gasto_fijo_id?: string | null;
  /** Quién pagó desde Tesorería (en el flujo montar → pagar). */
  pagada_por: string | null;
  pagada_at?: string | null;
  created_at: string;
  finalizada_at: string | null;
  updated_at: string;
}

function normalizar(row: Record<string, unknown>): ServicioDirecto {
  const r = row as unknown as ServicioDirecto;
  let facturas = Array.isArray(r.facturas) ? r.facturas : [];
  // Legado: un servicio con factura suelta se expone como una factura en la lista.
  if (!facturas.length && r.adjunto_path) {
    facturas = [{ path: r.adjunto_path, filename: r.adjunto_nombre ?? 'factura', at: r.finalizada_at ?? r.created_at }];
  }
  return {
    ...r, items: Array.isArray(r.items) ? r.items : [], facturas,
    pago_externo: !!r.pago_externo, pago_externo_datos: r.pago_externo_datos ?? null,
    nota: r.nota ?? null, moneda: r.moneda ?? 'USD',
    con_abonos: !!r.con_abonos, credito_cxp_id: r.credito_cxp_id ?? null,
    anticipo_monto: r.anticipo_monto ?? null, anticipo_moneda: r.anticipo_moneda ?? null,
    empresa_clave: (r.empresa_clave as string) ?? null,
    gasto_fijo_id: (r.gasto_fijo_id as string) ?? null,
    anticipo_at: r.anticipo_at ?? null,
    historial: Array.isArray(r.historial) ? r.historial : [],
    ret_pago_monto: Number(r.ret_pago_monto) || 0,
    reembolso_monto: Number(r.reembolso_monto) || 0,
  };
}

/** Próximo correlativo SD-YYYY-#### por el MÁXIMO del año + 1 (robusto ante borrados). */
export async function nextCodigoServicioDirecto(): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `SD-${year}-`;
  const { data, error } = await supabase.from('servicios_directos').select('codigo').like('codigo', `${prefix}%`);
  if (error) throw error;
  let max = 0;
  for (const r of data ?? []) {
    const m = /-(\d+)$/.exec(String(r.codigo ?? ''));
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `${prefix}${String(max + 1).padStart(4, '0')}`;
}

export async function listServiciosDirectos(): Promise<ServicioDirecto[]> {
  const { data, error } = await supabase
    .from('servicios_directos').select('*').order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) => normalizar(r as Record<string, unknown>));
}

/* ───────── Alta (varios servicios) ───────── */

export interface LineaServicioInput {
  servicioCategoria?: string;
  categoria?: string;
  descripcion?: string;
  servicioTipo?: string | null;
  equipoId?: string | null;
  equipoNombre?: string | null;
  cantidad: number;
  bombonas?: number | null;
  kgRecarga?: number | null;
  /** Repuesto del inventario (opcional): se descuenta al crear el servicio. */
  productoId?: string | null;
  productoNombre?: string | null;
  productoCantidad?: number | null;
  productoAlmacen?: string | null;
  /** Detalle libre del renglón (piezas/reparaciones). Opcional. */
  detalleItems?: DetalleServicioItem[] | null;
}

/** Normaliza una lista de detalle: recorta descripciones vacías y saca cantidades válidas. */
export function limpiarDetalleItems(items?: DetalleServicioItem[] | null): DetalleServicioItem[] {
  return (items ?? [])
    .map((d) => ({
      descripcion: (d.descripcion ?? '').trim(),
      cantidad: d.cantidad != null && Number(d.cantidad) > 0 ? Number(d.cantidad) : null,
      precio: d.precio != null && Number(d.precio) > 0 ? Number(d.precio) : null,
    }))
    .filter((d) => d.descripcion.length > 0);
}

export interface CrearServicioDirectoInput {
  lineas: LineaServicioInput[];
  proveedorId?: string | null;
  proveedorNombre?: string | null;
  solicitante?: string | null;
  solicitantePersona?: string | null;
  moneda?: string | null;
  nota?: string | null;
  actor: string;
  actorName?: string | null;
}

export async function crearServicioDirecto(input: CrearServicioDirectoInput): Promise<ServicioDirecto> {
  const lineas = input.lineas.filter((l) => (Number(l.cantidad) || 0) > 0 && (((l.servicioCategoria || l.categoria) ?? '').trim() || (l.descripcion ?? '').trim()));
  if (!lineas.length) throw new Error('Agregá al menos un servicio con su categoría y cantidad.');

  const items: ServicioDirectoItem[] = lineas.map((l) => {
    const rawCat = (l.servicioCategoria || l.categoria || (l.descripcion ? 'HONORARIOS / GASTO ADMINISTRATIVO' : '')).trim().toUpperCase();
    const cat = rawCat || 'HONORARIOS / GASTO ADMINISTRATIVO';
    const tipo = (l.servicioTipo ?? '').trim().toUpperCase() || null;
    const eq = (l.equipoNombre ?? '').trim() || null;
    const recarga = esRecarga(cat);
    const agua = esRecargaAgua(cat);
    const bombonas = recarga ? (l.bombonas ?? null) : null;
    const kg = recarga ? (l.kgRecarga ?? null) : null;   // gas: KG totales · agua: litros totales
    // La descripción incluye la medida para que se vea en tarjetas, Tesorería y PDF.
    const extra = recarga
      ? (agua
          ? [kg != null ? `${kg} L DE AGUA` : '', (bombonas != null && bombonas > 1) ? `${bombonas} UND` : ''].filter(Boolean).join(' · ')
          : [bombonas != null ? `${bombonas} bombona(s)` : '', kg != null ? `${kg} KG` : ''].filter(Boolean).join(' · '))
      : '';
    // Repuesto del inventario (solo en mantenimiento, nunca en recarga de gas/agua).
    const prodId = !recarga ? (l.productoId?.trim() || null) : null;
    const prodCant = prodId ? Math.max(0, Number(l.productoCantidad) || 0) : null;
    const prodNombre = prodId ? (l.productoNombre?.trim() || null) : null;
    const prodAlmacen = prodId ? (l.productoAlmacen?.trim() || null) : null;
    const desc = l.descripcion
      ? l.descripcion.trim()
      : [cat, eq, tipo].filter(Boolean).join(' · ') + (extra ? ` · ${extra}` : '')
        + (prodId && prodCant ? ` · ${prodCant} ${prodNombre ?? 'repuesto'} del inventario` : '');
    const detalle = limpiarDetalleItems(l.detalleItems);
    return {
      servicio_categoria: cat, servicio_tipo: tipo,
      equipo_id: l.equipoId ?? null, equipo_nombre: eq,
      descripcion: desc, cantidad: Number(l.cantidad) || 0,
      bombonas, kg_recarga: kg,
      producto_id: prodId, producto_nombre: prodNombre,
      producto_cantidad: prodCant && prodCant > 0 ? prodCant : null, producto_almacen: prodAlmacen,
      detalle_items: detalle.length ? detalle : null,
    };
  });

  const totalCantidad = items.reduce((a, i) => a + i.cantidad, 0);
  const resumen = items.length === 1 ? items[0].descripcion : `${items.length} servicios`;
  // Equipo principal: si todos los renglones son del mismo equipo, se guarda en la cabecera.
  const equiposUnicos = Array.from(new Set(items.map((i) => i.equipo_id).filter(Boolean)));
  const equipoId = equiposUnicos.length === 1 ? equiposUnicos[0] : null;
  const equipoNombre = equipoId ? (items.find((i) => i.equipo_id === equipoId)?.equipo_nombre ?? null) : null;
  const codigo = await nextCodigoServicioDirecto();

  const { data, error } = await supabase
    .from('servicios_directos')
    .insert({
      codigo, descripcion: resumen,
      proveedor_id: input.proveedorId ?? null,
      proveedor_nombre: input.proveedorNombre?.trim() || null,
      equipo_id: equipoId, equipo_nombre: equipoNombre,
      cantidad: totalCantidad, items, estado: 'en_proceso',
      moneda: input.moneda === 'Bs' ? 'Bs' : 'USD',
      nota: input.nota?.trim() || null,
      solicitante: input.solicitante?.trim() || null,
      solicitante_persona: input.solicitantePersona?.trim() || null,
      actor: input.actor, actor_name: input.actorName ?? null,
    })
    .select('*').single();
  if (error) throw error;
  const servicio = normalizar(data as Record<string, unknown>);

  // Descuento de inventario: los repuestos tomados del stock salen del almacén elegido.
  await descontarRepuestos(servicio);
  return servicio;
}

/** Descuenta del inventario los repuestos de un servicio (salida por cada ítem con producto). */
async function descontarRepuestos(servicio: ServicioDirecto): Promise<void> {
  for (const it of servicio.items) {
    const qty = Number(it.producto_cantidad) || 0;
    if (!it.producto_id || qty <= 0) continue;
    try {
      await registrarMovimiento({
        producto_id: it.producto_id, tipo: 'salida', delta: -qty,
        almacen: it.producto_almacen ?? undefined,
        actor: servicio.actor ?? 'sistema', actor_name: servicio.actor_name ?? null,
        ref_tipo: 'servicio_directo', ref_id: servicio.id, ref_codigo: servicio.codigo ?? undefined,
        detalle: `Servicio directo · repuesto de mantenimiento · ${servicio.codigo ?? servicio.descripcion}`,
        precio_unitario: null,
      });
    } catch { /* el descuento no bloquea la creación del servicio (queda en el kardex si se reintenta) */ }
  }
}

/** Restituye al inventario los repuestos de un servicio (entrada por cada ítem con producto). */
async function restituirRepuestos(servicio: ServicioDirecto): Promise<void> {
  for (const it of servicio.items) {
    const qty = Number(it.producto_cantidad) || 0;
    if (!it.producto_id || qty <= 0) continue;
    try {
      await registrarMovimiento({
        producto_id: it.producto_id, tipo: 'entrada', delta: qty,
        almacen: it.producto_almacen ?? undefined,
        actor: servicio.actor ?? 'sistema', actor_name: servicio.actor_name ?? null,
        ref_tipo: 'servicio_directo_reversa', ref_id: servicio.id, ref_codigo: servicio.codigo ?? undefined,
        detalle: `Reversa de repuesto · servicio ${servicio.codigo ?? servicio.descripcion} eliminado`,
        precio_unitario: null,
      });
    } catch { /* la reversa no bloquea el borrado del servicio */ }
  }
}

/* ───────── Adjunto (factura) ───────── */

export async function subirAdjuntoServicio(servicioId: string, file: File): Promise<string> {
  const safe = file.name.replace(/[^\w.\-]+/g, '_');
  // Prefijo de tiempo: permite varias facturas con el mismo nombre sin pisarse.
  const path = `sd/${servicioId}/${Date.now()}-${safe}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, { upsert: true, contentType: file.type || 'application/pdf' });
  if (error) throw error;
  return path;
}

export async function urlAdjuntoServicio(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 60 * 10);
  if (error) throw error;
  return data.signedUrl;
}

/**
 * Gestiona las FACTURAS de un servicio ya creado (sirve para finalizados): sube las nuevas
 * (PDF o imagen), borra del Storage las que se quitaron y guarda la lista resultante.
 * adjunto_path/nombre quedan apuntando a la primera factura (compatibilidad).
 */
export async function gestionarFacturasServicio(
  servicio: ServicioDirecto,
  nuevos: File[],
  quitarPaths: string[],
): Promise<ServicioDirecto> {
  const subidas: AdjuntoFactura[] = [];
  for (const f of nuevos) {
    const path = await subirAdjuntoServicio(servicio.id, f);
    subidas.push({ path, filename: f.name, at: new Date().toISOString() });
  }
  if (quitarPaths.length) {
    try { await supabase.storage.from(BUCKET).remove(quitarPaths); } catch { /* el Storage no bloquea */ }
  }
  const facturas = [...(servicio.facturas ?? []).filter((a) => !quitarPaths.includes(a.path)), ...subidas];
  const primera = facturas[0] ?? null;
  const { data, error } = await supabase
    .from('servicios_directos')
    .update({
      facturas,
      adjunto_path: primera?.path ?? null,
      adjunto_nombre: primera?.filename ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', servicio.id)
    .select('*')
    .single();
  if (error) throw error;
  return normalizar(data as Record<string, unknown>);
}

/* ───────── Montar (analista: factura + montos → POR PAGAR) ───────── */

export interface MontarServicioDirectoInput {
  servicio: ServicioDirecto;
  items: ServicioDirectoItem[];   // con el monto (gasto) por renglón
  /** Moneda del servicio: 'USD' o 'Bs'. */
  moneda?: string;
  gastoCategoria?: string | null;
  gastoSubcategoria?: string | null;
  /** Pago a externo: una persona externa YA pagó; MGG debe reintegrarle (Tesorería lo ve al pagar). */
  pagoExterno?: boolean;
  pagoExternoDatos?: string | null;
  /** Nota / motivo libre (se ve en el detalle, en Tesorería y en el PDF). */
  nota?: string | null;
  /** El analista marca que se pagará CON ABONOS (a crédito) desde Tesorería. */
  conAbonos?: boolean;
  file?: File | null;
  actor: string;
  actorName?: string | null;
}

/**
 * Monta el servicio directo (el analista carga FACTURA + montos). NO toca caja todavía:
 * lo deja POR PAGAR para que Tesorería lo pague.
 */
export async function montarServicioDirecto(input: MontarServicioDirectoInput): Promise<void> {
  const { servicio } = input;
  if (servicio.estado === 'finalizada') throw new Error('Este servicio ya fue pagado.');
  const items = input.items.map((i) => ({ ...i, gasto: Math.max(0, Number(i.gasto) || 0) }));
  if (!items.length) throw new Error('El servicio no tiene renglones.');
  const total = Math.round(items.reduce((a, i) => a + (i.gasto || 0), 0) * 100) / 100;
  if (total <= 0) throw new Error('Indicá cuánto costó el servicio.');

  const facturas: AdjuntoFactura[] = [...(servicio.facturas ?? [])];
  if (input.file) {
    const path = await subirAdjuntoServicio(servicio.id, input.file);
    facturas.push({ path, filename: input.file.name, at: new Date().toISOString() });
  }
  const primera = facturas[0] ?? null;

  const { error } = await supabase
    .from('servicios_directos')
    .update({
      estado: 'por_pagar', gasto: total, items,
      moneda: input.moneda === 'Bs' ? 'Bs' : 'USD',
      gasto_categoria: input.gastoCategoria ?? null, gasto_subcategoria: input.gastoSubcategoria ?? null,
      pago_externo: !!input.pagoExterno,
      pago_externo_datos: input.pagoExterno ? (input.pagoExternoDatos?.trim() || null) : null,
      nota: input.nota?.trim() || null,
      con_abonos: !!input.conAbonos,
      adjunto_path: primera?.path ?? null, adjunto_nombre: primera?.filename ?? null, facturas,
      updated_at: new Date().toISOString(),
    })
    .eq('id', servicio.id);
  if (error) throw error;
}

export interface EnviarServicioAPagarInput {
  servicio: ServicioDirecto;
  items: Array<{ descripcion?: string; concepto?: string; cantidad: number; gasto?: number; categoria?: string | null }>;
  moneda?: string | null;
  actor: string;
  actorName?: string | null;
}

export async function enviarServicioAPagar(input: EnviarServicioAPagarInput): Promise<void> {
  return montarServicioDirecto({
    servicio: input.servicio,
    items: input.items.map((i) => {
      const cat = (i.categoria || 'HONORARIOS / GASTO ADMINISTRATIVO').trim().toUpperCase();
      return {
        servicio_categoria: cat,
        servicio_tipo: null,
        equipo_id: null,
        equipo_nombre: null,
        descripcion: i.descripcion ?? (i as { concepto?: string }).concepto ?? 'Servicio',
        cantidad: i.cantidad,
        gasto: i.gasto ?? 0,
      };
    }),
    moneda: input.moneda ?? input.servicio.moneda,
    actor: input.actor,
    actorName: input.actorName,
  });
}

/* ───────── Pagar (Tesorería: caja → egreso → FINALIZADA) ───────── */

export interface PagarServicioDirectoInput {
  servicio: ServicioDirecto;
  cajaId: string;
  legs?: PagoLeg[];               // multimoneda
  gastoCategoria?: string | null; // categoría de gasto: la elige Tesorería al pagar
  gastoSubcategoria?: string | null;
  /** Retención que Tesorería RESTA del total (en la moneda del servicio), con su detalle. */
  retencionMonto?: number | null;
  retencionDetalle?: RetencionDetalle | null;
  /** Lo pagado de más: sale en OTRO egreso, «REEMBOLSO DE SERVICIO DIRECTO …» (cada pata en su moneda). */
  reembolsoLegs?: PagoLeg[];
  /** Ese excedente en la moneda del servicio, para dejarlo anotado en él. */
  reembolsoMonto?: number | null;
  actor: string;                  // quién paga (Tesorería)
  actorName?: string | null;
}

/**
 * Paga un servicio directo POR PAGAR (lo hace Tesorería): descuenta el monto de la caja
 * (egreso en el Libro Mayor con la categoría de gasto que elige TESORERÍA al pagar) y lo
 * marca FINALIZADO. NO toca inventario (es un servicio). Queda casado al equipo.
 */
export async function pagarServicioDirecto(input: PagarServicioDirectoInput): Promise<void> {
  const { servicio } = input;
  validarPagoTecnologico(servicio, (input.legs ?? []).map((l) => l.moneda));
  if (servicio.estado !== 'por_pagar') throw new Error('Solo se paga un servicio que esté POR PAGAR.');
  const { data: vigente, error: errorVigencia } = await supabase.from('servicios_directos').select('credito_cxp_id').eq('id', servicio.id).single();
  if (errorVigencia) throw errorVigencia;
  if (vigente.credito_cxp_id) throw new Error('Este servicio se abona desde su cuenta por pagar.');
  if (!input.cajaId) throw new Error('Elegí la caja de la que sale el dinero.');
  const total = Math.round(servicio.items.reduce((a, i) => a + (Number(i.gasto) || 0), 0) * 100) / 100;
  if (total <= 0) throw new Error('El servicio no tiene montos cargados.');
  // Retención (opcional): se resta del total. `gasto` sigue siendo el total de la factura.
  const retencion = Math.round(Math.max(0, Number(input.retencionMonto) || 0) * 100) / 100;
  const aPagar = aPagarConRetencion(total, retencion);
  if (retencion > 0 && aPagar <= 0) throw new Error('La retención no puede ser igual o mayor que el total del servicio.');

  // La categoría/subcategoría de gasto la fija Tesorería al pagar (fallback: lo que trajera el servicio).
  const gCat = input.gastoCategoria ?? servicio.gasto_categoria ?? null;
  const gSub = input.gastoSubcategoria ?? servicio.gasto_subcategoria ?? null;

  const concepto = `Servicio directo · ${servicio.descripcion}`;
  const legs = (input.legs ?? []).filter((l) => Number(l.monto) > 0);
  let movCajaId: string;
  if (legs.length) {
    let primero: string | null = null;
    for (const leg of legs) {
      const r = await egresarDivisa({
        cajaId: leg.cajaId || input.cajaId, cuenta: leg.cuenta, moneda: leg.moneda, monto: Number(leg.monto),
        concepto, categoria: 'servicio_directo',
        gastoCategoria: gCat, gastoSubcategoria: gSub,
        actor: input.actor, actorName: input.actorName ?? null,
      });
      if (!primero) primero = r.id;
    }
    if (!primero) throw new Error('Indicá cuánto pagar en al menos una moneda.');
    movCajaId = primero;
  } else {
    const movCaja = await registrarGasto({
      cajaId: input.cajaId, monto: aPagar,
      concepto, categoria: 'servicio_directo',
      gastoCategoria: gCat, gastoSubcategoria: gSub,
      actor: input.actor, actorName: input.actorName ?? null,
    });
    movCajaId = movCaja.id;
  }

  // Lo pagado de más: sale de las mismas cuentas, pero en OTRO egreso.
  const reembolsoLegs = (input.reembolsoLegs ?? []).filter((l) => Number(l.monto) > 0);
  for (const leg of reembolsoLegs) {
    await egresarDivisa({
      cajaId: leg.cajaId || input.cajaId, cuenta: leg.cuenta, moneda: leg.moneda, monto: Number(leg.monto),
      concepto: conceptoReembolsoDirecto('servicio', servicio.codigo ?? servicio.descripcion, reembolsoLegs.length > 1 ? leg.moneda : null),
      categoria: CATEGORIA_REEMBOLSO_OC,
      actor: input.actor, actorName: input.actorName ?? null,
    });
  }

  const { error } = await supabase
    .from('servicios_directos')
    .update({
      estado: 'finalizada', gasto: total,
      gasto_categoria: gCat, gasto_subcategoria: gSub,
      caja_id: input.cajaId, caja_mov_id: movCajaId,
      ...camposPagoDirecto(retencion, input.retencionDetalle, reembolsoLegs.length ? input.reembolsoMonto : 0, servicio.moneda),
      pagada_por: input.actorName || input.actor,
      finalizada_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    })
    .eq('id', servicio.id);
  if (error) throw error;
}

/* ───────── Dejar A CRÉDITO / con abonos (Tesorería: crea Cuenta por Pagar) ───────── */

export interface DejarServicioACreditoInput {
  servicio: ServicioDirecto;
  actor: string;             // quién lo pasa a crédito (Tesorería)
  actorName?: string | null;
}

/**
 * Deja un servicio directo POR PAGAR "a crédito": NO descuenta caja ahora; genera una
 * CUENTA POR PAGAR (deuda) por el total, a nombre del proveedor, que Tesorería salda con
 * ABONOS en el tiempo. El servicio queda FINALIZADO y vinculado a esa cuenta (credito_cxp_id).
 * El saldo/abonos viven en la Cuenta por Pagar (fuente de verdad, con su realtime).
 */
export async function dejarServicioACredito(input: DejarServicioACreditoInput): Promise<void> {
  const { servicio } = input;
  if (servicio.estado !== 'por_pagar') throw new Error('Solo se pasa a crédito un servicio que esté POR PAGAR.');
  if (servicio.credito_cxp_id) throw new Error('Este servicio ya está a crédito (tiene cuenta por pagar).');
  const total = Math.round(servicio.items.reduce((a, i) => a + (Number(i.gasto) || 0), 0) * 100) / 100;
  if (total <= 0) throw new Error('El servicio no tiene montos cargados.');
  const moneda = servicio.moneda === 'Bs' ? 'Bs' : 'USD';
  const contraparte = (servicio.proveedor_nombre?.trim() || servicio.descripcion?.trim() || 'Servicio directo');

  const cuenta = await crearCuentaPorPagarDeuda({
    tipo: 'proveedor', contraparte, monto: total, moneda,
    nota: `Servicio directo ${servicio.codigo ?? ''} · ${servicio.descripcion}`.trim(),
    actor: input.actor, actorName: input.actorName ?? null,
  });

  const { error } = await supabase
    .from('servicios_directos')
    .update({
      estado: 'finalizada', gasto: total, con_abonos: true, credito_cxp_id: cuenta.id,
      pagada_por: input.actorName || input.actor,
      finalizada_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    })
    .eq('id', servicio.id);
  if (error) throw error;
}

/* ───────── Detalle de renglones (editable después de crear) ───────── */

/**
 * Guarda SOLO el detalle/ítems de los renglones (piezas/reparaciones) de un servicio ya creado,
 * sin tocar montos ni estado. Sirve para agregar/editar el detalle en cualquier estado.
 */
export async function guardarDetalleServicioDirecto(servicioId: string, items: ServicioDirectoItem[]): Promise<ServicioDirecto> {
  const limpios = items.map((i) => ({ ...i, detalle_items: limpiarDetalleItems(i.detalle_items).length ? limpiarDetalleItems(i.detalle_items) : null }));
  const { data, error } = await supabase
    .from('servicios_directos')
    .update({ items: limpios, updated_at: new Date().toISOString() })
    .eq('id', servicioId)
    .select('*').single();
  if (error) throw error;
  return normalizar(data as Record<string, unknown>);
}

/* ───────── Pago anticipado (solo se registra, NO mueve caja) ───────── */

export interface AnticipoServicioDirectoInput {
  servicio: ServicioDirecto;
  /** Monto del anticipo en la moneda elegida. */
  anticipoMonto: number;
  /** Moneda del anticipo: 'USD' o 'Bs' (puede diferir de la moneda del servicio). */
  anticipoMoneda: string;
  actor: string;
  actorName?: string | null;
}

/**
 * Registra o EDITA un PAGO ANTICIPADO sobre un servicio: NO descuenta caja real, solo deja
 * asentado el anticipo. Genera/actualiza una CUENTA POR PAGAR INDEPENDIENTE (crédito 1:1,
 * visible en Tesorería) por el PENDIENTE = total − anticipo. Si el anticipo va en otra moneda
 * que el servicio, se convierte con la tasa BCV del día. La primera vez (desde POR PAGAR) el
 * servicio queda FINALIZADO y vinculado a esa cuenta (credito_cxp_id); en ediciones posteriores
 * se ajusta el monto de la MISMA cuenta (respetando lo ya abonado).
 */
export async function guardarAnticipoServicioDirecto(input: AnticipoServicioDirectoInput): Promise<{ pendiente: number; anticipoEnMoneda: number }> {
  const { servicio } = input;
  validarPagoTecnologico(servicio, [input.anticipoMoneda]);
  const esEdicion = !!servicio.credito_cxp_id;
  if (!esEdicion && servicio.estado !== 'por_pagar') throw new Error('Solo se registra un anticipo sobre un servicio que esté POR PAGAR.');
  if (servicio.estado === 'en_proceso') throw new Error('Cargá primero la factura y el monto del servicio.');
  const total = Math.round(servicio.items.reduce((a, i) => a + (Number(i.gasto) || 0), 0) * 100) / 100;
  if (total <= 0) throw new Error('El servicio no tiene montos cargados.');

  const monedaServicio = servicio.moneda === 'Bs' ? 'Bs' : 'USD';
  const monedaAnticipo = input.anticipoMoneda === 'Bs' ? 'Bs' : 'USD';
  const montoAnticipo = Math.round((Number(input.anticipoMonto) || 0) * 100) / 100;
  if (montoAnticipo <= 0) throw new Error('Indicá el monto del anticipo.');

  // Anticipo llevado a la moneda del servicio (conversión BCV solo si difieren).
  let anticipoEnMoneda = montoAnticipo;
  if (monedaAnticipo !== monedaServicio) {
    const tasa = (await getTasaHoy().catch(() => null))?.usd ?? null;
    if (!tasa || tasa <= 0) throw new Error('No hay tasa BCV para convertir el anticipo a la moneda del servicio.');
    anticipoEnMoneda = monedaAnticipo === 'Bs'
      ? Math.round((montoAnticipo / tasa) * 100) / 100   // Bs → USD
      : Math.round((montoAnticipo * tasa) * 100) / 100;  // USD → Bs
  }
  if (anticipoEnMoneda >= total) throw new Error('El anticipo no puede ser igual o mayor al total. Para saldar todo, usá "pagar" o "a crédito".');
  const pendiente = Math.round((total - anticipoEnMoneda) * 100) / 100;

  const contraparte = (servicio.proveedor_nombre?.trim() || servicio.descripcion?.trim() || 'Servicio directo');
  const nota = `Servicio directo ${servicio.codigo ?? ''} · ${servicio.descripcion} · pendiente tras anticipo`.trim();
  const now = new Date().toISOString();

  let cuentaId = servicio.credito_cxp_id;
  if (esEdicion && cuentaId) {
    // Editar el anticipo: ajusta el monto de la MISMA cuenta por pagar (respeta lo abonado).
    const { data: cta, error: eCta } = await supabase.from('cuentas_por_pagar').select('abonado').eq('id', cuentaId).single();
    if (eCta) throw eCta;
    const abonado = Number((cta as { abonado?: number } | null)?.abonado) || 0;
    if (pendiente < abonado) throw new Error(`El pendiente (${fmtMoneda(pendiente, monedaServicio)}) no puede ser menor a lo ya abonado (${fmtMoneda(abonado, monedaServicio)}).`);
    const { error: eUpd } = await supabase.from('cuentas_por_pagar')
      .update({ monto: pendiente, moneda: monedaServicio, estado: pendiente <= abonado ? 'saldada' : 'abierta', nota, updated_at: now })
      .eq('id', cuentaId);
    if (eUpd) throw eUpd;
  } else {
    // Crédito INDEPENDIENTE (1:1 con este servicio) para poder editarlo sin afectar otras deudas.
    const { data: nueva, error: eIns } = await supabase.from('cuentas_por_pagar')
      .insert({ tipo: 'proveedor', contraparte, monto: pendiente, abonado: 0, moneda: monedaServicio, estado: 'abierta', nota, actor: input.actor, actor_name: input.actorName ?? null })
      .select('id').single();
    if (eIns) throw eIns;
    cuentaId = (nueva as { id: string }).id;
  }

  const antTxt = monedaAnticipo !== monedaServicio
    ? `Anticipo ${fmtMoneda(montoAnticipo, monedaAnticipo)} (= ${fmtMoneda(anticipoEnMoneda, monedaServicio)} BCV) · pendiente ${fmtMoneda(pendiente, monedaServicio)}`
    : `Anticipo ${fmtMoneda(montoAnticipo, monedaAnticipo)} · pendiente ${fmtMoneda(pendiente, monedaServicio)}`;
  const historial: EventoHistorial[] = [
    ...(servicio.historial ?? []),
    { at: now, evento: 'anticipo', actor: input.actorName || input.actor, motivo: (esEdicion ? 'Anticipo editado · ' : '') + antTxt },
  ];
  if (!esEdicion) historial.push({ at: now, evento: 'credito_saldado', actor: input.actorName || input.actor, motivo: `Crédito por pendiente ${fmtMoneda(pendiente, monedaServicio)} generado en Tesorería` });

  const patch: Record<string, unknown> = {
    gasto: total, con_abonos: true, credito_cxp_id: cuentaId,
    anticipo_monto: montoAnticipo, anticipo_moneda: monedaAnticipo, anticipo_at: now,
    historial, updated_at: now,
  };
  if (!esEdicion) { patch.estado = 'finalizada'; patch.pagada_por = input.actorName || input.actor; patch.finalizada_at = now; }
  const { error } = await supabase.from('servicios_directos').update(patch).eq('id', servicio.id);
  if (error) throw error;
  return { pendiente, anticipoEnMoneda };
}

/** Formato corto de moneda para notas de trazabilidad. */
function fmtMoneda(n: number, moneda: string): string {
  const s = (Number(n) || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return moneda === 'Bs' ? `Bs ${s}` : `$ ${s}`;
}

/** Servicios directos POR PAGAR (los monta el analista; Tesorería los paga). */
export async function listServiciosPorPagar(): Promise<ServicioDirecto[]> {
  const { data, error } = await supabase
    .from('servicios_directos').select('*').eq('estado', 'por_pagar').is('credito_cxp_id', null)
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) => normalizar(r as Record<string, unknown>));
}

export interface EditarServicioFinalizadoInput {
  servicio: ServicioDirecto;
  /** Ítems con el nuevo monto (gasto) por renglón. */
  items: ServicioDirectoItem[];
  /** Moneda del servicio (editable al corregir montos): 'USD' o 'Bs'. */
  moneda?: string;
  gastoCategoria?: string | null;
  gastoSubcategoria?: string | null;
  /** Pago a externo (editable al corregir montos). */
  pagoExterno?: boolean;
  pagoExternoDatos?: string | null;
  /** Nota / motivo (editable al corregir montos). */
  nota?: string | null;
  actor: string;
  actorName?: string | null;
}

/**
 * Edita un servicio directo YA FINALIZADO y sincroniza todo:
 *  · Tesorería: ajusta el egreso (mismo movimiento) al nuevo total (saldo + Libro Mayor).
 *  · Maquinaria / Control de Mantenimiento: lee servicios_directos en vivo, así que los
 *    nuevos montos y datos quedan reflejados al instante (no entra al inventario).
 * Solo soporta pagos en una sola moneda (el movimiento debe coincidir con el total previo).
 */
export async function editarServicioDirectoFinalizado(input: EditarServicioFinalizadoInput): Promise<void> {
  const { servicio } = input;
  if (servicio.estado !== 'finalizada') throw new Error('Solo se edita un servicio ya finalizado.');
  const items = input.items.map((i) => ({ ...i, gasto: Math.max(0, Number(i.gasto) || 0) }));
  const nuevoTotal = Math.round(items.reduce((a, i) => a + (i.gasto || 0), 0) * 100) / 100;
  if (nuevoTotal <= 0) throw new Error('El total debe ser mayor que 0.');
  const totalPrevio = Math.round(Number(servicio.gasto || 0) * 100) / 100;

  if (!servicio.caja_mov_id) throw new Error('El servicio no tiene egreso de caja asociado.');
  const mov = await getMovimientoCajaPorId(servicio.caja_mov_id);
  if (!mov) throw new Error('No se encontró el egreso en Tesorería; corregí el monto manualmente.');
  // Con retención, el egreso es el total MENOS la retención: se compara y se ajusta así.
  const retPago = Math.round((Number(servicio.ret_pago_monto) || 0) * 100) / 100;
  if (Math.round(Number(mov.monto) * 100) / 100 !== aPagarConRetencion(totalPrevio, retPago)) {
    throw new Error('Este servicio se pagó con multimoneda (varias monedas). Corregí el egreso desde Tesorería y volvé a intentar.');
  }
  const nuevoAPagar = aPagarConRetencion(nuevoTotal, retPago);
  if (retPago > 0 && nuevoAPagar <= 0) throw new Error('El nuevo total no puede quedar por debajo de la retención ya aplicada al pagar.');
  await editarMovimientoCaja(mov, {
    monto: nuevoAPagar,
    motivo: `Servicio directo · ${servicio.descripcion}`,
    gastoCategoria: input.gastoCategoria ?? undefined,
    gastoSubcategoria: input.gastoSubcategoria ?? undefined,
  });

  const updatePago = input.pagoExterno !== undefined
    ? { pago_externo: !!input.pagoExterno, pago_externo_datos: input.pagoExterno ? (input.pagoExternoDatos?.trim() || null) : null }
    : {};
  const updateNota = input.nota !== undefined ? { nota: input.nota?.trim() || null } : {};
  const updateMoneda = input.moneda !== undefined ? { moneda: input.moneda === 'Bs' ? 'Bs' : 'USD' } : {};
  const { error } = await supabase
    .from('servicios_directos')
    .update({ items, gasto: nuevoTotal, ...updatePago, ...updateNota, ...updateMoneda, updated_at: new Date().toISOString() })
    .eq('id', servicio.id);
  if (error) throw error;
}

/**
 * Elimina un servicio directo. Solo se permite en estados NO finalizados:
 *  · FINALIZADO: NO se elimina (ya movió caja e inventario; queda como registro definitivo).
 *  · POR PAGAR / EN PROCESO: no tocaron caja, se borra y se devuelven los repuestos al inventario.
 */
export async function eliminarServicioDirecto(servicio: ServicioDirecto): Promise<void> {
  if (servicio.estado === 'finalizada') {
    throw new Error('No se puede eliminar un servicio directo FINALIZADO.');
  }
  // Devuelve al inventario los repuestos que se habían descontado al crear el servicio.
  await restituirRepuestos(servicio);
  if (servicio.adjunto_path) {
    try { await supabase.storage.from(BUCKET).remove([servicio.adjunto_path]); } catch { /* el adjunto no bloquea el borrado */ }
  }
  const { error } = await supabase.from('servicios_directos').delete().eq('id', servicio.id);
  if (error) throw error;
}

/** Servicios directos vinculados a equipos, agrupados por equipo_id (para Control de Maquinaria). */
export async function serviciosDirectosPorEquipo(): Promise<Map<string, ServicioDirecto[]>> {
  const { data, error } = await supabase
    .from('servicios_directos').select('*').order('created_at', { ascending: false });
  if (error) throw error;
  const out = new Map<string, ServicioDirecto[]>();
  for (const row of data ?? []) {
    const s = normalizar(row as Record<string, unknown>);
    const vistos = new Set<string>();
    for (const it of s.items) {
      const eq = it.equipo_id;
      if (!eq || vistos.has(eq)) continue;
      vistos.add(eq);
      const arr = out.get(eq) ?? [];
      arr.push(s);
      out.set(eq, arr);
    }
  }
  return out;
}

/** Servicios directos con al menos un renglón casado al equipo (más reciente primero). Lo pide el expediente de Maquinaria (13-10). */
export async function listServiciosDirectosDeEquipo(equipoId: string): Promise<ServicioDirecto[]> {
  if (!equipoId) return [];
  const { data, error } = await supabase
    .from('servicios_directos').select('*').order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? [])
    .map((row) => normalizar(row as Record<string, unknown>))
    .filter((s) => s.equipo_id === equipoId || s.items.some((it) => it.equipo_id === equipoId));
}
