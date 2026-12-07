/* ============================================================
   Control de Maquinaria · PDF del Reporte Dinámico de Bitácora
   Genera fichas técnicas ejecutivas con:
     - Membrete corporativo (logo automático GT / MGG)
     - Placa de identificación metálica + matrícula visual de PLACA
     - Modo 1: MANTENIMIENTO Y SERVICIO (tipo en negrita, servicio,
       taller/mecánico, solicitante, analista, costo, comprobante de
       Tesorería, factura, totales y PRÓXIMO MANTENIMIENTO centrado
       en negrita con letra más grande)
     - Modo 2: REPUESTOS E INSUMOS (estilo factura con ítems,
       proveedor, datos de pago, comprobante, factura y totales)
     - Anexo opcional con imágenes de facturas adjuntas
   ============================================================ */

import type { jsPDF as JsPDF } from 'jspdf';
import { previewPdf } from '@/shared/lib/reportePreview';
import { pdfSafe } from '@/shared/lib/pdfSafe';
import { identidadEmpresa } from '@/shared/lib/empresa';
import { loadLogoPdfEmpresa, dibujarLogoPdf, anchoLogoPdf } from '@/shared/lib/pdfLogo';
import type { MaquinariaEquipo } from './maquinariaEquipos.repository';
import {
  fmtFechaCorta,
  fmtMontoMoneda,
  formatearTotalesPorMoneda,
  sumarTotalesPorMoneda,
  type FacturaAdjunto,
  type FichaEquipoReporte,
  type RegistroMantenimientoServicio,
  type RegistroRepuestosInsumos,
  type TipoReporteBitacora,
} from './reporteDinamicoBitacora';
import { obtenerUrlFacturaBitacora } from './reporteDinamicoBitacora.repository';

type AutoTable = (doc: JsPDF, opts: Record<string, unknown>) => void;

const M = 14;
const NARANJA: [number, number, number] = [234, 88, 12];
const AZUL_PLACA: [number, number, number] = [30, 58, 95];
const TINTA: [number, number, number] = [24, 34, 48];
const GRIS_SUB: [number, number, number] = [90, 104, 122];
const BORDE: [number, number, number] = [196, 206, 218];
const FONDO_ACERO: [number, number, number] = [232, 237, 243];
const FONDO_ACERO_OSCURO: [number, number, number] = [165, 177, 192];
const FONDO_ETIQ: [number, number, number] = [244, 247, 251];
const FONDO_TOTAL: [number, number, number] = [255, 247, 237];

async function cargarPdf(): Promise<{ jsPDF: typeof JsPDF; autoTable: AutoTable }> {
  const [{ jsPDF }, at] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  return { jsPDF, autoTable: at.default as unknown as AutoTable };
}

const finalY = (doc: JsPDF): number =>
  ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 40);

const nombreArchivo = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim();

async function urlADataUrl(url: string): Promise<{ data: string; tipo: 'JPEG' | 'PNG' } | null> {
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const blob = await r.blob();
    const tipo = blob.type.includes('png') ? 'PNG' : blob.type.includes('jpeg') || blob.type.includes('jpg') ? 'JPEG' : null;
    if (!tipo) return null;
    const data = await new Promise<string>((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(String(fr.result));
      fr.onerror = rej;
      fr.readAsDataURL(blob);
    });
    return { data, tipo };
  } catch {
    return null;
  }
}

async function encabezadoPdf(doc: JsPDF, titulo: string, subtitulo: string): Promise<number> {
  const W = doc.internal.pageSize.getWidth();
  const logo = await loadLogoPdfEmpresa().catch(() => null);
  const caja = 18;
  if (logo) dibujarLogoPdf(doc, logo, M, 9, caja);
  const x0 = M + (logo ? anchoLogoPdf(caja) + 5 : 0);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(...NARANJA);
  doc.text(pdfSafe(titulo), x0, 16);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(...GRIS_SUB);
  const subLines = doc.splitTextToSize(pdfSafe(subtitulo), W - M - x0) as string[];
  doc.text(subLines.slice(0, 2), x0, 21.5);

  doc.setDrawColor(...NARANJA);
  doc.setLineWidth(0.7);
  doc.line(M, 29, W - M, 29);
  doc.setTextColor(...TINTA);
  return 34;
}

function piesPdf(doc: JsPDF, ref: string): void {
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const id = identidadEmpresa();
  const total = doc.getNumberOfPages();
  const hoy = fmtFechaCorta(new Date().toISOString().slice(0, 10));
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setDrawColor(...BORDE);
    doc.setLineWidth(0.3);
    doc.line(M, H - 13, W - M, H - 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...GRIS_SUB);
    doc.text(pdfSafe(`${id.nombre} · RIF ${id.rif} · ${ref} · Emitido ${hoy}`), M, H - 8.5);
    doc.text(`Página ${i} de ${total}`, W - M, H - 8.5, { align: 'right' });
  }
}

