import { identidadEmpresa } from '@/shared/lib/empresa';
import { pdfSafe } from '@/shared/lib/pdfSafe';

export async function construirControlPermisosPdf({ empresa, titulo, subtitulo, columnas, filas }: {
  empresa: string;
  titulo: string;
  subtitulo: string;
  columnas: string[];
  filas: string[][];
}) {
  const [{ jsPDF }, { default: autoTable }, { loadLogoPdfEmpresa, dibujarLogoPdf, anchoLogoPdf }] = await Promise.all([
    import('jspdf'), import('jspdf-autotable'), import('@/shared/lib/pdfLogo'),
  ]);
  const doc = new jsPDF({ unit: 'pt', format: 'letter', orientation: 'landscape' });
  const identidad = identidadEmpresa(empresa);
  const logo = await loadLogoPdfEmpresa(empresa).catch(() => null);
  const ancho = doc.internal.pageSize.getWidth();
  const alto = doc.internal.pageSize.getHeight();
  const margen = 32;
  const cajaLogo = 36;
  const textoX = logo ? margen + anchoLogoPdf(cajaLogo) + 12 : margen;
  const espacioTexto = ancho - margen - textoX;
  const lineasSubtitulo = doc.splitTextToSize(pdfSafe(subtitulo), espacioTexto);
  const inicioTabla = 85 + lineasSubtitulo.length * 12;
  const naranja: [number, number, number] = [255, 138, 0];
  doc.setProperties({ title: titulo, subject: subtitulo });

  autoTable(doc, {
    startY: inicioTabla,
    margin: { top: inicioTabla, bottom: 34, left: margen, right: margen },
    head: [columnas],
    body: filas.length ? filas.map((fila) => fila.map(pdfSafe))
      : [[{ content: 'Sin permisos por días en este período.', colSpan: columnas.length }]],
    theme: 'grid',
    rowPageBreak: 'avoid',
    styles: { fontSize: 9, cellPadding: 6, overflow: 'linebreak', valign: 'middle', textColor: [30, 41, 59] },
    headStyles: { fillColor: naranja, textColor: [24, 29, 37], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [254, 249, 242] },
    didDrawPage: (pagina) => {
      if (logo) dibujarLogoPdf(doc, logo, margen, 25, cajaLogo);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(18);
      doc.setTextColor(30, 41, 59);
      doc.text(pdfSafe(titulo), textoX, 42);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.text(pdfSafe([identidad.nombre, identidad.rif && `RIF ${identidad.rif}`].filter(Boolean).join(' · ')), textoX, 57);
      doc.text(lineasSubtitulo, textoX, 70);
      doc.setDrawColor(...naranja);
      doc.setLineWidth(1.2);
      doc.line(margen, inicioTabla - 9, ancho - margen, inicioTabla - 9);
      doc.setFontSize(8);
      doc.text(`Página ${pagina.pageNumber}`, ancho - margen, alto - 17, { align: 'right' });
    },
  });
  return doc;
}
