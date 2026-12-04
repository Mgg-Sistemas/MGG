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

export interface FichaCompraReporte {
  codigo: string;
  tipo: string;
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
  const proveedores = await buscar<{ id: string; razon_social: string; rif?: string }>('proveedores', 'id',
    [...ordenes, ...ofertas].flatMap((r) => r.proveedor_id ? [r.proveedor_id] : []), 'id,razon_social,rif');
  const proveedor = new Map(proveedores.map((p) => [p.id, [p.razon_social, p.rif].filter(Boolean).join(' · ')]));
  const saldoPorId = new Map(creditos.map((c) => [c.id.replace(/^cred-/, ''), c]));
  const usuarios = await buscar<{ email: string; nombre: string; apellido?: string }>('usuarios', 'email',
    [...ordenes.flatMap((o) => [o.oc_creada_por, o.oc_emitida_por, o.oc_aprobada_por, o.aprobada_por, o.metodo_pago_por]),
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
    fichas.set(id, { codigo: o.oc_codigo || o.codigo, tipo: esServicio ? 'Control de servicio' : 'Orden de compra', secciones: [
      { titulo: 'Solicitud y aprobación', filas: [
        ['Solicitud', solicitud.codigo], ['Fecha de solicitud', fecha(solicitud.created_at)],
        ['Solicitante', o.solicitante || o.solicitante_email], ['Unidad solicitante', texto(o.unidad_solicitante)],
        ['Proveedor', proveedor.get(o.proveedor_id ?? '') || ''], ['Estado', o.estado.replaceAll('_', ' ')], ['Prioridad', o.urgente ? 'Urgente' : 'Normal'],
        ['Clasificación', texto(o.clasificacion)], ['Finalidad', texto(o.finalidad || o.motivo)], ['Notas', texto(o.notas)],
        ['Aprobación de solicitud', fechaActor(o.aprobada_en, quien(o.aprobada_por))],
        ['Analista y creación de la orden', fechaActor(o.oc_creada_en, quien(o.oc_creada_por))],
        ['Confirmación de la orden', fechaActor(o.oc_aprobada_en, quien(o.oc_aprobada_por))],
        ['Emisión de la orden', fechaActor(o.oc_emitida_en, quien(o.oc_emitida_por))],
        ['Justificación de la selección', texto(datos.oc_seleccion_observacion)],
        ['Almacén destino', texto(o.almacen_destino)], ['Modalidad de entrega', texto(datos.modalidad_entrega ?? datos.sede_entrega)],
      ] },
      { titulo: 'Ítems de la orden', filas: filasItems(o.items ?? [], o.total_moneda) },
      { titulo: 'Detalle del servicio', filas: ((datos.detalle_servicio ?? []) as DetalleServicioItem[]).map((i) => [texto(registro(i).parte ?? registro(i).nombre), [i.descripcion, monto(i.precio, o.total_moneda)].filter(Boolean).join(' · ')]) },
      { titulo: 'Pago, crédito y recepción', filas: [
        ['Total', monto(o.total, o.total_moneda)], ['Total en divisa', monto(o.total_divisa)],
        ['IVA', monto(o.iva_monto, o.total_moneda)], ['IGTF', monto(o.igtf_monto, o.total_moneda)],
        ['Descuento obtenido', monto(o.descuento_obtenido, o.total_moneda)],
        ['Condición de pago', texto(o.condiciones_pago)],
        ['Método de pago', (o.metodo_pago ?? []).map(medio).join('\n')],
        ['Método indicado', fechaActor(o.metodo_pago_en, quien(o.metodo_pago_por))],
        ...tablaCredito(saldoPorId.get(id)),
        ['Anticipo registrado', monto(o.anticipo_monto, o.anticipo_moneda)],
        ['Anticipo programado', rotuloAnticipo(o.anticipo_por_pagar, Number(o.abonado_total) || 0) ?? ''],
        ['Pago registrado', fechaActor(o.pagada_en, quien(o.pagada_por))],
        ['Referencia de pago', texto(datos.pago_referencia ?? datos.referencia_pago)],
        ['Tasa de pago', texto(datos.pago_tasa ?? datos.tasa_pago)],
        ['Retención', monto(datos.retencion_monto_bs, 'Bs') || monto(o.retencion_monto)],
        ['Recepción', fechaActor(o.recibida_en, quien(o.recibida_por))], ['Nota de recepción', texto(o.nota_recepcion)],
        ['Finalización', fechaActor(o.finalizada_en, quien(o.finalizada_por))],
      ] },
      { titulo: 'Abonos registrados', filas: filasAbonos([...abonos.filter((a) => a.orden_id === o.id), ...abonosCuentas.filter((a) => a.cuenta_id === datos.credito_cxp_id)]) },
      { titulo: `Cotizaciones (${cotizaciones.length})`, filas: [
        ['Oferta elegida', elegida ? proveedor.get(elegida.proveedor_id) || 'Proveedor registrado' : 'Sin oferta seleccionada'],
      ] },
      ...cotizaciones.map((of, i) => ({
        titulo: `Cotización ${i + 1}${of.id === elegida?.id ? ' · Elegida' : ''}`,
        elegida: of.id === elegida?.id,
        filas: [
          ['Proveedor', proveedor.get(of.proveedor_id) || ''], ['Estado', of.estado],
          ['Registrada', fechaActor(of.registrada_en, quien(of.registrada_por_email))],
          ['Decisión del analista', fechaActor(of.decidida_en, quien(of.decidida_por_email))],
          ['Precio a BCV', monto(of.precio_total)], ['Precio divisa', monto(of.precio_divisa ?? registro(of).precio_efectivo)],
          ['Cotización original', registro(of).precio_total_eur != null ? `EUR ${registro(of).precio_total_eur}` : texto(registro(of).moneda_cotizacion)],
          ['Tasa BCV USD', texto(registro(of).tasa_usd_bcv)], ['Tasa BCV EUR', texto(registro(of).tasa_eur_bcv)],
          ['Entrega prometida', of.fecha_entrega_prometida ?? ''], ['Condición de pago', of.condiciones_pago ?? ''],
          ['Anticipo cotizado', monto(registro(of).anticipo_monto, registro(of).anticipo_moneda)],
          ['IVA', monto(of.iva_monto ?? registro(of).iva)], ['IGTF', monto(of.igtf_monto ?? registro(of).igtf)], ['Descuento', monto(registro(of).descuento_obtenido ?? registro(of).descuento)],
          ['Notas', of.notas ?? ''], ['Motivo de descarte', of.motivo_descarte ?? ''],
          ['Adjuntos', [of.pdf_filename, ...(of.adjuntos ?? []).map((a) => a.filename)].filter(Boolean).join(' · ')],
          ...filasItems(of.items ?? []),
        ] as Fila[],
      })),
      { titulo: 'Historial', filas: (o.historial ?? []).map((e) => [fecha(e.at), [e.evento, quien(e.actor), e.motivo].filter(Boolean).join(' · ')]) },
    ] });
  }

  for (const [origen, lista] of [['cd', compras], ['sd', servicios]] as const) {
    for (const r of lista) {
      const id = `${origen}-${r.id}`;
      const items = (Array.isArray(r.items) ? r.items : []) as Registro[];
      const detalle = (Array.isArray(r.detalle_servicio) ? r.detalle_servicio : []) as Registro[];
      fichas.set(id, { codigo: texto(r.codigo), tipo: origen === 'cd' ? 'Compra directa' : 'Servicio directo', secciones: [
        { titulo: 'Solicitud y pago', filas: [
          ['Fecha de registro', fecha(r.created_at as string)], ['Fecha de pago', fecha((r.pagada_at ?? r.pagada_en) as string)],
          ['Registrado por', texto(r.actor_name || r.actor || r.creado_por)], ['Solicitante', texto(r.solicitante_persona || r.solicitante)],
          ['Unidad solicitante', texto(r.unidad_solicitante)], ['Proveedor', texto(r.proveedor_nombre)],
          ['Estado', texto(r.estado)], ['Equipo', texto(r.equipo_nombre)], ['Finalidad', texto(r.finalidad)], ['Notas', texto(r.nota)],
          ['Total', monto(r.gasto, r.moneda)], ['Método de pago', Array.isArray(r.metodo_pago) ? (r.metodo_pago as PagoMetodo[]).map(medio).join('\n') : texto(r.metodo_pago)],
          ...tablaCredito(saldoPorId.get(id)),
          ['Anticipo registrado', monto(r.anticipo_monto, r.anticipo_moneda)],
          ['Anticipo programado', rotuloAnticipo(r.anticipo_por_pagar as Orden['anticipo_por_pagar'], Number(r.abonado_total) || 0) ?? ''],
        ] },
        { titulo: 'Ítems de la orden', filas: items.length ? items.map((i, n) => [`${n + 1}.`,
          [texto(i.descripcion || i.nombre || i.producto_nombre), texto(i.cantidad), monto(i.gasto ?? i.precio, r.moneda), texto(i.finalidad)].filter(Boolean).join(' · ')])
          : [['Producto', [texto(r.producto_nombre), texto(r.cantidad)].filter(Boolean).join(' · ')]] },
        { titulo: 'Detalle del servicio', filas: detalle.map((i) => [texto(i.parte), [texto(i.descripcion), monto(i.precio, r.moneda)].filter(Boolean).join(' · ')]) },
        { titulo: 'Abonos registrados', filas: filasAbonos([...abonosServicios.filter((a) => a.servicio_id === r.id), ...abonosCuentas.filter((a) => a.cuenta_id === r.credito_cxp_id)]) },
      ] });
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
  doc: jsPDF, tabla: typeof autoTable, fichas: FichaCompraReporte[], margen: number, empresa: string,
  colores: { NARANJA: Color; VERDE: Color; TINTA: Color; BORDE: Color },
  marca?: { ancho: number; dibujar: (x: number, y: number) => void },
) {
  for (const ficha of fichas) {
    doc.addPage();
    const paginasConEncabezado = new Set<number>();
    const encabezado = () => {
      const pagina = doc.getCurrentPageInfo().pageNumber;
      if (paginasConEncabezado.has(pagina)) return;
      paginasConEncabezado.add(pagina);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(...colores.TINTA);
      const x = margen + (marca ? marca.ancho + 10 : 0);
      marca?.dibujar(margen, margen - 9);
      doc.text(`${empresa}  ·  DETALLADO + COTIZACIONES`, x, margen);
      doc.setFontSize(17);
      doc.text(pdfSafe(`${ficha.tipo.toUpperCase()} · ${ficha.codigo}`), x, margen + 22);
      doc.setDrawColor(...colores.NARANJA);
      doc.setLineWidth(1.2);
      doc.line(margen, margen + 30, doc.internal.pageSize.getWidth() - margen, margen + 30);
    };
    encabezado();
    let y = margen + 40;
    for (const seccion of ficha.secciones) {
      const filas = seccion.filas.filter(([, valor]) => valor.trim());
      if (!filas.length) continue;
      tabla(doc, {
        startY: y,
        margin: { top: margen + 40, left: margen, right: margen, bottom: 28 },
        head: [[{ content: pdfSafe(seccion.titulo), colSpan: 2 }]],
        body: filas.map(([campo, valor]) => [pdfSafe(campo), pdfSafe(valor)]),
        theme: 'grid',
        rowPageBreak: 'avoid',
        styles: { fontSize: 9, cellPadding: 4, textColor: colores.TINTA, lineColor: colores.BORDE, lineWidth: 0.4 },
        headStyles: { fillColor: seccion.elegida ? colores.VERDE : colores.NARANJA, textColor: seccion.elegida ? 255 : colores.TINTA },
        alternateRowStyles: { fillColor: [254, 252, 248] },
        columnStyles: { 0: { cellWidth: 150, fontStyle: 'bold' } },
        didDrawPage: encabezado,
      });
      y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
    }
  }
}
