/* ============================================================
   CONTROL DE REINTEGROS - DRIVE · datos y lógica de cruce

   Contiene la copia fiel del libro de Drive suministrado el 30/12/2026:
     · MGG  → hoja «Control de Reintegros - MINERAL» (8 registros, Bs 145.851,32)
     · GT   → hoja «Control de Reintegros -GT» (0 registros)
            + hoja «Control de Reintegros -GT La G» (8 registros, Bs 24.700,11)

   Nota: en el Drive original, la celda resumen E5 tenía formato "$" por
   error de plantilla, aunque todas las filas están expresadas en Bs.
   ============================================================ */

export type SistemaDrive = 'MGG' | 'GT';
export type HojaDrive = 'MINERAL' | 'GT' | 'GT_LA_GUAIRA';
export type EstatusDrive = 'En gestión de cobro' | 'Reintegrado / Cerrado';
export type OrigenRetencionCruce = 'SISTEMA INTERNO' | 'SISTEMA EXTERNO';
export type EstadoCruce =
  | 'coincide_pendiente'
  | 'coincide_reintegrada'
  | 'diferencia_estatus'
  | 'diferencia_monto'
  | 'externo_oc_encontrada'
  | 'externo_sin_oc'
  | 'externo_oc_no_encontrada'
  | 'no_en_sistema';

export interface FilaDriveReintegro {
  key: string;
  sistema: SistemaDrive;
  hoja: HojaDrive;
  hojaLabel: string;
  idControl: string;
  fechaFactura: string;
  facturaNumero: string;
  controlNumero: string;
  facturaControlRaw: string;
  proveedor: string;
  analista: string;
  codigoOc: string;
  facturaFiscal: string;
  fechaPago: string;
  montoFacturaBs: number;
  montoPagadoBs: number;
  revisionSoporte: string;
  diferenciaPagoBs: number;
  retencionIvaBs: number;
  retencionIslrBs: number;
  retencionMunicipalBs: number;
  totalRetencionesBs: number;
  montoReintegrarBs: number;
  quienSolicita: string;
  quienEmiteOc: string;
  fechaSolicitud: string;
  estatus: EstatusDrive;
  observaciones: string;
}

export interface ReintegroSistemaCruce {
  id: string;
  codigoOc: string;
  facturas: string[];
  proveedor: string;
  proveedorRif: string;
  numeroComprobante: string;
  fechaPago: string;
  montoBs: number;
  status: 'PENDIENTE' | 'REINTEGRADA' | 'POR_VERIFICAR';
  origen?: string;
}

export interface OrdenSistemaCruce {
  id: string;
  codigoOc: string;
  estado: string;
  fechaPago: string;
  proveedor: string;
  proveedorRif: string;
  facturaNumero: string;
  montoBs: number;
}

export interface FilaCruceDrive {
  drive: FilaDriveReintegro;
  sistema: ReintegroSistemaCruce | null;
  ordenSistema: OrdenSistemaCruce | null;
  origenRetencion: OrigenRetencionCruce;
  estadoCruce: EstadoCruce;
  etiquetaCruce: string;
  criterioMatch: string;
  diferenciaMontoBs: number | null;
}

export interface ResultadoCruceDrive {
  filas: FilaCruceDrive[];
  soloEnSistemaPendientes: ReintegroSistemaCruce[];
}

