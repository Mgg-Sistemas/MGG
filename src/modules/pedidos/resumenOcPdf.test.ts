import { expect, it, vi } from 'vitest';
import type { FilaReporteCompras } from './comprasMoldeable';
import { construirResumenOcCsv, construirResumenOcExcel, construirResumenOcPdf, resumenOc, textoWhatsappResumenOc } from './resumenOcPdf';

vi.mock('@/shared/lib/pdfLogo', () => ({ loadLogoPdfEmpresa: async () => null }));
vi.mock('@/shared/lib/reportePreview', () => ({ previewPdf: vi.fn(), previewExcelArchivo: vi.fn() }));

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

it('resume el anticipo pendiente como único importe a pagar de la cuenta a crédito', async () => {
  const fila = { id: 'a', ambito: 'creditos', tipo_compra: 'orden', codigo: 'OC-2026-001', monto_usd: 8000,
    departamento: 'COMPRAS', proveedor: 'Proveedor de prueba', pagado_usd: 0, anticipo_metodo: 'Transferencia',
    anticipo_usd: 4000, anticipo_pendiente: 'Anticipo pendiente de Tesorería · $ 4.000,00 · Transferencia' } as FilaReporteCompras;
  const raw = (await construirResumenOcPdf([fila], 'Pendientes por pagar')).output();
  expect(resumenOc([fila]).totalOcUsd).toBe(4000);
  for (const texto of ['TOTAL CONSOLIDADO', '$ 4.000,00', 'ANTICIPOS PENDIENTES POR MÉTODO', 'Transferencia',
    'Proveedor de prueba', 'Cuentas a crédito pendientes']) expect(raw).toContain(texto);
  expect(raw).not.toContain('$ 8.000,00');
  expect(raw.match(/\$ 4\.000,00/g)?.length).toBeGreaterThanOrEqual(5);
});

it('ordena OC y CS por correlativo numérico ascendente', () => {
  const filas = ['OC-2026-0292', 'CS-2026-19', 'OC-2026-0285', 'CS-2026-2', 'OC-2026-0288']
    .map((codigo) => ({ id: codigo, codigo, monto_usd: 1, tipo_compra: codigo.startsWith('OC') ? 'orden' : 'servicio' }) as FilaReporteCompras);
  const resultado = resumenOc(filas);
  expect(resultado.ordenes.map((f) => f.codigo)).toEqual(['OC-2026-0285', 'OC-2026-0288', 'OC-2026-0292']);
  expect(resultado.servicios.map((f) => f.codigo)).toEqual(['CS-2026-2', 'CS-2026-19']);
});

it('exporta Resumen de OC y servicios en Excel, CSV (blindado) y WhatsApp', async () => {
  const filas: FilaReporteCompras[] = [
    { id: 'oc-1', tipo_compra: 'orden', codigo: 'OC-2026-0331', fecha: '2026-12-07', proveedor: '=PROV PRUEBA', departamento: 'MANTENIMIENTO', solicitante_nombre: 'KEIMER VALERO', monto_usd: 60.32, pagado_usd: 0, nota_oc: 'Goma D9R' } as FilaReporteCompras,
    { id: 'sd-1', tipo_compra: 'servicio', codigo: 'CS-2026-0052', fecha: '2026-12-07', proveedor: 'TALLER X', departamento: 'FLOTA', solicitante_nombre: 'LUIS', monto_usd: 100, pagado_usd: 20, finalidad_servicio: 'Caja de cambios' } as FilaReporteCompras,
  ];
  const xlsx = await construirResumenOcExcel(filas, 'Pendientes al 07/12/2026', 936.35);
  expect(xlsx.byteLength).toBeGreaterThan(0);

  const csv = construirResumenOcCsv(filas, 936.35);
  expect(csv).toContain('OC-2026-0331');
  expect(csv).toContain("'=PROV PRUEBA");
  expect(csv).toContain('CS-2026-0052');

  const wsp = textoWhatsappResumenOc(filas, 'Pendientes al 07/12/2026', 936.35);
  expect(wsp).toContain('RESUMEN DE OC Y SERVICIOS');
  expect(wsp).toContain('OC-2026-0331');
  expect(wsp).toContain('CS-2026-0052');
  expect(wsp).toContain('TOTAL CONSOLIDADO');
  expect(wsp).not.toContain('\uFE0F');
});
