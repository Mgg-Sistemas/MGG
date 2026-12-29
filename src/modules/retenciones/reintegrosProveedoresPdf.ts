import { formatoMonto, type TablaReporte } from './reportesRetenciones';

export async function abrirPdfReintegros({ tabla, titulo, subtitulo, archivo, idxStatus, totales }: {
  tabla: TablaReporte;
  titulo: string;
  subtitulo: string;
  archivo: string;
  idxStatus: number;
  totales: {
    cantidad: number; pendiente: number; reintegrada: number;
    total: string; saldoPendiente: string; saldoReintegrado: string;
  };
}) {
  const [{ jsPDF }, { default: autoTable }, { loadLogoPdfEmpresa, dibujarLogoPdf, anchoLogoPdf }, { previewPdfDoc }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
    import('@/shared/lib/pdfLogo'),
    import('@/shared/lib/reportPreview'),
  ]);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'letter' });
  const W = doc.internal.pageSize.getWidth();
  const M = 36;
  let y = 32;
  const logo = await loadLogoPdfEmpresa().catch(() => null);
  if (logo) dibujarLogoPdf(doc, logo, M, y, 42);
  const tx = logo ? M + anchoLogoPdf(42) + 14 : M;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(217, 119, 6);
  doc.text(titulo, tx, y + 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  const lineasSubtitulo = doc.splitTextToSize(subtitulo, W - M - tx);
  doc.text(lineasSubtitulo, tx, y + 28);
  y += 54 + 10 * Math.max(0, lineasSubtitulo.length - 1);

  const gap = 10;
  const cardW = (W - M * 2 - gap * 3) / 4;
  const cardH = 50;
  const cards: Array<{ label: string; value: string; sub: string; border: [number, number, number]; text: [number, number, number] }> = [
    { label: 'REGISTROS', value: String(totales.cantidad), sub: `Pend.: ${totales.pendiente} · Reint.: ${totales.reintegrada}`, border: [59, 130, 246], text: [30, 41, 59] },
    { label: 'TOTAL A REINTEGRAR', value: totales.total, sub: 'Monto acumulado', border: [147, 51, 234], text: [30, 41, 59] },
    { label: 'PENDIENTE', value: String(totales.pendiente), sub: totales.saldoPendiente, border: [245, 158, 11], text: [180, 83, 9] },
    { label: 'REINTEGRADA', value: String(totales.reintegrada), sub: totales.saldoReintegrado, border: [16, 185, 129], text: [4, 120, 87] },
  ];
  cards.forEach((c, idx) => {
    const cx = M + idx * (cardW + gap);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(cx, y, cardW, cardH, 3, 3, 'FD');
    doc.setFillColor(...c.border);
    doc.rect(cx, y, cardW, 3, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(c.label, cx + 8, y + 14);
    doc.setFontSize(11);
    doc.setTextColor(...c.text);
    doc.setFontSize(Math.min(11, 11 * (cardW - 16) / Math.max(doc.getTextWidth(c.value), 1)));
    doc.text(c.value, cx + 8, y + 30);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(c.sub, cx + 8, y + 43);
  });
  y += cardH + 14;

  autoTable(doc, {
    startY: y,
    margin: { left: M, right: M },
    head: [tabla.encabezados],
    body: tabla.filas.map((f) => f.map((v, idx) => (tabla.numeros.includes(idx) && typeof v === 'number' ? formatoMonto(v) : String(v)))),
    styles: { fontSize: 8, cellPadding: 4 },
    headStyles: { fillColor: [234, 88, 12], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [250, 250, 249] },
    didParseCell: (data) => {
      if (data.section !== 'body') return;
      if (data.column.index === idxStatus) {
        const txt = String(data.cell.raw ?? '');
        data.cell.styles.textColor = /^(reintegrada|reintegrado)$/i.test(txt) ? [4, 120, 87] : [180, 83, 9];
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });
  previewPdfDoc(doc, archivo);
}
