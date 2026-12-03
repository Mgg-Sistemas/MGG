import { EMPRESA_NOMBRE, EMPRESA_RIF } from '@/shared/lib/empresa';
import { anchoLogoPdf, dibujarLogoPdf, loadLogoPdfEmpresa } from '@/shared/lib/pdfLogo';
import { pdfSafe } from '@/shared/lib/pdfSafe';
import { previewPdf } from '@/shared/lib/reportePreview';
import type { FilaReporteCompras } from './comprasMoldeable';

export function resumenOc(filas: readonly FilaReporteCompras[]) {
  const unicas = [...new Map(filas.map((f) => [f.id, f])).values()];
  const ordenes = unicas.filter((f) => f.tipo_compra === 'orden' && /^OC-/i.test(f.codigo));
  const servicios = unicas.filter((f) => f.tipo_compra === 'servicio');
  const total = (registros: FilaReporteCompras[]) => registros.reduce((suma, f) => suma + saldoCentavos(f), 0) / 100;
  return { ordenes, servicios, totalOcUsd: total(ordenes), totalServiciosUsd: total(servicios) };
}

const saldoCentavos = (fila: FilaReporteCompras) =>
  Math.max(0, Math.round((fila.monto_usd || 0) * 100) - Math.round((fila.pagado_usd || 0) * 100));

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

  function dibujarTarjeta(orden: FilaReporteCompras) {
    doc.setFont('helvetica', 'normal').setFontSize(10);
    const esServicio = orden.tipo_compra === 'servicio';
    const notaServicio = esServicio ? notaManualServicio(orden.nota_oc) : '';
    const detalle = esServicio
      ? ['Finalidad: ' + (orden.finalidad_servicio || '—'), ...(notaServicio ? ['Nota: ' + notaServicio] : [])]
      : ['Nota: ' + (orden.nota_oc || '—')];
    const lineas = doc.splitTextToSize(pdfSafe([
      'Quién solicita: ' + (orden.solicitante_nombre || '—'),
      'Unidad solicitante: ' + orden.departamento,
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
      doc.text(usd(saldoCentavos(orden) / 100), margen + ancho - 5, y + 7, { align: 'right' });
      doc.setFont('helvetica', 'normal').setFontSize(10);
      lineas.slice(offset, offset + cantidad).forEach((linea, i) => doc.text(linea, margen + 5, y + 13 + i * 4.5));
      offset += cantidad;
      y += altoBloque + 4;
    }
  }
  const grupos: [string, FilaReporteCompras[]][] = [['Órdenes de compra', ordenes], ['Servicios', servicios]];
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
