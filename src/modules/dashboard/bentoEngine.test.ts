import { describe, it, expect } from 'vitest';
import {
  adaptarAnchoContenedor,
  makePreset,
  nivelEfectivo,
  packGrid2D,
  sanitizeLayout,
  sanitizeSize,
  widgetPermitido,
  type CanFn,
} from './bentoEngine';
import { DASHBOARD_WIDGETS } from './dashboard.widgets';
import type { ModuleKey } from '@/modules/usuarios/permisos.repository';

const ALL_KEYS: ModuleKey[] = [
  'pedidos', 'solicitud_pedido', 'inventario', 'produccion', 'tesoreria',
  'retenciones', 'combustible', 'administracion', 'acopio', 'recepciones',
  'maquinaria', 'delivery', 'cocina',
];

function makeCan(perms: Partial<Record<ModuleKey, 'lectura' | 'escritura' | 'full'>>): CanFn {
  return (mod, level = 'lectura') => {
    const p = perms[mod];
    if (!p) return false;
    if (p === 'full') return true;
    if (p === 'escritura') return level === 'lectura' || level === 'escritura';
    return level === 'lectura';
  };
}

describe('Dashboard Bento Engine (RBAC + 2D)', () => {
  it('calcula nivelEfectivo correctamente sin depender de nombres de rol', () => {
    const can = makeCan({ inventario: 'lectura', pedidos: 'escritura', tesoreria: 'full' });
    expect(nivelEfectivo(can, 'produccion')).toBe('none');
    expect(nivelEfectivo(can, 'inventario')).toBe('lectura');
    expect(nivelEfectivo(can, 'pedidos')).toBe('escritura');
    expect(nivelEfectivo(can, 'tesoreria')).toBe('full');
  });

  it('oculta widgets de inventario y producción cuando el usuario no tiene permiso', () => {
    const can = makeCan({ acopio: 'escritura', recepciones: 'lectura' });
    const permitidos = DASHBOARD_WIDGETS.filter((w) => widgetPermitido(w, can, ALL_KEYS));
    const ids = permitidos.map((w) => w.id);
    expect(ids).toContain('kpi.acopio');
    expect(ids).toContain('kpi.recepciones');
    expect(ids).not.toContain('kpi.inventario');
    expect(ids).not.toContain('chart.inventario');
    expect(ids).not.toContain('kpi.produccion');
  });

  it('makePreset adapta anchos según los permisos efectivos (sin filas huérfanas)', () => {
    const canLab = makeCan({ acopio: 'full', recepciones: 'escritura' });
    const allowedIds = new Set(DASHBOARD_WIDGETS.filter((w) => widgetPermitido(w, canLab, ALL_KEYS)).map((w) => w.id));
    const layout = makePreset('bento', DASHBOARD_WIDGETS, allowedIds);
    expect(layout.sizes['kpi.acopio'].w + layout.sizes['kpi.recepciones'].w).toBe(12);
  });

  it('packGrid2D permite crecimiento vertical real (2x) con tarjetas 1x apiladas a la derecha', () => {
    const wA = DASHBOARD_WIDGETS.find((w) => w.id === 'act.cola')!;
    const wB = DASHBOARD_WIDGETS.find((w) => w.id === 'kpi.sp')!;
    const wC = DASHBOARD_WIDGETS.find((w) => w.id === 'kpi.produccion')!;
    const { placed } = packGrid2D(
      [wA, wB, wC],
      {
        [wA.id]: { w: 6, h: 2, align: 'left' },
        [wB.id]: { w: 6, h: 1, align: 'left' },
        [wC.id]: { w: 6, h: 1, align: 'left' },
      },
      1400,
    );
    const pA = placed.find((p) => p.widget.id === wA.id)!;
    const pB = placed.find((p) => p.widget.id === wB.id)!;
    const pC = placed.find((p) => p.widget.id === wC.id)!;
    expect(pA.row).toBe(0);
    expect(pA.col).toBe(0);
    expect(pB.row).toBe(0);
    expect(pB.col).toBe(6);
    expect(pC.row).toBe(1);
    expect(pC.col).toBe(6);
  });

  it('adapta 1/4 a 1/2 cuando el contenedor es estrecho (laptop 1366px con sidebar abierta)', () => {
    expect(adaptarAnchoContenedor(3, 1400)).toBe(3);
    expect(adaptarAnchoContenedor(3, 1020)).toBe(6);
    expect(adaptarAnchoContenedor(4, 1020)).toBe(6);
    expect(adaptarAnchoContenedor(3, 600)).toBe(12);
  });

  it('detecta huecos libres con vecino izquierdo y superior para expandir ↔ / ↕', () => {
    const wA = DASHBOARD_WIDGETS.find((w) => w.id === 'kpi.compras')!;
    const wB = DASHBOARD_WIDGETS.find((w) => w.id === 'kpi.inventario')!;
    const { gaps } = packGrid2D(
      [wA, wB],
      {
        [wA.id]: { w: 6, h: 1, align: 'left' },
        [wB.id]: { w: 3, h: 1, align: 'left' },
      },
      1400,
    );
    expect(gaps).toHaveLength(1);
    expect(gaps[0].span).toBe(3);
    expect(gaps[0].col).toBe(9);
    expect(gaps[0].leftId).toBe(wB.id);
  });

  it('sanitizeSize y sanitizeLayout limpian valores corruptos', () => {
    const fallback = makePreset('bento', DASHBOARD_WIDGETS, new Set(['kpi.compras']));
    expect(sanitizeSize({ w: 7 as never, h: 9 as never, align: 'invalid' as never }, { w: 6, h: 1, align: 'left' }))
      .toEqual({ w: 6, h: 1, align: 'left' });
    const limpio = sanitizeLayout({ presetId: 'roto', density: 'ultra', orden: ['inexistente'], sizes: {} }, DASHBOARD_WIDGETS, fallback);
    expect(limpio.presetId).toBe('custom');
    expect(limpio.density).toBe('comfy');
    expect(limpio.orden).toContain('kpi.compras');
  });

  it('sobrevive cuando un módulo desaparece o aparece uno nuevo sin perder preferencias', () => {
    const fallback = makePreset('bento', DASHBOARD_WIDGETS, new Set(['kpi.compras', 'kpi.inventario']));
    const guardado = {
      presetId: 'custom' as const,
      orden: ['kpi.modulo_eliminado', 'kpi.inventario'],
      ocultos: ['kpi.modulo_eliminado'],
      principalId: 'kpi.modulo_eliminado',
      density: 'compact' as const,
      sizes: { 'kpi.inventario': { w: 6 as const, h: 2 as const, align: 'left' as const } },
      mobile: { maxKpis: 2 as const, kpiLayout: 'list' as const, showHero: true, showTasks: false, showRecords: true },
    };
    const res = sanitizeLayout(guardado, DASHBOARD_WIDGETS, fallback);
    expect(res.orden).not.toContain('kpi.modulo_eliminado');
    expect(res.ocultos).not.toContain('kpi.modulo_eliminado');
    expect(res.orden[0]).toBe('kpi.inventario');
    // Un widget "nuevo" que no estaba en ordenGuardado se añade automáticamente al final.
    expect(res.orden).toContain('kpi.compras');
    expect(res.principalId).toBe(fallback.principalId);
    expect(res.sizes['kpi.inventario']).toEqual({ w: 6, h: 2, align: 'left' });
    expect(res.mobile).toEqual(guardado.mobile);
  });

  it('no habilita tarjetas KPI cuando el usuario tiene escritura sin lectura', () => {
    const soloEscritura = (mod: string, lvl = 'lectura') => mod === 'combustible' && lvl === 'escritura';
    const comb = DASHBOARD_WIDGETS.find((w) => w.id === 'kpi.combustible')!;
    expect(widgetPermitido(comb, soloEscritura as never, ['combustible'])).toBe(false);
  });

  it('la vista accesos oculta todos los bloques sin forzar el primero', () => {
    const res = makePreset('accesos', DASHBOARD_WIDGETS, new Set(['kpi.compras', 'kpi.inventario']));
    expect(res.presetId).toBe('accesos');
    expect(res.ocultos).toHaveLength(DASHBOARD_WIDGETS.length);
    expect(res.principalId).toBe('');
  });
});
