/* ============================================================
   MGG · Documentación · Exportación Ejecutiva del Perfil Corporativo
   - PNG: captura fiel mediante clon offscreen sin margin:auto ni
     desplazamiento horizontal.
   - PDF: generación vectorial nativa con jsPDF (membrete oficial,
     tipografía nítida, paginación automática y soporte por sección).
   ============================================================ */
import { EMPRESA_DOMICILIO, EMPRESA_NOMBRE, EMPRESA_RIF } from '@/shared/lib/empresa';
import { loadLogoDataUrl } from '@/shared/lib/pdfLogo';
import { MARGEN_PDF } from '@/shared/lib/pdfMargen';
import { previewPdfDoc } from '@/shared/lib/reportPreview';

export type SeccionPerfilId =
  | 'quienes_somos'
  | 'que_hacemos'
  | 'mision'
  | 'vision'
  | 'valores'
  | 'procesos_acopio'
  | 'trayectoria';

export const SECCIONES_PERFIL_META: Array<{ id: SeccionPerfilId; label: string }> = [
  { id: 'quienes_somos', label: 'Quiénes Somos' },
  { id: 'que_hacemos', label: 'Qué Hacemos y Minerales' },
  { id: 'mision', label: 'Misión' },
  { id: 'vision', label: 'Visión' },
  { id: 'valores', label: 'Valores Corporativos' },
  { id: 'procesos_acopio', label: 'Procesos y Centros de Acopio' },
  { id: 'trayectoria', label: 'Trayectoria e Indicadores' },
];

export const PILARES_CORPORATIVOS = [
  {
    titulo: 'Calidad y Trazabilidad',
    detalle:
      'Verificación de procedencia, análisis de tenor en laboratorio interno y certificación global previa a exportación.',
  },
  {
    titulo: 'Sostenibilidad',
    detalle:
      'Compromiso operativo con prácticas responsables en la extracción, acopio y comercialización de minerales.',
  },
  {
    titulo: 'Innovación Operativa',
    detalle:
      'Optimización continua en recepción, homogenización, precintado y logística de exportación en sacos de 1.350 kg.',
  },
  {
    titulo: 'Desarrollo Comunitario',
    detalle:
      'Contribución al crecimiento económico local y transformación productiva en el Estado Bolívar y Venezuela.',
  },
];

export const PASOS_OPERATIVOS = [
  'Recepción del material (Casiterita) en el Centro de Acopio Principal.',
  'Verificación de procedencia y toma de muestras para determinar el tenor en el laboratorio interno.',
  'Precintado del material y almacenamiento temporal bajo resguardo.',
  'Homogenización del lote y muestreo de nuevo tenor en alianza con certificadora global.',
  'Envasado en sacos de 1.350 kg c/u, precintado y despacho en contenedor para exportación.',
];

export const INDICADORES_TRAYECTORIA = [
  { valor: '2022', etiqueta: 'Año de Fundación' },
  { valor: '49', etiqueta: 'Exportaciones (2023–2024)' },
  { valor: '1.578 t', etiqueta: 'Toneladas Exportadas' },
  { valor: '61', etiqueta: 'Contenedores' },
  { valor: '75', etiqueta: 'Clientes Atendidos' },
];

/* ───────── Captura PNG fiel (clon offscreen sin desplazamiento) ───────── */

async function capturarElementoFiel(
  elemento: HTMLElement,
  fondoHex: string,
  anchoFijo = 920,
): Promise<HTMLCanvasElement> {
  const html2canvas = (await import('html2canvas')).default;

  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-100000px';
  host.style.top = '0';
  host.style.width = `${anchoFijo}px`;
  host.style.margin = '0';
  host.style.padding = '24px';
  host.style.background = fondoHex;
  host.style.boxSizing = 'border-box';
  host.style.zIndex = '-1';

  const clon = elemento.cloneNode(true) as HTMLElement;
  clon.style.margin = '0';
  clon.style.width = '100%';
  clon.style.maxWidth = '100%';
  clon.style.boxSizing = 'border-box';

  // Ocultar botones de acción marcados para no salir en la imagen
  clon.querySelectorAll('[data-export-ignore="true"]').forEach((el) => {
    (el as HTMLElement).style.display = 'none';
  });

  host.appendChild(clon);
  document.body.appendChild(host);

  try {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return await html2canvas(host, {
      backgroundColor: fondoHex,
      scale: 2,
      useCORS: true,
      logging: false,
      scrollX: 0,
      scrollY: 0,
    });
  } finally {
    document.body.removeChild(host);
  }
}

