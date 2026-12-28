/** Nombre de descarga válido para el archivo PDF generado o adjunto. */
export function nombreDescargaPdf(nombre: string): string {
  const base = nombre.trim().replace(/(?:\.pdf)+$/i, '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').replace(/[. ]+$/, '').trim();
  return (base || 'reporte') + '.pdf';
}

/** La descarga del visor usa el nombre del documento, no el identificador del blob. */
export function descargarPdfConNombre(blob: Blob, nombre: string): void {
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombreDescargaPdf(nombre);
  document.body.appendChild(enlace);
  try {
    enlace.click();
  } finally {
    enlace.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
}

/** El diálogo de impresión toma el título como nombre sugerido al guardar en PDF. */
export function imprimirConNombrePdf(nombre: string): void {
  const tituloAnterior = document.title;
  document.title = nombreDescargaPdf(nombre).slice(0, -4);
  try {
    window.print();
  } finally {
    document.title = tituloAnterior;
  }
}
