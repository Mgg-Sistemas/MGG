import { describe, expect, it } from 'vitest';
import { EMPRESA_NOMBRE, EMPRESA_RIF } from '@/shared/lib/empresa';
import { CONFIG_RETENCION_DEFECTO, configDesdeFicha, type ConfigRetencion } from './retencionesCalculo';
import type { RetencionPracticada } from './retencionesFiscal.repository';
import {
  cadenaCanonicoFiscal, calcularSha256Hex, generarQrVerificacion, lineaEquivalenteBs, partesComprobante,
  nombreArchivoComprobantePdf, nombreArchivoComprobantesFacturaPdf, normalizarNombreParaArchivo, normalizarNumeroFacturaParaArchivo,
  conceptoFiscalPdf, rotuloColumnaPdf, valoresDeColumnas,
} from './comprobanteRetencionPdf';

// Datos inventados: ninguna empresa, proveedor ni cliente real.
const empresa: ConfigRetencion = {
  ...CONFIG_RETENCION_DEFECTO,
  razonSocial: 'Empresa de Prueba C.A.',
  rif: 'J-00000000-0',
  direccionFiscal: 'Dirección de prueba',
  municipio: 'Municipio de prueba',
  estado: 'Estado de prueba',
};

const retencion = (over: Partial<RetencionPracticada>): RetencionPracticada => ({
  id: 'r1', tipo: 'iva', direccion: 'practicada', estado: 'registrada',
  docKind: 'manual', docId: null, docCodigo: null,
  contraparteId: null, contraparteRif: null, contraparteNombre: null, contraparteSujeto: null,
  facturaNumero: '0001', facturaControl: '00-0001', facturaFecha: '2026-10-05',
  periodo: '202610', quincena: 1, numeroComprobante: '20261000000001',
  conceptoId: null, conceptoNombre: null, moneda: 'Bs', tasa: null,
  baseImponible: 1000, alicuota: 16, impuesto: 160, porcentaje: 75, sustraendo: 0, montoRetenido: 120, montoBs: 120,
  comprobantePath: null, comprobanteNombre: null, observacion: null,
  anulada: false, anuladaMotivo: null, declaradaEn: null, declaradaPor: null, actorName: null, createdAt: '2026-10-05T14:00:00Z', updatedAt: null,
  ...over,
});

/* El comprobante dice quién retuvo y a quién. Cuando la practicamos, el agente
   es la empresa; cuando nos la practicaron, el agente es el cliente y el sujeto
   retenido es la empresa. Con los papeles al revés el comprobante no sirve. */
