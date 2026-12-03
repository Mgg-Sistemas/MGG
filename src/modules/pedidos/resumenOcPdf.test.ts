import { expect, it, vi } from 'vitest';
import type { FilaReporteCompras } from './comprasMoldeable';
import { construirResumenOcPdf, resumenOc } from './resumenOcPdf';

vi.mock('@/shared/lib/pdfLogo', () => ({ loadLogoPdfEmpresa: async () => null }));
vi.mock('@/shared/lib/reportePreview', () => ({ previewPdf: vi.fn() }));

it('cuenta las OC una sola vez y presenta los datos y la nota en el PDF', async () => {
  const oc = { id: 'a', tipo_compra: 'orden', codigo: 'OC-2026-001', monto_usd: 125.5,
    departamento: 'COCINA', solicitante_nombre: 'MARIA PRUEBA', nota_oc: 'Nota de compra' } as FilaReporteCompras;
  const servicio = { ...oc, id: 'sd-c', codigo: 'CS-2026-007', tipo_compra: 'servicio',
    monto_usd: 80, pagado_usd: 15, nota_oc: 'Nota privada de la prueba', finalidad_servicio: 'Mantenimiento de la planta' } as FilaReporteCompras;
  const filas = [oc, oc, { ...oc, id: 'b', codigo: 'SP-2026-002' }, servicio, servicio];
  expect(resumenOc(filas)).toEqual({ ordenes: [oc], servicios: [servicio], totalOcUsd: 125.5, totalServiciosUsd: 65 });
  const doc = await construirResumenOcPdf(filas, '2026-12-03');
  const raw = doc.output();
  for (const texto of ['OC-2026-001', 'MARIA PRUEBA', 'COCINA', 'Nota: Nota de compra', 'Finalidad: Mantenimiento de la planta', 'Total de OC', 'Total de servicios', 'CS-2026-007', 'Reporte de Compras', 'J-50221930-7']) {
    expect(raw).toContain(texto);
  }
  expect(raw).toContain('Nota: Nota privada de la prueba');
  const automatica = 'Orden de servicio OS-2026-0014 · MACHITO BLANCO. 1 pieza(s) con nombre general: al cotizar, elige el producto del inventario o crea uno nuevo.';
  const conNotas = await construirResumenOcPdf([
    { ...servicio, nota_oc: automatica },
    { ...servicio, id: 'sd-d', nota_oc: automatica + '\nConfirmar entrega con Taller.' },
    { ...servicio, id: 'sd-e', nota_oc: 'Orden de servicio OS-2026-0014 · MACHITO BLANCO.' },
  ], '2026-12-03');
  expect(conNotas.output()).toContain('Nota: Confirmar entrega con Taller.');
  expect(conNotas.output()).not.toContain('MACHITO BLANCO');
  expect(conNotas.output()).not.toContain('al cotizar');
  expect(conNotas.output().match(/Nota:/g)).toHaveLength(1);
  const largo = await construirResumenOcPdf([{ ...oc, nota_oc: 'Detalle de la orden. '.repeat(900) }], '2026-12-03');
  expect(largo.getNumberOfPages()).toBeGreaterThan(1);
});

it('separa cuentas a crédito, resume proveedores y muestra el anticipo sin sumarlo al saldo', async () => {
  const fila = { id: 'a', ambito: 'creditos', tipo_compra: 'orden', codigo: 'OC-2026-001', monto_usd: 8000,
    departamento: 'COMPRAS', proveedor: 'Proveedor de prueba', pagado_usd: 0, anticipo_metodo: 'Transferencia',
    anticipo_usd: 4000, anticipo_pendiente: 'Anticipo pendiente de Tesorería · $ 4.000,00 · Transferencia' } as FilaReporteCompras;
  const raw = (await construirResumenOcPdf([fila], 'Pendientes por pagar')).output();
  for (const texto of ['TOTAL CONSOLIDADO', '$ 8.000,00', 'ANTICIPOS PENDIENTES POR MÉTODO', 'Transferencia',
    'Proveedor de prueba', 'Cuentas a crédito pendientes']) expect(raw).toContain(texto);
  expect(raw).not.toContain('$ 12.000,00');
});

it('desglosa un pago mixto y separa lo que todavía no tiene método', async () => {
  const oc = { id: 'mixta', tipo_compra: 'orden', codigo: 'OC-2026-011', monto_usd: 350,
    departamento: 'COMPRAS', proveedor: 'Proveedor de prueba',
    pagos_por_moneda: [{ moneda: 'Bs', monto: 93430, metodo: 'Transferencia' }, { moneda: 'USD', monto: 250, metodo: 'Efectivo' }] } as FilaReporteCompras;
  const os = { id: 'credito', ambito: 'creditos', tipo_compra: 'servicio', codigo: 'CS-2026-021',
    monto_usd: 8000, anticipo_usd: 4000, pagos_por_moneda: [{ moneda: 'USDT', monto: 4000, metodo: 'Binance' }] } as FilaReporteCompras;
  const raw = (await construirResumenOcPdf([oc, os], 'Pendientes por pagar')).output();
  for (const texto of ['RESUMEN DE PAGOS POR MONEDA', 'Bs 93.430,00', '$ 250,00', 'USDT 4.000,00',
    'SALDO SIN MÉTODO INDICADO', '$ 4.000,00', '$ 8.350,00']) expect(raw).toContain(texto);
});
