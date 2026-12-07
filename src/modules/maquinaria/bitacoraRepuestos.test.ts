import { describe, expect, it } from 'vitest';
import {
  adjuntarManoObraATexto,
  adjuntarRepuestosAObservacion,
  esTipoRepuestosBitacora,
  extraerManoObraDeTexto,
  extraerRepuestosDeObservacion,
  normalizarRepuestosBitacora,
  resumenTextoRepuestosBitacora,
  totalRepuestosBitacora,
} from './bitacoraRepuestos';

describe('bitacoraRepuestos (SPL · varios repuestos con cantidades variables en misma factura)', () => {
  it('identifica repuestos y cambio_pieza, dejando cambio_aceite con su flujo normal', () => {
    expect(esTipoRepuestosBitacora('repuestos')).toBe(true);
    expect(esTipoRepuestosBitacora('cambio_pieza')).toBe(true);
    expect(esTipoRepuestosBitacora('cambio_aceite')).toBe(false);
    expect(esTipoRepuestosBitacora('engrase', ['cambio_aceite'])).toBe(false);
    expect(esTipoRepuestosBitacora('servicio', ['repuestos'])).toBe(true);
  });

  it('normaliza varios repuestos con cantidades variables y calcula subtotales y total de la factura', () => {
    const items = normalizarRepuestosBitacora([
      { descripcion: 'FILTRO DE ACEITE LF3413', cantidad: 2, unidad: 'und', precio_unitario: 18.5, marca: 'FLEETGUARD' },
      { descripcion: 'CORREA DE ALTERNADOR', cantidad: 3, unidad: 'pza', precio_unitario: 12 },
      { descripcion: 'MANGUERA HIDRÁULICA 1/2', cantidad: 1.5, unidad: 'mt', precio_unitario: 20 },
      { descripcion: '   ', cantidad: 4, unidad: 'UND', precio_unitario: 99 }, // vacía, se descarta
    ]);

    expect(items).toHaveLength(3);
    expect(items[0]).toEqual({
      descripcion: 'FILTRO DE ACEITE LF3413',
      cantidad: 2,
      unidad: 'UND',
      precio_unitario: 18.5,
      subtotal: 37,
      marca: 'FLEETGUARD',
    });
    expect(items[1].subtotal).toBe(36);
    expect(items[2].subtotal).toBe(30);
    expect(totalRepuestosBitacora(items)).toBe(103);
    expect(resumenTextoRepuestosBitacora(items)).toBe(
      '2 UND FILTRO DE ACEITE LF3413 (FLEETGUARD) · 3 PZA CORREA DE ALTERNADOR · 1,5 MT MANGUERA HIDRÁULICA 1/2',
    );
  });

  it('serializa y recupera repuestos dentro de observacion sin corromper la nota libre ni corchetes en nombres', () => {
    const items = normalizarRepuestosBitacora([
      { descripcion: 'KIT EMPACADURA [ALTA PRESIÓN]', cantidad: 2, unidad: 'KIT', precio_unitario: 45 },
      { descripcion: 'TORNILLO GRADO 8', cantidad: 12, unidad: 'UND', precio_unitario: 1.25 },
    ]);
    const guardada = adjuntarRepuestosAObservacion('Factura entregada en taller', items);
    expect(guardada).toContain('Factura entregada en taller');
    expect(guardada).toContain('[REPUESTOS_FACTURA:');

    const { observacionLimpia, items: recuperados } = extraerRepuestosDeObservacion(guardada);
    expect(observacionLimpia).toBe('Factura entregada en taller');
    expect(recuperados).toEqual(items);

    // Reemplazo idempotente al editar
    const editada = adjuntarRepuestosAObservacion(guardada, [items[0]]);
    const r2 = extraerRepuestosDeObservacion(editada);
    expect(r2.observacionLimpia).toBe('Factura entregada en taller');
    expect(r2.items).toEqual([items[0]]);
  });

  it('serializa y recupera mano de obra (costo y detalle) junto con repuestos sin corromper la nota libre', () => {
    const items = normalizarRepuestosBitacora([
      { descripcion: 'FILTRO DE ACEITE', cantidad: 2, unidad: 'UND', precio_unitario: 15 },
    ]);
    let obs = adjuntarRepuestosAObservacion('Nota original', items);
    obs = adjuntarManoObraATexto(obs, { costo: 85.5, moneda: 'USD', descripcion: 'INSTALACIÓN Y CALIBRACIÓN' });

    const rRep = extraerRepuestosDeObservacion(obs);
    const rMo = extraerManoObraDeTexto(rRep.observacionLimpia);
    expect(rRep.items).toEqual(items);
    expect(rMo.textoLimpio).toBe('Nota original');
    expect(rMo.manoObra).toEqual({ costo: 85.5, moneda: 'USD', descripcion: 'INSTALACIÓN Y CALIBRACIÓN' });
  });
});
