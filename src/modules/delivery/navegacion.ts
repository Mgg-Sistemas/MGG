import { distanciaMetros } from './deliveryMovil';
import type { PasoNavegacion, PuntoMapa } from './deliveryRutas';
export type ComandoNavegacion = 'actualiza' | 'recalcula' | 'repite';
export function interpretarComando(texto: string): ComandoNavegacion | null {
  const t = texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[.,!?¿¡]/g, '').trim().replace(/\s+/g, ' ');
  if (['actualiza', 'actualiza ubicacion', 'actualiza la ubicacion', 'actualizar ubicacion'].includes(t)) return 'actualiza';
  if (['recalcula', 'recalcula ruta', 'recalcula la ruta', 'recalcular ruta'].includes(t)) return 'recalcula';
  if (['repite', 'repite indicacion', 'repite la indicacion', 'repite instruccion', 'repite la instruccion'].includes(t)) return 'repite';
  return null;
}
/** Confirma que se pasó el punto y se avanzó por la salida, no solo que se acercó al giro. */
export function maniobraSuperada(paso: PasoNavegacion, siguiente: PasoNavegacion | undefined,
  anterior: PuntoMapa | null, actual: PuntoMapa, precision: number | null = null): boolean {
  if (!anterior || !siguiente || (precision != null && precision > 50)) return false;
  if (distanciaMetros(anterior, paso.punto) > 40 || distanciaMetros(actual, paso.punto) < 12) return false;
  const salida = paso.salida ?? siguiente.punto;
  const sx = (salida.lng - paso.punto.lng) * Math.cos(paso.punto.lat * Math.PI / 180), sy = salida.lat - paso.punto.lat;
  const ax = (actual.lng - paso.punto.lng) * Math.cos(paso.punto.lat * Math.PI / 180), ay = actual.lat - paso.punto.lat;
  const largo = Math.hypot(sx, sy);
  if (!largo) return false;
  const avance = (ax * sx + ay * sy) / largo * 111320;
  const lateral = Math.abs(ax * sy - ay * sx) / largo * 111320;
  return avance > 10 && lateral < 35 && distanciaMetros(actual, salida) < distanciaMetros(anterior, salida);
}
