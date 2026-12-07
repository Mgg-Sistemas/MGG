import { EMPRESA_NOMBRE, EMPRESA_RIF } from '@/shared/lib/empresa';
import { anchoLogoPdf, dibujarLogoPdf, loadLogoPdfEmpresa } from '@/shared/lib/pdfLogo';
import { pdfSafe } from '@/shared/lib/pdfSafe';
import { previewExcelArchivo, previewPdf } from '@/shared/lib/reportePreview';
import type { FilaReporteCompras } from './comprasMoldeable';

const ordenarCodigo = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

export function resumenOc(filas: readonly FilaReporteCompras[]) {
  const unicas = [...new Map(filas.map((f) => [f.id, f])).values()]
    .sort((a, b) => ordenarCodigo.compare(a.codigo, b.codigo));
  const ordenes = unicas.filter((f) => f.tipo_compra === 'orden' && /^OC-/i.test(f.codigo));
  const servicios = unicas.filter((f) => f.tipo_compra === 'servicio');
  const total = (registros: FilaReporteCompras[]) => registros.reduce((suma, f) => suma + importeAPagarCentavos(f), 0) / 100;
  return { ordenes, servicios, totalOcUsd: total(ordenes), totalServiciosUsd: total(servicios) };
}

function importeAPagarCentavos(fila: FilaReporteCompras): number {
  const saldo = Math.max(0, Math.round((fila.monto_usd || 0) * 100) - Math.round((fila.pagado_usd || 0) * 100));
  if (!fila.anticipo_pendiente) return saldo;
  return Math.min(saldo, Math.max(0, Math.round((fila.anticipo_usd ?? 0) * 100)));
}

const usd = (monto: number) => '$ ' + monto.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function notaManualServicio(nota: string | null | undefined): string {
  return (nota ?? '').trim()
    .replace(/^Orden de servicio OS-\d{4}-\d+\s*·[^\r\n]*?\.\s*\d+\s+piezas?(?:\(s\))? con nombre general:\s*al cotizar,\s*elige el producto del inventario o crea uno nuevo\./i, '')
    .replace(/^Orden de servicio OS-\d{4}-\d+\s*·[^\r\n]+?\.(?=\s*(?:\r?\n|$))/i, '')
    .trim();
}