export async function generarPreviewElementoImagen(
  elemento: HTMLElement,
  fondoHex: string,
  anchoFijo = 920,
): Promise<string> {
  const canvas = await capturarElementoFiel(elemento, fondoHex, anchoFijo);
  return canvas.toDataURL('image/png');
}

export async function exportarElementoImagen(
  elemento: HTMLElement,
  fondoHex: string,
  nombreArchivo: string,
  anchoFijo = 920,
): Promise<void> {
  const dataUrl = await generarPreviewElementoImagen(elemento, fondoHex, anchoFijo);
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = nombreArchivo.endsWith('.png') ? nombreArchivo : `${nombreArchivo}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

/* ───────── PDF Vectorial Ejecutivo (jsPDF) ───────── */

const NARANJA: [number, number, number] = [217, 119, 6];
const AMBAR_CLARO: [number, number, number] = [255, 247, 237];
const AMBAR_BORDE: [number, number, number] = [253, 186, 116];
const GRIS_CARD: [number, number, number] = [248, 250, 252];
const GRIS_BORDE: [number, number, number] = [226, 232, 240];
const TEXTO: [number, number, number] = [15, 23, 42];
const MUTED: [number, number, number] = [71, 85, 105];

export async function exportarPerfilCorporativoPdf(
  secciones: SeccionPerfilId[],
  nombreArchivo: string,
  subtitulo?: string,
): Promise<void> {
  const [{ jsPDF }, logo] = await Promise.all([
    import('jspdf'),
    loadLogoDataUrl().catch(() => null),
  ]);

  const doc = new jsPDF({ unit: 'pt', format: 'letter' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = MARGEN_PDF;
  const CW = W - M * 2;
  let y = M;

  const dibujarPie = () => {
    const totalPags = doc.getNumberOfPages();
    for (let p = 1; p <= totalPags; p++) {
      doc.setPage(p);
      doc.setDrawColor(...GRIS_BORDE);
      doc.setLineWidth(0.7);
      doc.line(M, H - 36, W - M, H - 36);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...MUTED);
      doc.text(`${EMPRESA_NOMBRE} · RIF ${EMPRESA_RIF} · Documento Institucional`, M, H - 22);
      doc.text(`Página ${p} de ${totalPags}`, W - M, H - 22, { align: 'right' });
    }
  };

  const asegurarEspacio = (alturaNecesaria: number) => {
    if (y + alturaNecesaria > H - 52) {
      doc.addPage();
      y = M;
    }
  };

  // ─── Membrete Oficial Ejecutivo ───
  const LOGO = 46;
  const tx = logo ? M + LOGO + 12 : M;
  if (logo) {
    try { doc.addImage(logo, 'JPEG', M, y, LOGO, LOGO); } catch { /* sin logo */ }
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...NARANJA);
  doc.text('PERFIL CORPORATIVO · DOSSIER INSTITUCIONAL', tx, y + 10);

  doc.setFontSize(15);
  doc.setTextColor(...TEXTO);
  doc.text(EMPRESA_NOMBRE, tx, y + 27);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...MUTED);
  doc.text(
    `RIF: ${EMPRESA_RIF} · Alianza Estratégica CVM-CM-026-2022 (03/10/2022)`,
    tx,
    y + 41,
  );

  if (subtitulo) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...NARANJA);
    doc.text(subtitulo, W - M, y + 12, { align: 'right' });
  }

  y += Math.max(LOGO, 46) + 10;
  doc.setDrawColor(...NARANJA);
  doc.setLineWidth(1.8);
  doc.line(M, y, W - M, y);
  y += 16;

  const dibujarCaja = (
    titulo: string,
    parrafos: string[],
    destacado = false,
  ) => {
    const padX = 14;
    const padY = 12;
    const textW = CW - padX * 2;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    const lineasPorParrafo = parrafos.map((p) => doc.splitTextToSize(p, textW) as string[]);
    const totalLineas = lineasPorParrafo.reduce((acc, arr) => acc + arr.length, 0);
    const alto = padY * 2 + 16 + totalLineas * 13 + (parrafos.length - 1) * 6;

    asegurarEspacio(alto + 10);

    doc.setFillColor(...(destacado ? AMBAR_CLARO : GRIS_CARD));
    doc.setDrawColor(...(destacado ? AMBAR_BORDE : GRIS_BORDE));
    doc.setLineWidth(0.8);
    doc.roundedRect(M, y, CW, alto, 5, 5, 'FD');

    // Barra lateral de acento ejecutivo
    doc.setFillColor(...NARANJA);
    doc.rect(M, y + 6, 3.5, alto - 12, 'F');

    let cy = y + padY + 10;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...NARANJA);
    doc.text(titulo, M + padX + 4, cy);
    cy += 16;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(...TEXTO);
    for (const lineas of lineasPorParrafo) {
      doc.text(lineas, M + padX + 4, cy);
      cy += lineas.length * 13 + 6;
    }

    y += alto + 12;
  };

  for (const sec of secciones) {
    if (sec === 'quienes_somos') {
      dibujarCaja('¿Quiénes Somos?', [
        'MINERAL GROUP GUAYANA, C.A. fue fundada en el año 2022 en Ciudad Guayana, Estado Bolívar, Venezuela, con el objetivo de consolidarse como empresa líder y competitiva en la comercialización y exportación de minerales estratégicos, comprometida con la innovación, la sostenibilidad y el desarrollo comunitario.',
        'Socios de la Compañía: Manuel José Palma Gonzalez (C.I. V-18.336.951) y Gregory Oswaldo Borges Bravo (C.I. V-15.282.835).',
        `Sede Principal: Calle Manzana 03, parcela N° 15, Urb. Villa Betania, Puerto Ordaz, Ciudad Guayana, Edo. Bolívar, ZP 8050. · Sede Operativa: ${EMPRESA_DOMICILIO}.`,
      ]);
    } else if (sec === 'que_hacemos') {
      dibujarCaja('¿Qué Hacemos? · Minerales Estratégicos', [
        'Ejecutamos la comercialización y exportación de Estaño (Sn / Casiterita SnO2), Niobio (Nb), Tantalio (Ta) y arenas de cola de material primario mediante Alianza Estratégica con la Corporación Venezolana de Minería (CVM), formalizada bajo contrato CVM-CM-026-2022 del 03/10/2022.',
        'Casiterita (SnO2): Mineral de brillo adamantino, dureza 6 a 7 en escala de Mohs y densidad de 6,98 a 7,01 g/cm³. Tras su fundición y refinación se obtiene estaño metálico (Sn).',
        'Usos principales: Fabricación de hojalata (latas y contenedores de alta resistencia) y aplicaciones tecnológicas como catalizadores, sensores de gases, varistores, conductores transparentes, electrodos electrocatalíticos y celdas fotovoltaicas.',
      ]);
    } else if (sec === 'mision') {
      dibujarCaja(
        'Misión',
        [
          'Ser una empresa líder y competitiva en la comercialización de minerales estratégicos a nivel nacional e internacional con excelencia y aporte al crecimiento económico de Venezuela.',
        ],
        true,
      );
    } else if (sec === 'vision') {
      dibujarCaja(
        'Visión',
        [
          'Contribuir al crecimiento económico y transformación social a través de la comercialización y fundición para obtener los lingotes de estaño y con los mismos abastecer el mercado nacional e internacional y garantizar el suministro a largo plazo de este metal.',
        ],
        true,
      );
    } else if (sec === 'valores') {
      dibujarCaja(
        'Valores y Pilares Corporativos',
        PILARES_CORPORATIVOS.map((p) => `• ${p.titulo}: ${p.detalle}`),
      );
    } else if (sec === 'procesos_acopio') {
      dibujarCaja('Procesos Operativos y Centros de Acopio', [
        'Centros de Acopio: Operación en red autorizada por la Corporación Venezolana de Minería (CVM) en el Estado Bolívar, incluyendo el Centro de Acopio LA ESPERANZA registrado en el sistema operativo.',
        ...PASOS_OPERATIVOS.map((p, i) => `${i + 1}. ${p}`),
      ]);
    } else if (sec === 'trayectoria') {
      dibujarCaja('Trayectoria e Indicadores Clave', [
        '• Fundación: 2022 · Primera exportación concretada en marzo de 2023 hacia China tras acumular 120 toneladas en 2022.',
        `• Resultados consolidados (2023–2024): ${INDICADORES_TRAYECTORIA.map((k) => `${k.etiqueta}: ${k.valor}`).join(' · ')}.`,
      ]);
    }
  }

  dibujarPie();
  previewPdfDoc(doc, nombreArchivo.endsWith('.pdf') ? nombreArchivo : `${nombreArchivo}.pdf`);
}
