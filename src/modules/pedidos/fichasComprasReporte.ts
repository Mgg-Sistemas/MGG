import type { jsPDF } from 'jspdf';
import type { default as autoTable } from 'jspdf-autotable';
import { dateTime, montoMoneda } from '@/shared/lib/format';
import { pdfSafe } from '@/shared/lib/pdfSafe';
import { BANCOS_VE } from '@/shared/lib/bancos';
import type { AbonoCredito, DetalleServicioItem, ItemOrden, OfertaProveedor, Orden, PagoMetodo } from '@/shared/lib/types';
import type { ResumenReporteCompras } from './comprasMoldeable';
import { rotuloAnticipo } from './formatoAnticipo';
import { resolverTasaOrdenPago } from './ordenPagoTxt';
import { resumenTasaGuardada, type MetadataTasaCotizacion } from './tasaCotizacion';

type Registro = Record<string, unknown>;
type Credito = ResumenReporteCompras['cuentasCredito'][number];
type Fila = [string, string];
type Color = [number, number, number];
type Origen = 'oc' | 'cd' | 'sd';

export interface CotizacionFichaDetalle {
  indice: number;
  elegida: boolean;
  proveedor: string;
  estado: string;
  registrada: string;
  decision: string;
  elegidaPor?: string;
  precioBcv: string;
  precioBcvBs?: string;
  precioDivisa: string;
  monedaOriginal: string;
  tasaBcvUsd: string;
  tasaBcvEur: string;
  entregaPrometida: string;
  condicionPago: string;
  anticipo: string;
  iva: string;
  igtf: string;
  descuento: string;
  notas: string;
  motivoDescarte: string;
  adjuntos: string;
  items: { num: string; sku: string; nombre: string; cantidad: string; unitario: string; subtotal: string; subtotalBs?: string; finalidad: string }[];
}

export interface OcDetalleFicha {
  refSolicitud: string;
  fechaSolicitud: string;
  emitida: string;
  urgente: boolean;
  esCuentaAbierta: boolean;
  llevaAnticipo: boolean;
  justificacionSeleccion: string;
  proveedorLineas: string[];
  solicitudFilas: Fila[];
  /** Campos directos estilo WhatsApp «ORDEN PARA PAGAR» (opcionales para compatibilidad con fixtures). */
  resumenWhatsapp?: {
    solicita?: string;
    autorizo?: string;
    aprobadaEl?: string;
    analista?: string;
    entrega?: string;
    detalle?: string;
    nota?: string;
    totalUsd?: string;
    totalBs?: string;
    tasaBcvTxt?: string;
    tasaEtiqueta?: string;
    analistaEscogio?: string;
    datosPagoBloques?: { titulo: string; lineas: string[] }[];
  };
  itemsOC: { num: string; sku: string; nombre: string; cantidad: string; unitario: string; subtotal: string; subtotalBs?: string; finalidad: string }[];
  itemsCS: { num: string; parte: string; descripcion: string; monto: string }[];
  pagoFilas: Fila[];
  abonosFilas: Fila[];
  cotizaciones: CotizacionFichaDetalle[];
  historialFilas: Fila[];
}

export interface FichaCompraReporte {
  codigo: string;
  tipo: string;
  estado?: string;
  fecha?: string;
  proveedor?: string;
  total?: string;
  cotizacionesCount?: number;
  ocDetalle?: OcDetalleFicha;
  secciones: { titulo: string; filas: Fila[]; elegida?: boolean }[];
}

export function referenciasCompras(ids: string[]) {
  const referencias = new Map<string, { origen: Origen; id: string }>();
  for (const fila of ids) {
    const match = /^(?:cred-)?(oc|oci|cd|sd)-([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})(?:-\d+)?$/i.exec(fila);
    if (!match) continue;
    const origen = (match[1] === 'oci' ? 'oc' : match[1]) as Origen;
    const id = match[2];
    referencias.set(`${origen}-${id}`, { origen, id });
  }
  return [...referencias.values()];
}

async function buscar<T>(tabla: string, campo: string, valores: string[], columnas = '*'): Promise<T[]> {
  const resultado: T[] = [];
  const unicos = [...new Set(valores.filter(Boolean))];
  if (!unicos.length) return resultado;
  const { supabase } = await import('@/shared/lib/supabase');
  for (let i = 0; i < unicos.length; i += 30) {
    // Algunos pedidos tienen muchas cotizaciones. Pagina también los resultados de cada lote.
    for (let desde = 0; ; desde += 500) {
      const { data, error } = await supabase.from(tabla).select(columnas)
        .in(campo, unicos.slice(i, i + 30)).order('id').range(desde, desde + 499);
      if (error) throw new Error(`No se pudo cargar el detalle de compras (${tabla}): ${error.message}`);
      resultado.push(...(data as unknown as T[] ?? []));
      if ((data?.length ?? 0) < 500) break;
    }
  }
  return resultado;
}

const fecha = (valor?: string | null) => valor ? dateTime(valor) : '';
const fechaVE = (iso?: string | null): string => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return fecha(iso);
  return d.toLocaleString('es-VE', {
    timeZone: 'America/Caracas', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true,
  });
};
const texto = (valor: unknown) => pdfSafe(Array.isArray(valor) ? valor.join(' · ') : valor == null ? '' : String(valor));
const capitalizar = (valor: string) => valor ? valor.charAt(0).toUpperCase() + valor.slice(1) : '';
const monto = (valor: unknown, moneda: unknown = 'USD') => valor == null || valor === '' ? '' : montoMoneda(Number(valor), String(moneda || 'USD'));
const registro = (dato: unknown) => dato as Registro;
const ordenarFecha = (a: string, b: string) => String(a ?? '').localeCompare(String(b ?? ''));
const fechaActor = (momento?: string | null, actor?: string | null) => [fecha(momento), actor].filter(Boolean).join(' · ');

const numFmt = (n: number) => (Number(n) || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const tasaFmt = (t: number) => t.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
/** En DETALLADO + COTIZACIONES los montos en Bs SOLO se muestran si el pago es por Pago móvil o Transferencia. */
export function mostrarBsEnFichaCompras(metodos: PagoMetodo[] | null | undefined): boolean {
  return (metodos ?? []).some((m) => m.metodo === 'pago_movil' || m.metodo === 'transferencia');
}
const bsDeUsd = (val: unknown, tasaBcv: number, moneda?: string | null): string => {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0 || !(tasaBcv > 0)) return '';
  if (String(moneda || 'USD').toUpperCase() === 'BS') return '';
  return `Bs ${numFmt(Math.round(n * tasaBcv * 100) / 100)}`;
};

const ENTREGAS: Record<string, string> = {
  delivery: 'Delivery',
  retiro_tienda: 'Retiro en tienda',
  retiro: 'Retiro en tienda',
  carga_pesada: 'Carga pesada',
  proveedor_domicilio: 'Proveedor a domicilio',
  proveedor: 'Proveedor a domicilio',
  motorizado: 'Motorizado',
  sede: 'Entrega en sede',
};
const labelEntrega = (v: unknown): string => {
  const k = String(v ?? '').trim();
  if (!k) return '';
  return ENTREGAS[k.toLowerCase()] ?? capitalizar(k.replaceAll('_', ' '));
};

const METODOS_LABEL: Record<string, string> = {
  transferencia: 'Transferencia',
  pago_movil: 'Pago móvil',
  zelle: 'Zelle',
  binance_usdt: 'Binance / USDT',
  divisas_efectivo: 'Divisas en efectivo',
  efectivo_bs: 'Efectivo Bs',
  efectivo_usd: 'Efectivo USD',
  efectivo: 'Efectivo',
  punto: 'Punto de venta',
};
const labelMetodo = (m: string) => METODOS_LABEL[m] ?? capitalizar(m.replaceAll('_', ' '));

function nombreBanco(codigo?: string | null): string {
  const c = String(codigo ?? '').trim();
  if (!c) return '';
  const b = BANCOS_VE.find((x) => x.codigo === c);
  return b ? `${b.nombre} (${b.codigo})` : c;
}