describe('comprobante de retención · quién es el agente y quién el sujeto', () => {
  it('la que practicamos: el agente es la empresa y el sujeto, el proveedor', () => {
    const p = partesComprobante(retencion({
      direccion: 'practicada', contraparteNombre: 'Proveedor de Prueba C.A.', contraparteRif: 'J-00000002-0',
    }), empresa);
    expect(p.agente[0]).toBe('Empresa de Prueba C.A.');
    expect(p.agente).toContain('RIF: J-00000000-0');
    expect(p.sujeto[0]).toBe('Proveedor de Prueba C.A.');
    expect(p.sujeto).toContain('RIF: J-00000002-0');
  });

  it('la que nos practicaron: el agente es el cliente y el sujeto retenido, la empresa', () => {
    const p = partesComprobante(retencion({
      direccion: 'recibida', contraparteNombre: 'Cliente de Prueba S.A.', contraparteRif: 'J-00000003-0',
    }), empresa);
    expect(p.agente[0]).toBe('Cliente de Prueba S.A.');
    expect(p.agente).toContain('RIF: J-00000003-0');
    expect(p.sujeto[0]).toBe('Empresa de Prueba C.A.');
    expect(p.sujeto).toContain('RIF: J-00000000-0');
  });

  it('multi-empresa: con la config de una empresa NO-GT, el agente es ESA empresa', () => {
    // La config sale de la ficha de la empresa (Fase C-1): el comprobante la usa como agente.
    const configMto = configDesdeFicha(CONFIG_RETENCION_DEFECTO, {
      rif: 'J-50000000-0', nombre: 'Minería Tin Oxide, C.A.', direccionFiscal: 'Zona Industrial', municipio: 'Caroní', estado: 'Bolívar',
      esAgenteRetencionIva: true,
    });
    const p = partesComprobante(retencion({
      direccion: 'practicada', contraparteNombre: 'Proveedor de Prueba C.A.', contraparteRif: 'J-00000002-0',
    }), configMto);
    expect(p.agente[0]).toBe('Minería Tin Oxide, C.A.');
    expect(p.agente).toContain('RIF: J-50000000-0');
    expect(p.agente).toContain('Caroní · Bolívar');
  });

  it('el tipo de sujeto va con el sujeto retenido, nunca con el agente', () => {
    const recibida = partesComprobante(retencion({
      tipo: 'islr', direccion: 'recibida', contraparteNombre: 'Cliente de Prueba S.A.', contraparteRif: 'J-00000003-0',
      contraparteSujeto: 'pj_domiciliada',
    }), empresa);
    expect(recibida.agente).not.toContain('Persona jurídica domiciliada');
    const practicada = partesComprobante(retencion({
      tipo: 'islr', direccion: 'practicada', contraparteNombre: 'Persona de Prueba', contraparteRif: 'V-00000004-0',
      contraparteSujeto: 'pn_residente',
    }), empresa);
    expect(practicada.sujeto).toContain('Persona natural residente');
  });

  it('sin datos en Parámetros, el agente es la empresa de empresa.ts; nada escrito a mano', () => {
    const p = partesComprobante(retencion({}), { ...CONFIG_RETENCION_DEFECTO, razonSocial: null, rif: null });
    expect(p.agente[0]).toBe(EMPRESA_NOMBRE);
    expect(p.agente).toContain(`RIF: ${EMPRESA_RIF}`);
  });
});

describe('el equivalente en bolívares', () => {
  it('en divisas, dice cuánto es en Bs y con qué tasa', () => {
    expect(lineaEquivalenteBs({ moneda: 'USD', montoBs: 365, tasa: 36.5 })).toContain('Bs 365,00');
  });

  it('en Bs, o sin equivalente, no agrega nada', () => {
    expect(lineaEquivalenteBs({ moneda: 'Bs', montoBs: 120, tasa: null })).toBeNull();
    expect(lineaEquivalenteBs({ moneda: 'USD', montoBs: null, tasa: null })).toBeNull();
  });

  it('valoresDeColumnas convierte importes en USD a Bs cuando hay tasa BCV', () => {
    const fila = valoresDeColumnas({
      id: '1',
      tipo: 'iva',
      direccion: 'practicada',
      estado: 'registrada',
      docKind: 'oc',
      docId: null,
      docCodigo: null,
      contraparteId: null,
      contraparteNombre: 'PROV',
      contraparteRif: 'J-1',
      contraparteSujeto: 'pj_domiciliada',
      facturaNumero: '000123',
      facturaFecha: '2026-12-22',
      facturaControl: '00-001',
      tipoDocumento: 'factura',
      facturaAfectadaNro: null,
      facturaTotal: 121.86,
      exento: 0,
      baseImponible: 105.05,
      alicuota: 16,
      impuesto: 16.81,
      sustraendo: 0,
      porcentaje: 75,
      montoRetenido: 12.61,
      moneda: 'USD',
      tasa: 948.46,
      montoBs: 11960.08,
      conceptoId: null,
      conceptoNombre: 'IVA',
      contraparteActividadCodigo: null,
      periodo: '202612',
      quincena: 2,
      numeroComprobante: '20261200000320',
      comprobantePath: null,
      comprobanteNombre: null,
      anulada: false,
      anuladaMotivo: null,
      anuladaEn: null,
      createdAt: '2026-12-22',
      actor: 'test',
      actorName: 'Test',
      observacion: null,
      declaradaEn: null,
      declaradaPor: null,
      updatedAt: null,
    } as Parameters<typeof valoresDeColumnas>[0]);
    expect(fila.base).toContain('Bs');
    expect(fila.monto).toContain('Bs');
    expect(fila.monto).toContain('11.960,08');
  });

  it('separa concepto_codigo (Decreto 1.808) de actividad_codigo (ISAE municipal) e ignora UUID crudos', () => {
    const islr = valoresDeColumnas(retencion({
      tipo: 'islr',
      conceptoId: '055:pj_domiciliada',
      contraparteActividadCodigo: '3.3.21',
    }));
    expect(islr.concepto_codigo).toBe('055');
    expect(islr.actividad_codigo).toBe('3.3.21');

    const conUuid = valoresDeColumnas(retencion({
      tipo: 'islr',
      conceptoId: '12345678-1234-1234-1234-1234567890ab',
      conceptoCodigo: null,
    }));
    expect(conUuid.concepto_codigo).toBe('—');
  });
});

