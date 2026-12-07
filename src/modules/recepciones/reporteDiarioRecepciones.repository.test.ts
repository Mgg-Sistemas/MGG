import { beforeEach, describe, expect, it, vi } from 'vitest';

const mock = vi.hoisted(() => ({
  tablas: new Map<string, { data?: Record<string, unknown>[]; error?: { code?: string; message: string } }[]>(),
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
              return (ok: (r: unknown) => unknown) => {
                const clave = `${tabla}:${campo}`;
                const res = mock.tablas.get(clave)?.shift() ?? mock.tablas.get(tabla)?.shift() ?? { data: [], error: null };
                return Promise.resolve({ data: [], error: null, ...res }).then(ok);
              };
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

import { cargarJornadaRecepciones, rangoJornadaRecepciones } from './reporteDiarioRecepciones.repository';

beforeEach(() => {
  mock.tablas.clear();
  mock.llamadas.length = 0;
});

describe('reporteDiarioRecepciones.repository', () => {
  it('calcula rango de jornada en Caracas y deduplica bitácora contra respaldo operativo', async () => {
    expect(rangoJornadaRecepciones('2026-12-07')).toEqual({
      desde: '2026-12-07T04:00:00.000Z',
      hasta: '2026-12-08T04:00:00.000Z',
    });

    mock.tablas.set('recepcion_grupos', [
      { data: [{ id: 'g1', nombre: 'RECEPCIÓN -EL BURRO - AUTANA', es_general: false, created_at: '2026-11-01T10:00:00Z', updated_at: null, actor: null, actor_name: null }] },
    ]);
    mock.tablas.set('recepcion_actividad_log:created_at', [
      {
        data: [
          {
            id: 'log-1',
            tabla: 'recepciones',
            registro_id: 'rec-1',
            grupo_id: 'g1',
            grupo_nombre: 'RECEPCIÓN -EL BURRO - AUTANA',
            accion: 'creo',
            seccion: 'Recepciones',
            resumen: 'Ítem #1 · 1.431,50 kg · AUTANA',
            detalle: 'Origen manual',
            actor: 'hector@mgg.com',
            actor_name: 'HECTOR',
            created_at: '2026-12-07T14:00:00Z',
          },
        ],
      },
    ]);
    mock.tablas.set('recepciones:created_at', [
      {
        data: [
          {
            id: 'rec-1',
            grupo_id: 'g1',
            item: 1,
            peso_kg: 1431.5,
            procedencia: 'AUTANA',
            actor: 'hector@mgg.com',
            actor_name: 'HECTOR',
            created_at: '2026-12-07T14:00:00Z',
            updated_at: null,
          },
        ],
      },
    ]);

    const datos = await cargarJornadaRecepciones('2026-12-07');
    expect(datos.usandoBitacora).toBe(true);
    expect(datos.eventos).toHaveLength(1);
    expect(datos.eventos[0].detalle).toBe('Origen manual');
  });

  it('opera en modo compatibilidad si recepcion_actividad_log aún no existe en Supabase (42P01)', async () => {
    mock.tablas.set('recepcion_grupos', [
      { data: [{ id: 'g1', nombre: 'RECEPCIÓN LA ESPERANZA', es_general: false, created_at: '2026-11-01T10:00:00Z', updated_at: null, actor: null, actor_name: null }] },
    ]);
    mock.tablas.set('recepcion_actividad_log:created_at', [
      { error: { code: '42P01', message: 'relation "public.recepcion_actividad_log" does not exist' } },
    ]);
    mock.tablas.set('recepcion_resumen_snapshots:created_at', [
      {
        data: [
          {
            id: 'snap-74',
            numero: 5,
            total_kg: 68193.5,
            total_seco: 65769,
            n_centros: 3,
            datos: { numeroRecepcion: 74 },
            actor: 'hector@mgg.com',
            actor_name: 'HECTOR',
            created_at: '2026-12-07T20:38:00Z',
          },
        ],
      },
    ]);

    const datos = await cargarJornadaRecepciones('2026-12-07');
    expect(datos.usandoBitacora).toBe(false);
    expect(datos.eventos).toHaveLength(1);
    expect(datos.eventos[0].accion).toBe('guardo_copia');
    expect(datos.eventos[0].resumen).toContain('Copia N° 5 (Recepción N° 74)');
  });
});
