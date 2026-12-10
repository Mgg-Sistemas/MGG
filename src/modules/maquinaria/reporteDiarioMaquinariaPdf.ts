import type { jsPDF as JsPDF } from 'jspdf';
import { formatoFechaCorta } from '@/shared/lib/recordatorioJornada';
import { identidadEmpresa } from '@/shared/lib/empresa';
import { anchoLogoPdf, dibujarLogoPdf, loadLogoPdfEmpresa } from '@/shared/lib/pdfLogo';
import { pdfSafe } from '@/shared/lib/pdfSafe';
import { previewPdf } from '@/shared/lib/reportePreview';
import {
  CATEGORIAS_JORNADA,
  nombreLegibleActor,
  type ActividadMaquinaria,
  type EquipoJornada,
  type ResumenUsuarioDiario,
} from './reporteDiarioMaquinaria';

type AutoTable = (doc: JsPDF, opts: Record<string, unknown>) => void;

async function cargarPdf(): Promise<{ jsPDF: typeof JsPDF; autoTable: AutoTable }> {
  const [{ jsPDF }, at] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  return { jsPDF, autoTable: at.default as unknown as AutoTable };
}

const finalY = (doc: JsPDF): number =>
  ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 40);

export async function descargarReporteDiarioMaquinariaPdf(params: {
  fecha: string;
  equipoNombre?: string;
  usuarioFiltro?: string;
  porUsuario: ResumenUsuarioDiario[];
  actividades: ActividadMaquinaria[];
  equipos: EquipoJornada[];
  resolverActor: (guardado: string | null, correo?: string | null) => string;
}): Promise<void> {
  const { jsPDF, autoTable } = await cargarPdf();
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const empresa = identidadEmpresa();
  const logo = await loadLogoPdfEmpresa().catch(() => null);
  const w = doc.internal.pageSize.getWidth();
  const margin = 12;

  doc.setFillColor(248, 250, 252);
  doc.rect(0, 0, w, 28, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.line(0, 28, w, 28);

  const logoW = logo ? anchoLogoPdf(14) : 0;
  if (logo) dibujarLogoPdf(doc, logo, margin, 7, 14);

  const textX = margin + (logoW ? logoW + 4 : 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text(pdfSafe(empresa.nombre || 'CONTROL DE MAQUINARIA'), textX, 12);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(217, 119, 6);
  doc.text(pdfSafe('REPORTE DIARIO DE MAQUINARIA Y MANTENIMIENTO POR USUARIO'), textX, 18);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  const sub = [
    `Fecha: ${formatoFechaCorta(params.fecha)}`,
    params.usuarioFiltro ? `Usuario: ${params.usuarioFiltro}` : 'Todos los usuarios',
    params.equipoNombre ? `Equipo: ${params.equipoNombre}` : 'Todos los equipos',
  ].join(' · ');
  doc.text(pdfSafe(sub), textX, 23.5);

  let y = 34;

  // 1. Resumen por usuario
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(pdfSafe(`1. Resumen por usuario (${params.porUsuario.length})`), margin, y);
  y += 2.5;

  if (params.porUsuario.length > 0) {
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      styles: { fontSize: 8, cellPadding: 2, overflow: 'linebreak' },
      headStyles: { fillColor: [217, 119, 6], textColor: 255, fontStyle: 'bold' },
      head: [[
        'Usuario',
        'Cargados',
        'Actualiz.',
        'Mant.',
        'Órdenes',
        'Otros',
        'Total',
        'Resumen de actividad',
      ]],
      body: params.porUsuario.map((u) => [
        pdfSafe(u.usuario),
        String(u.cargados),
        String(u.actualizados),
        String(u.mantenimientos),
        String(u.ordenes),
        String(u.estados + u.lecturas + u.lavados),
        String(u.totalEventos),
        pdfSafe(u.resumen),
      ]),
      columnStyles: {
        0: { cellWidth: 34, fontStyle: 'bold' },
        1: { cellWidth: 16, halign: 'center' },
        2: { cellWidth: 16, halign: 'center' },
        3: { cellWidth: 14, halign: 'center' },
        4: { cellWidth: 16, halign: 'center' },
        5: { cellWidth: 14, halign: 'center' },
        6: { cellWidth: 14, halign: 'center', fontStyle: 'bold' },
      },
    });
    y = finalY(doc) + 7;
  } else {
    y += 4;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(pdfSafe('Sin actividad registrada para la fecha y filtros seleccionados.'), margin, y);
    y += 7;
  }

  // 2. Detalle cronológico
  if (params.actividades.length > 0) {
    const eqMap = new Map(params.equipos.map((e) => [e.id, e]));
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(pdfSafe(`2. Detalle de actividades (${params.actividades.length})`), margin, y);
    y += 2.5;

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      styles: { fontSize: 7.5, cellPadding: 1.8, overflow: 'linebreak' },
      headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: 'bold' },
      head: [['Hora', 'Usuario', 'Equipo', 'Categoría', 'Detalle']],
      body: params.actividades.map((a) => {
        const eq = eqMap.get(a.equipoId);
        const hora = new Intl.DateTimeFormat('es-VE', {
          timeZone: 'America/Caracas',
          hour: '2-digit',
          minute: '2-digit',
        }).format(new Date(a.instante));
        const usuario = nombreLegibleActor(params.resolverActor, a.actor, a.correo, 'Autor no registrado');
        const eqLabel = eq ? `${eq.equipo}${eq.placa ? ` (${eq.placa})` : ''}` : 'Equipo';
        const cat = a.titulo || CATEGORIAS_JORNADA[a.categoria] || a.categoria;
        return [pdfSafe(hora), pdfSafe(usuario), pdfSafe(eqLabel), pdfSafe(cat), pdfSafe(a.detalle || '—')];
      }),
      columnStyles: {
        0: { cellWidth: 18 },
        1: { cellWidth: 32 },
        2: { cellWidth: 38 },
        3: { cellWidth: 34 },
      },
    });
  }

  previewPdf(doc, `reporte-diario-maquinaria-${params.fecha}.pdf`);
}