describe('dirección fiscal del sujeto retenido', () => {
  it('incluye la dirección fiscal del sujeto retenido cuando está provista', () => {
    const p = partesComprobante(retencion({
      contraparteNombre: 'Proveedor Ejemplo C.A.',
      contraparteRif: 'J-12345678-9',
      contraparteDireccion: 'Zona Industrial 321, Galpón 5, Puerto Ordaz',
    }), empresa);
    expect(p.sujeto).toContain('Zona Industrial 321, Galpón 5, Puerto Ordaz');
  });
});

describe('verificación digital fiscal (PA 0084 / 0093)', () => {
  it('genera la cadena canónica con los datos formales de la retención', () => {
    const c = cadenaCanonicoFiscal(retencion({
      tipo: 'iva',
      facturaNumero: '0001',
      baseImponible: 1000,
      montoRetenido: 120,
      contraparteRif: 'J-12345678-9',
    }), empresa);
    expect(c).toContain('SENIAT|RET|IVA|J-00000000-0|20261000000001|2026-10-05|J-12345678-9|FACT:0001|Bs|1000.00|120.00|VALIDA');
  });

  it('refleja notas de crédito con su documento afectado y retenciones anuladas en la cadena canónica', () => {
    const nc = cadenaCanonicoFiscal(retencion({
      tipo: 'iva',
      tipoDocumento: 'nota_credito',
      facturaNumero: 'NC-005',
      facturaAfectadaNro: 'FAC-099',
      baseImponible: 500,
      montoRetenido: 60,
    }), empresa);
    expect(nc).toContain('NC:NC-005:AF:FAC-099');
    expect(nc).toContain('|VALIDA');

    const anulada = cadenaCanonicoFiscal(retencion({
      anulada: true,
      anuladaMotivo: 'Error en cálculo',
    }), empresa);
    expect(anulada).toContain('|ANULADA');
  });

  it('calcula el hash SHA-256 de forma determinista y con 64 caracteres hex', async () => {
    const hash = await calcularSha256Hex('SENIAT|PRUEBA');
    expect(hash).toHaveLength(64);
    expect(/^[0-9a-f]+$/.test(hash)).toBe(true);
    const hash2 = await calcularSha256Hex('SENIAT|PRUEBA');
    expect(hash).toBe(hash2);
  });

  it('genera un DataURL de código QR válido', async () => {
    const qr = await generarQrVerificacion('SENIAT|PRUEBA');
    expect(qr).toMatch(/^data:image\/png;base64,/);
  });
});