export async function construirResumenOcPdf(filas: readonly FilaReporteCompras[], periodo: string) {
  const [{ jsPDF }, logo] = await Promise.all([
    import('jspdf'), loadLogoPdfEmpresa().catch(() => null),
  ]);
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const { ordenes, servicios, totalOcUsd, totalServiciosUsd } = resumenOc(filas);
  const margen = 14;
  const ancho = 182;
  const limite = 282;
  let y = 16;

  const naranja = [255, 138, 0] as const;
  const tinta = [30, 41, 59] as const;
  const gris = [100, 116, 139] as const;
  const inicioTarjetas = 54;

  function encabezado() {
    const cajaLogo = 14;
    if (logo) dibujarLogoPdf(doc, logo, margen, 11, cajaLogo);
    const x = logo ? margen + anchoLogoPdf(cajaLogo) + 4 : margen;
    doc.setFont('helvetica', 'bold').setFontSize(11).setTextColor(...tinta);
    doc.text(pdfSafe(EMPRESA_NOMBRE), x, 17);
    doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(...gris);
    doc.text('RIF: ' + EMPRESA_RIF, x, 22);
    doc.setDrawColor(...naranja).setLineWidth(.65).line(margen, 27, margen + ancho, 27);
    doc.setFont('helvetica', 'bold').setFontSize(18).setTextColor(...tinta);
    doc.text('Resumen de OC y servicios', margen, 38);
    doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(...gris);
    doc.text(pdfSafe(periodo), margen, 45);
    y = inicioTarjetas;
  }

  encabezado();
  const indicadores = [
    ['Total de OC', String(ordenes.length)],
    ['Total OC ($)', usd(totalOcUsd)],
    ['Total de servicios', String(servicios.length)],
    ['Total servicios ($)', usd(totalServiciosUsd)],
  ];
  const anchoIndicador = (ancho - 12) / indicadores.length;
  for (const [i, [etiqueta, valor]] of indicadores.entries()) {
    const x = margen + i * (anchoIndicador + 4);
    doc.setDrawColor(226, 232, 240).setFillColor(250, 247, 245).setLineWidth(.25).roundedRect(x, y, anchoIndicador, 19, 2, 2, 'FD');
    doc.setFillColor(...naranja).rect(x + 2, y, anchoIndicador - 4, .9, 'F');
    doc.setTextColor(...tinta);
    doc.setFontSize(9).text(etiqueta, x + 4, y + 6);
    doc.setFont('helvetica', 'bold').setFontSize(12).text(valor, x + 4, y + 14, { maxWidth: anchoIndicador - 8 });
    doc.setFont('helvetica', 'normal');
  }
  y += 25;

  const todas = [...ordenes, ...servicios];
  const totalConsolidado = totalOcUsd + totalServiciosUsd;
  const proveedores = new Map<string, { saldo: number; cantidad: number }>();
  const metodos = new Map<string, { saldo: number; cantidad: number }>();
  for (const fila of todas) {
    const proveedor = fila.proveedor?.trim() || 'Sin proveedor registrado';
    const grupo = proveedores.get(proveedor) ?? { saldo: 0, cantidad: 0 };
    grupo.saldo += importeAPagarCentavos(fila) / 100;
    grupo.cantidad++;
    proveedores.set(proveedor, grupo);
    if (fila.anticipo_metodo && fila.anticipo_pendiente) {
      const metodo = metodos.get(fila.anticipo_metodo) ?? { saldo: 0, cantidad: 0 };
      metodo.saldo += importeAPagarCentavos(fila) / 100;
      metodo.cantidad++;
      metodos.set(fila.anticipo_metodo, metodo);
    }
  }

  function bloqueResumen(titulo: string, monto: number, detalle: string, verde = false) {
    doc.setDrawColor(226, 232, 240).setFillColor(248, 250, 252).roundedRect(margen, y, ancho, 18, 2, 2, 'FD');
    const fondo = verde ? [22, 163, 74] : naranja;
    doc.setFillColor(fondo[0], fondo[1], fondo[2]).rect(margen, y, 1.2, 18, 'F');
    doc.setFont('helvetica', 'bold').setFontSize(10).setTextColor(...tinta);
    doc.text(pdfSafe(titulo), margen + 5, y + 6);
    const color = verde ? fondo : tinta;
    doc.setTextColor(color[0], color[1], color[2]);
    doc.text(usd(monto), margen + ancho - 5, y + 6, { align: 'right' });
    doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(...gris);
    doc.text(pdfSafe(detalle), margen + 5, y + 13);
    y += 22;
  }

  if (todas.length) {
    bloqueResumen('TOTAL CONSOLIDADO ($ USD)', totalConsolidado, `${todas.length} operaciones · ${proveedores.size} proveedores`, true);
    if (metodos.size) {
      doc.setFont('helvetica', 'bold').setFontSize(11).setTextColor(...naranja);
      doc.text('ANTICIPOS PENDIENTES POR MÉTODO ($ USD)', margen, y + 4);
      y += 9;
      for (const [metodo, grupo] of metodos) bloqueResumen(metodo, grupo.saldo, `${grupo.cantidad} anticipo(s) incluido(s) en el saldo consolidado`);
    }

    if (y > limite - 45) { doc.addPage(); encabezado(); }
    doc.setFont('helvetica', 'bold').setFontSize(11).setTextColor(...naranja);
    doc.text('RESUMEN POR PROVEEDOR', margen, y + 4);
    y += 9;
    const tarjetas = [...proveedores].sort((a, b) => b[1].saldo - a[1].saldo);
    const anchoProveedor = (ancho - 4) / 2;
    for (let i = 0; i < tarjetas.length; i += 2) {
      if (y > limite - 26) { doc.addPage(); encabezado(); }
      tarjetas.slice(i, i + 2).forEach(([proveedor, grupo], j) => {
        const x = margen + j * (anchoProveedor + 4);
        doc.setDrawColor(226, 232, 240).setFillColor(254, 252, 248).roundedRect(x, y, anchoProveedor, 22, 2, 2, 'FD');
        doc.setFillColor(...naranja).rect(x, y + 1, 1.2, 20, 'F');
        doc.setFont('helvetica', 'bold').setFontSize(9).setTextColor(...tinta);
        const nombre = doc.splitTextToSize(pdfSafe(proveedor), anchoProveedor - 8) as string[];
        doc.text(nombre.slice(0, 2), x + 4, y + 5);
        doc.setFont('helvetica', 'bold').setFontSize(10).setTextColor(22, 163, 74);
        doc.text(usd(grupo.saldo), x + 4, y + 17);
        doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(...gris);
        doc.text(`${grupo.cantidad} op. · ${(totalConsolidado > 0 ? grupo.saldo / totalConsolidado * 100 : 0).toFixed(1)}%`, x + anchoProveedor - 4, y + 17, { align: 'right' });
      });
      y += 26;
    }
  }

  function dibujarTarjeta(orden: FilaReporteCompras) {
    doc.setFont('helvetica', 'normal').setFontSize(10);
    const esServicio = orden.tipo_compra === 'servicio';
    const notaServicio = esServicio ? notaManualServicio(orden.nota_oc) : '';
    const detalle = esServicio
      ? ['Finalidad: ' + (orden.finalidad_servicio || '—'), ...(notaServicio ? ['Nota: ' + notaServicio] : [])]
      : ['Nota: ' + (orden.nota_oc || '—')];
    if (orden.ambito === 'creditos') detalle.unshift(orden.anticipo_pendiente
      ? 'Cuenta a crédito · anticipo a pagar'
      : 'Cuenta a crédito · saldo pendiente');
    if (orden.anticipo_pendiente) detalle.push(orden.anticipo_pendiente);
    const lineas = doc.splitTextToSize(pdfSafe([
      'Quién solicita: ' + (orden.solicitante_nombre || '—'),
      'Unidad solicitante: ' + orden.departamento,
      ...(orden.proveedor && orden.proveedor !== '—' ? ['Proveedor: ' + orden.proveedor] : []),
      ...detalle,
    ].join('\n')), ancho - 10) as string[];
    let offset = 0;
    while (offset < lineas.length) {
      const alto = 14 + Math.min(lineas.length - offset, 50) * 4.5;
      if (y + alto > limite && (alto <= limite - inicioTarjetas || limite - y < 35)) {
        doc.addPage();
        encabezado();
      }
      const cantidad = Math.min(lineas.length - offset, Math.floor((limite - y - 14) / 4.5));
      const altoBloque = 14 + cantidad * 4.5;
      doc.setDrawColor(226, 232, 240).setFillColor(254, 252, 248).setLineWidth(.25);
      doc.roundedRect(margen, y, ancho, altoBloque, 2, 2, 'FD');
      doc.setFillColor(...naranja).rect(margen, y + 2, 1, altoBloque - 4, 'F');
      doc.setFont('helvetica', 'bold').setFontSize(11).setTextColor(...tinta);
      doc.text(pdfSafe(orden.codigo + (offset ? ' (continuación)' : '')), margen + 5, y + 7);
      doc.text(usd(importeAPagarCentavos(orden) / 100), margen + ancho - 5, y + 7, { align: 'right' });
      doc.setFont('helvetica', 'normal').setFontSize(10);
      lineas.slice(offset, offset + cantidad).forEach((linea, i) => doc.text(linea, margen + 5, y + 13 + i * 4.5));
      offset += cantidad;
      y += altoBloque + 4;
    }
  }
  const grupos: [string, FilaReporteCompras[]][] = [
    ['Órdenes de compra', ordenes.filter((f) => f.ambito !== 'creditos')],
    ['Servicios', servicios.filter((f) => f.ambito !== 'creditos')],
    ['Cuentas a crédito pendientes', [...ordenes, ...servicios].filter((f) => f.ambito === 'creditos')],
  ];
  for (const [titulo, filas] of grupos) {
    if (!filas.length) continue;
    if (limite - y < 46) { doc.addPage(); encabezado(); }
    doc.setFont('helvetica', 'bold').setFontSize(12).setTextColor(...tinta);
    doc.text(pdfSafe(titulo), margen, y + 4);
    y += 9;
    for (const fila of filas) dibujarTarjeta(fila);
  }
  const paginas = doc.getNumberOfPages();
  for (let pagina = 1; pagina <= paginas; pagina++) {
    doc.setPage(pagina);
    doc.setDrawColor(226, 232, 240).setLineWidth(.25).line(margen, 285, margen + ancho, 285);
    doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(...gris);
    doc.text('Reporte de Compras', margen, 290);
    doc.text('Página ' + pagina + ' / ' + paginas, margen + ancho, 290, { align: 'right' });
  }
  return doc;
}

