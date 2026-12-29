import { errorIslrObligatorio } from '@/modules/retenciones/baseIslrServicios';
import type { RetiroMotorizado } from './retiroMotorizado';
import { validarPagoTecnologico } from './serviciosTecnologicos';
import { importeRecepcionComprada } from './recepcionExcedentes';
import { cantidadEnUso, costoPorUnidadDeUso, textoCantidadCompra, usaUnidadCompra } from './unidadCompra';
import { elegirComprobanteTesoreria, type RefAdjunto } from './comprobanteTesoreria';
import { supabase } from '@/shared/lib/supabase';
import { textoDeError } from '@/shared/lib/errores';
import { PAGINA_SUPABASE, todasLasFilas } from '@/shared/lib/todasLasFilas';
import { bustCache, cachedQuery } from '@/shared/lib/queryCache';
import { nombreASellar, nombrePorEmail } from '@/shared/lib/personas';
import { pagarOrden } from '@/modules/tesoreria/tesoreria.repository';
import { egresarDivisa } from '@/modules/tesoreria/cajaSaldos.repository';
import { guardarDatosPago, listDatosPago, requiereDatos, type DatosPago } from './datosPago.repository';
import { motivoNoCorregible } from './metodoPagoEdicion';
import { precioRenglon, recortarOfertaAHija, skusAbsorbiblesPorHija, skusSinCotizar } from './subOc';
import { totalDesdePartes } from './impuestosOc';
import { camposDeEdicion, cambiaProveedorOc, cambiaTexto, cambianNombres, hayCambiosMateriales } from './edicionOc';
import { errorMotivoCambio, extrasCambioProveedor, extrasReaperturaOc, type ProveedorRef } from './cambioProveedor';
import { notify } from '@/shared/lib/notify';

/** Nombre y RIF de los proveedores dados (para sellarlos tal cual en la traza). */
async function refsProveedores(ids: (string | null | undefined)[]): Promise<Map<string, ProveedorRef>> {
  const limpios = Array.from(new Set(ids.filter((x): x is string => !!x)));
  const out = new Map<string, ProveedorRef>();
  if (!limpios.length) return out;
  const { data } = await supabase.from('proveedores').select('id, razon_social, rif').in('id', limpios);
  (data ?? []).forEach((p) => out.set((p as ProveedorRef).id as string, p as ProveedorRef));
  return out;
}
import { fechaVE, tasaValida } from './compraDirectaMoneda';
import { getTasaHoy, tasaBcvEnFecha } from '@/modules/tesoreria/tasas.repository';
import { ubicacionAlRecibir } from '@/modules/inventario/ubicacionProducto';
import { identidadAlRecibir } from '@/modules/inventario/identidadProducto';
import { errorMarcasRecepcion, marcaCambio, marcaQueEntra, normMarca, textoMarcaKardex, type MarcaRecepcion } from './marcaRecibida';
import { errorRenglonesSinFicha } from './nombreInventario';
import { calcularDespiece, calcularReparto, esDespiezable, type CorteDespiece } from '@/modules/inventario/despieceRes';
import { recomputeProductoAgg } from '@/modules/inventario/movimientos.repository';
import type {
  AbonoCredito,
  CreditoDetalle,
  CuentaCaja,
  EstadoOrden,
  EventoHistorial,
  ItemOrden,
  OfertaAdjunto,
  OfertaDetalle,
  Orden,
  PagoMetodo,
  Producto,
  Proveedor,
  Usuario,
} from '@/shared/lib/types';
import { normalizarCreditoDetalle, sellarVencimientoAlConfirmar } from './creditoVencimiento';
import { omitirInventarioAlRecibir } from './recepcionSinInventario';
import { puedeRetomarRecepcionColgada } from './recepcionColgada';

import { CATEGORIA_REEMBOLSO_OC, conceptoReembolsoOc, type RetencionDetalle } from '@/modules/tesoreria/reembolsoPago';

/** Bucket de Storage para los adjuntos de pago de OC (factura / retención). */
const BUCKET_OC = 'compras-oc';

/**
 * Guard de capa de datos: confirmar/aprobar una OC lo puede hacer SOLO quien esté
 * en «Usuarios autorizados para: Aprobar órdenes de compra» (Usuarios > Roles y
 * Permisos, desde el 28-10-2026). Antes era fijo: admin o la Jefa de
 * Administración. La lista arrancó con esas mismas personas.
 */
import { autorizadoPara } from '@/modules/usuarios/autorizados';
import { flujoRevisionAlmacenActivo } from './revisionAlmacen.repository';
import { patchRetencionMomento, type RetencionMomento } from './retencionMomento';
import { retencionQueBajaElPago, type RetencionOc } from './retencionesOc';
import { etiquetaEntrega, type EntregaModalidad } from './entregaModalidad';
import { textoReferencia } from '@/modules/tesoreria/referenciaPago';

async function assertAdmin(accion: string): Promise<void> {
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  const email = auth.user?.email?.trim().toLowerCase();
  if (!uid) throw new Error('Sesión no válida. Volvé a iniciar sesión.');

  if (email && autorizadoPara(email, 'oc') === true) {
    return;
  }

  const { data, error } = await supabase.rpc('puede_aprobar', { p_que: 'oc' });
  if (error || data !== true) {
    throw new Error(`Solo los usuarios autorizados para aprobar órdenes de compra (Usuarios > Roles y Permisos) pueden ${accion}.`);
  }
}

/* ============================================================
   MGG · Pedidos (Órdenes) · Repository
   Portado del demo `src-full/modules/ordenes/ordenes.controller.*`
   a Supabase. La lógica de negocio (estados, historial, etc.)
   se mantiene en el cliente para preservar la cronología y los
   guards del demo; la persistencia es directa contra `ordenes`.
   ============================================================ */

const TABLE = 'ordenes';

/** Todas las órdenes, por páginas: Supabase corta en 1.000 filas sin avisar (14-10-2026). */
export async function listOrdenes(): Promise<Orden[]> {
  return todasLasFilas<Orden>((desde, hasta) =>
    supabase.from(TABLE).select('*')
      .order('created_at', { ascending: false }).order('id', { ascending: true })
      .range(desde, hasta), PAGINA_SUPABASE);
}

export async function getOrdenById(id: string): Promise<Orden | null> {
  const { data, error } = await supabase.from(TABLE).select('*').eq('id', id).maybeSingle();
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  return (data ?? null) as Orden | null;
}

export async function listProveedoresActivos(): Promise<Proveedor[]> {
  const { data, error } = await supabase
    .from('proveedores')
    .select('*')
    .eq('estado', 'activo')
    .order('razon_social', { ascending: true });
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  return (data ?? []) as Proveedor[];
}

/** Todos los proveedores (activos e inactivos). Para resolver nombres en las
 *  órdenes aunque el proveedor haya quedado inactivo. */
export async function listProveedores(): Promise<Proveedor[]> {
  // Cacheada (SWR): dato de referencia usado en varios módulos. Realtime la
  // invalida ante cualquier cambio en `proveedores`.
  return cachedQuery('proveedores:all', async () => {
    const { data, error } = await supabase
      .from('proveedores')
      .select('*')
      .order('razon_social', { ascending: true });
    if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
    return (data ?? []) as Proveedor[];
  }, { tables: ['proveedores'], ttl: 30_000 });
}

/**
 * Productos activos para la Solicitud de Pedido. POR PÁGINAS: Supabase corta cada
 * respuesta en 1.000 filas y ya hay más de 1.000 activos. Ordenados por nombre, los
 * últimos del abecedario quedaban afuera sin ningún error: el 14-09-2026 ZANAHORIA
 * (el activo n.º 1.039) no salía en la solicitud aunque sí en el Inventario.
 */
export async function listProductosActivos(): Promise<Producto[]> {
  return todasLasFilas<Producto>((desde, hasta) =>
    supabase.from('productos').select('*').eq('estado', 'activo')
      .order('nombre', { ascending: true }).order('id', { ascending: true })
      .range(desde, hasta), PAGINA_SUPABASE, 2);
}

/** Lee el rol del usuario actual desde la tabla `usuarios`. */
export async function getCurrentUsuario(): Promise<Usuario | null> {
  // La sesión local basta para saber el id (sin viaje al servidor de auth);
  // lo que se muestra/permite lo sigue controlando el RLS con el JWT.
  const { data: auth } = await supabase.auth.getSession();
  const uid = auth?.session?.user?.id;
  if (!uid) return null;
  const { data, error } = await supabase
    .from('usuarios')
    .select('*')
    .eq('id', uid)
    .maybeSingle();
  if (error) return null;
  return (data ?? null) as Usuario | null;
}

/**
 * Genera el siguiente código SP-YYYY-#### (Solicitud de Pedido) tomando el MÁXIMO
 * correlativo base del año + 1 (ignora las OC hijas SP-…-P1/-P2). Antes contaba filas
 * (count + 1), lo que se desincronizaba si se borraba o agregaba una OC hija.
 */
export async function nextCodigo(): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `SP-${year}-`;
  const { data, error } = await supabase
    .from(TABLE)
    .select('codigo')
    .like('codigo', `${prefix}%`);
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  let max = 0;
  for (const r of data ?? []) {
    const m = /^SP-\d{4}-(\d{4})$/.exec(String(r.codigo ?? ''));
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `${prefix}${String(max + 1).padStart(4, '0')}`;
}

/** Próximo correlativo de SERVICIO: SV-AAAA-NNNN (independiente de los SP de productos). */
export async function nextCodigoServicio(): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `SV-${year}-`;
  const { data, error } = await supabase
    .from(TABLE)
    .select('codigo')
    .like('codigo', `${prefix}%`);
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  let max = 0;
  for (const r of data ?? []) {
    const m = /^SV-\d{4}-(\d{4})$/.exec(String(r.codigo ?? ''));
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `${prefix}${String(max + 1).padStart(4, '0')}`;
}

export interface CrearOrdenInput {
  proveedor_id: string | null;
  items: ItemOrden[];
  notas?: string | null;
  motivo?: string | null;
  finalidad?: string | null;
  clasificacion?: string[] | null;
  solicitante_email: string;
  solicitante: string | null;
  /** Persona que solicita (nombre). En servicios va junto a la unidad solicitante. */
  solicitante_persona?: string | null;
  ci_solicitante: string | null;
  urgente?: boolean;
  /** 'servicio' usa correlativo SV y no toca inventario al recibir. Falta = 'producto'. */
  clase?: 'producto' | 'servicio';
  /** Moneda de la orden (la usan los Servicios: 'USD' o 'Bs'). Por defecto 'USD'. */
  moneda?: string;
  /** Flujo de almacén (30-10-2026): sede donde se NECESITA lo pedido (LOS PINOS / MATANZAS). */
  sede_destino?: string | null;
  /** Compra fija de la que sale (12-11-2026). Solo se manda si viene. */
  compra_fija_id?: string | null;
}

/**
 * Sincroniza el nombre de productos del inventario con el que se editó en la
 * orden (OP/OC). Por cada ítem cambiado actualiza `productos.nombre` (por
 * productoId, o por SKU como respaldo). Así renombrar en la orden renombra en
 * el inventario y queda consistente en todo el sistema.
 */
export async function sincronizarNombreProductos(
  cambios: Array<{ productoId?: string | null; sku?: string | null; nombre: string }>,
): Promise<void> {
  for (const c of cambios) {
    const nombre = (c.nombre ?? '').trim();
    if (!nombre) continue;
    let id = c.productoId ?? null;
    // Un renglón de NOMBRE GENERAL (GEN-…) no tiene ficha: nunca se busca por SKU,
    // no vaya a renombrar un producto ajeno que comparta ese código.
    if (!id && c.sku && !/^GEN-/i.test(c.sku)) {
      const { data } = await supabase.from('productos').select('id').eq('sku', c.sku).maybeSingle();
      id = (data?.id as string) ?? null;
    }
    if (id) await supabase.from('productos').update({ nombre }).eq('id', id);
  }
}

import { esPedidoDirectoACompras, FINALIDAD_MERCADO } from './mercadoDirecto';
export { FINALIDAD_MERCADO };

/**
 * Última compra de mercado: la SP/orden más reciente marcada como reposición de
 * mercado (FINALIDAD_MERCADO). Si no hay ninguna, retorna null (nunca toma órdenes
 * de otros rubros para evitar precargar compras ajenas).
 */
export async function ultimaOrdenMercado(): Promise<Orden | null> {
  const { data: merc } = await supabase.from(TABLE).select('*')
    .eq('finalidad', FINALIDAD_MERCADO)
    .not('estado', 'in', '(cancelada,anulada,desistida_proveedor)')
    .order('created_at', { ascending: false }).limit(1);
  if (merc && merc.length) return merc[0] as Orden;
  return null;
}

export async function crearOrden(input: CrearOrdenInput): Promise<Orden> {
  const esServicio = input.clase === 'servicio';
  const codigo = esServicio ? await nextCodigoServicio() : await nextCodigo();
  const total = input.items.reduce((a, i) => a + i.cantidad * i.precio, 0);
  const urgente = !!input.urgente;
  // 19-11-2026: los únicos pedidos que pasan directo a Compras (aprobada · cargar ofertas,
  // sin revisión de almacén ni esperar aprobación de la SP) son las COMPRAS FIJAS (`compra_fija_id`).
  const compraFijaDirecta = !esServicio && esPedidoDirectoACompras(input);
  const ahoraIso = new Date().toISOString();
  const historial: EventoHistorial[] = [
    {
      at: ahoraIso,
      evento: 'creada',
      actor: input.solicitante_email,
      ...(urgente ? { detalle: 'ORDEN URGENTE' } : {}),
    },
    ...(compraFijaDirecta ? [{ at: ahoraIso, evento: 'compra_fija_directa', actor: input.solicitante_email, detalle: 'Compra fija: directo a Compras (sin revisión de almacén ni aprobación)' }] : []),
  ];
  // El nombre del solicitante se SELLA cuando la orden nace. Si no se escribió
  // uno a mano, se toma el que la persona tiene hoy en su ficha. Sin esto la
  // pantalla lo resolvía en vivo por el correo, y renombrar a un usuario le
  // cambiaba el nombre a todas sus órdenes viejas, ya cerradas.
  const personaSellada = nombreASellar(
    input.solicitante_persona,
    await nombrePorEmail(input.solicitante_email),
  );
  const row = {
    codigo,
    proveedor_id: input.proveedor_id,
    solicitante_email: input.solicitante_email,
    solicitante: input.solicitante,
    solicitante_persona: personaSellada,
    ci_solicitante: input.ci_solicitante,
    items: input.items,
    total,
    // Flujo de almacén: toda SP de productos pasa primero por Almacén; únicamente
    // las COMPRAS FIJAS (`compra_fija_id`) entran directo a Compras (19-11-2026).
    estado: (compraFijaDirecta ? 'aprobada'
      : !esServicio && await flujoRevisionAlmacenActivo() ? 'revision_almacen' : 'pendiente') as EstadoOrden,
    ...(compraFijaDirecta ? { aprobada_por: 'sistema · compra fija', aprobada_en: ahoraIso } : {}),
    notas: input.notas ?? null,
    motivo: input.motivo?.trim() || null,
    finalidad: input.finalidad?.trim() || null,
    clasificacion: input.clasificacion?.length ? input.clasificacion : null,
    clase: esServicio ? 'servicio' : 'producto',
    moneda: input.moneda === 'Bs' ? 'Bs' : 'USD',
    urgente,
    historial,
    ...(input.sede_destino?.trim() ? { sede_destino: input.sede_destino.trim() } : {}),
    ...(input.compra_fija_id ? { compra_fija_id: input.compra_fija_id } : {}),
  };
  const { data, error } = await supabase.from(TABLE).insert(row).select('*').single();
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  return data as Orden;
}

/**
 * Marca/desmarca qué ítems se compran en una OP (etapa sin oferta/precio).
 * Permite que en una OP con 4 productos se aprueben solo algunos: los marcados
 * (`comprar !== false`) son los que luego se cotizan/compran.
 */
export async function actualizarComprarItems(
  o: Orden,
  comprarPorSku: Record<string, boolean>,
  actorEmail: string,
): Promise<Orden> {
  if (Number(o.total) > 0) throw new Error('La OP ya tiene oferta con precio: no se pueden cambiar los ítems a comprar.');
  const items = o.items.map((it) =>
    Object.prototype.hasOwnProperty.call(comprarPorSku, it.sku)
      ? { ...it, comprar: comprarPorSku[it.sku] }
      : it,
  );
  const { data, error } = await supabase
    .from(TABLE)
    .update({ items, historial: appendHistorial(o, 'items_actualizados', actorEmail) })
    .eq('id', o.id)
    .select('*')
    .single();
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  return data as Orden;
}

function appendHistorial(
  o: Orden,
  evento: string,
  actor: string,
  extra: Record<string, unknown> = {}
): EventoHistorial[] {
  const entry: EventoHistorial = {
    at: new Date().toISOString(),
    evento,
    actor,
    ...extra,
  };
  return [...(o.historial ?? []), entry];
}

/** Formato corto de moneda para notas de trazabilidad. */
function fmtMonedaOrden(n: number, moneda: string): string {
  const s = (Number(n) || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return moneda === 'Bs' ? `Bs ${s}` : `$ ${s}`;
}

export interface AnticipoOrdenInput {
  orden: Orden;
  /** Monto del anticipo (0 o vacío = quitar el anticipo). */
  anticipoMonto: number;
  /** Moneda del anticipo: 'USD' o 'Bs' (puede diferir de la moneda del servicio). */
  anticipoMoneda: string;
  actor: string;
}

/**
 * Registra / EDITA / QUITA un PAGO ANTICIPADO de un Servicio (OP con clase='servicio').
 * NO mueve caja real: solo deja asentado el anticipo y genera/actualiza una CUENTA POR PAGAR
 * INDEPENDIENTE (crédito 1:1, visible en Tesorería) por el PENDIENTE = total − anticipo.
 * Si el anticipo va en otra moneda que el servicio, se convierte con la tasa BCV del día.
 * Editable mientras el servicio no esté pagado; el saldo pendiente vive en la Cuenta por Pagar.
 */
export async function guardarAnticipoOrden(input: AnticipoOrdenInput): Promise<Orden> {
  const { orden } = input;
  const monedaOrden = orden.moneda === 'Bs' ? 'Bs' : 'USD';
  const monto = Math.round((Number(input.anticipoMonto) || 0) * 100) / 100;
  const now = new Date().toISOString();

  // Quitar anticipo (monto 0): borra el crédito si no tiene abonos y limpia los campos.
  if (monto <= 0) {
    if (orden.credito_cxp_id) {
      const { data: cta } = await supabase.from('cuentas_por_pagar').select('abonado').eq('id', orden.credito_cxp_id).single();
      if ((Number((cta as { abonado?: number } | null)?.abonado) || 0) > 0) throw new Error('El crédito del anticipo ya tiene abonos en Tesorería; no se puede quitar.');
      await supabase.from('cuentas_por_pagar').delete().eq('id', orden.credito_cxp_id);
    }
    const { data, error } = await supabase.from(TABLE)
      .update({ anticipo_monto: null, anticipo_moneda: null, anticipo_at: null, credito_cxp_id: null, historial: appendHistorial(orden, 'anticipo', input.actor, { motivo: 'Anticipo eliminado' }) })
      .eq('id', orden.id).select('*').single();
    if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
    return data as Orden;
  }

  const total = Math.round((Number(orden.total) || 0) * 100) / 100;
  if (total <= 0) throw new Error('El servicio no tiene total (agregá ítems con precio antes del anticipo).');
  const monedaAnt = input.anticipoMoneda === 'Bs' ? 'Bs' : 'USD';
  let antEnMoneda = monto;
  if (monedaAnt !== monedaOrden) {
    const tasa = (await getTasaHoy().catch(() => null))?.usd ?? null;
    if (!tasa || tasa <= 0) throw new Error('No hay tasa BCV para convertir el anticipo a la moneda del servicio.');
    antEnMoneda = monedaAnt === 'Bs' ? Math.round((monto / tasa) * 100) / 100 : Math.round((monto * tasa) * 100) / 100;
  }
  if (antEnMoneda >= total) throw new Error('El anticipo no puede ser igual o mayor al total del servicio.');
  const pendiente = Math.round((total - antEnMoneda) * 100) / 100;

  const contraparte = `Servicio ${orden.codigo}`;
  const nota = `Servicio ${orden.codigo} · pendiente tras anticipo`;
  let cuentaId = orden.credito_cxp_id ?? null;
  if (cuentaId) {
    const { data: cta, error: eCta } = await supabase.from('cuentas_por_pagar').select('abonado').eq('id', cuentaId).single();
    if (eCta) throw eCta;
    const abonado = Number((cta as { abonado?: number } | null)?.abonado) || 0;
    if (pendiente < abonado) throw new Error(`El pendiente (${fmtMonedaOrden(pendiente, monedaOrden)}) no puede ser menor a lo ya abonado (${fmtMonedaOrden(abonado, monedaOrden)}).`);
    const { error: eUpd } = await supabase.from('cuentas_por_pagar')
      .update({ monto: pendiente, moneda: monedaOrden, estado: pendiente <= abonado ? 'saldada' : 'abierta', nota, updated_at: now })
      .eq('id', cuentaId);
    if (eUpd) throw eUpd;
  } else {
    const { data: nueva, error: eIns } = await supabase.from('cuentas_por_pagar')
      .insert({ tipo: 'proveedor', contraparte, monto: pendiente, abonado: 0, moneda: monedaOrden, estado: 'abierta', nota, actor: input.actor, actor_name: null })
      .select('id').single();
    if (eIns) throw eIns;
    cuentaId = (nueva as { id: string }).id;
  }

  const antTxt = monedaAnt !== monedaOrden
    ? `Anticipo ${fmtMonedaOrden(monto, monedaAnt)} (= ${fmtMonedaOrden(antEnMoneda, monedaOrden)} BCV) · pendiente ${fmtMonedaOrden(pendiente, monedaOrden)}`
    : `Anticipo ${fmtMonedaOrden(monto, monedaAnt)} · pendiente ${fmtMonedaOrden(pendiente, monedaOrden)}`;
  const { data, error } = await supabase.from(TABLE)
    .update({ anticipo_monto: monto, anticipo_moneda: monedaAnt, anticipo_at: now, credito_cxp_id: cuentaId, historial: appendHistorial(orden, 'anticipo', input.actor, { motivo: antTxt }) })
    .eq('id', orden.id).select('*').single();
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  return data as Orden;
}

export interface EditarOrdenInput {
  items: ItemOrden[];
  notas?: string | null;
  solicitante?: string | null;
  solicitante_persona?: string | null;
  ci_solicitante?: string | null;
  urgente?: boolean;
  /** Moneda de la orden (Servicios: 'USD' o 'Bs'). Si se omite, no se cambia. */
  moneda?: string;
  /** Sede donde se necesita (flujo de almacén). Si se omite, no se cambia. */
  sede_destino?: string | null;
}

/**
 * Edita una OP mientras está PENDIENTE o APROBADA (antes de que se le elija una
 * oferta y se cree la OC): permite cambiar los ítems (productos/cantidades/finalidad),
 * la nota, el solicitante y el flag de urgente. Recalcula el total y deja registro en
 * el historial. Una vez que hay una OC (oc_creada en adelante) ya no se edita por esta
 * vía (se usa «Editar OC»).
 */
export async function actualizarOrden(o: Orden, input: EditarOrdenInput, actorEmail: string): Promise<Orden> {
  if (!['pendiente', 'aprobada', 'revision_almacen'].includes(o.estado))
    throw new Error('Solo se edita la OP antes de crear su OC (pendiente o aprobada).');
  if (o.oc_codigo) throw new Error('Esta OP ya tiene una OC: editá la OC, no la OP.');
  if (!input.items.length) throw new Error('La orden debe tener al menos un producto.');
  const total = input.items.reduce((a, i) => a + (Number(i.cantidad) || 0) * (Number(i.precio) || 0), 0);
  /* SOLO SE ESCRIBE LO QUE VIENE.
     Antes el patch armaba `campo: input.campo?.trim() || null` para cada uno, así
     que un campo que el formulario NO enviaba se guardaba como null y se PERDÍA
     el valor que ya tenía. Pasó con `solicitante_persona`: el modal de productos
     nunca lo manda, y cada edición borraba quién había cargado la solicitud.
     El daño no era visible al editar —el dato desaparecía después— y cualquier
     campo que se agregue mañana a este input caería en la misma trampa.

     `camposDeEdicion` distingue «me pidieron vaciarlo» (null) de «no me lo
     mandaron» (undefined). La guarda por `undefined` viene del arreglo que se
     hizo en paralelo sobre `solicitante_persona`, y es la correcta: con campos
     opcionales y spread, una clave presente en `undefined` es lo habitual, y
     tratarla como «borralo» reintroduce el defecto por otra puerta. Acá se
     generaliza a los cuatro campos en vez de solo a ese, y se testea. */
  const patch: Record<string, unknown> = {
    items: input.items,
    total,
    historial: appendHistorial(o, 'editada', actorEmail),
    ...camposDeEdicion(input as unknown as Record<string, unknown>),
  };
  if (input.urgente !== undefined) patch.urgente = !!input.urgente;
  if (input.moneda !== undefined) patch.moneda = input.moneda === 'Bs' ? 'Bs' : 'USD';
  if (input.sede_destino !== undefined) patch.sede_destino = input.sede_destino?.trim() || null;
  const { data, error } = await supabase.from(TABLE).update(patch).eq('id', o.id).select('*').single();
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  return data as Orden;
}

/**
 * Ajusta SOLO las cantidades de los ítems de una orden mientras la OC todavía NO
 * fue aprobada por el Gerente (estados `pendiente`, `aprobada` u `oc_creada`).
 * Pensado para la etapa de selección de proveedores y para la OC recién creada
 * sin confirmar: el analista corrige cuántas unidades pide de cada producto.
 * Recalcula el total y RE-SINCRONIZA las cotizaciones aún cargadas (estado
 * `pendiente`) con la nueva cantidad, manteniendo los precios unitarios de cada
 * proveedor y recalculando su precio_total / precio_efectivo, para que la
 * comparativa siga siendo coherente. Una vez confirmada/aprobada la OC ya no se
 * edita por esta vía. `cantidadPorSku`: SKU → nueva cantidad (mayor que 0).
 */
export async function actualizarCantidadesOrden(
  o: Orden,
  cantidadPorSku: Record<string, number>,
  actorEmail: string,
  /** SKUs que se ELIMINAN de la solicitud: salen de la orden y de las cotizaciones. */
  skusEliminados: string[] = [],
): Promise<Orden> {
  if (!['pendiente', 'aprobada', 'oc_creada'].includes(o.estado))
    throw new Error('Las cantidades solo se editan antes de aprobar la OC (pendiente, aprobada u OC creada).');

  const fuera = new Set(skusEliminados.filter((s) => s && s.trim()));
  const aplicar = <T extends ItemOrden>(items: T[]): T[] => items
    .filter((it) => !fuera.has(it.sku))
    .map((it) => {
      const c = cantidadPorSku[it.sku];
      return (c != null && Number.isFinite(c)) ? { ...it, cantidad: Math.max(0, Math.round(c * 1000) / 1000) } : it;
    });

  const nuevosItems = aplicar(o.items);
  if (!nuevosItems.length)
    throw new Error('La orden debe conservar al menos un producto: no se pueden eliminar todos.');
  if (nuevosItems.some((it) => (Number(it.cantidad) || 0) <= 0))
    throw new Error('Cada producto debe tener una cantidad mayor que 0.');
  const total = nuevosItems.reduce((a, i) => a + (Number(i.cantidad) || 0) * (Number(i.precio) || 0), 0);

  const evento = fuera.size ? 'items_eliminados' : 'cantidades_editadas';
  const { data, error } = await supabase.from(TABLE)
    .update({ items: nuevosItems, total, historial: appendHistorial(o, evento, actorEmail, fuera.size ? { skus: Array.from(fuera) } : undefined) })
    .eq('id', o.id).select('*').single();
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));

  // Re-sincronizar las cotizaciones: misma cantidad y mismos precios unitarios, y sin los
  // productos eliminados. Al sacar un producto, el IVA/IGTF/descuento de la oferta se
  // reescalan por lo que quedó (son montos calculados sobre la base): si no, el presupuesto
  // seguiría cobrando impuestos de algo que ya no se compra.
  const { data: ofs } = await supabase.from('ofertas_proveedor')
    .select('id, items, iva, igtf, descuento').eq('orden_id', o.id).eq('estado', 'pendiente');
  for (const oferta of (ofs ?? []) as { id: string; items: ItemOrden[]; iva: number | null; igtf: number | null; descuento: number | null }[]) {
    const itemsPrev = oferta.items ?? [];
    const items = aplicar(itemsPrev);
    const gross = (xs: ItemOrden[]) => xs.reduce((a, i) => a + (Number(i.cantidad) || 0) * (Number(i.precio) || 0), 0);
    const brutoPrev = gross(itemsPrev);
    const precio_total = Math.round(gross(items) * 100) / 100;
    const ratio = brutoPrev > 0 ? Math.min(1, precio_total / brutoPrev) : 1;
    const escalar = (v: number | null) => {
      const n = Number(v) || 0;
      if (n <= 0) return null;
      const r = Math.round(n * ratio * 100) / 100;
      return r > 0 ? r : null;
    };
    const usdTotal = items.reduce((a, i) => a + (Number(i.cantidad) || 0) * (Number(i.precio_usd) || 0), 0);
    const precio_efectivo = usdTotal > 0 ? Math.round(usdTotal * 100) / 100 : null;
    await supabase.from('ofertas_proveedor').update({
      items, precio_total, precio_efectivo,
      ...(fuera.size ? { iva: escalar(oferta.iva), igtf: escalar(oferta.igtf), descuento: escalar(oferta.descuento) } : {}),
    }).eq('id', oferta.id);
  }
  return data as Orden;
}