export const DATOS_DRIVE_REINTEGROS: FilaDriveReintegro[] = [
  // ── MINERAL GROUP GUAYANA (8 registros · total Bs 145.851,32) ──
  {
    key: 'MGG-REI-001',
    sistema: 'MGG',
    hoja: 'MINERAL',
    hojaLabel: 'Mineral Group Guayana',
    idControl: 'REI-001',
    fechaFactura: '2026-11-30',
    facturaNumero: '00003073',
    controlNumero: 'ZZP0025794',
    facturaControlRaw: '00003073/ ZZP0025794',
    proveedor: 'MULTI FERRE WALID, C.A',
    analista: 'KELVIN PEÑA',
    codigoOc: 'OC-2026-0260',
    facturaFiscal: 'Recibido',
    fechaPago: '2026-11-18',
    montoFacturaBs: 106331.40,
    montoPagadoBs: 106331.40,
    revisionSoporte: 'Cuadra',
    diferenciaPagoBs: 0.00,
    retencionIvaBs: 10999.80,
    retencionIslrBs: 0.00,
    retencionMunicipalBs: 1374.98,
    totalRetencionesBs: 12374.78,
    montoReintegrarBs: 12374.78,
    quienSolicita: 'Analista de Compras',
    quienEmiteOc: 'kelvin Peña',
    fechaSolicitud: '2026-12-11',
    estatus: 'En gestión de cobro',
    observaciones: '',
  },
  {
    key: 'MGG-REI-002',
    sistema: 'MGG',
    hoja: 'MINERAL',
    hojaLabel: 'Mineral Group Guayana',
    idControl: 'REI-002',
    fechaFactura: '2026-11-19',
    facturaNumero: '00005491',
    controlNumero: 'Z7C7037894',
    facturaControlRaw: '00005491/ Z7C7037894',
    proveedor: 'AUTOMERCADO MAXICONSUMO, CA',
    analista: 'NAZARET SALAZAR',
    codigoOc: 'OC-2026-0271',
    facturaFiscal: 'Recibido',
    fechaPago: '2026-11-19',
    montoFacturaBs: 46861.62,
    montoPagadoBs: 46861.85,
    revisionSoporte: 'Diferencia',
    diferenciaPagoBs: 0.23,
    retencionIvaBs: 0.00,
    retencionIslrBs: 0.00,
    retencionMunicipalBs: 1171.54,
    totalRetencionesBs: 1171.54,
    montoReintegrarBs: 1171.77,
    quienSolicita: 'Analista de Compras',
    quienEmiteOc: 'NAZARETH ROJAS',
    fechaSolicitud: '2026-12-11',
    estatus: 'En gestión de cobro',
    observaciones: '',
  },
  {
    key: 'MGG-REI-003',
    sistema: 'MGG',
    hoja: 'MINERAL',
    hojaLabel: 'Mineral Group Guayana',
    idControl: 'REI-003',
    fechaFactura: '2026-11-19',
    facturaNumero: '00048744',
    controlNumero: 'Z7C7017969',
    facturaControlRaw: '00048744/ Z7C7017969',
    proveedor: 'AUTOMERCADO MAXICONSUMO, CA',
    analista: 'NAZARET SALAZAR',
    codigoOc: 'OC-2026-0270',
    facturaFiscal: 'Recibido',
    fechaPago: '2026-11-19',
    montoFacturaBs: 112702.78,
    montoPagadoBs: 112703.38,
    revisionSoporte: 'Diferencia',
    diferenciaPagoBs: 0.60,
    retencionIvaBs: 0.00,
    retencionIslrBs: 0.00,
    retencionMunicipalBs: 2817.57,
    totalRetencionesBs: 2817.57,
    montoReintegrarBs: 2818.17,
    quienSolicita: 'Analista de Compras',
    quienEmiteOc: 'NAZARETH ROJAS',
    fechaSolicitud: '2026-12-11',
    estatus: 'En gestión de cobro',
    observaciones: '',
  },
  {
    key: 'MGG-REI-004',
    sistema: 'MGG',
    hoja: 'MINERAL',
    hojaLabel: 'Mineral Group Guayana',
    idControl: 'REI-004',
    fechaFactura: '2026-11-19',
    facturaNumero: '379012',
    controlNumero: '1FC5302450',
    facturaControlRaw: '379012/ 1FC5302450',
    proveedor: 'GRANOS SELECTOS GUAYANA PUERTO ORDAZ, C.A',
    analista: 'NAZARET SALAZAR',
    codigoOc: 'OC-2026-0263',
    facturaFiscal: 'Recibido',
    fechaPago: '2026-11-18',
    montoFacturaBs: 148332.80,
    montoPagadoBs: 148478.97,
    revisionSoporte: 'Diferencia',
    diferenciaPagoBs: 146.17,
    retencionIvaBs: 8321.57,
    retencionIslrBs: 0.00,
    retencionMunicipalBs: 2333.04,
    totalRetencionesBs: 10654.61,
    montoReintegrarBs: 136.17,
    quienSolicita: 'Administración',
    quienEmiteOc: 'NAZARETH ROJAS',
    fechaSolicitud: '2026-12-11',
    estatus: 'Reintegrado / Cerrado',
    observaciones: 'ref. # 820765913 bs. 10.664,61',
  },
  {
    key: 'MGG-REI-005',
    sistema: 'MGG',
    hoja: 'MINERAL',
    hojaLabel: 'Mineral Group Guayana',
    idControl: 'REI-005',
    fechaFactura: '2026-12-09',
    facturaNumero: '00016058',
    controlNumero: 'ZZP0000474',
    facturaControlRaw: '00016058/ ZZP0000474',
    proveedor: 'FERRE- MUEBLES EUROPA, CA',
    analista: 'NAZARET SALAZAR',
    codigoOc: 'OC-2026-0285',
    facturaFiscal: 'Recibido',
    fechaPago: '2026-12-09',
    montoFacturaBs: 135698.22,
    montoPagadoBs: 141352.38,
    revisionSoporte: 'Diferencia',
    diferenciaPagoBs: 5654.16,
    retencionIvaBs: 14037.75,
    retencionIslrBs: 0.00,
    retencionMunicipalBs: 2339.62,
    totalRetencionesBs: 16377.37,
    montoReintegrarBs: 22031.53,
    quienSolicita: 'Analista de Compras',
    quienEmiteOc: 'NAZARETH ROJAS',
    fechaSolicitud: '2026-12-12',
    estatus: 'En gestión de cobro',
    observaciones: '',
  },
  {
    key: 'MGG-REI-006',
    sistema: 'MGG',
    hoja: 'MINERAL',
    hojaLabel: 'Mineral Group Guayana',
    idControl: 'REI-006',
    fechaFactura: '2026-12-09',
    facturaNumero: '00003440',
    controlNumero: 'ZZP0025794',
    facturaControlRaw: '00003440/ ZZP0025794',
    proveedor: 'MULTI FERRE WALID, C.A',
    analista: 'NAZARET SALAZAR',
    codigoOc: 'OC-2026-0282',
    facturaFiscal: 'Recibido',
    fechaPago: '2026-12-09',
    montoFacturaBs: 275093.49,
    montoPagadoBs: 275093.48,
    revisionSoporte: 'Diferencia',
    diferenciaPagoBs: -0.01,
    retencionIvaBs: 28457.95,
    retencionIslrBs: 0.00,
    retencionMunicipalBs: 4742.99,
    totalRetencionesBs: 33200.94,
    montoReintegrarBs: 0.00,
    quienSolicita: 'Analista de Compras',
    quienEmiteOc: 'NAZARETH ROJAS',
    fechaSolicitud: '2026-12-12',
    estatus: 'Reintegrado / Cerrado',
    observaciones: 'ref. # 30600152 bs. 33200,93',
  },
  {
    key: 'MGG-REI-007',
    sistema: 'MGG',
    hoja: 'MINERAL',
    hojaLabel: 'Mineral Group Guayana',
    idControl: 'REI-007',
    fechaFactura: '2026-12-11',
    facturaNumero: '00004601',
    controlNumero: 'ZZP0000264',
    facturaControlRaw: '00004601/ ZZP0000264',
    proveedor: 'NEKUIMA FILTROS, C.A',
    analista: 'JAVIER LEIVA',
    codigoOc: 'OC-2026-0298',
    facturaFiscal: 'Recibido',
    fechaPago: '2026-12-10',
    montoFacturaBs: 156904.57,
    montoPagadoBs: 155539.80,
    revisionSoporte: 'Diferencia',
    diferenciaPagoBs: -1364.77,
    retencionIvaBs: 16231.51,
    retencionIslrBs: 0.00,
    retencionMunicipalBs: 3381.56,
    totalRetencionesBs: 19613.07,
    montoReintegrarBs: 0.00,
    quienSolicita: 'Analista de Compras',
    quienEmiteOc: 'JAVIER LEIVA',
    fechaSolicitud: '2026-12-12',
    estatus: 'Reintegrado / Cerrado',
    observaciones: 'ref. # 9560509 bs. 18,248,30',
  },
  {
    key: 'MGG-REI-008',
    sistema: 'MGG',
    hoja: 'MINERAL',
    hojaLabel: 'Mineral Group Guayana',
    idControl: 'REI-008',
    fechaFactura: '2026-12-14',
    facturaNumero: '00003359',
    controlNumero: 'Z7C7035209',
    facturaControlRaw: '00003359/Z7C7035209',
    proveedor: 'SUPER HOME, CA',
    analista: 'NAZARET SALAZAR',
    codigoOc: 'OC-2026-0299',
    facturaFiscal: 'Recibido',
    fechaPago: '2026-12-14',
    montoFacturaBs: 1696920.53,
    montoPagadoBs: 1696947.33,
    revisionSoporte: 'Diferencia',
    diferenciaPagoBs: 26.80,
    retencionIvaBs: 67105.95,
    retencionIslrBs: 0.00,
    retencionMunicipalBs: 40186.15,
    totalRetencionesBs: 107292.10,
    montoReintegrarBs: 107318.90,
    quienSolicita: 'Administración',
    quienEmiteOc: 'NAZARETH ROJAS',
    fechaSolicitud: '2026-11-14',
    estatus: 'En gestión de cobro',
    observaciones: 'Fecha solicitud en Drive: 14/11/2026 (posible errata de 14/12/2026)',
  },

  // ── GT (hoja «Control de Reintegros -GT»: 0 registros en Drive) ──
  // ── GT LA GUAIRA (hoja «Control de Reintegros -GT La G»: 8 registros · total Bs 24.700,11) ──
  {
    key: 'GT-LG-REI-001',
    sistema: 'GT',
    hoja: 'GT_LA_GUAIRA',
    hojaLabel: 'GT La Guaira',
    idControl: 'REI-001',
    fechaFactura: '',
    facturaNumero: '000001',
    controlNumero: '00-000001',
    facturaControlRaw: '000001 / 00-000001',
    proveedor: 'WILLY ARMANDO DE LA RANS PADILLA',
    analista: 'LA GUAIRA',
    codigoOc: 'S/OC',
    facturaFiscal: 'Recibido',
    fechaPago: '',
    montoFacturaBs: 391867.88,
    montoPagadoBs: 391867.88,
    revisionSoporte: 'Cuadra',
    diferenciaPagoBs: 0.00,
    retencionIvaBs: 0.00,
    retencionIslrBs: 3342.34,
    retencionMunicipalBs: 0.00,
    totalRetencionesBs: 3342.34,
    montoReintegrarBs: 3342.34,
    quienSolicita: 'Administración',
    quienEmiteOc: 'COMPRAS LA GUAIRA',
    fechaSolicitud: '2026-12-16',
    estatus: 'En gestión de cobro',
    observaciones: '',
  },
  {
    key: 'GT-LG-REI-002',
    sistema: 'GT',
    hoja: 'GT_LA_GUAIRA',
    hojaLabel: 'GT La Guaira',
    idControl: 'REI-002',
    fechaFactura: '',
    facturaNumero: '000002',
    controlNumero: '00-000002',
    facturaControlRaw: '000002 / 00-000002',
    proveedor: 'WILLY ARMANDO DE LA RANS PADILLA',
    analista: 'LA GUAIRA',
    codigoOc: 'S/OC',
    facturaFiscal: 'Recibido',
    fechaPago: '',
    montoFacturaBs: 350618.63,
    montoPagadoBs: 350618.63,
    revisionSoporte: 'Cuadra',
    diferenciaPagoBs: 0.00,
    retencionIvaBs: 0.00,
    retencionIslrBs: 2986.74,
    retencionMunicipalBs: 0.00,
    totalRetencionesBs: 2986.74,
    montoReintegrarBs: 2986.74,
    quienSolicita: 'Administración',
    quienEmiteOc: 'COMPRAS LA GUAIRA',
    fechaSolicitud: '2026-12-16',
    estatus: 'En gestión de cobro',
    observaciones: '',
  },
  {
    key: 'GT-LG-REI-003',
    sistema: 'GT',
    hoja: 'GT_LA_GUAIRA',
    hojaLabel: 'GT La Guaira',
    idControl: 'REI-003',
    fechaFactura: '',
    facturaNumero: '000003',
    controlNumero: '00-000003',
    facturaControlRaw: '000003 / 00-000003',
    proveedor: 'WILLY ARMANDO DE LA RANS PADILLA',
    analista: 'LA GUAIRA',
    codigoOc: 'S/OC',
    facturaFiscal: 'Recibido',
    fechaPago: '',
    montoFacturaBs: 312747.84,
    montoPagadoBs: 312747.84,
    revisionSoporte: 'Cuadra',
    diferenciaPagoBs: 0.00,
    retencionIvaBs: 0.00,
    retencionIslrBs: 2660.27,
    retencionMunicipalBs: 0.00,
    totalRetencionesBs: 2660.27,
    montoReintegrarBs: 2660.27,
    quienSolicita: 'Administración',
    quienEmiteOc: 'COMPRAS LA GUAIRA',
    fechaSolicitud: '2026-12-16',
    estatus: 'En gestión de cobro',
    observaciones: '',
  },
  {
    key: 'GT-LG-REI-004',
    sistema: 'GT',
    hoja: 'GT_LA_GUAIRA',
    hojaLabel: 'GT La Guaira',
    idControl: 'REI-004',
    fechaFactura: '',
    facturaNumero: '000004',
    controlNumero: '00-000004',
    facturaControlRaw: '000004 / 00-000004',
    proveedor: 'WILLY ARMANDO DE LA RANS PADILLA',
    analista: 'LA GUAIRA',
    codigoOc: 'S/OC',
    facturaFiscal: 'Recibido',
    fechaPago: '',
    montoFacturaBs: 357723.45,
    montoPagadoBs: 357723.45,
    revisionSoporte: 'Cuadra',
    diferenciaPagoBs: 0.00,
    retencionIvaBs: 0.00,
    retencionIslrBs: 3047.99,
    retencionMunicipalBs: 0.00,
    totalRetencionesBs: 3047.99,
    montoReintegrarBs: 3047.99,
    quienSolicita: 'Administración',
    quienEmiteOc: 'COMPRAS LA GUAIRA',
    fechaSolicitud: '2026-12-16',
    estatus: 'En gestión de cobro',
    observaciones: '',
  },
  {
    key: 'GT-LG-REI-005',
    sistema: 'GT',
    hoja: 'GT_LA_GUAIRA',
    hojaLabel: 'GT La Guaira',
    idControl: 'REI-005',
    fechaFactura: '',
    facturaNumero: '000005',
    controlNumero: '00-000005',
    facturaControlRaw: '000005 / 00-000005',
    proveedor: 'WILLY ARMANDO DE LA RANS PADILLA',
    analista: 'LA GUAIRA',
    codigoOc: 'S/OC',
    facturaFiscal: 'Recibido',
    fechaPago: '',
    montoFacturaBs: 424832.78,
    montoPagadoBs: 424832.78,
    revisionSoporte: 'Cuadra',
    diferenciaPagoBs: 0.00,
    retencionIvaBs: 0.00,
    retencionIslrBs: 3626.52,
    retencionMunicipalBs: 0.00,
    totalRetencionesBs: 3626.52,
    montoReintegrarBs: 3626.52,
    quienSolicita: 'Administración',
    quienEmiteOc: 'COMPRAS LA GUAIRA',
    fechaSolicitud: '2026-12-16',
    estatus: 'En gestión de cobro',
    observaciones: '',
  },
  {
    key: 'GT-LG-REI-006',
    sistema: 'GT',
    hoja: 'GT_LA_GUAIRA',
    hojaLabel: 'GT La Guaira',
    idControl: 'REI-006',
    fechaFactura: '',
    facturaNumero: '000006',
    controlNumero: '00-000006',
    facturaControlRaw: '000006 / 00-000006',
    proveedor: 'WILLY ARMANDO DE LA RANS PADILLA',
    analista: 'LA GUAIRA',
    codigoOc: 'S/OC',
    facturaFiscal: 'Recibido',
    fechaPago: '',
    montoFacturaBs: 337272.90,
    montoPagadoBs: 337272.90,
    revisionSoporte: 'Cuadra',
    diferenciaPagoBs: 0.00,
    retencionIvaBs: 0.00,
    retencionIslrBs: 2871.70,
    retencionMunicipalBs: 0.00,
    totalRetencionesBs: 2871.70,
    montoReintegrarBs: 2871.70,
    quienSolicita: 'Administración',
    quienEmiteOc: 'COMPRAS LA GUAIRA',
    fechaSolicitud: '2026-12-16',
    estatus: 'En gestión de cobro',
    observaciones: '',
  },
  {
    key: 'GT-LG-REI-007',
    sistema: 'GT',
    hoja: 'GT_LA_GUAIRA',
    hojaLabel: 'GT La Guaira',
    idControl: 'REI-007',
    fechaFactura: '',
    facturaNumero: '000007',
    controlNumero: '00-000007',
    facturaControlRaw: '000007 / 00-000007',
    proveedor: 'WILLY ARMANDO DE LA RANS PADILLA',
    analista: 'LA GUAIRA',
    codigoOc: 'S/OC',
    facturaFiscal: 'Recibido',
    fechaPago: '',
    montoFacturaBs: 349701.58,
    montoPagadoBs: 349701.58,
    revisionSoporte: 'Cuadra',
    diferenciaPagoBs: 0.00,
    retencionIvaBs: 0.00,
    retencionIslrBs: 2978.84,
    retencionMunicipalBs: 0.00,
    totalRetencionesBs: 2978.84,
    montoReintegrarBs: 2978.84,
    quienSolicita: 'Administración',
    quienEmiteOc: 'COMPRAS LA GUAIRA',
    fechaSolicitud: '2026-12-16',
    estatus: 'En gestión de cobro',
    observaciones: '',
  },
  {
    key: 'GT-LG-REI-008',
    sistema: 'GT',
    hoja: 'GT_LA_GUAIRA',
    hojaLabel: 'GT La Guaira',
    idControl: 'REI-008',
    fechaFactura: '',
    facturaNumero: '000008',
    controlNumero: '00-000008',
    facturaControlRaw: '000008 / 00-000008',
    proveedor: 'WILLY ARMANDO DE LA RANS PADILLA',
    analista: 'LA GUAIRA',
    codigoOc: 'S/OC',
    facturaFiscal: 'Recibido',
    fechaPago: '',
    montoFacturaBs: 373698.37,
    montoPagadoBs: 373698.37,
    revisionSoporte: 'Cuadra',
    diferenciaPagoBs: 0.00,
    retencionIvaBs: 0.00,
    retencionIslrBs: 3185.71,
    retencionMunicipalBs: 0.00,
    totalRetencionesBs: 3185.71,
    montoReintegrarBs: 3185.71,
    quienSolicita: 'Administración',
    quienEmiteOc: 'COMPRAS LA GUAIRA',
    fechaSolicitud: '2026-12-16',
    estatus: 'En gestión de cobro',
    observaciones: '',
  },
];

