import { EMPRESA_NOMBRE, EMPRESA_RIF } from '@/shared/lib/empresa';
import { anchoLogoPdf, dibujarLogoPdf, loadLogoPdfEmpresa } from '@/shared/lib/pdfLogo';
import { pdfSafe } from '@/shared/lib/pdfSafe';
import { previewPdf } from '@/shared/lib/reportePreview';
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
