/* ============================================================
   MGG · PDF Ejecutivo para Reportes Dinámicos
   Sigue el estándar visual de REPORTE DINÁMICO DE COMBUSTIBLE:
   - Membrete corporativo + caja derecha naranja (EMITIDO / PERÍODO / REGISTROS)
   - Banda de ALCANCE
   - Tarjetas KPI superiores con borde izquierdo de acento
   - FICHAS EJECUTIVAS en grilla de 4 columnas (y/o Tabla consolidada)
   ============================================================ */

import type { jsPDF as JsPDF } from 'jspdf';
import { previewPdf } from '@/shared/lib/reportePreview';
import { pdfSafe } from '@/shared/lib/pdfSafe';
import { dibujarLogoPdf, loadLogoPdfDataUrl } from '@/shared/lib/pdfLogo';
import { EMPRESA_DOMICILIO, identidadEmpresa } from '@/shared/lib/empresa';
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
  agrupacionLabel?: string;
  esDetallado?: boolean;
  filtrosResumen: string;
  formato: 'combinado' | 'tabla' | 'fichas';
  columnas: ColumnaDinamica[];
  filas: FilaDinamica[];
  kpis: Array<{ label: string; value: string }>;
}

const NARANJA: [number, number, number] = [249, 115, 22];
const AZUL: [number, number, number] = [29, 78, 216];
const BORDE: [number, number, number] = [203, 213, 225];
const TINTA: [number, number, number] = [30, 41, 59];
const GRIS: [number, number, number] = [100, 116, 139];

