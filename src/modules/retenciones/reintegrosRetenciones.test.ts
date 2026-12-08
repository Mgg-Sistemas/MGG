import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { claveReintegro, empresaReintegro, montoReintegro, respaldoLocales, type ReintegroRetencion } from './reintegrosRetenciones';

const base: ReintegroRetencion = {
  id: 'local-1',
  empresaId: 'empresa-mgg',
  proveedor: 'Proveedor de prueba',
  facturas: ['F1'],
  fechaEmision: '2026-12-01',
  moneda: 'Bs',
  montoBs: 1234.56,
  tipoRetencion: 'ISLR',
  estado: 'esperando_reintegro',
  registradoEn: '2026-12-01T10:00:00Z',
};

let datos: Map<string, string>;
beforeEach(() => {
  datos = new Map();
  vi.stubGlobal('localStorage', { getItem: (k: string) => datos.get(k) ?? null, setItem: (k: string, v: string) => datos.set(k, v) });
});
afterEach(() => vi.unstubAllGlobals());

describe('montos de reintegros', () => {
  it.each(['1234.56', '1234,56', '1.234,56'])('lee %s sin multiplicar el importe por cien', (s) => expect(montoReintegro(s)).toBe(1234.56));
  it.each(['', 'abc', '1,2,3', '-20', '0', 'Infinity', '0.001'])('rechaza %s sin inventar un importe', (s) => expect(() => montoReintegro(s)).toThrow());
});

describe('identificación de deudas', () => {
  it('un registro manual y la detección automática de una OC comparten la misma clave', () => {
    const ordenId = '10000000-0000-0000-0000-000000000001';
    expect(claveReintegro({ ...base, ordenId })).toBe(claveReintegro({ ...base, id: 'espera-otra', ordenId }));
  });
  it('una factura del buzón usa su documento, no el dispositivo que la registró', () => {
    expect(claveReintegro({ ...base, documentoId: 'doc-1' })).toBe('documento:doc-1');
  });
  it('un histórico antiguo que solo conserva espera-ID se vincula a la misma OC', () => {
    const id = '10000000-0000-0000-0000-000000000001';
    expect(claveReintegro({ ...base, id: `espera-${id}` })).toBe(`oc:${id}`);
  });
  it('sin identificadores fiscales conserva separados registros que podrían ser deudas diferentes', () => {
    expect(claveReintegro({ ...base, facturas: [] })).not.toBe(claveReintegro({ ...base, id: 'local-2', facturas: [] }));
  });
  it('normaliza la empresa anfitriona sin mezclar otras empresas', () => {
    expect(empresaReintegro('mgg')).toBe('empresa-mgg');
    expect(empresaReintegro('empresa-otra')).toBe('empresa-otra');
  });
});

describe('conservación de registros locales', () => {
  it('crea respaldo sin borrar ni modificar los dos originales y no lo duplica al reintentar', () => {
    const manual = JSON.stringify([base]);
    const cobrado = JSON.stringify([{ id: 'viejo', montoBs: 50, fechaReintegro: '2026-11-30' }]);
    datos.set('mgg.retenciones.pendientes_reintegro', manual);
    datos.set('mgg.retenciones.reintegros', cobrado);
    respaldoLocales();
    respaldoLocales();
    expect(datos.get('mgg.retenciones.pendientes_reintegro')).toBe(manual);
    expect(datos.get('mgg.retenciones.reintegros')).toBe(cobrado);
    expect(JSON.parse(datos.get('mgg.retenciones.reintegros.respaldos.v1')!)).toHaveLength(1);
  });
  it('respalda y avisa si un original está dañado; no lo sustituye por una lista vacía', () => {
    datos.set('mgg.retenciones.reintegros', '{dañado');
    expect(() => respaldoLocales()).toThrow();
    expect(datos.get('mgg.retenciones.reintegros')).toBe('{dañado');
    expect(datos.has('mgg.retenciones.reintegros.respaldos.v1')).toBe(true);
  });
});
