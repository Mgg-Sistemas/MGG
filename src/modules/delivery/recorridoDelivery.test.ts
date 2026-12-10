import { describe, expect, it } from 'vitest';
import { armarRecorrido, tieneEvidenciaDelivery } from './recorridoDelivery';
import type { PedidoDelivery } from './delivery';
import type { LugarDelivery } from './deliveryRutas';

const yo = { lat: 8.28, lng: -62.74 };
const lugares: LugarDelivery[] = [
  { clave: 'los_pinos', nombre: 'Los Pinos', lat: 8.25, lng: -62.76, actualizado_en: null, actualizado_por: null },
  { clave: 'matanza', nombre: 'Matanza', lat: 8.29, lng: -62.78, actualizado_en: null, actualizado_por: null },
];
const provs = new Map([['A', { lat: 8.281, lng: -62.74 }], ['B', { lat: 8.30, lng: -62.74 }]]);
const pedido = (id: string, extra: Partial<PedidoDelivery> = {}) => ({ orden_id: id, pedido_id: id,
  estado: 'en_ruta', origen: 'compra', proveedor_id: 'A', proveedor_nombre: 'Proveedor A',
  almacen_destino: 'General', fotos_recibo: [], fotos_factura: [], fotos_entrega: [], historial: [], ...extra } as PedidoDelivery);

describe('Recorrido con varios pedidos', () => {
  it('agrupa recogidas y entrega común sin volver al almacén por cada pedido', () => {
    const r = armarRecorrido([pedido('1'), pedido('2'), pedido('3', { proveedor_id: 'B' })], yo, provs, lugares);
    expect(r.paradas.map(p => p.tipo)).toEqual(['yo', 'recogida', 'recogida', 'entrega']);
    expect(r.paradas[1].pedidos).toHaveLength(2);
    expect(r.paradas[3].pedidos).toHaveLength(3);
  });
  it('prioriza la recogida urgente y conserva destinos distintos', () => {
    const r = armarRecorrido([pedido('1'), pedido('2', { proveedor_id: 'B', urgente: true, sede_entrega: 'matanza' })], yo, provs, lugares);
    expect(r.paradas[1].pedidos[0].orden_id).toBe('2');
    expect(r.paradas.filter(p => p.tipo === 'entrega').map(p => p.nombre).sort()).toEqual(['Los Pinos', 'Matanza']);
  });
  it('al recoger elimina esa recogida, pero conserva su entrega junto a las otras', () => {
    const r = armarRecorrido([pedido('1', { fotos_recibo: [{ path: 'a', filename: 'a' }] }), pedido('2', { proveedor_id: 'B' })], yo, provs, lugares);
    expect(r.paradas.filter(p => p.tipo === 'recogida')).toHaveLength(1);
    expect(r.paradas.at(-1)?.pedidos).toHaveLength(2);
  });
  it('una cancelación retira solo ese pedido; una entrega no reaparece', () => {
    const r = armarRecorrido([pedido('1', { estado: 'cancelado' }), pedido('2'), pedido('3', { estado: 'entregado' })], yo, provs, lugares);
    expect(r.paradas.flatMap(p => p.pedidos.map(x => x.orden_id))).toEqual(['2', '2']);
  });
  it('no inventa destino ni se salta una recogida desconocida', () => {
    const r = armarRecorrido([pedido('1', { proveedor_id: 'sin-ubicacion' })], yo, provs, lugares);
    expect(r.paradas.map(p => p.tipo)).toEqual(['yo']);
    expect(r.sinUbicacion).toHaveLength(1);
    expect(armarRecorrido([pedido('2', { sede_entrega: 'matanza' })], yo, provs, []).sinUbicacion).toHaveLength(1);
  });
});

describe('Protección por evidencia', () => {
  it.each(['fotos_recibo', 'fotos_factura', 'fotos_entrega'] as const)('bloquea con %s', campo => {
    expect(tieneEvidenciaDelivery(pedido('1', { [campo]: [{ path: 'a', filename: 'a' }] }))).toBe(true);
  });
  it('permanece bloqueado tras quitar la foto, y también después de entregar', () => {
    expect(tieneEvidenciaDelivery(pedido('1', { evidencia_registrada_en: '2026-12-10' }))).toBe(true);
    expect(tieneEvidenciaDelivery(pedido('1', { estado: 'entregado' }))).toBe(true);
    expect(tieneEvidenciaDelivery(pedido('1'))).toBe(false);
  });
});