export async function descargarReporteDinamicoGenericoPdf(input: ReporteDinamicoPdfInput): Promise<void> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const logo = await loadLogoPdfDataUrl().catch(() => null);
  const emp = identidadEmpresa();
  const doc = new jsPDF({ unit: 'pt', format: 'letter', orientation: 'landscape' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 34;

  let y = 26;
  // Membrete izquierdo
  if (logo) dibujarLogoPdf(doc, logo, M, y, 42);
  const xEmp = logo ? M + 52 : M;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.setTextColor(...TINTA);
  doc.text(pdfSafe(emp.nombre.toUpperCase()), xEmp, y + 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...GRIS);
  doc.text(pdfSafe('EXPLOTACIÓN Y BENEFICIO DE MINERALES'), xEmp, y + 23);
  doc.text(pdfSafe(`RIF: ${emp.rif}`), xEmp, y + 33);
  doc.text(pdfSafe(EMPRESA_DOMICILIO.toUpperCase()), xEmp, y + 43);

  // Caja derecha naranja (como Combustible)
  const boxW = 240;
  const boxX = W - M - boxW;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...BORDE);
  doc.roundedRect(boxX, y, boxW, 50, 4, 4, 'FD');
  doc.setFillColor(...NARANJA);
  doc.roundedRect(boxX, y, boxW, 15, 4, 4, 'F');
  doc.rect(boxX, y + 8, boxW, 7, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(255, 255, 255);
  doc.text(pdfSafe(input.titulo.toUpperCase()), boxX + boxW / 2, y + 10.5, { align: 'center', maxWidth: boxW - 12 });

  const emitido = new Date().toLocaleString('es-VE', { timeZone: 'America/Caracas', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  doc.setFontSize(7.3);
  doc.setTextColor(...GRIS);
  doc.text('EMITIDO:', boxX + 8, y + 25);
  doc.text('PERÍODO:', boxX + 8, y + 35);
  doc.text('REGISTROS:', boxX + 8, y + 45);
  doc.setTextColor(...TINTA);
  doc.text(pdfSafe(emitido), boxX + 62, y + 25, { maxWidth: boxW - 70 });
  doc.text(pdfSafe(input.rangoLabel), boxX + 62, y + 35, { maxWidth: boxW - 70 });
  doc.text(pdfSafe(`${input.filas.length} fila(s)`), boxX + 62, y + 45, { maxWidth: boxW - 70 });

  y += 58;

  // Banda ALCANCE
  const alcanceTxt = [
    `ALCANCE: Período: ${input.rangoLabel}`,
    input.agrupacionLabel ? `Agrupación: ${input.agrupacionLabel}` : null,
    input.filtrosResumen ? `Filtros: ${input.filtrosResumen}` : 'Filtros: Todos',
  ].filter(Boolean).join(' · ');

  doc.setFillColor(255, 251, 245);
  doc.setDrawColor(253, 186, 116);
  doc.roundedRect(M, y, W - M * 2, 18, 4, 4, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(194, 65, 12);
  doc.text(pdfSafe(alcanceTxt), M + 8, y + 11.5, { maxWidth: W - M * 2 - 16 });
  y += 26;

  // Tarjetas KPI
  if (input.kpis.length) {
    const gap = 8;
    const n = Math.min(4, input.kpis.length);
    const cardW = (W - M * 2 - gap * (n - 1)) / n;
    input.kpis.slice(0, 4).forEach((k, idx) => {
      const cx = M + idx * (cardW + gap);
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(...BORDE);
      doc.roundedRect(cx, y, cardW, 42, 4, 4, 'FD');
      doc.setFillColor(...(idx === 0 ? NARANJA : AZUL));
      doc.rect(cx, y + 4, 3, 34, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(...GRIS);
      doc.text(pdfSafe(k.label.toUpperCase()), cx + 10, y + 14);
      doc.setFontSize(14);
      doc.setTextColor(...(idx === 0 ? NARANJA : TINTA));
      doc.text(pdfSafe(k.value), cx + 10, y + 32, { maxWidth: cardW - 16 });
    });
    y += 54;
  }

  const at = autoTable as unknown as AutoTable;
  const colStyles: Record<number, { halign?: 'left' | 'right' | 'center' }> = {};
  input.columnas.forEach((c, idx) => {
    if (c.align) colStyles[idx] = { halign: c.align };
  });

  // Fichas ejecutivas (como Combustible)
  if (input.formato === 'fichas' || input.formato === 'combinado') {
    // Encabezado de sección
    doc.setFillColor(...NARANJA);
    doc.rect(M, y, 3, 12, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...TINTA);
    doc.text(pdfSafe(`FICHAS EJECUTIVAS (${input.agrupacionLabel || 'DETALLADO'})`), M + 8, y + 9.5);
    y += 18;

    if (input.esDetallado) {
      // Una ficha ejecutiva por registro en grilla de 4 columnas
      const colsGrid = 4;
      const cellW = (W - M * 2 - 16) / colsGrid;
      const rowH = 26;
      const rowsNeeded = Math.max(1, Math.ceil(input.columnas.length / colsGrid));
      const cardH = 30 + rowsNeeded * rowH + 6;

      for (const r of input.filas) {
        if (y + cardH > H - 28) {
          doc.addPage();
          y = 28;
        }
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(...BORDE);
        doc.roundedRect(M, y, W - M * 2, cardH, 4, 4, 'FD');
        doc.setFillColor(...AZUL);
        doc.rect(M, y + 4, 3, cardH - 8, 'F');

        const tituloFicha = r.valores[input.columnas[0]?.key] || r.grupo || 'Registro';
        const subFicha = r.grupo ? `${r.grupo}` : '';
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(...AZUL);
        doc.text(pdfSafe(tituloFicha), M + 10, y + 14, { maxWidth: W - M * 2 - 160 });
        if (subFicha) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(7.5);
          doc.setTextColor(...GRIS);
          doc.text(pdfSafe(subFicha), W - M - 10, y + 14, { align: 'right', maxWidth: 180 });
        }

        doc.setDrawColor(241, 245, 249);
        doc.line(M + 10, y + 21, W - M - 10, y + 21);

        input.columnas.forEach((c, idx) => {
          const colIdx = idx % colsGrid;
          const rowIdx = Math.floor(idx / colsGrid);
          const cx = M + 10 + colIdx * cellW;
          const cy = y + 32 + rowIdx * rowH;
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(6.6);
          doc.setTextColor(...GRIS);
          doc.text(pdfSafe(c.label.toUpperCase()), cx, cy);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8.2);
          doc.setTextColor(...TINTA);
          doc.text(pdfSafe(r.valores[c.key] ?? '—'), cx, cy + 11, { maxWidth: cellW - 8 });
        });

        y += cardH + 8;
      }
    } else {
      // Agrupado: una ficha por grupo con tabla compacta
      const grupos = agruparFilasDinamicas(input.filas);
      for (const g of grupos) {
        if (y > H - 100) {
          doc.addPage();
          y = 28;
        }
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(...BORDE);
        doc.roundedRect(M, y, W - M * 2, 22, 3, 3, 'FD');
        doc.setFillColor(...AZUL);
        doc.rect(M, y + 2, 3, 18, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.setTextColor(...AZUL);
        doc.text(pdfSafe(g.grupo), M + 10, y + 14.5, { maxWidth: W - M * 2 - 120 });
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.8);
        doc.setTextColor(...GRIS);
        doc.text(pdfSafe(`${g.items.length} registro(s)`), W - M - 8, y + 14.5, { align: 'right' });
        y += 24;

        at(doc, {
          startY: y,
          margin: { left: M, right: M },
          head: [input.columnas.map((c) => pdfSafe(c.label))],
          body: g.items.map((r) => input.columnas.map((c) => pdfSafe(r.valores[c.key] ?? '—'))),
          styles: { fontSize: 7.4, cellPadding: 3.5, textColor: TINTA, overflow: 'linebreak' },
          headStyles: { fillColor: [241, 245, 249], textColor: TINTA, fontStyle: 'bold' },
          columnStyles: colStyles,
          theme: 'grid',
        });
        y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 12;
      }
    }
  }

  // Tabla consolidada
  if (input.formato === 'tabla' || input.formato === 'combinado') {
    if (input.formato === 'combinado') {
      if (y > H - 110) {
        doc.addPage();
        y = 28;
      }
      doc.setFillColor(...NARANJA);
      doc.rect(M, y, 3, 12, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(...TINTA);
      doc.text(pdfSafe('TABLA GENERAL CONSOLIDADA'), M + 8, y + 9.5);
      y += 16;
    }
    at(doc, {
      startY: y,
      margin: { left: M, right: M },
      head: [input.columnas.map((c) => pdfSafe(c.label))],
      body: input.filas.map((r) => input.columnas.map((c) => pdfSafe(r.valores[c.key] ?? '—'))),
      styles: { fontSize: 7.3, cellPadding: 3.5, textColor: TINTA, overflow: 'linebreak' },
      headStyles: { fillColor: NARANJA, textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: colStyles,
      theme: 'striped',
    });
  }

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...GRIS);
    doc.text(
      pdfSafe(`Página ${p} de ${totalPages}`),
      W - M,
      H - 16,
      { align: 'right' },
    );
  }

  const fechaArchivo = new Date().toISOString().slice(0, 10);
  await previewPdf(doc, `${input.nombreArchivo}-${fechaArchivo}.pdf`);
}