function docIdentidad(valor?: string | null, rifProv?: string | null): { etiqueta: string; valor: string } | null {
  const raw = String(valor ?? '').trim() || String(rifProv ?? '').trim();
  if (!raw) return null;
  const clean = raw.toUpperCase().replace(/[\s.]/g, '');
  const m = /^([VEJGPC])?-?(\d+)-?(\d)?$/.exec(clean);
  if (!m) return { etiqueta: 'CI/RIF', valor: raw };
  const dig = m[2] + (m[3] ?? '');
  const letra = m[1] ?? (dig.length <= 8 ? 'V' : 'J');
  if (dig.length === 9) return { etiqueta: 'RIF', valor: `${letra}-${dig.slice(0, 8)}-${dig.slice(8)}` };
  if (letra === 'V' || letra === 'E') return { etiqueta: 'CI', valor: `${letra}-${dig}` };
  if (letra === 'P') return { etiqueta: 'Pasaporte', valor: `P-${dig}` };
  return { etiqueta: 'RIF', valor: `${letra}-${dig}` };
}

function bloquesDatosPago(metodos: PagoMetodo[] | null | undefined, tasaBcv: number, rifProv?: string | null): { titulo: string; lineas: string[] }[] {
  const lista = metodos ?? [];
  const partido = lista.length > 1;
  return lista.map((m) => {
    const d = (m.datos ?? {}) as Record<string, string>;
    const imp = Number(m.monto) || 0;
    let sufijo = '';
    if (partido && imp > 0) {
      if (String(m.moneda || '').toUpperCase() === 'BS') {
        sufijo = tasaBcv > 0
          ? ` · Bs ${numFmt(Math.round(imp * tasaBcv * 100) / 100)} ($${numFmt(imp)})`
          : ` · $${numFmt(imp)} en Bs`;
      } else {
        sufijo = ` · ${m.moneda || 'USD'} ${numFmt(imp)}`;
      }
    }
    const lineas: string[] = [];
    const add = (et: string, v?: string | null) => { if (v && String(v).trim()) lineas.push(`${et}: ${String(v).trim()}`); };
    const addDoc = (v?: string | null) => { const x = docIdentidad(v, rifProv); if (x) lineas.push(`${x.etiqueta}: ${x.valor}`); };
    if (m.metodo === 'transferencia') {
      add('Titular', d.nombre);
      addDoc(d.ci);
      add('Banco', nombreBanco(d.banco));
      add('Cuenta', d.cuenta);
    } else if (m.metodo === 'pago_movil') {
      add('Banco', nombreBanco(d.banco));
      addDoc(d.ci_rif);
      add('Tlf', d.telefono);
    } else if (m.metodo === 'zelle') {
      add('Titular', d.nombre);
      add('Correo', d.email);
    } else if (m.metodo === 'binance_usdt') {
      add('Correo/ID', d.email_o_id);
    }
    return { titulo: `${labelMetodo(m.metodo)}${sufijo}`, lineas };
  });
}

function filasItems(items: ItemOrden[], moneda?: string | null): Fila[] {
  return items.map((item, i) => [
    `${i + 1}. ${item.sku || ''}`,
    [item.nombre, `Cantidad ${item.cantidad} ${item.unidad || ''}`.trim(),
      item.precio != null && `Unitario ${monto(item.precio, moneda)} · Subtotal ${monto(item.precio * item.cantidad, moneda)}`,
      item.precio_usd != null && `Unitario divisa ${monto(item.precio_usd)}`,
      registro(item).precio_eur != null && `Unitario EUR ${registro(item).precio_eur}`, item.finalidad].filter(Boolean).join('\n'),
  ]);
}

function mapItemsTabla(items: ItemOrden[], moneda?: string | null, tasaBcv = 0) {
  return items.map((item, i) => {
    const cant = Number(item.cantidad) || 0;
    const precioBase = item.precio != null ? Number(item.precio) : item.precio_usd != null ? Number(item.precio_usd) : null;
    const subNum = precioBase != null ? Math.round(precioBase * cant * 100) / 100 : null;
    return {
      num: String(i + 1),
      sku: texto(item.sku || '—'),
      nombre: texto(item.nombre),
      cantidad: `${item.cantidad} ${item.unidad || ''}`.trim(),
      unitario: item.precio != null ? monto(item.precio, moneda) : item.precio_usd != null ? monto(item.precio_usd) : '—',
      subtotal: item.precio != null ? monto(item.precio * cant, moneda) : item.precio_usd != null ? monto(item.precio_usd * cant) : '—',
      subtotalBs: subNum != null ? bsDeUsd(subNum, tasaBcv, item.precio != null ? moneda : 'USD') : '',
      finalidad: texto(item.finalidad || ''),
    };
  });
}

const medio = (p: PagoMetodo) => `${labelMetodo(p.metodo)} · ${p.moneda === 'USDT' ? `USDT ${p.monto}` : monto(p.monto, p.moneda)}`;

