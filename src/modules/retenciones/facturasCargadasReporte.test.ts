import { describe, expect, it } from 'vitest';
import { facturasCargadasMes, tablaFacturasCargadas, totalizarFacturasBuzon } from './facturasCargadasReporte';
import { filtrarPorFechaBuzon, mesCargaBuzon, nombreMesCarga, ordenarCargasBuzon } from './mesesBuzon';
import type { FacturaBuzon } from './facturasBuzon.repository';

const factura = (id: string, createdAt: string, extra: Partial<FacturaBuzon> = {}): FacturaBuzon => ({
  id,
  createdAt,
  empresaId: 'empresa-mgg',
  empresaNombre: 'Mineral Group Guayana, C.A.',
  tipoDocumento: 'factura',
  proveedorNombre: 'Proveedor de prueba',
  proveedorRif: 'J000000000',
  facturaNumero: id,
  facturaControl: null,
  facturaFecha: '2026-10-10',
  montoTotal: 100,
  montoBs: 100,
  moneda: 'Bs',
  tasa: null,
  descripcion: '',
  observaciones: null,
  estatus: 'recibida',
  adjuntos: [],
  createdBy: null,
  updatedAt: null,
  ...extra,
});

describe('mes de carga en Buzón Móvil', () => {
  const noviembre = factura('noviembre', '2026-12-01T02:30:00Z');
  const diciembre = factura('diciembre', '2026-12-01T05:00:00Z');

  it('respeta el corte mensual de Venezuela y la fecha de carga, aunque la factura sea de octubre', () => {
    expect(mesCargaBuzon(noviembre.createdAt)).toBe('2026-11');
    expect(facturasCargadasMes([noviembre, diciembre], '2026-12').map((r) => r.id)).toEqual(['diciembre']);
    expect(facturasCargadasMes([noviembre, diciembre], '2026-11').map((r) => r.id)).toEqual(['noviembre']);
  });

  it('muestra los meses recientes primero sin modificar la lista original', () => {
    const originales = [noviembre, diciembre];
    expect(ordenarCargasBuzon(originales).map((r) => r.id)).toEqual(['diciembre', 'noviembre']);
    expect(originales[0].id).toBe('noviembre');
    expect(nombreMesCarga('2026-12')).toContain('diciembre');
  });

  it('separa empresas, reconoce los identificadores de MGG e incluye pendientes y descartadas', () => {
    const otra = factura('otra', diciembre.createdAt, { empresaId: 'empresa-secundaria' });
    const alias = factura('alias', diciembre.createdAt, { empresaId: 'mgg', estatus: 'retenida' });
    const descartada = factura('descartada', diciembre.createdAt, { estatus: 'descartada' });
    expect(facturasCargadasMes([diciembre, otra, alias, descartada], '2026-12', 'empresa-mgg').map((r) => r.id))
      .toEqual(['alias', 'descartada', 'diciembre']);
    expect(facturasCargadasMes([diciembre, otra], '2026-12', 'empresa-secundaria').map((r) => r.id))
      .toEqual(['otra']);
    expect(totalizarFacturasBuzon([diciembre, descartada]).bs).toBe(100);
  });

  it('exporta tanto la fecha de carga como la fecha de factura y conserva la moneda original', () => {
    const t = tablaFacturasCargadas([diciembre]);
    expect(t.filas[0].slice(0, 2)).toEqual(['2026-12-01', '2026-10-10']);
    expect(t.filas[0].slice(7)).toEqual(['Bs', 100, 'Recibida']);
    expect(facturasCargadasMes([diciembre], 'inválido')).toEqual([]);
  });

  it('filtra por rango desde/hasta tanto por fecha de carga como por fecha de factura', () => {
    const f1 = factura('f1', '2026-12-05T15:00:00Z', { facturaFecha: '2026-11-30' });
    const f2 = factura('f2', '2026-12-02T15:00:00Z', { facturaFecha: '2026-12-02' });
    const f3 = factura('f3', '2026-12-03T15:00:00Z', { facturaFecha: '2026-12-03' });
    expect(filtrarPorFechaBuzon([f1, f2, f3], { desde: '2026-12-02', hasta: '2026-12-03', campoFecha: 'carga' }).map((r) => r.id))
      .toEqual(['f3', 'f2']);
    expect(filtrarPorFechaBuzon([f1, f2, f3], { desde: '2026-11-30', hasta: '2026-12-02', campoFecha: 'factura' }).map((r) => r.id))
      .toEqual(['f2', 'f1']);
    expect(filtrarPorFechaBuzon([f1, f2, f3], { mes: '2026-11', campoFecha: 'factura' }).map((r) => r.id))
      .toEqual(['f1']);
  });
});