describe('emisión de ejemplares · Original y Copia (Providencia SNAT/2025/000054 IVA / Art. 24 D. 1808)', () => {
  it('modo "ambos" emite 2 páginas consecutivas (Página 1: Original, Página 2: Copia)', async () => {
    const { anexarPaginasComprobantePdf } = await import('./comprobanteRetencionPdf');
    const r = retencion({ tipo: 'iva', numeroComprobante: '20261000000001' });
    const doc = await anexarPaginasComprobantePdf(r, empresa, null, { modoEjemplar: 'ambos', incluirLogo: false, incluirQr: false });
    expect(doc.getNumberOfPages()).toBe(2);
  });

  it('modo "original" emite exactamente 1 página', async () => {
    const { anexarPaginasComprobantePdf } = await import('./comprobanteRetencionPdf');
    const r = retencion({ tipo: 'iva', numeroComprobante: '20261000000001' });
    const doc = await anexarPaginasComprobantePdf(r, empresa, null, { modoEjemplar: 'original', incluirLogo: false, incluirQr: false });
    expect(doc.getNumberOfPages()).toBe(1);
  });

  it('modo "copia" emite exactamente 1 página', async () => {
    const { anexarPaginasComprobantePdf } = await import('./comprobanteRetencionPdf');
    const r = retencion({ tipo: 'iva', numeroComprobante: '20261000000001' });
    const doc = await anexarPaginasComprobantePdf(r, empresa, null, { modoEjemplar: 'copia', incluirLogo: false, incluirQr: false });
    expect(doc.getNumberOfPages()).toBe(1);
  });

  it('cuando imprimirOriginalYCopia es false, emite exactamente 1 página en formato estándar sin badge', async () => {
    const { anexarPaginasComprobantePdf } = await import('./comprobanteRetencionPdf');
    const r = retencion({ tipo: 'iva', numeroComprobante: '20261000000001' });
    const doc = await anexarPaginasComprobantePdf(r, empresa, null, {
      imprimirOriginalYCopia: false,
      incluirLogo: false,
      incluirQr: false,
    });
    expect(doc.getNumberOfPages()).toBe(1);
  });

  it('modo "estandar" emite 1 página única', async () => {
    const { anexarPaginasComprobantePdf } = await import('./comprobanteRetencionPdf');
    const r = retencion({ tipo: 'iva', numeroComprobante: '20261000000001' });
    const doc = await anexarPaginasComprobantePdf(r, empresa, null, {
      modoEjemplar: 'estandar',
      incluirLogo: false,
      incluirQr: false,
    });
    expect(doc.getNumberOfPages()).toBe(1);
  });

  it('consultarElementosDigitales reporta tieneFirma false cuando no hay firma cargada', async () => {
    const { consultarElementosDigitales } = await import('./comprobanteRetencionPdf');
    const disp = await consultarElementosDigitales();
    expect(disp.tieneFirma).toBe(false);
  });
});

describe('correos en comprobante · empresa (configurable) y proveedor (si existe)', () => {
  it('incluye el correo configurable de la empresa en el agente (practicada)', () => {
    const cfgConEmail: ConfigRetencion = { ...empresa, email: 'tributos@empresa.com' };
    const p = partesComprobante(retencion({ direccion: 'practicada' }), cfgConEmail);
    expect(p.agente).toContain('Correo: tributos@empresa.com');
  });

  it('incluye el correo del proveedor en el sujeto si existe', () => {
    const p = partesComprobante(retencion({
      direccion: 'practicada',
      contraparteEmail: 'contacto@proveedor.com',
    }), empresa);
    expect(p.sujeto).toContain('Correo: contacto@proveedor.com');
  });

  it('no incluye correo en el sujeto si el proveedor no tiene correo registrado', () => {
    const p = partesComprobante(retencion({
      direccion: 'practicada',
      contraparteEmail: null,
    }), empresa);
    expect(p.sujeto.some((s) => s.startsWith('Correo:'))).toBe(false);
  });

  it('en retención recibida invierte los roles manteniendo el correo correspondiente', () => {
    const cfgConEmail: ConfigRetencion = { ...empresa, email: 'tributos@empresa.com' };
    const p = partesComprobante(retencion({
      direccion: 'recibida',
      contraparteEmail: 'facturacion@cliente.com',
    }), cfgConEmail);
    // El agente es el cliente externo
    expect(p.agente).toContain('Correo: facturacion@cliente.com');
    // El sujeto es la empresa
    expect(p.sujeto).toContain('Correo: tributos@empresa.com');
  });
});