/**
 * Dibuja la placa metálica de identificación del equipo (inspirada en `.flo-plate`)
 * junto con una matrícula visual bien diseñada para la PLACA del vehículo/equipo.
 */
function dibujarPlacaEquipoPdf(doc: JsPDF, eq: MaquinariaEquipo, y: number): number {
  const W = doc.internal.pageSize.getWidth();
  const anchoTotal = W - 2 * M;
  const alto = 27;

  // Fondo metálico acero cepillado
  doc.setFillColor(...FONDO_ACERO);
  doc.setDrawColor(...FONDO_ACERO_OSCURO);
  doc.setLineWidth(0.55);
  doc.roundedRect(M, y, anchoTotal, alto, 2.5, 2.5, 'FD');

  // Borde interior claro (efecto biselado)
  doc.setDrawColor(255, 255, 255);
  doc.setLineWidth(0.3);
  doc.roundedRect(M + 0.8, y + 0.8, anchoTotal - 1.6, alto - 1.6, 2, 2, 'S');

  // 4 remaches metálicos en las esquinas
  const remaches: [number, number][] = [
    [M + 3.2, y + 3.2],
    [M + anchoTotal - 3.2, y + 3.2],
    [M + 3.2, y + alto - 3.2],
    [M + anchoTotal - 3.2, y + alto - 3.2],
  ];
  for (const [rx, ry] of remaches) {
    doc.setFillColor(148, 163, 184);
    doc.circle(rx, ry, 1.05, 'F');
    doc.setFillColor(248, 250, 252);
    doc.circle(rx - 0.25, ry - 0.25, 0.4, 'F');
  }

  // Matrícula / Placa visual a la derecha
  const placaTexto = (eq.placa && eq.placa.trim() && eq.placa.trim().toUpperCase() !== 'N/A' && eq.placa.trim().toUpperCase() !== 'S/N')
    ? eq.placa.trim().toUpperCase()
    : (eq.serial?.trim() ? eq.serial.trim().toUpperCase() : 'SIN PLACA');
  const etiquetaMatricula = (eq.placa && eq.placa.trim() && eq.placa.trim().toUpperCase() !== 'N/A' && eq.placa.trim().toUpperCase() !== 'S/N')
    ? 'PLACA'
    : (eq.serial?.trim() ? 'SERIAL / PIN' : 'PLACA');

  const placaW = Math.min(52, Math.max(40, placaTexto.length * 3.1 + 10));
  const placaH = 17.5;
  const placaX = M + anchoTotal - placaW - 6.5;
  const placaY = y + (alto - placaH) / 2;

  // Cuerpo blanco de la placa con doble marco
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...AZUL_PLACA);
  doc.setLineWidth(0.75);
  doc.roundedRect(placaX, placaY, placaW, placaH, 2, 2, 'FD');

  // Franja superior azul marino de la matrícula
  doc.setFillColor(...AZUL_PLACA);
  doc.roundedRect(placaX, placaY, placaW, 5.2, 1.8, 1.8, 'F');
  doc.rect(placaX, placaY + 3.4, placaW, 1.8, 'F');

  // Tornillitos de la placa
  doc.setFillColor(226, 232, 240);
  doc.circle(placaX + 3, placaY + 2.6, 0.7, 'F');
  doc.circle(placaX + placaW - 3, placaY + 2.6, 0.7, 'F');

  // Etiqueta PLACA en la franja superior
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(255, 255, 255);
  doc.text(pdfSafe(etiquetaMatricula), placaX + placaW / 2, placaY + 3.7, { align: 'center' });

  // Número de placa grande centrado en monospace negrita
  const fontPlaca = placaTexto.length > 11 ? 9.5 : placaTexto.length > 8 ? 11.5 : 13.5;
  doc.setFont('courier', 'bold');
  doc.setFontSize(fontPlaca);
  doc.setTextColor(15, 23, 42);
  doc.text(pdfSafe(placaTexto), placaX + placaW / 2, placaY + 13.2, { align: 'center' });

  // Contenido izquierdo de la placa metálica
  const xTxt = M + 7;
  const maxTxtW = placaX - xTxt - 5;

  // Marca · Propietario
  const lineaTop = [eq.marca?.toUpperCase(), eq.propietario?.toUpperCase()].filter(Boolean).join('  ·  ') || 'CONTROL DE MAQUINARIA Y VEHÍCULOS';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(71, 85, 105);
  doc.text(pdfSafe(doc.splitTextToSize(lineaTop, maxTxtW)[0] ?? ''), xTxt, y + 6.5);

  // NOMBRE DEL EQUIPO grande en negrita
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.setTextColor(15, 23, 42);
  const nomLineas = doc.splitTextToSize(pdfSafe(eq.equipo.toUpperCase()), maxTxtW) as string[];
  doc.text(nomLineas[0] ?? '', xTxt, y + 13.8);

  // Modelo · Año · Tipo · Ubicación
  const metaLinea = [
    eq.modelo ? `Modelo: ${eq.modelo}` : '',
    eq.anio ? `Año: ${eq.anio}` : '',
    eq.tipo ? `Tipo: ${eq.tipo}` : '',
    eq.ubicacion ? `Ubic.: ${eq.ubicacion}` : '',
  ].filter(Boolean).join('  ·  ');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(51, 65, 85);
  if (metaLinea) {
    doc.text(pdfSafe(doc.splitTextToSize(metaLinea, maxTxtW)[0] ?? ''), xTxt, y + 19.5);
  }

  // Serial NIV / Serial Motor / Combustible / Encargado abajo
  const eqExt = eq as MaquinariaEquipo & { motor_serial?: string | null; estado_operativo?: string | null };
  const subMeta = [
    eq.serial ? `NIV: ${eq.serial}` : '',
    eqExt.motor_serial ? `Motor: ${eqExt.motor_serial}` : '',
    eq.combustible ? `Comb.: ${eq.combustible}` : '',
    eq.encargado_responsable ? `Resp.: ${eq.encargado_responsable}` : '',
  ].filter(Boolean).join('  ·  ');
  if (subMeta) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(71, 85, 105);
    doc.text(pdfSafe(doc.splitTextToSize(subMeta, maxTxtW)[0] ?? ''), xTxt, y + 23.8);
  }

  doc.setTextColor(...TINTA);
  return y + alto + 4.5;
}

