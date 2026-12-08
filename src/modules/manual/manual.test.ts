import { describe, expect, it } from 'vitest';
import { AREAS_OPERATIVAS } from './manualTipos';
import { PREGUNTAS_FRECUENTES } from './preguntasFrecuentes';
import { GUIAS_PASO_A_PASO } from './guiasPasoAPaso';

const RUTAS_VALIDAS = new Set([
  '/app/dashboard',
  '/app/pedidos',
  '/app/delivery',
  '/app/proveedores',
  '/app/inventario',
  '/app/deposito',
  '/app/produccion',
  '/app/refinacion',
  '/app/salidas',
  '/app/cocina',
  '/app/combustible',
  '/app/acopio',
  '/app/maquinaria',
  '/app/choferes',
  '/app/ventas',
  '/app/tesoreria',
  '/app/administracion',
  '/app/retenciones',
  '/app/conciliacion',
  '/app/recepciones',
  '/app/rrhh',
  '/app/asignaciones',
  '/app/documentacion',
  '/app/contabilidad',
  '/app/usuarios',
  '/app/auditoria',
  '/app/ajustes',
  '/app/manual',
]);

describe('Manual Interactivo de MGG (Q&A y Guías)', () => {
  it('tiene preguntas frecuentes con IDs únicos, áreas válidas y rutas reales de MGG', () => {
    const ids = new Set<string>();
    const areasValidas = new Set(AREAS_OPERATIVAS.map((a) => a.id));

    expect(PREGUNTAS_FRECUENTES.length).toBeGreaterThanOrEqual(15);
    for (const qa of PREGUNTAS_FRECUENTES) {
      expect(ids.has(qa.id)).toBe(false);
      ids.add(qa.id);
      expect(areasValidas.has(qa.area)).toBe(true);
      expect(qa.area).not.toBe('TODAS');
      expect(qa.respuestaCorta.trim().length).toBeGreaterThan(20);
      expect(qa.causaRaiz.trim().length).toBeGreaterThan(20);
      expect(qa.accionSolucion.trim().length).toBeGreaterThan(20);
      expect(qa.palabrasClave.length).toBeGreaterThan(0);
      if (qa.rutaRecomendada) {
        expect(RUTAS_VALIDAS.has(qa.rutaRecomendada)).toBe(true);
      }
    }
  });

  it('tiene guías paso a paso completas con pasos ordenados y rutas válidas', () => {
    const ids = new Set<string>();
    const areasValidas = new Set(AREAS_OPERATIVAS.map((a) => a.id));

    expect(GUIAS_PASO_A_PASO.length).toBeGreaterThanOrEqual(8);
    for (const g of GUIAS_PASO_A_PASO) {
      expect(ids.has(g.id)).toBe(false);
      ids.add(g.id);
      expect(areasValidas.has(g.area)).toBe(true);
      expect(g.pasos.length).toBeGreaterThanOrEqual(3);
      g.pasos.forEach((p, idx) => {
        expect(p.numero).toBe(idx + 1);
        expect(p.titulo.trim().length).toBeGreaterThan(3);
        expect(p.detalle.trim().length).toBeGreaterThan(10);
      });
      if (g.rutaDirecta) {
        expect(RUTAS_VALIDAS.has(g.rutaDirecta)).toBe(true);
      }
    }
  });
});
