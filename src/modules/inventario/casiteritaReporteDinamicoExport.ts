/* ============================================================
   Software Product Line (GT + MGG) · Exportación Reporte Dinámico de Casiterita
   Soporta TODOS los formatos (igual que RRHH + WhatsApp):
     · PDF institucional (jsPDF + autotable) — Tabla agrupada o Fichas ejecutivas, Horizontal/Vertical
     · Excel (ExcelJS) — Hoja «Resumen Ejecutivo» + Hoja de datos con subtotales y formatos
     · CSV (UTF-8 BOM, separador ';', blindado contra formula injection)
     · TXT (resumen plano)
     · WhatsApp (mensaje con emojis sin U+FE0F)
   ============================================================ */
import { EMPRESA_NOMBRE, EMPRESA_RIF } from '@/shared/lib/empresa';
import { anchoLogoPdf, dibujarLogoPdf, loadLogoPdfEmpresa } from '@/shared/lib/pdfLogo';
import { pdfSafe } from '@/shared/lib/pdfSafe';
import { previewExcelArchivo, previewPdf } from '@/shared/lib/reportePreview';
import {
  AMBITOS_CASITERITA,
  CAMPOS_REPORTE_CASITERITA,
  formatearCeldaCasiterita,
  type AmbitoCasiterita,
  type CampoColumnaCasiterita,
  type FilaReporteCasiterita,
  type FormatoPresentacionCasiterita,
  type GrupoCasiterita,
  type ModoAgrupacionCasiterita,
  type OrientacionCasiterita,
  type TotalesCasiterita,
} from './casiteritaReporteDinamico';

const NARANJA: [number, number, number] = [255, 138, 0];
const PIZARRA: [number, number, number] = [30, 41, 59];
const GRIS: [number, number, number] = [100, 116, 139];
const BORDE: [number, number, number] = [203, 213, 225];
const FONDO_ALT: [number, number, number] = [250, 246, 240];
const FONDO_SUB: [number, number, number] = [241, 245, 249];

export interface MetadatosCasiteritaDinamico {
  ambito: AmbitoCasiterita;
  agrupacion: ModoAgrupacionCasiterita;
  formato: FormatoPresentacionCasiterita;
  orientacion: OrientacionCasiterita;
  desde?: string;
  hasta?: string;
  subtituloFiltros?: string;
}