export interface EditarOcInput {
  items: ItemOrden[];
  condiciones_pago?: string | null;
  notas?: string | null;
  /** Reasignar el proveedor de la OC (opcional). Si cambia, la OC se reabre a aprobación. */
  proveedorId?: string | null;
  /** Descuento obtenido (negociado), opcional: reduce el total → total = Σ ítems − descuento. */
  descuentoObtenido?: number | null;
  /* ── Solo mientras la OC está «Pendiente por aprobación» (oc_creada), 10-10-2026:
        la administradora pidió poder corregir TODO antes de que el Gerente la apruebe.
        undefined = «no se tocó» (no se escribe); null/'' = «se vació». ── */
  /** Unidad / departamento que solicita. */
  solicitante?: string | null;
  /** Nombre de quien solicita, en el campo correspondiente a productos o servicios. */
  personaSolicitante?: string | null;
  motivo?: string | null;
  finalidad?: string | null;
  urgente?: boolean;
  /** IVA / IGTF (montos) de la OC: entran al total a pagar. */
  iva?: number | null;
  igtf?: number | null;
  /** Los precios ya traen el IVA: se guarda pero no suma (impuestosOc.ts). */
  iva_incluido?: boolean | null;
  /** Diferencia declarada frente a la factura (con signo) y su motivo. */
  ajuste?: number | null;
  ajuste_motivo?: string | null;
  /** Retención en «Confirmada pagar» (oc_aprobada): momento y detalle por tipo. */
  retencionMomento?: RetencionMomento | null;
  retenciones?: RetencionOc[] | null;
  /** Metadatos de la oferta / condición del crédito. */
  oferta_detalle?: OfertaDetalle | null;
}

/**
 * Edita una OC: ítems (cantidades, precios, nombres), proveedor, condición de pago,
 * descuento y nota. Recalcula el total conservando IVA/IGTF. Si no cambió nada, no
 * escribe. Devuelve la misma referencia `o` cuando no hubo nada que guardar.
 */
export async function actualizarOc(o: Orden, input: EditarOcInput, actorEmail: string): Promise<Orden> {
  // Editable mientras no se haya pagado/recibido: «OC creada» (por aprobar),
  // «Confirmada (indicar método de pago)», «Confirmada pagar» (ya en Tesorería) o «Crédito (cuenta abierta)».
  // En «Confirmada (indicar método)» solo un cambio MATERIAL (ítems, precios, proveedor,
  // condición, descuento) la REABRE a «OC creada»; la nota y los nombres se guardan sin reabrir.
  // En «Confirmada pagar» y «Crédito (cuenta abierta)» los cambios de precio/ítems se aplican EN SITIO;
  // solo un cambio de PROVEEDOR la reabre a aprobación.
  const editable = o.estado === 'oc_creada' || o.estado === 'confirmada_metodo' || o.estado === 'oc_aprobada' || o.estado === 'cuenta_abierta';
  if (!editable) throw new Error('Solo se puede editar la OC mientras está por aprobar, pendiente de método de pago, confirmada para pagar o en cuenta abierta (crédito).');
  if (!input.items.length) throw new Error('La OC debe tener al menos un producto.');
  const subtotal = input.items.reduce((a, i) => a + (Number(i.cantidad) || 0) * (Number(i.precio) || 0), 0);
  // Descuento obtenido (negociado): si viene en el input se usa; si no, se conserva el de la OC.
  const descObt = input.descuentoObtenido !== undefined
    ? Math.max(0, Math.round((Number(input.descuentoObtenido) || 0) * 100) / 100)
    : (o.descuento_obtenido != null ? Math.max(0, Number(o.descuento_obtenido)) : 0);
  // El IVA/IGTF de la OC (vienen de la oferta) se conservan si no vienen en el input: editar
  // cantidades, precios o la nota NO puede hacerlos desaparecer del total (bug que dejaba
  // total ≠ ítems + IVA). Cuando vienen en el input se aplican y recalculan el total.
  const puedeTodo = o.estado === 'oc_creada';
  const r2 = (n: unknown) => Math.max(0, Math.round((Number(n) || 0) * 100) / 100);
  const ivaOc = input.iva !== undefined ? r2(input.iva) : Math.max(0, Number(o.iva) || 0);
  const igtfOc = input.igtf !== undefined ? r2(input.igtf) : Math.max(0, Number(o.igtf) || 0);
  // Precios con el IVA adentro y ajuste declarado (impuestosOc.ts): igual que el IVA, se
  // conservan si no vienen en el input y se actualizan cuando se suministran.
  const ivaIncluidoOc = input.iva_incluido !== undefined ? !!input.iva_incluido : !!o.iva_incluido;
  const ajusteOc = input.ajuste !== undefined ? Math.round((Number(input.ajuste) || 0) * 100) / 100 : Math.round((Number(o.ajuste) || 0) * 100) / 100;
  const ajusteMotivoOc = input.ajuste_motivo !== undefined ? (input.ajuste_motivo?.trim() || null) : (o.ajuste_motivo ?? null);
  const total = totalDesdePartes({ subtotal, descuento: descObt, iva: ivaOc, igtf: igtfOc, iva_incluido: ivaIncluidoOc, ajuste: ajusteOc });
  // Cambio de proveedor (opcional): si difiere del actual, la OC se reabre a aprobación.
  const cambiaProveedor = cambiaProveedorOc(o, input);
  // Solo un cambio MATERIAL (ítems, variantes, cantidades, precios, proveedor, condición,
  // descuento) devuelve a aprobación una OC ya confirmada. Guardar sin tocar nada, corregir
  // la nota o el nombre de un producto no la reabre: antes lo hacía siempre, y borraba la
  // firma del Gerente (caso SP-2026-0124).
  const cambioMaterial = hayCambiosMateriales(o, puedeTodo ? input : { ...input, iva: undefined, igtf: undefined, iva_incluido: undefined, ajuste: undefined });
  // Los datos de la solicitud (unidad, persona, motivo, finalidad, urgente) solo se editan
  // por aprobar; son texto: se guardan sin reabrir nada.
  const camposSolicitud = puedeTodo
    ? camposDeEdicion({ solicitante: input.solicitante, [esServicioOrden(o) ? 'solicitante_persona' : 'ci_solicitante']: input.personaSolicitante, motivo: input.motivo, finalidad: input.finalidad })
    : {};
  const cambiaSolicitud = Object.entries(camposSolicitud).some(([k, v]) => (v ?? '') !== ((o as unknown as Record<string, string | null>)[k] ?? '').toString().trim())
    || (puedeTodo && input.urgente !== undefined && !!input.urgente !== !!o.urgente);
  const cambioTexto = cambiaTexto(o, input) || cambiaSolicitud;
  const notaEditada = input.notas !== undefined && (input.notas?.trim() || '') !== (o.notas?.trim() || '');
  const estaPorPagar = o.estado === 'confirmada_metodo' || o.estado === 'oc_aprobada';
  const ofertaDetalleCambia = input.oferta_detalle !== undefined
    && JSON.stringify(input.oferta_detalle ?? null) !== JSON.stringify(o.oferta_detalle ?? null);
  const sinOtrosCambios = !hayCambiosMateriales(o, input) && !cambiaSolicitud
    && !cambiaTexto(o, { ...input, notas: undefined }) && ajusteMotivoOc === (o.ajuste_motivo ?? null)
    && input.retencionMomento === undefined && input.retenciones === undefined && !ofertaDetalleCambia;
  if (estaPorPagar && notaEditada && sinOtrosCambios) {
    const { data, error } = await supabase.from(TABLE).update({
      notas: input.notas?.trim() || null,
      historial: appendHistorial(o, 'nota_editada', actorEmail),
    }).eq('id', o.id).eq('estado', o.estado).select('*').single();
    if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
    return data as Orden;
  }
  // Un total desfasado (p. ej. una OC vieja a la que «Editar OC» le había borrado el IVA)
  // también es algo que vale la pena guardar: abrir y guardar la repara sin reabrirla.
  const totalDesfasado = Math.abs(total - (Number(o.total) || 0)) > 0.005;
  const retCambiada = input.retencionMomento !== undefined || input.retenciones !== undefined;
  if (!cambioMaterial && !cambioTexto && !totalDesfasado && !retCambiada && !ofertaDetalleCambia) return o; // nada que guardar: sin evento
  const reabre = cambiaProveedor || (o.estado === 'confirmada_metodo' && cambioMaterial);
  const evento = reabre ? 'oc_reabierta_edicion'
    : (cambioMaterial || totalDesfasado || cambianNombres(o, input) || cambiaSolicitud) ? 'oc_editada'
    : 'nota_editada';
  // Si cambia el proveedor, el evento lo cuenta (de quién a quién, con nombre y RIF de ese día).
  const refsProv = cambiaProveedor ? await refsProveedores([o.proveedor_id, input.proveedorId]) : null;
  const extrasProv = refsProv
    ? extrasCambioProveedor({
        anterior: (o.proveedor_id ? refsProv.get(o.proveedor_id) : null) ?? { id: o.proveedor_id },
        nuevo: (input.proveedorId ? refsProv.get(input.proveedorId) : null) ?? { id: input.proveedorId ?? null },
        confirmadaPor: reabre ? o.oc_aprobada_por ?? null : null,
        confirmadaEn: reabre ? o.oc_aprobada_en ?? null : null,
        total, moneda: o.moneda ?? null,
      })
    : {};
  const patch: Record<string, unknown> = {
    items: input.items,
    total,
    descuento_obtenido: descObt || null,
    condiciones_pago: input.condiciones_pago ?? o.condiciones_pago ?? null,
    notas: input.notas?.trim() || null,
    historial: appendHistorial(o, evento, actorEmail, extrasProv),
    ...camposSolicitud,
  };
  if (input.iva !== undefined) patch.iva = ivaOc || null;
  if (input.igtf !== undefined) patch.igtf = igtfOc || null;
  if (input.iva_incluido !== undefined) patch.iva_incluido = ivaIncluidoOc;
  if (input.ajuste !== undefined) { patch.ajuste = ajusteOc || null; patch.ajuste_motivo = ajusteOc ? ajusteMotivoOc : null; }
  if (input.retencionMomento !== undefined) {
    if (input.retencionMomento === null) {
      patch.retencion_momento = null;
      patch.retencion_hecha_en = null;
      patch.retencion_hecha_por = null;
      patch.retencion_nota = null;
    } else {
      Object.assign(patch, patchRetencionMomento(o, input.retencionMomento));
    }
  }
  if (input.retenciones !== undefined) {
    const tieneRet = !!(input.retencionMomento && input.retenciones?.length);
    patch.retenciones = tieneRet ? input.retenciones : null;
    if (tieneRet) patch.comprobante_tipo = 'factura';
  }
  if (input.oferta_detalle !== undefined) {
    patch.oferta_detalle = input.oferta_detalle;
  } else if ((input.condiciones_pago ?? o.condiciones_pago) !== 'credito' && o.oferta_detalle?.credito) {
    const { credito: _omit, ...restoDetalle } = o.oferta_detalle;
    void _omit;
    patch.oferta_detalle = Object.keys(restoDetalle).length ? restoDetalle : null;
  }
  if (puedeTodo && input.urgente !== undefined) patch.urgente = !!input.urgente;
  if (cambiaProveedor) patch.proveedor_id = input.proveedorId ?? null;
  if (reabre) {
    // Vuelve a aprobación del Gerente General y se limpia la confirmación previa.
    patch.estado = 'oc_creada';
    patch.oc_aprobada_por = null;
    patch.oc_aprobada_en = null;
    if (o.estado === 'oc_aprobada') {
      // Venía de «Confirmada pagar» (ya en Tesorería): al reabrir por cambio de
      // proveedor se limpia el método de pago para volver a indicarlo tras aprobar.
      patch.metodo_pago = null;
      patch.metodo_pago_por = null;
      patch.metodo_pago_en = null;
    }
  }
  const { data, error } = await supabase.from(TABLE).update(patch).eq('id', o.id).eq('estado', o.estado).select('*').single();
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  return data as Orden;
}

export async function aprobarOrden(o: Orden, actorEmail: string): Promise<Orden> {
  if (o.estado !== 'pendiente') throw new Error('Solo se aprueban órdenes pendientes');
  const patch = {
    estado: 'aprobada' as EstadoOrden,
    aprobada_por: actorEmail,
    aprobada_en: new Date().toISOString(),
    historial: appendHistorial(o, 'aprobada', actorEmail),
  };
  const { data, error } = await supabase
    .from(TABLE)
    .update(patch)
    .eq('id', o.id)
    .select('*')
    .single();
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  return data as Orden;
}

/**
 * Aplica el descuento por pago en efectivo a los ítems de una OC: si la oferta trae
 * un `precio_efectivo` (total) menor al total BCV, reprecia cada ítem en proporción
 * para que la suma cuadre con el efectivo, y devuelve el detalle para guardar el
 * total efectivo + el BCV original (para mostrar el ahorro). Así el precio con
 * descuento queda "vinculado en toda la OC" y es el que usa el inventario al recibir.
 * Devuelve null si no hay descuento aplicable.
 */
export function itemsConPrecioUsdParaDivisa(
  items: ItemOrden[] | null | undefined,
): { items: ItemOrden[]; actualizado: boolean } {
  if (!Array.isArray(items) || !items.length) return { items: items ?? [], actualizado: false };
  let actualizado = false;
  const next = items.map((it) => {
    const comprable = it.comprar !== false && (Number(it.cantidad) || 0) > 0;
    const pUsd = Number(it.precio_usd) || 0;
    const pBase = Number(it.precio) || 0;
    if (comprable && pUsd <= 0 && pBase > 0) {
      actualizado = true;
      return { ...it, precio_usd: pBase };
    }
    return it;
  });
  return { items: next, actualizado };
}

export function reprecioPorEfectivo(
  items: ItemOrden[],
  precioEfectivo: number | null | undefined,
): { items: ItemOrden[]; total: number; bcv: number } | null {
  const general = items.reduce((s, i) => s + (Number(i.cantidad) || 0) * (Number(i.precio) || 0), 0);
  const ef = Number(precioEfectivo) || 0;
  const generalR = Math.round(general * 100) / 100;
  if (ef <= 0 || generalR <= 0 || ef >= generalR) return null;
  // Si la oferta trae precio USD POR ÍTEM (cada producto con precio>0 tiene su precio_usd),
  // se usan esos precios EXACTOS en lugar del reparto proporcional. Así el costo de
  // inventario por producto coincide con la comparativa BCV vs USD que vio el usuario.
  const usdCompleto = items.some((i) => (Number(i.precio_usd) || 0) > 0)
    && items.every((i) => (Number(i.precio) || 0) <= 0 || (Number(i.precio_usd) || 0) > 0);
  if (usdCompleto) {
    const reps = items.map((it) => {
      const u = Number(it.precio_usd) || 0;
      return u > 0 ? { ...it, precio: u } : it;
    });
    const suma = Math.round(reps.reduce((s, i) => s + (Number(i.cantidad) || 0) * (Number(i.precio) || 0), 0) * 100) / 100;
    if (suma > 0 && suma < generalR) return { items: reps, total: suma, bcv: generalR };
  }
  const factor = ef / generalR;
  const reps = items.map((it) => ({ ...it, precio: Math.round((Number(it.precio) || 0) * factor * 100) / 100 }));
  // Ajuste de redondeo: forzar que la suma cuadre EXACTO con el efectivo (a 2 decimales).
  const suma = Math.round(reps.reduce((s, i) => s + (Number(i.cantidad) || 0) * (Number(i.precio) || 0), 0) * 100) / 100;
  const diff = Math.round((ef - suma) * 100) / 100;
  if (diff !== 0) {
    for (let k = reps.length - 1; k >= 0; k--) {
      const q = Number(reps[k].cantidad) || 0;
      if (q > 0) { reps[k] = { ...reps[k], precio: Math.round((Number(reps[k].precio) + diff / q) * 100) / 100 }; break; }
    }
  }
  return { items: reps, total: ef, bcv: generalR };
}

/**
 * Re-sincroniza una OC YA CREADA con los datos de su oferta aceptada tras editarla.
 * El `total` de la orden es un snapshot que se congela al crear la OC; si luego se
 * edita la oferta (precios, IVA, IGTF, descuento) el total quedaba desfasado (la
 * tarjeta del kanban seguía mostrando el monto viejo). Esto recalcula ítems, total,
 * IVA, IGTF y descuento EXACTAMENTE igual que `aprobarOrdenConOferta`.
 *
 * Solo actúa si la orden está en `oc_creada` (oferta elegida, aún sin aprobar ni
 * pagar): más adelante el monto ya entró a Tesorería/inventario y NO se toca solo.
 * Devuelve la orden actualizada, o null si no correspondía re-sincronizar.
 */
export async function resincronizarOcDesdeOferta(
  orden: Orden,
  oferta: {
    items: ItemOrden[];
    precio_total: number;
    precio_efectivo: number | null;
    descuento: number | null;
    iva: number | null;
    igtf: number | null;
    iva_incluido?: boolean | null;
    ajuste?: number | null;
    ajuste_motivo?: string | null;
    condiciones_pago?: string | null;
    detalle?: OfertaDetalle | null;
    /** Proveedor de la oferta: en una hija solo se re-sincroniza la de su propio proveedor. */
    proveedor_id?: string | null;
  },
  actorEmail?: string,
): Promise<Orden | null> {
  const ESTADOS_RESINCRONIZABLES: EstadoOrden[] = ['oc_creada', 'confirmada_metodo', 'oc_aprobada'];
  if (!ESTADOS_RESINCRONIZABLES.includes(orden.estado)) return null;
  // Hija: la oferta editada es la de la MADRE (cotiza todos los ítems); esta sub-OC solo
  // toma sus SKUs y la parte proporcional de impuestos/descuento/efectivo. Y solo si la
  // oferta es la de SU proveedor: desde una hija se pueden editar las ofertas de los otros
  // proveedores de la madre, y esas pertenecen a otras hijas.
  if (orden.parent_orden_id && oferta.proveedor_id && orden.proveedor_id && oferta.proveedor_id !== orden.proveedor_id) return null;
  const ofBase = orden.parent_orden_id
    ? recortarOfertaAHija(oferta, orden.items.map((it) => it.sku))
    : oferta;
  if (orden.parent_orden_id) {
    const faltan = skusSinCotizar(orden.items, ofBase.items);
    if (faltan.length) {
      const nombres = faltan.map((sku) => orden.items.find((it) => it.sku === sku)?.nombre ?? sku);
      throw new Error(`La oferta ya no cotiza ${nombres.join(', ')}: la sub-OC ${orden.codigo} no se re-sincronizó.`);
    }
  }
  // Se conserva la finalidad/área/comprar que puso el solicitante (por SKU), igual
  // que al crear la OC. Solo entran los ítems a comprar con precio > 0.
  const origBySku = new Map(orden.items.map((it) => [it.sku, it]));
  const itemsConContexto = ofBase.items
    .map((of) => {
      const orig = origBySku.get(of.sku);
      const it = orig
        ? { ...of, finalidad: of.finalidad ?? orig.finalidad, area: of.area ?? orig.area, comprar: of.comprar ?? orig.comprar }
        : of;
      // Cotizada solo en divisa: el renglón no trae precio BCV; la sub-OC compra al precio en $.
      return (Number(it.precio) || 0) > 0 ? it : { ...it, precio: precioRenglon(it) };
    })
    .filter((it) => it.comprar !== false && (Number(it.precio) || 0) > 0);
  if (!itemsConContexto.length) return null;
  const efectivoOf = ofBase.precio_efectivo != null ? Number(ofBase.precio_efectivo) : null;
  const descObt = ofBase.descuento != null ? Math.max(0, Math.round(Number(ofBase.descuento) * 100) / 100) : 0;
  const ivaOf = ofBase.iva != null ? Math.max(0, Math.round(Number(ofBase.iva) * 100) / 100) : 0;
  const igtfOf = ofBase.igtf != null ? Math.max(0, Math.round(Number(ofBase.igtf) * 100) / 100) : 0;
  const repEf = reprecioPorEfectivo(itemsConContexto, efectivoOf);
  const subtotalOc = repEf ? repEf.total : Math.round((Number(ofBase.precio_total) || 0) * 100) / 100;
  const ivaIncluidoOf = !!ofBase.iva_incluido;
  const ajusteOf = Math.round((Number(ofBase.ajuste) || 0) * 100) / 100;
  const totalOc = totalDesdePartes({ subtotal: subtotalOc, descuento: descObt, iva: ivaOf, igtf: igtfOf, iva_incluido: ivaIncluidoOf, ajuste: ajusteOf });
  const patch: Record<string, unknown> = {
    items: repEf ? repEf.items : itemsConContexto,
    total: totalOc,
    descuento_obtenido: descObt || null,
    iva: ivaOf || null,
    igtf: igtfOf || null,
    iva_incluido: ivaIncluidoOf,
    ajuste: ajusteOf || null,
    ajuste_motivo: ajusteOf ? (ofBase.ajuste_motivo ?? null) : null,
    oferta_precio_efectivo: efectivoOf,
    oferta_precio_bcv: repEf ? repEf.bcv : null,
    ...(oferta.condiciones_pago !== undefined && orden.estado === 'oc_creada' ? { condiciones_pago: oferta.condiciones_pago } : {}),
    ...(oferta.detalle !== undefined ? { oferta_detalle: oferta.detalle } : {}),
  };
  if (actorEmail) {
    patch.historial = appendHistorial(orden, 'oc_editada', actorEmail, {
      motivo: 'Sincronización de IVA y total desde la cotización',
      iva: ivaOf,
      total: totalOc,
    });
  }
  const { data, error } = await supabase.from(TABLE).update(patch).eq('id', orden.id).select('*').single();
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  return data as Orden;
}