describe('nombre de archivo para imprimir comprobantes de retención', () => {
  it('ejemplo solicitado: ComprobanteDeRetencion_ISLR_MaquinaEjemplarCA_00001.pdf', () => {
    const r = retencion({
      tipo: 'islr',
      contraparteNombre: 'Máquina Ejemplar, C.A.',
      facturaNumero: '00001',
    });
    expect(nombreArchivoComprobantePdf(r)).toBe('ComprobanteDeRetencion_ISLR_MaquinaEjemplarCA_00001.pdf');
  });

  it('normaliza nombres en mayúsculas sostenidas y siglas comerciales (C.A., S.A., SRL)', () => {
    expect(normalizarNombreParaArchivo('MÁQUINA EJEMPLAR, C.A.')).toBe('MaquinaEjemplarCA');
    expect(normalizarNombreParaArchivo('AUTOMERCADO MAXICONSUMO, C.A.')).toBe('AutomercadoMaxiconsumoCA');
    expect(normalizarNombreParaArchivo('INVERSIONES LOS PINOS 2026 S.A.')).toBe('InversionesLosPinos2026SA');
    expect(normalizarNombreParaArchivo('SERVICIOS MINEROS SRL')).toBe('ServiciosMinerosSRL');
    expect(normalizarNombreParaArchivo(null)).toBe('SinProveedor');
  });

  it('normaliza número de factura o usa respaldo si no existe', () => {
    expect(normalizarNumeroFacturaParaArchivo(' 00001 ')).toBe('00001');
    expect(normalizarNumeroFacturaParaArchivo('FACT-2026-99')).toBe('FACT-2026-99');
    expect(normalizarNumeroFacturaParaArchivo(null, '20261100000001')).toBe('20261100000001');
    expect(normalizarNumeroFacturaParaArchivo(null, null)).toBe('0000');
  });

  it('comprobante de IVA con formato estructurado', () => {
    const r = retencion({
      tipo: 'iva',
      contraparteNombre: 'Inversiones Los Pinos 2026, C.A.',
      facturaNumero: '00452',
    });
    expect(nombreArchivoComprobantePdf(r)).toBe('ComprobanteDeRetencion_IVA_InversionesLosPinos2026CA_00452.pdf');
  });

  it('lote de comprobantes de una misma factura con múltiples impuestos', () => {
    const r1 = retencion({ tipo: 'iva', contraparteNombre: 'Máquina Ejemplar, C.A.', facturaNumero: '00001' });
    const r2 = retencion({ tipo: 'islr', contraparteNombre: 'Máquina Ejemplar, C.A.', facturaNumero: '00001' });
    expect(nombreArchivoComprobantesFacturaPdf('00001', [r1, r2])).toBe('ComprobanteDeRetencion_IVA_ISLR_MaquinaEjemplarCA_00001.pdf');
  });
});

describe('aislamiento multi-empresa de logos institucionales', () => {
  it('para una empresa receptora distinta de MGG sin logo propio nunca estampa el logo de MGG', async () => {
    const { cargarElementosDigitales, consultarElementosDigitales } = await import('./comprobanteRetencionPdf');
    const elem = await cargarElementosDigitales('2026-11-27', 'empresa-ext-desconocida');
    expect(elem.firmaDataUrl).toBeNull();
    expect(elem.selloDataUrl).toBeNull();
    expect(elem.logoDataUrl).toBeNull();

    const disp = await consultarElementosDigitales('2026-11-27', 'empresa-ext-desconocida');
    expect(disp.tieneLogo).toBe(false);
    expect(disp.tieneFirma).toBe(false);
    expect(disp.tieneSello).toBe(false);
  });

  it('para una empresa con logo propio registrado devuelve su propio logo y no el de MGG', async () => {
    const { cargarElementosDigitales } = await import('./comprobanteRetencionPdf');
    const { guardarLogoEnConfig } = await import('@/modules/retenciones/empresasReceptoras.repository');
    const mockLogoPropio = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    await guardarLogoEnConfig('empresa-test-logo', 'test_logo', 'J-99999999-9', mockLogoPropio);

    const elem = await cargarElementosDigitales('2026-11-27', 'empresa-test-logo');
    expect(elem.logoDataUrl).toBe(mockLogoPropio);
    expect(elem.firmaDataUrl).toBeNull();
    expect(elem.selloDataUrl).toBeNull();
  });
});