const hoyStr = () => new Date().toISOString().slice(0, 10);
const fmtNum = (v: number) => (Number(v) || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtUsd = (v: number) => `$ ${fmtNum(v)}`;
const fmtFecha = (iso?: string) => {
  if (!iso) return '';
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
};

function labelAmbito(ambito: AmbitoCasiterita): string {
  return AMBITOS_CASITERITA.find((a) => a.id === ambito)?.label ?? 'Casiterita';
}

function periodoTexto(meta: MetadatosCasiteritaDinamico): string {
  if (meta.desde && meta.hasta) return `${fmtFecha(meta.desde)} al ${fmtFecha(meta.hasta)}`;
  if (meta.desde) return `Desde ${fmtFecha(meta.desde)}`;
  if (meta.hasta) return `Hasta ${fmtFecha(meta.hasta)}`;
  return 'Histórico completo';
}

function resolverColumnas(claves: (keyof FilaReporteCasiterita)[]): CampoColumnaCasiterita[] {
  return claves
    .map((k) => CAMPOS_REPORTE_CASITERITA.find((c) => c.clave === k))
    .filter((c): c is CampoColumnaCasiterita => Boolean(c));
}

/* ============================================================
   1. PDF (jsPDF + autotable)
   ============================================================ */
export async function construirCasiteritaDinamicoPdf(
  grupos: GrupoCasiterita[],
  totales: TotalesCasiterita,
  claves: (keyof FilaReporteCasiterita)[],
  meta: MetadatosCasiteritaDinamico,
) {
  const [{ jsPDF }, { default: autoTable }, logo] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
    loadLogoPdfEmpresa().catch(() => null),
  ]);
  const columnas = resolverColumnas(claves);
  const doc = new jsPDF({
    orientation: meta.orientacion === 'portrait' ? 'portrait' : 'landscape',
    unit: 'pt',
    format: 'letter',
  });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const M = 28;
  const uw = pageW - M * 2;
  const titulo = `REPORTE DINÁMICO · ${labelAmbito(meta.ambito).toUpperCase()}`;
  const periodo = periodoTexto(meta);

  const dibujarEncabezado = () => {
    const caja = 34;
    if (logo) dibujarLogoPdf(doc, logo, M, M - 4, caja);
    const x = logo ? M + anchoLogoPdf(caja) + 10 : M;
    doc.setFont('helvetica', 'bold').setFontSize(12.5).setTextColor(...PIZARRA);
    doc.text(pdfSafe(EMPRESA_NOMBRE), x, M + 10);
    doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(...GRIS);
    doc.text(pdfSafe(`RIF: ${EMPRESA_RIF} · Reporte de Casiterita`), x, M + 22);

    doc.setFont('helvetica', 'bold').setFontSize(10).setTextColor(...NARANJA);
    doc.text(pdfSafe(titulo), pageW - M, M + 10, { align: 'right' });
    doc.setFont('helvetica', 'normal').setFontSize(7.8).setTextColor(...GRIS);
    doc.text(pdfSafe(`Período: ${periodo} · Agrupación: ${meta.agrupacion.toUpperCase()}`), pageW - M, M + 22, { align: 'right' });

    doc.setDrawColor(...NARANJA).setLineWidth(1.5).line(M, M + 32, pageW - M, M + 32);
  };

  dibujarEncabezado();
  let y = M + 42;

  if (meta.subtituloFiltros) {
    doc.setFillColor(255, 247, 237).setDrawColor(...NARANJA).setLineWidth(0.5);
    doc.roundedRect(M, y, uw, 18, 3, 3, 'FD');
    doc.setFont('helvetica', 'bold').setFontSize(7.6).setTextColor(...PIZARRA);
    doc.text(pdfSafe(`Filtros activos: ${meta.subtituloFiltros}`), M + 8, y + 11.5);
    y += 24;
  }

  // Banner KPIs
  const kpis: [string, string, string][] = [
    ['REGISTROS', String(totales.registros), `${grupos.length} grupo(s)`],
    ['PESO NETO', `${fmtNum(totales.pesoNetoKg)} Kg`, totales.taraKg !== 0 ? `Tara: ${fmtNum(totales.taraKg)} Kg` : 'Bruto / Neto'],
    ['PESO CASITERITA', `${fmtNum(totales.pesoCasiteritaKg)} Kg`, totales.tenorPromPonderadoPct != null ? `Sn Prom: ${fmtNum(totales.tenorPromPonderadoPct)} %` : 'Casiterita neta'],
    ['PESO PURO SN', `${fmtNum(totales.pesoPuroSnKg)} Kg`, totales.valorUsd > 0 ? `Valor: ${fmtUsd(totales.valorUsd)}` : 'Contenido metálico'],
  ];
  const gap = 8;
  const kw = (uw - gap * (kpis.length - 1)) / kpis.length;
  kpis.forEach(([lbl, val, sub], idx) => {
    const kx = M + idx * (kw + gap);
    doc.setFillColor(250, 247, 245).setDrawColor(...BORDE).setLineWidth(0.5);
    doc.roundedRect(kx, y, kw, 42, 4, 4, 'FD');
    doc.setFillColor(...NARANJA).rect(kx + 2, y, kw - 4, 2.5, 'F');
    doc.setFont('helvetica', 'bold').setFontSize(7.2).setTextColor(...GRIS);
    doc.text(pdfSafe(lbl), kx + 8, y + 13);
    doc.setFont('helvetica', 'bold').setFontSize(11).setTextColor(...PIZARRA);
    doc.text(pdfSafe(val), kx + 8, y + 27);
    doc.setFont('helvetica', 'normal').setFontSize(7.2).setTextColor(...GRIS);
    doc.text(pdfSafe(sub), kx + 8, y + 37);
  });
  y += 52;

  if (meta.formato === 'fichas') {
    for (const g of grupos) {
      if (y > pageH - 90) { doc.addPage(); dibujarEncabezado(); y = M + 44; }
      doc.setFillColor(...PIZARRA).roundedRect(M, y, uw, 20, 3, 3, 'F');
      doc.setFont('helvetica', 'bold').setFontSize(8.8).setTextColor(255, 255, 255);
      doc.text(pdfSafe(`${g.titulo} (${g.filas.length} registro(s))`), M + 8, y + 13);
      doc.text(pdfSafe(`Casiterita: ${fmtNum(g.totales.pesoCasiteritaKg)} Kg · Valor: ${fmtUsd(g.totales.valorUsd)}`), pageW - M - 8, y + 13, { align: 'right' });
      y += 26;

      for (const f of g.filas) {
        const pares = columnas.map((c) => `${c.etiqueta}: ${formatearCeldaCasiterita(f, c)}`);
        const wrapped = pares.flatMap((p) => doc.splitTextToSize(pdfSafe(p), uw - 20) as string[]);
        const alto = Math.max(36, wrapped.length * 10 + 18);
        if (y + alto > pageH - 36) { doc.addPage(); dibujarEncabezado(); y = M + 44; }
        doc.setFillColor(255, 255, 255).setDrawColor(...BORDE).setLineWidth(0.5);
        doc.roundedRect(M, y, uw, alto, 3, 3, 'FD');
        doc.setFillColor(...NARANJA).rect(M, y + 2, 3, alto - 4, 'F');
        doc.setFont('helvetica', 'normal').setFontSize(7.8).setTextColor(...PIZARRA);
        doc.text(wrapped, M + 10, y + 13);
        y += alto + 6;
      }
    }
  } else {
    // Formato Tabla tabular con encabezados y subtotales por grupo
    const bodyRows: Array<Array<string | { content: string; colSpan?: number; styles?: Record<string, unknown> }>> = [];
    for (const g of grupos) {
      if (meta.agrupacion !== 'detallado') {
        bodyRows.push([{
          content: pdfSafe(`${g.titulo}  ·  ${g.filas.length} registro(s)`),
          colSpan: columnas.length,
          styles: { fillColor: [241, 245, 249], textColor: PIZARRA, fontStyle: 'bold', fontSize: 8, halign: 'left' },
        }]);
      }
      for (const f of g.filas) {
        bodyRows.push(columnas.map((c) => pdfSafe(formatearCeldaCasiterita(f, c))));
      }
      if (meta.agrupacion !== 'detallado') {
        bodyRows.push(columnas.map((c, idx) => {
          if (idx === 0) return { content: pdfSafe(`SUBTOTAL ${g.clave}`), styles: { fillColor: FONDO_SUB, fontStyle: 'bold', halign: 'left' } };
          if (c.clave === 'peso_neto_kg') return { content: fmtNum(g.totales.pesoNetoKg), styles: { fillColor: FONDO_SUB, fontStyle: 'bold', halign: 'right' } };
          if (c.clave === 'tara_kg') return { content: fmtNum(g.totales.taraKg), styles: { fillColor: FONDO_SUB, fontStyle: 'bold', halign: 'right' } };
          if (c.clave === 'peso_casiterita_kg') return { content: fmtNum(g.totales.pesoCasiteritaKg), styles: { fillColor: FONDO_SUB, fontStyle: 'bold', halign: 'right' } };
          if (c.clave === 'peso_puro_sn_kg') return { content: fmtNum(g.totales.pesoPuroSnKg), styles: { fillColor: FONDO_SUB, fontStyle: 'bold', halign: 'right' } };
          if (c.clave === 'valor_usd') return { content: fmtUsd(g.totales.valorUsd), styles: { fillColor: FONDO_SUB, fontStyle: 'bold', halign: 'right' } };
          if (c.clave === 'kg_mgg') return { content: fmtNum(g.totales.kgMgg), styles: { fillColor: FONDO_SUB, fontStyle: 'bold', halign: 'right' } };
          if (c.clave === 'resguardo_kg') return { content: fmtNum(g.totales.resguardoKg), styles: { fillColor: FONDO_SUB, fontStyle: 'bold', halign: 'right' } };
          return { content: '', styles: { fillColor: FONDO_SUB } };
        }));
      }
    }
    // Fila de Total General
    bodyRows.push(columnas.map((c, idx) => {
      const totStyle = { fillColor: [255, 237, 213], textColor: PIZARRA, fontStyle: 'bold' };
      if (idx === 0) return { content: 'TOTAL GENERAL', styles: { ...totStyle, halign: 'left' } };
      if (c.clave === 'peso_neto_kg') return { content: fmtNum(totales.pesoNetoKg), styles: { ...totStyle, halign: 'right' } };
      if (c.clave === 'tara_kg') return { content: fmtNum(totales.taraKg), styles: { ...totStyle, halign: 'right' } };
      if (c.clave === 'peso_casiterita_kg') return { content: fmtNum(totales.pesoCasiteritaKg), styles: { ...totStyle, halign: 'right' } };
      if (c.clave === 'peso_puro_sn_kg') return { content: fmtNum(totales.pesoPuroSnKg), styles: { ...totStyle, halign: 'right' } };
      if (c.clave === 'valor_usd') return { content: fmtUsd(totales.valorUsd), styles: { ...totStyle, halign: 'right' } };
      if (c.clave === 'kg_mgg') return { content: fmtNum(totales.kgMgg), styles: { ...totStyle, halign: 'right' } };
      if (c.clave === 'resguardo_kg') return { content: fmtNum(totales.resguardoKg), styles: { ...totStyle, halign: 'right' } };
      return { content: '', styles: totStyle };
    }));

    const colStyles: Record<number, { halign?: 'left' | 'center' | 'right' }> = {};
    columnas.forEach((c, idx) => { colStyles[idx] = { halign: c.alineacion }; });

    autoTable(doc, {
      startY: y,
      margin: { top: M + 42, left: M, right: M, bottom: 30 },
      head: [columnas.map((c) => pdfSafe(c.etiqueta))],
      body: bodyRows,
      theme: 'grid',
      styles: { fontSize: columnas.length > 8 ? 6.8 : 7.6, cellPadding: 3, textColor: PIZARRA, lineColor: BORDE, lineWidth: 0.3, overflow: 'linebreak' },
      headStyles: { fillColor: PIZARRA, textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: FONDO_ALT },
      columnStyles: colStyles,
      didDrawPage: () => dibujarEncabezado(),
    });
  }

  const totalPags = doc.getNumberOfPages();
  for (let p = 1; p <= totalPags; p++) {
    doc.setPage(p);
    doc.setDrawColor(...BORDE).setLineWidth(0.5).line(M, pageH - 22, pageW - M, pageH - 22);
    doc.setFont('helvetica', 'normal').setFontSize(7.5).setTextColor(...GRIS);
    doc.text(pdfSafe(`${EMPRESA_NOMBRE} · Reporte Dinámico de Casiterita`), M, pageH - 11);
    doc.text(`Página ${p} / ${totalPags}`, pageW - M, pageH - 11, { align: 'right' });
  }
  return doc;
}