/**
 * Sincroniza el IVA, IGTF y total de una OC directamente con su oferta aceptada.
 * Sirve para subsanar desfaces donde la oferta tiene IVA cargado pero la OC arrastra $0 de IVA.
 */
export async function sincronizarOrdenConOfertaAceptada(ordenId: string, actorEmail: string): Promise<Orden> {
  const { data: orden, error: ordErr } = await supabase.from(TABLE).select('*').eq('id', ordenId).single();
  if (ordErr || !orden) throw ordErr ?? new Error('Orden no encontrada');
  const o = orden as Orden;
  if (!o.proveedor_id) throw new Error('La orden no tiene proveedor asignado');

  const ids = Array.from(new Set([o.parent_orden_id, o.id].filter(Boolean))) as string[];
  const { data: ofertas, error: ofErr } = await supabase
    .from('ofertas_proveedor')
    .select('*')
    .in('orden_id', ids)
    .eq('proveedor_id', o.proveedor_id)
    .order('registrada_en', { ascending: false });

  if (ofErr) throw ofErr;
  const aceptada = (ofertas ?? []).find((x) => x.estado === 'aceptada') ?? ofertas?.[0];
  if (!aceptada) throw new Error('No se encontró la cotización del proveedor para esta orden.');

  const res = await resincronizarOcDesdeOferta(o, {
    proveedor_id: aceptada.proveedor_id,
    items: aceptada.items ?? [],
    precio_total: Number(aceptada.precio_total) || 0,
    precio_efectivo: aceptada.precio_efectivo != null ? Number(aceptada.precio_efectivo) : null,
    descuento: aceptada.descuento != null ? Number(aceptada.descuento) : null,
    iva: aceptada.iva != null ? Number(aceptada.iva) : null,
    igtf: aceptada.igtf != null ? Number(aceptada.igtf) : null,
    iva_incluido: !!aceptada.iva_incluido,
    ajuste: aceptada.ajuste != null ? Number(aceptada.ajuste) : null,
    ajuste_motivo: aceptada.ajuste_motivo ?? null,
  }, actorEmail);

  if (!res) throw new Error('No se pudo sincronizar la orden desde la oferta.');
  return res;
}

/**
 * Elige la oferta ganadora sobre una OP ya APROBADA → crea la Orden de Compra
 * (estado `oc_creada`, "sin confirmar"). Casa el proveedor, hereda items/total
 * de la oferta, genera el código OC y deja registro en el historial.
 * (Mantiene el nombre `aprobarOrdenConOferta` por compatibilidad con la UI.)
 */
export async function aprobarOrdenConOferta(
  o: Orden,
  ofertaProveedorId: string,
  ofertaItems: ItemOrden[],
  ofertaPrecioTotal: number,
  scoreCalculado: number | null,
  actorEmail: string,
  /** Observación del analista: por qué elige esta oferta (la ven Gerente y Tesorería). */
  motivo?: string | null,
  /** Adjuntos (imágenes/PDF) de esa observación, en el bucket de ofertas. */
  motivoAdjuntos?: { path: string; filename: string }[] | null,
  /** Modalidad de pago seleccionada por el analista: 'usd' = pagar en $ (divisa), 'bs' = pagar en Bs al cambio (tasa BCV). */
  modalidadPago?: 'usd' | 'bs' | null,
  /** ID específico de la oferta elegida (evita búsquedas ciegas). */
  ofertaId?: string | null,
): Promise<Orden> {
  if (!['aprobada', 'desistida_proveedor'].includes(o.estado))
    throw new Error('Solo se crea la OC sobre órdenes de pedido aprobadas');
  // Las SOLICITUDES DE SERVICIO conservan su propio correlativo (SV-AAAA-NNNN):
  // no se les genera código de Orden de Compra (no son OC, son SS).
  const ocCodigo = o.clase === 'servicio' ? (o.oc_codigo ?? null) : (o.oc_codigo ?? (await nextOcCodigo()));
  const nowIso = new Date().toISOString();
  // Copiamos las condiciones de pago de la oferta elegida a la orden.
  // OJO: `ofertaProveedorId` es el id del PROVEEDOR (se guarda en proveedor_id),
  // no el id de la oferta; por eso la oferta se busca por orden + proveedor.
  // En una sub-OC (hija) las ofertas viven en la orden MADRE.
  const esHija = !!o.parent_orden_id;
  const idsOrden = Array.from(new Set([o.parent_orden_id, o.id].filter(Boolean))) as string[];
  const ofQuery = supabase
    .from('ofertas_proveedor').select('condiciones_pago, detalle, precio_efectivo, descuento, iva, igtf, iva_incluido, ajuste, ajuste_motivo');
  const { data: ofRow } = ofertaId
    ? await ofQuery.eq('id', ofertaId).maybeSingle()
    : await ofQuery.in('orden_id', idsOrden).eq('proveedor_id', ofertaProveedorId).order('registrada_en', { ascending: false }).limit(1).maybeSingle();
  // La oferta manda en precio/cantidad, pero la FINALIDAD y el ÁREA (y el flag
  // comprar) los puso el solicitante en la OP: los conservamos por SKU para que
  // no se pierdan al crear la OC.
  // Oferta cotizada SOLO en USD efectivo (sin precio en Bs/BCV): el precio en
  // divisa pasa a ser el precio nominal del renglón, así una oferta 100% en
  // dólares puede generar OC (el motor de precios/inventario opera sobre `precio`).
  const soloUsd = ofertaItems.length > 0
    && ofertaItems.every((it) => (Number(it.precio) || 0) <= 0)
    && ofertaItems.some((it) => (Number(it.precio_usd) || 0) > 0);
  const itemsBase = soloUsd
    ? ofertaItems.map((it) => ((Number(it.precio_usd) || 0) > 0 ? { ...it, precio: Number(it.precio_usd) } : it))
    : ofertaItems;
  const totalBase = soloUsd
    ? Math.round(itemsBase.reduce((s, i) => s + (Number(i.cantidad) || 0) * (Number(i.precio) || 0), 0) * 100) / 100
    : ofertaPrecioTotal;
  // Hija: la oferta cotiza TODOS los ítems de la madre, pero esta sub-OC compra solo una
  // parte → se recorta y se prorratean impuestos/descuento/efectivo. Sin este recorte la
  // hija heredaba los 4 ítems y el total completo de la oferta (caso SP-2026-0116-1).
  // Qué parte puede tomar: sus propios SKUs más los de la madre que ninguna otra hija VIVA
  // cubra (si se canceló una hermana, sus productos quedan libres y esta hija puede
  // absorberlos con esta oferta; nunca lo que otra hija ya compra).
  let itemsMadre: ItemOrden[] = [];
  let skusPermitidos = o.items.map((it) => it.sku);
  if (esHija) {
    const [madre, hermanas] = await Promise.all([getOrdenById(o.parent_orden_id!), listSubOcs(o.parent_orden_id!)]);
    itemsMadre = (madre?.items ?? []).filter((it) => it.comprar !== false);
    const cubiertos = new Set<string>();
    for (const h of hermanas) {
      if (h.id === o.id || ['cancelada', 'anulada'].includes(h.estado)) continue;
      for (const it of h.items ?? []) cubiertos.add(it.sku);
    }
    skusPermitidos = skusAbsorbiblesPorHija(skusPermitidos, itemsMadre.map((it) => it.sku), cubiertos);
  }
  const recorte = esHija
    ? recortarOfertaAHija(
        {
          items: itemsBase, precio_total: totalBase, precio_efectivo: ofRow?.precio_efectivo, descuento: ofRow?.descuento, iva: ofRow?.iva, igtf: ofRow?.igtf,
          iva_incluido: ofRow?.iva_incluido, ajuste: ofRow?.ajuste, ajuste_motivo: ofRow?.ajuste_motivo,
        },
        skusPermitidos,
      )
    : null;
  if (recorte) {
    const faltan = skusSinCotizar(o.items, recorte.items);
    if (faltan.length) {
      const nombres = faltan.map((sku) => o.items.find((it) => it.sku === sku)?.nombre ?? sku);
      throw new Error(`Esta oferta no cotiza ${nombres.length === 1 ? 'el producto' : 'los productos'} ${nombres.join(', ')} de esta sub-OC. Elegí otra oferta o cargá esos precios primero.`);
    }
  }
  const propios = new Set(o.items.map((it) => it.sku));
  const itemsHija = recorte ? recorte.items.filter((it) => propios.has(it.sku) || (Number(it.precio) || 0) > 0) : itemsBase;
  const subtotalBase = recorte ? recorte.precio_total : totalBase;
  const impuestosBase = recorte
    ? { precio_efectivo: recorte.precio_efectivo, descuento: recorte.descuento, iva: recorte.iva, igtf: recorte.igtf, iva_incluido: recorte.iva_incluido, ajuste: recorte.ajuste, ajuste_motivo: recorte.ajuste_motivo }
    : {
        precio_efectivo: ofRow?.precio_efectivo ?? null, descuento: ofRow?.descuento ?? null, iva: ofRow?.iva ?? null, igtf: ofRow?.igtf ?? null,
        iva_incluido: !!ofRow?.iva_incluido, ajuste: (ofRow?.ajuste as number | null) ?? null, ajuste_motivo: (ofRow?.ajuste_motivo as string | null) ?? null,
      };
  const origBySku = new Map([...itemsMadre, ...o.items].map((it) => [it.sku, it]));
  const itemsConContexto = itemsHija.map((of) => {
    const orig = origBySku.get(of.sku);
    return orig
      ? { ...of, finalidad: of.finalidad ?? orig.finalidad, area: of.area ?? orig.area, comprar: of.comprar ?? orig.comprar }
      : of;
  });

  // Modalidad de pago elegida por el analista:
  // - 'usd' = se paga en $ efectivo/divisa → reprecio por efectivo (descuento) aplicado a ítems y total
  // - 'bs'  = se paga en Bs al cambio a tasa BCV → se conservan los precios cotizados en Bs/BCV
  const efectivoOf = soloUsd ? null : (impuestosBase.precio_efectivo != null ? Number(impuestosBase.precio_efectivo) : null);
  const pagaEnDivisa = modalidadPago != null
    ? modalidadPago === 'usd'
    : (soloUsd || (efectivoOf != null && efectivoOf > 0));

  const descObt = impuestosBase.descuento != null ? Math.max(0, Math.round(Number(impuestosBase.descuento) * 100) / 100) : 0;
  const ivaOf = impuestosBase.iva != null ? Math.max(0, Math.round(Number(impuestosBase.iva) * 100) / 100) : 0;
  const igtfOf = impuestosBase.igtf != null ? Math.max(0, Math.round(Number(impuestosBase.igtf) * 100) / 100) : 0;
  const ivaIncluidoOf = !!impuestosBase.iva_incluido;
  const ajusteOf = Math.round((Number(impuestosBase.ajuste) || 0) * 100) / 100;
  const ajusteMotivoOf = ajusteOf ? (impuestosBase.ajuste_motivo ?? null) : null;

  const aComprar = itemsConContexto.filter((it) => it.comprar !== false);
  const conPrecio = aComprar.filter((it) => (Number(it.precio) || 0) > 0);
  if (!conPrecio.length) {
    throw new Error('No se puede crear la OC: todos los productos están en $0. Cargá al menos un precio antes de aceptar la oferta.');
  }
  if (!esHija && conPrecio.length < aComprar.length) {
    await asignarProveedoresAOrden(o, [{
      proveedorId: ofertaProveedorId,
      items: conPrecio,
      condiciones_pago: (ofRow?.condiciones_pago as string | null) ?? null,
      oferta_detalle: (ofRow?.detalle as Orden['oferta_detalle']) ?? null,
      oferta_precio_efectivo: efectivoOf,
      descuento: descObt || null,
      iva: ivaOf || null,
      igtf: igtfOf || null,
      iva_incluido: ivaIncluidoOf,
      ajuste: ajusteOf || null,
      ajuste_motivo: ajusteMotivoOf,
      motivo: motivo?.trim() || null,
      motivoAdjuntos: (motivoAdjuntos && motivoAdjuntos.length) ? motivoAdjuntos : null,
    }], actorEmail);
    const { data: padre, error: padreErr } = await supabase.from(TABLE).select('*').eq('id', o.id).single();
    if (padreErr) throw padreErr;
    return padre as Orden;
  }

  // Si eligió pagar en $ (divisa), re-preciamos ítems al efectivo con descuento.
  // Si eligió pagar en Bs al cambio (tasa BCV), se mantienen los precios unitarios BCV originales.
  const repEf = pagaEnDivisa ? reprecioPorEfectivo(itemsConContexto, efectivoOf) : null;
  const itemsBaseOc = repEf ? repEf.items : itemsConContexto;
  const itemsParaOc = pagaEnDivisa ? itemsConPrecioUsdParaDivisa(itemsBaseOc).items : itemsBaseOc;
  const subtotalOc = repEf ? repEf.total : subtotalBase;
  // Total de la OC = (Σ ítems − descuento) + IVA (si no viene adentro) + IGTF + ajuste.
  const totalOc = totalDesdePartes({ subtotal: subtotalOc, descuento: descObt, iva: ivaOf, igtf: igtfOf, iva_incluido: ivaIncluidoOf, ajuste: ajusteOf });
  const patch = {
    estado: 'oc_creada' as EstadoOrden,
    proveedor_id: ofertaProveedorId,
    items: itemsParaOc,
    total: totalOc,
    // 04-11-2026 (SV-2026-0021): si la oferta se cotizó SOLO en $, el precio del renglón es en $;
    // una orden que venía en Bs pasa a $ (se paga igual en Bs al cambio si así se eligió).
    // Antes quedaba «Bs 26,23» siendo $26,23.
    ...(soloUsd && (o.moneda ?? '').toUpperCase() === 'BS' ? { moneda: 'USD' } : {}),
    total_divisa: efectivoOf != null ? Math.round((efectivoOf - descObt + ivaOf + igtfOf + ajusteOf) * 100) / 100 : null,
    modalidad_pago: modalidadPago ?? (pagaEnDivisa ? 'usd' : 'bs'),
    pago_en_divisa: pagaEnDivisa,
    descuento_obtenido: descObt || null,
    iva: ivaOf || null,
    igtf: igtfOf || null,
    iva_incluido: ivaIncluidoOf,
    ajuste: ajusteOf || null,
    ajuste_motivo: ajusteMotivoOf,
    oc_codigo: ocCodigo,
    condiciones_pago: (ofRow?.condiciones_pago as string | null) ?? null,
    oferta_detalle: (ofRow?.detalle as Orden['oferta_detalle']) ?? null,
    oferta_precio_efectivo: efectivoOf,
    oferta_precio_bcv: repEf ? repEf.bcv : (subtotalBase || null),
    oferta_motivo: motivo?.trim() || null,
    oferta_motivo_adjuntos: (motivoAdjuntos && motivoAdjuntos.length) ? motivoAdjuntos : null,
    oc_creada_por: actorEmail,
    oc_creada_en: nowIso,
    historial: appendHistorial(o, 'oc_creada', actorEmail, {
      proveedorId: ofertaProveedorId,
      precio: subtotalBase,
      score: scoreCalculado,
      oc_codigo: ocCodigo,
      modalidad_pago: modalidadPago ?? (pagaEnDivisa ? 'usd' : 'bs'),
      pago_en_divisa: pagaEnDivisa,
      total: totalOc,
    }),
  };
  const { data, error } = await supabase
    .from(TABLE)
    .update(patch)
    .eq('id', o.id)
    .select('*')
    .single();
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  return data as Orden;
}

/**
 * Permite al analista alternar la opción de pago de una OC entre pagar en $ (USD / Divisa)
 * y pagar en Bs al cambio (tasa BCV).
 */
export async function cambiarModalidadPagoOc(
  o: Orden,
  nuevaModalidad: 'usd' | 'bs',
  actorEmail: string,
): Promise<Orden> {
  if (!['oc_creada', 'confirmada_metodo'].includes(o.estado)) {
    throw new Error('Solo se puede cambiar la modalidad de pago mientras la OC no ha sido enviada a Tesorería.');
  }
  if (!o.proveedor_id) throw new Error('La orden no tiene proveedor asignado.');

  const { data: ofRow } = await supabase
    .from('ofertas_proveedor')
    .select('items, precio_total, precio_efectivo, descuento, iva, igtf, iva_incluido, ajuste, ajuste_motivo')
    .eq('orden_id', o.parent_orden_id ?? o.id)
    .eq('proveedor_id', o.proveedor_id)
    .order('registrada_en', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!ofRow) throw new Error('No se encontró la cotización del proveedor.');

  const itemsOriginales: ItemOrden[] = (ofRow.items as ItemOrden[]) ?? [];
  const mapOriginalPorSku = new Map(itemsOriginales.map((it) => [it.sku, it]));

  const efectivoOf = ofRow.precio_efectivo != null ? Number(ofRow.precio_efectivo) : null;
  const descObt = ofRow.descuento != null ? Number(ofRow.descuento) : 0;
  const ivaOf = ofRow.iva != null ? Number(ofRow.iva) : 0;
  const igtfOf = ofRow.igtf != null ? Number(ofRow.igtf) : 0;
  const ivaIncluidoOf = !!ofRow.iva_incluido;
  const ajusteOf = Number(ofRow.ajuste) || 0;

  let itemsActualizados: ItemOrden[] = [];
  if (nuevaModalidad === 'usd') {
    const conPreciosUsd = o.items.map((it) => {
      const orig = mapOriginalPorSku.get(it.sku);
      const usdUnit = orig?.precio_usd != null && Number(orig.precio_usd) > 0 ? Number(orig.precio_usd) : null;
      return usdUnit ? { ...it, precio: usdUnit } : it;
    });
    const repEf = reprecioPorEfectivo(conPreciosUsd, efectivoOf);
    itemsActualizados = itemsConPrecioUsdParaDivisa(repEf ? repEf.items : conPreciosUsd).items;
  } else {
    itemsActualizados = o.items.map((it) => {
      const orig = mapOriginalPorSku.get(it.sku);
      const bcvUnit = orig?.precio != null && Number(orig.precio) > 0 ? Number(orig.precio) : it.precio;
      return { ...it, precio: bcvUnit };
    });
  }

  const subtotal = Math.round(itemsActualizados.reduce((s, it) => s + (Number(it.cantidad) || 0) * (Number(it.precio) || 0), 0) * 100) / 100;
  const totalFinal = totalDesdePartes({
    subtotal,
    descuento: descObt,
    iva: ivaOf,
    igtf: igtfOf,
    iva_incluido: ivaIncluidoOf,
    ajuste: ajusteOf,
  });

  const patch = {
    modalidad_pago: nuevaModalidad,
    pago_en_divisa: nuevaModalidad === 'usd',
    items: itemsActualizados,
    total: totalFinal,
    historial: appendHistorial(o, 'modalidad_pago_cambiada', actorEmail, {
      modalidad_anterior: o.modalidad_pago ?? (o.pago_en_divisa ? 'usd' : 'bs'),
      modalidad_nueva: nuevaModalidad,
      total_anterior: o.total,
      total_nuevo: totalFinal,
    }),
  };

  const { data, error } = await supabase.from(TABLE).update(patch).eq('id', o.id).select('*').single();
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  return data as Orden;
}

/**
 * Sincroniza las órdenes existentes para que tengan asignada su modalidad_pago y pago_en_divisa.
 */
export async function sincronizarModalidadesPagoOrdenes(): Promise<{ actualizadas: number }> {
  try {
    const { data: ordenes, error } = await supabase
      .from(TABLE)
      .select('id, codigo, oc_codigo, total, oferta_precio_efectivo, oferta_precio_bcv, metodo_pago, pago_en_divisa, modalidad_pago, estado, items')
      .not('oc_codigo', 'is', null)
      .is('modalidad_pago', null);
    if (error || !ordenes || !ordenes.length) return { actualizadas: 0 };
    let count = 0;
    for (const ord of ordenes) {
      const ef = Number(ord.oferta_precio_efectivo) || 0;
      const bcv = Number(ord.oferta_precio_bcv) || 0;
      const tot = Number(ord.total) || 0;
      const items = (ord.items ?? []) as ItemOrden[];
      const tieneUsd = items.some((i) => (Number(i.precio_usd) || 0) > 0);
      const tieneBcv = items.some((i) => (Number(i.precio) || 0) > 0);
      let mod: 'usd' | 'bs' = 'usd';
      if (Array.isArray(ord.metodo_pago) && ord.metodo_pago.length) {
        const tieneBs = ord.metodo_pago.some((m: any) => m.moneda === 'Bs' || m.metodo === 'transferencia' || m.metodo === 'pago_movil');
        const tieneUsdMetodo = ord.metodo_pago.some((m: any) => m.moneda === 'USD' || m.metodo === 'divisas_efectivo' || m.metodo === 'zelle' || m.metodo === 'binance_usdt');
        if (tieneBs && !tieneUsdMetodo) mod = 'bs';
        else if (tieneUsdMetodo && !tieneBs) mod = 'usd';
        else mod = 'usd';
      } else if (ef > 0 && Math.abs(tot - ef) < 1) {
        mod = 'usd';
      } else if (bcv > 0 && Math.abs(tot - bcv) < 1) {
        mod = 'bs';
      } else if (tieneBcv && !tieneUsd) {
        mod = 'bs';
      } else if (tieneUsd && !tieneBcv) {
        mod = 'usd';
      } else if (ef > 0 && tot <= ef * 1.25) {
        mod = 'usd';
      } else {
        mod = tieneBcv ? 'bs' : 'usd';
      }
      await supabase.from(TABLE).update({
        modalidad_pago: mod,
        pago_en_divisa: mod === 'usd',
      }).eq('id', ord.id);
      count++;
    }
    return { actualizadas: count };
  } catch {
    return { actualizadas: 0 };
  }
}

/**
 * Sincroniza todas las órdenes finalizadas para que su modalidad de pago, condición y estado reflejen
 * exactamente lo ejecutado y pagado en Tesorería.
 */
export async function sincronizarOrdenesFinalizadas(): Promise<{ actualizadas: number }> {
  try {
    const { data: finalizadas, error } = await supabase
      .from(TABLE)
      .select('id, codigo, oc_codigo, total, oferta_precio_efectivo, oferta_precio_bcv, metodo_pago, pago_en_divisa, modalidad_pago, estado')
      .in('estado', ['finalizada', 'recibida', 'pagada']);
    if (error || !finalizadas || !finalizadas.length) return { actualizadas: 0 };
    let count = 0;
    for (const ord of finalizadas) {
      const ef = Number(ord.oferta_precio_efectivo) || 0;
      const bcv = Number(ord.oferta_precio_bcv) || 0;
      const tot = Number(ord.total) || 0;
      let mod: 'usd' | 'bs' = ord.modalidad_pago as 'usd' | 'bs' || 'usd';
      if (Array.isArray(ord.metodo_pago) && ord.metodo_pago.length) {
        const tieneBs = ord.metodo_pago.some((m: any) => m.moneda === 'Bs' || m.metodo === 'transferencia' || m.metodo === 'pago_movil');
        const tieneUsd = ord.metodo_pago.some((m: any) => m.moneda === 'USD' || m.metodo === 'divisas_efectivo' || m.metodo === 'zelle' || m.metodo === 'binance_usdt');
        if (tieneBs && !tieneUsd) mod = 'bs';
        else if (tieneUsd && !tieneBs) mod = 'usd';
      } else if (bcv > 0 && Math.abs(tot - bcv) < 1) {
        mod = 'bs';
      } else if (ef > 0 && Math.abs(tot - ef) < 1) {
        mod = 'usd';
      }
      if (ord.modalidad_pago !== mod || ord.pago_en_divisa !== (mod === 'usd')) {
        await supabase.from(TABLE).update({
          modalidad_pago: mod,
          pago_en_divisa: mod === 'usd',
        }).eq('id', ord.id);
        count++;
      }
    }
    return { actualizadas: count };
  } catch {
    return { actualizadas: 0 };
  }
}


/* ───────────── OC multi-proveedor (sub-OC por proveedor) ───────────── */

export interface AsignacionProveedor {
  proveedorId: string;
  items: ItemOrden[];                       // subconjunto de la OP, con el precio del proveedor
  condiciones_pago?: string | null;
  oferta_detalle?: Orden['oferta_detalle'];
  oferta_precio_efectivo?: number | null;
  /** Descuento obtenido (negociado) de esta sub-OC: reduce su total. */
  descuento?: number | null;
  /** IVA / IGTF (montos) de la oferta: se suman al total de la sub-OC. */
  iva?: number | null;
  igtf?: number | null;
  /** Los precios ya traen el IVA (no suma) y ajuste declarado (impuestosOc.ts). */
  iva_incluido?: boolean | null;
  ajuste?: number | null;
  ajuste_motivo?: string | null;
  /** Observación del analista (por qué eligió) + adjuntos (imágenes/PDF). */
  motivo?: string | null;
  motivoAdjuntos?: { path: string; filename: string }[] | null;
  modalidad_pago?: 'usd' | 'bs' | null;
  pago_en_divisa?: boolean | null;
}

/** OC hijas (sub-OC por proveedor) ya creadas para una OP. */
export async function listSubOcs(parentId: string): Promise<Orden[]> {
  const { data, error } = await supabase.from(TABLE).select('*').eq('parent_orden_id', parentId).order('created_at', { ascending: true });
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  return (data ?? []) as Orden[];
}

/**
 * Reparte una OP aprobada entre varios proveedores: por cada asignación crea una
 * OC HIJA (estado oc_creada, parent_orden_id = OP) con su subconjunto de ítems,
 * su total, condiciones y snapshot de la oferta. Cada hija corre el pipeline
 * normal (confirmar → método de pago → Tesorería → recepción) de forma
 * independiente, así el método de pago queda POR PROVEEDOR. Si todos los ítems a
 * comprar quedan cubiertos, la OP pasa a 'asignada' (umbrella); si queda algo sin
 * asignar, la OP sigue 'aprobada' para asignarlo después (asignación parcial).
 */
