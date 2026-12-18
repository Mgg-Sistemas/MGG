import { expect, it } from 'vitest';
import { construirControlPermisosPdf } from './controlPermisosPdf';

it('conserva el detalle y la remuneración en un reporte de varias páginas', async () => {
  const detalle = await construirControlPermisosPdf({
    empresa: 'GT', titulo: 'Detalle de permisos por días', subtitulo: '2026 · Elena Pérez',
    columnas: ['Fecha del permiso', 'Días', 'Motivo', 'Remuneración'],
    filas: Array.from({ length: 48 }, (_, i) => ['16-12-2026', '1', `Consulta médica y entrega de recaudos ${i + 1}`,
      i % 2 ? 'Con goce' : 'Sin goce']),
  });
  expect(detalle.getNumberOfPages()).toBeGreaterThan(1);
  expect(detalle.output()).toContain('Con goce');
  expect(detalle.output()).toContain('Sin goce');
  expect(detalle.output()).toContain('recaudos 48');
  if (process.env.PERMISOS_PDF_MUESTRA) {
    const { writeFileSync } = await import('node:fs');
    writeFileSync(process.env.PERMISOS_PDF_MUESTRA, Buffer.from(detalle.output('arraybuffer')));
  }
});

it('genera el resumen anual con los días y el saldo de cada trabajador', async () => {
  const resumen = await construirControlPermisosPdf({
    empresa: 'GT', titulo: 'Resumen anual de permisos por días', subtitulo: '2026 · Referencia interna de 7 días sin goce',
    columnas: ['Trabajador', 'Días solicitados', 'Sin goce', 'Por clasificar', 'Saldo de referencia'],
    filas: [['Elena Pérez', '5', '2', '1', '5'], ['Javier Méndez', '9', '9', '0', 'Excedido en 2']],
  });
  expect(resumen.output()).toContain('Saldo de referencia');
  expect(resumen.output()).toContain('Excedido en 2');
  if (process.env.PERMISOS_PDF_MUESTRA) {
    const { writeFileSync } = await import('node:fs');
    writeFileSync(process.env.PERMISOS_PDF_MUESTRA.replace(/\.pdf$/, '-anual.pdf'), Buffer.from(resumen.output('arraybuffer')));
  }
});
