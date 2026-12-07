import { describe, expect, it } from 'vitest';
import type { CajaMovimiento, RecepcionAcopio } from '@/shared/lib/types';
import {
  actividadPorCentroAcopio,
  armarReporteDiarioAcopioMgg,
  armarResumenPreliminarWhatsapp,
  type DatosCentroAcopioDiario,
} from './reporteDiarioAcopio';

const makeMov = (over: Partial<CajaMovimiento> = {}): CajaMovimiento => ({
  id: 'm1',
  fecha: '2026-11-30',
  descripcion: 'Compra casiterita',
  usd_entregado: 0,
  kg_cerrados: 100,
  facturados: 1500,
  gastos: 0,
  nominas: 0,
  traslado: 0,
  compra_material: 0,
  kg_recibidos: 0,
  clasif_grupo: 'contratos',
  clasif_valor: 'Mineral',
  orden: 1,
  actor_name: 'Carlos Gómez',
  created_at: '2026-11-30T15:00:00-04:00',
  ...over,
});

const makeRec = (over: Partial<RecepcionAcopio> = {}): RecepcionAcopio => ({
  id: 'r1',
  numero: 'REC-2026-0010',
  fecha: '2026-11-30',
  centro_acopio: 'LA ESPERANZA',
  estado: 'cerrada',
  mov_cantidad: 320,
  actor_name: 'María Pérez',
  created_at: '2026-11-30T14:00:00-04:00',
  ...over,
});

describe('reporteDiarioAcopio (MGG multi-centro)', () => {
  const centros: DatosCentroAcopioDiario[] = [
    {
      centro: 'LA ESPERANZA',
      label: 'La Esperanza',
      movimientosCaja: [
        makeMov(),
        makeMov({ id: 'm2', fecha: '2026-11-29', created_at: '2026-11-29T10:00:00-04:00' }),
      ],
      recepciones: [makeRec()],
      saldosActuales: { saldoUsd: 2400, saldoKg: 820, tasa: 15.5 },
    },
    {
      centro: 'LOS PIJIGUAOS',
      label: 'Los Pijiguaos',
      movimientosCaja: [
        makeMov({ id: 'm3', usd_entregado: 1000, kg_cerrados: 0, facturados: 0, clasif_grupo: 'movimientos_caja', clasif_valor: 'Remesa', actor_name: 'Ana Ruiz' }),
      ],
      recepciones: [],
      saldosActuales: { saldoUsd: 1100, saldoKg: 400, tasa: 14 },
    },
    {
      centro: 'GLOBAL MINERAL TIN',
      label: 'Global Mineral TIN',
      movimientosCaja: [],
      recepciones: [],
      saldosActuales: { saldoUsd: 500, saldoKg: 100, tasa: 12 },
    },
  ];

  it('consolida múltiples centros activos, resume los inactivos y muestra saldos vigentes', () => {
    const act = actividadPorCentroAcopio('2026-11-30', centros);
    expect(act.find((a) => a.centro === 'LA ESPERANZA')?.totalActividad).toBe(2);
    expect(act.find((a) => a.centro === 'LOS PIJIGUAOS')?.totalActividad).toBe(1);
    expect(act.find((a) => a.centro === 'GLOBAL MINERAL TIN')?.totalActividad).toBe(0);

    const rep = armarReporteDiarioAcopioMgg({
      fechaVe: '2026-11-30',
      centros,
      centrosSeleccionados: new Set(['LA ESPERANZA', 'LOS PIJIGUAOS', 'GLOBAL MINERAL TIN']),
    });

    expect(rep.hayActividadHoy).toBe(true);
    expect(rep.movimientosHoy).toBe(2);
    expect(rep.recepcionesHoy).toBe(1);
    expect(rep.texto).toContain('Alcance: *Todos · 3 centros*');
    expect(rep.texto).toContain('Resumen consolidado del día');
    expect(rep.texto).toContain('🏭 *LA ESPERANZA*');
    expect(rep.texto).toContain('🏭 *LOS PIJIGUAOS*');
    expect(rep.texto).not.toContain('🏭 *GLOBAL MINERAL TIN*');
    expect(rep.texto).toContain('Sin cargas registradas hoy: *1 centro*');
    expect(rep.texto).toContain('Saldos vigentes por centro');
    expect(rep.texto).not.toContain('•');
  });

  it('cuando se selecciona 1 solo centro usa formato directo sin duplicar resumen', () => {
    const rep = armarReporteDiarioAcopioMgg({
      fechaVe: '2026-11-30',
      centros,
      centrosSeleccionados: new Set(['LA ESPERANZA']),
    });
    expect(rep.texto).toContain('🏭 Centro: *LA ESPERANZA*');
    expect(rep.texto).not.toContain('Resumen consolidado');
    expect(rep.texto).toContain('📋 *Detalle de los movimientos*\n\n▪ Compra casiterita');
    expect(rep.texto).toContain('REC-2026-0010');
    expect(rep.texto).toContain('320,00 kg');
    expect(rep.texto).toContain('$ 2.400,00');
  });

  it('arma el resumen preliminar de centros para navegar dentro del mismo modal', () => {
    const txt = armarResumenPreliminarWhatsapp({
      titulo: 'REPORTE PRELIMINAR DE CENTROS DE ACOPIOS',
      fecha: '2026-11-30',
      sectores: [
        {
          nombre: 'SECTOR LA ESPERANZA',
          centros: [{ centro: 'C1', kg_cobrar: 50, kg_disponible: 200 }],
          resguardos_gt: 0,
          precio_prom: 15,
          saldo_usd: 1200,
        },
      ],
      totales: { kg_cobrar: 50, kg_disponible: 200, kg_acopiado_mgg: 200, kg_resguardos_gt: 0, saldo_usd: 1200 },
    });
    expect(txt).toContain('REPORTE PRELIMINAR DE CENTROS DE ACOPIOS');
    expect(txt).toContain('SECTOR LA ESPERANZA');
    expect(txt).toContain('200 Kg');
  });
});