export async function asignarProveedoresAOrden(op: Orden, asignaciones: AsignacionProveedor[], actorEmail: string): Promise<Orden[]> {
  if (!['aprobada', 'asignada', 'desistida_proveedor'].includes(op.estado))
    throw new Error('Solo se asignan proveedores sobre una OP aprobada.');
  const validas = asignaciones.filter((a) => a.proveedorId && a.items.length);
  if (!validas.length) throw new Error('Asigná al menos un producto a un proveedor.');

  const nowIso = new Date().toISOString();
  const origBySku = new Map(op.items.map((it) => [it.sku, it]));
  const previas = await listSubOcs(op.id);
  let n = previas.length;
  const creadas: Orden[] = [];

  for (const a of validas) {
    n += 1;
    const itemsBase = a.items.map((of) => {
      const orig = origBySku.get(of.sku);
      return orig ? { ...of, finalidad: of.finalidad ?? orig.finalidad, area: of.area ?? orig.area, comprar: true } : { ...of, comprar: true };
    });
    const totalBase = itemsBase.reduce((s, i) => s + (Number(i.cantidad) || 0) * (Number(i.precio) || 0), 0);
    // Descuento por efectivo: reprecia la sub-OC al precio efectivo (si lo hay).
    const repEf = reprecioPorEfectivo(itemsBase, a.oferta_precio_efectivo);
    const items = repEf ? repEf.items : itemsBase;
    const subtotal = repEf ? repEf.total : totalBase;
    // Descuento obtenido (negociado) de esta sub-OC: reduce su total (factura).
    const descObt = a.descuento != null ? Math.max(0, Math.round(Number(a.descuento) * 100) / 100) : 0;
    // IVA / IGTF (montos) de la oferta: se suman al total de la sub-OC.
    const ivaA = a.iva != null ? Math.max(0, Math.round(Number(a.iva) * 100) / 100) : 0;
    const igtfA = a.igtf != null ? Math.max(0, Math.round(Number(a.igtf) * 100) / 100) : 0;
    const ivaIncluidoA = !!a.iva_incluido;
    const ajusteA = Math.round((Number(a.ajuste) || 0) * 100) / 100;
    const total = totalDesdePartes({ subtotal, descuento: descObt, iva: ivaA, igtf: igtfA, iva_incluido: ivaIncluidoA, ajuste: ajusteA });
    const ocCodigo = await nextOcCodigo();
    const tieneUsd = items.some((i) => (Number(i.precio_usd) || 0) > 0);
    const tieneBcv = items.some((i) => (Number(i.precio) || 0) > 0);
    const enDivisa = a.pago_en_divisa ?? (a.modalidad_pago === 'usd' ? true : (tieneUsd && !tieneBcv));
    const modPago: 'usd' | 'bs' = a.modalidad_pago ?? (enDivisa ? 'usd' : 'bs');
    const row = {
      codigo: `${op.codigo}-${n}`,
      parent_orden_id: op.id,
      // La hija hereda la nota de la madre (quien aprueba/paga la necesita en la sub-OC);
      // cada hija puede después editar la suya desde «Editar OC».
      notas: op.notas ?? null,
      oc_codigo: ocCodigo,
      proveedor_id: a.proveedorId,
      solicitante_email: op.solicitante_email,
      solicitante: op.solicitante ?? null,
      ci_solicitante: op.ci_solicitante ?? null,
      // La hija hereda TAMBIÉN a quien cargó la solicitud. Sin esto nacía sin
      // capturista y la tarjeta caía al siguiente dato disponible, así que una
      // sub-OC decía algo distinto de su madre sobre la misma solicitud
      // (SP-2026-0131-1 y -2 quedaron así).
      solicitante_persona: op.solicitante_persona ?? null,
      items,
      total,
      modalidad_pago: modPago,
      pago_en_divisa: enDivisa,
      total_divisa: enDivisa ? total : (a.oferta_precio_efectivo != null ? a.oferta_precio_efectivo : null),
      descuento_obtenido: descObt || null,
      iva: ivaA || null,
      igtf: igtfA || null,
      iva_incluido: ivaIncluidoA,
      ajuste: ajusteA || null,
      ajuste_motivo: ajusteA ? (a.ajuste_motivo ?? null) : null,
      estado: 'oc_creada' as EstadoOrden,
      // La sub-OC hereda la CLASE del padre: un servicio (SV) genera sub-órdenes de
      // servicio, no de producto. Sin esto tomaba el default 'producto' y el SV
      // aparecía en el kanban de OC en vez de en la pestaña de Servicios.
      clase: op.clase ?? 'producto',
      motivo: op.motivo ?? null,
      finalidad: op.finalidad ?? null,
      clasificacion: op.clasificacion ?? null,
      condiciones_pago: a.condiciones_pago ?? null,
      oferta_detalle: a.oferta_detalle ?? null,
      oferta_precio_efectivo: a.oferta_precio_efectivo ?? null,
      oferta_precio_bcv: repEf ? repEf.bcv : (totalBase || null),
      oferta_motivo: a.motivo ?? null,
      oferta_motivo_adjuntos: (a.motivoAdjuntos && a.motivoAdjuntos.length) ? a.motivoAdjuntos : null,
      oc_creada_por: actorEmail,
      oc_creada_en: nowIso,
      historial: [{ at: nowIso, evento: 'oc_creada', actor: actorEmail, oc_codigo: ocCodigo, proveedorId: a.proveedorId, precio: total, parent: op.codigo, modalidad_pago: modPago, pago_en_divisa: enDivisa }],
    };
    // Marca la oferta del proveedor como aceptada ANTES de crear la hija (sin descartar las
    // demás: pueden cubrir lo que falta). Se resuelve UNA oferta concreta (la última
    // pendiente de ese proveedor): si un proveedor tiene dos pendientes, aceptar ambas
    // chocaría con el índice único (orden, proveedor). Si falla, no se creó nada; si ya
    // estaba aceptada (reintento), no hay nada que marcar y se sigue.
    // Antes este error se ignoraba: el índice único viejo (una sola oferta aceptada por
    // orden) rechazaba al segundo proveedor y la oferta quedaba 'pendiente' en silencio.
    const { data: ofPend, error: ofSelErr } = await supabase.from('ofertas_proveedor').select('id')
      .eq('orden_id', op.id).eq('proveedor_id', a.proveedorId).eq('estado', 'pendiente')
      .order('registrada_en', { ascending: false }).limit(1).maybeSingle();
    if (ofSelErr) throw ofSelErr;
    if (ofPend?.id) {
      const { error: ofErr } = await supabase.from('ofertas_proveedor')
        .update({ estado: 'aceptada', decidida_por_email: actorEmail, decidida_en: nowIso })
        .eq('id', ofPend.id);
      if (ofErr) throw new Error(`No se pudo marcar aceptada la oferta del proveedor (no se creó la sub-OC): ${ofErr.message}`);
    }
    const { data, error } = await supabase.from(TABLE).insert(row).select('*').single();
    if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
    creadas.push(data as Orden);
  }

  // ¿Quedó cubierto todo lo "a comprar"? → OP 'asignada'; si no, sigue 'aprobada'.
  const cubiertos = new Set<string>();
  for (const h of [...previas, ...creadas]) for (const it of (h.items ?? [])) cubiertos.add(it.sku);
  const aComprar = op.items.filter((it) => it.comprar !== false).map((it) => it.sku);
  const completo = aComprar.length > 0 && aComprar.every((sku) => cubiertos.has(sku));

  const { error: upErr } = await supabase.from(TABLE)
    .update({ estado: (completo ? 'asignada' : 'aprobada') as EstadoOrden, historial: appendHistorial(op, 'proveedores_asignados', actorEmail, { proveedores: validas.length, completo }) })
    .eq('id', op.id);
  if (upErr) throw upErr;

  return creadas;
}

/**
 * Estado destino de una OC al confirmarla el gerente, según su condición de pago:
 *  · contra_entrega → 'por_recibir'   (recibe primero, luego paga lo recibido)
 *  · credito        → 'cuenta_abierta' (abonos hasta saldar)
 *  · contado/anticipado/null → 'confirmada_metodo' (flujo actual: indicar método → Tesorería paga)
 */
export function destinoPorCondicion(cond?: string | null): EstadoOrden {
  if (cond === 'contra_entrega') return 'por_recibir';
  if (cond === 'credito') return 'cuenta_abierta';
  return 'confirmada_metodo';
}

/**
 * Aprueba/confirma EN LOTE varias OCs creadas (checklist). Cada OC pasa de
 * `oc_creada` al estado que corresponde a su condición de pago (ver
 * `destinoPorCondicion`): anticipado→Tesorería, contra_entrega→recepción,
 * crédito→cuenta abierta. Un lote con condiciones mixtas reparte cada orden.
 */
export async function aprobarOcsEnLote(
  ordenes: Orden[],
  actorEmail: string,
  almacenDestino?: string | null,
): Promise<number> {
  await assertAdmin('confirmar las órdenes de compra');
  const elegibles = ordenes.filter((o) => o.estado === 'oc_creada');
  if (!elegibles.length) throw new Error('No hay órdenes de compra por confirmar.');
  const destino = almacenDestino?.trim() || null;
  const nowIso = new Date().toISOString();
  for (const o of elegibles) {
    const nuevoEstado = destinoPorCondicion(o.condiciones_pago);
    const ofertaDetalleConfirmada = nuevoEstado === 'cuenta_abierta' && o.oferta_detalle?.credito
      ? sellarVencimientoAlConfirmar(o.oferta_detalle, nowIso)
      : undefined;
    const patch = {
      estado: nuevoEstado,
      oc_aprobada_por: actorEmail,
      oc_aprobada_en: nowIso,
      // Si se indicó destino, lo guardamos; si no, conservamos el que ya tuviera la orden.
      ...(destino ? { almacen_destino: destino } : {}),
      ...(ofertaDetalleConfirmada !== undefined ? { oferta_detalle: ofertaDetalleConfirmada } : {}),
      historial: appendHistorial(o, `confirmada_${nuevoEstado}`, actorEmail, { oc_codigo: o.oc_codigo, almacen_destino: destino, condicion: o.condiciones_pago }),
    };
    const { error } = await supabase.from(TABLE).update(patch).eq('id', o.id);
    if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  }
  return elegibles.length;
}

/**
 * Actualiza los términos de vencimiento / recepción de una orden a crédito (`oferta_detalle.credito`),
 * incluso cuando ya está en `cuenta_abierta`, sin reabrir la confirmación del Gerente.
 */
export async function actualizarCondicionCreditoOrden(
  o: Orden,
  credito: CreditoDetalle | null,
  actorEmail: string,
): Promise<Orden> {
  const baseFecha = o.oc_aprobada_en ?? o.oc_creada_en ?? o.created_at ?? new Date().toISOString();
  const crNorm = normalizarCreditoDetalle(credito, baseFecha);
  const nuevoDetalle: OfertaDetalle | null = crNorm
    ? { ...(o.oferta_detalle ?? {}), credito: crNorm }
    : (() => {
        if (!o.oferta_detalle) return null;
        const { credito: _c, ...rest } = o.oferta_detalle;
        void _c;
        return Object.keys(rest).length ? rest : null;
      })();
  const patch = {
    oferta_detalle: nuevoDetalle,
    historial: appendHistorial(o, 'oc_editada', actorEmail, {
      motivo: crNorm
        ? `Condición de crédito: ${crNorm.fecha_vencimiento ? `Fecha vigente hasta ${crNorm.fecha_vencimiento}` : ''}${crNorm.primero_recibe ? ' · Primero recibe y luego paga' : ''}${crNorm.dias ? ` · Plazo ${crNorm.dias} día(s)` : ''}`
        : 'Condición de crédito limpiada',
    }),
  };
  const { data, error } = await supabase.from(TABLE).update(patch).eq('id', o.id).select('*').single();
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  return data as Orden;
}

/**
 * Indica el método de pago de una OC confirmada (multipago) y la ENVÍA A PAGAR:
 * `confirmada_metodo` → `oc_aprobada` (Confirmada pagar). Aparece en Tesorería.
 */
/** Catálogo de métodos de pago. `sinComprobante` = no exige comprobante (efectivo). */
export const METODOS_PAGO: { value: string; label: string; sinComprobante?: boolean }[] = [
  { value: 'divisas_efectivo', label: 'Divisas en efectivo', sinComprobante: true },
  { value: 'efectivo_bs', label: 'Efectivo (Bs)', sinComprobante: true },
  { value: 'transferencia', label: 'Transferencia' },
  { value: 'pago_movil', label: 'Pago móvil' },
  { value: 'binance_usdt', label: 'Binance / USDT' },
  { value: 'zelle', label: 'Zelle' },
  { value: 'otro', label: 'Otro' },
];
export function labelMetodoPago(v?: string | null): string {
  return METODOS_PAGO.find((m) => m.value === v)?.label ?? (v ?? '—');
}
/** true si TODAS las patas son en efectivo (no requieren comprobante). */
export function pagoSinComprobante(metodos?: PagoMetodo[] | null): boolean {
  const list = metodos ?? [];
  if (!list.length) return false;
  return list.every((m) => METODOS_PAGO.find((x) => x.value === m.metodo)?.sinComprobante);
}

export async function indicarMetodoPago(
  o: Orden,
  metodos: PagoMetodo[],
  actorEmail: string,
  soporte?: {
    comprobanteTipo: 'nota_entrega' | 'factura';
    retencionModo?: 'se_paga_despues' | 'completo_reembolso' | null;
    numeroAdministracion?: string | null;
    /** Flujo nuevo (30-10-2026): ¿se retiene antes o después de pagar? Sin valor = flujo viejo, no se guarda. */
    retencionMomento?: RetencionMomento | null;
    /** Retenciones por tipo (03-11-2026): IVA / IGTF / ISLR / ISAE. Solo con Factura. */
    retenciones?: RetencionOc[] | null;
    /** Quién entrega una vez pagada (04-11-2026): delivery, carga pesada o el proveedor. */
    entregaModalidad?: EntregaModalidad | null;
  },
  qr?: File | null,
  descuentoPago?: number | null,
): Promise<Orden> {
  // Flujo normal: confirmada_metodo → oc_aprobada. Contra entrega: tras recibir
  // (recibida) se indica el método para pagar SOLO lo recibido → oc_aprobada.
  const esContraEntregaRecibida = o.estado === 'recibida' && o.condiciones_pago === 'contra_entrega';
  if (o.estado !== 'confirmada_metodo' && !esContraEntregaRecibida)
    throw new Error('La OC debe estar en "Confirmada (indicar método de pago)".');
  const errIslr = errorIslrObligatorio(o, {
    factura: soporte?.comprobanteTipo === 'factura',
    momento: soporte?.retencionMomento,
    montoIslr: soporte?.retenciones?.find((r) => r.tipo === 'ISLR')?.monto,
  });
  if (errIslr) throw new Error(errIslr);
  // El monto lo define Tesorería al pagar; acá solo se registran método(s), moneda(s)
  // y los datos del proveedor para pagarle (pago móvil / transferencia / zelle / binance).
  const limpios = (metodos ?? [])
    .map((m) => ({
      metodo: m.metodo,
      moneda: m.moneda,
      monto: Math.round((Number(m.monto) || 0) * 100) / 100,
      ...(m.datos && Object.keys(m.datos).length ? { datos: m.datos } : {}),
    }))
    .filter((m) => m.metodo && m.moneda);
  if (!limpios.length) throw new Error('Indicá al menos un método de pago.');
  // Soporte: Nota de entrega → directo a Tesorería (como hoy). Factura → además
  // entra a Retenciones (se marca el tipo y el modo de retención). En ambos casos
  // la OC queda "Confirmada pagar" (oc_aprobada) para que Tesorería pague.
  const comprobanteTipo = soporte?.comprobanteTipo ?? null;
  const retencionModo = comprobanteTipo === 'factura' ? (soporte?.retencionModo ?? null) : null;
  // Imagen / QR de pago (opcional): ej. el QR de Binance para pagar en cripto. Se sube
  // al bucket de la OC y Tesorería lo ve al pagar (escanea y paga). Debe ser imagen.
  let qrPath: string | null = null;
  let qrNombre: string | null = null;
  if (qr) {
    if (qr.type && !qr.type.startsWith('image/')) throw new Error('El QR / comprobante de pago debe ser una imagen.');
    if (qr.size > 10 * 1024 * 1024) throw new Error('La imagen supera los 10 MB.');
    qrPath = await subirAdjuntoOc(o.id, qr, 'qr');
    qrNombre = qr.name;
  }
  // Descuento indicado en el pago (opcional): reduce el monto a pagar en Tesorería (no el total OC).
  const descPago = Math.max(0, Math.round((Number(descuentoPago) || 0) * 100) / 100);
  const tieneBsMetodo = limpios.some((m) => m.moneda === 'Bs' || m.metodo === 'transferencia' || m.metodo === 'pago_movil');
  const tieneUsdMetodo = limpios.some((m) => m.moneda === 'USD' || m.metodo === 'divisas_efectivo' || m.metodo === 'zelle' || m.metodo === 'binance_usdt');
  const modDesdeMetodo: 'usd' | 'bs' | undefined = tieneBsMetodo && !tieneUsdMetodo ? 'bs' : tieneUsdMetodo && !tieneBsMetodo ? 'usd' : undefined;
  const itemsUsd = modDesdeMetodo === 'usd' ? itemsConPrecioUsdParaDivisa(o.items) : null;
  // Momento de la retención (flujo nuevo): 'antes' → primero Retenciones; 'despues' → Tesorería.
  const retMomento = patchRetencionMomento(o, soporte?.retencionMomento);
  const patch = {
    estado: 'oc_aprobada' as EstadoOrden,
    ...retMomento,
    metodo_pago: limpios,
    metodo_pago_por: actorEmail,
    metodo_pago_en: new Date().toISOString(),
    ...(modDesdeMetodo ? { modalidad_pago: modDesdeMetodo, pago_en_divisa: modDesdeMetodo === 'usd', total_divisa: modDesdeMetodo === 'usd' ? (o.total_divisa ?? o.total) : null } : {}),
    ...(itemsUsd?.actualizado ? { items: itemsUsd.items } : {}),
    comprobante_tipo: comprobanteTipo,
    retencion_modo: retencionModo,
    retenciones: comprobanteTipo === 'factura' && soporte?.retenciones?.length ? soporte.retenciones : null,
    pago_qr_path: qrPath,
    pago_qr_nombre: qrNombre,
    descuento_pago: descPago > 0 ? descPago : null,
    // Número de administración del proveedor (14-10-2026): lo ven Tesorería y Retenciones.
    numero_administracion: soporte?.numeroAdministracion?.trim() || null,
    ...(soporte?.entregaModalidad ? { entrega_modalidad: soporte.entregaModalidad } : {}),
    historial: appendHistorial(o, 'metodo_pago', actorEmail, { metodos: limpios, comprobante: comprobanteTipo, retencion_modo: retencionModo, qr: !!qrPath, ...(descPago > 0 ? { descuento_pago: descPago } : {}), ...(soporte?.numeroAdministracion?.trim() ? { numero_administracion: soporte.numeroAdministracion.trim() } : {}), ...(modDesdeMetodo ? { modalidad_pago: modDesdeMetodo } : {}), ...(retMomento.retencion_momento ? { retencion_momento: retMomento.retencion_momento } : {}), ...(comprobanteTipo === 'factura' && soporte?.retenciones?.length ? { retenciones: soporte.retenciones } : {}) }),
  };
  const { data, error } = await supabase.from(TABLE).update(patch).eq('id', o.id).select('*').single();
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));

  // Guardar/actualizar los datos de pago del proveedor para reutilizarlos en próximas compras.
  if (o.proveedor_id) {
    for (const m of limpios) {
      if (requiereDatos(m.metodo) && 'datos' in m && m.datos) {
        try { await guardarDatosPago(o.proveedor_id, m.metodo, m.datos as DatosPago, actorEmail); } catch { /* no bloquea el flujo */ }
      }
    }
  }
  return data as Orden;
}

/**
 * Corrige el método de pago (y los datos del beneficiario) de una OC que YA está en
 * "Confirmada pagar" y todavía no se pagó. No mueve la OC de estado: sigue en la cola
 * de Tesorería, solo cambia CÓMO se le paga al proveedor. Se usa cuando el método se
 * indicó mal, cambió el banco/teléfono/cuenta, o el proveedor pidió cobrar por otra vía.
 * Los datos corregidos también se guardan en la ficha del proveedor para próximas compras.
 */
export async function corregirMetodoPago(
  o: Orden,
  metodos: PagoMetodo[],
  actorEmail: string,
  /** Número de administración del proveedor (14-10-2026). undefined = no se tocó. */
  numeroAdministracion?: string | null,
  /** Quién entrega (04-11-2026). undefined = no se tocó. */
  entregaModalidad?: EntregaModalidad | null,
): Promise<Orden> {
  const impedimento = motivoNoCorregible(o);
  if (impedimento) throw new Error(impedimento);
  const limpios = (metodos ?? [])
    .map((m) => ({
      metodo: m.metodo,
      moneda: m.moneda,
      monto: Math.round((Number(m.monto) || 0) * 100) / 100,
      ...(m.datos && Object.keys(m.datos).length ? { datos: m.datos } : {}),
    }))
    .filter((m) => m.metodo && m.moneda);
  if (!limpios.length) throw new Error('Indicá al menos un método de pago.');
  const tieneBsMetodo = limpios.some((m) => m.moneda === 'Bs' || m.metodo === 'transferencia' || m.metodo === 'pago_movil');
  const tieneUsdMetodo = limpios.some((m) => m.moneda === 'USD' || m.metodo === 'divisas_efectivo' || m.metodo === 'zelle' || m.metodo === 'binance_usdt');
  const modDesdeMetodo: 'usd' | 'bs' | undefined = tieneBsMetodo && !tieneUsdMetodo ? 'bs' : tieneUsdMetodo && !tieneBsMetodo ? 'usd' : undefined;
  const itemsUsd = modDesdeMetodo === 'usd' ? itemsConPrecioUsdParaDivisa(o.items) : null;
  const patch = {
    metodo_pago: limpios,
    metodo_pago_por: actorEmail,
    metodo_pago_en: new Date().toISOString(),
    ...(modDesdeMetodo ? { modalidad_pago: modDesdeMetodo, pago_en_divisa: modDesdeMetodo === 'usd', total_divisa: modDesdeMetodo === 'usd' ? (o.total_divisa ?? o.total) : null } : {}),
    ...(itemsUsd?.actualizado ? { items: itemsUsd.items } : {}),
    ...(numeroAdministracion !== undefined ? { numero_administracion: numeroAdministracion?.trim() || null } : {}),
    ...(entregaModalidad ? { entrega_modalidad: entregaModalidad } : {}),
    historial: appendHistorial(o, 'metodo_pago_corregido', actorEmail, {
      ...(entregaModalidad && entregaModalidad !== (o.entrega_modalidad ?? null) ? { entrega_antes: o.entrega_modalidad ?? null, entrega_despues: entregaModalidad } : {}),
      antes: o.metodo_pago ?? null,
      despues: limpios,
      ...(numeroAdministracion !== undefined ? { numero_administracion: numeroAdministracion?.trim() || null } : {}),
      ...(modDesdeMetodo ? { modalidad_pago: modDesdeMetodo } : {}),
    }),
  };
  const { data, error } = await supabase.from(TABLE).update(patch).eq('id', o.id).select('*').single();
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));

  // Los datos corregidos quedan en la ficha del proveedor (se reusan en próximas compras).
  if (o.proveedor_id) {
    for (const m of limpios) {
      if (requiereDatos(m.metodo) && 'datos' in m && m.datos) {
        try { await guardarDatosPago(o.proveedor_id, m.metodo, m.datos as DatosPago, actorEmail); } catch { /* no bloquea el flujo */ }
      }
    }
  }
  return data as Orden;
}

export async function rechazarOrden(
  o: Orden,
  actorEmail: string,
  motivo: string
): Promise<Orden> {
  if (o.estado !== 'pendiente') throw new Error('Solo se rechazan órdenes pendientes');
  if (!motivo.trim()) throw new Error('Debes indicar un motivo');
  const patch = {
    estado: 'rechazada' as EstadoOrden,
    rechazada_por: actorEmail,
    rechazada_en: new Date().toISOString(),
    motivo_rechazo: motivo,
    historial: appendHistorial(o, 'rechazada', actorEmail, { motivo }),
  };
  const { data, error } = await supabase
    .from(TABLE)
    .update(patch)
    .eq('id', o.id)
    .select('*')
    .single();
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  return data as Orden;
}

/**
 * Genera el siguiente código OC-YYYY-#### tomando el MÁXIMO correlativo ya emitido
 * del año + 1. Antes contaba códigos únicos (size + 1), lo que se atascaba si había
 * huecos o códigos repetidos (el conteo quedaba por debajo del máximo y reusaba el
 * mismo número). Con el máximo siempre incrementa, aunque falten números.
 */
export async function nextOcCodigo(): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `OC-${year}-`;
  const { data, error } = await supabase
    .from(TABLE)
    .select('oc_codigo')
    .like('oc_codigo', `${prefix}%`);
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  let max = 0;
  for (const r of data ?? []) {
    const m = /-(\d+)$/.exec(String(r.oc_codigo ?? ''));
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  const seq = String(max + 1).padStart(4, '0');
  return `${prefix}${seq}`;
}

