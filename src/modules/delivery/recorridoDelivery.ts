import { claveDelivery, esRetiroAlmacen, ocDe, type PedidoDelivery } from './delivery';
import { distanciaMetros } from './deliveryMovil';
import { puntoLugar, puntoRecogida, yaRecogido, type LugarDelivery, type ParadaRuta, type PuntoMapa, type UbicacionesProveedores } from './deliveryRutas';

export function tieneEvidenciaDelivery(p: PedidoDelivery): boolean {
  return !!p.evidencia_registrada_en || p.estado === 'entregado' || !!p.entregado_en
    || [p.fotos_factura, p.fotos_recibo, p.fotos_entrega].some(fs => !!fs?.length)
    || p.historial?.some(h => ['fotos_factura', 'entregado', 'evidencia_registrada'].includes(h.evento));
}

export interface ParadaRecorrido extends ParadaRuta { pedidos: PedidoDelivery[] }
export interface RecorridoDelivery { paradas: ParadaRecorrido[]; sinUbicacion: PedidoDelivery[] }

/** Recogidas primero, luego almacenes. Orden sugerido por cercanía, urgentes primero.
 * No confunde cercanía geométrica con optimización vial ni inventa coordenadas.
 * Los pedidos con evidencia siguen incluidos hasta su entrega/cancelación autorizada.
 */
export function armarRecorrido(pedidos: PedidoDelivery[], yo: PuntoMapa | null,
  provs: UbicacionesProveedores, lugares: LugarDelivery[]): RecorridoDelivery {
  const pendientes = [...new Map(pedidos.filter(p => !['cancelado', 'entregado'].includes(p.estado))
    .map(p => [claveDelivery(p), p])).values()];
  const recogidas: ParadaRecorrido[] = [], entregas: ParadaRecorrido[] = [], sinUbicacion: PedidoDelivery[] = [];
  const pinos = puntoLugar(lugares, 'los_pinos');
  function agrupar(lista: ParadaRecorrido[], tipo: 'recogida' | 'entrega', nombre: string, punto: PuntoMapa, p: PedidoDelivery) {
    const misma = lista.find(x => distanciaMetros(x.punto, punto) < 30);
    if (misma) misma.pedidos.push(p); else lista.push({ tipo, nombre, punto, pedidos: [p] });
  }
  for (const p of pendientes) {
    const recogida = yaRecogido(p) ? null : puntoRecogida(p, provs, pinos);
    const sede = p.sede_entrega ?? (/matanza/i.test(p.almacen_destino ?? '') ? 'matanza'
      : /pinos|general/i.test(p.almacen_destino ?? '') ? 'los_pinos' : null);
    const entrega = !esRetiroAlmacen(p) && sede ? puntoLugar(lugares, sede) : null;
    if ((!yaRecogido(p) && !recogida) || !entrega) sinUbicacion.push(p);
    if (!yaRecogido(p) && !recogida) continue; // nunca saltar un retiro pendiente
    if (recogida) agrupar(recogidas, 'recogida', esRetiroAlmacen(p) ? 'Almacén Los Pinos' : p.proveedor_nombre || 'Proveedor', recogida, p);
    if (entrega) agrupar(entregas, 'entrega', lugares.find(l => l.clave === sede)?.nombre || 'Almacén', entrega, p);
  }
  let desde = yo;
  const paradas: ParadaRecorrido[] = yo ? [{ tipo: 'yo', nombre: 'Tú', punto: yo, pedidos: [] }] : [];
  for (const lista of [recogidas, entregas]) {
    while (lista.length) {
      lista.sort((a, b) => Number(b.pedidos.some(p => p.urgente)) - Number(a.pedidos.some(p => p.urgente))
        || (desde ? distanciaMetros(desde, a.punto) - distanciaMetros(desde, b.punto) : 0)
        || claveDelivery(a.pedidos[0]).localeCompare(claveDelivery(b.pedidos[0])));
      const parada = lista.shift()!; paradas.push(parada); desde = parada.punto;
    }
  }
  return { paradas, sinUbicacion };
}

export const etiquetaPedidoRecorrido = (p: PedidoDelivery) => esRetiroAlmacen(p) ? p.codigo : ocDe(p);
