import { describe, it, expect } from 'vitest';
import { configConRegimenEfectivo, reconciliarPracticaEmpresa } from './practicaEmpresa';
import { CONFIG_RETENCION_DEFECTO } from './retencionesCalculo';
import type { CondicionRegistrada } from './agenteCondiciones.repository';

const cond = (over: Partial<CondicionRegistrada>): CondicionRegistrada => ({
  id: 'c1',
  empresaId: 'empresa-secundaria',
  impuestoClave: null,
  condicion: 'contribuyente_especial',
  valor: true,
  desde: '2026-01-01',
  hasta: null,
  motivo: 'Designación SENIAT',
  fuente: null,
  actualizadoEn: null,
  actualizadoPor: null,
  ...over,
});

describe('practicaEmpresa · coherencia fiscal de empresas receptoras', () => {
  it('una empresa Contribuyente Especial sin filas explícitas practica IVA, IGTF, ISLR e ISAE', () => {
    const res = reconciliarPracticaEmpresa({
      rpcClaves: new Set(['ISLR']),
      condiciones: [],
      esEspecialFicha: true,
      fecha: '2026-12-02',
    });
    expect(res).not.toBeNull();
    expect(Array.from(res ?? []).sort()).toEqual(['IGTF', 'ISLR', 'IVA', 'MUNICIPAL']);
  });

  it('respeta la activación explícita de Timbre Estadal y desactivación de IVA', () => {
    const res = reconciliarPracticaEmpresa({
      rpcClaves: new Set(['ISLR', 'IVA']),
      condiciones: [
        cond({ id: '1', condicion: 'agente_retencion', impuestoClave: 'IVA', valor: false }),
        cond({ id: '2', condicion: 'agente_retencion', impuestoClave: 'ESTADAL', valor: true }),
      ],
      esEspecialFicha: false,
      fecha: '2026-12-02',
    });
    expect(res?.has('IVA')).toBe(false);
    expect(res?.has('ESTADAL')).toBe(true);
    expect(res?.has('ISLR')).toBe(true);
  });

  it('configConRegimenEfectivo alinea los flags de ConfigRetencion para funciones puras (ej. empresa secundaria Especial)', () => {
    const ordinariaHost = {
      ...CONFIG_RETENCION_DEFECTO,
      esContribuyenteEspecial: false,
      esAgenteRetencionIva: false,
      retieneMunicipal: false,
    };
    const efectiva = configConRegimenEfectivo(
      ordinariaHost,
      (t) => t === 'iva' || t === 'igtf' || t === 'islr' || t === 'municipal',
      true,
    );
    expect(efectiva.esContribuyenteEspecial).toBe(true);
    expect(efectiva.esAgenteRetencionIva).toBe(true);
    expect(efectiva.retieneIslr).toBe(true);
    expect(efectiva.retieneMunicipal).toBe(true);
    expect(efectiva.retieneEstadal).toBe(false);
  });
});