/** Dibuja una ficha técnica de un registro de MANTENIMIENTO Y SERVICIO. */
function dibujarFichaMantenimiento(
  doc: JsPDF,
  autoTable: AutoTable,
  reg: RegistroMantenimientoServicio,
  yInicial: number,
): number {
  const H = doc.internal.pageSize.getHeight();
  let y = yInicial;
  if (y > H - 56) {
    doc.addPage();
    y = 18;
  }

  const facturaTexto = [
    reg.numeroFactura ? `N° ${reg.numeroFactura}` : '',
    reg.facturas.length ? reg.facturas.map((f) => f.nombre).join(', ') : '',
  ].filter(Boolean).join(' · ') || 'Sin factura adjunta';

  const partesCosto: string[] = [];
  if (reg.costoServicio != null) partesCosto.push(fmtMontoMoneda(reg.costoServicio, reg.moneda));
  if (reg.costoServicioBs != null && (reg.costoServicio == null || reg.moneda !== 'Bs')) {
    partesCosto.push(fmtMontoMoneda(reg.costoServicioBs, 'Bs'));
  }
  const costoTexto = partesCosto.length ? partesCosto.join(' / ') : 'Sin costo registrado';

  const comprobanteTexto = reg.numeroComprobantePago
    ? reg.numeroComprobantePago
    : (reg.datosPago?.fechaPago ? `Pagado el ${fmtFechaCorta(reg.datosPago.fechaPago)}` : '—');

  const cabecera = [
    reg.codigo,
    reg.tipoMantenimiento.toUpperCase(),
    `Fecha: ${fmtFechaCorta(reg.fecha)}`,
    reg.codigoReferencia && reg.codigoReferencia !== 'HISTÓRICO' ? `Ref: ${reg.codigoReferencia}` : (reg.esHistorico ? 'HISTÓRICO' : ''),
  ].filter(Boolean).join('   |   ');

  const filas: unknown[][] = [
    [
      { content: 'Tipo de mantenimiento', styles: { fontStyle: 'bold', fillColor: FONDO_ETIQ } },
      { content: pdfSafe(reg.tipoMantenimiento.toUpperCase()), colSpan: 3, styles: { fontStyle: 'bold', textColor: [15, 23, 42] } },
    ],
    [
      { content: 'Servicio realizado', styles: { fontStyle: 'bold', fillColor: FONDO_ETIQ } },
      { content: pdfSafe(reg.servicioRealizado || '—'), colSpan: 3 },
    ],
    [
      { content: 'Taller o mecánico', styles: { fontStyle: 'bold', fillColor: FONDO_ETIQ } },
      { content: pdfSafe(reg.tallerOMecanico || '—') },
      { content: 'Costo del servicio', styles: { fontStyle: 'bold', fillColor: FONDO_ETIQ } },
      { content: pdfSafe(costoTexto), styles: { fontStyle: 'bold', halign: 'right', textColor: reg.costoServicio != null ? NARANJA : GRIS_SUB } },
    ],
    [
      { content: 'Solicitado por', styles: { fontStyle: 'bold', fillColor: FONDO_ETIQ } },
      { content: pdfSafe(reg.solicitadoPor || '—') },
      { content: reg.autorizadoPor ? 'Autorizado / Analista' : 'Analista de solicitud', styles: { fontStyle: 'bold', fillColor: FONDO_ETIQ } },
      { content: pdfSafe([reg.autorizadoPor ? `Aut.: ${reg.autorizadoPor}` : '', reg.analistaSolicitud || ''].filter(Boolean).join(' · ') || '—') },
    ],
    [
      { content: 'N° Comprobante (Tesorería)', styles: { fontStyle: 'bold', fillColor: FONDO_ETIQ } },
      { content: pdfSafe(comprobanteTexto), styles: { fontStyle: reg.numeroComprobantePago ? 'bold' : 'normal' } },
      { content: 'Factura / soporte', styles: { fontStyle: 'bold', fillColor: FONDO_ETIQ } },
      { content: pdfSafe(facturaTexto) },
    ],
  ];

  if (reg.manoObraCosto != null || reg.manoObraDescripcion) {
    const moTexto = reg.manoObraCosto != null
      ? fmtMontoMoneda(reg.manoObraCosto, reg.moneda)
      : '—';
    const totalConMo = (reg.costoServicio ?? 0) + (reg.manoObraCosto ?? 0);
    filas.push([
      { content: 'Mano de obra', styles: { fontStyle: 'bold', fillColor: FONDO_ETIQ } },
      { content: pdfSafe(reg.manoObraDescripcion || 'Mano de obra del servicio') },
      { content: 'Costo mano de obra', styles: { fontStyle: 'bold', fillColor: FONDO_ETIQ } },
      { content: pdfSafe(moTexto), styles: { fontStyle: 'bold', halign: 'right', textColor: reg.manoObraCosto != null ? NARANJA : GRIS_SUB } },
    ]);
    if (reg.costoServicio != null && reg.manoObraCosto != null && reg.manoObraCosto > 0) {
      filas.push([
        { content: 'Total (servicio + mano de obra)', colSpan: 3, styles: { fontStyle: 'bold', halign: 'right', fillColor: FONDO_TOTAL, textColor: TINTA } },
        { content: pdfSafe(fmtMontoMoneda(totalConMo, reg.moneda)), styles: { fontStyle: 'bold', halign: 'right', fillColor: FONDO_TOTAL, textColor: NARANJA } },
      ]);
    }
  }

  if (reg.datosPago?.metodoTexto || reg.horometro != null || reg.kilometraje != null) {
    const lectura = [
      reg.horometro != null ? `Horóm.: ${reg.horometro.toLocaleString('es-VE')} h` : '',
      reg.kilometraje != null ? `Km: ${reg.kilometraje.toLocaleString('es-VE')} km` : '',
    ].filter(Boolean).join(' · ');
    filas.push([
      { content: 'Datos del pago', styles: { fontStyle: 'bold', fillColor: FONDO_ETIQ } },
      { content: pdfSafe(reg.datosPago?.metodoTexto || '—') },
      { content: 'Lectura / estado', styles: { fontStyle: 'bold', fillColor: FONDO_ETIQ } },
      { content: pdfSafe([lectura, reg.estadoCompra].filter(Boolean).join(' · ') || '—') },
    ]);
  }

  autoTable(doc, {
    startY: y,
    margin: { left: M, right: M, top: 18, bottom: 18 },
    head: [[{ content: pdfSafe(cabecera), colSpan: 4 }]],
    body: filas,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.2,
      cellPadding: 2.3,
      lineColor: BORDE,
      lineWidth: 0.25,
      textColor: TINTA,
      overflow: 'linebreak',
      valign: 'middle',
    },
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    columnStyles: {
      0: { cellWidth: 40 },
      1: { cellWidth: 'auto' },
      2: { cellWidth: 38 },
      3: { cellWidth: 'auto' },
    },
  });

  return finalY(doc) + 4;
}

