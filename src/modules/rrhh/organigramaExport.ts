/* ============================================================
   RRHH · Organigrama · Exportación a Imagen (PNG) y PDF
   Captura el lienzo completo (incluso si tiene scroll horizontal)
   manteniendo los estilos oscuros y acentos del sistema.
   ============================================================ */
import { previewPdf } from '@/shared/lib/reportePreview';

const FONDO_EXPORT = '#0b1220';

async function capturarLienzo(elemento: HTMLElement): Promise<HTMLCanvasElement> {
  const html2canvas = (await import('html2canvas')).default;
  const ancho = Math.max(elemento.scrollWidth, elemento.offsetWidth, 800);
  const alto = Math.max(elemento.scrollHeight, elemento.offsetHeight, 480);
  const scale = Math.max(0.5, Math.min(2, 4096 / ancho, 8192 / alto));
  return html2canvas(elemento, {
    backgroundColor: FONDO_EXPORT,
    scale,
    useCORS: true,
    logging: false,
    width: ancho,
    height: alto,
    windowWidth: ancho,
    windowHeight: alto,
    scrollX: 0,
    scrollY: 0,
    onclone: (_doc: Document, clonedEl: HTMLElement) => {
      clonedEl.style.transform = 'none';
      clonedEl.style.width = `${ancho}px`;
    },
  });
}

export async function generarDataUrlImagenOrganigrama(elemento: HTMLElement): Promise<string> {
  const canvas = await capturarLienzo(elemento);
  return canvas.toDataURL('image/png');
}

export async function exportarOrganigramaImagen(elemento: HTMLElement, nombreArchivo: string): Promise<void> {
  const dataUrl = await generarDataUrlImagenOrganigrama(elemento);
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = nombreArchivo.endsWith('.png') ? nombreArchivo : `${nombreArchivo}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export async function exportarOrganigramaPdf(elemento: HTMLElement, nombreArchivo: string): Promise<void> {
  const canvas = await capturarLienzo(elemento);
  const imgData = canvas.toDataURL('image/png');
  const { jsPDF } = await import('jspdf');

  const esHorizontal = canvas.width >= canvas.height;
  const doc = new jsPDF({
    orientation: esHorizontal ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margen = 6;
  const dispW = pageW - margen * 2;
  const dispH = pageH - margen * 2;

  // Fondo oscuro uniforme en la hoja para que combine con los estilos del sistema
  doc.setFillColor(11, 18, 32);
  doc.rect(0, 0, pageW, pageH, 'F');

  const ratio = Math.min(dispW / canvas.width, dispH / canvas.height);
  const imgW = canvas.width * ratio;
  const imgH = canvas.height * ratio;
  const x = (pageW - imgW) / 2;
  const y = (pageH - imgH) / 2;

  doc.addImage(imgData, 'PNG', x, y, imgW, imgH);
  previewPdf(doc, nombreArchivo.endsWith('.pdf') ? nombreArchivo : `${nombreArchivo}.pdf`);
}
