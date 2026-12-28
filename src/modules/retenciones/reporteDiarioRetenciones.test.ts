import { describe, expect, it } from 'vitest';
import type { RetencionPracticada } from '@/modules/libroFiscal/retencionesFiscal.repository';
import type { EmpresaReceptora } from './empresasReceptoras.repository';
import { armarReporteDiarioRetenciones } from './reporteDiarioRetenciones';

const empMgg: EmpresaReceptora = {
  id: 'empresa-mgg',
  clave: 'mgg',
  nombre: 'Mineral Group Guayana, C.A.',
  rif: 'J-50221930-7',
  colorBadge: '#ff8a00',
  activo: true,
  orden: 1,
  esContribuyenteEspecial: true,
};

const empMto: EmpresaReceptora = {
  id: 'emp-mto',
  clave: 'MTO',
  nombre: 'Mantenimiento Guayana, C.A.',
  rif: 'J-40000001-0',
  colorBadge: '#22c55e',
  activo: true,
  orden: 2,
  esContribuyenteEspecial: false,
};

function makeRet(over: Partial<RetencionPracticada>): RetencionPracticada {
  return {
    id: 'r-1',
    empresaId: 'empresa-mgg',
    tipo: 'islr',
    direccion: 'practicada',
    estado: 'registrada',
    docKind: 'oc',
    docId: null,
    docCodigo: null,
    contraparteId: null,
    contraparteRif: 'J-12345678-9',
    contraparteNombre: 'Proveedor',
    contraparteSujeto: 'pj_domiciliada',
    facturaNumero: '0001',
    facturaControl: '00-1',
    facturaFecha: '2026-11-30',
    periodo: '202611',
    quincena: 2,
    numeroComprobante: '20261100000001',
    conceptoId: null,
    conceptoNombre: null,
    moneda: 'Bs',
    tasa: 50,
    baseImponible: 10000,
    alicuota: 0,
    impuesto: 0,
    porcentaje: 2,
    sustraendo: 0,
    montoRetenido: 200,
    montoBs: 200,
    comprobantePath: null,
    comprobanteNombre: null,
    observacion: null,
    anulada: false,
    anuladaMotivo: null,
    declaradaEn: null,
    declaradaPor: null,
    actorName: 'María Pérez',
    createdAt: '2026-11-30T15:00:00-04:00',
    updatedAt: null,
    ...over,
  };
}

describe('reporteDiarioRetenciones', () => {
  it('resume impuestos, montos, quién retuvo y reintegros cuantitativos filtrando por empresas', () => {
    const retenciones = [
      makeRet({ id: '1', tipo: 'islr', montoRetenido: 500, montoBs: 500, actorName: 'María Pérez' }),
      makeRet({ id: '2', tipo: 'municipal', montoRetenido: 100, montoBs: 100, actorName: 'Carlos Gómez' }),
      makeRet({ id: '3', empresaId: 'emp-mto', tipo: 'iva', montoRetenido: 1200, montoBs: 1200, actorName: 'María Pérez' }),
      makeRet({ id: '4', createdAt: '2026-11-29T18:00:00-04:00', updatedAt: '2026-11-29T18:00:00-04:00' }),
    ];

    const res = armarReporteDiarioRetenciones({
      fechaVe: '2026-11-30',
      empresas: [empMgg, empMto],
      empresasSeleccionadas: new Set(['empresa-mgg']),
      retenciones,
      reintegrosPendientes: [
        { empresaId: 'empresa-mgg', montoBs: 162.44, montoUsd: 3.25 },
        { empresaId: 'emp-mto', montoBs: 999, montoUsd: 20 },
      ],
    });

    expect(res.totalRetencionesHoy).toBe(2);
    expect(res.totalReintegrosPendientes).toBe(1);
    expect(res.texto).toContain('🏢 Empresa: *MINERAL GROUP GUAYANA, C.A.*');
    expect(res.texto).toContain('Retenciones hechas hoy: *2*');
    expect(res.texto).toContain('ISLR: *1*');
    expect(res.texto).toContain('ISAE (Municipal): *1*');
    expect(res.texto).toContain('María Pérez: *1 retención*');
    expect(res.texto).toContain('Carlos Gómez: *1 retención*');
    expect(res.texto).toContain('🔄 Reintegros pendientes: *1* (*Bs 162,44*');
    expect(res.texto).not.toContain('Resumen general');
    expect(res.texto).not.toContain('MANTENIMIENTO GUAYANA');
    expect(res.texto).not.toContain('•');
  });

  it('cuando no hay cargas hoy anuncia sin retenciones sin duplicar bloque de empresa única', () => {
    const res = armarReporteDiarioRetenciones({
      fechaVe: '2026-11-30',
      empresas: [empMgg],
      empresasSeleccionadas: new Set(['empresa-mgg']),
      retenciones: [],
      reintegrosPendientes: [{ empresaId: 'empresa-mgg', montoBs: 300, montoUsd: 6 }],
    });

    expect(res.totalRetencionesHoy).toBe(0);
    expect(res.texto).toContain('🏢 Empresa: *MINERAL GROUP GUAYANA, C.A.*');
    expect(res.texto).toContain('Sin retenciones cargadas ni actualizadas hoy');
    expect(res.texto).toContain('🔄 Reintegros pendientes: *1*');
    expect(res.texto).not.toContain('Resumen general');
  });

  it('omite reintegros sin saldo en bolívares aunque estén en la lista', () => {
    const resultado = armarReporteDiarioRetenciones({
      fechaVe: '2026-12-28',
      empresas: [empMgg],
      empresasSeleccionadas: new Set(['empresa-mgg']),
      retenciones: [],
      reintegrosPendientes: [{ empresaId: 'empresa-mgg', montoBs: 0, montoUsd: 0 }],
    });
    expect(resultado.totalReintegrosPendientes).toBe(0);
    expect(resultado.texto).toContain('Sin retenciones cargadas ni actualizadas hoy');
    expect(resultado.texto).not.toContain('Reintegros pendientes');
  });

  it('cuando hay múltiples empresas muestra resumen general y detalle solo de las activas', () => {
    const res = armarReporteDiarioRetenciones({
      fechaVe: '2026-11-30',
      empresas: [empMgg, empMto],
      empresasSeleccionadas: new Set(['empresa-mgg', 'emp-mto']),
      retenciones: [
        makeRet({ id: '1', tipo: 'islr', montoRetenido: 500, montoBs: 500, actorName: 'María Pérez' }),
      ],
      reintegrosPendientes: [],
    });

    expect(res.texto).toContain('📊 *Resumen general (2 empresas seleccionadas)*');
    expect(res.texto).toContain('🏢 *MINERAL GROUP GUAYANA, C.A.*');
    expect(res.texto).not.toContain('🏢 *MANTENIMIENTO GUAYANA, C.A.*');
    expect(res.texto).toContain('Sin movimiento hoy ni reintegros pendientes: *1 empresa*');
  });
});
