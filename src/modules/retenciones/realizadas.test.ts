import { describe, expect, it } from 'vitest';
import { construirListaRealizadas } from './realizadas';
import type { RetencionPracticada } from '@/modules/libroFiscal/retencionesFiscal.repository';
import type { Orden } from '@/shared/lib/types';
import type { RetencionItem } from './retenciones.repository';
import type { FacturaBuzon } from './facturasBuzon.repository';

function mockRet(id: string, over: Partial<RetencionPracticada> = {}): RetencionPracticada {
  return {
    id,
    documentoId: `doc-${id}`,
    tipo: 'islr',
    direccion: 'practicada',
    estado: 'registrada',
    docKind: 'oc',
    docId: 'oc-1',
    docCodigo: 'OC-0001',
    contraparteId: 'prov-1',
    contraparteRif: 'J-12345678-9',
    contraparteNombre: 'PROVEEDOR UNO, C.A.',
    contraparteSujeto: 'pj_domiciliada',
    facturaNumero: '000100',
    facturaControl: '00-00100',
    facturaFecha: '2026-12-01',
    periodo: '202612',
    quincena: null,
    numeroComprobante: '20261200000001',
    conceptoId: null,
    conceptoNombre: 'Servicios',
    moneda: 'Bs',
    tasa: null,
    baseImponible: 1000,
    alicuota: 0,
    impuesto: 0,
    porcentaje: 2,
    sustraendo: 0,
    montoRetenido: 20,
    montoBs: 20,
    comprobantePath: null,
    comprobanteNombre: null,
    observacion: null,
    anulada: false,
    anuladaMotivo: null,
    declaradaEn: null,
    declaradaPor: null,
    actorName: null,
    empresaId: 'empresa-mgg',
    createdAt: '2026-12-02T10:00:00Z',
    updatedAt: null,
    ...over,
  };
}

function mockOrdenItem(id: string, over: Partial<Orden> = {}): RetencionItem {
  return {
    orden: {
      id,
      codigo: `ORD-${id}`,
      oc_codigo: `OC-${id}`,
      proveedor_id: 'prov-1',
      solicitante_email: 'user@mgg.com',
      items: [],
      historial: [],
      total: 500,
      total_moneda: 'USD',
      estado: 'pagada',
      retencion_finalizada: true,
      retencion_finalizada_en: '2026-11-28T14:00:00Z',
      created_at: '2026-11-25T10:00:00Z',
      ...over,
    },
    proveedorNombre: 'PROVEEDOR UNO, C.A.',
  };
}

function mockBuzon(id: string, over: Partial<FacturaBuzon> = {}): FacturaBuzon {
  return {
    id,
    empresaId: 'empresa-secundaria',
    empresaNombre: 'Secundaria C.A.',
    tipoDocumento: 'factura',
    proveedorNombre: 'TRANSPORTE SEC, C.A.',
    proveedorRif: 'J-99999999-0',
    facturaNumero: 'F-900',
    facturaControl: '00-900',
    facturaFecha: '2026-12-01',
    moneda: 'Bs',
    tasa: null,
    montoTotal: 1500,
    montoBs: 1500,
    descripcion: 'Servicio Secundaria',
    observaciones: null,
    estatus: 'retenida',
    adjuntos: [{ id: 'adj-b1', facturaId: id, nombreOriginal: 'f.pdf', path: 'p', tamanoBytes: 1024, mimeType: 'application/pdf', tipo: 'pdf', createdAt: '2026-12-01T12:00:00Z' }],
    createdBy: 'user@mgg.com',
    createdAt: '2026-12-01T12:00:00Z',
    updatedAt: null,
    ...over,
  };
}

describe('construirListaRealizadas', () => {
  it('agrupa retenciones por factura/origen incluyendo OC, servicios directos y excluyendo anuladas y duplicados', () => {
    const retOcIslr = mockRet('r1', { documentoId: 'doc-oc', docKind: 'oc', docId: 'oc-1', tipo: 'islr', montoRetenido: 20 });
    const retOcMun = mockRet('r2', { documentoId: 'doc-oc', docKind: 'oc', docId: 'oc-1', tipo: 'municipal', montoRetenido: 10, numeroComprobante: '20261200000002' });
    const retServ = mockRet('r3', { documentoId: 'doc-sd', docKind: 'servicio_directo', docId: 'sd-1', docCodigo: 'SD-045', facturaNumero: '000250', tipo: 'islr', montoRetenido: 35 });
    const retAnulada = mockRet('r4', { documentoId: 'doc-nul', anulada: true });
    const ordenCubierta = mockOrdenItem('oc-1');
    const ordenHistorica = mockOrdenItem('oc-legacy', { oc_codigo: 'OC-LEGACY', retencion_finalizada_en: '2026-11-10T10:00:00Z' });

    const lista = construirListaRealizadas({
      empresaId: 'empresa-mgg',
      esGt: true,
      libroPracticadas: [retOcIslr, retOcMun, retServ, retAnulada],
      hechasOrdenes: [ordenCubierta, ordenHistorica],
    });

    expect(lista.map((x) => x.codigo)).toEqual(['OC-oc-1', 'SD-045', 'OC-LEGACY']);
    expect(lista[0].tipos).toEqual(['islr', 'municipal']);
    expect(lista[0].totalRetenido).toBe(30);
    expect(lista[1].origenTipo).toBe('servicio_directo');
    expect(lista[1].etiquetaOrigen).toBe('Servicio');
  });

  it('aísla por empresa: empresa secundaria muestra solo sus retenciones y sus facturas retenidas en Buzón', () => {
    const retMgg = mockRet('mgg-1', { empresaId: 'empresa-mgg', docCodigo: 'OC-MGG' });
    const retSec = mockRet('sec-1', { empresaId: 'empresa-secundaria', docKind: 'manual', docId: null, facturaNumero: 'F-SEC-1', tipo: 'iva', montoRetenido: 120 });
    const ordenMgg = mockOrdenItem('oc-mgg');
    const buzSecRetenida = mockBuzon('b-sec');

    const listaSec = construirListaRealizadas({
      empresaId: 'empresa-secundaria',
      esGt: false,
      libroPracticadas: [retMgg, retSec],
      hechasOrdenes: [ordenMgg],
      facturasBuzon: [buzSecRetenida],
    });

    expect(listaSec).toHaveLength(2);
    expect(listaSec.map((x) => x.facturaNumero)).toEqual(['F-SEC-1', 'F-900']);
  });
});