export async function descargarCasiteritaDinamicoPdf(
  grupos: GrupoCasiterita[],
  totales: TotalesCasiterita,
  claves: (keyof FilaReporteCasiterita)[],
  meta: MetadatosCasiteritaDinamico,
): Promise<void> {
  const doc = await construirCasiteritaDinamicoPdf(grupos, totales, claves, meta);
  previewPdf(doc, `casiterita-${meta.ambito}-${hoyStr()}.pdf`);
}

/* ============================================================
   2. EXCEL (ExcelJS)
   ============================================================ */
export async function construirCasiteritaDinamicoExcel(
  grupos: GrupoCasiterita[],
  totales: TotalesCasiterita,
  claves: (keyof FilaReporteCasiterita)[],
  meta: MetadatosCasiteritaDinamico,
): Promise<ArrayBuffer> {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  wb.creator = EMPRESA_NOMBRE;
  wb.created = new Date();
  const columnas = resolverColumnas(claves);

  // Hoja 1: Resumen Ejecutivo
  const ws = wb.addWorksheet('Resumen Ejecutivo', { views: [{ showGridLines: true }] });
  ws.columns = [{ width: 4 }, { width: 32 }, { width: 14 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 }];
  ws.mergeCells('B2:G2');
  ws.getCell('B2').value = `${EMPRESA_NOMBRE} · REPORTE DINÁMICO DE CASITERITA (${labelAmbito(meta.ambito).toUpperCase()})`;
  ws.getCell('B2').font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FFFF8A00' } };
  ws.mergeCells('B3:G3');
  ws.getCell('B3').value = `Período: ${periodoTexto(meta)} | Agrupación: ${meta.agrupacion.toUpperCase()}${meta.subtituloFiltros ? ` | ${meta.subtituloFiltros}` : ''}`;
  ws.getCell('B3').font = { name: 'Arial', size: 9, italic: true, color: { argb: 'FF64748B' } };

  const hRes = ws.getRow(5);
  ['Grupo', 'Registros', 'Peso Neto (Kg)', 'Tara (Kg)', 'Peso Casiterita (Kg)', 'Valor ($)'].forEach((t, i) => {
    const c = hRes.getCell(2 + i);
    c.value = t;
    c.font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFF8A00' } };
    c.alignment = { horizontal: i === 0 ? 'left' : 'right' };
  });
  grupos.forEach((g, idx) => {
    const r = ws.getRow(6 + idx);
    r.getCell(2).value = g.titulo;
    r.getCell(3).value = g.filas.length;
    r.getCell(4).value = g.totales.pesoNetoKg; r.getCell(4).numFmt = '#,##0.00';
    r.getCell(5).value = g.totales.taraKg; r.getCell(5).numFmt = '#,##0.00';
    r.getCell(6).value = g.totales.pesoCasiteritaKg; r.getCell(6).numFmt = '#,##0.00';
    r.getCell(7).value = g.totales.valorUsd; r.getCell(7).numFmt = '"$"#,##0.00';
    for (let k = 2; k <= 7; k++) r.getCell(k).font = { name: 'Arial', size: 8.5, color: { argb: 'FF1E293B' } };
  });
  const totRes = ws.getRow(6 + grupos.length);
  totRes.getCell(2).value = 'TOTAL GENERAL';
  totRes.getCell(3).value = totales.registros;
  totRes.getCell(4).value = totales.pesoNetoKg; totRes.getCell(4).numFmt = '#,##0.00';
  totRes.getCell(5).value = totales.taraKg; totRes.getCell(5).numFmt = '#,##0.00';
  totRes.getCell(6).value = totales.pesoCasiteritaKg; totRes.getCell(6).numFmt = '#,##0.00';
  totRes.getCell(7).value = totales.valorUsd; totRes.getCell(7).numFmt = '"$"#,##0.00';
  for (let k = 2; k <= 7; k++) {
    totRes.getCell(k).font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FF15803D' } };
    totRes.getCell(k).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0FDF4' } };
  }

  // Hoja 2: Detalle
  const wd = wb.addWorksheet('Detalle Casiterita', {
    pageSetup: { orientation: meta.orientacion === 'portrait' ? 'portrait' : 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    views: [{ state: 'frozen', ySplit: 5 }],
  });
  wd.columns = [{ width: 4 }, ...columnas.map((c) => ({ width: Math.max(c.anchoExcel, c.etiqueta.length + 4) }))];
  wd.mergeCells(2, 2, 2, columnas.length + 1);
  wd.getCell(2, 2).value = `${EMPRESA_NOMBRE} · ${labelAmbito(meta.ambito).toUpperCase()}`;
  wd.getCell(2, 2).font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FFFF8A00' } };
  wd.mergeCells(3, 2, 3, columnas.length + 1);
  wd.getCell(3, 2).value = `Período: ${periodoTexto(meta)} | Registros: ${totales.registros}`;
  wd.getCell(3, 2).font = { name: 'Arial', size: 8.5, italic: true, color: { argb: 'FF64748B' } };

  const hr = wd.getRow(5);
  hr.height = 24;
  columnas.forEach((c, i) => {
    const cell = hr.getCell(2 + i);
    cell.value = c.etiqueta;
    cell.font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    cell.alignment = { horizontal: c.alineacion, vertical: 'middle', wrapText: true };
  });

  let rowNum = 6;
  const todas = grupos.flatMap((g) => g.filas);
  todas.forEach((f, idx) => {
    const r = wd.getRow(rowNum++);
    columnas.forEach((c, ci) => {
      const cell = r.getCell(2 + ci);
      const raw = f[c.clave];
      if (c.formato === 'numero' || c.formato === 'moneda' || c.formato === 'porcentaje') {
        const n = raw == null || raw === '' ? null : Number(raw);
        cell.value = n == null ? '' : (c.formato === 'porcentaje' ? n / 100 : n);
        if (n != null) {
          cell.numFmt = c.formato === 'moneda' ? '"$"#,##0.00' : c.formato === 'porcentaje' ? '0.00%' : (c.clave === 'item_orden' ? '#,##0' : '#,##0.00');
        }
      } else {
        cell.value = formatearCeldaCasiterita(f, c);
      }
      cell.font = { name: 'Arial', size: 8.5, color: { argb: 'FF1E293B' } };
      cell.alignment = { horizontal: c.alineacion, vertical: 'middle' };
      if (idx % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAF6F0' } };
    });
  });

  const tr = wd.getRow(rowNum);
  tr.height = 22;
  columnas.forEach((c, ci) => {
    const cell = tr.getCell(2 + ci);
    cell.font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FF15803D' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0FDF4' } };
    cell.alignment = { horizontal: c.alineacion, vertical: 'middle' };
    if (ci === 0) cell.value = 'TOTAL GENERAL';
    else if (c.clave === 'peso_neto_kg') { cell.value = totales.pesoNetoKg; cell.numFmt = '#,##0.00'; }
    else if (c.clave === 'tara_kg') { cell.value = totales.taraKg; cell.numFmt = '#,##0.00'; }
    else if (c.clave === 'peso_casiterita_kg') { cell.value = totales.pesoCasiteritaKg; cell.numFmt = '#,##0.00'; }
    else if (c.clave === 'peso_puro_sn_kg') { cell.value = totales.pesoPuroSnKg; cell.numFmt = '#,##0.00'; }
    else if (c.clave === 'valor_usd') { cell.value = totales.valorUsd; cell.numFmt = '"$"#,##0.00'; }
  });

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

export async function descargarCasiteritaDinamicoExcel(
  grupos: GrupoCasiterita[],
  totales: TotalesCasiterita,
  claves: (keyof FilaReporteCasiterita)[],
  meta: MetadatosCasiteritaDinamico,
): Promise<void> {
  const bytes = await construirCasiteritaDinamicoExcel(grupos, totales, claves, meta);
  await previewExcelArchivo(bytes, `casiterita-${meta.ambito}-${hoyStr()}.xlsx`);
}

/* ============================================================
   3. CSV y TXT
   ============================================================ */
export function construirCasiteritaDinamicoCsv(
  grupos: GrupoCasiterita[],
  claves: (keyof FilaReporteCasiterita)[],
): string {
  const columnas = resolverColumnas(claves);
  const esc = (val: unknown) => {
    let s = String(val ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return (s.includes(';') || s.includes('"') || s.includes('\n')) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lineas = [columnas.map((c) => esc(c.etiqueta)).join(';')];
  for (const g of grupos) {
    for (const f of g.filas) {
      const vals = columnas.map((c) => {
        const raw = f[c.clave];
        if (c.formato === 'numero' || c.formato === 'moneda' || c.formato === 'porcentaje') {
          return raw == null || raw === '' ? '' : String(raw).replace('.', ',');
        }
        return esc(formatearCeldaCasiterita(f, c));
      });
      lineas.push(vals.join(';'));
    }
  }
  return '\uFEFF' + lineas.join('\r\n');
}

export function descargarCasiteritaDinamicoCsv(
  grupos: GrupoCasiterita[],
  claves: (keyof FilaReporteCasiterita)[],
  meta: MetadatosCasiteritaDinamico,
): void {
  const csv = construirCasiteritaDinamicoCsv(grupos, claves);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `casiterita-${meta.ambito}-${hoyStr()}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function construirCasiteritaDinamicoTxt(
  grupos: GrupoCasiterita[],
  totales: TotalesCasiterita,
  claves: (keyof FilaReporteCasiterita)[],
  meta: MetadatosCasiteritaDinamico,
): string {
  const columnas = resolverColumnas(claves);
  const L: string[] = [
    `${EMPRESA_NOMBRE} · REPORTE DINÁMICO DE CASITERITA (${labelAmbito(meta.ambito).toUpperCase()})`,
    `Período: ${periodoTexto(meta)} | Agrupación: ${meta.agrupacion.toUpperCase()}`,
    `Registros: ${totales.registros} | Peso Neto: ${fmtNum(totales.pesoNetoKg)} Kg | Peso Casiterita: ${fmtNum(totales.pesoCasiteritaKg)} Kg | Valor: ${fmtUsd(totales.valorUsd)}`,
    '------------------------------------------------------------------------',
  ];
  for (const g of grupos) {
    L.push(`\n[${g.titulo}] (${g.filas.length} registro(s) · ${fmtNum(g.totales.pesoCasiteritaKg)} Kg · ${fmtUsd(g.totales.valorUsd)})`);
    for (const f of g.filas) {
      L.push('  - ' + columnas.map((c) => `${c.etiqueta}: ${formatearCeldaCasiterita(f, c)}`).join(' | '));
    }
  }
  return L.join('\n');
}

export function descargarCasiteritaDinamicoTxt(
  grupos: GrupoCasiterita[],
  totales: TotalesCasiterita,
  claves: (keyof FilaReporteCasiterita)[],
  meta: MetadatosCasiteritaDinamico,
): void {
  const txt = construirCasiteritaDinamicoTxt(grupos, totales, claves, meta);
  const blob = new Blob([txt], { type: 'text/plain;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `casiterita-${meta.ambito}-${hoyStr()}.txt`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/* ============================================================
   4. WHATSAPP (sin selectores U+FE0F)
   ============================================================ */
export function textoWhatsappCasiteritaDinamico(
  grupos: GrupoCasiterita[],
  totales: TotalesCasiterita,
  meta: MetadatosCasiteritaDinamico,
): string {
  const L: string[] = [
    `📊 *REPORTE CASITERITA · ${labelAmbito(meta.ambito).toUpperCase()}*`,
    `📅 *Período:* ${periodoTexto(meta)}`,
  ];
  if (meta.subtituloFiltros) L.push(`🔍 *Filtros:* ${meta.subtituloFiltros}`);
  L.push('');
  L.push(`📦 *Registros:* ${totales.registros}`);
  L.push(`⚖ *Peso Neto:* ${fmtNum(totales.pesoNetoKg)} Kg${totales.taraKg !== 0 ? ` (Tara: ${fmtNum(totales.taraKg)} Kg)` : ''}`);
  L.push(`💎 *Peso Casiterita:* ${fmtNum(totales.pesoCasiteritaKg)} Kg`);
  if (totales.pesoPuroSnKg > 0) {
    L.push(`🧪 *Peso Puro Sn:* ${fmtNum(totales.pesoPuroSnKg)} Kg${totales.tenorPromPonderadoPct != null ? ` (Sn prom: ${fmtNum(totales.tenorPromPonderadoPct)}%)` : ''}`);
  }
  if (totales.valorUsd > 0) L.push(`💵 *Valor / Costo:* ${fmtUsd(totales.valorUsd)}`);
  if (grupos.length && meta.agrupacion !== 'detallado') {
    L.push('', `📋 *DESGLOSE (${meta.agrupacion.toUpperCase()}):*`);
    for (const g of grupos.slice(0, 20)) {
      L.push(`• *${g.titulo}* (${g.filas.length}): ${fmtNum(g.totales.pesoCasiteritaKg)} Kg${g.totales.valorUsd > 0 ? ` · ${fmtUsd(g.totales.valorUsd)}` : ''}`);
    }
    if (grupos.length > 20) L.push(`... y ${grupos.length - 20} grupo(s) más.`);
  }
  L.push('', `🏢 ${EMPRESA_NOMBRE}`);
  return L.join('\n');
}