/** Lista las OPs aprobadas de un proveedor (excluyendo opcionalmente una específica). */
export async function listAprobadasDeProveedor(proveedorId: string, exceptOrdenId?: string): Promise<Orden[]> {
  let q = supabase
    .from(TABLE)
    .select('*')
    .eq('estado', 'aprobada')
    .eq('proveedor_id', proveedorId);
  if (exceptOrdenId) q = q.neq('id', exceptOrdenId);
  const { data, error } = await q.order('created_at', { ascending: true });
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  return (data ?? []) as Orden[];
}

/**
 * Emite UNA orden de compra consolidando varias OPs aprobadas del mismo proveedor.
 * Todas reciben el mismo oc_codigo y pasan a estado 'oc_emitida'.
 */
export async function emitirOrdenCompraGrupo(
  ordenes: Orden[],
  actorEmail: string,
  documentos: string[] = [],
): Promise<{ ocCodigo: string; cantidad: number }> {
  if (!ordenes.length) throw new Error('No hay órdenes para emitir');
  const proveedorId = ordenes[0].proveedor_id;
  if (!proveedorId) throw new Error('La orden no tiene proveedor adjudicado');
  for (const o of ordenes) {
    if (o.estado !== 'aprobada')
      throw new Error(`La orden ${o.codigo} no está aprobada (estado: ${o.estado})`);
    if (o.proveedor_id !== proveedorId)
      throw new Error(`Las órdenes deben tener el mismo proveedor`);
  }

  const ocCodigo = await nextOcCodigo();
  const nowIso = new Date().toISOString();

  // Actualizar cada orden individualmente para preservar su historial.
  for (const o of ordenes) {
    const patch = {
      estado: 'oc_emitida' as EstadoOrden,
      oc_codigo: ocCodigo,
      oc_emitida_por: actorEmail,
      oc_emitida_en: nowIso,
      historial: appendHistorial(o, 'oc_emitida', actorEmail, {
        oc_codigo: ocCodigo,
        consolidada_con: ordenes.filter((x) => x.id !== o.id).map((x) => x.codigo),
        ...(documentos.length ? { documentos } : {}),
      }),
    };
    const { error } = await supabase.from(TABLE).update(patch).eq('id', o.id);
    if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  }

  return { ocCodigo, cantidad: ordenes.length };
}

/**
 * Emite la orden de compra formal a partir de una orden aprobada.
 * Genera un código OC-YYYY-#### único, cambia estado a 'oc_emitida' y
 * registra timestamp + actor.
 */
export async function emitirOrdenCompra(o: Orden, actorEmail: string): Promise<Orden> {
  if (o.estado !== 'aprobada') throw new Error('Solo se emite OC sobre órdenes aprobadas');
  if (!o.proveedor_id) throw new Error('La orden no tiene proveedor adjudicado');
  const ocCodigo = o.oc_codigo ?? (await nextOcCodigo());
  const patch = {
    estado: 'oc_emitida' as EstadoOrden,
    oc_codigo: ocCodigo,
    oc_emitida_por: actorEmail,
    oc_emitida_en: new Date().toISOString(),
    historial: appendHistorial(o, 'oc_emitida', actorEmail, { oc_codigo: ocCodigo }),
  };
  const { data, error } = await supabase
    .from(TABLE)
    .update(patch)
    .eq('id', o.id)
    .select('*')
    .single();
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  return data as Orden;
}

/* ───────── Pago de la OC desde Tesorería (oc_aprobada → pagada) ───────── */

async function subirAdjuntoOc(ordenId: string, file: File, tipo: 'factura' | 'retencion' | 'qr' | 'pago'): Promise<string> {
  const safe = file.name.replace(/[^\w.\-]+/g, '_');
  const path = `${ordenId}/${tipo}-${safe}`;
  const { error } = await supabase.storage.from(BUCKET_OC).upload(path, file, {
    upsert: true, contentType: file.type || 'application/pdf',
  });
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  return path;
}

export async function urlAdjuntoOc(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from(BUCKET_OC).createSignedUrl(path, 60 * 10);
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  return data.signedUrl;
}

/**
 * El comprobante que adjuntó TESORERÍA al pagar la OC (21-10-2026). No se lee de
 * `factura_path` porque al finalizar o al «Reemplazar factura / nota» el analista lo pisa:
 * se busca en el historial y, si no está (OC viejas), en la carpeta de la OC.
 */
export async function comprobantePagoTesoreria(o: Orden): Promise<RefAdjunto | null> {
  const desdeHistorial = elegirComprobanteTesoreria(o);
  if (desdeHistorial) return desdeHistorial;
  const { data, error } = await supabase.storage.from(BUCKET_OC).list(o.id, { limit: 100 });
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  return elegirComprobanteTesoreria(o, (data ?? []).map((f) => ({ name: f.name, created_at: f.created_at })));
}