it('muestra los movimientos con el nombre del aliado de la caja seleccionada', () => {
  const aliado = (id: string, descripcion: string) => ({
    id, aliado_id: id, descripcion, fecha: '2026-11-30', created_at: '2026-12-01T12:00:00-04:00',
    tipo: 'abono' as const, orden: 1, usd_entregado: 0, kg_cerrados: 0,
    precio_usd_kg: 0, kg_recibidos: 15, gastos: 0, reflejo_casiterita: false,
  });
  const centros = [
    { centro: 'LA ESPERANZA', movimientosCaja: [], recepciones: [], saldosActuales: { saldoUsd: 0, saldoKg: 0, tasa: 0 },
      nombresAliados: new Map([['a', 'JUAN BODEGA']]), movimientosAliados: [
        { ...aliado('a', 'Abono de cierre'), kg_recibidos: 240.6 },
        { ...aliado('a', 'Cierre casiterita'), id: 'a-cierre', usd_entregado: 7500, kg_cerrados: 500, kg_recibidos: 0 },
      ] },
    { centro: 'LOS PIJIGUAOS', movimientosCaja: [], recepciones: [], saldosActuales: { saldoUsd: 0, saldoKg: 0, tasa: 0 },
      nombresAliados: new Map([['b', 'OTRO ALIADO']]), movimientosAliados: [aliado('b', 'Otra entrada')] },
  ];
  const reporte = armarReporteDiarioAcopioMgg({ fechaVe: '2026-11-30', centros,
    centrosSeleccionados: new Set(['LA ESPERANZA']) });
  expect(reporte.aliadosHoy).toBe(2);
  expect(reporte.texto).toContain('JUAN BODEGA');
  expect(reporte.texto).toContain('Abono de cierre');
  expect(reporte.texto).toContain('\n\n▪ Abono de cierre\n  📦 Recibidos por MGG *240,60 kg*\n\n▪ Cierre casiterita\n  💵 Entregado *$ 7.500,00*\n  ⚖ Cerrados *500,00 kg*');
  expect(reporte.texto).not.toContain('OTRO ALIADO');
});
