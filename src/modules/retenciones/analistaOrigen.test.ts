import { describe, expect, it } from 'vitest';
import { resolverAnalistaOrigen } from './analistaOrigen';
import type { PersonasMap } from '@/shared/lib/personas';
import type { Orden } from '@/shared/lib/types';

function mockOrden(over: Partial<Orden> = {}): Orden {
  return {
    id: 'oc-1',
    codigo: 'ORD-001',
    oc_codigo: 'OC-2026-001',
    proveedor_id: 'prov-1',
    solicitante_email: 'comprasanalista9@gmail.com',
    items: [],
    historial: [],
    total: 100,
    total_moneda: 'USD',
    estado: 'recibida',
    created_at: '2026-12-01T10:00:00Z',
    ...over,
  };
}

describe('resolverAnalistaOrigen (MGG)', () => {
  it('resuelve OC desde el mapa de usuarios sin mostrar correo', () => {
    const mapa = Object.assign(new Map([['analista.prueba@empresa.com', 'CARLOS RIVAS']]), {
      historial: [],
    }) as PersonasMap;

    const nombre = resolverAnalistaOrigen(
      {
        docKind: 'oc',
        ordenItem: {
          orden: mockOrden({
            clase: 'servicio',
            oc_creada_por: 'analista.prueba@empresa.com',
            oc_creada_en: '2026-12-02T10:00:00Z',
          }),
          proveedorNombre: 'Ferremax',
        },
      },
      mapa,
    );

    expect(nombre).toBe('CARLOS RIVAS');
    expect(nombre).not.toContain('@');
  });

  it('en OC de productos usa solicitante_persona cuando es distinto de ci_solicitante', () => {
    const nombre = resolverAnalistaOrigen({
      docKind: 'oc',
      ordenItem: {
        orden: mockOrden({
          clase: 'producto',
          ci_solicitante: 'PEDRO PEREZ',
          solicitante_persona: 'NAZARET SALAZAR',
        }),
        proveedorNombre: 'Ferremax',
      },
    });

    expect(nombre).toBe('NAZARET SALAZAR');
  });

  it('en OC de servicios ignora solicitante_persona y respeta historial de nombres', () => {
    const mapa = Object.assign(new Map([['analista.renombrado@empresa.com', 'NOMBRE ACTUAL']]), {
      historial: [
        {
          email: 'analista.renombrado@empresa.com',
          nombre_anterior: 'ANA MORALES',
          nombre_nuevo: 'NOMBRE ACTUAL',
          created_at: '2026-12-10T00:00:00Z',
        },
      ],
    }) as PersonasMap;

    const nombre = resolverAnalistaOrigen(
      {
        docKind: 'oc',
        ordenItem: {
          orden: mockOrden({
            clase: 'servicio',
            solicitante_persona: 'QUIEN PIDIO EL SERVICIO',
            oc_creada_por: 'analista.renombrado@empresa.com',
            oc_creada_en: '2026-12-05T10:00:00Z',
          }),
          proveedorNombre: 'Taller',
        },
      },
      mapa,
    );

    expect(nombre).toBe('ANA MORALES');
  });

  it('resuelve compra directa y servicio directo desde actorNombre o actor (correo)', () => {
    expect(
      resolverAnalistaOrigen({
        docKind: 'compra_directa',
        analistaRaw: 'comprasanalista9@gmail.com',
      }),
    ).toBe('KELVIN PEÑA');

    expect(
      resolverAnalistaOrigen({
        docKind: 'servicio_directo',
        analistaRaw: 'Maria Lopez',
      }),
    ).toBe('MARIA LOPEZ');
  });

  it('nunca retorna el texto genérico «Analista de Compras» ni un correo', () => {
    const mapa = Object.assign(new Map<string, string>(), { historial: [] }) as PersonasMap;
    const vacio = resolverAnalistaOrigen(
      {
        docKind: 'oc',
        ordenItem: {
          orden: mockOrden({
            clase: 'servicio',
            solicitante_email: '',
            solicitante_persona: null,
            oc_creada_por: null,
            aprobada_por: null,
          }),
          proveedorNombre: 'Sin datos',
        },
      },
      mapa,
    );

    expect(vacio).toBe('');
    expect(vacio).not.toBe('Analista de Compras');
    expect(vacio).not.toContain('@');
  });
});