export function registrosDriveDeSistema(sistema: SistemaDrive): FilaDriveReintegro[] {
  return DATOS_DRIVE_REINTEGROS.filter((r) => r.sistema === sistema);
}

const normTxt = (s?: string | null): string =>
  (s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

const normCodigoOc = (s?: string | null): string => {
  const n = normTxt(s);
  if (!n || n === 'SOC' || n === 'SN' || n === 'SINOC') return '';
  return n;
};

const normNumFactura = (s?: string | null): string => {
  const raw = (s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!raw) return '';
  // Quita ceros a la izquierda para coincidir "000001" con "1" o "00-000001" con "000001".
  const sinCeros = raw.replace(/^0+/, '');
  return sinCeros || '0';
};

const redondear2 = (n: number) => Math.round(n * 100) / 100;

function facturasCoinciden(d: FilaDriveReintegro, s: ReintegroSistemaCruce): boolean {
  const candsDrive = new Set(
    [d.facturaNumero, d.controlNumero].map(normNumFactura).filter(Boolean),
  );
  if (!candsDrive.size) return false;
  return s.facturas.some((f) => {
    const n = normNumFactura(f);
    return Boolean(n && candsDrive.has(n));
  });
}

function proveedoresParecidos(a: string, b: string): boolean {
  const na = normTxt(a);
  const nb = normTxt(b);
  if (!na || !nb) return false;
  if (na.includes(nb) || nb.includes(na)) return true;
  const tokensA = a.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .split(/[^A-Z0-9]+/).filter((t) => t.length >= 4 && !['PARA', 'COMO', 'PUERTO', 'ORDAZ'].includes(t));
  if (!tokensA.length) return false;
  let hits = 0;
  for (const tk of tokensA) if (nb.includes(tk)) hits += 1;
  return hits >= Math.min(2, tokensA.length);
}

function buscarOrdenSistema(
  d: FilaDriveReintegro,
  ordenesRows: OrdenSistemaCruce[],
  usadasOrden: Set<string>,
): { orden: OrdenSistemaCruce; criterio: string } | null {
  const ocDrive = normCodigoOc(d.codigoOc);
  if (ocDrive) {
    const exacta = ordenesRows.find((o) => !usadasOrden.has(o.id) && normCodigoOc(o.codigoOc) === ocDrive);
    if (exacta) return { orden: exacta, criterio: `OC (${d.codigoOc})` };
  }
  const candsDrive = new Set([d.facturaNumero, d.controlNumero].map(normNumFactura).filter(Boolean));
  if (candsDrive.size > 0) {
    const porFac = ordenesRows.find((o) => {
      if (usadasOrden.has(o.id)) return false;
      const n = normNumFactura(o.facturaNumero);
      return Boolean(n && candsDrive.has(n));
    });
    if (porFac) return { orden: porFac, criterio: `Factura (${d.facturaNumero})` };
  }
  const porProvMonto = ordenesRows.find((o) => {
    if (usadasOrden.has(o.id) || o.montoBs <= 0) return false;
    if (!proveedoresParecidos(d.proveedor, o.proveedor)) return false;
    const tol = Math.max(5, d.montoFacturaBs * 0.005);
    return Math.abs(o.montoBs - d.montoFacturaBs) <= tol || Math.abs(o.montoBs - d.montoPagadoBs) <= tol;
  });
  if (porProvMonto) return { orden: porProvMonto, criterio: 'Proveedor + monto' };
  return null;
}

/**
 * Cruza cada registro del Drive contra:
 *   A) Reintegros del sistema (`retencion_reintegros`) → «SISTEMA INTERNO»
 *   B) Órdenes del sistema (`ordenes`) cuando la retención no está registrada en el sistema → «SISTEMA EXTERNO»
 *
 * Devuelve también los reintegros PENDIENTES en sistema que NO aparecen en el Drive.
 */
export function cruzarReintegrosDrive(
  driveRows: FilaDriveReintegro[],
  sistemaRows: ReintegroSistemaCruce[],
  ordenesRows: OrdenSistemaCruce[] = [],
): ResultadoCruceDrive {
  const usados = new Set<string>();
  const usadasOrden = new Set<string>();
  const filas: FilaCruceDrive[] = [];

  for (const d of driveRows) {
    const ocDrive = normCodigoOc(d.codigoOc);
    let match: ReintegroSistemaCruce | null = null;
    let criterioMatch = '';

    // 1. Reintegro interno por código OC
    if (ocDrive) {
      match = sistemaRows.find((s) => !usados.has(s.id) && normCodigoOc(s.codigoOc) === ocDrive) ?? null;
      if (match) criterioMatch = `OC (${d.codigoOc})`;
    }
    // 2. Reintegro interno por número de factura / control
    if (!match) {
      match = sistemaRows.find((s) => !usados.has(s.id) && facturasCoinciden(d, s)) ?? null;
      if (match) criterioMatch = `Factura (${d.facturaNumero})`;
    }
    // 3. Reintegro interno por proveedor + monto (total retenciones o monto a reintegrar ± Bs 1,00)
    if (!match) {
      match = sistemaRows.find((s) => {
        if (usados.has(s.id)) return false;
        if (!proveedoresParecidos(d.proveedor, s.proveedor)) return false;
        const difRet = Math.abs(s.montoBs - d.totalRetencionesBs);
        const difReint = Math.abs(s.montoBs - d.montoReintegrarBs);
        return difRet <= 1 || difReint <= 1;
      }) ?? null;
      if (match) criterioMatch = 'Proveedor + monto';
    }

    // Siempre intentamos validar la OC real en `ordenes` para mostrar estatus, fecha de pago y monto.
    const matchOrden = buscarOrdenSistema(d, ordenesRows, usadasOrden);
    if (matchOrden) usadasOrden.add(matchOrden.orden.id);

    if (!match) {
      if (matchOrden) {
        const difFac = matchOrden.orden.montoBs > 0
          ? redondear2(matchOrden.orden.montoBs - d.montoFacturaBs)
          : null;
        filas.push({
          drive: d,
          sistema: null,
          ordenSistema: matchOrden.orden,
          origenRetencion: 'SISTEMA EXTERNO',
          estadoCruce: 'externo_oc_encontrada',
          etiquetaCruce: 'OC encontrada · SISTEMA EXTERNO',
          criterioMatch: matchOrden.criterio,
          diferenciaMontoBs: difFac,
        });
      } else if (!ocDrive) {
        filas.push({
          drive: d,
          sistema: null,
          ordenSistema: null,
          origenRetencion: 'SISTEMA EXTERNO',
          estadoCruce: 'externo_sin_oc',
          etiquetaCruce: 'S/OC · SISTEMA EXTERNO',
          criterioMatch: 'Sin OC en Drive',
          diferenciaMontoBs: null,
        });
      } else if (ordenesRows.length > 0) {
        filas.push({
          drive: d,
          sistema: null,
          ordenSistema: null,
          origenRetencion: 'SISTEMA EXTERNO',
          estadoCruce: 'externo_oc_no_encontrada',
          etiquetaCruce: 'OC no encontrada · SISTEMA EXTERNO',
          criterioMatch: `OC no hallada (${d.codigoOc})`,
          diferenciaMontoBs: null,
        });
      } else {
        filas.push({
          drive: d,
          sistema: null,
          ordenSistema: null,
          origenRetencion: 'SISTEMA EXTERNO',
          estadoCruce: 'no_en_sistema',
          etiquetaCruce: 'No existe en sistema · SISTEMA EXTERNO',
          criterioMatch: '—',
          diferenciaMontoBs: null,
        });
      }
      continue;
    }

    usados.add(match.id);
    const driveCerrado = d.estatus === 'Reintegrado / Cerrado';
    const sysCerrado = match.status === 'REINTEGRADA';
    const montoRefDrive = driveCerrado && d.montoReintegrarBs === 0
      ? d.totalRetencionesBs
      : d.montoReintegrarBs;
    const difMonto = redondear2(match.montoBs - montoRefDrive);

    if (driveCerrado !== sysCerrado) {
      filas.push({
        drive: d,
        sistema: match,
        ordenSistema: matchOrden?.orden ?? null,
        origenRetencion: 'SISTEMA INTERNO',
        estadoCruce: 'diferencia_estatus',
        etiquetaCruce: `Diferencia estatus (Sis: ${match.status})`,
        criterioMatch,
        diferenciaMontoBs: difMonto,
      });
    } else if (!driveCerrado && Math.abs(difMonto) > 1) {
      filas.push({
        drive: d,
        sistema: match,
        ordenSistema: matchOrden?.orden ?? null,
        origenRetencion: 'SISTEMA INTERNO',
        estadoCruce: 'diferencia_monto',
        etiquetaCruce: 'Diferencia de monto',
        criterioMatch,
        diferenciaMontoBs: difMonto,
      });
    } else {
      filas.push({
        drive: d,
        sistema: match,
        ordenSistema: matchOrden?.orden ?? null,
        origenRetencion: 'SISTEMA INTERNO',
        estadoCruce: sysCerrado ? 'coincide_reintegrada' : 'coincide_pendiente',
        etiquetaCruce: sysCerrado ? 'Coincide · REINTEGRADA' : 'Coincide · PENDIENTE',
        criterioMatch,
        diferenciaMontoBs: difMonto,
      });
    }
  }

  const soloEnSistemaPendientes = sistemaRows.filter(
    (s) => !usados.has(s.id) && s.status !== 'REINTEGRADA',
  );

  return { filas, soloEnSistemaPendientes };
}
