import type { FilaHistorialDelivery } from './deliveryPanel';
import { minutosPromedio, resumenHistorial } from './deliveryPanel';

export const normalizarBusquedaDelivery = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().trim();
export function buscarHistorialDelivery(filas: FilaHistorialDelivery[], texto: string) {
  const terminos = normalizarBusquedaDelivery(texto).split(/\s+/).filter(Boolean);
  return filas.filter(f => {
    const textoFila = normalizarBusquedaDelivery([f.oc, f.repartidor, f.proveedor, f.productos, f.almacen_entrega, f.motivo_cancel].filter(Boolean).join(' '));
    return terminos.every(t => textoFila.includes(t));
  });
}
export function tiempoPedidoHistorial(f: FilaHistorialDelivery, ahora: number): number | null {
  const fin = f.estado === 'entregado' ? f.entregado_en : f.estado === 'cancelado' ? f.cancelado_en : null;
  if (['entregado', 'cancelado'].includes(f.estado) && !fin) return null;
  const inicio = Date.parse(f.fecha), final = fin ? Date.parse(fin) : ahora;
  return Number.isFinite(inicio) && Number.isFinite(final) && final >= inicio ? Math.floor((final - inicio) / 60000) : null;
}
/** Identidad estable cuando está disponible; nunca mezcla conductores homónimos. */
export function conductoresHistorial(filas: FilaHistorialDelivery[]) {
  const grupos = new Map<string, FilaHistorialDelivery[]>();
  for (const f of filas) {
    const key = f.repartidor_id || normalizarBusquedaDelivery(f.repartidor);
    grupos.set(key, [...(grupos.get(key) ?? []), f]);
  }
  return [...grupos].map(([id, pedidos]) => ({ id, nombre: pedidos[0].repartidor, pedidos,
    entregados: pedidos.filter(p => p.estado === 'entregado').length,
    enCurso: pedidos.filter(p => ['aceptado', 'en_ruta'].includes(p.estado)).length,
    cancelados: resumenHistorial(pedidos).reduce((n, r) => n + r.cancelados, 0),
    promedio: minutosPromedio(pedidos),
  }));
}
