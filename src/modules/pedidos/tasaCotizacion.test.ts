import { describe, expect, it } from 'vitest';
import {
  calcularMontoBs,
  configTipoTasa,
  etiquetaPillTasa,
  formatearBs,
  formatearMontoEnTipo,
  monedaBaseDeTipoTasa,
  normalizarTipoTasa,
  OPCIONES_TASA_COTIZACION,
  resumenTasaGuardada,
  tasaSugeridaPorTipo,
} from './tasaCotizacion';

describe('tasaCotizacion (selector de 4 tasas para cotizaciones)', () => {
  const refs = { usdBcv: 936.35, eurBcv: 1013.25, usdt: 1079.55 };

  it('expone las 4 opciones en orden: Dólar BCV, Euro BCV, USDT / Paralelo y Tasa acordada', () => {
    expect(OPCIONES_TASA_COTIZACION.map((o) => o.tipo)).toEqual([
      'usd_bcv',
      'eur_bcv',
      'usdt',
      'acordada',
    ]);
    expect(configTipoTasa('eur_bcv').codigoMoneda).toBe('EUR');
    expect(configTipoTasa('usdt').codigoMoneda).toBe('USDT');
    expect(configTipoTasa('acordada').codigoMoneda).toBe('USD');
  });

  it('normaliza tipos válidos y cae a moneda legado cuando falta metadata', () => {
    expect(normalizarTipoTasa('usdt')).toBe('usdt');
    expect(normalizarTipoTasa('acordada')).toBe('acordada');
    expect(normalizarTipoTasa(undefined, 'EUR')).toBe('eur_bcv');
    expect(normalizarTipoTasa(null, 'USD')).toBe('usd_bcv');
    expect(normalizarTipoTasa('desconocido', null)).toBe('usd_bcv');
  });

  it('devuelve la moneda base compatible con BD (EUR solo para eur_bcv)', () => {
    expect(monedaBaseDeTipoTasa('usd_bcv')).toBe('USD');
    expect(monedaBaseDeTipoTasa('eur_bcv')).toBe('EUR');
    expect(monedaBaseDeTipoTasa('usdt')).toBe('USD');
    expect(monedaBaseDeTipoTasa('acordada')).toBe('USD');
  });

  it('sugiere la tasa correcta según la tarjeta elegida', () => {
    expect(tasaSugeridaPorTipo('usd_bcv', refs)).toBe(936.35);
    expect(tasaSugeridaPorTipo('eur_bcv', refs)).toBe(1013.25);
    expect(tasaSugeridaPorTipo('usdt', refs)).toBe(1079.55);
    expect(tasaSugeridaPorTipo('acordada', refs, 980)).toBe(980);
    expect(tasaSugeridaPorTipo('acordada', refs, 0)).toBe(0);
  });

  it('calcula conversión a Bolívares redondeada a 2 decimales', () => {
    expect(calcularMontoBs(100, 936.35)).toBe(93635);
    expect(calcularMontoBs(100, 1013.25)).toBe(101325);
    expect(calcularMontoBs(50.5, 1079.55)).toBe(54517.28);
    expect(calcularMontoBs(0, 936.35)).toBe(0);
    expect(calcularMontoBs(100, 0)).toBe(0);
  });

  it('formatea píldora superior, Bolívares y montos según el tipo de tasa', () => {
    expect(etiquetaPillTasa('eur_bcv', 1013.25)).toContain('EUR BCV:');
    expect(etiquetaPillTasa('eur_bcv', 1013.25)).toContain('Bs ');
    expect(etiquetaPillTasa('acordada', 0)).toContain('Definir abajo');
    expect(formatearBs(1013.25)).toContain('Bs ');
    expect(formatearMontoEnTipo(10, 'eur_bcv')).toMatch(/^€ /);
    expect(formatearMontoEnTipo(10, 'usdt')).toMatch(/^USDT /);
    expect(formatearMontoEnTipo(10, 'usd_bcv')).toMatch(/^\$ /);
  });

  it('resume metadata nueva y ofertas legadas en EUR o USD', () => {
    const nueva = resumenTasaGuardada({
      metadata: { tipo: 'usdt', tasa_aplicada: 1079.55, tasa_usdt: 1079.55 },
    });
    expect(nueva?.tipo).toBe('usdt');
    expect(nueva?.tasaAplicada).toBe(1079.55);

    const legadoEur = resumenTasaGuardada({
      monedaLegado: 'EUR',
      tasaUsdBcv: 936.35,
      tasaEurBcv: 1013.25,
    });
    expect(legadoEur?.tipo).toBe('eur_bcv');
    expect(legadoEur?.tasaAplicada).toBe(1013.25);

    const vacio = resumenTasaGuardada({});
    expect(vacio).toBeNull();
  });
});
