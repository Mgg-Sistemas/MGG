import { describe, expect, it } from 'vitest';
import { nombreVisible } from '@/shared/lib/directorioUsuarios';
import {
  actividadPorCentroRecepcion,
  armarReporteDiarioRecepciones,
  CLAVE_GENERAL_RECEPCION,
  type DatosJornadaRecepciones,
  type EventoActividadRecepcion,
} from './reporteDiarioRecepciones';

const datosBase = (): DatosJornadaRecepciones => ({
  grupos: [
    { id: 'g-gen', nombre: 'RECEPCIÓN GENERAL', esGeneral: true },
    { id: 'g-autana', nombre: 'RECEPCIÓN -EL BURRO - AUTANA', esGeneral: false },
    { id: 'g-navil', nombre: 'RECEPCIÓN -EL BURRO - NAVIL', esGeneral: false },
    { id: 'g-esp', nombre: 'RECEPCIÓN LA ESPERANZA', esGeneral: false },
  ],
  eventos: [],
  usandoBitacora: true,
});

const ev = (over: Partial<EventoActividadRecepcion>): EventoActividadRecepcion => ({
  id: 'e-1',
  tabla: 'recepciones',
  registroId: 'rec-1',
  grupoId: 'g-autana',
  grupoNombre: 'RECEPCIÓN -EL BURRO - AUTANA',
  accion: 'creo',
  seccion: 'Recepciones',
  resumen: 'Ítem #1 · 1.250,00 kg · AUTANA',
  detalle: null,
  actor: 'hector@mgg.com',
  actorName: 'HECTOR',
  instante: '2026-12-07T14:30:00-04:00',
  ...over,
});

