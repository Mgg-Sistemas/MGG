import { expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock('@/shared/lib/supabase', () => ({ supabase: db }));

import { actualizarOc } from './pedidos.repository';

it.each([
  ['producto', 'ci_solicitante', 'solicitante_persona'],
  ['servicio', 'solicitante_persona', 'ci_solicitante'],
])('una OC de %s conserva los datos ajenos a la edición y guarda al solicitante en su campo', async (clase, campo, otro) => {
  const items = [{ sku: 'PRUEBA', nombre: 'PRUEBA', cantidad: 1, precio: 20 }];
  const orden = { id: 'oc', clase, estado: 'oc_creada', items, total: 20,
    notas: 'Anterior', [campo]: 'SOLICITANTE ORIGINAL', [otro]: 'DATO DISTINTO', historial: [] } as unknown as Parameters<typeof actualizarOc>[0];
  const single = { single: async () => ({ data: orden }) };
  const selectChain = { select: () => single };
  const update = vi.fn((_patch: Record<string, unknown>) => ({
    eq: () => ({ eq: () => selectChain, ...selectChain }),
  }));
  db.from.mockReturnValue({ update });
  await actualizarOc(orden, { items: orden.items, notas: 'Nota nueva' }, 'analista@example.test');
  expect(update.mock.calls[0]?.[0]).not.toHaveProperty(campo);
  expect(update.mock.calls[0]?.[0]).not.toHaveProperty(otro);
  await actualizarOc(orden, { items: orden.items, notas: 'Anterior', personaSolicitante: 'SOLICITANTE CORREGIDO' }, 'analista@example.test');
  expect(update.mock.calls[1]?.[0]).toHaveProperty(campo, 'SOLICITANTE CORREGIDO');
  expect(update.mock.calls[1]?.[0]).not.toHaveProperty(otro);
});