export async function mostrarResumenOcPdf(filas: readonly FilaReporteCompras[], periodo: string) {
  const doc = await construirResumenOcPdf(filas, periodo);
  previewPdf(doc, 'resumen-de-oc-y-servicios.pdf');
}

function filaResumenDatos(orden: FilaReporteCompras, tasaBcv: number) {
  const esServicio = orden.tipo_compra === 'servicio';
  const esCredito = orden.ambito === 'creditos';
  const tipo = esCredito ? (esServicio ? 'Servicio (Crédito)' : 'OC (Crédito)') : (esServicio ? 'Servicio' : 'Orden de compra');
  const importeUsd = importeAPagarCentavos(orden) / 100;
  const importeBs = tasaBcv > 0 ? Math.round(importeUsd * tasaBcv * 100) / 100 : 0;
  const notaServicio = esServicio ? notaManualServicio(orden.nota_oc) : '';
  const detalle = esServicio
    ? [orden.finalidad_servicio ? `Finalidad: ${orden.finalidad_servicio}` : '', notaServicio ? `Nota: ${notaServicio}` : ''].filter(Boolean).join(' · ')
    : (orden.nota_oc || '').trim();
  const condicion = [
    esCredito ? (orden.anticipo_pendiente ? 'Cuenta a crédito · anticipo a pagar' : 'Cuenta a crédito · saldo pendiente') : '',
    orden.anticipo_pendiente || '',
  ].filter(Boolean).join(' · ');
  return { tipo, importeUsd, importeBs, detalle, condicion };
}