describe('reporteDiarioRecepciones (WhatsApp)', () => {
  it('detalla puntualmente creó, modificó, eliminó, cerró y guardó copia, y marca No hubo actividad en los centros inactivos', () => {
    const datos = datosBase();
    const dir = new Map([['hector@mgg.com', 'HECTOR PÉREZ']]);
    datos.eventos = [
      ev({ id: 'e1', accion: 'creo', instante: '2026-12-07T10:15:00-04:00' }),
      ev({
        id: 'e2',
        tabla: 'recepcion_pesajes',
        accion: 'modifico',
        seccion: 'Pesajes',
        resumen: 'Pesaje Ítem #1 · Seco 47.887,00 kg',
        detalle: 'Neto seco: 47.800,00 kg → 47.887,00 kg',
        instante: '2026-12-07T11:20:00-04:00',
      }),
      ev({
        id: 'e3',
        grupoId: 'g-navil',
        grupoNombre: 'RECEPCIÓN -EL BURRO - NAVIL',
        accion: 'elimino',
        seccion: 'Recepciones',
        resumen: 'Ítem #2 · 500,00 kg · NAVIL',
        instante: '2026-12-07T13:05:00-04:00',
      }),
      ev({
        id: 'e4',
        tabla: 'recepcion_cierres',
        accion: 'cerro',
        seccion: 'Cierres',
        resumen: 'Recepción N° 74 · Neto seco 47.887,00 kg',
        instante: '2026-12-07T16:38:00-04:00',
      }),
      ev({
        id: 'e5',
        tabla: 'recepcion_resumen_snapshots',
        grupoId: null,
        grupoNombre: 'RECEPCIÓN GENERAL',
        accion: 'guardo_copia',
        seccion: 'Recepciones guardadas',
        resumen: 'Copia N° 5 (Recepción N° 74) · 68.193,50 kg · 3 centros',
        instante: '2026-12-07T16:40:00-04:00',
      }),
      // Otro día VE: no debe entrar en 2026-12-07
      ev({
        id: 'e-otro-dia',
        instante: '2026-12-08T04:10:00Z',
      }),
    ];

    const act = actividadPorCentroRecepcion(datos, '2026-12-07');
    expect(act.find((a) => a.clave === 'g-autana')?.eventosHoy).toBe(3);
    expect(act.find((a) => a.clave === 'g-navil')?.eventosHoy).toBe(1);
    expect(act.find((a) => a.clave === CLAVE_GENERAL_RECEPCION)?.eventosHoy).toBe(1);
    expect(act.find((a) => a.clave === 'g-esp')?.eventosHoy).toBe(0);

    const rep = armarReporteDiarioRecepciones({
      fechaVe: '2026-12-07',
      datos,
      resolverActor: (guardado, correo) => nombreVisible(guardado, correo, dir),
    });

    expect(rep.totalEventos).toBe(5);
    expect(rep.centrosConActividad).toBe(3);
    expect(rep.centrosSinActividad).toBe(1);
    expect(rep.texto).toContain('📲 *REPORTE DEL DÍA · RECEPCIONES DE CASITERITA*');
    expect(rep.texto).toContain('➕ Creó: *1*');
    expect(rep.texto).toContain('✏ Modificó: *1*');
    expect(rep.texto).toContain('🗑 Eliminó: *1*');
    expect(rep.texto).toContain('🔒 Cerró: *1*');
    expect(rep.texto).toContain('💾 Guardó copia: *1*');
    expect(rep.texto).toContain('➕ *Creó* · Recepciones: Ítem #1 · 1.250,00 kg · AUTANA');
    expect(rep.texto).toContain('✏ *Modificó* · Pesajes: Pesaje Ítem #1 · Seco 47.887,00 kg');
    expect(rep.texto).toContain('📝 Neto seco: 47.800,00 kg → 47.887,00 kg');
    expect(rep.texto).toContain('🗑 *Eliminó* · Recepciones: Ítem #2 · 500,00 kg · NAVIL');
    expect(rep.texto).toContain('▫ *RECEPCIÓN LA ESPERANZA*: No hubo actividad');
    expect(rep.texto).toContain('HECTOR PÉREZ (5)');
    expect(rep.texto).not.toContain('hector@mgg.com');
    expect(rep.texto).not.toContain('•');
  });

  it('informa explícitamente cuando no hubo actividad en toda la jornada y respeta el huso de Caracas (-04:00)', () => {
    const datos = datosBase();
    datos.eventos = [
      // 2026-12-07T23:45:00-04:00 = 2026-12-08T03:45:00Z -> sigue siendo 07/12 en Venezuela
      ev({ id: 'tarde-ve', instante: '2026-12-08T03:45:00Z' }),
    ];

    const sinActividad = armarReporteDiarioRecepciones({
      fechaVe: '2026-12-08',
      datos,
    });
    expect(sinActividad.totalEventos).toBe(0);
    expect(sinActividad.texto).toContain('No hubo actividad registrada');
    expect(sinActividad.texto).toContain('RECEPCIÓN LA ESPERANZA*: No hubo actividad');

    const enCaracas = armarReporteDiarioRecepciones({
      fechaVe: '2026-12-07',
      datos,
    });
    expect(enCaracas.totalEventos).toBe(1);
    expect(enCaracas.texto).toContain('➕ *Creó* · Recepciones');
  });

  it('filtra por tipo de acción y centros seleccionados', () => {
    const datos = datosBase();
    datos.eventos = [
      ev({ id: 'e1', accion: 'creo' }),
      ev({ id: 'e2', accion: 'reabrio', seccion: 'Reaperturas', resumen: 'Recepción N° 74', detalle: 'Motivo: ajuste de pesaje' }),
    ];
    const soloReabrir = armarReporteDiarioRecepciones({
      fechaVe: '2026-12-07',
      datos,
      centrosSeleccionados: new Set(['g-autana']),
      accionesSeleccionadas: new Set(['reabrio']),
    });
    expect(soloReabrir.totalEventos).toBe(1);
    expect(soloReabrir.texto).toContain('🔓 *Reabrió* · Reaperturas: Recepción N° 74');
    expect(soloReabrir.texto).toContain('Motivo: ajuste de pesaje');
    expect(soloReabrir.texto).not.toContain('➕ *Creó*');
  });
});
