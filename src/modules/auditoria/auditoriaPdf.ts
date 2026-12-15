/* ============================================================
   Golden Touch · Auditoría · PDF (vista previa antes de descargar)
   Dos reportes:
    · Resumen general: tiempo conectado, sesiones y acciones por
      usuario, más las acciones por módulo.
    · Detalle de un usuario: tiempo conectado por día y la línea de
      tiempo de todas sus acciones (con fecha/hora y descripción).
   Reutiliza `previewPdf` (visor embebido, descarga opcional).
   ============================================================ */
import { previewPdf } from '@/shared/lib/reportePreview';
import { pdfSafe } from '@/shared/lib/pdfSafe';
import { dibujarLogoPdf } from '@/shared/lib/pdfLogo';
import type { TarjetaUsuarioAuditoria } from './auditoriaReporte';
import { EMPRESA_NOMBRE, EMPRESA_RIF } from '@/shared/lib/empresa';

export interface AuditoriaResumenPdfInput {
  rango: string;
  conectados: number;
  tiempoTotal: string;
  usuariosActivos: number;
  accionesTotal: number;
  usuarios: { nombre: string; email: string; sesiones: number; tiempo: string; acciones: number; conectado: boolean }[];
  modulos: { modulo: string; icono: string; acciones: number }[];
}

export interface AuditoriaUsuarioPdfInput {
  nombre: string;
  email: string;
  rango: string;
  conectado: boolean;
  tiempoTotal: string;
  sesiones: number;
  acciones: number;
  diasActivos: number;
  porDia: { dia: string; tiempo: string }[];
  timeline: { fecha: string; hora: string; titulo: string; detalle: string }[];
}

async function nuevoDoc(orientacion: 'portrait' | 'landscape', titulo: string, subtitulo: string) {
  const [{ jsPDF }, { default: autoTable }, { loadLogoPdfDataUrl }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
    import('@/shared/lib/pdfLogo'),
  ]);
  const logo = await loadLogoPdfDataUrl().catch(() => null);
  const doc = new jsPDF({ unit: 'pt', format: 'letter', orientation: orientacion });
  const W = doc.internal.pageSize.getWidth();
  const MARGIN = 56.69; // 2 cm por lado
  let y = MARGIN;
  if (logo) { dibujarLogoPdf(doc, logo, MARGIN, y, 44); }
  doc.setTextColor(255, 138, 0); doc.setFont('helvetica', 'bold'); doc.setFontSize(14);
  doc.text(titulo, W / 2 + 24, y + 18, { align: 'center' });
  doc.setTextColor(90, 90, 90); doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
  doc.text(subtitulo, W / 2 + 24, y + 34, { align: 'center' });
  doc.setDrawColor(255, 138, 0);
  doc.setLineWidth(1.2);
  doc.line(MARGIN, y + 48, W - MARGIN, y + 48);
  doc.setTextColor(0, 0, 0);
  y += 58;
  return { doc, autoTable, W, MARGIN, y };
}

const HEAD_STYLE: { fillColor: [number, number, number]; textColor: [number, number, number]; fontStyle: 'bold'; halign: 'center' } = {
  fillColor: [210, 210, 210], textColor: [20, 20, 20], fontStyle: 'bold', halign: 'center',
};

