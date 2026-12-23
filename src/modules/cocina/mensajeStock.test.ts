import { describe, expect, it } from 'vitest';
import type { Producto } from '@/shared/lib/types';
import { esStockBajo, mensajeStockDiferencia, mensajeStockItem, mensajeStockTotal } from './mensajeStock';

function prod(over: Partial<Producto> = {}): Producto {
  return {
    id: 'p1',
    sku: 'VIV-001',
    nombre: 'ARROZ BLANCO',
    unidad: 'KG',
    stock: 10,
    stock_min: 20,
    precio: 1.5,
    estado: 'activo',
    ...over,
  } as Producto;
}

describe('mensajeStock', () => {
  const ahora = new Date('2026-12-22T15:30:00Z');

  it('detecta stock bajo en el 20% o menos del mínimo', () => {
    expect(esStockBajo(prod({ stock: 4, stock_min: 20 }))).toBe(true);
    expect(esStockBajo(prod({ stock: 5, stock_min: 20 }))).toBe(false);
    expect(esStockBajo(prod({ stock: 0, stock_min: 0 }))).toBe(false);
  });

  it('formatea mensaje individual con formato del módulo y pie de empresa', () => {
    const msg = mensajeStockItem(prod({ stock: 3, stock_min: 20 }), { reportadoPor: 'ANTHONY', ahora });
    expect(msg.split('\n')).toEqual([
      '📦 *EXISTENCIA DE COCINA*',
      '',
      '🧾 *Artículo:* ARROZ BLANCO',
      '🔢 *Código:* VIV-001',
      '📊 *Stock actual:* 3 KG',
      '📉 *Mínimo:* 20 KG',
      '🚨 *Estado:* Bajo mínimo',
      '📅 *Fecha:* 22/12/2026',
      '',
      '🏢 MINERAL GROUP GUAYANA, C.A. · Reportado por ANTHONY',
    ]);
  });

  it('formatea reporte total con formato del módulo y pie de empresa', () => {
    const msg = mensajeStockTotal([
      prod({ id: '1', nombre: 'ARROZ', stock: 12, stock_min: 10 }),
      prod({ id: '2', nombre: 'POLLO', stock: 2, stock_min: 20 }),
      prod({ id: '3', nombre: 'ACEITE', stock: 0, stock_min: 10 }),
    ], { ahora, reportadoPor: 'ANTHONY' });
    expect(msg).toContain('📦 *STOCK ACTUAL DE COCINA*');
    expect(msg).toContain('📅 *Fecha:* 22/12/2026');
    expect(msg).toContain('📊 *Artículos:* 3 · 2 en nivel crítico');
    expect(msg).toContain('🥘 *Existencias:*');
    expect(msg).toContain('🔸 12 KG · ARROZ');
    expect(msg).toContain('🔸 2 KG · POLLO · Bajo mínimo');
    expect(msg).toContain('🔸 0 KG · ACEITE · Sin existencia');
    expect(msg.endsWith('🏢 MINERAL GROUP GUAYANA, C.A. · Reportado por ANTHONY')).toBe(true);
  });

  it('formatea reporte de diferencia con formato del módulo y pie de empresa', () => {
    const msg = mensajeStockDiferencia(prod({ stock: 10, unidad: 'KG' }), {
      cantidadReal: 6,
      nota: 'Se verificó en alacena',
      reportadoPor: 'Carlos Pérez',
      ahora,
    });
    expect(msg.split('\n')).toEqual([
      '🚨 *DIFERENCIA DE STOCK EN COCINA*',
      '',
      '🧾 *Artículo:* ARROZ BLANCO',
      '🔢 *Código:* VIV-001',
      '📊 *Stock en sistema:* 10 KG',
      '🔎 *Existencia real:* 6 KG',
      '📅 *Fecha:* 22/12/2026',
      '',
      '📝 *Observación:* Se verificó en alacena',
      '',
      '🏢 MINERAL GROUP GUAYANA, C.A. · Reportado por Carlos Pérez',
    ]);
  });

  it('incluye el nombre de la cocina seleccionada cuando se indica', () => {
    const msg = mensajeStockItem(prod({ stock: 3, stock_min: 20 }), { cocina: 'LOS PINOS', reportadoPor: 'ANTHONY', ahora });
    expect(msg).toContain('🍽 *Cocina:* LOS PINOS');
    const total = mensajeStockTotal([prod({ stock: 12, stock_min: 10 })], { cocina: 'MATANZAS', ahora });
    expect(total).toContain('🍽 *Cocina:* MATANZAS');
    const dif = mensajeStockDiferencia(prod(), { cocina: 'LOS PINOS', cantidadReal: 4, ahora });
    expect(dif).toContain('🍽 *Cocina:* LOS PINOS');
  });

  it('ningún mensaje usa el selector invisible U+FE0F', () => {
    const m1 = mensajeStockItem(prod({ stock: 0, stock_min: 5 }), { ahora });
    const m2 = mensajeStockTotal([prod({ stock: 0, stock_min: 5 })], { ahora });
    const m3 = mensajeStockDiferencia(prod(), { cantidadReal: 4, nota: 'Prueba', ahora });
    for (const m of [m1, m2, m3]) {
      expect(m).not.toMatch(/\uFE0F/);
      expect(m).toContain('MINERAL GROUP GUAYANA, C.A.');
    }
  });
});