/** Construye Excel (.xlsx) del Resumen de OC y servicios (hoja Resumen + hoja Detalle). */
export async function construirResumenOcExcel(
  filas: readonly FilaReporteCompras[],
  periodo: string,
  tasaBcv = 0,
): Promise<ArrayBuffer> {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  wb.creator = EMPRESA_NOMBRE;
  wb.created = new Date();

  const { ordenes, servicios, totalOcUsd, totalServiciosUsd } = resumenOc(filas);
  const todas = [...ordenes, ...servicios];
  const totalConsolidado = totalOcUsd + totalServiciosUsd;
  const tasa = Number(tasaBcv) || 0;

  const proveedores = new Map<string, { saldo: number; cantidad: number }>();
  for (const f of todas) {
    const prov = f.proveedor?.trim() || 'Sin proveedor registrado';
    const g = proveedores.get(prov) ?? { saldo: 0, cantidad: 0 };
    g.saldo += importeAPagarCentavos(f) / 100;
    g.cantidad++;
    proveedores.set(prov, g);
  }

  const ws = wb.addWorksheet('Resumen', { views: [{ showGridLines: true }] });
  ws.columns = [{ width: 4 }, { width: 34 }, { width: 16 }, { width: 20 }, { width: 22 }];
  ws.mergeCells('B2:E2');
  ws.getCell('B2').value = `${EMPRESA_NOMBRE} · RESUMEN DE OC Y SERVICIOS`;
  ws.getCell('B2').font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FFFF8A00' } };
  ws.mergeCells('B3:E3');
  ws.getCell('B3').value = `${periodo}${tasa > 0 ? ` | Tasa BCV: Bs ${tasa.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}/$` : ''}`;
  ws.getCell('B3').font = { name: 'Arial', size: 9, italic: true, color: { argb: 'FF64748B' } };

  const kpiRows: [string, number | string, number | string][] = [
    ['Total de OC', ordenes.length, totalOcUsd],
    ['Total de servicios', servicios.length, totalServiciosUsd],
    ['TOTAL CONSOLIDADO', todas.length, totalConsolidado],
  ];
  const hKpi = ws.getRow(5);
  ['Concepto', 'Operaciones', 'Monto ($)', ...(tasa > 0 ? ['Monto (Bs)'] : [])].forEach((c, i) => {
    const cell = hKpi.getCell(2 + i);
    cell.value = c;
    cell.font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFF8A00' } };
    cell.alignment = { horizontal: i === 0 ? 'left' : 'right' };
  });
  kpiRows.forEach(([label, cnt, val], idx) => {
    const r = ws.getRow(6 + idx);
    r.getCell(2).value = label;
    r.getCell(3).value = cnt;
    r.getCell(4).value = val;
    r.getCell(4).numFmt = '"$"#,##0.00';
    if (tasa > 0) {
      r.getCell(5).value = Math.round(Number(val) * tasa * 100) / 100;
      r.getCell(5).numFmt = '"Bs "#,##0.00';
    }
    const esTot = idx === 2;
    for (let c = 2; c <= (tasa > 0 ? 5 : 4); c++) {
      r.getCell(c).font = { name: 'Arial', size: 9, bold: esTot, color: { argb: esTot ? 'FF15803D' : 'FF1E293B' } };
      if (esTot) r.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0FDF4' } };
    }
  });

  let rowIdx = 11;
  ws.getCell(`B${rowIdx}`).value = 'RESUMEN POR PROVEEDOR';
  ws.getCell(`B${rowIdx}`).font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF1E293B' } };
  rowIdx++;
  const hProv = ws.getRow(rowIdx);
  ['Proveedor', 'Operaciones', 'Saldo ($)', ...(tasa > 0 ? ['Saldo (Bs)'] : [])].forEach((c, i) => {
    const cell = hProv.getCell(2 + i);
    cell.value = c;
    cell.font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF334155' } };
    cell.alignment = { horizontal: i === 0 ? 'left' : 'right' };
  });
  rowIdx++;
  const provSorted = [...proveedores].sort((a, b) => b[1].saldo - a[1].saldo);
  for (const [prov, g] of provSorted) {
    const r = ws.getRow(rowIdx++);
    r.getCell(2).value = prov;
    r.getCell(3).value = g.cantidad;
    r.getCell(4).value = g.saldo;
    r.getCell(4).numFmt = '"$"#,##0.00';
    if (tasa > 0) {
      r.getCell(5).value = Math.round(g.saldo * tasa * 100) / 100;
      r.getCell(5).numFmt = '"Bs "#,##0.00';
    }
    for (let c = 2; c <= (tasa > 0 ? 5 : 4); c++) r.getCell(c).font = { name: 'Arial', size: 8.5, color: { argb: 'FF1E293B' } };
  }

  const wd = wb.addWorksheet('OC y Servicios', {
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    views: [{ state: 'frozen', ySplit: 5 }],
  });
  const cols = [
    { label: 'Tipo', width: 18, align: 'left' as const },
    { label: 'Código', width: 18, align: 'left' as const },
    { label: 'Fecha', width: 13, align: 'center' as const },
    { label: 'Proveedor', width: 28, align: 'left' as const },
    { label: 'Departamento', width: 22, align: 'left' as const },
    { label: 'Solicitante', width: 22, align: 'left' as const },
    { label: 'Importe a pagar ($)', width: 18, align: 'right' as const },
    ...(tasa > 0 ? [{ label: 'Importe a pagar (Bs)', width: 20, align: 'right' as const }] : []),
    { label: 'Nota / Finalidad', width: 40, align: 'left' as const },
    { label: 'Condición / Anticipo', width: 28, align: 'left' as const },
  ];
  wd.columns = [{ width: 4 }, ...cols.map((c) => ({ width: c.width }))];
  wd.mergeCells(2, 2, 2, cols.length + 1);
  wd.getCell(2, 2).value = `${EMPRESA_NOMBRE} · DETALLE DE OC Y SERVICIOS PENDIENTES`;
  wd.getCell(2, 2).font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FFFF8A00' } };
  wd.mergeCells(3, 2, 3, cols.length + 1);
  wd.getCell(3, 2).value = periodo;
  wd.getCell(3, 2).font = { name: 'Arial', size: 8.5, italic: true, color: { argb: 'FF64748B' } };

  const hr = wd.getRow(5);
  hr.height = 24;
  cols.forEach((c, idx) => {
    const cell = hr.getCell(idx + 2);
    cell.value = c.label;
    cell.font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFF8A00' } };
    cell.alignment = { horizontal: c.align, vertical: 'middle', wrapText: true };
  });

  todas.forEach((f, idx) => {
    const d = filaResumenDatos(f, tasa);
    const r = wd.getRow(6 + idx);
    const vals: (string | number)[] = [
      d.tipo, f.codigo, f.fecha || '', f.proveedor || 'Sin proveedor registrado', f.departamento || '', f.solicitante_nombre || '',
      d.importeUsd, ...(tasa > 0 ? [d.importeBs] : []), d.detalle, d.condicion,
    ];
    vals.forEach((v, ci) => {
      const cell = r.getCell(ci + 2);
      cell.value = v;
      cell.font = { name: 'Arial', size: 8.5, bold: ci === 1 || ci === 6, color: { argb: 'FF1E293B' } };
      cell.alignment = { horizontal: cols[ci].align, vertical: 'middle', wrapText: ci >= cols.length - 2 };
      if (ci === 6) cell.numFmt = '"$"#,##0.00';
      if (tasa > 0 && ci === 7) cell.numFmt = '"Bs "#,##0.00';
      if (idx % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAF6F0' } };
    });
  });

  const tr = wd.getRow(6 + todas.length);
  tr.height = 22;
  cols.forEach((c, ci) => {
    const cell = tr.getCell(ci + 2);
    cell.font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FF15803D' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0FDF4' } };
    cell.alignment = { horizontal: c.align, vertical: 'middle' };
    if (ci === 0) cell.value = 'TOTAL';
    else if (ci === 1) cell.value = `${ordenes.length} OC · ${servicios.length} Serv.`;
    else if (ci === 6) { cell.value = totalConsolidado; cell.numFmt = '"$"#,##0.00'; }
    else if (tasa > 0 && ci === 7) { cell.value = Math.round(totalConsolidado * tasa * 100) / 100; cell.numFmt = '"Bs "#,##0.00'; }
  });

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

