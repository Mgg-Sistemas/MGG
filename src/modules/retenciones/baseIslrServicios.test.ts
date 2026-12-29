import { describe, expect, it } from 'vitest';
import { baseIslrDeServicios, errorIslrObligatorio } from './baseIslrServicios';

describe('base de ISLR de Compras', () => {
  const producto = { cantidad: 2, precio: 30, es_servicio: false };
  const servicio = { cantidad: 1, precio: 40, es_servicio: true };

  it('excluye productos y conserva la base de servicios', () => {
    expect(baseIslrDeServicios({ tipo: 'producto', items: [producto] }, 60)).toBe(0);
    expect(baseIslrDeServicios({ tipo: 'servicio', items: [servicio] }, 40)).toBe(40);
    expect(baseIslrDeServicios({ tipo: 'servicio', items: [{ cantidad: 1, precio: 40 }] }, 40)).toBe(40);
  });

  it('separa la base de una factura mixta y prorratea el descuento global', () => {
    expect(baseIslrDeServicios({ tipo: 'producto', items: [producto, servicio] }, 100)).toBe(40);
    expect(baseIslrDeServicios({ tipo: 'producto', items: [producto, servicio] }, 90)).toBe(36);
    expect(baseIslrDeServicios({ tipo: 'producto', items: [producto, { ...servicio, comprar: false }] }, 60)).toBe(0);
  });
});

describe('ISLR al enviar a Tesorería', () => {
  const servicio = { tipo: 'servicio' };
  const mixta = { items: [{ es_servicio: true }, { es_servicio: false }] };

  it('exige factura, momento y monto de ISLR en servicios', () => {
    expect(errorIslrObligatorio(servicio, { factura: false })).toMatch(/Factura/);
    expect(errorIslrObligatorio(servicio, { factura: true })).toMatch(/antes o después/);
    expect(errorIslrObligatorio(servicio, { factura: true, momento: 'antes', montoIslr: 0 })).toMatch(/porcentaje o monto/);
  });

  it('acepta una orden mixta con ISLR y una orden de productos sin retención', () => {
    expect(errorIslrObligatorio({ clase: 'servicio', tipo: 'producto' }, { factura: false })).toMatch(/Factura/);
    expect(errorIslrObligatorio(mixta, { factura: true, momento: 'despues', montoIslr: 3 })).toBeNull();
    expect(errorIslrObligatorio({ items: [{ es_servicio: false }] }, { factura: false })).toBeNull();
  });
});
