const zona = 'America/Caracas';
const formatoInput = new Intl.DateTimeFormat('sv-SE', {
  timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const formatoVisible = new Intl.DateTimeFormat('es-VE', { timeZone: zona, dateStyle: 'short', timeStyle: 'short' });

export function fechaRecepcionInput(fecha: string) {
  const valor = new Date(fecha);
  return Number.isFinite(valor.getTime()) ? formatoInput.format(valor).replace(' ', 'T') : '';
}

export function fechaRecepcionIso(fecha: string, original?: string) {
  const valor = new Date(`${fecha}:00-04:00`);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(fecha) || !Number.isFinite(valor.getTime()) || fechaRecepcionInput(valor.toISOString()) !== fecha) {
    throw new Error('Indica una fecha y hora válidas.');
  }
  return original && fechaRecepcionInput(original) === fecha ? original : valor.toISOString();
}

export function mostrarFechaRecepcion(fecha: string) {
  const valor = new Date(fecha);
  return Number.isFinite(valor.getTime()) ? formatoVisible.format(valor) : '—';
}

export type FechaResumenOrigen = { tipo: 'conciliacion' | 'totales' | 'recepcion'; id: string; fecha: string };