/** Descarga un adjunto de la OC con su nombre original (lo pide el usuario con un clic). */
export async function descargarAdjuntoOc(path: string, nombre: string): Promise<void> {
  const { data, error } = await supabase.storage.from(BUCKET_OC).createSignedUrl(path, 60 * 10, { download: nombre });
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  const a = document.createElement('a');
  a.href = data.signedUrl;
  a.download = nombre;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/**
 * Adjunta (o reemplaza) la FACTURA o la NOTA DE ENTREGA de una OC (típicamente ya
 * finalizada) y la marca con su tipo de comprobante. Al guardarla, la OC entra a
 * Retenciones. Acepta PDF o imagen (máx. 10 MB).
 */
export async function adjuntarComprobanteOc(
  ordenId: string, file: File, tipo: 'factura' | 'nota_entrega', actorEmail?: string,
): Promise<{ path: string; nombre: string }> {
  if (file.type && file.type !== 'application/pdf' && !file.type.startsWith('image/')) {
    throw new Error('El comprobante debe ser PDF o imagen.');
  }
  if (file.size > 10 * 1024 * 1024) throw new Error('El archivo supera los 10 MB.');
  const path = await subirAdjuntoOc(ordenId, file, 'factura');
  // Se anota en el historial (Conciliación distingue así la factura de Compras del pago de Tesorería).
  const { data: actual } = await supabase.from(TABLE).select('historial').eq('id', ordenId).maybeSingle();
  const historial = actual
    ? appendHistorial(actual as Orden, 'factura_cargada', actorEmail ?? 'compras', { factura_path: path, factura_nombre: file.name, comprobante_tipo: tipo })
    : undefined;
  const { error } = await supabase.from(TABLE).update({
    factura_path: path, factura_nombre: file.name, comprobante_tipo: tipo,
    ...(historial ? { historial } : {}),
  }).eq('id', ordenId);
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  return { path, nombre: file.name };
}

/** Adjunta (o reemplaza) la imagen de referencia de una OP: la sube al bucket de
 *  adjuntos y guarda su path en `ordenes.imagen_path`. Reusa el storage de la OC. */
export async function adjuntarImagenOrden(ordenId: string, file: File): Promise<string> {
  const safe = file.name.replace(/[^\w.\-]+/g, '_');
  const path = `${ordenId}/op-imagen-${safe}`;
  const { error } = await supabase.storage.from(BUCKET_OC).upload(path, file, {
    upsert: true, contentType: file.type || 'image/jpeg',
  });
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  const { error: uErr } = await supabase.from(TABLE).update({ imagen_path: path }).eq('id', ordenId);
  if (uErr) throw uErr;
  return path;
}

/** Máximo de imágenes de referencia por Solicitud de Pedido. */
export const MAX_IMAGENES_OP = 4;

/**
 * Guarda hasta 4 imágenes de referencia de una OP (`ordenes.imagenes` jsonb): sube las nuevas,
 * conserva las indicadas, borra del Storage las quitadas. `imagen_path` queda apuntando a la
 * primera (compatibilidad con el visor legado). Reusa el bucket de adjuntos de OC.
 */
export async function guardarImagenesOrden(
  ordenId: string,
  nuevos: File[],
  mantener: OfertaAdjunto[] = [],
  quitarPaths: string[] = [],
): Promise<OfertaAdjunto[]> {
  const cupo = Math.max(0, MAX_IMAGENES_OP - mantener.filter((a) => !quitarPaths.includes(a.path)).length);
  const subidas: OfertaAdjunto[] = [];
  for (const f of nuevos.slice(0, cupo)) {
    if (f.type && !f.type.startsWith('image/')) throw new Error(`"${f.name}": debe ser una imagen.`);
    const safe = f.name.replace(/[^\w.\-]+/g, '_');
    const path = `${ordenId}/op-img-${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${safe}`;
    const { error } = await supabase.storage.from(BUCKET_OC).upload(path, f, { upsert: true, contentType: f.type || 'image/jpeg' });
    if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
    subidas.push({ path, filename: f.name });
  }
  if (quitarPaths.length) { try { await supabase.storage.from(BUCKET_OC).remove(quitarPaths); } catch { /* el Storage no bloquea */ } }
  const imagenes = [...mantener.filter((a) => !quitarPaths.includes(a.path)), ...subidas].slice(0, MAX_IMAGENES_OP);
  const primera = imagenes[0]?.path ?? null;
  const { error } = await supabase.from(TABLE).update({ imagenes, imagen_path: primera }).eq('id', ordenId);
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  return imagenes;
}

export interface OrdenPorPagar {
  orden: Orden;
  proveedorNombre: string;
  /** Contra entrega = se paga solo lo recibido. */
  esContraEntrega: boolean;
  /** Monto sugerido a pagar (lo recibido en contra entrega, el total en el resto). */
  montoAPagar: number;
  /** Aprobada por el Gerente pero aún SIN método de pago (la indica el analista de
   *  compras). Tesorería ya ve el monto, pero todavía no puede pagar. */
  esperandoMetodo: boolean;
}

function mapPorPagar(orden: Orden, pm: Map<string, string>): OrdenPorPagar {
  const esContraEntrega = orden.condiciones_pago === 'contra_entrega';
  const base = esContraEntrega && orden.recibido_total != null ? Number(orden.recibido_total) : Number(orden.total);
  // Descuento indicado en el método de pago: reduce lo que Tesorería paga (no el total OC).
  const descPago = Math.max(0, Math.round((Number(orden.descuento_pago) || 0) * 100) / 100);
  // Retenciones (03-11-2026): si se retiene ANTES de pagar, Tesorería paga el total menos ellas.
  const montoAPagar = Math.round(Math.max(0, base - descPago - retencionQueBajaElPago(orden)) * 100) / 100;
  return {
    orden,
    proveedorNombre: (orden.proveedor_id && pm.get(orden.proveedor_id)) || '—',
    esContraEntrega,
    montoAPagar,
    esperandoMetodo: orden.estado === 'confirmada_metodo',
  };
}

import { tieneMetodoPagoCargado } from './ordenPagoUtils';
export { tieneMetodoPagoCargado };

/** Lista las OC pendientes de pago.
 *  · En Tesorería (opts?.soloConMetodo = true): SOLO muestra las OC que tengan método de pago
 *    cargado desde Compras (`oc_aprobada` con `metodo_pago` asignado).
 *  · Sin filtro (Compras / reportes globales): incluye también `confirmada_metodo` (esperando método).
 *  01-11-2026: la retención (antes/después) NO frena el pago: se listan todas, la haya
 *  hecho Retenciones o no. */
export async function listOrdenesPorPagar(opts?: { soloConMetodo?: boolean }): Promise<OrdenPorPagar[]> {
  const estados = opts?.soloConMetodo ? ['oc_aprobada'] : ['confirmada_metodo', 'oc_aprobada'];
  const [{ data: os, error }, { data: provs }] = await Promise.all([
    supabase.from(TABLE).select('*').in('estado', estados).order('oc_aprobada_en', { ascending: true }),
    supabase.from('proveedores').select('id, razon_social'),
  ]);
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  const pm = new Map((provs ?? []).map((p) => [p.id as string, p.razon_social as string]));
  const res = (os ?? []).map((r) => mapPorPagar(r as Orden, pm));
  if (opts?.soloConMetodo) {
    return res.filter(tieneMetodoPagoCargado);
  }
  return res;
}

/** Conteo rápido de obligaciones por pagar y cuentas a crédito abiertas para el Dashboard. */
export async function resumenPendientesPorPagar(): Promise<{ porPagar: number; credito: number }> {
  const head = { count: 'exact' as const, head: true };
  const [oc, cd, sd, cr] = await Promise.all([
    supabase.from(TABLE).select('id', head).eq('estado', 'oc_aprobada'),
    supabase.from('compras_directas').select('id', head).eq('estado', 'por_pagar'),
    supabase.from('servicios_directos').select('id', head).eq('estado', 'por_pagar'),
    supabase.from(TABLE).select('id', head).eq('estado', 'cuenta_abierta'),
  ]);
  return {
    porPagar: (oc.count ?? 0) + (cd.count ?? 0) + (sd.count ?? 0),
    credito: cr.count ?? 0,
  };
}

/** Cuántas OC a crédito siguen debiendo dinero (total − abonado > 0). */
export async function contarCreditosPendientes(): Promise<number> {
  const { data, error } = await supabase.from(TABLE)
    .select('total, abonado_total').eq('estado', 'cuenta_abierta');
  if (error) throw error;
  return (data ?? [])
    .filter((o) => (Number((o as Orden).total) || 0) - (Number((o as Orden).abonado_total) || 0) > 0.01)
    .length;
}

/** Lista las OC a crédito con cuenta abierta (para la vista de crédito + abonos). */
export async function listOrdenesEnCredito(): Promise<OrdenPorPagar[]> {
  const [{ data: os, error }, { data: provs }] = await Promise.all([
    supabase.from(TABLE).select('*').eq('estado', 'cuenta_abierta').order('oc_aprobada_en', { ascending: true }),
    supabase.from('proveedores').select('id, razon_social'),
  ]);
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  const pm = new Map((provs ?? []).map((p) => [p.id as string, p.razon_social as string]));
  return (os ?? []).filter((r) => !(r as Orden).credito_cxp_id || !(r as Orden).anticipo_por_pagar).map((r) => mapPorPagar(r as Orden, pm));
}

/** Datos del proveedor (identidad + datos de pago guardados por método) para mostrar
 *  dónde y cómo pagarle (p. ej. al registrar un abono de una compra a crédito). */
export interface ProveedorPago {
  proveedor: Proveedor | null;
  datosPago: Record<string, DatosPago>;
}
export async function getProveedorConDatosPago(proveedorId: string): Promise<ProveedorPago> {
  if (!proveedorId) return { proveedor: null, datosPago: {} };
  const [{ data: p }, datos] = await Promise.all([
    supabase.from('proveedores').select('*').eq('id', proveedorId).maybeSingle(),
    listDatosPago(proveedorId).catch(() => ({} as Record<string, DatosPago>)),
  ]);
  return { proveedor: (p as Proveedor) ?? null, datosPago: datos };
}

/** Guarda/actualiza los datos de pago de un proveedor para un método (reexport práctico). */
export async function guardarDatosPagoProveedor(proveedorId: string, metodo: string, datos: DatosPago, actor?: string): Promise<void> {
  await guardarDatosPago(proveedorId, metodo, datos, actor);
}

export interface PagarOcInput {
  orden: Orden;
  cajaId: string;
  monto: number;
  /** Moneda de la caja (para saber qué referencia va en el concepto). */
  monedaCaja?: string | null;
  factura?: File | null;
  retencion?: File | null;
  motivoPago?: string | null;
  seriales?: string[] | null;   // seriales de billetes (USD físico)
  /** Últimos 4 dígitos de la referencia del pago en Bs y/o del ID de la orden de Binance (12-11-2026). */
  referencias?: ReferenciasPago | null;
  /** Lo pagado de más, EN LA MONEDA DE LA CAJA: sale como otro movimiento («REEMBOLSO DE ORDEN DE COMPRA»). */
  reembolso?: number | null;
  /** Retención indicada al pagar (moneda de la orden). `monto` ya viene con ella restada. */
  retencionMonto?: number | null;
  /** La misma retención en Bs y en $, con la tasa usada (editable en Tesorería). */
  retencionDetalle?: RetencionDetalle | null;
  /** El excedente expresado en la moneda de la orden (se guarda en la OC). */
  reembolsoOrden?: number | null;
  /** Anclaje opcional a una categoría/subcategoría de gasto (clasifica el egreso). */
  gastoCategoria?: string | null;
  gastoSubcategoria?: string | null;
  /** Comisión bancaria (opcional): egreso extra de la caja, NO suma a la factura. */
  comision?: ComisionBancaria | null;
  actorEmail: string;
  actorName?: string | null;
}

/** Referencias del pago para la traza de la OC (solo las que se cargaron). */
export interface ReferenciasPago { bs?: string | null; binance?: string | null }
function trazaReferencias(r?: ReferenciasPago | null) {
  return {
    ...(r?.bs ? { referencia_bs: r.bs } : {}),
    ...(r?.binance ? { binance_orden: r.binance } : {}),
  };
}

/** Normaliza la lista de seriales: recorta, descarta vacíos y duplicados. */
function limpiarSeriales(seriales?: string[] | null): string[] {
  const out: string[] = [];
  for (const s of seriales ?? []) {
    const v = String(s ?? '').trim();
    if (v && !out.includes(v)) out.push(v);
  }
  return out;
}

/** Concepto del egreso de una OC: incluye el motivo de la OP y el del pago. */
function conceptoPagoOc(o: Orden, motivoPago?: string | null, sufijo?: string, seriales?: string[] | null, referencia?: string | null): string {
  const ser = limpiarSeriales(seriales);
  const extra = [
    o.notas?.trim() ? `motivo OP: ${o.notas.trim()}` : '',
    motivoPago?.trim() ? `pago: ${motivoPago.trim()}` : '',
    // 12-11-2026: últimos 4 dígitos de la referencia (Bs) o del ID de Binance.
    referencia?.trim() ? referencia.trim() : '',
    ser.length ? `billetes: ${ser.join(', ')}` : '',
  ].filter(Boolean).join(' · ');
  return `Pago OC ${o.oc_codigo ?? o.codigo}${extra ? ` · ${extra}` : ''}${sufijo ? ` · ${sufijo}` : ''}`;
}

/** Campos de la OC para la retención y el reembolso indicados al pagar (null si no hubo). */
function camposRetencionReembolso(o: Orden, retencion?: number | null, reembolso?: number | null, detalle?: RetencionDetalle | null) {
  const ret = Math.round((Number(retencion) || 0) * 100) / 100;
  const ree = Math.round((Number(reembolso) || 0) * 100) / 100;
  return {
    retencion_monto: ret > 0 ? ret : null,
    retencion_bs: ret > 0 && detalle ? detalle.bs : null,
    retencion_usd: ret > 0 && detalle ? detalle.usd : null,
    retencion_tasa: ret > 0 && detalle ? detalle.tasa : null,
    reembolso_monto: ree > 0 ? ree : null,
    reembolso_moneda: ree > 0 ? (o.moneda ?? 'USD') : null,
  };
}

/** Comisión bancaria: egreso EXTRA de la caja al pagar. NO suma al monto de la factura. */
export interface ComisionBancaria {
  cajaId: string;
  cuenta: CuentaCaja;
  moneda: string;
  monto: number;
}

/** Registra la comisión bancaria como un egreso aparte (categoría 'comision_bancaria',
 *  casado con la orden). Devuelve el monto aplicado (0 si no hubo). */
async function egresarComisionOc(o: Orden, comision: ComisionBancaria | null | undefined, actorEmail: string, actorName?: string | null): Promise<number> {
  const m = Math.round((Number(comision?.monto) || 0) * 100) / 100;
  if (!comision || m <= 0) return 0;
  await egresarDivisa({
    cajaId: comision.cajaId, cuenta: comision.cuenta, moneda: comision.moneda, monto: m,
    concepto: `Comisión bancaria · pago OC ${o.oc_codigo ?? o.codigo}`, categoria: 'comision_bancaria', refOrdenId: o.id,
    actor: actorEmail, actorName: actorName ?? null,
  });
  return m;
}

/**
 * Paga una OC confirmada (estaba `oc_aprobada`): descuenta el monto de la caja
 * elegida (egreso en Tesorería / Libro Mayor, categoría 'pago_oc' casado con la
 * orden), adjunta la factura (y retención opcional) y deja la OC en `pagada`.
 */
export async function pagarOrdenCompra(input: PagarOcInput): Promise<Orden> {
  const { orden: o } = input;
  validarPagoTecnologico(o, [input.monedaCaja]);
  // Se paga una OC confirmada por el Gerente: con método indicado (oc_aprobada) o aún
  // sin método (confirmada_metodo) — en ese caso Tesorería paga directo (mismo proveedor).
  if (o.estado !== 'oc_aprobada' && o.estado !== 'confirmada_metodo')
    throw new Error('Solo se pagan órdenes de compra confirmadas por el Gerente.');
  if (!input.cajaId) throw new Error('Elegí la caja con la que se paga.');
  const monto = Math.round((Number(input.monto) || 0) * 100) / 100;
  if (monto <= 0) throw new Error('Indicá el monto a pagar.');
  const seriales = limpiarSeriales(input.seriales);

  // 1) Egreso en Tesorería (valida saldo) casado con la orden → aparece en Libro Mayor.
  const mov = await pagarOrden({
    cajaId: input.cajaId, ordenId: o.id, monto,
    concepto: conceptoPagoOc(o, input.motivoPago, undefined, seriales, textoReferencia(input.monedaCaja, input.referencias)),
    gastoCategoria: input.gastoCategoria ?? null, gastoSubcategoria: input.gastoSubcategoria ?? null,
    actor: input.actorEmail, actorName: input.actorName ?? null,
  });

  // 1b) Comisión bancaria (opcional): egreso extra de la caja, NO suma a la factura.
  const comMonto = await egresarComisionOc(o, input.comision, input.actorEmail, input.actorName ?? null);

  // 1c) Lo pagado de más: sale de la misma caja, pero en OTRO movimiento.
  const reembolso = Math.round((Number(input.reembolso) || 0) * 100) / 100;
  if (reembolso > 0) {
    await pagarOrden({
      cajaId: input.cajaId, ordenId: o.id, monto: reembolso,
      concepto: conceptoReembolsoOc(o.oc_codigo ?? o.codigo, null, o.clase), categoria: CATEGORIA_REEMBOLSO_OC,
      actor: input.actorEmail, actorName: input.actorName ?? null,
    });
  }

  // 2) Adjuntos (factura obligatoria por flujo; retención opcional).
  let facturaPath: string | null = null, facturaNombre: string | null = null;
  let retencionPath: string | null = null, retencionNombre: string | null = null;
  if (input.factura) { facturaPath = await subirAdjuntoOc(o.id, input.factura, 'pago'); facturaNombre = input.factura.name; }
  if (input.retencion) { retencionPath = await subirAdjuntoOc(o.id, input.retencion, 'retencion'); retencionNombre = input.retencion.name; }

  // 3) Cerrar el pago en la orden.
  const patch = {
    estado: 'pagada' as EstadoOrden,
    pagada_por: input.actorEmail,
    pagada_en: new Date().toISOString(),
    caja_id: input.cajaId,
    caja_mov_id: mov.id,
    factura_path: facturaPath, factura_nombre: facturaNombre,
    retencion_path: retencionPath, retencion_nombre: retencionNombre,
    ...camposRetencionReembolso(o, input.retencionMonto, input.reembolsoOrden, input.retencionDetalle),
    ...(seriales.length ? { seriales_billetes: seriales } : {}),
    // Si la OC es por Factura, al pagar se marca automáticamente en Retenciones.
    ...(o.comprobante_tipo === 'factura' ? { retencion_pagada: true, retencion_pagada_en: new Date().toISOString() } : {}),
    historial: appendHistorial(o, 'pagada', input.actorEmail, { oc_codigo: o.oc_codigo, monto, ...(facturaPath ? { comprobante_path: facturaPath, comprobante_nombre: facturaNombre } : {}), ...camposRetencionReembolso(o, input.retencionMonto, input.reembolsoOrden, input.retencionDetalle),...(comMonto > 0 ? { comision: comMonto, comision_moneda: input.comision?.moneda } : {}), ...(seriales.length ? { seriales } : {}), ...trazaReferencias(input.referencias) }),
  };
  const { data, error } = await supabase.from(TABLE).update(patch).eq('id', o.id).select('*').single();
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  return data as Orden;
}

export interface PagarOcMultiLeg {
  cuenta: CuentaCaja;
  moneda: string;
  monto: number;        // EN SU PROPIA MONEDA
  montoUsd?: number;    // equivalente USD (solo para la traza)
  /** Caja de la que sale esta pata. Si falta, usa la caja principal del pago.
   *  Permite multipago con cuentas de DISTINTAS cajas (ej.: USD de una y Bs de otra). */
  cajaId?: string;
}
export interface PagarOcMultiInput {
  orden: Orden;
  cajaId: string;
  legs: PagarOcMultiLeg[];
  factura?: File | null;
  motivoPago?: string | null;
  seriales?: string[] | null;   // seriales de billetes (pata USD físico)
  /** Últimos 4 dígitos de la referencia del pago en Bs y/o del ID de la orden de Binance (12-11-2026). */
  referencias?: ReferenciasPago | null;
  /** Patas de lo pagado de más: cada una sale como otro movimiento («REEMBOLSO DE ORDEN DE COMPRA»). */
  reembolsoLegs?: PagarOcMultiLeg[] | null;
  /** Retención indicada al pagar (moneda de la orden). Las `legs` ya vienen con ella restada. */
  retencionMonto?: number | null;
  /** La misma retención en Bs y en $, con la tasa usada (editable en Tesorería). */
  retencionDetalle?: RetencionDetalle | null;
  /** El excedente expresado en la moneda de la orden (se guarda en la OC). */
  reembolsoOrden?: number | null;
  /** Anclaje opcional a una categoría/subcategoría de gasto (clasifica los egresos). */
  gastoCategoria?: string | null;
  gastoSubcategoria?: string | null;
  /** Comisión bancaria (opcional): egreso extra de la caja, NO suma a la factura. */
  comision?: ComisionBancaria | null;
  actorEmail: string;
  actorName?: string | null;
}

/**
 * Paga una OC confirmada con MULTIPAGO desde la caja Multimoneda: una pata por
 * moneda (USDT, Bs, USD físico…), cada una descontada de su saldo real en
 * `caja_saldos`. Cada pata queda como un egreso en el Libro Mayor casado con la
 * orden. Deja la OC en `pagada`.
 */
export async function pagarOrdenCompraMulti(input: PagarOcMultiInput): Promise<Orden> {
  const { orden: o } = input;
  validarPagoTecnologico(o, (input.legs ?? []).map((l) => l.moneda));
  // Confirmada por el Gerente: con método (oc_aprobada) o sin método aún (confirmada_metodo).
  if (o.estado !== 'oc_aprobada' && o.estado !== 'confirmada_metodo')
    throw new Error('Solo se pagan órdenes de compra confirmadas por el Gerente.');
  if (!input.cajaId) throw new Error('Elegí la caja con la que se paga.');
  const legs =(input.legs ?? []).filter((l) => l.moneda && (Number(l.monto) || 0) > 0);
  if (!legs.length) throw new Error('Indicá al menos un monto a pagar.');
  const seriales = limpiarSeriales(input.seriales);

  // Un egreso por moneda (cada uno valida el saldo de su cuenta). Los seriales de
  // billetes solo aplican a la pata en USD físico.
  const movIds: string[] = [];
  for (const leg of legs) {
    const serLeg = leg.moneda === 'USD' ? seriales : null;
    const mov = await egresarDivisa({
      cajaId: leg.cajaId || input.cajaId, cuenta: leg.cuenta, moneda: leg.moneda, monto: leg.monto,
      concepto: conceptoPagoOc(o, input.motivoPago, leg.moneda, serLeg, textoReferencia(leg.moneda, input.referencias)), categoria: 'pago_oc', refOrdenId: o.id,
      gastoCategoria: input.gastoCategoria ?? null, gastoSubcategoria: input.gastoSubcategoria ?? null,
      actor: input.actorEmail, actorName: input.actorName ?? null,
    });
    movIds.push(mov.id);
  }

  // Lo pagado de más: cada pata sale de su cuenta, pero en OTRO movimiento.
  for (const leg of (input.reembolsoLegs ?? []).filter((l) => l.moneda && (Number(l.monto) || 0) > 0)) {
    await egresarDivisa({
      cajaId: leg.cajaId || input.cajaId, cuenta: leg.cuenta, moneda: leg.moneda, monto: leg.monto,
      concepto: conceptoReembolsoOc(o.oc_codigo ?? o.codigo, leg.moneda, o.clase), categoria: CATEGORIA_REEMBOLSO_OC, refOrdenId: o.id,
      actor: input.actorEmail, actorName: input.actorName ?? null,
    });
  }

  // Comisión bancaria (opcional): egreso extra de la caja, NO suma a la factura.
  const comMonto = await egresarComisionOc(o, input.comision, input.actorEmail, input.actorName ?? null);

  let facturaPath: string | null = null, facturaNombre: string | null = null;
  if (input.factura) { facturaPath = await subirAdjuntoOc(o.id, input.factura, 'pago'); facturaNombre = input.factura.name; }

  const patch = {
    estado: 'pagada' as EstadoOrden,
    pagada_por: input.actorEmail,
    pagada_en: new Date().toISOString(),
    caja_id: input.cajaId,
    caja_mov_id: movIds[0] ?? null,
    factura_path: facturaPath, factura_nombre: facturaNombre,
    ...(seriales.length ? { seriales_billetes: seriales } : {}),
    ...(o.comprobante_tipo === 'factura' ? { retencion_pagada: true, retencion_pagada_en: new Date().toISOString() } : {}),
    ...camposRetencionReembolso(o, input.retencionMonto, input.reembolsoOrden, input.retencionDetalle),
    historial: appendHistorial(o, 'pagada', input.actorEmail, {
      oc_codigo: o.oc_codigo,
      ...(facturaPath ? { comprobante_path: facturaPath, comprobante_nombre: facturaNombre } : {}),
      multipago: legs.map((l) => ({ moneda: l.moneda, cuenta: l.cuenta, monto: l.monto })),
      ...camposRetencionReembolso(o, input.retencionMonto, input.reembolsoOrden, input.retencionDetalle),
      ...(comMonto > 0 ? { comision: comMonto, comision_moneda: input.comision?.moneda } : {}),
      ...(seriales.length ? { seriales } : {}),
      ...trazaReferencias(input.referencias),
    }),
  };
  const { data, error } = await supabase.from(TABLE).update(patch).eq('id', o.id).select('*').single();
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  return data as Orden;
}

/**
 * Cierra el ciclo: el analista/obrero confirma que el pedido fue
 * recibido correctamente. Solo aplicable post-recepción.
 */
/** ¿El crédito está totalmente saldado? (Σ abonos ≥ total). */
function creditoSaldado(o: Orden): boolean {
  return (Number(o.abonado_total) || 0) >= Number(o.total) - 0.01;
}

/**
 * Crédito saldado y SIN recibir → lo envía a "Pendiente por recepción" (por_recibir).
 * Lo dispara el analista desde Compras cuando ve la cuenta resaltada como pagada.
 */
export async function enviarCreditoARecepcion(o: Orden, actorEmail: string): Promise<Orden> {
  if (o.estado !== 'cuenta_abierta') throw new Error('Solo aplica a créditos con cuenta abierta.');
  if (!creditoSaldado(o)) throw new Error('La cuenta aún tiene saldo pendiente por pagar.');
  if (o.recibida_en) throw new Error('La mercancía ya fue recibida.');
  const patch = {
    estado: 'por_recibir' as EstadoOrden,
    historial: appendHistorial(o, 'credito_saldado', actorEmail, { enviada_a: 'por_recibir' }),
  };
  const { data, error } = await supabase.from(TABLE).update(patch).eq('id', o.id).select('*').single();
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  return data as Orden;
}

export async function finalizarPedido(o: Orden, actorEmail: string, factura?: File | null): Promise<Orden> {
  // Anticipado/contado/crédito finalizan desde 'recibida'. Contra entrega recibe
  // ANTES de pagar, así que finaliza desde 'pagada' (ya tiene recibida_en).
  const contraEntregaPagada = o.estado === 'pagada' && o.condiciones_pago === 'contra_entrega' && !!o.recibida_en;
  // Crédito recibido ANTES de saldar: cuando termina de pagarse queda listo para
  // finalizar directamente (ya entró al inventario, ya está saldado).
  const pagadaYRecibida = o.estado === 'pagada' && !!o.recibida_en;
  const creditoRecibidoSaldado = o.estado === 'cuenta_abierta' && (creditoSaldado(o) || !!o.pagada_en);
  if (o.estado !== 'recibida' && !contraEntregaPagada && !creditoRecibidoSaldado && !pagadaYRecibida)
    throw new Error('Solo se finaliza una orden ya recibida');
  // Al finalizar se puede adjuntar la factura (opcional, sea cual sea el soporte de la OC).
  let facturaPatch: Record<string, string | null> = {};
  if (factura) {
    const path = await subirAdjuntoOc(o.id, factura, 'factura');
    facturaPatch = { factura_path: path, factura_nombre: factura.name };
  }
  const patch = {
    estado: 'finalizada' as EstadoOrden,
    finalizada_por: actorEmail,
    finalizada_en: new Date().toISOString(),
    // La ruta queda en el historial: así Conciliación sabe que esa es la factura de Compras
    // (factura_path también lo usa Tesorería para su comprobante de pago).
    historial: appendHistorial(o, 'finalizada', actorEmail, facturaPatch.factura_path ? { ...facturaPatch } : {}),
    ...facturaPatch,
  };
  const { data, error } = await supabase
    .from(TABLE)
    .update(patch)
    .eq('id', o.id)
    .select('*')
    .single();
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  return data as Orden;
}

/**
 * Recepción PARCIAL: confirma cuánto entró realmente por ítem (≤ lo pedido).
 * Solo lo recibido entra al inventario (entrada con delta = cantidad_recibida y
 * recálculo de PMP). Si hay diferencia se documenta en `nota_recepcion` y la
 * orden cierra como `recibida` SIN saldo pendiente (los faltantes solo se anotan).
 * Para contra_entrega, `recibido_total` es el monto que luego se paga en Tesorería.
 */
/**
 * ¿Esta orden es un SERVICIO? Un servicio se «recibe» para dejar constancia de que
 * se prestó, pero NO mueve inventario: no hay mercancía que guardar.
 *
 * Hasta ahora eso funcionaba de casualidad: los renglones de servicio no traen
 * `productoId`, y el alta de stock justamente se salta los renglones sin producto.
 * Bastaba con que alguien agregara un producto real a la orden de servicio —cosa
 * que el botón «✎ Editar precios / agregar productos» permite— para que entrara
 * stock igual, mientras el botón seguía diciendo que no entraba.
 *
 * Se mira también el código: las órdenes viejas de servicio empiezan por `SV-`
 * aunque no tengan la columna `clase` cargada.
 */
// El tipo va suelto a propósito: `Orden.codigo` es `string`, pero esta función se
// llama también con filas crudas de la base donde puede venir vacío.
export function esServicioOrden(o: { clase?: string | null; codigo?: string | null }): boolean {
  return o.clase === 'servicio' || String(o.codigo ?? '').toUpperCase().startsWith('SV-');
}

/** Lo que se confirma por renglón al recibir: cuánto llegó y con qué marca. */
export type RecepcionRenglon = { sku: string; cantidad_recibida: number } & MarcaRecepcion;

/**
 * Aparta la orden para UNA sola recepción (11-11-2026). OC-2026-0182 la recibieron
 * dos personas (CARLOS 08:37 y NAZARET 09:17): la pantalla de la segunda seguía
 * mostrándola pendiente y el chequeo `o.recibida_en` miraba esa copia vieja, así
 * que la mercancía entró dos veces. Ahora, ANTES de tocar el inventario, se marca
 * la orden como recibida en la base solo si nadie lo hizo (update condicional):
 * el que llega segundo recibe el aviso y no mueve stock. La base además rechaza
 * entradas repetidas (trigger `trg_movimientos_recepcion_unica`).
 */
async function apartarRecepcion(o: Orden, actorEmail: string, reintento = false): Promise<string> {
  const ts = new Date().toISOString();
  const { data, error } = await supabase.from(TABLE)
    .update({ recibida_en: ts, recibida_por: actorEmail })
    .eq('id', o.id).is('recibida_en', null)
    .select('id');
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  if (!data?.length) {
    const { data: actual } = await supabase.from(TABLE).select('recibida_por, recibida_en, historial').eq('id', o.id).maybeSingle();
    // Mi propia recepción que se cortó a la mitad (quedó apartada pero sin el
    // evento «recibida»): se suelta y se vuelve a apartar para retomarla.
    const hist = Array.isArray(actual?.historial) ? (actual.historial as Array<{ evento?: string }>) : [];
    const terminada = hist.some((h) => String(h?.evento ?? '').startsWith('recibida'));
    // 24-11-2026: OC-2026-0269 quedó apartada por Matanza a las 18:34 sin
    // escribir stock ni el evento final. Solo se podía recuperar con el MISMO
    // correo; otro usuario (un admin, otra persona de almacén) veía el aviso
    // «ya fue recibida» aunque el inventario no hubiera cambiado. Si pasaron
    // 15 minutos y no hay movimientos, la reserva es huérfana: se suelta.
    let hayMovimientos = false;
    try { hayMovimientos = (await productosYaRecibidos(o.id)).size > 0; }
    catch { hayMovimientos = true; }
    const recibidaEn = actual?.recibida_en ? String(actual.recibida_en) : null;
    const recibidaPor = actual?.recibida_por ? String(actual.recibida_por) : null;
    if (!reintento && puedeRetomarRecepcionColgada({
      recibidaEn, recibidaPor, actorEmail, yaTermino: terminada, hayMovimientos,
    })) {
      await supabase.from(TABLE).update({ recibida_en: null, recibida_por: null })
        .eq('id', o.id).eq('recibida_en', recibidaEn as string);
      return apartarRecepcion(o, actorEmail, true);
    }
    const quien = (actual?.recibida_por as string | null) ?? 'otro usuario';
    const cuando = actual?.recibida_en ? new Date(actual.recibida_en as string).toLocaleString('es-VE', { timeZone: 'America/Caracas' }) : '';
    throw new Error(`Esta orden YA fue recibida por ${quien}${cuando ? ` el ${cuando}` : ''}. No se volvió a cargar al inventario. Recarga la lista.`);
  }
  return ts;
}

/**
 * Si la recepción falla después de apartar la orden y NO alcanzó a entrar nada,
 * se libera para que cualquiera pueda reintentar. Si ya entró algo, queda
 * apartada: quien la empezó la retoma (se saltan los productos que ya entraron).
 */
async function liberarRecepcion(o: Orden, ts: string): Promise<void> {
  const ya = await productosYaRecibidos(o.id);
  if (ya.size) return;
  await supabase.from(TABLE).update({ recibida_en: null, recibida_por: null })
    .eq('id', o.id).eq('recibida_en', ts);
}

/** Productos que ya tienen su entrada al inventario por esta orden (recepción cortada a la mitad). */
async function productosYaRecibidos(ordenId: string): Promise<Set<string>> {
  const { data, error } = await supabase.from('movimientos').select('producto_id')
    .eq('ref_tipo', 'orden').eq('ref_id', ordenId).eq('tipo', 'entrada');
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  return new Set(((data ?? []) as Array<{ producto_id: string }>).map((r) => String(r.producto_id)));
}

export async function recibirOrdenParcial(
  o: Orden,
  recepciones: RecepcionRenglon[],
  nota: string | null,
  actorEmail: string,
  actorName: string | null,
  almacenDestino?: string | null,
  sinInventario?: boolean,
): Promise<Orden> {
  // 24-11-2026: «sin inventario» lo decide QUIEN RECIBE en ESTE momento. El flag
  // guardado en la orden solo prellena la casilla en la pantalla; heredarlo acá
  // hacía que una recepción posterior se saltara el stock sin que nadie lo viera.
  // Un SERVICIO tampoco entra nunca: es lo que un servicio es, no una decisión suya.
  const omitirInventario = omitirInventarioAlRecibir({
    sinInventarioMarcado: sinInventario,
    esServicio: esServicioOrden(o),
  });
  const tocaInventario = !omitirInventario;
  // 'cuenta_abierta' = crédito: la mercancía puede llegar ANTES de terminar de pagar.
  if (!['por_recibir', 'cuenta_abierta', 'pagada', 'oc_emitida', 'aprobada'].includes(o.estado))
    throw new Error('La orden no está en un estado recibible.');
  if (o.recibida_en) throw new Error('Esta orden ya fue recibida.');
  // Almacén al que entra la mercancía: el elegido al recibir manda; si no, el de la OC.
  const destinoFinal = (almacenDestino && almacenDestino.trim()) || (o.almacen_destino && o.almacen_destino.trim()) || null;
  const recMap = new Map(recepciones.map((r) => [r.sku, Math.max(0, Number(r.cantidad_recibida) || 0)]));
  if (o.items.some(it => (recMap.get(it.sku) ?? 0) !== Number(it.cantidad)) && !nota?.trim()) throw new Error('Indica el motivo de la diferencia de recepción.');
  for (const it of o.items) {
    const rec = recMap.get(it.sku) ?? 0;
    if (!Number.isFinite(rec)) throw new Error('Indica una cantidad recibida válida.');
    if (o.clase === 'servicio' && rec > Number(it.cantidad)) throw new Error('No puedes recibir más unidades de servicio que las contratadas.');
  }
  if (o.items.every((it) => (recMap.get(it.sku) ?? 0) <= 0) && (esServicioOrden(o) || !nota?.trim()))
    throw new Error('Indicá una nota explicando por qué no llegó ningún producto.');
  // Marca con la que llegó cada renglón. Si el proveedor mandó otra marca, la
  // nota es obligatoria: queda en la OC para pagos y para evaluar al proveedor.
  const marcaMap = new Map(recepciones.map((r) => [r.sku, r]));
  const errMarca = errorMarcasRecepcion(o.items, recepciones);
  if (errMarca) throw new Error(errMarca);
  // Ningún renglón recibido entra sin ficha de inventario (29-10-2026). Abajo el alta de
  // stock se salta los renglones sin `productoId`: con los nombres GENERALES de la SP
  // (flujo de revisión de almacén) la mercancía se daba por recibida y nunca entraba.
  // Solo cuando la recepción mueve inventario (servicios y «sin inventario» no).
  if (tocaInventario) {
    const errFicha = errorRenglonesSinFicha(o.items, recMap);
    if (errFicha) throw new Error(errFicha);
  }

  // Orden en Bs: el inventario está en $, así que el precio de cada ítem se convierte con
  // la tasa BCV (la de la fecha de la orden; si no hay, la de hoy). Sin tasa no se recibe:
  // NUNCA se deja entrar un precio en Bs como si fueran dólares (evita inflar el costo ×tasa).
  let tasaOrden: number | null = null;
  // Un servicio en Bs no necesita tasa: no hay costo que convertir a $ porque no
  // entra nada al inventario. Antes se negaba a recibirse sin tasa del día.
  if (tocaInventario && o.moneda === 'Bs') {
    const fecha = fechaVE(o.created_at);
    const t = fecha ? await tasaBcvEnFecha(fecha).catch(() => null) : null;
    tasaOrden = t && tasaValida(t.tasa) ? t.tasa : ((await getTasaHoy().catch(() => null))?.usd ?? null);
    if (!tasaValida(tasaOrden))
      throw new Error('Esta orden está en bolívares y no hay tasa BCV para convertirla a dólares. Cargá la tasa del día en Tesorería y volvé a recibir.');
  }

  // Una sola recepción por orden: se aparta en la base antes de mover stock.
  const apartadaEn = await apartarRecepcion(o, actorEmail);
  try {
  // Lo que ya entró en un intento anterior cortado no se vuelve a cargar.
  const yaEntro = tocaInventario ? await productosYaRecibidos(o.id) : new Set<string>();
  // Entradas al inventario solo por lo recibido (>0), recalculando PMP por ítem.
  // Si la orden está marcada "sin inventario" (carga manual previa), se omite.
  // Una OC puede repetir el producto en varios renglones. Cada entrada lee el saldo que dejó la anterior.
  for (const it of tocaInventario ? o.items : []) {
    // `rec` va en la unidad de COMPRA del renglón (lo que factura el proveedor).
    // Al inventario entra en la unidad de USO: 10 BULTO × 50 = 500 KG (05-10-2026).
    const recCompra = recMap.get(it.sku) ?? 0;
    if (!it.productoId || recCompra <= 0 || yaEntro.has(String(it.productoId))) continue;
    const rec = cantidadEnUso(it, recCompra);
    const { data: prod, error: pErr } = await supabase
      .from('productos')
      .select('stock, precio, precio_promedio, almacen, marca, modelo, descripcion')
      .eq('id', it.productoId)
      .maybeSingle();
    if (pErr) throw pErr;
    const almacenProd = destinoFinal || (prod?.almacen as string) || 'General';
    // Dos stocks distintos, y NO se mezclan (09-10-2026):
    //  · el GLOBAL del producto (todas las sedes) vive en `productos.stock`;
    //  · el DEL ALMACÉN que recibe vive en `existencias` y es el «saldo en …»
    //    que muestra el kardex de esa sede.
    // Antes el kardex se anotaba con el global: la trazabilidad decía
    // «saldo en Los Pinos: 7» cuando en Los Pinos había 2 (INS-068).
    const stockGlobalAntes = Number(prod?.stock ?? 0);
    const stockGlobalDespues = stockGlobalAntes + rec;
    const { data: exPrev, error: exPrevErr } = await supabase
      .from('existencias')
      .select('stock, costo_promedio')
      .eq('producto_id', it.productoId)
      .eq('almacen', almacenProd)
      .maybeSingle();
    if (exPrevErr) throw exPrevErr;
    const stockAntes = Number(exPrev?.stock) || 0;
    const stockDespues = Math.round((stockAntes + rec) * 10000) / 10000;
    const precioActual = Number(prod?.precio_promedio ?? prod?.precio ?? 0);
    const costoAlmacenAntes = Number(exPrev?.costo_promedio) || precioActual;
    // Costo en $: si la orden es en Bs, se divide por la tasa BCV (nunca entra el Bs crudo como $).
    // Y por unidad de USO: el precio del bulto ÷ lo que trae el bulto.
    const precioCompraUc = o.moneda === 'Bs' && tasaOrden
      ? Number(it.precio) / tasaOrden
      : Number(it.precio);
    const precioCompra = costoPorUnidadDeUso(it, precioCompraUc);
    // PMP global (ficha del producto) y PMP del almacén (existencias y kardex).
    const precioPromedio = stockGlobalDespues > 0
      ? Number(((stockGlobalAntes * precioActual + rec * precioCompra) / stockGlobalDespues).toFixed(4))
      : precioCompra;
    const pmpAlmacen = stockDespues > 0
      ? Number(((stockAntes * costoAlmacenAntes + rec * precioCompra) / stockDespues).toFixed(4))
      : precioCompra;
    // La marca que de verdad entró: la recibida si se indicó, si no la pedida.
    const marcaRec = marcaMap.get(it.sku)?.marca_recibida;
    const marcaEntra = marcaQueEntra(it.marca, marcaRec);
    const txtMarca = textoMarcaKardex(it.marca, marcaRec);

    const { error: mErr } = await supabase.from('movimientos').insert({
      producto_id: it.productoId,
      tipo: 'entrada',
      delta: rec,
      stock_antes: stockAntes,
      stock_despues: stockDespues,
      actor: actorEmail,
      actor_name: actorName,
      ref_tipo: 'orden',
      ref_id: o.id,
      ref_codigo: o.codigo,
      // EL ALMACÉN, que faltaba. Este insert se escribe a mano (no pasa por
      // `registrarMovimiento`) y nunca mandaba la columna: las recepciones de
      // compra quedaban en el kardex con `almacen` en NULL y el destino solo
      // dentro del texto libre del detalle. Así no se podía filtrar, agrupar ni
      // totalizar por almacén — que es justo lo que hace falta para responder
      // «qué entró hoy y adónde».
      almacen: almacenProd,
      proveedor_id: o.proveedor_id,
      // Costo con el que entra (ya viene con el descuento por efectivo aplicado en la OC)
      // y el PMP resultante: se ven en la trazabilidad/kardex del producto.
      precio_unitario: precioCompra,
      costo_promedio: pmpAlmacen,
      marca: marcaEntra,
      detalle: (usaUnidadCompra(it)
        ? `Recepción de ${recCompra}/${it.cantidad} ${it.unidad_compra} ${it.sku} = ${textoCantidadCompra(it, recCompra)} @ ${precioCompra.toFixed(4)} por ${it.unidad ?? 'unidad'} (promedio: ${precioPromedio.toFixed(2)}) → ${almacenProd}`
        : `Recepción de ${rec}/${it.cantidad} ${it.sku} @ ${precioCompra.toFixed(2)} (promedio: ${precioPromedio.toFixed(2)}) → ${almacenProd}`) + txtMarca,
    });
    if (mErr) throw mErr;

    // Si el producto se creó desde una solicitud y todavía no tenía almacén, la
    // recepción es la que se lo da: es el momento en que alguien decidió a qué
    // sede entra. Al que ya vivía en un almacén no se lo muda.
    const casaNueva = ubicacionAlRecibir(prod?.almacen as string | null, almacenProd);
    // La marca y el modelo se cargaron en la solicitud y viajaron hasta acá: la
    // recepción es donde la ficha por fin se entera. Solo LLENA lo que está
    // vacío — comprar otra marca no puede renombrar el stock que ya había.
    // Y la marca que se le propone es la que LLEGÓ, no la del papel.
    const identidad = identidadAlRecibir(
      prod as { marca?: string | null; modelo?: string | null; descripcion?: string | null } | null,
      { marca: marcaEntra, modelo: it.modelo },
    );
    const { error: uErr } = await supabase
      .from('productos')
      .update({
        stock: stockGlobalDespues, precio: precioCompra, precio_promedio: precioPromedio,
        ...(casaNueva ? { almacen: casaNueva } : {}),
        ...(identidad ?? {}),
      })
      .eq('id', it.productoId);
    if (uErr) throw uErr;

    // La existencia del almacén queda igual al saldo que acaba de anotar el kardex.
    const { error: exErr } = await supabase
      .from('existencias')
      .upsert(
        { producto_id: it.productoId, almacen: almacenProd, stock: stockDespues, costo_promedio: pmpAlmacen, updated_at: new Date().toISOString() },
        { onConflict: 'producto_id,almacen' },
      );
    if (exErr) throw exErr;
  }
  } catch (e) {
    await liberarRecepcion(o, apartadaEn).catch(() => undefined);
    throw e;
  }

  // En la OC queda, por renglón, cuánto llegó y con qué marca (y la nota si cambió).
  const itemsRec = o.items.map((it) => {
    const r = marcaMap.get(it.sku);
    const marcaRecibida = normMarca(r?.marca_recibida) || null;
    const cambio = marcaCambio(it.marca, marcaRecibida);
    return {
      ...it,
      cantidad_recibida: recMap.get(it.sku) ?? 0,
      ...(marcaRecibida ? { marca_recibida: marcaRecibida } : {}),
      ...(cambio ? { nota_marca: (r?.nota_marca ?? '').trim() || null } : {}),
    };
  });
  const marcasCambiadas = itemsRec.filter((it) => marcaCambio(it.marca, it.marca_recibida)).map((it) => it.sku);
  const recibidoTotal = importeRecepcionComprada(itemsRec);
  const huboDiferencia = itemsRec.some((it) => (it.cantidad_recibida ?? 0) !== Number(it.cantidad));
  // Crédito recibido sin terminar de pagar: queda RECIBIDO pero la cuenta sigue
  // abierta (pendiente por pagar). Cuando se salde, pasará a 'recibida' y se finaliza.
  const esCredito = o.condiciones_pago === 'credito';
  const saldadoCredito = (Number(o.abonado_total) || 0) >= Number(o.total) - 0.01;
  const estadoRecepcion: EstadoOrden = esCredito && !saldadoCredito ? 'cuenta_abierta' : 'recibida';
  const patch = {
    estado: estadoRecepcion,
    items: itemsRec,
    recibido_total: recibidoTotal,
    sin_inventario: omitirInventario,
    ...(destinoFinal ? { almacen_destino: destinoFinal } : {}),
    nota_recepcion: huboDiferencia ? (nota?.trim() || 'Recepción parcial: llegó menos de lo solicitado.') : (nota?.trim() || null),
    recibida_por: actorEmail,
    recibida_en: apartadaEn,
    historial: appendHistorial(o, 'recibida', actorEmail, { recibido_total: recibidoTotal, parcial: huboDiferencia, nota: nota?.trim() || null, almacen_destino: destinoFinal, sin_inventario: omitirInventario, ...(marcasCambiadas.length ? { marcas_cambiadas: marcasCambiadas } : {}) }),
  };
  const { data, error } = await supabase.from(TABLE).update(patch).eq('id', o.id).select('*').single();
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  return data as Orden;
}

/* ───────────── Recepción DESPIEZADA (res en canal → cortes) ───────────── */

/** Una cocina a la que se le manda parte de un corte. */
export interface DestinoCorte {
  corte: string;
  cocinaNombre: string;
  /** Almacén de esa cocina: es adonde entra el corte. */
  almacen: string;
  kg: number;
}

export interface RecepcionDespiezada {
  /** Kg de res que llegaron (lo que se despieza). */
  kgRecibidos: number;
  cortes: CorteDespiece[];
  mermaKg: number;
  /**
   * Cuánto de cada corte va a otra cocina. Entra directo al almacén de esa
   * cocina.
   *
   * Hoy la recepción no lo usa: los cortes entran completos al almacén de la
   * sede y la cocina los consume desde ahí al cargar sus comidas, que es donde
   * el reparto se ve de verdad. Queda porque las recepciones viejas lo tienen
   * guardado y porque partir una res entre dos sedes sigue siendo posible.
   */
  reparto?: DestinoCorte[];
}

/**
 * Recibe una RES EN CANAL despiezada: al inventario NO entra la res, entran
 * sus CORTES.
 *
 * El costo de la res se reparte entre los kg útiles, así que la merma encarece
 * el corte en vez de evaporarse: se pagó por el animal entero. La merma queda
 * escrita en la orden —es trazabilidad de la compra— pero no entra a ningún
 * almacén, porque no se puede cocinar.
 *
 * Los cortes entran COMPLETOS al almacén de la sede que recibe, cada uno con su
 * propia entrada de inventario, el costo por kg del despiece y la orden como
 * referencia: la traza dice de qué compra y de qué res salió cada kilo.
 *
 * No se reparten acá. Las fichas se crean en la categoría CARNES, que es una de
 * las que surten la cocina, así que la cocina de esa sede los ve y los descuenta
 * al cargar sus comidas: ahí es donde el reparto se refleja de verdad. Si hiciera
 * falta partir una res entre dos sedes, `reparto` sigue soportado.
 */
export async function recibirOrdenDespiezada(
  o: Orden,
  sku: string,
  d: RecepcionDespiezada,
  almacenDestino: string,
  nota: string | null,
  actorEmail: string,
  actorName: string | null,
): Promise<{ orden: Orden; entradas: Array<{ almacen: string; kg: number }> }> {
  if (!['por_recibir', 'cuenta_abierta', 'pagada', 'oc_emitida', 'aprobada'].includes(o.estado))
    throw new Error('La orden no está en un estado recibible.');
  if (o.recibida_en) throw new Error('Esta orden ya fue recibida.');
  const destino = (almacenDestino || o.almacen_destino || '').trim();
  if (!destino) throw new Error('Elegí el almacén al que entran los cortes.');

  const item = o.items.find((it) => it.sku === sku);
  if (!item) throw new Error(`La orden no tiene el ítem ${sku}.`);
  if (!esDespiezable(item.nombre)) throw new Error(`${item.nombre} no se recibe despiezado.`);
  const kgRec = Math.max(0, Number(d.kgRecibidos) || 0);
  if (kgRec > Number(item.cantidad)) throw new Error('No podés recibir más res de la que se pidió.');

  // Precio en $: una orden en Bs se convierte con la tasa del día de la orden.
  // Nunca entra un bolívar crudo como si fuera dólar (inflaría el costo ×tasa).
  let precioUsd = Number(item.precio) || 0;
  if (o.moneda === 'Bs') {
    const f = fechaVE(o.created_at);
    const t = f ? await tasaBcvEnFecha(f).catch(() => null) : null;
    const tasa = t && tasaValida(t.tasa) ? t.tasa : ((await getTasaHoy().catch(() => null))?.usd ?? null);
    if (!tasaValida(tasa)) throw new Error('Esta orden está en bolívares y no hay tasa BCV para convertirla. Cargá la tasa en Tesorería y volvé a recibir.');
    precioUsd = Number((precioUsd / (tasa as number)).toFixed(4));
  }

  const calc = calcularDespiece({
    kgRecibidos: kgRec,
    costoTotal: Math.round(kgRec * precioUsd * 100) / 100,
    cortes: d.cortes,
    mermaKg: d.mermaKg,
  });
  if (!calc.cuadra) throw new Error(calc.problemas.join(' '));
  const rep = calcularReparto(calc.cortes, (d.reparto ?? []).map((r) => ({ corte: r.corte, cocinaId: r.almacen, kg: r.kg })));
  if (!rep.cuadra) throw new Error(rep.problemas.join(' '));

  /* A dónde va cada kilo: lo repartido a cada cocina y lo que queda en el
     almacén que recibió. Una entrada de inventario por cada pedazo. */
  const idsPorCorte = new Map<string, string>();
  const porAlmacen = new Map<string, Map<string, number>>();   // almacén → corte → kg
  const sumar = (almacen: string, corte: string, kg: number) => {
    if (kg <= 0) return;
    const m = porAlmacen.get(almacen) ?? new Map<string, number>();
    m.set(corte, Math.round(((m.get(corte) ?? 0) + kg) * 10000) / 10000);
    porAlmacen.set(almacen, m);
  };
  for (const [almacenCocina, lineas] of rep.porCocina) for (const l of lineas) sumar(almacenCocina, l.corte, l.kg);
  for (const q of rep.quedaEnOrigen) sumar(destino, q.corte, q.kg);

  /* Las fichas de TODOS los cortes en una sola tanda. Antes se resolvían de a
     una, y cada corte NUEVO se bajaba la tabla de productos entera para
     calcular su SKU: con ocho cortes eran ocho descargas de ~1.200 filas, más
     cuatro viajes por cada par (corte, almacén). La recepción se quedaba
     minutos en «Confirmando…». */
  const fichas = await fichasDeCortes(calc.cortes, item.unidad ?? 'KILOGRAMO', destino);
  for (const c of calc.cortes) idsPorCorte.set(c.nombre, c.productoId || (fichas.get(c.nombre) as string));
  const costoDe = new Map(calc.cortes.map((c) => [c.nombre, c.costoUnitario]));

  // Las existencias de todos los pares (corte, almacén), en UNA consulta.
  const idsUsados = [...new Set(Array.from(idsPorCorte.values()))];
  const almacenesUsados = [...new Set(Array.from(porAlmacen.keys()))];
  const { data: exRows } = await supabase.from('existencias')
    .select('producto_id, almacen, stock, costo_promedio')
    .in('producto_id', idsUsados).in('almacen', almacenesUsados);
  const exPrevias = new Map<string, { stock: number; costo: number }>();
  for (const r of (exRows ?? []) as Array<{ producto_id: string; almacen: string; stock: number; costo_promedio: number }>) {
    exPrevias.set(clavePar(r.producto_id, r.almacen), { stock: Number(r.stock) || 0, costo: Number(r.costo_promedio) || 0 });
  }

  /* Se arma todo en memoria y se escribe de una: un insert de movimientos, un
     upsert de existencias y los precios en paralelo. */
  const movimientos: Record<string, unknown>[] = [];
  const existencias: Record<string, unknown>[] = [];
  const precios = new Map<string, { precio: number; pmp: number }>();
  const entradas: Array<{ almacen: string; kg: number }> = [];
  const ahora = new Date().toISOString();

  for (const [almacen, cortes] of porAlmacen) {
    let kgAlmacen = 0;
    for (const [nombre, kg] of cortes) {
      const productoId = idsPorCorte.get(nombre) as string;
      const costoUnitario = costoDe.get(nombre) ?? calc.costoPorKg;
      const previa = exPrevias.get(clavePar(productoId, almacen));
      const stockAntes = previa?.stock ?? 0;
      const costoAntes = previa?.costo ?? 0;
      const stockDespues = Math.round((stockAntes + kg) * 10000) / 10000;
      const pmp = stockDespues > 0
        ? Number(((stockAntes * costoAntes + kg * costoUnitario) / stockDespues).toFixed(4))
        : costoUnitario;

      movimientos.push({
        producto_id: productoId, tipo: 'entrada', delta: kg,
        stock_antes: stockAntes, stock_despues: stockDespues,
        actor: actorEmail, actor_name: actorName,
        ref_tipo: 'orden', ref_id: o.id, ref_codigo: o.codigo, almacen,
        proveedor_id: o.proveedor_id,
        precio_unitario: costoUnitario, costo_promedio: pmp,
        detalle: `Despiece de ${item.nombre} (${kgRec} kg): ${kg} kg de ${nombre} @ ${costoUnitario.toFixed(4)} → ${almacen}`,
      });
      existencias.push({ producto_id: productoId, almacen, stock: stockDespues, costo_promedio: pmp, updated_at: ahora });
      precios.set(productoId, { precio: costoUnitario, pmp });
      kgAlmacen = Math.round((kgAlmacen + kg) * 10000) / 10000;
    }
    entradas.push({ almacen, kg: kgAlmacen });
  }

  // Una sola recepción por orden: se aparta en la base antes de mover stock.
  const apartadaEn = await apartarRecepcion(o, actorEmail);
  try {
  // Intento anterior cortado que ya cargó los cortes: no se repiten.
  if (movimientos.length && (await productosYaRecibidos(o.id)).size === 0) {
    const { error: mErr } = await supabase.from('movimientos').insert(movimientos);
    if (mErr) throw mErr;
    const { error: exErr } = await supabase.from('existencias')
      .upsert(existencias, { onConflict: 'producto_id,almacen' });
    if (exErr) throw exErr;
    await Promise.all(Array.from(precios.entries()).map(([id, v]) =>
      supabase.from('productos').update({ precio: v.precio, precio_promedio: v.pmp }).eq('id', id)));
    // El stock de la FICHA tiene que seguir a las existencias que acabamos de
    // escribir. Este camino escribe `movimientos` y `existencias` de una sola
    // vez —por velocidad, son muchos cortes— y se salteaba el recálculo que
    // hace `registrarMovimiento`. Resultado: los seis cortes de la res
    // figuraban con stock en Los Pinos y con la ficha en 0, y esa diferencia
    // aparecía en el tablero como valor «Sin sede».
    await Promise.all(Array.from(precios.keys()).map((id) => recomputeProductoAgg(id)));
  }

  await recordarCortes(calc.cortes.map((c) => c.nombre), actorEmail);
  } catch (e) {
    await liberarRecepcion(o, apartadaEn).catch(() => undefined);
    throw e;
  }

  // La orden guarda el despiece completo: es la trazabilidad de la compra.
  // La merma va acá y en ningún almacén — se pagó, pero no se puede cocinar.
  const itemsRec = o.items.map((it) => it.sku === sku
    ? {
      ...it, cantidad_recibida: kgRec,
      despiece: {
        kg_recibidos: kgRec, costo_total: calc.totalCortes, costo_por_kg: calc.costoPorKg,
        merma_kg: calc.mermaKg, costo_merma: calc.costoMerma,
        // El rendimiento de la res, para que el PDF no tenga que recalcularlo.
        pct_utiles: calc.pctUtiles, pct_merma: calc.pctMerma,
        cortes: calc.cortes.map((c) => ({ nombre: c.nombre, kg: c.kg, pct: c.pct, costo_unitario: c.costoUnitario, subtotal: c.subtotal, producto_id: idsPorCorte.get(c.nombre) ?? null })),
        reparto: (d.reparto ?? []).filter((r) => Number(r.kg) > 0),
        almacen: destino,
        // Cuánto quedó en cada almacén: es lo que sale en el PDF de la compra.
        por_almacen: Array.from(porAlmacen.entries()).map(([almacen, cortes]) => ({
          almacen, cortes: Array.from(cortes.entries()).map(([nombre, kg]) => ({ nombre, kg })),
        })),
      },
    }
    : { ...it, cantidad_recibida: 0 });
  const recibidoTotal = Math.round(kgRec * Number(item.precio) * 100) / 100;
  const esCredito = o.condiciones_pago === 'credito';
  const saldado = (Number(o.abonado_total) || 0) >= Number(o.total) - 0.01;

  const resumen = calc.cortes.map((c) => `${c.kg} kg ${c.nombre}`).join(', ');
  const { data, error } = await supabase.from(TABLE).update({
    estado: (esCredito && !saldado ? 'cuenta_abierta' : 'recibida') as EstadoOrden,
    items: itemsRec,
    recibido_total: recibidoTotal,
    almacen_destino: destino,
    nota_recepcion: nota?.trim() || `Despiece: ${resumen}${calc.mermaKg > 0 ? ` · merma ${calc.mermaKg} kg` : ''}.`,
    recibida_por: actorEmail,
    recibida_en: apartadaEn,
    historial: appendHistorial(o, 'recibida despiezada', actorEmail, {
      kg_recibidos: kgRec, cortes: resumen, merma_kg: calc.mermaKg,
      costo_por_kg: calc.costoPorKg, almacen_destino: destino, nota: nota?.trim() || null,
    }),
  }).eq('id', o.id).select('*').single();
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));

  return { orden: data as Orden, entradas };
}

