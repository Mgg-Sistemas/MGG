/* ============================================================
   MGG · Retenciones · Validación estricta del origen de factura

   Evita que una retención de una Orden de Compra, Servicio o del
   Buzón Móvil se registre accidentalmente como «Fuera del sistema»
   por dejar el selector de enlace vacío.
   ============================================================ */

export type ModoOrigenFactura = 'oc' | 'buzon' | 'manual';

export interface EstadoOrigenFactura {
  direccion: 'practicada' | 'recibida';
  tieneDocumentoPrevio: boolean;
  modoOrigen: ModoOrigenFactura;
  tieneOrigenSeleccionado: boolean;
  tieneBuzonSeleccionado: boolean;
  confirmoFueraSistema: boolean;
  nota: string;
  /** Cuando el Buzón Móvil está desactivado en Parámetros, los textos omiten el buzón. */
  buzonActivo?: boolean;
}

/**
 * Valida que la factura esté enlazada al origen elegido (OC/Compra/Servicio o Buzón Móvil)
 * o, si realmente es manual/fuera del sistema, cuente con confirmación explícita y motivo en nota.
 */
export function validarOrigenFactura(estado: EstadoOrigenFactura): string | null {
  if (estado.direccion !== 'practicada' || estado.tieneDocumentoPrevio) return null;

  if (estado.modoOrigen === 'oc' && !estado.tieneOrigenSeleccionado) {
    return 'Elegiste «Compras, Servicios y OC»: debes seleccionar y enlazar la OC, Compra o Servicio de la lista (o cambiar a «Fuera del sistema (sin OC/OS)» si realmente no proviene de una orden).';
  }

  if (estado.modoOrigen === 'buzon' && !estado.tieneBuzonSeleccionado) {
    return 'Elegiste «Buzón Móvil»: selecciona y enlaza la factura enviada desde la app móvil (o cambia el origen en el paso 1).';
  }

  if (estado.modoOrigen === 'manual') {
    if (!estado.confirmoFueraSistema) {
      return estado.buzonActivo === false
        ? 'Confirma en la casilla del paso 1 que esta factura NO corresponde a ninguna OC ni Orden de Servicio (registro fuera del sistema).'
        : 'Confirma en la casilla del paso 1 que esta factura NO corresponde a ninguna OC, OS ni al Buzón Móvil (registro fuera del sistema).';
    }
    if (!estado.nota.trim()) {
      return 'Sin documento del sistema: indica en la nota de la factura de dónde viene.';
    }
  }

  return null;
}