describe('conceptoFiscalPdf · concepto tributario legal en comprobante (Decreto 1808)', () => {
  it('en ISLR sustituye descripciones de partida como "MANO DE OBRA" por el concepto fiscal oficial', () => {
    const r = retencion({ tipo: 'islr', conceptoNombre: 'MANO DE OBRA' });
    expect(conceptoFiscalPdf(r)).toBe('Servicios (contratistas y subcontratistas)');
  });

  it('en ISLR si viene null o vacío usa Servicios (contratistas y subcontratistas)', () => {
    const r = retencion({ tipo: 'islr', conceptoNombre: null });
    expect(conceptoFiscalPdf(r)).toBe('Servicios (contratistas y subcontratistas)');
  });

  it('en ISLR respeta un concepto fiscal formal existente', () => {
    const r = retencion({ tipo: 'islr', conceptoNombre: 'Honorarios profesionales' });
    expect(conceptoFiscalPdf(r)).toBe('Honorarios profesionales');
  });

  it('en IVA usa el concepto propio o SERVICIOS por defecto', () => {
    const r1 = retencion({ tipo: 'iva', conceptoNombre: null });
    expect(conceptoFiscalPdf(r1)).toBe('SERVICIOS');
    const r2 = retencion({ tipo: 'iva', conceptoNombre: 'COMPRAS' });
    expect(conceptoFiscalPdf(r2)).toBe('COMPRAS');
  });

  it('en ISLR Persona Natural con 1% y sustraendo 35,83 Bs imprime el sustraendo y el monto neto exactos', () => {
    const r = retencion({
      tipo: 'islr',
      porcentaje: 1,
      baseImponible: 337817.14,
      sustraendo: 35.83,
      montoRetenido: 3342.34,
      moneda: 'Bs',
    });
    const fila = valoresDeColumnas(r);
    expect(fila.pct).toBe('1%');
    expect(fila.sustraendo).toBe('Bs 35,83');
    expect(fila.monto).toBe('Bs 3.342,34');
  });

  it('resuelve dinámicamente MONTO TOTAL FACTURA / NOTA DEBITO e IMPUESTO CAUSADO -> IMPUESTO IVA', () => {
    expect(rotuloColumnaPdf({ campo: 'total_factura', rotulo: 'MONTO TOTAL FACTURA / NOTA DEBITO' }, { tipoDocumento: 'factura' }))
      .toBe('MONTO TOTAL FACTURA');
    expect(rotuloColumnaPdf({ campo: 'total_factura', rotulo: 'MONTO TOTAL FACTURA / NOTA DEBITO' }, { tipoDocumento: 'nota_debito' }))
      .toBe('NOTA DEBITO');
    expect(rotuloColumnaPdf({ campo: 'total_factura', rotulo: 'MONTO TOTAL FACTURA' }, { tipoDocumento: 'nota_debito' }))
      .toBe('NOTA DEBITO');
    expect(rotuloColumnaPdf({ campo: 'total_factura', rotulo: 'MONTO TOTAL FACTURA' }, { tipoDocumento: 'nota_credito' }))
      .toBe('MONTO TOTAL FACTURA');
    expect(rotuloColumnaPdf({ campo: 'total_factura', rotulo: 'TOTAL FACTURA' }, { tipoDocumento: 'nota_debito' }))
      .toBe('NOTA DEBITO');
    expect(rotuloColumnaPdf({ campo: 'total_factura', rotulo: 'TOTAL FACTURA' }, { tipoDocumento: 'factura' }))
      .toBe('TOTAL FACTURA');
    expect(rotuloColumnaPdf({ campo: 'iva', rotulo: 'IMPUESTO CAUSADO' }, { tipoDocumento: 'factura' }))
      .toBe('IMPUESTO IVA');
    expect(rotuloColumnaPdf({ campo: 'causado', rotulo: 'IMPUESTO CAUSADO' }, { tipoDocumento: 'factura' }))
      .toBe('IMPUESTO IVA');
  });
});