export async function descargarAuditoriaResumenPdf(input: AuditoriaResumenPdfInput): Promise<void> {
  const fecha = new Date().toISOString().slice(0, 10);
  const { doc, autoTable, MARGIN, y } = await nuevoDoc(
    'landscape',
    'AUDITORÍA DE USUARIOS',
    `${EMPRESA_NOMBRE} · RIF ${EMPRESA_RIF} · ${input.rango} · Generado ${fecha}`,
  );

  doc.setFont('helvetica', 'bold'); doc.setFontSize(10);
  doc.text(
    `Conectados ahora: ${input.conectados}   ·   Tiempo total: ${input.tiempoTotal}   ·   Usuarios: ${input.usuariosActivos}   ·   Acciones: ${input.accionesTotal}`,
    MARGIN, y + 6,
  );

  autoTable(doc, {
    startY: y + 20,
    head: [['USUARIO', 'CORREO', 'SESIONES', 'TIEMPO CONECTADO', 'ACCIONES', 'ESTADO']],
    body: input.usuarios.map((u) => [pdfSafe(u.nombre), pdfSafe(u.email), String(u.sesiones), pdfSafe(u.tiempo), String(u.acciones), u.conectado ? 'Conectado' : '-']),
    styles: { fontSize: 8, cellPadding: 4, valign: 'middle', overflow: 'linebreak' },
    headStyles: HEAD_STYLE,
    columnStyles: {
      0: { cellWidth: 130, fontStyle: 'bold' },
      1: { cellWidth: 'auto' },
      2: { halign: 'right', cellWidth: 60 },
      3: { halign: 'right', cellWidth: 100 },
      4: { halign: 'right', cellWidth: 66 },
      5: { halign: 'center', cellWidth: 74 },
    },
    margin: MARGIN,
  });

  if (input.modulos.length) {
    const afterY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 40;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10);
    doc.text('Acciones por módulo', MARGIN, afterY + 24);
    autoTable(doc, {
      startY: afterY + 32,
      head: [['MÓDULO', 'ACCIONES']],
      body: input.modulos.map((m) => [pdfSafe(`${m.icono} ${m.modulo}`), String(m.acciones)]),
      styles: { fontSize: 8, cellPadding: 4, valign: 'middle' },
      headStyles: HEAD_STYLE,
      columnStyles: { 0: { cellWidth: 240 }, 1: { halign: 'right', cellWidth: 80 } },
      margin: MARGIN,
      tableWidth: 320,
    });
  }

  previewPdf(doc, `auditoria-usuarios-${fecha}.pdf`);
}

export async function descargarAuditoriaUsuarioPdf(input: AuditoriaUsuarioPdfInput): Promise<void> {
  const fecha = new Date().toISOString().slice(0, 10);
  const slug = input.nombre.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase();
  const { doc, autoTable, MARGIN, y } = await nuevoDoc(
    'portrait',
    `AUDITORÍA · ${input.nombre.toUpperCase()}`,
    `${input.email} · ${input.rango}${input.conectado ? ' · Conectado' : ''} · Generado ${fecha}`,
  );

  doc.setFont('helvetica', 'bold'); doc.setFontSize(10);
  doc.text(
    `Tiempo conectado: ${input.tiempoTotal}   ·   Sesiones: ${input.sesiones}   ·   Acciones: ${input.acciones}   ·   Días activos: ${input.diasActivos}`,
    MARGIN, y + 6,
  );

  let cursorY = y + 20;
  if (input.porDia.length) {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9);
    doc.text('Tiempo conectado por día', MARGIN, cursorY + 8);
    autoTable(doc, {
      startY: cursorY + 14,
      head: [['DÍA', 'TIEMPO']],
      body: input.porDia.map((r) => [pdfSafe(r.dia), pdfSafe(r.tiempo)]),
      styles: { fontSize: 8, cellPadding: 3, valign: 'middle' },
      headStyles: HEAD_STYLE,
      columnStyles: { 0: { cellWidth: 140 }, 1: { halign: 'right', cellWidth: 100 } },
      margin: MARGIN,
      tableWidth: 240,
    });
    cursorY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? cursorY + 40;
  }

  doc.setFont('helvetica', 'bold'); doc.setFontSize(9);
  doc.text(`Detalle de acciones (${input.acciones})`, MARGIN, cursorY + 24);
  autoTable(doc, {
    startY: cursorY + 30,
    head: [['FECHA', 'HORA', 'ACCIÓN', 'DETALLE']],
    body: input.timeline.length
      ? input.timeline.map((e) => [pdfSafe(e.fecha), pdfSafe(e.hora), pdfSafe(e.titulo), pdfSafe(e.detalle)])
      : [['-', '-', 'Sin acciones registradas en el período', '']],
    styles: { fontSize: 7.5, cellPadding: 3, valign: 'top', overflow: 'linebreak' },
    headStyles: HEAD_STYLE,
    columnStyles: {
      0: { cellWidth: 66 },
      1: { cellWidth: 42, halign: 'center' },
      2: { cellWidth: 150 },
      3: { cellWidth: 'auto' },
    },
    margin: MARGIN,
  });

  previewPdf(doc, `auditoria-${slug}-${fecha}.pdf`);
}

export type PresentacionReporteAuditoria = 'combinado' | 'fichas' | 'tabla';