/** Clave de un par (producto, almacén) para los mapas en memoria. */
function clavePar(productoId: string, almacen: string): string {
  return productoId + '|' + almacen;
}

/**
 * Las fichas de TODOS los cortes de una res, con UNA lectura del catálogo.
 *
 * Resolverlas de a una pedía la tabla de productos entera por cada corte nuevo
 * (para numerar su SKU). Acá se lee una vez, los SKU se resuelven en memoria y
 * los que faltan se crean en un solo insert.
 */
async function fichasDeCortes(
  cortes: Array<{ nombre: string; productoId?: string | null }>,
  unidad: string,
  almacen: string,
): Promise<Map<string, string>> {
  const salida = new Map<string, string>();
  const porBuscar = cortes.filter((c) => !c.productoId).map((c) => c.nombre);
  if (!porBuscar.length) return salida;

  const catalogo = await todasLasFilas<{ id: string; sku: string; nombre: string; categoria: string; estado: string }>(
    (d, h) => supabase.from('productos').select('id, sku, nombre, categoria, estado').order('id').range(d, h),
    PAGINA_SUPABASE, 4,
  );

  const clave = (x: string) => x.trim().toUpperCase();
  const porNombre = new Map(catalogo.map((pp) => [clave(pp.nombre), pp]));

  const reactivar: string[] = [];
  const faltantes: string[] = [];
  for (const n of porBuscar) {
    const ya = porNombre.get(clave(n));
    if (!ya) { faltantes.push(n); continue; }
    salida.set(n, ya.id);
    // Una ficha dada de baja no se ve en Inventario: la carne entraría a un
    // producto que nadie encuentra. Se reactiva.
    if (ya.estado !== 'activo') reactivar.push(ya.id);
  }
  if (reactivar.length) {
    await supabase.from('productos').update({ estado: 'activo' }).in('id', reactivar);
  }

  if (faltantes.length) {
    // Los SKU se numeran sobre el catálogo ya leído: sin volver a la base.
    const { prefijoCategoria } = await import('@/modules/inventario/inventario.repository');
    const prefijo = prefijoCategoria('CARNES', catalogo as unknown as Producto[]);
    const re = new RegExp(patronSku(prefijo), 'i');
    let max = 0;
    for (const pp of catalogo) {
      const m = String(pp.sku ?? '').match(re);
      if (m) max = Math.max(max, parseInt(m[1], 10));
    }
    const nuevos = faltantes.map((nombre, i) => ({
      sku: prefijo + '-' + String(max + 1 + i).padStart(3, '0'),
      nombre, categoria: 'CARNES', unidad: unidad || 'KILOGRAMO',
      stock: 0, stock_min: 0, precio: 0,
      // Nace en el almacén que recibió la res, no en el bucket «General».
      almacen: almacen || 'General', estado: 'activo', espacio: 'principal',
    }));
    const { data, error } = await supabase.from('productos').insert(nuevos).select('id, nombre');
    if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
    for (const r of (data ?? []) as Array<{ id: string; nombre: string }>) salida.set(r.nombre, r.id);
    bustCache(['productos']);
  }
  return salida;
}

/** El patrón de un SKU de esa categoría: PREFIJO-001. */
function patronSku(prefijo: string): string {
  return '^' + prefijo + '[-_]?(\\d+)$';
}

/**
 * Deja los cortes de esta res en el catálogo, para la PRÓXIMA compra.
 *
 * El índice único va sobre lower(nombre), una expresión: un upsert con
 * onConflict no engancha ahí. Se lee lo que ya hay —es un catálogo chico— y se
 * insertan solo los nombres nuevos. Best-effort: que falle el catálogo no puede
 * tumbar una recepción que ya movió inventario.
 */
async function recordarCortes(nombres: string[], actorEmail: string): Promise<void> {
  try {
    const { data } = await supabase.from('catalogos_pedido').select('nombre').eq('scope', 'corte_res');
    const tiene = new Set(((data ?? []) as Array<{ nombre: string }>).map((r) => r.nombre.trim().toUpperCase()));
    const nuevos = [...new Set(nombres)].filter((n) => !tiene.has(n.trim().toUpperCase()));
    if (!nuevos.length) return;
    await supabase.from('catalogos_pedido')
      .insert(nuevos.map((nombre) => ({ scope: 'corte_res', nombre, created_by: actorEmail })));
  } catch { /* no bloquea la recepción */ }
}

/**
 * Registra un ABONO de una compra a crédito: descuenta el monto de la caja
 * (egreso real en Tesorería vía pagarOrden) y lo acumula. Al saldar el total
 * (Σ abonos ≥ total) la orden pasa a `por_recibir` (Pendiente por recepción).
 */
export async function registrarAbono(
  o: Orden,
  monto: number,
  cajaId: string,
  moneda: string,
  nota: string | null,
  actorEmail: string,
  actorName: string | null,
  factura?: File | null,
): Promise<{ orden: Orden; abono: AbonoCredito }> {
  validarPagoTecnologico(o, [moneda]);
  if (o.estado !== 'cuenta_abierta') throw new Error('Solo se abonan órdenes a crédito con cuenta abierta.');
  if (!cajaId) throw new Error('Elegí la caja del abono.');
  const m = Math.round((Number(monto) || 0) * 100) / 100;
  if (m <= 0) throw new Error('Indicá el monto del abono.');

  // Egreso real en Tesorería (valida saldo) casado con la orden.
  const mov = await pagarOrden({
    cajaId, ordenId: o.id, monto: m,
    concepto: `Abono crédito ${o.oc_codigo ?? o.codigo}`,
    actor: actorEmail, actorName: actorName ?? null,
  });

  // Comprobante del abono (opcional, reusa el storage de adjuntos de la OC).
  let comprobantePath: string | null = null, comprobanteNombre: string | null = null;
  if (factura) { comprobantePath = await subirAdjuntoOc(o.id, factura, 'factura'); comprobanteNombre = factura.name; }

  const { data: prev } = await supabase.from('abonos_credito').select('monto').eq('orden_id', o.id);
  const previo = (prev ?? []).reduce((a, r) => a + Number((r as { monto: number }).monto), 0);
  const acumulado = Math.round((previo + m) * 100) / 100;
  const saldoRestante = Math.round((Number(o.total) - acumulado) * 100) / 100;

  const { data: ab, error: abErr } = await supabase
    .from('abonos_credito')
    .insert({
      orden_id: o.id, monto: m, moneda, caja_id: cajaId, caja_mov_id: mov.id,
      saldo_restante: saldoRestante, actor: actorEmail, actor_name: actorName ?? null, nota: nota?.trim() || null,
      comprobante_path: comprobantePath, comprobante_nombre: comprobanteNombre,
    })
    .select('*')
    .single();
  if (abErr) throw abErr;

  const saldado = acumulado >= Number(o.total) - 0.01;
  // No se cambia de estado automáticamente al saldar (ver registrarAbonoMulti).
  const patch = {
    abonado_total: acumulado,
    historial: appendHistorial(o, saldado ? 'credito_saldado' : 'abono', actorEmail, { monto: m, saldo_restante: saldoRestante }),
  };
  const { data, error } = await supabase.from(TABLE).update(patch).eq('id', o.id).select('*').single();
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  return { orden: data as Orden, abono: ab as AbonoCredito };
}

export interface AbonoLeg {
  cajaId: string;
  cuenta: CuentaCaja;
  moneda: string;
  monto: number;        // en su propia moneda
  montoUsd: number;     // equivalente USD (para acumular contra el total)
}
export interface RegistrarAbonoMultiInput {
  orden: Orden;
  legs: AbonoLeg[];
  nota?: string | null;
  factura?: File | null;
  /** Comisión bancaria: egreso EXTRA de la caja (no reduce la deuda de la OC). */
  comision?: { cajaId: string; cuenta: CuentaCaja; moneda: string; monto: number } | null;
  actorEmail: string;
  actorName?: string | null;
}

/**
 * Abono MULTIPAGO de una compra a crédito desde Tesorería: una pata por moneda
 * (USDT, Bs, USD físico…), cada una descontada de su saldo real (`caja_saldos`).
 * El abono acumulado se mide en USD (equivalente con la tasa del día). Al saldar
 * el total, la orden pasa a `recibida` (si ya llegó) o `por_recibir`.
 */
export async function registrarAbonoMulti(input: RegistrarAbonoMultiInput): Promise<{ orden: Orden; abono: AbonoCredito }> {
  const { orden: o } = input;
  validarPagoTecnologico(o, (input.legs ?? []).map((l) => l.moneda));
  if (o.estado !== 'cuenta_abierta') throw new Error('Solo se abonan órdenes a crédito con cuenta abierta.');
  const legs = (input.legs ?? []).filter((l) => l.cajaId && l.moneda && (Number(l.monto) || 0) > 0);
  if (!legs.length) throw new Error('Indicá al menos un monto a abonar.');
  const abonoUsd = Math.round(legs.reduce((a, l) => a + (Number(l.montoUsd) || 0), 0) * 100) / 100;
  if (abonoUsd <= 0) throw new Error('El abono debe ser mayor que 0.');

  // Un egreso por moneda (cada uno valida su saldo).
  const movIds: string[] = [];
  for (const leg of legs) {
    const mov = await egresarDivisa({
      cajaId: leg.cajaId, cuenta: leg.cuenta, moneda: leg.moneda, monto: leg.monto,
      concepto: `Abono crédito ${o.oc_codigo ?? o.codigo} · ${leg.moneda}`, categoria: 'pago_oc', refOrdenId: o.id,
      actor: input.actorEmail, actorName: input.actorName ?? null,
    });
    movIds.push(mov.id);
  }

  // Comisión bancaria (opcional): egreso EXTRA de la caja, NO cuenta para la deuda.
  const comMonto = input.comision ? Math.round((Number(input.comision.monto) || 0) * 100) / 100 : 0;
  if (input.comision && comMonto > 0) {
    await egresarDivisa({
      cajaId: input.comision.cajaId, cuenta: input.comision.cuenta, moneda: input.comision.moneda, monto: comMonto,
      concepto: `Comisión bancaria · abono crédito ${o.oc_codigo ?? o.codigo}`, categoria: 'comision_bancaria', refOrdenId: o.id,
      actor: input.actorEmail, actorName: input.actorName ?? null,
    });
  }

  let comprobantePath: string | null = null, comprobanteNombre: string | null = null;
  if (input.factura) { comprobantePath = await subirAdjuntoOc(o.id, input.factura, 'factura'); comprobanteNombre = input.factura.name; }

  const { data: prev } = await supabase.from('abonos_credito').select('monto').eq('orden_id', o.id);
  const previo = (prev ?? []).reduce((a, r) => a + Number((r as { monto: number }).monto), 0);
  const acumulado = Math.round((previo + abonoUsd) * 100) / 100;
  const saldoRestante = Math.round((Number(o.total) - acumulado) * 100) / 100;
  const detalle = legs.map((l) => `${l.monto} ${l.moneda}`).join(' + ');

  const { data: ab, error: abErr } = await supabase
    .from('abonos_credito')
    .insert({
      orden_id: o.id, monto: abonoUsd, moneda: 'USD', caja_id: legs[0].cajaId, caja_mov_id: movIds[0] ?? null,
      saldo_restante: saldoRestante, actor: input.actorEmail, actor_name: input.actorName ?? null,
      nota: [input.nota?.trim(), `Multipago: ${detalle}`].filter(Boolean).join(' · '),
      comprobante_path: comprobantePath, comprobante_nombre: comprobanteNombre,
      comision_monto: comMonto > 0 ? comMonto : null,
      comision_moneda: comMonto > 0 ? (input.comision?.moneda ?? null) : null,
    })
    .select('*')
    .single();
  if (abErr) throw abErr;

  const saldado = acumulado >= Number(o.total) - 0.01;
  // No saltamos de estado automáticamente: el crédito queda saldado pero la
  // orden sigue como `cuenta_abierta` (resaltada en Compras). El analista decide
  // enviarla a recepción o finalizarla (si ya llegó) desde el detalle.
  const patch = {
    abonado_total: acumulado,
    historial: appendHistorial(o, saldado ? 'credito_saldado' : 'abono', input.actorEmail, { monto: abonoUsd, saldo_restante: saldoRestante, multipago: legs.map((l) => ({ moneda: l.moneda, monto: l.monto })) }),
  };
  const { data, error } = await supabase.from(TABLE).update(patch).eq('id', o.id).select('*').single();
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  return { orden: data as Orden, abono: ab as AbonoCredito };
}

