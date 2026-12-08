import { describe, it, expect } from 'vitest';
import { configConRegimenEfectivo, reconciliarPracticaEmpresa } from './practicaEmpresa';
import { CONFIG_RETENCION_DEFECTO } from './retencionesCalculo';
import { impuestosVigentesDeCondiciones, type CondicionRegistrada } from './agenteCondiciones.repository';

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

  it('dos empresas ordinarias pueden diferenciarse explícitamente en ISAE / ISLR / Estadal mediante condiciones vigentes', () => {
    const condsEmpA: CondicionRegistrada[] = [
      cond({ id: 'a1', empresaId: 'emp-a', condicion: 'contribuyente_especial', impuestoClave: null, valor: false }),
      cond({ id: 'a2', empresaId: 'emp-a', condicion: 'agente_retencion', impuestoClave: 'ISLR', valor: true }),
      cond({ id: 'a3', empresaId: 'emp-a', condicion: 'agente_retencion', impuestoClave: 'MUNICIPAL', valor: true }),
      cond({ id: 'a4', empresaId: 'emp-a', condicion: 'agente_retencion', impuestoClave: 'IVA', valor: false }),
    ];
    const condsEmpB: CondicionRegistrada[] = [
      cond({ id: 'b1', empresaId: 'emp-b', condicion: 'contribuyente_especial', impuestoClave: null, valor: false }),
      cond({ id: 'b2', empresaId: 'emp-b', condicion: 'agente_retencion', impuestoClave: 'ISLR', valor: true }),
      cond({ id: 'b3', empresaId: 'emp-b', condicion: 'agente_retencion', impuestoClave: 'MUNICIPAL', valor: false }),
    ];

    expect(impuestosVigentesDeCondiciones(condsEmpA, false, '2026-12-02')).toEqual({
      ISLR: true,
      MUNICIPAL: true,
      IVA: false,
      IGTF: false,
      ESTADAL: false,
    });
    expect(impuestosVigentesDeCondiciones(condsEmpB, false, '2026-12-02')).toEqual({
      ISLR: true,
      MUNICIPAL: false,
      IVA: false,
      IGTF: false,
      ESTADAL: false,
    });

    expect(reconciliarPracticaEmpresa({ rpcClaves: new Set(['ISLR']), condiciones: condsEmpA, esEspecialFicha: false, fecha: '2026-12-02' }))
      .toEqual(new Set(['ISLR', 'MUNICIPAL']));
    expect(reconciliarPracticaEmpresa({ rpcClaves: new Set(['ISLR', 'MUNICIPAL']), condiciones: condsEmpB, esEspecialFicha: false, fecha: '2026-12-02' }))
      .toEqual(new Set(['ISLR']));
  });
});