/** Dibuja una ficha estilo factura para un registro de REPUESTOS E INSUMOS. */
function dibujarFichaRepuestos(
  doc: JsPDF,
  autoTable: AutoTable,
  reg: RegistroRepuestosInsumos,
  yInicial: number,
): number {
  const H = doc.internal.pageSize.getHeight();
  let y = yInicial;
  if (y > H - 62) {
    doc.addPage();
    y = 18;
  }

  const cabecera = [
    reg.codigo,
    `FECHA: ${fmtFechaCorta(reg.fecha)}`,
    reg.codigoReferencia && reg.codigoReferencia !== 'HISTÓRICO' ? `REF: ${reg.codigoReferencia}` : (reg.esHistorico ? 'HISTÓRICO' : ''),
    reg.proveedor ? `PROVEEDOR: ${reg.proveedor.toUpperCase()}` : '',
  ].filter(Boolean).join('   |   ');

  const facturaCabTexto = [
    reg.numeroFactura ? `N° ${reg.numeroFactura}` : '',
    reg.facturas.length ? reg.facturas.map((f) => f.nombre).join(', ') : '',
  ].filter(Boolean).join(' · ') || 'Sin factura adjunta';

  // Bloque de cabecera de la factura
  autoTable(doc, {
    startY: y,
    margin: { left: M, right: M, top: 18, bottom: 18 },
    head: [[{ content: pdfSafe(cabecera), colSpan: 4 }]],
    body: [
      [
        { content: 'Solicitado por', styles: { fontStyle: 'bold', fillColor: FONDO_ETIQ } },
        { content: pdfSafe(reg.solicitadoPor || '—') },
        { content: 'Analista de compras', styles: { fontStyle: 'bold', fillColor: FONDO_ETIQ } },
        { content: pdfSafe(reg.analistaSolicitud || '—') },
      ],
      [
        { content: 'Proveedor', styles: { fontStyle: 'bold', fillColor: FONDO_ETIQ } },
        { content: pdfSafe(reg.proveedor || '—'), styles: { fontStyle: 'bold' } },
        { content: 'N° Comprobante (Tesorería)', styles: { fontStyle: 'bold', fillColor: FONDO_ETIQ } },
        { content: pdfSafe(reg.numeroComprobantePago || '—'), styles: { fontStyle: reg.numeroComprobantePago ? 'bold' : 'normal' } },
      ],
      [
        { content: 'Datos del pago', styles: { fontStyle: 'bold', fillColor: FONDO_ETIQ } },
        { content: pdfSafe(reg.datosPago?.metodoTexto || '—') },
        { content: 'N° Factura / soporte', styles: { fontStyle: 'bold', fillColor: FONDO_ETIQ } },
        { content: pdfSafe(facturaCabTexto) },
      ],
    ],
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 8.1, cellPadding: 2.1, lineColor: BORDE, lineWidth: 0.25, textColor: TINTA, overflow: 'linebreak' },
    headStyles: { fillColor: AZUL_PLACA, textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8.4 },
    columnStyles: { 0: { cellWidth: 34 }, 2: { cellWidth: 40 } },
  });

  y = finalY(doc);

  // Tabla estilo factura: DESCRIPCIÓN DE LOS REPUESTOS E INSUMOS (soporta doble moneda $ + Bs, categoría, marca y N° fact.)
  const cuerpoItems = reg.items.map((it) => {
    const metaExtra = [
      it.categoria ? it.categoria : '',
      it.marca ? `Marca: ${it.marca}` : '',
      it.numeroFactura ? `Fact. #${it.numeroFactura}` : '',
    ].filter(Boolean).join(' · ');
    const descCompleta = metaExtra
      ? `- ${it.descripcion.toUpperCase()}\n  (${metaExtra})`
      : `- ${it.descripcion.toUpperCase()}`;

    const pUnitPartes: string[] = [];
    if (it.precioUnitario != null) pUnitPartes.push(fmtMontoMoneda(it.precioUnitario, it.moneda));
    if (it.precioUnitarioBs != null && (it.precioUnitario == null || it.moneda !== 'Bs')) {
      pUnitPartes.push(fmtMontoMoneda(it.precioUnitarioBs, 'Bs'));
    }
    const subPartes: string[] = [];
    if (it.subtotal != null) subPartes.push(fmtMontoMoneda(it.subtotal, it.moneda));
    if (it.subtotalBs != null && (it.subtotal == null || it.moneda !== 'Bs')) {
      subPartes.push(fmtMontoMoneda(it.subtotalBs, 'Bs'));
    }

    return [
      pdfSafe(descCompleta),
      it.cantidad.toLocaleString('es-VE', { maximumFractionDigits: 2 }),
      pdfSafe(it.unidad.toUpperCase()),
      pdfSafe(pUnitPartes.length ? pUnitPartes.join('\n') : '—'),
      pdfSafe(subPartes.length ? subPartes.join('\n') : '—'),
    ];
  });

  const filaManoObra = (reg.manoObraCosto != null && reg.manoObraCosto > 0) || reg.manoObraDescripcion
    ? [[
        pdfSafe(`- MANO DE OBRA${reg.manoObraDescripcion ? `\n  (${reg.manoObraDescripcion})` : ''}`),
        '1',
        'SERV',
        pdfSafe(reg.manoObraCosto != null ? fmtMontoMoneda(reg.manoObraCosto, reg.moneda) : '—'),
        pdfSafe(reg.manoObraCosto != null ? fmtMontoMoneda(reg.manoObraCosto, reg.moneda) : '—'),
      ]]
    : [];

  const totalCombinado = reg.total != null || (reg.manoObraCosto != null && reg.manoObraCosto > 0)
    ? Math.round((((reg.total ?? 0) + (reg.manoObraCosto ?? 0)) + Number.EPSILON) * 100) / 100
    : null;

  const totPartes: string[] = [];
  if (totalCombinado != null) totPartes.push(fmtMontoMoneda(totalCombinado, reg.moneda));
  if (reg.totalBs != null && (reg.total == null || reg.moneda !== 'Bs')) {
    totPartes.push(fmtMontoMoneda(reg.totalBs, 'Bs'));
  }

  const filaTotal = [
    {
      content: filaManoObra.length ? 'TOTAL REPUESTOS + MANO DE OBRA' : 'TOTAL REPUESTOS E INSUMOS',
      colSpan: 4,
      styles: { fontStyle: 'bold', halign: 'right', fillColor: FONDO_TOTAL, textColor: TINTA },
    },
    { content: pdfSafe(totPartes.length ? totPartes.join('\n') : '—'), styles: { fontStyle: 'bold', halign: 'right', fillColor: FONDO_TOTAL, textColor: NARANJA } },
  ];

  autoTable(doc, {
    startY: y,
    margin: { left: M, right: M, top: 18, bottom: 18 },
    head: [['DESCRIPCIÓN DE LOS REPUESTOS E INSUMOS', 'CANT.', 'UNID.', 'PRECIO UNIT.', 'TOTAL']],
    body: [...cuerpoItems, ...filaManoObra, filaTotal],
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 8.2, cellPadding: 2.2, lineColor: BORDE, lineWidth: 0.25, textColor: TINTA, overflow: 'linebreak' },
    headStyles: { fillColor: FONDO_ETIQ, textColor: TINTA, fontStyle: 'bold', fontSize: 7.8 },
    columnStyles: {
      0: { cellWidth: 'auto', fontStyle: 'bold' },
      1: { cellWidth: 16, halign: 'right' },
      2: { cellWidth: 16, halign: 'center' },
      3: { cellWidth: 28, halign: 'right' },
      4: { cellWidth: 30, halign: 'right', fontStyle: 'bold' },
    },
  });

  return finalY(doc) + 5;
}