/** Traza de abonos de una orden a crédito (orden cronológico). */
export async function listAbonos(ordenId: string): Promise<AbonoCredito[]> {
  const { data, error } = await supabase
    .from('abonos_credito')
    .select('*')
    .eq('orden_id', ordenId)
    .order('at', { ascending: true });
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  return (data ?? []) as AbonoCredito[];
}


/** Solo devuelve las salidas de repuestos que todavía no tienen una reversa. */
export async function repuestosPendientesDeReversa(ordenId: string) {
  const { data, error } = await supabase.from('movimientos')
    .select('producto_id, almacen, delta')
    .eq('ref_id', ordenId).in('ref_tipo', ['servicio', 'servicio_reversa']);
  if (error) throw error;

  const saldos = new Map<string, { producto_id: string; almacen: string; delta: number }>();
  for (const movimiento of data ?? []) {
    if (!movimiento.producto_id || !movimiento.almacen) continue;
    const key = JSON.stringify([movimiento.producto_id, movimiento.almacen]);
    const saldo = saldos.get(key) ?? { producto_id: movimiento.producto_id, almacen: movimiento.almacen, delta: 0 };
    saldo.delta -= Number(movimiento.delta) || 0;
    saldos.set(key, saldo);
  }
  return [...saldos.values()].filter((saldo) => saldo.delta > 0);
}
export async function reabrirOrdenCancelada(id: string, motivo: string): Promise<void> {
  const { error } = await supabase.rpc('reabrir_orden_cancelada', {
    p_orden_id: id,
    p_motivo: motivo.trim(),
  });
  if (error) throw new Error(error.message);
}

export async function cancelarOrden(
  o: Orden,
  actorEmail: string,
  motivo: string
): Promise<Orden> {
  if (!['pendiente', 'aprobada', 'revision_almacen'].includes(o.estado))
    throw new Error('Solo se cancelan órdenes pendientes o aprobadas');
  if (!motivo.trim()) throw new Error('Debes indicar un motivo');
  const patch = {
    estado: 'cancelada' as EstadoOrden,
    historial: appendHistorial(o, 'cancelada', actorEmail, { motivo }),
  };
  const { data, error } = await supabase
    .from(TABLE)
    .update(patch)
    .eq('id', o.id)
    .eq('estado', o.estado)
    .select('*')
    .single();
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  const ordenActualizada = data as Orden;

  // Si la solicitud de servicio está vinculada a Control de Maquinaria, eliminar la orden en maquinaria
  await eliminarMaquinariaOrdenDeCompra(o.id, o.notas);

  return ordenActualizada;
}

/**
 * Al cancelarse o anularse una solicitud de servicio en Compras, si está vinculada a una
 * orden de servicio en Control de Maquinaria, elimina la orden de servicio en maquinaria
 * (con sus fotos y restableciendo el estado del equipo a través del trigger en base de datos).
 */
export async function eliminarMaquinariaOrdenDeCompra(compraId: string, notas?: string | null): Promise<void> {
  try {
    // 1. Buscar por orden_compra_id
    let { data: ordenesMaq } = await supabase
      .from('maquinaria_ordenes_servicio')
      .select('id, codigo')
      .eq('orden_compra_id', compraId);

    // Fallback: si no vino por orden_compra_id, buscar por código de OS en notas (ej. "Orden de servicio OS-2026-0045")
    if ((!ordenesMaq || ordenesMaq.length === 0) && notas) {
      const match = notas.match(/Orden de servicio (OS-\d{4}-\d+)/i);
      if (match && match[1]) {
        const { data: porCodigo } = await supabase
          .from('maquinaria_ordenes_servicio')
          .select('id, codigo')
          .eq('codigo', match[1]);
        if (porCodigo && porCodigo.length > 0) {
          ordenesMaq = porCodigo;
        }
      }
    }

    if (!ordenesMaq || ordenesMaq.length === 0) return;

    for (const maq of ordenesMaq) {
      // 1. Obtener fotos antes de borrar
      const { data: fotos } = await supabase
        .from('maquinaria_os_fotos')
        .select('path')
        .eq('orden_id', maq.id);

      // 2. Borrar la orden de maquinaria (trg_maquinaria_os_al_borrar restaura el estado del equipo)
      const { error: errDel } = await supabase
        .from('maquinaria_ordenes_servicio')
        .delete()
        .eq('id', maq.id);

      if (!errDel) {
        if (fotos && fotos.length > 0) {
          const paths = fotos.map((f) => f.path).filter(Boolean);
          if (paths.length > 0) {
            await supabase.storage.from('maquinaria-os-fotos').remove(paths).catch(() => undefined);
          }
        }
        notify(`🔧 Orden de servicio ${maq.codigo} eliminada en Maquinaria al cancelarse en Compras`, 'info', {
          link: '#/app/maquinaria',
        });
      }
    }
  } catch (errMaq) {
    console.warn('Error al eliminar orden de servicio en maquinaria al cancelar en compras:', errMaq);
  }
}

/**
 * Anula una OC ANTES de que mueva dinero o inventario: pendiente de aprobación
 * (`oc_creada`), ya confirmada por el gerente y aún sin pagar (`confirmada_metodo`,
 * `oc_aprobada`), pendiente de recepción (`por_recibir`) o a crédito sin abonos
 * (`cuenta_abierta`). Estado terminal `anulada` (rojo). No mueve inventario ni caja.
 * No se puede anular si ya se pagó/recibió (habría que revertir el movimiento).
 */
const ESTADOS_ANULABLES: EstadoOrden[] = ['oc_creada', 'confirmada_metodo', 'oc_aprobada', 'por_recibir', 'cuenta_abierta'];
export async function anularOrden(
  o: Orden,
  actorEmail: string,
  motivo: string
): Promise<Orden> {
  if (!ESTADOS_ANULABLES.includes(o.estado))
    throw new Error('Solo se puede anular una OC antes de pagarse o recibirse.');
  if (o.estado === 'cuenta_abierta' && (Number(o.abonado_total) || 0) > 0)
    throw new Error('No se puede anular: el crédito ya tiene abonos pagados. Revertí los abonos primero.');
  if (!motivo.trim()) throw new Error('Debes indicar un motivo');
  const patch = {
    estado: 'anulada' as EstadoOrden,
    historial: appendHistorial(o, 'anulada', actorEmail, { motivo }),
  };
  const { data, error } = await supabase
    .from(TABLE)
    .update(patch)
    .eq('id', o.id)
    .select('*')
    .single();
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  const ordenActualizada = data as Orden;

  // Si era una orden vinculada a Control de Maquinaria, eliminarla en maquinaria
  await eliminarMaquinariaOrdenDeCompra(o.id, o.notas);

  return ordenActualizada;
}

/**
 * "Modificar" una OC pendiente de aprobación del gerente: la devuelve a la etapa
 * de ofertas (`aprobada` · Pendiente · cargar ofertas) y reabre todas las ofertas
 * para volver a elegir la ganadora. Limpia el proveedor y la condición ya casados.
 */
/**
 * Vuelve a la etapa de ofertas para re-elegir la ganadora. Desde «OC creada» (por aprobar) es
 * «Modificar OC». Desde «Confirmada (indicar método de pago)» es CAMBIAR DE PROVEEDOR (20-10-2026):
 * se vuelve a cotizar, se escoge la nueva cotización y el Gerente la confirma de nuevo; ahí el MOTIVO
 * es obligatorio y el evento «oc_reabierta» deja en la traza quién, cuándo, el proveedor anterior,
 * el motivo, el total y la confirmación del Gerente que se anula (que también se limpia de la OC,
 * igual que el teléfono de administración, que era del proveedor anterior).
 * 07-11-2026 (pedido de la administradora): también desde «Confirmada pagar» (pendiente por pagar),
 * mientras Tesorería no haya pagado nada ni se haya hecho la retención: se borra el método de pago
 * indicado (era del proveedor anterior), la OC sale de Tesorería y se vuelve a aprobar.
 */
export async function reabrirOcAOfertas(
  o: Orden,
  actorEmail: string,
  motivo?: string,
): Promise<Orden> {
  if (o.estado !== 'oc_creada' && o.estado !== 'confirmada_metodo' && o.estado !== 'oc_aprobada')
    throw new Error('Solo se reabre una OC pendiente de aprobación, pendiente de método de pago o pendiente por pagar');
  const cambioProveedor = o.estado === 'confirmada_metodo' || o.estado === 'oc_aprobada';
  const desdePorPagar = o.estado === 'oc_aprobada';
  if (cambioProveedor) {
    const errMotivo = errorMotivoCambio(motivo);
    if (errMotivo) throw new Error(errMotivo);
  }
  if (desdePorPagar) {
    if (o.retencion_hecha_en)
      throw new Error('Esta OC ya tiene la retención hecha al proveedor actual: no se puede cambiar de proveedor.');
    // ¿Tesorería ya le pagó algo? (un reembolso no es pago)
    const { data: pagos, error: pagosErr } = await supabase.from('movimientos_caja').select('id')
      .eq('ref_orden_id', o.id).or('categoria.is.null,categoria.neq.reembolso_oc').limit(1);
    if (pagosErr) throw pagosErr;
    if (pagos?.length) throw new Error('Tesorería ya registró un pago de esta OC: no se puede cambiar de proveedor.');
  }
  // Reabrir todas las ofertas (la aceptada y las descartadas) para re-elegir.
  // En una sub-OC (hija) las ofertas viven en la MADRE: se reabre solo la de SU proveedor
  // (las de los demás proveedores respaldan a las otras hijas). Antes se buscaban por el
  // id de la hija, no había ninguna, y la oferta quedaba 'aceptada' para siempre.
  // Una hija sin proveedor no tiene oferta que reabrir: no se toca ninguna de la madre.
  if (!o.parent_orden_id || o.proveedor_id) {
    let reopen = supabase
      .from('ofertas_proveedor')
      .update({ estado: 'pendiente', motivo_descarte: null, decidida_por_email: null, decidida_en: null })
      .eq('orden_id', o.parent_orden_id ?? o.id)
      .in('estado', ['aceptada', 'descartada']);
    if (o.parent_orden_id && o.proveedor_id) reopen = reopen.eq('proveedor_id', o.proveedor_id);
    const { error: reopenErr } = await reopen;
    if (reopenErr) throw reopenErr;
  }
  const refs = cambioProveedor ? await refsProveedores([o.proveedor_id]) : null;
  const patch = {
    estado: 'aprobada' as EstadoOrden,
    proveedor_id: null,
    condiciones_pago: null,
    oc_creada_por: null,
    oc_creada_en: null,
    ...(cambioProveedor ? { oc_aprobada_por: null, oc_aprobada_en: null, numero_administracion: null } : {}),
    // Desde «Confirmada pagar»: el método de pago y los datos del beneficiario eran del proveedor anterior.
    ...(desdePorPagar ? {
      metodo_pago: null, metodo_pago_por: null, metodo_pago_en: null,
      comprobante_tipo: null, retencion_modo: null, retenciones: null,
      retencion_momento: null, retencion_hecha_en: null, retencion_hecha_por: null, retencion_nota: null,
      pago_qr_path: null, pago_qr_nombre: null, descuento_pago: null, entrega_modalidad: null,
    } : {}),
    historial: appendHistorial(o, 'oc_reabierta', actorEmail, cambioProveedor
      ? extrasReaperturaOc({
          anterior: (o.proveedor_id ? refs?.get(o.proveedor_id) : null) ?? { id: o.proveedor_id },
          motivo,
          desde: o.estado,
          confirmadaPor: o.oc_aprobada_por ?? null,
          confirmadaEn: o.oc_aprobada_en ?? null,
          total: Number(o.total) || 0,
          moneda: o.moneda ?? null,
        })
      : { motivo: 'Modificación: volver a elegir oferta' }),
  };
  const { data, error } = await supabase
    .from(TABLE)
    .update(patch)
    .eq('id', o.id)
    .select('*')
    .single();
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  return data as Orden;
}

export async function desistirProveedor(
  o: Orden,
  actorEmail: string,
  motivo: string
): Promise<Orden> {
  if (o.estado !== 'aprobada')
    throw new Error('Solo se registra desistimiento sobre órdenes aprobadas');
  if (!motivo.trim()) throw new Error('Debes indicar por qué no cumplió el proveedor');

  // 1) Reabrir las ofertas previamente descartadas para que el jefe pueda re-elegir.
  const { error: reopenErr } = await supabase
    .from('ofertas_proveedor')
    .update({ estado: 'pendiente', motivo_descarte: null, decidida_por_email: null, decidida_en: null })
    .eq('orden_id', o.id)
    .eq('estado', 'descartada');
  if (reopenErr) throw reopenErr;

  // 2) Descartar la oferta aceptada (la del proveedor que desistió) con motivo.
  const { error: discardErr } = await supabase
    .from('ofertas_proveedor')
    .update({
      estado: 'descartada',
      motivo_descarte: `Proveedor desistió: ${motivo}`,
      decidida_por_email: actorEmail,
      decidida_en: new Date().toISOString(),
    })
    .eq('orden_id', o.id)
    .eq('estado', 'aceptada');
  if (discardErr) throw discardErr;

  const patch = {
    estado: 'desistida_proveedor' as EstadoOrden,
    historial: appendHistorial(o, 'desistida_proveedor', actorEmail, {
      motivo,
      proveedorAnteriorId: o.proveedor_id,
    }),
  };
  const { data, error } = await supabase
    .from(TABLE)
    .update(patch)
    .eq('id', o.id)
    .select('*')
    .single();
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  return data as Orden;
}

/* ============================================================
   FASE 1 · Trazabilidad y comparativa histórica de precios
   ============================================================ */

export interface PrecioHistorico {
  proveedor_id: string;
  proveedor_nombre: string;
  precio: number;
  cantidad: number;
  fecha: string;
  codigo_orden: string;
  estado_orden: EstadoOrden;
}

/**
 * Comparativa histórica de precios para un SKU dado, agrupada por proveedor
 * (todas las apariciones del SKU en órdenes pasadas).
 */
export async function getHistoricoPreciosPorSku(sku: string): Promise<PrecioHistorico[]> {
  const { data: ordenes, error } = await supabase
    .from(TABLE)
    .select('id, codigo, proveedor_id, items, estado, created_at')
    .order('created_at', { ascending: false });
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));

  const provIds = Array.from(
    new Set((ordenes ?? []).map((o) => o.proveedor_id).filter(Boolean))
  );
  let provMap = new Map<string, string>();
  if (provIds.length) {
    const { data: provs } = await supabase
      .from('proveedores')
      .select('id, razon_social')
      .in('id', provIds);
    provMap = new Map((provs ?? []).map((p) => [p.id as string, p.razon_social as string]));
  }

  const out: PrecioHistorico[] = [];
  for (const o of ordenes ?? []) {
    const items = (o.items ?? []) as ItemOrden[];
    for (const it of items) {
      if (it.sku === sku) {
        out.push({
          proveedor_id: o.proveedor_id,
          proveedor_nombre: provMap.get(o.proveedor_id) ?? '—',
          precio: Number(it.precio),
          cantidad: Number(it.cantidad),
          fecha: o.created_at as string,
          codigo_orden: o.codigo as string,
          estado_orden: o.estado as EstadoOrden,
        });
      }
    }
  }
  return out;
}

/* ─────────────────────────────────────────────
   Catálogos de Pedidos (botón "📒 Categorías")
   scope 'clasificacion' = clasificación del pedido
   scope 'unidad_solicitante' = unidad/área que solicita
   ───────────────────────────────────────────── */
/** 'sede_destino' = sedes / centros de acopio a los que va una salida de material (catálogo de Salidas). */
/** 'proveedor_coque' = de quién viene el coque que entra al horno (catálogo de Producción). */
/** 'corte_res' = en qué cortes se despieza una res en canal (catálogo de Recepción). */
export type ScopeCatalogoPedido = 'clasificacion' | 'unidad_solicitante' | 'servicio_categoria' | 'servicio_tipo' | 'sede_destino' | 'proveedor_coque' | 'corte_res';
export interface CatalogoPedido {
  id: string;
  scope: ScopeCatalogoPedido;
  nombre: string;
  estado: 'activo' | 'inactivo';
}

export async function listCatalogoPedido(scope: ScopeCatalogoPedido, soloActivos = false): Promise<CatalogoPedido[]> {
  let q = supabase.from('catalogos_pedido').select('id, scope, nombre, estado').eq('scope', scope).order('nombre', { ascending: true });
  if (soloActivos) q = q.eq('estado', 'activo');
  const { data, error } = await q;
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  return (data ?? []) as CatalogoPedido[];
}

export async function crearCatalogoPedido(scope: ScopeCatalogoPedido, nombre: string, actorEmail?: string | null): Promise<void> {
  const n = nombre.trim();
  if (!n) throw new Error('El nombre es obligatorio.');
  const { error } = await supabase.from('catalogos_pedido').insert({ scope, nombre: n, created_by: actorEmail ?? null });
  // Duplicado (mismo scope+nombre, case-insensitive) → no es error para el usuario.
  if (error && !String(error.message ?? '').includes('duplicate') && !String(error.code ?? '').includes('23505')) throw new Error(textoDeError(error, 'No se pudo guardar en el catálogo de pedidos.'));
}

export async function actualizarCatalogoPedido(id: string, nombre: string): Promise<void> {
  const n = nombre.trim();
  if (!n) throw new Error('El nombre no puede estar vacío.');
  const { error } = await supabase.from('catalogos_pedido').update({ nombre: n, updated_at: new Date().toISOString() }).eq('id', id);
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
}

export async function setEstadoCatalogoPedido(id: string, estado: 'activo' | 'inactivo'): Promise<void> {
  const { error } = await supabase.from('catalogos_pedido').update({ estado, updated_at: new Date().toISOString() }).eq('id', id);
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
}

/** Elimina definitivamente una entrada del catálogo (categoría/tipo/unidad). */
export async function eliminarCatalogoPedido(id: string): Promise<void> {
  const { error } = await supabase.from('catalogos_pedido').delete().eq('id', id);
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
}

/** Guarda (si no existe) la unidad/área solicitante tipeada al crear una OP. Idempotente. */
export async function ensureUnidadSolicitante(nombre: string | null | undefined, actorEmail?: string | null): Promise<void> {
  const n = (nombre ?? '').trim();
  if (!n) return;
  try { await crearCatalogoPedido('unidad_solicitante', n, actorEmail); } catch { /* no bloquear la creación de la OP */ }
}

/**
 * 05-11-2026: a dónde se entrega la compra, elegido al aceptar la cotización: LOS PINOS → almacén
 * «Los Pinos», MATANZA → «General» (el principal de Matanza). Queda en `almacen_destino`, que es lo
 * que el delivery ve como dirección de recepción, y en la trazabilidad de la orden.
 */
export async function fijarDestinoEntregaOc(o: Orden, destino: 'LOS PINOS' | 'MATANZA', actorEmail: string): Promise<void> {
  const almacen = destino === 'LOS PINOS' ? 'Los Pinos' : 'General';
  if (o.almacen_destino === almacen) return;
  const { error } = await supabase.from(TABLE).update({
    almacen_destino: almacen,
    historial: appendHistorial(o, 'destino_entrega', actorEmail, { antes: o.almacen_destino ?? null, despues: almacen, destino }),
  }).eq('id', o.id);
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
}

/** Qué falta para marcar pagada sin caja (null = bien). */
export function errorPagoSinCaja(motivo: string | null | undefined): string | null {
  return (motivo ?? '').trim().length < 5 ? 'Escribe por qué no se descuenta dinero de ninguna caja (mínimo 5 letras).' : null;
}

/**
 * 06-11-2026 (pedido de la administradora): Tesorería marca la OC como PAGADA sin descontar
 * saldo de ninguna caja —la pagó otra empresa, un tercero, ya estaba pagada fuera del sistema…—
 * con el motivo. No crea movimiento de caja. Sigue el flujo de siempre: queda «pagada», la ve
 * el delivery y se recibe en el almacén. Si es por Factura, se marca en Retenciones igual que un pago.
 */
export async function marcarPagadaSinCaja(input: { orden: Orden; motivo: string; factura?: File | null; actorEmail: string }): Promise<Orden> {
  const { orden: o } = input;
  if (o.estado !== 'oc_aprobada' && o.estado !== 'confirmada_metodo')
    throw new Error('Solo se marcan pagadas las órdenes confirmadas por el Gerente.');
  const err = errorPagoSinCaja(input.motivo);
  if (err) throw new Error(err);
  const motivo = input.motivo.trim();
  let facturaPath: string | null = null, facturaNombre: string | null = null;
  if (input.factura) { facturaPath = await subirAdjuntoOc(o.id, input.factura, 'pago'); facturaNombre = input.factura.name; }
  const ahora = new Date().toISOString();
  const patch = {
    estado: 'pagada' as EstadoOrden,
    pagada_por: input.actorEmail,
    pagada_en: ahora,
    caja_id: null,
    caja_mov_id: null,
    pago_sin_caja_motivo: motivo,
    ...(facturaPath ? { factura_path: facturaPath, factura_nombre: facturaNombre } : {}),
    ...(o.comprobante_tipo === 'factura' ? { retencion_pagada: true, retencion_pagada_en: ahora } : {}),
    historial: appendHistorial(o, 'pagada_sin_caja', input.actorEmail, { oc_codigo: o.oc_codigo, motivo, total: o.total }),
  };
  const { data, error } = await supabase.from(TABLE).update(patch).eq('id', o.id).select('*').single();
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  return data as Orden;
}

/**
 * 06-11-2026 (pedido de la administradora): la OC pagada espera en «Pendientes por recibir»
 * hasta que el analista confirma el retiro y quién entrega (Delivery, Carga pesada o Con
 * entrega a domicilio). Recién entonces la ve la flota que toca. Queda en la trazabilidad.
 */
export async function confirmarRetiroOc(o: Orden, modalidad: EntregaModalidad, actorEmail: string, retiroMotorizado?: RetiroMotorizado | null): Promise<Orden> {
  if (o.estado !== 'pagada') throw new Error('Solo se confirma el retiro de una orden pagada.');
  if (o.recibida_en) throw new Error('Esta orden ya se recibió en el almacén.');
  if (o.retiro_confirmado_en) throw new Error('El retiro de esta orden ya estaba confirmado.');
  const ahora = new Date().toISOString();
  const patch = {
    entrega_modalidad: modalidad,
    retiro_confirmado_en: ahora,
    retiro_confirmado_por: actorEmail,
    historial: appendHistorial(o, 'retiro_confirmado', actorEmail, { motivo: etiquetaEntrega(modalidad), entrega_modalidad: modalidad, retiro_motorizado: modalidad === 'delivery' ? retiroMotorizado : null }),
  };
  const { data, error } = await supabase.from(TABLE).update(patch).eq('id', o.id).is('retiro_confirmado_en', null).select('*').maybeSingle();
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  if (!data) throw new Error('Otra persona ya confirmó el retiro de esta orden. Recarga para verla.');
  return data as Orden;
}

/**
 * 25/11/2026 · Reelegir tipo de transporte / modalidad de entrega:
 * Permite a Compras o Administrador reelegir o corregir la modalidad de entrega
 * ('delivery', 'carga_pesada' o 'proveedor') en cualquier OC no recibida.
 * Si ya estaba asignada o tomada en delivery o carga pesada, cancela el pedido previo para que
 * quede inmediatamente disponible en la nueva modalidad.
 */
export async function reelegirModalidadEntregaOc(
  o: Orden,
  modalidad: EntregaModalidad,
  actorEmail: string,
  motivo?: string
): Promise<Orden> {
  if (o.recibida_en) throw new Error('No se puede cambiar el transporte de una orden que ya fue recibida.');
  const ahora = new Date().toISOString();

  // La base valida evidencias y cancela el Delivery en la misma transacción del cambio.
  // Nunca desasignar primero: un fallo posterior dejaría una orden sin conductor.

  // 2. Actualizar la orden con la nueva modalidad y registrar en historial
  const updatePayload: Record<string, unknown> = {
    entrega_modalidad: modalidad,
    historial: appendHistorial(o, 'modalidad_cambiada', actorEmail, {
      modalidad,
      antes: o.entrega_modalidad ?? null,
      motivo: motivo ? `${etiquetaEntrega(modalidad)} · ${motivo}` : etiquetaEntrega(modalidad),
    }),
  };

  // Si la orden ya está pagada (o tenía retiro confirmado), refrescamos retiro_confirmado_en para reactivar avisos
  if (o.estado === 'pagada' || o.retiro_confirmado_en) {
    updatePayload.retiro_confirmado_en = ahora;
    updatePayload.retiro_confirmado_por = actorEmail;
  }

  const { data, error } = await supabase.from(TABLE).update(updatePayload).eq('id', o.id).select('*');
  if (error) throw new Error(textoDeError(error, 'Error en la operación de órdenes de compra.'));
  const r = (data ?? [])[0] as Orden | undefined;
  if (!r) throw new Error('No se pudo reelegir el transporte de la orden.');
  return r;
}
