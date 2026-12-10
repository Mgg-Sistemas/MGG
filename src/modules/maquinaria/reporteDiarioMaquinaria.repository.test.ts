import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PAGINA_SUPABASE } from '@/shared/lib/todasLasFilas';

const mock = vi.hoisted(() => ({
  paginas: new Map<string, { data?: Record<string, unknown>[]; error?: { message: string } }[]>(),
  llamadas: [] as { tabla: string; metodo: string; args: unknown[] }[],
}));

vi.mock('@/shared/lib/supabase', () => ({
  supabase: {
    from: (tabla: string) => {
      let campo = '';
      const q: Record<string, unknown> = new Proxy(
        {},
        {
          get: (_t, prop) => {
            if (prop === 'then') {
              return (ok: (r: unknown) => unknown) =>
                Promise.resolve({ data: [], error: null, ...mock.paginas.get(`${tabla}:${campo}`)?.shift() }).then(ok);
            }
            return (...args: unknown[]) => {
              if (prop === 'gte') campo = String(args[0]);
              mock.llamadas.push({ tabla, metodo: String(prop), args });
              return q;
            };
          },
        },
      );
      return q;
    },
  },
}));

import { cargarJornadaMaquinaria, rangoJornadaMaquinaria } from './reporteDiarioMaquinaria.repository';

beforeEach(() => {
  mock.paginas.clear();
  mock.llamadas.length = 0;
});

describe('lectura completa de la jornada de Maquinaria', () => {
  it('consulta desde medianoche de Caracas hasta el siguiente día, con límite superior exclusivo', async () => {
    expect(rangoJornadaMaquinaria('2026-12-04')).toEqual({
      desde: '2026-12-04T04:00:00.000Z',
      hasta: '2026-12-05T04:00:00.000Z',
    });
    expect(() => rangoJornadaMaquinaria('2026-02-31')).toThrow();
    await cargarJornadaMaquinaria('2026-12-04');
    expect(mock.llamadas.filter((l) => l.metodo === 'gte')).toHaveLength(11);
    expect(mock.llamadas.filter((l) => l.metodo === 'lt').every((l) => l.args[1] === '2026-12-05T04:00:00.000Z')).toBe(true);
    expect(mock.llamadas.some((l) => l.tabla === 'maquinaria_lecturas_unificadas')).toBe(false);
  });

  it('pagina más de una página de Supabase y unifica la misma orden devuelta por creación, cierre y actualización', async () => {
    mock.paginas.set('maquinaria_equipos:', [
      { data: Array.from({ length: PAGINA_SUPABASE }, (_, i) => ({ id: `eq-${i}` })) },
      { data: [{ id: `eq-${PAGINA_SUPABASE}` }] },
    ]);
    for (const campo of ['created_at', 'cerrada_at', 'updated_at']) {
      mock.paginas.set(`maquinaria_ordenes_servicio:${campo}`, [{ data: [{ id: 'os-prueba' }] }]);
    }
    const datos = await cargarJornadaMaquinaria('2026-12-04');
    expect(datos.equipos).toHaveLength(PAGINA_SUPABASE + 1);
    expect(datos.ordenes).toHaveLength(1);
    expect(mock.llamadas).toContainEqual({
      tabla: 'maquinaria_equipos',
      metodo: 'range',
      args: [PAGINA_SUPABASE, PAGINA_SUPABASE * 2 - 1],
    });
  });

  it('rechaza la jornada completa ante un error de permisos o red para no compartir un reporte parcial', async () => {
    mock.paginas.set('maquinaria_lavados:created_at', [{ error: { message: 'Sin permiso de lectura' } }]);
    await expect(cargarJornadaMaquinaria('2026-12-04')).rejects.toThrow(/lavados/);
  });

  it('unifica documentos cargados y actualizados sin consultar nombres ni archivos', async () => {
    const documento = { id: 'doc-1', equipo_id: 'eq-1', created_at: '2026-12-04T10:00:00Z', updated_at: '2026-12-04T11:00:00Z' };
    for (const campo of ['created_at', 'updated_at']) {
      mock.paginas.set(`maquinaria_documentos:${campo}`, [{ data: [documento] }]);
    }
    const datos = await cargarJornadaMaquinaria('2026-12-04');
    expect(datos.documentos).toEqual([documento]);
    const consultas = mock.llamadas.filter((l) => l.tabla === 'maquinaria_documentos' && l.metodo === 'select');
    expect(consultas).toHaveLength(2);
    expect(consultas.every((l) => l.args[0] === 'id,equipo_id,created_at,updated_at')).toBe(true);
  });

  it('avisa cuando no puede leer documentación en lugar de informar cero movimientos', async () => {
    mock.paginas.set('maquinaria_documentos:updated_at', [{ error: { message: 'Error de conexión' } }]);
    await expect(cargarJornadaMaquinaria('2026-12-04')).rejects.toThrow(/documentos actualizados/);
  });
});
