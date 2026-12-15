/* ============================================================
   MGG · Documentación · Exportación del Perfil Corporativo (PNG / PDF)
   ============================================================ */
import { previewPdfDoc } from '@/shared/lib/reportPreview';

async function capturarFicha(
  elemento: HTMLElement,
  fondoHex: string,
): Promise<HTMLCanvasElement> {
  const html2canvas = (await import('html2canvas')).default;
  const ancho = Math.max(elemento.scrollWidth, elemento.offsetWidth, 820);
  const alto = Math.max(elemento.scrollHeight, elemento.offsetHeight, 520);
  const maxDim = Math.max(ancho, alto);
  const scale = maxDim > 5000 ? 1 : maxDim > 2800 ? 1.5 : 2;
  return html2canvas(elemento, {
    backgroundColor: fondoHex,
    scale,
    useCORS: true,
    logging: false,
    width: ancho,
    height: alto,
    windowWidth: ancho,
    windowHeight: alto,
    scrollX: 0,
    scrollY: 0,
  });
}

export async function generarPreviewPerfilCorporativo(
  elemento: HTMLElement,
  fondoHex: string,
): Promise<string> {
  const canvas = await capturarFicha(elemento, fondoHex);
  return canvas.toDataURL('image/png');
}

export async function exportarPerfilCorporativoImagen(
  elemento: HTMLElement,
  fondoHex: string,
  nombreArchivo: string,
): Promise<void> {
  const dataUrl = await generarPreviewPerfilCorporativo(elemento, fondoHex);
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = nombreArchivo.endsWith('.png') ? nombreArchivo : `${nombreArchivo}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export async function exportarPerfilCorporativoPdf(
  elemento: HTMLElement,
  fondoRgb: [number, number, number],
  fondoHex: string,
  nombreArchivo: string,
): Promise<void> {
  const canvas = await capturarFicha(elemento, fondoHex);
  const imgData = canvas.toDataURL('image/png');
  const { jsPDF } = await import('jspdf');

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margen = 8;
  const dispW = pageW - margen * 2;
  const dispH = pageH - margen * 2;

  doc.setFillColor(fondoRgb[0], fondoRgb[1], fondoRgb[2]);
  doc.rect(0, 0, pageW, pageH, 'F');

  const ratio = Math.min(dispW / canvas.width, dispH / canvas.height);
  const imgW = canvas.width * ratio;
  const imgH = canvas.height * ratio;
  const x = (pageW - imgW) / 2;
  const y = margen;

  doc.addImage(imgData, 'PNG', x, y, imgW, imgH);
  previewPdfDoc(doc, nombreArchivo.endsWith('.pdf') ? nombreArchivo : `${nombreArchivo}.pdf`);
}