export async function cargarFichasCompras(ids: string[], creditos: Credito[], reglas: {
  solicitud: (orden: Orden) => string;
  fuentesOfertas: (orden: Orden) => string[];
  prepararOfertas?: (orden: Orden, ofertas: OfertaProveedor[]) => OfertaProveedor[];
  abonosServiciosPorId: boolean;
  ofertaElegida: (orden: Orden, ofertas: OfertaProveedor[]) => OfertaProveedor | null;
  tasaBcv?: number;
}): Promise<FichaCompraReporte[]> {
  const tasaBcvGlobal = Number(reglas.tasaBcv) || 0;
  const refs = referenciasCompras([...ids, ...creditos.map((c) => c.id)]);
  const idsDe = (origen: Origen) => refs.filter((r) => r.origen === origen).map((r) => r.id);
  const [ordenes, compras, servicios] = await Promise.all([
    buscar<Orden>('ordenes', 'id', idsDe('oc')),
    buscar<Registro>('compras_directas', 'id', idsDe('cd')),
    buscar<Registro>('servicios_directos', 'id', idsDe('sd')),
  ]);
  const porId = new Map(ordenes.map((o) => [o.id, o]));
  const padres = await buscar<Pick<Orden, 'id' | 'codigo' | 'created_at'>>('ordenes', 'id',
    ordenes.map(reglas.solicitud).filter((id) => !porId.has(id)), 'id,codigo,created_at');
  const solicitudes = new Map([...ordenes, ...padres].map((o) => [o.id, o]));
  const [ofertas, abonos, abonosServicios, abonosCuentas] = await Promise.all([
    buscar<OfertaProveedor>('ofertas_proveedor', 'orden_id', ordenes.flatMap(reglas.fuentesOfertas)),
    buscar<AbonoCredito>('abonos_credito', 'orden_id', ordenes.map((o) => o.id)),
    buscar<AbonoCredito & { servicio_id: string }>('servicio_directo_abonos', 'servicio_id', reglas.abonosServiciosPorId ? idsDe('sd') : []),
    buscar<AbonoCredito & { cuenta_id: string }>('cuentas_por_pagar_abonos', 'cuenta_id',
      [...ordenes.map(registro), ...servicios].flatMap((r) => r.credito_cxp_id ? [String(r.credito_cxp_id)] : [])),
  ]);
  const proveedores = await buscar<{ id: string; razon_social: string; rif?: string; telefono?: string; direccion?: string; contacto?: string }>('proveedores', 'id',
    [...ordenes, ...ofertas].flatMap((r) => r.proveedor_id ? [r.proveedor_id] : []), 'id,razon_social,rif,telefono,direccion,contacto');
  const provMap = new Map(proveedores.map((p) => [p.id, p]));
  const proveedor = new Map(proveedores.map((p) => [p.id, [p.razon_social, p.rif].filter(Boolean).join(' · ')]));
  const saldoPorId = new Map(creditos.map((c) => [c.id.replace(/^cred-/, ''), c]));
  const usuarios = await buscar<{ email: string; nombre: string; apellido?: string }>('usuarios', 'email',
    [...ordenes.flatMap((o) => [o.solicitante_email, o.oc_creada_por, o.oc_emitida_por, o.oc_aprobada_por, o.aprobada_por, o.metodo_pago_por, o.pagada_por, o.recibida_por, o.finalizada_por]),
      ...ofertas.flatMap((o) => [o.registrada_por_email, o.decidida_por_email])]
      .filter((v): v is string => Boolean(v)), 'email,nombre,apellido');
  const nombres = new Map(usuarios.map((u) => [u.email.toLowerCase(), [u.nombre, u.apellido].filter(Boolean).join(' ').toUpperCase()]));
  const quien = (email?: string | null) => {
    if (!email) return '';
    const limpio = String(email).trim();
    const mapped = nombres.get(limpio.toLowerCase());
    if (mapped) return mapped;
    return limpio.includes('@') ? limpio.split('@')[0].replace(/[._-]+/g, ' ').toUpperCase() : limpio.toUpperCase();
  };
  const fichas = new Map<string, FichaCompraReporte>();

  function tablaCredito(c: Credito | undefined, conBs: boolean): Fila[] {
    return c ? [['Cuenta a crédito', 'Abierta · saldo pendiente'],
      ['Total a crédito', monto(c.total_usd)], ['Abonado', monto(c.abonado_usd)],
      ['Saldo pendiente', conBs ? `${monto(c.saldo_usd)} · ${monto(c.saldo_bs, 'Bs')}` : monto(c.saldo_usd)]] : [];
  }

  const filasAbonos = (lista: AbonoCredito[]): Fila[] => lista
    .sort((a, b) => ordenarFecha(a.at, b.at)).map((a) => [fecha(a.at),
      [monto(a.monto, a.moneda), a.actor_name || quien(a.actor), a.nota, a.comprobante_nombre].filter(Boolean).join(' · ')]);

  for (const o of ordenes) {
    const id = `oc-${o.id}`;
    const solicitud = solicitudes.get(reglas.solicitud(o)) ?? o;
    const fuentes = reglas.fuentesOfertas(o);
    const encontradas = ofertas.filter((of) => fuentes.includes(of.orden_id));
    const cotizaciones = (reglas.prepararOfertas?.(o, encontradas) ?? encontradas)
      .sort((a, b) => ordenarFecha(a.registrada_en, b.registrada_en));
    const elegida = reglas.ofertaElegida(o, cotizaciones);
    const esServicio = o.tipo === 'servicio' || /^CS-/i.test(o.oc_codigo ?? '') || /^SS-/i.test(o.codigo);
    const datos = registro(o);
    const monedaOrden = String(o.pago_en_divisa ? 'USD' : (o.total_moneda ?? datos.moneda ?? 'USD'));
    const estadoLabel = capitalizar(o.estado.replaceAll('_', ' '));
    const provObj = provMap.get(o.proveedor_id ?? '');
    const provNombreSolo = provObj?.razon_social?.trim() || proveedor.get(o.proveedor_id ?? '') || 'Sin proveedor registrado';
    const provLabel = proveedor.get(o.proveedor_id ?? '') || '';
    const totalNum = Number(o.pago_en_divisa && o.total_divisa != null ? o.total_divisa : o.total) || 0;
    const totalLabel = monto(totalNum, monedaOrden);
    const mostrarBs = mostrarBsEnFichaCompras(o.metodo_pago as PagoMetodo[] | undefined);
    const tasaResuelta = resolverTasaOrdenPago(o, cotizaciones, tasaBcvGlobal);
    const tieneTasaPropia = typeof tasaResuelta.etiqueta === 'string' || tasaResuelta.etiqueta === true;
    const tasaOrden = (mostrarBs || tieneTasaPropia)
      ? (Number(datos.pago_tasa ?? datos.tasa_pago ?? 0) || Number(tasaResuelta.tasa) || tasaBcvGlobal)
      : 0;
    const etiquetaTasaOrden = typeof tasaResuelta.etiqueta === 'string' && tasaResuelta.etiqueta
      ? tasaResuelta.etiqueta.replace(/^tasa\s+/i, 'Tasa ')
      : tasaResuelta.etiqueta === true
        ? 'Tasa'
        : 'Tasa BCV';
    const totalBsLabel = bsDeUsd(totalNum, tasaOrden, monedaOrden);
    const cred = saldoPorId.get(id);
    const esCuentaAbierta = Boolean(cred) || o.estado === 'cuenta_abierta' || String(datos.condiciones_pago ?? '').toLowerCase().includes('crédit') || String(datos.condiciones_pago ?? '').toLowerCase().includes('credit');
    const anticipoProg = rotuloAnticipo(o.anticipo_por_pagar, Number(o.abonado_total) || 0) ?? '';
    const llevaAnticipo = Boolean(o.anticipo_monto) || Boolean(anticipoProg);

    const solPersona = String(datos.solicitante_persona ?? o.solicitante ?? '').trim() || quien(o.solicitante_email);
    const unidadSol = String(o.unidad_solicitante ?? '').trim();
    const solicitaTxt = [solPersona.toUpperCase(), unidadSol && unidadSol.toUpperCase() !== solPersona.toUpperCase() ? unidadSol.toUpperCase() : ''].filter(Boolean).join(' · ');
    const autorizoTxt = quien(o.oc_aprobada_por || o.aprobada_por);
    const aprobadaElTxt = fechaVE(o.oc_aprobada_en || o.aprobada_en);
    const analistaTxt = quien(o.oc_creada_por || o.oc_emitida_por || o.metodo_pago_por);
    const entregaTxt = labelEntrega(datos.modalidad_entrega ?? datos.entrega_modalidad ?? datos.sede_entrega);
    const detalleTxt = texto(o.finalidad || o.motivo);
    const notaTxt = texto(o.notas);

    const solicitudFilas: Fila[] = [
      ['Solicitud (SP / SS)', `${solicitud.codigo}${solicitud.created_at ? ` · ${fecha(solicitud.created_at)}` : ''}`],
      ['Solicitante', solicitaTxt || o.solicitante || o.solicitante_email || ''],
      ['Autorizó', autorizoTxt],
      ['Aprobada el', aprobadaElTxt],
      ['Analista encargado', analistaTxt],
      ['Estado actual', estadoLabel],
      ['Requerimiento', o.urgente ? 'URGENTE' : 'Normal'],
      ['Entrega', entregaTxt],
      ['Clasificación', texto(o.clasificacion)],
      ['Finalidad / Detalle', detalleTxt],
      ['Nota', notaTxt],
      ['Almacén destino', texto(o.almacen_destino)],
    ];

    const pagoFilas: Fila[] = [
      ['Total orden', [totalLabel, totalBsLabel].filter(Boolean).join(' · ')],
      ['Total en divisa', monto(o.total_divisa)],
      ['IVA', monto(o.iva_monto, monedaOrden)],
      ['IGTF', monto(o.igtf_monto, monedaOrden)],
      ['Descuento obtenido', monto(o.descuento_obtenido, monedaOrden)],
      ['Condición de pago', texto(o.condiciones_pago)],
      ['Cuenta abierta', esCuentaAbierta ? 'Sí · Cuenta abierta / Crédito' : 'No'],
      ...tablaCredito(cred, mostrarBs),
      ['Anticipo', llevaAnticipo ? 'Sí' : 'No'],
      ['Anticipo registrado', monto(o.anticipo_monto, o.anticipo_moneda)],
      ['Anticipo programado', anticipoProg],
      ['Método de pago', (o.metodo_pago ?? []).map(medio).join('\n')],
      ['Método indicado por', fechaActor(o.metodo_pago_en, quien(o.metodo_pago_por))],
      ['Pago registrado', fechaActor(o.pagada_en, quien(o.pagada_por))],
      ['Referencia de pago', texto(datos.pago_referencia ?? datos.referencia_pago)],
      [etiquetaTasaOrden, tasaOrden > 0 ? `Bs ${tasaFmt(tasaOrden)} / $` : ''],
      ['Retención', mostrarBs ? (monto(datos.retencion_monto_bs, 'Bs') || monto(o.retencion_monto)) : monto(o.retencion_monto)],
      ['Recepción', fechaActor(o.recibida_en, quien(o.recibida_por))],
      ['Nota de recepción', texto(o.nota_recepcion)],
      ['Finalización', fechaActor(o.finalizada_en, quien(o.finalizada_por))],
    ];

    const abonosFilas = filasAbonos([
      ...abonos.filter((a) => a.orden_id === o.id),
      ...abonosCuentas.filter((a) => a.cuenta_id === datos.credito_cxp_id),
    ]);

    const itemsOCMapped = mapItemsTabla(o.items ?? [], monedaOrden, tasaOrden);
    const detalleServicio = ((datos.detalle_servicio ?? []) as DetalleServicioItem[]).map((i, idx) => ({
      num: String(idx + 1),
      parte: texto(registro(i).parte ?? registro(i).nombre ?? '—'),
      descripcion: texto(i.descripcion || '—'),
      monto: monto(i.precio, monedaOrden) || '—',
    }));

    const cotizacionesDetalle: CotizacionFichaDetalle[] = cotizaciones.map((of, i) => {
      const esElegida = of.id === elegida?.id;
      const precioNum = esElegida && totalNum > 0 ? totalNum : Number(of.precio_total) || 0;
      const ofReg = registro(of);
      const ofFicha = registro(ofReg.ficha);
      const resumenCot = resumenTasaGuardada({
        metadata: (ofFicha.tasa_cotizacion as MetadataTasaCotizacion | null | undefined) ?? null,
        monedaLegado: (ofReg.moneda_cotizacion as string | null | undefined) ?? null,
        tasaUsdBcv: (ofReg.tasa_usd_bcv as number | null | undefined) ?? tasaBcvGlobal,
        tasaEurBcv: (ofReg.tasa_eur_bcv as number | null | undefined) ?? null,
      });
      const tasaCot = (resumenCot && resumenCot.tasaAplicada > 0)
        ? resumenCot.tasaAplicada
        : tasaOrden;
      const ofItems = mapItemsTabla(of.items ?? [], monedaOrden, tasaCot);
      return {
        indice: i + 1,
        elegida: esElegida,
        proveedor: provMap.get(of.proveedor_id)?.razon_social?.trim() || proveedor.get(of.proveedor_id) || 'Proveedor registrado',
        estado: capitalizar(String(of.estado || '').replaceAll('_', ' ')),
        registrada: fechaActor(of.registrada_en, quien(of.registrada_por_email)),
        decision: fechaActor(of.decidida_en, quien(of.decidida_por_email)),
        elegidaPor: quien(of.decidida_por_email) || analistaTxt,
        precioBcv: monto(precioNum, monedaOrden) || monto(of.precio_total, monedaOrden),
        precioBcvBs: bsDeUsd(precioNum, tasaCot, monedaOrden),
        precioDivisa: monto(of.precio_divisa ?? registro(of).precio_efectivo),
        monedaOriginal: registro(of).precio_total_eur != null ? `EUR ${registro(of).precio_total_eur}` : texto(registro(of).moneda_cotizacion),
        tasaBcvUsd: texto(registro(of).tasa_usd_bcv),
        tasaBcvEur: texto(registro(of).tasa_eur_bcv),
        entregaPrometida: of.fecha_entrega_prometida ?? '',
        condicionPago: of.condiciones_pago ?? '',
        anticipo: monto(registro(of).anticipo_monto, registro(of).anticipo_moneda),
        iva: monto(of.iva_monto ?? registro(of).iva, monedaOrden),
        igtf: monto(of.igtf_monto ?? registro(of).igtf, monedaOrden),
        descuento: monto(registro(of).descuento_obtenido ?? registro(of).descuento, monedaOrden),
        notas: of.notas ?? '',
        motivoDescarte: of.motivo_descarte ?? '',
        adjuntos: [of.pdf_filename, ...(of.adjuntos ?? []).map((a) => a.filename)].filter(Boolean).join(' · '),
        // Si la oferta elegida no guardó items aparte, mostrar los ítems de la OC para que siempre aparezcan con costos.
        items: ofItems.length ? ofItems : (esElegida ? itemsOCMapped : []),
      };
    });

    const cotElegidaDet = cotizacionesDetalle.find((c) => c.elegida);
    const analistaEscogio = cotElegidaDet
      ? (cotElegidaDet.elegidaPor
        ? `El analista ${cotElegidaDet.elegidaPor} escogió la COTIZACIÓN ${cotElegidaDet.indice} (${cotElegidaDet.proveedor})`
        : `Se escogió la COTIZACIÓN ${cotElegidaDet.indice} (${cotElegidaDet.proveedor})`)
      : '';

    const historialFilas: Fila[] = (o.historial ?? []).map((e) => [
      fecha(e.at),
      [e.evento, quien(e.actor), e.motivo].filter(Boolean).join(' · '),
    ]);

    const proveedorLineas = provObj
      ? [
          provObj.razon_social,
          provObj.rif ? `RIF: ${provObj.rif}` : '',
          provObj.contacto ? `Contacto: ${provObj.contacto}` : '',
          provObj.telefono ? `Tel: ${provObj.telefono}` : '',
          provObj.direccion ?? '',
        ].filter(Boolean)
      : [provLabel || 'Sin proveedor registrado'];

    fichas.set(id, {
      codigo: o.oc_codigo || o.codigo,
      tipo: esServicio ? 'Control de servicio' : 'Orden de compra',
      estado: estadoLabel,
      fecha: fecha(o.oc_emitida_en || o.oc_creada_en || solicitud.created_at),
      proveedor: provNombreSolo,
      total: [totalLabel, totalBsLabel].filter(Boolean).join(' · '),
      cotizacionesCount: cotizaciones.length,
      ocDetalle: {
        refSolicitud: solicitud.codigo,
        fechaSolicitud: fecha(solicitud.created_at),
        emitida: fecha(o.oc_emitida_en || o.oc_creada_en || solicitud.created_at),
        urgente: Boolean(o.urgente),
        esCuentaAbierta,
        llevaAnticipo,
        justificacionSeleccion: texto(datos.oc_seleccion_observacion),
        proveedorLineas,
        solicitudFilas,
        resumenWhatsapp: {
          solicita: solicitaTxt,
          autorizo: autorizoTxt,
          aprobadaEl: aprobadaElTxt,
          analista: analistaTxt,
          entrega: entregaTxt,
          detalle: detalleTxt,
          nota: notaTxt,
          totalUsd: totalLabel,
          totalBs: totalBsLabel,
          tasaBcvTxt: tasaOrden > 0 ? tasaFmt(tasaOrden) : '',
          tasaEtiqueta: etiquetaTasaOrden,
          analistaEscogio,
          datosPagoBloques: esCuentaAbierta ? [] : bloquesDatosPago(o.metodo_pago as PagoMetodo[] | undefined, tasaOrden, provObj?.rif),
        },
        itemsOC: itemsOCMapped,
        itemsCS: detalleServicio,
        pagoFilas,
        abonosFilas,
        cotizaciones: cotizacionesDetalle,
        historialFilas,
      },
      secciones: [
        { titulo: 'Solicitud y aprobación', filas: solicitudFilas },
        { titulo: 'Ítems de la orden', filas: filasItems(o.items ?? [], monedaOrden) },
        { titulo: 'Detalle del servicio', filas: detalleServicio.map((i) => [i.parte, [i.descripcion, i.monto].filter(Boolean).join(' · ')]) },
        { titulo: 'Pago, crédito y recepción', filas: pagoFilas },
        { titulo: 'Abonos registrados', filas: abonosFilas },
        { titulo: `Cotizaciones (${cotizaciones.length})`, filas: [['Oferta elegida', elegida ? proveedor.get(elegida.proveedor_id) || 'Proveedor registrado' : 'Sin oferta seleccionada']] },
        ...cotizacionesDetalle.map((c) => ({
          titulo: `Cotización ${c.indice}${c.elegida ? ' · Elegida' : ''}`,
          elegida: c.elegida,
          filas: [
            ['Proveedor', c.proveedor], ['Estado', c.estado],
            ['Registrada', c.registrada], ['Decisión del analista', c.decision],
            ['Precio a BCV', [c.precioBcv, c.precioBcvBs].filter(Boolean).join(' · ')], ['Precio divisa', c.precioDivisa],
            ['Cotización original', c.monedaOriginal], ['Tasa BCV USD', c.tasaBcvUsd], ['Tasa BCV EUR', c.tasaBcvEur],
            ['Entrega prometida', c.entregaPrometida], ['Condición de pago', c.condicionPago],
            ['Anticipo cotizado', c.anticipo], ['IVA', c.iva], ['IGTF', c.igtf], ['Descuento', c.descuento],
            ['Notas', c.notas], ['Motivo de descarte', c.motivoDescarte], ['Adjuntos', c.adjuntos],
          ] as Fila[],
        })),
        { titulo: 'Historial', filas: historialFilas },
      ],
    });
  }

  for (const [origen, lista] of [['cd', compras], ['sd', servicios]] as const) {
    for (const r of lista) {
      const id = `${origen}-${r.id}`;
      const items = (Array.isArray(r.items) ? r.items : []) as Registro[];
      const detalle = (Array.isArray(r.detalle_servicio) ? r.detalle_servicio : []) as Registro[];
      const cred = saldoPorId.get(id);
      const anticipoProg = rotuloAnticipo(r.anticipo_por_pagar as Orden['anticipo_por_pagar'], Number(r.abonado_total) || 0) ?? '';
      const esCuentaAbierta = Boolean(cred) || String(r.estado ?? '').toLowerCase().includes('credito') || String(r.estado ?? '').toLowerCase().includes('cuenta');
      const llevaAnticipo = Boolean(r.anticipo_monto) || Boolean(anticipoProg);
      const monStr = String(r.moneda ?? 'USD');
      const metodosDir = Array.isArray(r.metodo_pago) ? (r.metodo_pago as PagoMetodo[]) : [];
      const tasaDir = mostrarBsEnFichaCompras(metodosDir) ? tasaBcvGlobal : 0;
      const totalDir = monto(r.gasto, monStr);
      const totalDirBs = bsDeUsd(r.gasto, tasaDir, monStr);

      const solicitudFilas: Fila[] = [
        ['Fecha de registro', fecha(r.created_at as string)],
        ['Fecha de pago', fecha((r.pagada_at ?? r.pagada_en) as string)],
        ['Registrado por', texto(r.actor_name || r.actor || r.creado_por)],
        ['Solicitante', texto(r.solicitante_persona || r.solicitante)],
        ['Unidad solicitante', texto(r.unidad_solicitante)],
        ['Estado', capitalizar(texto(r.estado))],
        ['Equipo', texto(r.equipo_nombre)],
        ['Finalidad', texto(r.finalidad)],
        ['Notas', texto(r.nota)],
      ];

      const pagoFilas: Fila[] = [
        ['Total', [totalDir, totalDirBs].filter(Boolean).join(' · ')],
        ['Método de pago', Array.isArray(r.metodo_pago) ? (r.metodo_pago as PagoMetodo[]).map(medio).join('\n') : texto(r.metodo_pago)],
        ['Cuenta abierta', esCuentaAbierta ? 'Sí · Cuenta abierta / Crédito' : 'No'],
        ...tablaCredito(cred, tasaDir > 0),
        ['Anticipo', llevaAnticipo ? 'Sí' : 'No'],
        ['Anticipo registrado', monto(r.anticipo_monto, r.anticipo_moneda)],
        ['Anticipo programado', anticipoProg],
      ];

      const abonosFilas = filasAbonos([
        ...abonosServicios.filter((a) => a.servicio_id === r.id),
        ...abonosCuentas.filter((a) => a.cuenta_id === r.credito_cxp_id),
      ]);

      const itemsOC = items.length
        ? items.map((i, n) => ({
            num: String(n + 1),
            sku: '—',
            nombre: texto(i.descripcion || i.nombre || i.producto_nombre),
            cantidad: texto(i.cantidad || '1'),
            unitario: '—',
            subtotal: monto(i.gasto ?? i.precio, monStr) || '—',
            subtotalBs: bsDeUsd(i.gasto ?? i.precio, tasaDir, monStr),
            finalidad: texto(i.finalidad),
          }))
        : (r.producto_nombre ? [{
            num: '1',
            sku: '—',
            nombre: texto(r.producto_nombre),
            cantidad: texto(r.cantidad || '1'),
            unitario: '—',
            subtotal: monto(r.gasto, monStr) || '—',
            subtotalBs: bsDeUsd(r.gasto, tasaDir, monStr),
            finalidad: texto(r.finalidad),
          }] : []);

      const itemsCS = detalle.map((i, n) => ({
        num: String(n + 1),
        parte: texto(i.parte || '—'),
        descripcion: texto(i.descripcion || '—'),
        monto: monto(i.precio, monStr) || '—',
      }));

      const solDir = [texto(r.solicitante_persona || r.solicitante), texto(r.unidad_solicitante)].filter(Boolean).join(' · ');

      fichas.set(id, {
        codigo: texto(r.codigo),
        tipo: origen === 'cd' ? 'Compra directa' : 'Servicio directo',
        estado: capitalizar(texto(r.estado)),
        fecha: fecha(r.created_at as string),
        proveedor: texto(r.proveedor_nombre),
        total: [totalDir, totalDirBs].filter(Boolean).join(' · '),
        cotizacionesCount: 0,
        ocDetalle: {
          refSolicitud: 'Directo',
          fechaSolicitud: fecha(r.created_at as string),
          emitida: fecha(r.created_at as string),
          urgente: false,
          esCuentaAbierta,
          llevaAnticipo,
          justificacionSeleccion: '',
          proveedorLineas: [texto(r.proveedor_nombre || 'Sin proveedor registrado')],
          solicitudFilas,
          resumenWhatsapp: {
            solicita: solDir,
            analista: texto(r.actor_name || r.actor || r.creado_por),
            detalle: texto(r.finalidad),
            nota: texto(r.nota),
            totalUsd: totalDir,
            totalBs: totalDirBs,
            tasaBcvTxt: tasaDir > 0 ? tasaFmt(tasaDir) : '',
            datosPagoBloques: metodosDir.length ? bloquesDatosPago(metodosDir, tasaDir) : [],
          },
          itemsOC,
          itemsCS,
          pagoFilas,
          abonosFilas,
          cotizaciones: [],
          historialFilas: [],
        },
        secciones: [
          { titulo: 'Solicitud y pago', filas: [...solicitudFilas, ...pagoFilas] },
          { titulo: 'Ítems de la orden', filas: itemsOC.map((i) => [`${i.num}.`, [i.nombre, i.cantidad, i.subtotal, i.finalidad].filter(Boolean).join(' · ')]) },
          { titulo: 'Detalle del servicio', filas: itemsCS.map((i) => [i.parte, [i.descripcion, i.monto].filter(Boolean).join(' · ')]) },
          { titulo: 'Abonos registrados', filas: abonosFilas },
        ],
      });
    }
  }

  return refs.map((ref) => {
    const clave = `${ref.origen}-${ref.id}`;
    const ficha = fichas.get(clave);
    if (!ficha) throw new Error('Una compra del reporte ya no está disponible. Actualiza el listado y vuelve a generar el PDF.');
    return ficha;
  });
}

