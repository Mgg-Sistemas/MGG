import { describe, expect, it } from 'vitest';
import { ITEMS_POR_PAGINA_INVENTARIO, paginarLista } from './paginacionLista';

describe('paginarLista (paginación de inventario de 15 en 15)', () => {
  const items = Array.from({ length: 35 }, (_, i) => `ITEM-${i + 1}`);

  it('usa 15 ítems por página por defecto', () => {
    expect(ITEMS_POR_PAGINA_INVENTARIO).toBe(15);
    const p1 = paginarLista(items, 1);
    expect(p1.items).toHaveLength(15);
    expect(p1.items[0]).toBe('ITEM-1');
    expect(p1.items[14]).toBe('ITEM-15');
    expect(p1.pagina).toBe(1);
    expect(p1.totalPaginas).toBe(3);
    expect(p1.desde).toBe(1);
    expect(p1.hasta).toBe(15);
    expect(p1.hayAnterior).toBe(false);
    expect(p1.haySiguiente).toBe(true);
  });

  it('pagina el medio y el último bloque correctamente', () => {
    const p2 = paginarLista(items, 2);
    expect(p2.items).toHaveLength(15);
    expect(p2.desde).toBe(16);
    expect(p2.hasta).toBe(30);
    expect(p2.hayAnterior).toBe(true);
    expect(p2.haySiguiente).toBe(true);

    const p3 = paginarLista(items, 3);
    expect(p3.items).toHaveLength(5);
    expect(p3.items[0]).toBe('ITEM-31');
    expect(p3.desde).toBe(31);
    expect(p3.hasta).toBe(35);
    expect(p3.hayAnterior).toBe(true);
    expect(p3.haySiguiente).toBe(false);
  });

  it('ajusta páginas fuera de rango y listas vacías', () => {
    expect(paginarLista(items, 99).pagina).toBe(3);
    expect(paginarLista(items, 0).pagina).toBe(1);
    const vacia = paginarLista([], 2);
    expect(vacia.items).toEqual([]);
    expect(vacia.pagina).toBe(1);
    expect(vacia.totalPaginas).toBe(1);
    expect(vacia.totalItems).toBe(0);
    expect(vacia.desde).toBe(0);
    expect(vacia.hasta).toBe(0);
  });
});
