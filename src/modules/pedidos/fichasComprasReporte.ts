import type { jsPDF } from 'jspdf';
import type { default as autoTable } from 'jspdf-autotable';
import { dateTime, montoMoneda } from '@/shared/lib/format';
import { pdfSafe } from '@/shared/lib/pdfSafe';
import type { AbonoCredito, DetalleServicioItem, ItemOrden, OfertaProveedor, Orden, PagoMetodo } from '@/shared/lib/types';
import type { ResumenReporteCompras } from './comprasMoldeable';
import { rotuloAnticipo } from './formatoAnticipo';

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
  precioBcv: string;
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
  items: { num: string; sku: string; nombre: string; cantidad: string; unitario: string; subtotal: string; finalidad: string }[];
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
  itemsOC: { num: string; sku: string; nombre: string; cantidad: string; unitario: string; subtotal: string; finalidad: string }[];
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
const texto = (valor: unknown) => pdfSafe(Array.isArray(valor) ? valor.join(' · ') : valor == null ? '' : String(valor));
const capitalizar = (valor: string) => valor ? valor.charAt(0).toUpperCase() + valor.slice(1) : '';
const monto = (valor: unknown, moneda: unknown = 'USD') => valor == null || valor === '' ? '' : montoMoneda(Number(valor), String(moneda || 'USD'));
const registro = (dato: unknown) => dato as Registro;
const ordenarFecha = (a: string, b: string) => String(a ?? '').localeCompare(String(b ?? ''));
const fechaActor = (momento?: string | null, actor?: string | null) => [fecha(momento), actor].filter(Boolean).join(' · ');

function filasItems(items: ItemOrden[], moneda?: string | null): Fila[] {
  return items.map((item, i) => [
    `${i + 1}. ${item.sku || ''}`,
    [item.nombre, `Cantidad ${item.cantidad} ${item.unidad || ''}`.trim(),
      item.precio != null && `Unitario ${monto(item.precio, moneda)} · Subtotal ${monto(item.precio * item.cantidad, moneda)}`,
      item.precio_usd != null && `Unitario divisa ${monto(item.precio_usd)}`,
      registro(item).precio_eur != null && `Unitario EUR ${registro(item).precio_eur}`, item.finalidad].filter(Boolean).join('\n'),
  ]);
}

function mapItemsTabla(items: ItemOrden[], moneda?: string | null) {
  return items.map((item, i) => ({
    num: String(i + 1),
    sku: texto(item.sku || '—'),
    nombre: texto(item.nombre),
    cantidad: `${item.cantidad} ${item.unidad || ''}`.trim(),
    unitario: item.precio != null ? monto(item.precio, moneda) : item.precio_usd != null ? monto(item.precio_usd) : '—',
    subtotal: item.precio != null ? monto(item.precio * item.cantidad, moneda) : item.precio_usd != null ? monto(item.precio_usd * item.cantidad) : '—',
    finalidad: texto(item.finalidad || ''),
  }));
}

const medio = (p: PagoMetodo) => `${p.metodo.replaceAll('_', ' ')} · ${p.moneda === 'USDT' ? `USDT ${p.monto}` : monto(p.monto, p.moneda)}`;

