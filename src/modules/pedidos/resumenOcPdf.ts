import { pdfSafe } from '@/shared/lib/pdfSafe';
import { previewPdf } from '@/shared/lib/reportePreview';
import type { FilaReporteCompras } from './comprasMoldeable';

export function resumenOc(filas: readonly FilaReporteCompras[]) {
  const ordenes = [...new Map(filas.filter((f) => f.tipo_compra === 'orden' && /^OC-/i.test(f.codigo))
    .map((f) => [f.id, f])).values()];
  return { ordenes, totalUsd: ordenes.reduce((total, f) => total + Math.round(f.monto_usd * 100), 0) / 100 };
}

const usd = (monto: number) => '$ ' + monto.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export async function construirResumenOcPdf(filas: readonly FilaReporteCompras[], periodo: string) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const { ordenes, totalUsd } = resumenOc(filas);
  const margen = 14;
  const ancho = 182;
  const limite = 282;
  let y = 16;

  function encabezado() {
    doc.setFont('helvetica', 'bold').setFontSize(18).setTextColor(27, 38, 53);
    doc.text('Resumen de OC', margen, 19);
    doc.setFont('helvetica', 'normal').setFontSize(10);
    doc.text(pdfSafe(periodo), margen, 26);
    y = 34;
  }

  encabezado();
  for (const [i, [etiqueta, valor]] of [['Total de OC', String(ordenes.length)], ['Total $', usd(totalUsd)]].entries()) {
    const x = margen + i * 94;
    doc.setFillColor(239, 244, 249).roundedRect(x, y, 88, 19, 2, 2, 'F');
    doc.setFontSize(9).text(etiqueta, x + 5, y + 6);
    doc.setFont('helvetica', 'bold').setFontSize(14).text(valor, x + 5, y + 14);
    doc.setFont('helvetica', 'normal');
  }
  y += 25;

  for (const orden of ordenes) {
    doc.setFont('helvetica', 'normal').setFontSize(10);
    const lineas = doc.splitTextToSize(pdfSafe([
      'Quién solicita: ' + (orden.solicitante_nombre || '—'),
      'Unidad solicitante: ' + orden.departamento,
      'Nota: ' + (orden.nota_oc || '—'),
    ].join('\n')), ancho - 10) as string[];
    let offset = 0;
    while (offset < lineas.length) {
      const alto = 14 + Math.min(lineas.length - offset, 50) * 4.5;
      if (y + alto > limite && (alto <= limite - 34 || limite - y < 35)) {
        doc.addPage();
        encabezado();
      }
      const cantidad = Math.min(lineas.length - offset, Math.floor((limite - y - 14) / 4.5));
      const altoBloque = 14 + cantidad * 4.5;
      doc.setDrawColor(209, 220, 231).setFillColor(248, 250, 252);
      doc.roundedRect(margen, y, ancho, altoBloque, 2, 2, 'FD');
      doc.setFont('helvetica', 'bold').setFontSize(11);
      doc.text(pdfSafe(orden.codigo + (offset ? ' (continuación)' : '')), margen + 5, y + 7);
      doc.text(usd(orden.monto_usd), margen + ancho - 5, y + 7, { align: 'right' });
      doc.setFont('helvetica', 'normal').setFontSize(10);
      lineas.slice(offset, offset + cantidad).forEach((linea, i) => doc.text(linea, margen + 5, y + 13 + i * 4.5));
      offset += cantidad;
      y += altoBloque + 4;
    }
  }
  return doc;
}

export async function mostrarResumenOcPdf(filas: readonly FilaReporteCompras[], periodo: string) {
  const doc = await construirResumenOcPdf(filas, periodo);
  previewPdf(doc, 'resumen-de-oc.pdf');
}