export async function descargarResumenOcExcel(filas: readonly FilaReporteCompras[], periodo: string, tasaBcv = 0) {
  const bytes = await construirResumenOcExcel(filas, periodo, tasaBcv);
  await previewExcelArchivo(bytes, 'resumen-de-oc-y-servicios.xlsx');
}

/** Construye CSV (con BOM y protección contra formula injection) del Resumen de OC y servicios. */
export function construirResumenOcCsv(filas: readonly FilaReporteCompras[], tasaBcv = 0): string {
  const { ordenes, servicios } = resumenOc(filas);
  const todas = [...ordenes, ...servicios];
  const tasa = Number(tasaBcv) || 0;
  const esc = (val: unknown) => {
    let s = String(val ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return (s.includes(';') || s.includes('"') || s.includes('\n')) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = [
    'Tipo', 'Código', 'Fecha', 'Proveedor', 'Departamento', 'Solicitante',
    'Importe a pagar ($)', ...(tasa > 0 ? ['Importe a pagar (Bs)'] : []), 'Nota / Finalidad', 'Condición / Anticipo',
  ];
  const lineas = [header.map(esc).join(';')];
  for (const f of todas) {
    const d = filaResumenDatos(f, tasa);
    const vals = [
      esc(d.tipo), esc(f.codigo), esc(f.fecha || ''), esc(f.proveedor || 'Sin proveedor registrado'),
      esc(f.departamento || ''), esc(f.solicitante_nombre || ''),
      String(d.importeUsd).replace('.', ','),
      ...(tasa > 0 ? [String(d.importeBs).replace('.', ',')] : []),
      esc(d.detalle), esc(d.condicion),
    ];
    lineas.push(vals.join(';'));
  }
  return '\uFEFF' + lineas.join('\r\n');
}

export function descargarResumenOcCsv(filas: readonly FilaReporteCompras[], tasaBcv = 0): void {
  const csv = construirResumenOcCsv(filas, tasaBcv);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'resumen-de-oc-y-servicios.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** Construye mensaje de WhatsApp del Resumen de OC y servicios. */
export function textoWhatsappResumenOc(filas: readonly FilaReporteCompras[], periodo: string, tasaBcv = 0): string {
  const { ordenes, servicios, totalOcUsd, totalServiciosUsd } = resumenOc(filas);
  const todas = [...ordenes, ...servicios];
  const totalConsolidado = totalOcUsd + totalServiciosUsd;
  const tasa = Number(tasaBcv) || 0;
  const bsTxt = (v: number) => tasa > 0 ? ` · Bs ${(Math.round(v * tasa * 100) / 100).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '';

  const L: string[] = [];
  L.push('📄 *RESUMEN DE OC Y SERVICIOS*');
  L.push(`📅 ${periodo}`);
  if (tasa > 0) L.push(`💱 *Tasa BCV:* Bs ${tasa.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}/$`);
  L.push('');
  L.push(`🧾 *Órdenes de compra:* ${ordenes.length} · ${usd(totalOcUsd)}${bsTxt(totalOcUsd)}`);
  L.push(`🔧 *Servicios:* ${servicios.length} · ${usd(totalServiciosUsd)}${bsTxt(totalServiciosUsd)}`);
  L.push(`💵 *TOTAL CONSOLIDADO:* ${usd(totalConsolidado)}${bsTxt(totalConsolidado)} (${todas.length} operaciones)`);

  const proveedores = new Map<string, { saldo: number; cantidad: number }>();
  for (const f of todas) {
    const prov = f.proveedor?.trim() || 'Sin proveedor registrado';
    const g = proveedores.get(prov) ?? { saldo: 0, cantidad: 0 };
    g.saldo += importeAPagarCentavos(f) / 100;
    g.cantidad++;
    proveedores.set(prov, g);
  }
  if (proveedores.size) {
    L.push('', '🏭 *RESUMEN POR PROVEEDOR:*');
    for (const [prov, g] of [...proveedores].sort((a, b) => b[1].saldo - a[1].saldo)) {
      L.push(`• *${prov}* (${g.cantidad} op.): ${usd(g.saldo)}${bsTxt(g.saldo)}`);
    }
  }

  const bloques: [string, FilaReporteCompras[]][] = [
    ['📦 *ÓRDENES DE COMPRA:*', ordenes.filter((f) => f.ambito !== 'creditos')],
    ['🔧 *SERVICIOS:*', servicios.filter((f) => f.ambito !== 'creditos')],
    ['💳 *CUENTAS A CRÉDITO PENDIENTES:*', todas.filter((f) => f.ambito === 'creditos')],
  ];
  for (const [tit, grupo] of bloques) {
    if (!grupo.length) continue;
    L.push('', tit);
    for (const f of grupo) {
      const d = filaResumenDatos(f, tasa);
      const prov = f.proveedor && f.proveedor !== '—' ? ` · ${f.proveedor}` : '';
      L.push(`🔹 *${f.codigo}*${prov} · ${usd(d.importeUsd)}${bsTxt(d.importeUsd)}`);
      if (f.solicitante_nombre || f.departamento) {
        L.push(`   👤 ${[f.solicitante_nombre, f.departamento].filter(Boolean).join(' · ')}`);
      }
      if (d.detalle) L.push(`   📌 ${d.detalle.replace(/\s*\r?\n\s*/g, ' ')}`);
    }
  }
  L.push('', `🏢 ${EMPRESA_NOMBRE}`);
  return L.join('\n');
}
