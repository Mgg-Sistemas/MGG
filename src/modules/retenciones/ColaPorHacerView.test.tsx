import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ColaPorHacerView } from './ColaPorHacerView';
import type { ItemColaPorHacer } from './colaPorHacer';

describe('acciones de la cola de retenciones', () => {
  it.each(['buzon', 'compras_archivo'] as const)('ofrece una sola acción No aplica para %s con varios impuestos', (origen) => {
    const item: ItemColaPorHacer = {
      id: 'fila-1',
      origen,
      empresaId: 'empresa-mgg',
      codigo: 'F-1',
      tipoDocumento: 'Factura',
      proveedorNombre: 'Proveedor de prueba',
      moneda: 'Bs',
      total: 116,
      archivoNombre: 'factura.jpg',
      adjuntosCount: 1,
      impuestosPendientes: ['islr', 'municipal'],
      retencionesCargadasCount: 0,
      totalImpuestosCount: 2,
    };
    const html = renderToStaticMarkup(
      <ColaPorHacerView
        items={[item]}
        loading={false}
        canWrite
        onRegistrarBuzon={vi.fn()}
        onRegistrarArchivo={vi.fn()}
        onRegistrarOrden={vi.fn()}
        onNoAplica={vi.fn()}
        onVerEnLibro={vi.fn()}
      />,
    );
    expect(html.match(/🚫 No aplica/g)).toHaveLength(1);
    expect(html).toContain('Ver en Control de Retenciones');
    expect(html).not.toContain('ISLR: no aplica');
  });
});
