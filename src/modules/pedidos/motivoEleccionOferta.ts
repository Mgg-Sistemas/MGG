/* ============================================================
   Línea de producto · Cotizaciones · Motivo obligatorio de elección

   Al aceptar una cotización el analista/jefe debe indicar por qué
   escoge ese proveedor (queda visible para Gerencia General y Tesorería).
   ============================================================ */

export const MIN_CARACTERES_MOTIVO_ELECCION = 5;

export function normalizarMotivoEleccionOferta(motivo?: string | null): string {
  return String(motivo ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * Valida el motivo de elección de una cotización.
 * Devuelve un mensaje en español si falta o es demasiado corto, o `null` si es válido.
 */
export function validarMotivoEleccionOferta(motivo?: string | null): string | null {
  const limpio = normalizarMotivoEleccionOferta(motivo);
  if (!limpio) {
    return 'Indica el motivo por el cual estás escogiendo esta cotización.';
  }
  if (limpio.length < MIN_CARACTERES_MOTIVO_ELECCION) {
    return `Explica brevemente por qué escoges esta cotización (mínimo ${MIN_CARACTERES_MOTIVO_ELECCION} caracteres).`;
  }
  return null;
}