/** Banda de totales del equipo o gran total. */
function dibujarBarraTotales(doc: JsPDF, yInicial: number, etiqueta: string, textoMonto: string, destacado = false): number {
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  let y = yInicial;
  if (y > H - 26) {
    doc.addPage();
    y = 18;
  }
  const alto = destacado ? 10 : 8.5;
  doc.setFillColor(...(destacado ? [30, 41, 59] as [number, number, number] : FONDO_TOTAL));
  doc.setDrawColor(...(destacado ? [30, 41, 59] as [number, number, number] : NARANJA));
  doc.setLineWidth(0.45);
  doc.roundedRect(M, y, W - 2 * M, alto, 1.8, 1.8, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(destacado ? 9.5 : 8.8);
  doc.setTextColor(...(destacado ? [255, 255, 255] as [number, number, number] : TINTA));
  doc.text(pdfSafe(etiqueta), M + 4, y + alto * 0.65);

  doc.setFontSize(destacado ? 10.5 : 9.5);
  doc.setTextColor(...(destacado ? [253, 186, 116] as [number, number, number] : NARANJA));
  doc.text(pdfSafe(textoMonto), W - M - 4, y + alto * 0.66, { align: 'right' });

  doc.setTextColor(...TINTA);
  return y + alto + 4;
}

/**
 * Leyenda final obligatoria de PRÓXIMO MANTENIMIENTO:
 * centrada, en negrita y con letra un poco más grande.
 */
function dibujarProximoMantenimientoCentrado(doc: JsPDF, yInicial: number, etiqueta: string, detalle?: string | null): number {
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  let y = yInicial;
  if (y > H - 28) {
    doc.addPage();
    y = 20;
  }
  const alto = detalle && !etiqueta.toUpperCase().includes(detalle.toUpperCase()) ? 14 : 11;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(...AZUL_PLACA);
  doc.setLineWidth(0.5);
  doc.roundedRect(M, y, W - 2 * M, alto, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...AZUL_PLACA);
  doc.text(pdfSafe(etiqueta.toUpperCase()), W / 2, y + (alto > 12 ? 6.5 : 7.3), { align: 'center' });

  if (detalle && !etiqueta.toUpperCase().includes(detalle.toUpperCase())) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...GRIS_SUB);
    doc.text(pdfSafe(detalle), W / 2, y + 11.4, { align: 'center' });
  }

  doc.setTextColor(...TINTA);
  return y + alto + 6;
}

