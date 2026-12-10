import { describe, expect, it } from 'vitest';
import { buscarHistorialDelivery, conductoresHistorial, tiempoPedidoHistorial } from './deliveryAnalista';
import type { FilaHistorialDelivery } from './deliveryPanel';

const fila = (x: Partial<FilaHistorialDelivery> = {}): FilaHistorialDelivery => ({
  id:'p1', orden_id:'o1', origen:'compra', fecha:'2026-12-10T12:00:00Z', oc:'OC-01', proveedor:'Ferretería Caroní', repartidor:'Carlos Pérez', repartidor_id:'u1', estado:'en_ruta', en_ruta_en:'2026-12-10T12:00:00Z', entregado_en:null, cancelado_en:null, motivo_cancel:null, almacen_entrega:null, nota_entrega:null, fotos:0, total:0, moneda:'USD', minutos:null, productos:'Tornillos', ...x,
});
describe('Gestión del analista de Delivery', () => {
  it('busca todas las palabras sin distinguir acentos ni mayúsculas', () => {
    expect(buscarHistorialDelivery([fila()], 'CARONI perez tornillo')).toHaveLength(1);
    expect(buscarHistorialDelivery([fila()], 'CARONI cemento')).toHaveLength(0);
  });
  it('mantiene un reloj individual para cada toma y lo detiene al cancelar', () => {
    const ahora=Date.parse('2026-12-11T12:00:00Z');
    expect(tiempoPedidoHistorial(fila(),ahora)).toBe(1440);
    expect(tiempoPedidoHistorial(fila({fecha:'2026-12-10T13:00:00Z'}),ahora)).toBe(1380);
    expect(tiempoPedidoHistorial(fila({estado:'cancelado',cancelado_en:'2026-12-10T12:15:00Z'}),ahora)).toBe(15);
  });
  it('no inventa tiempos cuando falta una fecha de cierre o es inválida', () => {
    expect(tiempoPedidoHistorial(fila({estado:'entregado'}),Date.now())).toBeNull();
    expect(tiempoPedidoHistorial(fila({fecha:'incorrecta'}),Date.now())).toBeNull();
    expect(tiempoPedidoHistorial(fila({estado:'entregado',entregado_en:'2026-12-09T12:00:00Z'}),Date.now())).toBeNull();
  });
  it('separa conductores con el mismo nombre y reúne cambios de nombre del mismo usuario', () => {
    const grupos=conductoresHistorial([fila(),fila({id:'p2',repartidor_id:'u2'}),fila({id:'p3',repartidor:'Carlos P.'})]);
    expect(grupos).toHaveLength(2);
    expect(grupos.find(g=>g.id==='u1')?.pedidos).toHaveLength(2);
  });
  it('el promedio solo considera entregas con tiempo, no pedidos activos ni cancelados', () => {
    const [g]=conductoresHistorial([fila(),fila({id:'p2',estado:'entregado',minutos:20,entregado_en:'2026-12-10T12:20:00Z'}),fila({id:'p3',estado:'cancelado',cancelado_en:'2026-12-10T12:15:00Z'})]);
    expect(g).toMatchObject({entregados:1,enCurso:1,cancelados:1,promedio:20});
  });
});