export interface AuditoriaDinamicaPdfInput {
  titulo: string;
  rango: string;
  filtrosResumen: string;
  kpisTexto: string;
  presentacion?: PresentacionReporteAuditoria;
  orientacion?: 'landscape' | 'portrait';
  incluirResumen?: boolean;
  kpisTarjetas?: { label: string; valor: string; detalle?: string }[];
  resumenBarras?: { titulo: string; items: { label: string; valor: number }[] }[];
  tarjetasUsuarios?: TarjetaUsuarioAuditoria[];
  columnas: { key: string; label: string; align?: 'left' | 'right' | 'center' }[];
  filas: Record<string, string | number>[];
  nombreArchivo: string;
}

export async function descargarAuditoriaDinamicaPdf(input: AuditoriaDinamicaPdfInput): Promise<void> {
  const fecha = new Date().toISOString().slice(0, 10);
  const { doc, autoTable, W, MARGIN, y } = await nuevoDoc(
    input.orientacion ?? 'landscape',
    pdfSafe(input.titulo),
    `${EMPRESA_NOMBRE} · RIF ${EMPRESA_RIF} · ${pdfSafe(input.rango)} · Generado ${fecha}`,
  );

  const usableW = W - MARGIN * 2;
  let curY = y;

  // Resumen visual inicial (tarjetas KPI + barras comparativas)
  if (input.incluirResumen !== false && input.kpisTarjetas?.length) {
    const gap = 8;
    const cardW = (usableW - gap * (input.kpisTarjetas.length - 1)) / input.kpisTarjetas.length;
    const cardH = 42;
    input.kpisTarjetas.forEach((k, idx) => {
      const x = MARGIN + idx * (cardW + gap);
      doc.setFillColor(248, 249, 251);
      doc.setDrawColor(225, 228, 232);
      doc.roundedRect(x, curY, cardW, cardH, 4, 4, 'FD');
      doc.setFillColor(255, 138, 0);
      doc.rect(x, curY, cardW, 3, 'F');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(7); doc.setTextColor(100, 105, 115);
      doc.text(pdfSafe(k.label.toUpperCase()), x + 8, curY + 13);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(25, 28, 35);
      doc.text(pdfSafe(k.valor), x + 8, curY + 27);
      if (k.detalle) {
        doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(115, 120, 130);
        doc.text(pdfSafe(k.detalle), x + 8, curY + 37, { maxWidth: cardW - 14 });
      }
    });
    doc.setTextColor(0, 0, 0);
    curY += cardH + 10;
  } else {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5);
    doc.text(pdfSafe(input.kpisTexto), MARGIN, curY + 6);
    curY += 16;
  }

  doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
  doc.setTextColor(95, 95, 95);
  doc.text(pdfSafe(`Filtros: ${input.filtrosResumen}`), MARGIN, curY + 4, { maxWidth: usableW });
  doc.setTextColor(0, 0, 0);
  curY += 14;

  // Mini barras visuales (Top usuarios / Top módulos)
  const bloquesBarras = input.incluirResumen !== false
    ? (input.resumenBarras ?? []).filter((b) => b.items.length > 0)
    : [];
  if (bloquesBarras.length > 0) {
    const colsB = bloquesBarras.length;
    const gapB = 14;
    const colW = (usableW - gapB * (colsB - 1)) / colsB;
    let maxBarBottom = curY;
    bloquesBarras.forEach((b, bi) => {
      const x0 = MARGIN + bi * (colW + gapB);
      let by = curY + 8;
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(50, 55, 65);
      doc.text(pdfSafe(b.titulo.toUpperCase()), x0, by);
      by += 10;
      const top = b.items.slice(0, 5);
      const maxVal = Math.max(1, ...top.map((i) => i.valor));
      for (const it of top) {
        doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(40, 40, 40);
        doc.text(pdfSafe(it.label).slice(0, 28), x0, by);
        doc.setFont('helvetica', 'bold');
        doc.text(String(it.valor), x0 + colW, by, { align: 'right' });
        const barX = x0 + colW * 0.44;
        const barMaxW = colW * 0.46;
        doc.setFillColor(235, 238, 242);
        doc.roundedRect(barX, by - 5.5, barMaxW, 5, 2, 2, 'F');
        doc.setFillColor(255, 138, 0);
        doc.roundedRect(barX, by - 5.5, Math.max(4, (it.valor / maxVal) * barMaxW), 5, 2, 2, 'F');
        by += 12;
      }
      if (by > maxBarBottom) maxBarBottom = by;
    });
    doc.setTextColor(0, 0, 0);
    curY = maxBarBottom + 4;
  }

  const pres = input.presentacion ?? 'combinado';
  const pageH = doc.internal.pageSize.getHeight();

  // Tarjetas resumen por usuario (en modo 'fichas' o como bloque visual en 'combinado')
  if (pres === 'fichas' || pres === 'combinado') {
    const tarjetas = input.tarjetasUsuarios ?? [];
    if (tarjetas.length > 0) {
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(60, 65, 75);
      doc.text(pdfSafe(`RESUMEN POR USUARIO (${tarjetas.length})`), MARGIN, curY + 6);
      curY += 12;

      const colF = 2;
      const gapF = 10;
      const fichaW = (usableW - gapF) / colF;
      let colIdx = 0;
      let rowMaxH = 0;

      for (const t of tarjetas) {
        const mods = t.modulosDetalle.slice(0, 7);
        const maxMod = mods[0]?.total || 1;
        const h = Math.max(58, 38 + Math.max(1, mods.length) * 12);
        if (colIdx === 0 && curY + h > pageH - 44) {
          doc.addPage();
          curY = 48;
        }
        const fx = MARGIN + colIdx * (fichaW + gapF);
        doc.setFillColor(252, 252, 253);
        doc.setDrawColor(220, 224, 230);
        doc.roundedRect(fx, curY, fichaW, h, 4, 4, 'FD');
        doc.setFillColor(255, 138, 0);
        doc.rect(fx, curY, 3, h, 'F');

        doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(25, 28, 35);
        doc.text(pdfSafe(t.usuario), fx + 9, curY + 12, { maxWidth: fichaW - 80 });
        doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(217, 119, 6);
        doc.text(pdfSafe(`${t.acciones} acc.`), fx + fichaW - 8, curY + 12, { align: 'right' });

        doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(75, 80, 90);
        doc.text(
          pdfSafe(`Creó: ${t.creaciones}  ·  Editó: ${t.ediciones}  ·  Eliminó: ${t.eliminaciones}  ·  Sesiones: ${t.sesiones} (${t.tiempo})`),
          fx + 9,
          curY + 23,
          { maxWidth: fichaW - 16 },
        );

        let fy = curY + 35;
        if (mods.length > 0) {
          const labelW = 105;
          const numW = 24;
          const barX = fx + 9 + labelW;
          const barMaxW = Math.max(40, fichaW - 18 - labelW - numW);
          for (const m of mods) {
            doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(30, 41, 59);
            doc.text(pdfSafe(m.modulo).slice(0, 22), fx + 9, fy);
            doc.setFillColor(232, 236, 242);
            doc.roundedRect(barX, fy - 5.5, barMaxW, 6, 3, 3, 'F');
            doc.setFillColor(245, 158, 11);
            const wBar = Math.max(6, (m.total / maxMod) * barMaxW);
            doc.roundedRect(barX, fy - 5.5, wBar, 6, 3, 3, 'F');
            doc.setFont('helvetica', 'bold'); doc.setTextColor(25, 28, 35);
            doc.text(String(m.total), fx + fichaW - 8, fy, { align: 'right' });
            fy += 12;
          }
        } else {
          doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(100, 116, 139);
          doc.text('Sin acciones registradas en el rango.', fx + 9, fy);
        }

        rowMaxH = Math.max(rowMaxH, h);
        colIdx += 1;
        if (colIdx >= colF) {
          colIdx = 0;
          curY += rowMaxH + 8;
          rowMaxH = 0;
        }
      }
      if (colIdx > 0) curY += rowMaxH + 10;
      doc.setTextColor(0, 0, 0);
    }
  }

  // Tabla tabular (en modo 'tabla' o 'combinado')
  if (pres === 'tabla' || pres === 'combinado') {
    const columnStyles: Record<number, { halign?: 'left' | 'right' | 'center' }> = {};
    input.columnas.forEach((c, idx) => {
      if (c.align) columnStyles[idx] = { halign: c.align };
    });
    autoTable(doc, {
      startY: curY + 4,
      head: [input.columnas.map((c) => pdfSafe(c.label.toUpperCase()))],
      body: input.filas.length
        ? input.filas.map((f) => input.columnas.map((c) => pdfSafe(String(f[c.key] ?? '—'))))
        : [['Sin registros que coincidan con los filtros aplicados']],
      styles: { fontSize: 7.5, cellPadding: 3.5, valign: 'top', overflow: 'linebreak' },
      headStyles: HEAD_STYLE,
      columnStyles,
      margin: MARGIN,
    });
  }

  previewPdf(doc, input.nombreArchivo.endsWith('.pdf') ? input.nombreArchivo : `${input.nombreArchivo}.pdf`);
}
