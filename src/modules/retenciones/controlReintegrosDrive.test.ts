import { describe, expect, it } from 'vitest';
import {
  cruzarReintegrosDrive,
  registrosDriveDeSistema,
  type OrdenSistemaCruce,
  type ReintegroSistemaCruce,
} from './controlReintegrosDrive';

const r2 = (n: number) => Math.round(n * 100) / 100;

describe('controlReintegrosDrive', () => {
  it('conserva exactamente los totales de MGG (8 filas, Bs 145.851,32) y GT La Guaira (8 filas, Bs 24.700,11)', () => {
    const mgg = registrosDriveDeSistema('MGG');
    const gt = registrosDriveDeSistema('GT');
    expect(mgg).toHaveLength(8);
    expect(r2(mgg.reduce((a, r) => a + r.montoReintegrarBs, 0))).toBe(145851.32);
    expect(mgg.filter((r) => r.estatus !== 'Reintegrado / Cerrado')).toHaveLength(5);
    expect(mgg.filter((r) => r.estatus === 'Reintegrado / Cerrado')).toHaveLength(3);

    expect(gt).toHaveLength(8);
    expect(gt.every((r) => r.hoja === 'GT_LA_GUAIRA')).toBe(true);
    expect(r2(gt.reduce((a, r) => a + r.montoReintegrarBs, 0))).toBe(24700.11);
    expect(gt.filter((r) => r.estatus !== 'Reintegrado / Cerrado')).toHaveLength(8);
  });

  it('cruza por OC, factura sin ceros a la izquierda y detecta diferencias y pendientes solo en sistema', () => {
    const mgg = registrosDriveDeSistema('MGG').slice(0, 3);
    const sistema: ReintegroSistemaCruce[] = [
      {
        id: 's1',
        codigoOc: 'OC-2026-0260',
        facturas: ['3073'],
        proveedor: 'MULTI FERRE WALID',
        proveedorRif: 'J-1',
        numeroComprobante: 'C1',
        fechaPago: '2026-11-18',
        montoBs: 12374.78,
        status: 'PENDIENTE',
      },
      {
        id: 's2',
        codigoOc: 'OC-2026-0271',
        facturas: ['5491'],
        proveedor: 'MAXICONSUMO',
        proveedorRif: 'J-2',
        numeroComprobante: 'C2',
        fechaPago: '2026-11-19',
        montoBs: 1171.77,
        status: 'REINTEGRADA',
      },
      {
        id: 's3',
        codigoOc: 'OC-2026-9999',
        facturas: ['999'],
        proveedor: 'OTRO PROVEEDOR',
        proveedorRif: 'J-9',
        numeroComprobante: 'C9',
        fechaPago: '2026-12-20',
        montoBs: 500,
        status: 'PENDIENTE',
      },
    ];

    const res = cruzarReintegrosDrive(mgg, sistema);
    expect(res.filas[0].estadoCruce).toBe('coincide_pendiente');
    expect(res.filas[0].origenRetencion).toBe('SISTEMA INTERNO');
    expect(res.filas[0].criterioMatch).toBe('OC (OC-2026-0260)');
    expect(res.filas[1].estadoCruce).toBe('diferencia_estatus');
    expect(res.filas[2].estadoCruce).toBe('no_en_sistema');
    expect(res.filas[2].origenRetencion).toBe('SISTEMA EXTERNO');
    expect(res.soloEnSistemaPendientes.map((x) => x.id)).toEqual(['s3']);
  });

  it('valida OC del sistema y etiqueta como SISTEMA EXTERNO las retenciones hechas fuera del sistema', () => {
    const mgg = registrosDriveDeSistema('MGG').slice(0, 2); // OC-2026-0260 y OC-2026-0271
    const gt = registrosDriveDeSistema('GT').slice(0, 1);   // S/OC
    const ordenes: OrdenSistemaCruce[] = [
      {
        id: 'ord-1',
        codigoOc: 'OC-2026-0260',
        estado: 'pagada',
        fechaPago: '2026-11-18',
        proveedor: 'MULTI FERRE WALID, C.A.',
        proveedorRif: 'J-40000000-1',
        facturaNumero: '00003073',
        montoBs: 106331.40,
      },
    ];

    const resMgg = cruzarReintegrosDrive(mgg, [], ordenes);
    expect(resMgg.filas[0].estadoCruce).toBe('externo_oc_encontrada');
    expect(resMgg.filas[0].origenRetencion).toBe('SISTEMA EXTERNO');
    expect(resMgg.filas[0].ordenSistema?.codigoOc).toBe('OC-2026-0260');
    expect(resMgg.filas[0].diferenciaMontoBs).toBe(0);

    expect(resMgg.filas[1].estadoCruce).toBe('externo_oc_no_encontrada');
    expect(resMgg.filas[1].origenRetencion).toBe('SISTEMA EXTERNO');

    const resGt = cruzarReintegrosDrive(gt, [], ordenes);
    expect(resGt.filas[0].estadoCruce).toBe('externo_sin_oc');
    expect(resGt.filas[0].origenRetencion).toBe('SISTEMA EXTERNO');
  });

  it('cruza GT La Guaira por número de factura quitando ceros a la izquierda', () => {
    const gt = registrosDriveDeSistema('GT').slice(0, 1);
    const sistema: ReintegroSistemaCruce[] = [
      {
        id: 'lg1',
        codigoOc: '',
        facturas: ['1'],
        proveedor: 'WILLY ARMANDO DE LA RANS PADILLA',
        proveedorRif: 'V-1',
        numeroComprobante: 'C-LG1',
        fechaPago: '2026-12-16',
        montoBs: 3342.34,
        status: 'PENDIENTE',
      },
    ];
    const res = cruzarReintegrosDrive(gt, sistema);
    expect(res.filas[0].estadoCruce).toBe('coincide_pendiente');
    expect(res.filas[0].criterioMatch).toBe('Factura (000001)');
    expect(res.soloEnSistemaPendientes).toHaveLength(0);
  });
});
