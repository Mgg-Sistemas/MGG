import { describe, it, expect, vi } from 'vitest';
import type { Orden } from '@/shared/lib/types';

const db = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock('@/shared/lib/supabase', () => ({ supabase: db }));

import { corregirMetodoPago, indicarMetodoPago } from './pedidos.repository';

function ordenMock(extra: Partial<Orden> = {}): Orden {
  return {
    id: 'oc-1',
    codigo: 'OP-2026-0001',
    oc_codigo: 'OC-2026-0289',
    estado: 'cuenta_abierta',
    total: 1409,
    pagada_en: null,
    abonado_total: 0,
    historial: [],
    ...extra,
  } as Orden;
}

describe('pedidos.repository · propagación legible de errores Supabase', () => {
  it('corregirMetodoPago convierte el error plano de PostgREST en Error con mensaje, detalle y código', async () => {
    const pgError = {
      message: 'La OC debe contener al menos un producto cotizado con precio mayor que cero.',
      details: 'trg_compras_excluir_no_cotizados',
      hint: 'Revisá los precios unitarios en USD.',
      code: '23514',
    };
    const single = vi.fn().mockResolvedValue({ data: null, error: pgError });
    db.from.mockReturnValue({
      update: () => ({ eq: () => ({ select: () => ({ single }) }) }),
    });

    await expect(
      corregirMetodoPago(
        ordenMock(),
        [{ metodo: 'binance_usdt', moneda: 'USDT', monto: 0, datos: { correo: 'correo@ejemplo.com' } }],
        'usuario@mgg.test',
      ),
    ).rejects.toThrow(
      'La OC debe contener al menos un producto cotizado con precio mayor que cero. · trg_compras_excluir_no_cotizados · Revisá los precios unitarios en USD. [23514]',
    );
  });

  it('indicarMetodoPago convierte el error plano de PostgREST en Error legible', async () => {
    const pgError = {
      message: 'permission denied for table ordenes',
      details: null,
      hint: null,
      code: '42501',
    };
    const single = vi.fn().mockResolvedValue({ data: null, error: pgError });
    db.from.mockReturnValue({
      update: () => ({ eq: () => ({ select: () => ({ single }) }) }),
    });

    await expect(
      indicarMetodoPago(
        ordenMock({ estado: 'confirmada_metodo' }),
        [{ metodo: 'transferencia', moneda: 'Bs', monto: 0, datos: { banco: '0102' } }],
        'usuario@mgg.test',
      ),
    ).rejects.toThrow('permission denied for table ordenes [42501]');
  });
});
