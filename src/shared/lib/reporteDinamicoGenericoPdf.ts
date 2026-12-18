/* ============================================================
   MGG · Generador PDF para Reportes Dinámicos
   ============================================================ */

import type { jsPDF as JsPDF } from 'jspdf';
import { previewPdf } from '@/shared/lib/reportePreview';
import { pdfSafe } from '@/shared/lib/pdfSafe';
import { dibujarLogoPdf, loadLogoPdfDataUrl } from '@/shared/lib/pdfLogo';
import { identidadEmpresa } from '@/shared/lib/empresa';
import {
  agruparFilasDinamicas,
  type ColumnaDinamica,
  type FilaDinamica,
} from './reporteDinamicoGenerico';

type AutoTable = (doc: JsPDF, opts: Record<string, unknown>) => void;

export interface ReporteDinamicoPdfInput {
  titulo: string;
  subtitulo?: string;
  nombreArchivo: string;
  rangoLabel: string;
  filtrosResumen: string;
  formato: 'combinado' | 'tabla' | 'fichas';
  columnas: ColumnaDinamica[];
  filas: FilaDinamica[];
  kpis: Array<{ label: string; value: string }>;
}

export async function descargarReporteDinamicoGenericoPdf(input: ReporteDinamicoPdfInput): Promise<void> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const logo = await loadLogoPdfDataUrl().catch(() => null);
  const emp = identidadEmpresa();
  const orientacion = input.columnas.length > 6 ? 'landscape' : 'portrait';
  const doc = new jsPDF({ unit: 'pt', format: 'letter', orientation: orientacion });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 38;

  let y = 32;
  if (logo) dibujarLogoPdf(doc, logo, M, y - 4, 42);
  const xText = logo ? M + 52 : M;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(255, 138, 0);
  doc.text(pdfSafe(input.titulo), xText, y + 10);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    pdfSafe(`${emp.nombre} · RIF ${emp.rif} · ${input.rangoLabel}`),
    xText,
    y + 24,
  );
  if (input.filtrosResumen) {
    doc.text(pdfSafe(`Filtros: ${input.filtrosResumen}`), xText, y + 36, { maxWidth: W - xText - M });
  }
  y += 52;

  if (input.kpis.length) {
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(M, y, W - M * 2, 24, 4, 4, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.3);
    doc.setTextColor(30, 41, 59);
    doc.text(
      pdfSafe(input.kpis.map((k) => `${k.label}: ${k.value}`).join('   ·   ')),
      M + 10,
      y + 15,
      { maxWidth: W - M * 2 - 20 },
    );
    y += 34;
  }

  const at = autoTable as unknown as AutoTable;
  const colStyles: Record<number, { halign?: 'left' | 'right' | 'center' }> = {};
  input.columnas.forEach((c, idx) => {
    if (c.align) colStyles[idx] = { halign: c.align };
  });

  if (input.formato === 'fichas' || input.formato === 'combinado') {
    const grupos = agruparFilasDinamicas(input.filas);
    for (const g of grupos) {
      if (y > H - 100) {
        doc.addPage();
        y = 36;
      }
      doc.setFillColor(255, 247, 237);
      doc.setDrawColor(251, 146, 60);
      doc.roundedRect(M, y, W - M * 2, 21, 3, 3, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(154, 52, 18);
      doc.text(pdfSafe(g.grupo), M + 8, y + 14, { maxWidth: W - M * 2 - 100 });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(71, 85, 105);
      doc.text(pdfSafe(`${g.items.length} registro(s)`), W - M - 8, y + 14, { align: 'right' });
      y += 23;

      at(doc, {
        startY: y,
        margin: { left: M, right: M },
        head: [input.columnas.map((c) => pdfSafe(c.label))],
        body: g.items.map((r) => input.columnas.map((c) => pdfSafe(r.valores[c.key] ?? '—'))),
        styles: { fontSize: 7.4, cellPadding: 3.5, textColor: [30, 41, 59], overflow: 'linebreak' },
        headStyles: { fillColor: [241, 245, 249], textColor: [30, 41, 59], fontStyle: 'bold' },
        columnStyles: colStyles,
        theme: 'grid',
      });
      y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 12;
    }
  }

  if (input.formato === 'tabla' || input.formato === 'combinado') {
    if (input.formato === 'combinado') {
      if (y > H - 110) {
        doc.addPage();
        y = 36;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(30, 41, 59);
      doc.text(pdfSafe('Tabla general consolidada'), M, y);
      y += 10;
    }
    at(doc, {
      startY: y,
      margin: { left: M, right: M },
      head: [input.columnas.map((c) => pdfSafe(c.label))],
      body: input.filas.map((r) => input.columnas.map((c) => pdfSafe(r.valores[c.key] ?? '—'))),
      styles: { fontSize: 7.3, cellPadding: 3.5, textColor: [30, 41, 59], overflow: 'linebreak' },
      headStyles: { fillColor: [255, 138, 0], textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: colStyles,
      theme: 'striped',
    });
  }

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      pdfSafe(`Generado el ${new Date().toLocaleString('es-VE', { timeZone: 'America/Caracas' })} · Página ${p} de ${totalPages}`),
      W - M,
      H - 18,
      { align: 'right' },
    );
  }

  const fechaArchivo = new Date().toISOString().slice(0, 10);
  await previewPdf(doc, `${input.nombreArchivo}-${fechaArchivo}.pdf`);
}