export function agregarFichasComprasPdf(
  doc: jsPDF,
  tabla: typeof autoTable,
  fichas: FichaCompraReporte[],
  margen: number,
  empresa: string | { nombre: string; rif?: string },
  colores: { NARANJA: Color; VERDE: Color; TINTA: Color; BORDE: Color },
  marca?: { ancho: number; dibujar: (x: number, y: number) => void },
  initialY?: number,
) {
  const empresaNombre = typeof empresa === 'string' ? empresa : empresa.nombre;
  const empresaRif = typeof empresa === 'string' ? '' : (empresa.rif ?? '');
  const PIZARRA: Color = [30, 41, 59];
  const PIZARRA_SEC: Color = [71, 85, 105];
  const GRIS_TEXTO: Color = [100, 116, 139];
  const GRIS_CLARO: Color = [148, 163, 184];
  const FONDO_SUAVE: Color = [250, 247, 245];
  const FONDO_ALT: Color = [254, 252, 248];
  const FONDO_ELEGIDA: Color = [240, 253, 244];
  const FONDO_PAGO: Color = [248, 250, 252];
  const ROJO_URG: Color = [220, 53, 69];

  const esFichaServicio = (f: FichaCompraReporte) => f.tipo.toLowerCase().includes('servicio');
  const fichasOc = fichas.filter((f) => !esFichaServicio(f));
  const fichasOs = fichas.filter((f) => esFichaServicio(f));
  const fichasOrdenadas = [...fichasOc, ...fichasOs];
  const hayAmbosTipos = fichasOc.length > 0 && fichasOs.length > 0;
  let tipoAnterior: 'oc' | 'os' | null = null;

  let yCursor = initialY;
  for (const [, ficha] of fichasOrdenadas.entries()) {
    const tipoActual: 'oc' | 'os' = esFichaServicio(ficha) ? 'os' : 'oc';
    const cambioSeccion = hayAmbosTipos && tipoActual !== tipoAnterior;
    tipoAnterior = tipoActual;

    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const uw = pageW - margen * 2;
    const continuarEnMismaPag = !cambioSeccion && yCursor != null && yCursor + 170 < pageH - 30;
    if (!continuarEnMismaPag) {
      doc.addPage();
    } else {
      doc.setDrawColor(...colores.BORDE);
      doc.setLineWidth(0.7);
      doc.line(margen, (yCursor as number) + 4, pageW - margen, (yCursor as number) + 4);
    }
    const paginasConEncabezado = new Set<number>();

    const spCodigo = ficha.ocDetalle?.refSolicitud && ficha.ocDetalle.refSolicitud !== 'Directo' && ficha.ocDetalle.refSolicitud !== ficha.codigo
      ? ficha.ocDetalle.refSolicitud
      : '';
    const refLinea = spCodigo
      ? `Solicitud: ${spCodigo}   |   Orden: ${ficha.codigo}`
      : `Orden: ${ficha.codigo}`;

    // Membrete ejecutivo con SP + OC siempre visibles
    const encabezado = (esPrimera = false, yInicio = margen) => {
      const pagina = doc.getCurrentPageInfo().pageNumber;
      if (paginasConEncabezado.has(pagina)) return;
      paginasConEncabezado.add(pagina);

      const enContinuacionMismaPag = esPrimera && continuarEnMismaPag;
      const tituloEnc = ficha.ocDetalle?.esCuentaAbierta
        ? `COMPRA A CRÉDITO · ${ficha.codigo}`
        : (tipoActual === 'os' ? `ORDEN DE SERVICIO · ${ficha.codigo}` : `ORDEN DE COMPRA · ${ficha.codigo}`);
      if (enContinuacionMismaPag) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(12.5);
        doc.setTextColor(...colores.TINTA);
        doc.text(pdfSafe(tituloEnc), margen, yInicio + 12);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.8);
        doc.setTextColor(...colores.NARANJA);
        doc.text(pdfSafe(refLinea), margen, yInicio + 24);

        if (ficha.ocDetalle?.emitida || ficha.fecha) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8.2);
          doc.setTextColor(...GRIS_TEXTO);
          doc.text(pdfSafe(`Emitida: ${ficha.ocDetalle?.emitida || ficha.fecha}`), pageW - margen, yInicio + 24, { align: 'right' });
        }

        doc.setDrawColor(...colores.NARANJA);
        doc.setLineWidth(1.4);
        doc.line(margen, yInicio + 30, pageW - margen, yInicio + 30);
        return;
      }

      const x = margen + (marca ? marca.ancho + 12 : 0);
      marca?.dibujar(margen, yInicio - 2);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14.5);
      doc.setTextColor(...colores.TINTA);
      doc.text(pdfSafe(tituloEnc), x, yInicio + 12);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.2);
      doc.setTextColor(...colores.NARANJA);
      doc.text(pdfSafe(refLinea), x, yInicio + 26);

      if (ficha.ocDetalle?.emitida || ficha.fecha) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.3);
        doc.setTextColor(...GRIS_TEXTO);
        doc.text(pdfSafe(`Emitida: ${ficha.ocDetalle?.emitida || ficha.fecha}`), pageW - margen, yInicio + 26, { align: 'right' });
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(...colores.NARANJA);
      doc.text(pdfSafe(`${empresaNombre}${empresaRif ? ` · RIF ${empresaRif}` : ''}`), pageW - margen, yInicio + 10, { align: 'right' });

      doc.setDrawColor(...colores.NARANJA);
      doc.setLineWidth(1.4);
      doc.line(margen, yInicio + 35, pageW - margen, yInicio + 35);

      if (!esPrimera) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.2);
        doc.setTextColor(...GRIS_CLARO);
        doc.text(pdfSafe(`Continuación · ${refLinea}`), pageW - margen, yInicio + 43, { align: 'right' });
      }
    };

    const yBase = continuarEnMismaPag ? (yCursor as number) + 12 : margen;
    encabezado(true, yBase);
    let y = continuarEnMismaPag ? yBase + 38 : margen + 45;

    const asegurarEspacio = (necesario: number) => {
      if (y + necesario > pageH - 30) {
        doc.addPage();
        encabezado(false);
        y = margen + 48;
      }
    };

    const tituloBloque = (titulo: string, colorBarra: Color = colores.NARANJA) => {
      asegurarEspacio(32);
      doc.setFillColor(...colorBarra);
      doc.rect(margen, y, 3, 12, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.2);
      doc.setTextColor(...colores.TINTA);
      doc.text(pdfSafe(titulo.toUpperCase()), margen + 8, y + 9.2);
      y += 16;
    };

    const oc = ficha.ocDetalle;
    if (oc) {
      // 1. Badges rápidos (SP, OC, Urgencia, Estado, Cuenta abierta, Anticipo, Total)
      const badges: { texto: string; fill: Color; text: Color; border?: Color }[] = [];
      if (spCodigo) badges.push({ texto: `SOLICITUD: ${spCodigo}`, fill: [255, 247, 237], text: [194, 65, 12], border: colores.NARANJA });
      badges.push({ texto: `ORDEN: ${ficha.codigo}`, fill: [241, 245, 249], text: PIZARRA, border: PIZARRA_SEC });
      if (oc.urgente) badges.push({ texto: 'ORDEN: URGENTE', fill: ROJO_URG, text: [255, 255, 255] });
      else badges.push({ texto: 'REQUERIMIENTO: NORMAL', fill: FONDO_ELEGIDA, text: [21, 128, 61], border: [134, 239, 172] });
      if (ficha.estado) badges.push({ texto: `ESTADO: ${ficha.estado.toUpperCase()}`, fill: [241, 245, 249], text: colores.TINTA, border: colores.BORDE });
      if (oc.esCuentaAbierta) badges.push({ texto: 'CUENTA ABIERTA / CRÉDITO', fill: [254, 243, 199], text: [146, 64, 14], border: [245, 158, 11] });
      if (oc.llevaAnticipo) badges.push({ texto: 'CON ANTICIPO', fill: [224, 242, 254], text: [3, 105, 161], border: [56, 189, 248] });
      if (ficha.total) badges.push({ texto: `TOTAL: ${ficha.total}`, fill: FONDO_ELEGIDA, text: colores.VERDE, border: colores.VERDE });

      let bx = margen;
      for (const b of badges) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.4);
        const bw = doc.getTextWidth(pdfSafe(b.texto)) + 12;
        if (bx + bw > pageW - margen) {
          bx = margen;
          y += 19;
        }
        doc.setFillColor(...b.fill);
        if (b.border) {
          doc.setDrawColor(...b.border);
          doc.setLineWidth(0.5);
          doc.roundedRect(bx, y, bw, 15, 3, 3, 'FD');
        } else {
          doc.roundedRect(bx, y, bw, 15, 3, 3, 'F');
        }
        doc.setTextColor(...b.text);
        doc.text(pdfSafe(b.texto), bx + 6, y + 10.2);
        bx += bw + 5;
      }
      y += 22;

      // 2. Ficha resumen estilo WhatsApp «ORDEN PARA PAGAR» (lectura completa de un vistazo)
      const rw = oc.resumenWhatsapp;
      const provResumen = oc.proveedorLineas.join(' · ');
      const resumenFilas: Fila[] = [];
      if (spCodigo) resumenFilas.push(['Solicitud (SP / SS)', `${spCodigo}${oc.fechaSolicitud ? ` · ${oc.fechaSolicitud}` : ''}`]);
      resumenFilas.push(['Orden (OC / CS)', `${ficha.codigo}${oc.emitida ? ` · Emitida: ${oc.emitida}` : ''}`]);
      resumenFilas.push(['Proveedor', provResumen]);
      if (rw?.solicita) resumenFilas.push(['Solicita', rw.solicita]);
      if (rw?.autorizo) resumenFilas.push(['Autorizó', rw.autorizo]);
      if (rw?.aprobadaEl) resumenFilas.push(['Aprobada el', rw.aprobadaEl]);
      if (rw?.analista) resumenFilas.push(['Analista encargado', rw.analista]);
      resumenFilas.push(['Requerimiento', oc.urgente ? 'URGENTE' : 'Normal']);
      if (rw?.entrega) resumenFilas.push(['Entrega', rw.entrega]);
      if (rw?.detalle) resumenFilas.push(['Detalle / Finalidad', rw.detalle]);
      if (rw?.nota) resumenFilas.push(['Nota', rw.nota]);

      // Si es un fixture sin `resumenWhatsapp`, caer a `solicitudFilas` para conservar 100% compatibilidad.
      const filasResumenFinal = rw
        ? resumenFilas.filter(([, v]) => v.trim())
        : oc.solicitudFilas.filter(([, v]) => v.trim());

      if (filasResumenFinal.length) {
        tabla(doc, {
          startY: y,
          margin: { top: margen + 48, left: margen, right: margen, bottom: 28 },
          head: [[{ content: pdfSafe(`RESUMEN DE LA ORDEN (${spCodigo ? `${spCodigo} -> ${ficha.codigo}` : ficha.codigo})`), colSpan: 2 }]],
          body: filasResumenFinal.map(([k, v]) => [pdfSafe(k), pdfSafe(v)]),
          theme: 'grid',
          rowPageBreak: 'avoid',
          styles: { fontSize: 8.1, cellPadding: { top: 2.8, bottom: 2.8, left: 6, right: 6 }, textColor: colores.TINTA, lineColor: colores.BORDE, lineWidth: 0.3, overflow: 'linebreak' },
          headStyles: { fillColor: PIZARRA, textColor: 255, fontStyle: 'bold', fontSize: 8.2 },
          alternateRowStyles: { fillColor: FONDO_SUAVE },
          columnStyles: { 0: { cellWidth: 132, fontStyle: 'bold', textColor: PIZARRA_SEC } },
          didDrawPage: () => encabezado(false),
        });
        y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
      }

      // 3. COTIZACIONES RECIBIDAS (N): cuadro comparativo tipo WhatsApp + ítems de cada proveedor con sus costos
      if (oc.cotizaciones.length) {
        tituloBloque(`Cotizaciones recibidas (${oc.cotizaciones.length})`, colores.VERDE);

        // 3a. Resumen comparativo rápido (igual al bloque de WhatsApp)
        const lineasComp: string[] = oc.cotizaciones.map((c) => {
          const montosTxt = [c.precioBcv, c.precioBcvBs].filter(Boolean).join(' · ');
          return `${c.elegida ? '[ELEGIDA] ' : ''}COTIZACIÓN ${c.indice}: ${c.proveedor}${montosTxt ? ` · ${montosTxt}` : ''}`;
        });
        if (rw?.tasaBcvTxt) lineasComp.push(`${rw.tasaEtiqueta || 'Tasa BCV'}: Bs ${rw.tasaBcvTxt}`);
        if (rw?.analistaEscogio) lineasComp.push(rw.analistaEscogio);
        if (oc.justificacionSeleccion.trim()) lineasComp.push(`Justificación del analista: ${oc.justificacionSeleccion.trim()}`);

        const compWrapped = lineasComp.flatMap((l) => doc.splitTextToSize(pdfSafe(l), uw - 20) as string[]);
        const compH = compWrapped.length * 10.5 + 14;
        asegurarEspacio(compH + 8);
        doc.setFillColor(...FONDO_ELEGIDA);
        doc.setDrawColor(...colores.VERDE);
        doc.setLineWidth(0.55);
        doc.roundedRect(margen, y, uw, compH, 3, 3, 'FD');
        doc.setFillColor(...colores.VERDE);
        doc.rect(margen, y + 2, 3, compH - 4, 'F');
        let cy = y + 12;
        for (const l of lineasComp) {
          const esDestacada = l.startsWith('[ELEGIDA]') || l.startsWith('El analista') || l.startsWith('Justificación');
          doc.setFont('helvetica', esDestacada ? 'bold' : 'normal');
          doc.setFontSize(8.0);
          doc.setTextColor(...(l.startsWith('[ELEGIDA]') ? colores.VERDE : colores.TINTA));
          const part = doc.splitTextToSize(pdfSafe(l), uw - 20) as string[];
          doc.text(part, margen + 10, cy);
          cy += part.length * 10.5;
        }
        y += compH + 10;

        // 3b. Cada cotización con sus ítems y costos del proveedor
        for (const cot of oc.cotizaciones) {
          const precioResumen = [cot.precioBcv, cot.precioBcvBs].filter(Boolean).join(' · ');
          const tituloCot = `COTIZACIÓN ${cot.indice} · ${cot.proveedor}${precioResumen ? ` · ${precioResumen}` : ''}${cot.elegida ? '  [ELEGIDA POR EL ANALISTA]' : ''}`;
          const metaPartes = [
            cot.estado && `Estado: ${cot.estado}`,
            cot.condicionPago && `Pago: ${cot.condicionPago}`,
            cot.entregaPrometida && `Entrega: ${cot.entregaPrometida}`,
            cot.precioDivisa && `Divisa: ${cot.precioDivisa}`,
            cot.iva && `IVA: ${cot.iva}`,
            cot.igtf && `IGTF: ${cot.igtf}`,
            cot.descuento && `Desc.: ${cot.descuento}`,
            cot.anticipo && `Anticipo: ${cot.anticipo}`,
            cot.registrada && `Cargada: ${cot.registrada}`,
            cot.notas && `Nota: ${cot.notas}`,
            cot.motivoDescarte && `Descarte: ${cot.motivoDescarte}`,
          ].filter(Boolean) as string[];

          asegurarEspacio(52);
          if (cot.items.length) {
            const conBsCol = cot.items.some((it) => Boolean(it.subtotalBs));
            const headRow = conBsCol
              ? ['#', 'Ítem / Descripción', 'Cant.', 'P. Unitario', 'Subtotal ($)', 'Subtotal (Bs)']
              : ['#', 'SKU', 'Ítem / Descripción', 'Cant.', 'P. Unitario', 'Subtotal'];
            const bodyRows = cot.items.map((it) => (
              conBsCol
                ? [it.num, it.sku && it.sku !== '—' ? `[${it.sku}] ${it.nombre}` : it.nombre, it.cantidad, it.unitario, it.subtotal, it.subtotalBs || '—']
                : [it.num, it.sku, it.nombre, it.cantidad, it.unitario, it.subtotal]
            ));
            const subHeaderRows: Array<Array<{ content: string; colSpan: number; styles?: Record<string, unknown> }>> = [
              [{ content: pdfSafe(tituloCot), colSpan: 6, styles: { fillColor: cot.elegida ? colores.VERDE : PIZARRA_SEC, textColor: 255, fontStyle: 'bold', fontSize: 8.1, halign: 'left' } }],
            ];
            if (metaPartes.length) {
              subHeaderRows.push([{
                content: pdfSafe(metaPartes.join('  ·  ')),
                colSpan: 6,
                styles: { fillColor: cot.elegida ? FONDO_ELEGIDA : ([241, 245, 249] as Color), textColor: PIZARRA_SEC, fontStyle: 'normal', fontSize: 7.3, halign: 'left' },
              }]);
            }
            tabla(doc, {
              startY: y,
              margin: { top: margen + 48, left: margen, right: margen, bottom: 28 },
              head: [...subHeaderRows, headRow],
              body: bodyRows,
              theme: 'grid',
              rowPageBreak: 'avoid',
              styles: { fontSize: 7.6, cellPadding: { top: 2.5, bottom: 2.5, left: 4.5, right: 4.5 }, textColor: colores.TINTA, lineColor: colores.BORDE, lineWidth: 0.3, overflow: 'linebreak', valign: 'middle' },
              headStyles: { fillColor: cot.elegida ? [21, 128, 61] : [100, 116, 139], textColor: 255, fontStyle: 'bold', fontSize: 7.5 },
              alternateRowStyles: { fillColor: cot.elegida ? FONDO_ELEGIDA : ([255, 255, 255] as Color) },
              columnStyles: conBsCol
                ? {
                    0: { cellWidth: 20, halign: 'center' },
                    2: { cellWidth: 52, halign: 'center' },
                    3: { cellWidth: 62, halign: 'right' },
                    4: { cellWidth: 64, halign: 'right', fontStyle: 'bold' },
                    5: { cellWidth: 74, halign: 'right' },
                  }
                : {
                    0: { cellWidth: 20, halign: 'center' },
                    1: { cellWidth: 50, halign: 'center' },
                    3: { cellWidth: 50, halign: 'center' },
                    4: { cellWidth: 60, halign: 'right' },
                    5: { cellWidth: 64, halign: 'right', fontStyle: 'bold' },
                  },
              didDrawPage: () => encabezado(false),
            });
            y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
          } else {
            const filasSinItems: Fila[] = [
              ['Total cotizado', precioResumen || '—'],
              ...(metaPartes.length ? [['Condiciones / detalle', metaPartes.join(' · ')] as Fila] : []),
            ];
            tabla(doc, {
              startY: y,
              margin: { top: margen + 48, left: margen, right: margen, bottom: 28 },
              head: [[{ content: pdfSafe(tituloCot), colSpan: 2 }]],
              body: filasSinItems.map(([k, v]) => [pdfSafe(k), pdfSafe(v)]),
              theme: 'grid',
              rowPageBreak: 'avoid',
              styles: { fontSize: 7.8, cellPadding: { top: 2.6, bottom: 2.6, left: 6, right: 6 }, textColor: colores.TINTA, lineColor: colores.BORDE, lineWidth: 0.3, overflow: 'linebreak' },
              headStyles: { fillColor: cot.elegida ? colores.VERDE : PIZARRA_SEC, textColor: 255, fontStyle: 'bold', fontSize: 8 },
              alternateRowStyles: { fillColor: cot.elegida ? FONDO_ELEGIDA : ([248, 250, 252] as Color) },
              columnStyles: { 0: { cellWidth: 132, fontStyle: 'bold', textColor: PIZARRA_SEC } },
              didDrawPage: () => encabezado(false),
            });
            y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
          }
        }
      } else if (oc.itemsOC.length) {
        // Sin cotizaciones registradas: mostrar los ítems de la orden con sus costos
        tituloBloque('Ítems de la orden (OC)');
        tabla(doc, {
          startY: y,
          margin: { top: margen + 48, left: margen, right: margen, bottom: 28 },
          head: [['#', 'SKU', 'Producto / Descripción', 'Cantidad', 'P. Unitario', 'Subtotal', 'Finalidad']],
          body: oc.itemsOC.map((it) => [it.num, it.sku, it.nombre, it.cantidad, it.unitario, it.subtotal, it.finalidad || '—']),
          theme: 'grid',
          rowPageBreak: 'avoid',
          styles: { fontSize: 7.8, cellPadding: { top: 2.8, bottom: 2.8, left: 4, right: 4 }, textColor: colores.TINTA, lineColor: colores.BORDE, lineWidth: 0.3, overflow: 'linebreak', valign: 'middle' },
          headStyles: { fillColor: PIZARRA, textColor: 255, fontStyle: 'bold', fontSize: 7.8 },
          alternateRowStyles: { fillColor: FONDO_ALT },
          columnStyles: {
            0: { cellWidth: 20, halign: 'center' },
            1: { cellWidth: 52, halign: 'center' },
            3: { cellWidth: 56, halign: 'center' },
            4: { cellWidth: 62, halign: 'right' },
            5: { cellWidth: 64, halign: 'right', fontStyle: 'bold' },
          },
          didDrawPage: () => encabezado(false),
        });
        y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
      }

      // 4. Ítems del Control de Servicio (CS)
      if (oc.itemsCS.length) {
        tituloBloque('Detalle / Ítems del control de servicio (CS)');
        tabla(doc, {
          startY: y,
          margin: { top: margen + 48, left: margen, right: margen, bottom: 28 },
          head: [['#', 'Parte / Equipo', 'Descripción del servicio', 'Monto']],
          body: oc.itemsCS.map((it) => [it.num, it.parte, it.descripcion, it.monto]),
          theme: 'grid',
          rowPageBreak: 'avoid',
          styles: { fontSize: 8, cellPadding: { top: 3, bottom: 3, left: 5, right: 5 }, textColor: colores.TINTA, lineColor: colores.BORDE, lineWidth: 0.3, overflow: 'linebreak' },
          headStyles: { fillColor: PIZARRA, textColor: 255, fontStyle: 'bold', fontSize: 8 },
          alternateRowStyles: { fillColor: FONDO_ALT },
          columnStyles: {
            0: { cellWidth: 22, halign: 'center' },
            1: { cellWidth: 110, fontStyle: 'bold' },
            3: { cellWidth: 75, halign: 'right', fontStyle: 'bold' },
          },
          didDrawPage: () => encabezado(false),
        });
        y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
      }

      // 5. Bloque Total y Datos de Pago (estilo Transferencia de WhatsApp)
      const pagoBloques = rw?.datosPagoBloques ?? [];
      const pagoResumenFilas: Fila[] = [];
      if (rw?.totalUsd) pagoResumenFilas.push(['Total', rw.totalUsd]);
      if (rw?.totalBs && rw?.tasaBcvTxt) {
        const etq = (rw.tasaEtiqueta || 'Tasa BCV').replace(/^Tasa\b/, 'tasa');
        pagoResumenFilas.push(['Monto en Bs', `${rw.totalBs} (${etq} ${rw.tasaBcvTxt})`]);
      }
      for (const b of pagoBloques) {
        pagoResumenFilas.push([b.titulo, b.lineas.length ? b.lineas.join('\n') : 'Sin datos adicionales']);
      }
      // Agregar campos extra relevantes de `pagoFilas` (crédito, anticipo, IVA/IGTF/retención, referencia)
      const clavesYaMostradas = new Set(['Total orden', 'Tasa BCV', rw?.tasaEtiqueta || 'Tasa BCV', ...(pagoBloques.length ? ['Método de pago'] : [])]);
      for (const [k, v] of oc.pagoFilas) {
        if (!v.trim() || clavesYaMostradas.has(k)) continue;
        if (k === 'Cuenta abierta' && v === 'No') continue;
        if (k === 'Anticipo' && v === 'No') continue;
        pagoResumenFilas.push([k, v]);
      }

      if (pagoResumenFilas.length) {
        tituloBloque('Total y datos de pago', colores.NARANJA);
        tabla(doc, {
          startY: y,
          margin: { top: margen + 48, left: margen, right: margen, bottom: 28 },
          body: pagoResumenFilas.map(([k, v]) => [pdfSafe(k), pdfSafe(v)]),
          theme: 'grid',
          rowPageBreak: 'avoid',
          styles: { fontSize: 8.1, cellPadding: { top: 2.8, bottom: 2.8, left: 6, right: 6 }, textColor: colores.TINTA, lineColor: colores.BORDE, lineWidth: 0.3, overflow: 'linebreak' },
          alternateRowStyles: { fillColor: FONDO_PAGO },
          columnStyles: { 0: { cellWidth: 132, fontStyle: 'bold', textColor: PIZARRA } },
          didDrawPage: () => encabezado(false),
        });
        y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
      }

      // 6. Abonos registrados (si hay)
      const abFilas = oc.abonosFilas.filter(([, v]) => v.trim());
      if (abFilas.length) {
        tituloBloque('Abonos registrados', colores.VERDE);
        tabla(doc, {
          startY: y,
          margin: { top: margen + 48, left: margen, right: margen, bottom: 28 },
          head: [['Fecha', 'Detalle del abono']],
          body: abFilas.map(([k, v]) => [pdfSafe(k), pdfSafe(v)]),
          theme: 'grid',
          rowPageBreak: 'avoid',
          styles: { fontSize: 8, cellPadding: { top: 2.8, bottom: 2.8, left: 6, right: 6 }, textColor: colores.TINTA, lineColor: colores.BORDE, lineWidth: 0.3 },
          headStyles: { fillColor: PIZARRA, textColor: 255, fontStyle: 'bold' },
          alternateRowStyles: { fillColor: FONDO_ALT },
          columnStyles: { 0: { cellWidth: 115, fontStyle: 'bold' } },
          didDrawPage: () => encabezado(false),
        });
        y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
      }

      yCursor = y;
      continue;
    }

    // Fallback compatible para fichas simples (p. ej. pruebas unitarias)
    for (const seccion of ficha.secciones) {
      const filas = seccion.filas.filter(([, valor]) => valor.trim());
      if (!filas.length) continue;
      asegurarEspacio(45);
      const esCotizacion = /^Cotización\s+\d+/i.test(seccion.titulo);
      const headFill = seccion.elegida ? colores.VERDE : esCotizacion ? PIZARRA_SEC : PIZARRA;
      const altFill = seccion.elegida ? FONDO_ELEGIDA : esCotizacion ? ([248, 250, 252] as Color) : FONDO_ALT;
      tabla(doc, {
        startY: y,
        margin: { top: margen + 48, left: margen, right: margen, bottom: 28 },
        head: [[{ content: pdfSafe(seccion.titulo.toUpperCase()), colSpan: 2 }]],
        body: filas.map(([campo, valor]) => [pdfSafe(campo), pdfSafe(valor)]),
        theme: 'grid',
        rowPageBreak: 'avoid',
        styles: { fontSize: 8.2, cellPadding: { top: 3.2, bottom: 3.2, left: 6, right: 6 }, textColor: colores.TINTA, lineColor: colores.BORDE, lineWidth: 0.35, overflow: 'linebreak' },
        headStyles: { fillColor: headFill, textColor: 255, fontStyle: 'bold', fontSize: 8.3 },
        alternateRowStyles: { fillColor: altFill },
        columnStyles: { 0: { cellWidth: 155, fontStyle: 'bold', textColor: PIZARRA_SEC } },
        didDrawPage: () => encabezado(false),
      });
      y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;
    }
    yCursor = y;
  }
}
