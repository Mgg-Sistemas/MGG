import type { jsPDF } from 'jspdf';

interface Fragmento {
  texto: string;
  negrita?: boolean;
}

export function dibujarParrafoActa(
  doc: jsPDF, fragmentos: readonly Fragmento[], x: number, y: number, ancho: number,
): number {
  const altoLinea = 10.5 * 1.45;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  const espacio = doc.getTextWidth(' ');
  const palabras = fragmentos.flatMap(({ texto, negrita }) => {
    const estilo = negrita ? 'bold' : 'normal';
    doc.setFont('helvetica', estilo);
    return (texto.match(/\S+/g) ?? []).flatMap((palabra) => {
      const partes: string[] = doc.getTextWidth(palabra) > ancho ? doc.splitTextToSize(palabra, ancho) : [palabra];
      return partes.map((parte) => ({ texto: parte, estilo, ancho: doc.getTextWidth(parte) }));
    });
  });
  let renglon: typeof palabras = [];
  let ocupado = 0;
  const dibujarRenglon = (justificar: boolean) => {
    const separacion = justificar && renglon.length > 1
      ? espacio + (ancho - ocupado) / (renglon.length - 1)
      : espacio;
    let posicion = x;
    for (const palabra of renglon) {
      doc.setFont('helvetica', palabra.estilo);
      doc.text(palabra.texto, posicion, y);
      posicion += palabra.ancho + separacion;
    }
    y += altoLinea;
  };
  for (const palabra of palabras) {
    if (renglon.length && ocupado + espacio + palabra.ancho > ancho) {
      dibujarRenglon(true);
      renglon = [];
      ocupado = 0;
    }
    ocupado += palabra.ancho + (renglon.length ? espacio : 0);
    renglon.push(palabra);
  }
  if (renglon.length) dibujarRenglon(false);
  doc.setFont('helvetica', 'normal');
  return y;
}
