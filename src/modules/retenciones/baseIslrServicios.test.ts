import { describe, expect, it } from 'vitest';
import { baseIslrDeServicios } from './baseIslrServicios';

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
