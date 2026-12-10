import { describe, expect, it, vi } from 'vitest';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { columnasCatalogo } from './formatoComprobante';
import { retencionDeMuestra } from './formatoMuestra';
import { CONFIG_RETENCION_DEFECTO } from './retencionesCalculo';
import { aRetencion, filaMggDeNueva } from './retencionesFiscal.repository';
import { anexarPaginasComprobantePdf, valoresDeColumnas } from './comprobanteRetencionPdf';

vi.mock('@/shared/lib/supabase', () => ({ supabase: null }));

describe('impresión real de todas las columnas configurables', () => {
  for (const tipo of ['iva', 'islr', 'municipal', 'regional', 'igtf'] as const) {
    for (const orientacion of ['horizontal', 'vertical'] as const) {
      it(`${tipo} · ${orientacion}: cada celda llega al PDF bajo su encabezado`, async () => {
        const columnas = columnasCatalogo(tipo).map(c => ({ ...c, visible: true }));
        const r = {
          ...retencionDeMuestra(tipo, '2026-12-10'),
          conceptoNombre: 'CONCEPTO DE PRUEBA', contraparteActividadCodigo: 'ACT-77',
          facturaTotal: 1191, exento: 31, sinDerechoCreditoIva: 47,
          impuesto: 160, impuestoCausado: 23, alicuota: 16,
          sustraendo: 5, porcentaje: 2, montoRetenido: 15,
        };
        const doc = await anexarPaginasComprobantePdf(r, {
          ...CONFIG_RETENCION_DEFECTO, razonSocial: 'EMPRESA FICTICIA DE PRUEBA',
          rif: 'J-00000000-0', direccionFiscal: 'Dirección ficticia', email: 'prueba@example.invalid',
        }, { orientacion, columnas, textos: { encabezado: 'MUESTRA SIN VALIDEZ FISCAL' } }, {
          incluirLogo: false, incluirQr: false, modoEjemplar: 'original',
        });
        const tabla = doc.lastAutoTable;
        expect(tabla.columns).toHaveLength(columnas.length);
        const valores = valoresDeColumnas(r);
        columnas.forEach((c, i) => {
          expect(tabla.head[0].cells[i].raw).toBe(c.rotulo);
          expect(tabla.body[0].cells[i].raw, c.campo).toBe(valores[c.campo]);
        });
        expect(doc.getNumberOfPages()).toBe(1);
        if (process.env.RETENCIONES_PDF_PRUEBA_DIR) {
          await mkdir(process.env.RETENCIONES_PDF_PRUEBA_DIR, { recursive: true });
          await writeFile(join(process.env.RETENCIONES_PDF_PRUEBA_DIR, `${tipo}-${orientacion}.pdf`), Buffer.from(doc.output('arraybuffer')));
        }
      });
    }
  }

  it('el registro de BD conserva sus importes, incluido cero', () => {
    const r = aRetencion({ id: 'muestra', tipo: 'ISLR', concepto_literal: 'Concepto registrado',
      monto_total_documento: 1191, monto_exento: 31, monto_sin_derecho_credito_iva: 47,
      base_imponible: 1000, monto_iva_documento: 160, impuesto_causado: 23,
      alicuota: 16, porcentaje: 2, sustraendo: 5, monto_retenido: 15,
      factura_numero: 'F-77', factura_control: 'C-77', factura_fecha: '2026-12-10',
      operacion_numero: 7, contraparte_actividad_codigo: 'ACT-77',
    });
    expect(valoresDeColumnas(r)).toMatchObject({
      factura: 'F-77', control: 'C-77', operacion: '0007', concepto: 'Concepto registrado',
      total_factura: 'Bs 1.191,00', base: 'Bs 1.000,00', exento: 'Bs 31,00',
      sin_derecho: 'Bs 47,00', iva: 'Bs 160,00', causado: 'Bs 23,00',
      sustraendo: 'Bs 5,00', alicuota: '16%', pct: '2%', monto: 'Bs 15,00', actividad_codigo: 'ACT-77',
    });
    expect(aRetencion({ impuesto: 0, alicuota: 0, monto_iva_documento: 160 })).toMatchObject({ impuesto: 0, alicuota: 0 });
  });
});

it('registro MGG conserva los importes independientes hasta las columnas del comprobante', () => {
  const fila = filaMggDeNueva({ tipo: 'municipal', direccion: 'recibida', docKind: 'manual', periodo: '202612', moneda: 'Bs', actor: 'prueba@example.invalid',
    facturaNumero: 'NC-99', tipoDocumento: 'nota_credito', facturaAfectadaNro: 'F-88',
    facturaTotal: 1191, exento: 31, sinDerechoCreditoIva: 47, ivaDocumento: 160,
    impuesto: 0, impuestoCausado: 20, baseImponible: 1000, porcentaje: 2, montoRetenido: 20,
    operacionNumero: 7, claseOperacion: '02-import',
  }, { entero: null, texto: null });
  expect(fila).toMatchObject({ monto_total_documento: 1191, monto_exento: 31, monto_sin_derecho_credito_iva: 47, monto_iva_documento: 160, impuesto_causado: 20 });
  const v = valoresDeColumnas(aRetencion({ ...fila, id: 'muestra' }));
  expect(v).toMatchObject({ total_factura: 'Bs -1.191,00', exento: 'Bs -31,00', sin_derecho: 'Bs -47,00', iva: 'Bs -160,00', causado: 'Bs -20,00', nc: 'NC-99', afectada: 'F-88', operacion: '0007', clase: '02-import' });
});