export async function cargarFichasCompras(ids: string[], creditos: Credito[], reglas: {
  solicitud: (orden: Orden) => string;
  fuentesOfertas: (orden: Orden) => string[];
  prepararOfertas?: (orden: Orden, ofertas: OfertaProveedor[]) => OfertaProveedor[];
  abonosServiciosPorId: boolean;
  ofertaElegida: (orden: Orden, ofertas: OfertaProveedor[]) => OfertaProveedor | null;
}): Promise<FichaCompraReporte[]> {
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
    [...ordenes.flatMap((o) => [o.oc_creada_por, o.oc_emitida_por, o.oc_aprobada_por, o.aprobada_por, o.metodo_pago_por, o.pagada_por, o.recibida_por, o.finalizada_por]),
      ...ofertas.flatMap((o) => [o.registrada_por_email, o.decidida_por_email])]
      .filter((v): v is string => Boolean(v)), 'email,nombre,apellido');
  const nombres = new Map(usuarios.map((u) => [u.email.toLowerCase(), [u.nombre, u.apellido].filter(Boolean).join(' ')]));
  const quien = (email?: string | null) => email ? nombres.get(email.toLowerCase()) || email : '';
  const fichas = new Map<string, FichaCompraReporte>();

  function tablaCredito(c: Credito | undefined): Fila[] {
    return c ? [['Cuenta a crédito', 'Abierta · saldo pendiente'],
      ['Total a crédito', monto(c.total_usd)], ['Abonado', monto(c.abonado_usd)],
      ['Saldo pendiente', `${monto(c.saldo_usd)} · ${monto(c.saldo_bs, 'Bs')}`]] : [];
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
    const estadoLabel = capitalizar(o.estado.replaceAll('_', ' '));
    const provObj = provMap.get(o.proveedor_id ?? '');
    const provLabel = proveedor.get(o.proveedor_id ?? '') || '';
    const totalLabel = monto(o.total, o.total_moneda);
    const cred = saldoPorId.get(id);
    const esCuentaAbierta = Boolean(cred) || o.estado === 'cuenta_abierta' || String(datos.condiciones_pago ?? '').toLowerCase().includes('crédit') || String(datos.condiciones_pago ?? '').toLowerCase().includes('credit');
    const anticipoProg = rotuloAnticipo(o.anticipo_por_pagar, Number(o.abonado_total) || 0) ?? '';
    const llevaAnticipo = Boolean(o.anticipo_monto) || Boolean(anticipoProg);

    const solicitudFilas: Fila[] = [
      ['Solicitud (SP / SS)', `${solicitud.codigo}${solicitud.created_at ? ` · ${fecha(solicitud.created_at)}` : ''}`],
      ['Solicitante', o.solicitante || o.solicitante_email || ''],
      ['Unidad solicitante', texto(o.unidad_solicitante)],
      ['Estado actual', estadoLabel],
      ['Prioridad', o.urgente ? 'URGENTE' : 'Normal'],
      ['Clasificación', texto(o.clasificacion)],
      ['Finalidad', texto(o.finalidad || o.motivo)],
      ['Notas', texto(o.notas)],
      ['Almacén destino', texto(o.almacen_destino)],
      ['Modalidad de entrega', texto(datos.modalidad_entrega ?? datos.sede_entrega)],
    ];

    const pagoFilas: Fila[] = [
      ['Total orden', totalLabel],
      ['Total en divisa', monto(o.total_divisa)],
      ['IVA', monto(o.iva_monto, o.total_moneda)],
      ['IGTF', monto(o.igtf_monto, o.total_moneda)],
      ['Descuento obtenido', monto(o.descuento_obtenido, o.total_moneda)],
      ['Condición de pago', texto(o.condiciones_pago)],
      ['Cuenta abierta', esCuentaAbierta ? 'Sí · Cuenta abierta / Crédito' : 'No'],
      ...tablaCredito(cred),
      ['Anticipo', llevaAnticipo ? 'Sí' : 'No'],
      ['Anticipo registrado', monto(o.anticipo_monto, o.anticipo_moneda)],
      ['Anticipo programado', anticipoProg],
      ['Método de pago', (o.metodo_pago ?? []).map(medio).join('\n')],
      ['Método indicado por', fechaActor(o.metodo_pago_en, quien(o.metodo_pago_por))],
      ['Pago registrado', fechaActor(o.pagada_en, quien(o.pagada_por))],
      ['Referencia de pago', texto(datos.pago_referencia ?? datos.referencia_pago)],
      ['Tasa de pago', texto(datos.pago_tasa ?? datos.tasa_pago)],
      ['Retención', monto(datos.retencion_monto_bs, 'Bs') || monto(o.retencion_monto)],
      ['Recepción', fechaActor(o.recibida_en, quien(o.recibida_por))],
      ['Nota de recepción', texto(o.nota_recepcion)],
      ['Finalización', fechaActor(o.finalizada_en, quien(o.finalizada_por))],
    ];

    const abonosFilas = filasAbonos([
      ...abonos.filter((a) => a.orden_id === o.id),
      ...abonosCuentas.filter((a) => a.cuenta_id === datos.credito_cxp_id),
    ]);

    const detalleServicio = ((datos.detalle_servicio ?? []) as DetalleServicioItem[]).map((i, idx) => ({
      num: String(idx + 1),
      parte: texto(registro(i).parte ?? registro(i).nombre ?? '—'),
      descripcion: texto(i.descripcion || '—'),
      monto: monto(i.precio, o.total_moneda) || '—',
    }));

    const cotizacionesDetalle: CotizacionFichaDetalle[] = cotizaciones.map((of, i) => ({
      indice: i + 1,
      elegida: of.id === elegida?.id,
      proveedor: proveedor.get(of.proveedor_id) || 'Proveedor registrado',
      estado: capitalizar(String(of.estado || '').replaceAll('_', ' ')),
      registrada: fechaActor(of.registrada_en, quien(of.registrada_por_email)),
      decision: fechaActor(of.decidida_en, quien(of.decidida_por_email)),
      precioBcv: monto(of.precio_total),
      precioDivisa: monto(of.precio_divisa ?? registro(of).precio_efectivo),
      monedaOriginal: registro(of).precio_total_eur != null ? `EUR ${registro(of).precio_total_eur}` : texto(registro(of).moneda_cotizacion),
      tasaBcvUsd: texto(registro(of).tasa_usd_bcv),
      tasaBcvEur: texto(registro(of).tasa_eur_bcv),
      entregaPrometida: of.fecha_entrega_prometida ?? '',
      condicionPago: of.condiciones_pago ?? '',
      anticipo: monto(registro(of).anticipo_monto, registro(of).anticipo_moneda),
      iva: monto(of.iva_monto ?? registro(of).iva),
      igtf: monto(of.igtf_monto ?? registro(of).igtf),
      descuento: monto(registro(of).descuento_obtenido ?? registro(of).descuento),
      notas: of.notas ?? '',
      motivoDescarte: of.motivo_descarte ?? '',
      adjuntos: [of.pdf_filename, ...(of.adjuntos ?? []).map((a) => a.filename)].filter(Boolean).join(' · '),
      items: mapItemsTabla(of.items ?? [], o.total_moneda),
    }));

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
      proveedor: provLabel,
      total: totalLabel,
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
        itemsOC: mapItemsTabla(o.items ?? [], o.total_moneda),
        itemsCS: detalleServicio,
        pagoFilas,
        abonosFilas,
        cotizaciones: cotizacionesDetalle,
        historialFilas,
      },
      secciones: [
        { titulo: 'Solicitud y aprobación', filas: solicitudFilas },
        { titulo: 'Ítems de la orden', filas: filasItems(o.items ?? [], o.total_moneda) },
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
            ['Precio a BCV', c.precioBcv], ['Precio divisa', c.precioDivisa],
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
        ['Total', monto(r.gasto, r.moneda)],
        ['Método de pago', Array.isArray(r.metodo_pago) ? (r.metodo_pago as PagoMetodo[]).map(medio).join('\n') : texto(r.metodo_pago)],
        ['Cuenta abierta', esCuentaAbierta ? 'Sí · Cuenta abierta / Crédito' : 'No'],
        ...tablaCredito(cred),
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
            subtotal: monto(i.gasto ?? i.precio, r.moneda) || '—',
            finalidad: texto(i.finalidad),
          }))
        : (r.producto_nombre ? [{
            num: '1',
            sku: '—',
            nombre: texto(r.producto_nombre),
            cantidad: texto(r.cantidad || '1'),
            unitario: '—',
            subtotal: monto(r.gasto, r.moneda) || '—',
            finalidad: texto(r.finalidad),
          }] : []);

      const itemsCS = detalle.map((i, n) => ({
        num: String(n + 1),
        parte: texto(i.parte || '—'),
        descripcion: texto(i.descripcion || '—'),
        monto: monto(i.precio, r.moneda) || '—',
      }));

      fichas.set(id, {
        codigo: texto(r.codigo),
        tipo: origen === 'cd' ? 'Compra directa' : 'Servicio directo',
        estado: capitalizar(texto(r.estado)),
        fecha: fecha(r.created_at as string),
        proveedor: texto(r.proveedor_nombre),
        total: monto(r.gasto, r.moneda),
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
  const PIZARRA: Color = [51, 65, 85];
  const PIZARRA_SEC: Color = [71, 85, 105];
  const GRIS_TEXTO: Color = [100, 116, 139];
  const GRIS_CLARO: Color = [148, 163, 184];
  const FONDO_SUAVE: Color = [250, 247, 245];
  const FONDO_ALT: Color = [254, 252, 248];
  const FONDO_ELEGIDA: Color = [240, 253, 244];
  const ROJO_URG: Color = [220, 53, 69];

  let yCursor = initialY;
  for (const [, ficha] of fichas.entries()) {
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const uw = pageW - margen * 2;
    const continuarEnMismaPag = yCursor != null && yCursor + 150 < pageH - 30;
    if (!continuarEnMismaPag) {
      doc.addPage();
    } else {
      // Separador sutil entre la sección anterior / ficha previa y la nueva ficha en la misma página
      doc.setDrawColor(...colores.BORDE);
      doc.setLineWidth(0.7);
      doc.line(margen, (yCursor as number) + 4, pageW - margen, (yCursor as number) + 4);
    }
    const paginasConEncabezado = new Set<number>();

    // Membrete estilo Orden de Compra (OC) + Corporativo
    const encabezado = (esPrimera = false, yInicio = margen) => {
      const pagina = doc.getCurrentPageInfo().pageNumber;
      if (paginasConEncabezado.has(pagina)) return;
      paginasConEncabezado.add(pagina);

      const enContinuacionMismaPag = esPrimera && continuarEnMismaPag;
      if (enContinuacionMismaPag) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(13.5);
        doc.setTextColor(...colores.TINTA);
        doc.text(pdfSafe(ficha.tipo.toUpperCase()), margen, yInicio + 12);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.8);
        doc.setTextColor(...GRIS_TEXTO);
        const refTxt = ficha.ocDetalle?.refSolicitud && ficha.ocDetalle.refSolicitud !== 'Directo'
          ? `N° ${ficha.codigo}  ·  Ref. solicitud: ${ficha.ocDetalle.refSolicitud}`
          : `N° ${ficha.codigo}`;
        doc.text(pdfSafe(refTxt), margen, yInicio + 24);

        if (ficha.ocDetalle?.emitida || ficha.fecha) {
          doc.setFontSize(8.3);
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
      doc.setFontSize(16);
      doc.setTextColor(...colores.TINTA);
      doc.text(pdfSafe(ficha.tipo.toUpperCase()), x, yInicio + 13);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(...GRIS_TEXTO);
      const refTxt = ficha.ocDetalle?.refSolicitud && ficha.ocDetalle.refSolicitud !== 'Directo'
        ? `N° ${ficha.codigo}  ·  Ref. solicitud: ${ficha.ocDetalle.refSolicitud}`
        : `N° ${ficha.codigo}`;
      doc.text(pdfSafe(refTxt), x, yInicio + 27);

      if (ficha.ocDetalle?.emitida || ficha.fecha) {
        doc.setFontSize(8.5);
        doc.text(pdfSafe(`Emitida: ${ficha.ocDetalle?.emitida || ficha.fecha}`), pageW - margen, yInicio + 27, { align: 'right' });
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(...colores.NARANJA);
      doc.text(pdfSafe(`${empresaNombre}${empresaRif ? ` · RIF ${empresaRif}` : ''}`), pageW - margen, yInicio + 10, { align: 'right' });

      // Línea naranja corporativa estilo OC
      doc.setDrawColor(...colores.NARANJA);
      doc.setLineWidth(1.4);
      doc.line(margen, yInicio + 36, pageW - margen, yInicio + 36);

      if (!esPrimera) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.2);
        doc.setTextColor(...GRIS_CLARO);
        doc.text(pdfSafe(`Continuación · ${ficha.tipo} ${ficha.codigo}`), pageW - margen, yInicio + 44, { align: 'right' });
      }
    };

    const yBase = continuarEnMismaPag ? (yCursor as number) + 12 : margen;
    encabezado(true, yBase);
    let y = continuarEnMismaPag ? yBase + 40 : margen + 46;

    const asegurarEspacio = (necesario: number) => {
      if (y + necesario > pageH - 30) {
        doc.addPage();
        encabezado(false);
        y = margen + 50;
      }
    };

    const tituloBloque = (titulo: string, colorBarra: Color = colores.NARANJA) => {
      asegurarEspacio(34);
      doc.setFillColor(...colorBarra);
      doc.rect(margen, y, 3, 12, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(...colores.TINTA);
      doc.text(pdfSafe(titulo.toUpperCase()), margen + 8, y + 9.5);
      y += 17;
    };

    const oc = ficha.ocDetalle;
    if (oc) {
      // 1. Badges de estado rápido (Urgente / Cuenta abierta / Anticipo / Estado / Total)
      const badges: { texto: string; fill: Color; text: Color; border?: Color }[] = [];
      if (oc.urgente) badges.push({ texto: 'ORDEN: URGENTE', fill: ROJO_URG, text: [255, 255, 255] });
      if (ficha.estado) badges.push({ texto: `ESTADO: ${ficha.estado.toUpperCase()}`, fill: [241, 245, 249], text: colores.TINTA, border: colores.BORDE });
      if (oc.esCuentaAbierta) badges.push({ texto: 'CUENTA ABIERTA / CRÉDITO', fill: [254, 243, 199], text: [146, 64, 14], border: [245, 158, 11] });
      if (oc.llevaAnticipo) badges.push({ texto: 'CON ANTICIPO', fill: [224, 242, 254], text: [3, 105, 161], border: [56, 189, 248] });
      if (ficha.total) badges.push({ texto: `TOTAL: ${ficha.total}`, fill: FONDO_ELEGIDA, text: colores.VERDE, border: colores.VERDE });

      if (badges.length) {
        let bx = margen;
        for (const b of badges) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(7.5);
          const bw = doc.getTextWidth(pdfSafe(b.texto)) + 14;
          if (bx + bw > pageW - margen) {
            bx = margen;
            y += 20;
          }
          doc.setFillColor(...b.fill);
          if (b.border) {
            doc.setDrawColor(...b.border);
            doc.setLineWidth(0.5);
            doc.roundedRect(bx, y, bw, 16, 3, 3, 'FD');
          } else {
            doc.roundedRect(bx, y, bw, 16, 3, 3, 'F');
          }
          doc.setTextColor(...b.text);
          doc.text(pdfSafe(b.texto), bx + 7, y + 10.8);
          bx += bw + 6;
        }
        y += 24;
      }

      // 2. Bloque Dual estilo OC: Emisor / Proveedor en tarjeta estilo Tesorería
      const colW = (uw - 10) / 2;
      const emisorLines = [
        empresaNombre,
        empresaRif ? `RIF: ${empresaRif}` : '',
        'Sistema de Gestión · Compras',
        oc.refSolicitud && oc.refSolicitud !== 'Directo' ? `Solicitud: ${oc.refSolicitud} (${oc.fechaSolicitud || '—'})` : '',
      ].filter(Boolean);
      const provLinesWrapped = oc.proveedorLineas.flatMap((t) => doc.splitTextToSize(pdfSafe(t), colW - 16) as string[]);
      const emisorWrapped = emisorLines.flatMap((t) => doc.splitTextToSize(pdfSafe(t), colW - 16) as string[]);
      const dualH = Math.max(emisorWrapped.length, provLinesWrapped.length) * 11 + 22;

      asegurarEspacio(dualH + 8);
      // Tarjeta izquierda (Empresa / Solicitud)
      doc.setFillColor(...FONDO_SUAVE);
      doc.setDrawColor(...colores.BORDE);
      doc.setLineWidth(0.5);
      doc.roundedRect(margen, y, colW, dualH, 3, 3, 'FD');
      doc.setFillColor(...colores.NARANJA);
      doc.rect(margen, y + 3, 2.5, dualH - 6, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(...colores.NARANJA);
      doc.text('EMPRESA Y REFERENCIA', margen + 9, y + 11);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      doc.setTextColor(...colores.TINTA);
      emisorWrapped.forEach((line, i) => doc.text(line, margen + 9, y + 23 + i * 11));

      // Tarjeta derecha (Proveedor)
      const rx = margen + colW + 10;
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(...colores.BORDE);
      doc.roundedRect(rx, y, colW, dualH, 3, 3, 'FD');
      doc.setFillColor(...PIZARRA);
      doc.rect(rx, y + 3, 2.5, dualH - 6, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(...PIZARRA);
      doc.text('PROVEEDOR', rx + 9, y + 11);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      doc.setTextColor(...colores.TINTA);
      provLinesWrapped.forEach((line, i) => doc.text(line, rx + 9, y + 23 + i * 11));

      y += dualH + 12;

      // 3. Justificación de selección del analista (si existe)
      if (oc.justificacionSeleccion.trim()) {
        const justLines = doc.splitTextToSize(pdfSafe(oc.justificacionSeleccion), uw - 20) as string[];
        const jH = justLines.length * 11 + 20;
        asegurarEspacio(jH + 6);
        doc.setFillColor(...FONDO_ELEGIDA);
        doc.setDrawColor(...colores.VERDE);
        doc.setLineWidth(0.6);
        doc.roundedRect(margen, y, uw, jH, 3, 3, 'FD');
        doc.setFillColor(...colores.VERDE);
        doc.rect(margen, y + 3, 3, jH - 6, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.8);
        doc.setTextColor(...colores.VERDE);
        doc.text('POR QUÉ SE ELIGIÓ LA OFERTA (JUSTIFICACIÓN DEL ANALISTA):', margen + 10, y + 12);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.3);
        doc.setTextColor(...colores.TINTA);
        doc.text(justLines, margen + 10, y + 23);
        y += jH + 10;
      }

      // 4. Datos de la solicitud
      const solFilas = oc.solicitudFilas.filter(([, v]) => v.trim());
      if (solFilas.length) {
        tituloBloque('Datos de la solicitud');
        tabla(doc, {
          startY: y,
          margin: { top: margen + 50, left: margen, right: margen, bottom: 28 },
          body: solFilas.map(([k, v]) => [pdfSafe(k), pdfSafe(v)]),
          theme: 'grid',
          rowPageBreak: 'avoid',
          styles: { fontSize: 8.1, cellPadding: { top: 2.8, bottom: 2.8, left: 6, right: 6 }, textColor: colores.TINTA, lineColor: colores.BORDE, lineWidth: 0.3, overflow: 'linebreak' },
          alternateRowStyles: { fillColor: FONDO_ALT },
          columnStyles: { 0: { cellWidth: 145, fontStyle: 'bold', textColor: PIZARRA_SEC } },
          didDrawPage: () => encabezado(false),
        });
        y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 12;
      }

      // 5. Ítems de la OC (tabla multipunto estilo OC)
      if (oc.itemsOC.length) {
        tituloBloque('Ítems de la orden (OC)');
        tabla(doc, {
          startY: y,
          margin: { top: margen + 50, left: margen, right: margen, bottom: 28 },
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
            3: { cellWidth: 58, halign: 'center' },
            4: { cellWidth: 62, halign: 'right' },
            5: { cellWidth: 64, halign: 'right', fontStyle: 'bold' },
          },
          didDrawPage: () => encabezado(false),
        });
        y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 12;
      }

      // 6. Ítems del Control de Servicio (CS)
      if (oc.itemsCS.length) {
        tituloBloque('Detalle / Ítems del control de servicio (CS)');
        tabla(doc, {
          startY: y,
          margin: { top: margen + 50, left: margen, right: margen, bottom: 28 },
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
        y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 12;
      }

      // 7. Pago, Anticipo, Cuenta Abierta y Recepción
      const pFilas = oc.pagoFilas.filter(([, v]) => v.trim());
      if (pFilas.length) {
        tituloBloque('Pago, anticipo, cuenta abierta y recepción');
        tabla(doc, {
          startY: y,
          margin: { top: margen + 50, left: margen, right: margen, bottom: 28 },
          body: pFilas.map(([k, v]) => [pdfSafe(k), pdfSafe(v)]),
          theme: 'grid',
          rowPageBreak: 'avoid',
          styles: { fontSize: 8.1, cellPadding: { top: 2.8, bottom: 2.8, left: 6, right: 6 }, textColor: colores.TINTA, lineColor: colores.BORDE, lineWidth: 0.3, overflow: 'linebreak' },
          alternateRowStyles: { fillColor: FONDO_ALT },
          columnStyles: { 0: { cellWidth: 145, fontStyle: 'bold', textColor: PIZARRA_SEC } },
          didDrawPage: () => encabezado(false),
        });
        y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 12;
      }

      // 8. Abonos registrados
      const abFilas = oc.abonosFilas.filter(([, v]) => v.trim());
      if (abFilas.length) {
        tituloBloque('Abonos registrados', colores.VERDE);
        tabla(doc, {
          startY: y,
          margin: { top: margen + 50, left: margen, right: margen, bottom: 28 },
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
        y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 12;
      }

      // 9. Cotizaciones recibidas (tarjetas comparativas estilo Tesorería)
      if (oc.cotizaciones.length) {
        tituloBloque(`Cotizaciones recibidas (${oc.cotizaciones.length})`, colores.VERDE);
        for (const cot of oc.cotizaciones) {
          const filasCot: Fila[] = [
            ['Proveedor', cot.proveedor],
            ['Estado', cot.elegida ? `${cot.estado} · ELEGIDA POR EL ANALISTA` : cot.estado],
            ['Fecha de carga', cot.registrada],
            ['Decisión del analista', cot.decision],
            ['Precio a BCV', cot.precioBcv],
            ['Precio divisa', cot.precioDivisa],
            ['Cotización original', cot.monedaOriginal],
            ['Tasa BCV USD / EUR', [cot.tasaBcvUsd && `USD ${cot.tasaBcvUsd}`, cot.tasaBcvEur && `EUR ${cot.tasaBcvEur}`].filter(Boolean).join(' · ')],
            ['Condición de pago', cot.condicionPago],
            ['Entrega prometida', cot.entregaPrometida],
            ['Anticipo cotizado', cot.anticipo],
            ['IVA / IGTF / Descuento', [cot.iva && `IVA ${cot.iva}`, cot.igtf && `IGTF ${cot.igtf}`, cot.descuento && `Desc. ${cot.descuento}`].filter(Boolean).join(' · ')],
            ['Notas', cot.notas],
            ['Motivo de descarte', cot.motivoDescarte],
            ['Adjuntos', cot.adjuntos],
          ].filter(([, v]) => v.trim()) as Fila[];

          asegurarEspacio(55);
          const tituloCot = `Cotización ${cot.indice} · ${cot.proveedor}${cot.elegida ? '  [✓ ELEGIDA POR EL ANALISTA]' : ''}`;
          tabla(doc, {
            startY: y,
            margin: { top: margen + 50, left: margen, right: margen, bottom: 28 },
            head: [[{ content: pdfSafe(tituloCot), colSpan: 2 }]],
            body: filasCot.map(([k, v]) => [pdfSafe(k), pdfSafe(v)]),
            theme: 'grid',
            rowPageBreak: 'avoid',
            styles: { fontSize: 8, cellPadding: { top: 2.8, bottom: 2.8, left: 6, right: 6 }, textColor: colores.TINTA, lineColor: colores.BORDE, lineWidth: 0.35, overflow: 'linebreak' },
            headStyles: { fillColor: cot.elegida ? colores.VERDE : PIZARRA_SEC, textColor: 255, fontStyle: 'bold', fontSize: 8.2 },
            alternateRowStyles: { fillColor: cot.elegida ? FONDO_ELEGIDA : ([248, 250, 252] as Color) },
            columnStyles: { 0: { cellWidth: 145, fontStyle: 'bold', textColor: PIZARRA_SEC } },
            didDrawPage: () => encabezado(false),
          });
          y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 4;

          if (cot.items.length) {
            tabla(doc, {
              startY: y,
              margin: { top: margen + 50, left: margen + 10, right: margen, bottom: 28 },
              head: [['#', 'SKU', 'Ítem cotizado', 'Cant.', 'P. Unit.', 'Subtotal']],
              body: cot.items.map((it) => [it.num, it.sku, it.nombre, it.cantidad, it.unitario, it.subtotal]),
              theme: 'grid',
              rowPageBreak: 'avoid',
              styles: { fontSize: 7.5, cellPadding: { top: 2.2, bottom: 2.2, left: 4, right: 4 }, textColor: colores.TINTA, lineColor: colores.BORDE, lineWidth: 0.25 },
              headStyles: { fillColor: cot.elegida ? [21, 128, 61] : [100, 116, 139], textColor: 255, fontStyle: 'bold', fontSize: 7.5 },
              alternateRowStyles: { fillColor: cot.elegida ? FONDO_ELEGIDA : ([255, 255, 255] as Color) },
              columnStyles: { 0: { cellWidth: 18, halign: 'center' }, 1: { cellWidth: 48 }, 3: { cellWidth: 48, halign: 'center' }, 4: { cellWidth: 55, halign: 'right' }, 5: { cellWidth: 58, halign: 'right', fontStyle: 'bold' } },
              didDrawPage: () => encabezado(false),
            });
            y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
          } else {
            y += 6;
          }
        }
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
        margin: { top: margen + 50, left: margen, right: margen, bottom: 28 },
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
