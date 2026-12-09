import { describe, expect, it } from 'vitest';
import { etiquetaChatPedido, totalNoLeidos } from './chatDelivery.utils';
import { ordenarDepartamentos } from '@/modules/pedidos/ChatOrden';

describe('Delivery · chat interno con Compras', () => {
  it('rotula la OC pagada con su código de compra y el retiro con su SP', () => {
    expect(etiquetaChatPedido({ origen: 'compra', codigo: 'SP-2026-0300', oc_codigo: 'OC-2026-0219' })).toBe('OC-2026-0219');
    expect(etiquetaChatPedido({ origen: 'almacen', codigo: 'SP-2026-0300', oc_codigo: 'OC-2026-0219' })).toBe('SP-2026-0300');
    // Sin origen (filas viejas) se comporta como OC.
    expect(etiquetaChatPedido({ codigo: 'SP-2026-0300', oc_codigo: null })).toBe('SP-2026-0300');
  });

  it('suma los mensajes sin leer de todas las órdenes visibles', () => {
    expect(totalNoLeidos(new Map())).toBe(0);
    expect(totalNoLeidos(new Map([['o1', 2], ['o2', 3]]))).toBe(5);
  });

  it('en Delivery prioriza a Compras y Almacén al mencionar', () => {
    const orden = ordenarDepartamentos(['TESORERIA', 'ALMACEN', 'COMPRAS', 'ADMINISTRACION'], 'delivery');
    expect(orden[0]).toBe('COMPRAS');
    expect(orden[1]).toBe('ALMACEN');
  });
});