export interface OpcionesPdfReporteDinamico {
  tipoReporte: TipoReporteBitacora;
  fichas: FichaEquipoReporte[];
  subtituloFiltros: string;
  incluirImagenesFacturas?: boolean;
}

/** Genera el PDF del Reporte Dinámico de Bitácora y lo abre en la vista previa del sistema. */
export async function generarReporteDinamicoBitacoraPdf(opts: OpcionesPdfReporteDinamico): Promise<void> {
  const { jsPDF, autoTable } = await cargarPdf();
  const doc = new jsPDF({ unit: 'mm', format: 'letter', orientation: 'portrait' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();

  const esMant = opts.tipoReporte === 'mantenimiento_servicio';
  const titulo = esMant
    ? 'REPORTE DINÁMICO · MANTENIMIENTO Y SERVICIO'
    : 'REPORTE DINÁMICO · REPUESTOS E INSUMOS';

  let y = await encabezadoPdf(doc, titulo, opts.subtituloFiltros);

  if (!opts.fichas.length) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(10);
    doc.setTextColor(...GRIS_SUB);
    doc.text('No se encontraron registros para los filtros seleccionados.', W / 2, y + 14, { align: 'center' });
    piesPdf(doc, titulo);
    previewPdf(doc, `${nombreArchivo(titulo)}.pdf`);
    return;
  }

  const facturasParaAnexo: Array<{ equipo: string; ref: string; adj: FacturaAdjunto }> = [];
  const montosGlobales: Array<{ monto: number | null; moneda: string }> = [];

  for (let idx = 0; idx < opts.fichas.length; idx++) {
    const ficha = opts.fichas[idx];
    if (idx > 0) {
      if (y > H - 75) {
        doc.addPage();
        y = 18;
      } else {
        y += 3;
      }
    }

    // 1. Placa metálica + matrícula visual del equipo
    y = dibujarPlacaEquipoPdf(doc, ficha.equipo, y);

    if (esMant) {
      if (!ficha.mantenimientos.length) {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(8.5);
        doc.setTextColor(...GRIS_SUB);
        doc.text('Sin mantenimientos ni servicios registrados en el período seleccionado.', M + 2, y + 3);
        y += 9;
      } else {
        for (const reg of ficha.mantenimientos) {
          y = dibujarFichaMantenimiento(doc, autoTable, reg, y);
          montosGlobales.push({ monto: reg.costoServicio, moneda: reg.moneda });
          if (reg.manoObraCosto != null && reg.manoObraCosto > 0) {
            montosGlobales.push({ monto: reg.manoObraCosto, moneda: reg.moneda });
          }
          if (reg.costoServicioBs != null && (reg.costoServicio == null || reg.moneda !== 'Bs')) {
            montosGlobales.push({ monto: reg.costoServicioBs, moneda: 'Bs' });
          }
          for (const fac of reg.facturas) {
            facturasParaAnexo.push({ equipo: ficha.equipo.equipo, ref: [reg.codigo, reg.codigoReferencia].filter(Boolean).join(' · ') || fmtFechaCorta(reg.fecha), adj: fac });
          }
        }
        y = dibujarBarraTotales(
          doc,
          y,
          `TOTAL SERVICIOS (${ficha.mantenimientos.length}) · ${ficha.equipo.equipo}`,
          formatearTotalesPorMoneda(ficha.totalesMantPorMoneda),
        );
      }

      // Próximo mantenimiento centrado, en negrita y letra un poquito más grande
      y = dibujarProximoMantenimientoCentrado(
        doc,
        y,
        ficha.proximoMantenimiento.etiqueta,
        ficha.proximoMantenimiento.detalleLectura,
      );
    } else {
      if (!ficha.repuestos.length) {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(8.5);
        doc.setTextColor(...GRIS_SUB);
        doc.text('Sin repuestos ni insumos registrados en el período seleccionado.', M + 2, y + 3);
        y += 9;
      } else {
        for (const reg of ficha.repuestos) {
          y = dibujarFichaRepuestos(doc, autoTable, reg, y);
          montosGlobales.push({ monto: reg.total, moneda: reg.moneda });
          if (reg.manoObraCosto != null && reg.manoObraCosto > 0) {
            montosGlobales.push({ monto: reg.manoObraCosto, moneda: reg.moneda });
          }
          if (reg.totalBs != null && (reg.total == null || reg.moneda !== 'Bs')) {
            montosGlobales.push({ monto: reg.totalBs, moneda: 'Bs' });
          }
          for (const fac of reg.facturas) {
            facturasParaAnexo.push({ equipo: ficha.equipo.equipo, ref: [reg.codigo, reg.codigoReferencia].filter(Boolean).join(' · ') || fmtFechaCorta(reg.fecha), adj: fac });
          }
        }
        y = dibujarBarraTotales(
          doc,
          y,
          `TOTAL REPUESTOS E INSUMOS (${ficha.repuestos.length}) · ${ficha.equipo.equipo}`,
          formatearTotalesPorMoneda(ficha.totalesRepPorMoneda),
        );
      }
    }
  }

  // Gran total general cuando hay más de un equipo
  if (opts.fichas.length > 1) {
    const granTotal = sumarTotalesPorMoneda(montosGlobales);
    const totalRegistros = opts.fichas.reduce(
      (acc, f) => acc + (esMant ? f.mantenimientos.length : f.repuestos.length),
      0,
    );
    y = dibujarBarraTotales(
      doc,
      y + 2,
      `GRAN TOTAL GENERAL · ${opts.fichas.length} EQUIPO(S) · ${totalRegistros} REGISTRO(S)`,
      formatearTotalesPorMoneda(granTotal),
      true,
    );
  }

  // Anexo opcional con imágenes de facturas adjuntas
  if (opts.incluirImagenesFacturas && facturasParaAnexo.length) {
    const vistos = new Set<string>();
    const unicas = facturasParaAnexo.filter((f) => {
      const k = `${f.adj.bucket}:${f.adj.path}`;
      if (vistos.has(k)) return false;
      vistos.add(k);
      return true;
    }).slice(0, 12);

    const cargadas = (await Promise.all(
      unicas.map(async (item) => {
        try {
          const url = await obtenerUrlFacturaBitacora(item.adj);
          const img = await urlADataUrl(url);
          return img ? { ...item, img } : null;
        } catch {
          return null;
        }
      }),
    )).filter((x): x is NonNullable<typeof x> => x !== null);

    if (cargadas.length) {
      doc.addPage();
      let ay = 18;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(...NARANJA);
      doc.text('ANEXO · FACTURAS Y COMPROBANTES ADJUNTOS', M, ay);
      ay += 6;
      const colW = (W - 2 * M - 6) / 2;
      const imgH = 74;
      for (let i = 0; i < cargadas.length; i += 2) {
        if (ay + imgH + 14 > H - 16) {
          doc.addPage();
          ay = 18;
        }
        for (const [k, it] of [cargadas[i], cargadas[i + 1]].entries()) {
          if (!it) continue;
          const x = M + k * (colW + 6);
          doc.setDrawColor(...BORDE);
          doc.setLineWidth(0.35);
          doc.roundedRect(x, ay, colW, imgH, 1.5, 1.5, 'S');
          try {
            doc.addImage(it.img.data, it.img.tipo, x + 1.5, ay + 1.5, colW - 3, imgH - 3, undefined, 'FAST');
          } catch { /* imagen opcional */ }
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(7.2);
          doc.setTextColor(...TINTA);
          doc.text(pdfSafe(doc.splitTextToSize(`${it.equipo} · ${it.ref}`, colW)[0] ?? ''), x + colW / 2, ay + imgH + 4, { align: 'center' });
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(6.8);
          doc.setTextColor(...GRIS_SUB);
          doc.text(pdfSafe(doc.splitTextToSize(it.adj.nombre, colW)[0] ?? ''), x + colW / 2, ay + imgH + 7.5, { align: 'center' });
        }
        ay += imgH + 13;
      }
    }
  }

  const sufijo = opts.fichas.length === 1 ? opts.fichas[0].equipo.equipo : 'Todos los equipos';
  const nombrePdf = `${nombreArchivo(`${esMant ? 'Mantenimiento y Servicio' : 'Repuestos e Insumos'} - ${sufijo}`)}.pdf`;
  piesPdf(doc, esMant ? 'Bitácora · Mantenimiento y Servicio' : 'Bitácora · Repuestos e Insumos');
  previewPdf(doc, nombrePdf);
}
