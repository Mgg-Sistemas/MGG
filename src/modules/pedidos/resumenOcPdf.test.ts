import { expect, it, vi } from 'vitest';
import type { FilaReporteCompras } from './comprasMoldeable';
import { construirResumenOcPdf, resumenOc } from './resumenOcPdf';

vi.mock('@/shared/lib/pdfLogo', () => ({ loadLogoPdfEmpresa: async () => null }));
vi.mock('@/shared/lib/reportePreview', () => ({ previewPdf: vi.fn() }));

it('cuenta las OC una sola vez y presenta los datos y la nota en el PDF', async () => {
  const oc = { id: 'a', tipo_compra: 'orden', codigo: 'OC-2026-001', monto_usd: 125.5,
    departamento: 'COCINA', solicitante_nombre: 'MARIA PRUEBA', nota_oc: 'Nota de compra' } as FilaReporteCompras;
  const filas = [oc, oc, { ...oc, id: 'b', codigo: 'SP-2026-002' }];
  expect(resumenOc(filas)).toEqual({ ordenes: [oc], totalUsd: 125.5 });
  const doc = await construirResumenOcPdf(filas, '2026-12-03');
  const raw = doc.output();
  for (const texto of ['OC-2026-001', 'MARIA PRUEBA', 'COCINA', 'Nota de compra', 'Total de OC', 'Reporte de Compras', 'J-50221930-7']) {
    expect(raw).toContain(texto);
  }
  const largo = await construirResumenOcPdf([{ ...oc, nota_oc: 'Detalle de la orden. '.repeat(900) }], '2026-12-03');
  expect(largo.getNumberOfPages()).toBeGreaterThan(1);
});
