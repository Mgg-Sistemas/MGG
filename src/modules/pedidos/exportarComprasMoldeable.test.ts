/* ============================================================
   Smoke del exportador del reporte moldeable de Compras: que las tres
   salidas puras (Excel/PDF/CSV) se arman sin lanzar con datos mínimos, y
   que el CSV blinda contra «formula injection».
   ============================================================ */
import { describe, expect, it } from 'vitest';
import {
  construirComprasExcel,
  construirComprasCsv,
  construirComprasPdf,
  type MetadatosExportacionCompras,
} from './exportarComprasMoldeable';
import { resumenCompras, CAMPOS_DETALLE_POR_AMBITO, type FilaReporteCompras } from './comprasMoldeable';

function fila(over: Partial<FilaReporteCompras> = {}): FilaReporteCompras {
  return {
    id: 'f1', ambito: 'ordenes', tipo_compra: 'orden', fecha: '2026-11-05',
    codigo: 'OC-1', departamento: 'Mina', proveedor: 'ACME', estado: 'pagada',
    estado_rotulo: 'Pagada', clase_estado: 'finalizada', categoria: '', categoria_gasto: null,
    nombre_item: '', cantidad: null, moneda_original: 'USD', monto_original: 100,
    monto_usd: 100, monto_bs: 4000, pagado_usd: 100, pagado_bs: 4000,
    ...over,
  };
}

const meta: MetadatosExportacionCompras = {
  desde: '2026-11-01', hasta: '2026-11-10', ambito: 'ordenes', agrupacion: 'detallado',
  formato: 'hibrido', mostrarUsd: true, mostrarBs: true, tasaBcv: 40,
};

const filas = [fila(), fila({ id: 'f2', departamento: 'Planta', clase_estado: 'pendiente', monto_usd: 50, monto_bs: 2000, pagado_usd: 0, pagado_bs: 0 })];
const resumen = resumenCompras(filas, [], [{ departamento: 'Mina' }], 40);
const columnas = CAMPOS_DETALLE_POR_AMBITO.ordenes;

describe('exportarComprasMoldeable (smoke)', () => {
  it('construirComprasExcel devuelve bytes legibles', async () => {
    const bytes = await construirComprasExcel(filas, resumen, columnas, meta);
    expect(bytes.byteLength).toBeGreaterThan(0);
  }, 20000);

  it('construirComprasPdf arma un documento con al menos una página', async () => {
    const doc = await construirComprasPdf(filas, resumen, columnas, meta);
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(1);
  });

  it('anexa las fichas paginadas solo al PDF detallado', async () => {
    const ficha = {
      codigo: 'CS-2026-0099', tipo: 'Control de servicio',
      secciones: [
        { titulo: 'Pago', filas: [['Anticipo programado', 'Binance / USDT']] as [string, string][] },
        { titulo: 'Cotizacion elegida', elegida: true, filas: Array.from({ length: 60 }, (_, i): [string, string] => [`Item ${i + 1}`, 'Servicio cotizado']) },
      ],
    };
    const detalle = await construirComprasPdf(filas, resumen, columnas, { ...meta, formato: 'detallado' }, [ficha]);
    const otro = await construirComprasPdf(filas, resumen, columnas, meta, [ficha]);
    expect(detalle.output()).toContain('CS-2026-0099');
    expect(detalle.output()).toContain('Item 60');
    expect(detalle.output()).toContain('Binance / USDT');
    expect(detalle.getNumberOfPages()).toBeGreaterThan(otro.getNumberOfPages());
    expect(otro.output()).not.toContain('CS-2026-0099');
    if (process.env.COMPRAS_PDF_MUESTRA) {
      const { writeFileSync } = await import('node:fs');
      writeFileSync(process.env.COMPRAS_PDF_MUESTRA, Buffer.from(detalle.output('arraybuffer')));
    }
  });

  it('construirComprasCsv blinda las celdas con fórmula', () => {
    const peligrosa = [fila({ proveedor: '=SUM(A1:A2)', departamento: '+CMD', codigo: '-1', nombre_item: '@x' })];
    const csv = construirComprasCsv(peligrosa, columnas, meta);
    expect(csv).toContain("'=SUM(A1:A2)");
    expect(csv).toContain("'+CMD");
    // El código «-1» también se blinda por empezar con '-'.
    expect(csv).toContain("'-1");
  });

  it('construirComprasPdf soporta formato resumen, detallado e híbrido en portrait y landscape', async () => {
    // 1. Resumen en portrait
    const docResumen = await construirComprasPdf(filas, resumen, columnas, { ...meta, formato: 'resumen', orientacion: 'portrait' });
    expect(docResumen.getNumberOfPages()).toBeGreaterThanOrEqual(1);

    // 2. Detallado en landscape
    const docDetallado = await construirComprasPdf(filas, resumen, columnas, { ...meta, formato: 'detallado', orientacion: 'landscape' });
    expect(docDetallado.getNumberOfPages()).toBeGreaterThanOrEqual(1);

    // 3. Híbrido con compras directas, cotizaciones y top items
    const filasHibridas = [
      ...filas,
      fila({ id: 'f3', tipo_compra: 'directa', categoria_gasto: 'Repuestos', monto_usd: 80, monto_bs: 3200 }),
      fila({ id: 'f4', ambito: 'items', nombre_item: 'Filtro de Aceite', cantidad: 5, monto_usd: 120, monto_bs: 4800 }),
    ];
    const resumenHibrido = resumenCompras(filasHibridas, [], [{ departamento: 'Mina' }, { departamento: 'Planta' }], 40);
    const docHibrido = await construirComprasPdf(filasHibridas, resumenHibrido, columnas, { ...meta, formato: 'hibrido' });
    expect(docHibrido.getNumberOfPages()).toBeGreaterThanOrEqual(1);
  });

  it('renderiza ficha completa estilo OC + Tesorería con ítems, anticipo, cuenta abierta y cotizaciones', async () => {
    const fichaCompleta = {
      codigo: 'OC-2026-0330',
      tipo: 'Orden de compra',
      estado: 'Cuenta abierta',
      fecha: '04-12-2026 14:38',
      proveedor: 'MEGAFERRE IRONMOS CA · J-508313496',
      total: '$ 150,00',
      cotizacionesCount: 2,
      ocDetalle: {
        refSolicitud: 'SP-2026-0749',
        fechaSolicitud: '04-12-2026 11:06',
        emitida: '04-12-2026 14:38',
        urgente: true,
        esCuentaAbierta: true,
        llevaAnticipo: true,
        justificacionSeleccion: 'Mejor tiempo de entrega y menor precio total en divisas.',
        proveedorLineas: ['MEGAFERRE IRONMOS CA', 'RIF: J-508313496'],
        solicitudFilas: [['Solicitud (SP / SS)', 'SP-2026-0749 · 04-12-2026 11:06']] as [string, string][],
        itemsOC: [{ num: '1', sku: 'CON-057', nombre: 'BATEA C/BAJANTE', cantidad: '1 UND', unitario: '$ 58,00', subtotal: '$ 58,00', finalidad: 'Baños Mina' }],
        itemsCS: [{ num: '1', parte: 'BOMBA AGUA', descripcion: 'Mantenimiento preventivo', monto: '$ 92,00' }],
        pagoFilas: [['Cuenta abierta', 'Sí · Cuenta abierta / Crédito'], ['Anticipo', 'Sí'], ['Método de pago', 'transferencia · $ 150,00']] as [string, string][],
        abonosFilas: [['04-12-2026 15:00', '$ 50,00 · Kelvin Peña']] as [string, string][],
        cotizaciones: [
          {
            indice: 1, elegida: true, proveedor: 'MEGAFERRE IRONMOS CA', estado: 'Elegida',
            registrada: '04-12-2026 12:10 · Kelvin Peña', decision: '04-12-2026 14:30 · Kelvin Peña',
            precioBcv: '$ 150,00', precioDivisa: '$ 145,00', monedaOriginal: 'USD',
            tasaBcvUsd: '45.50', tasaBcvEur: '', entregaPrometida: '2026-12-05',
            condicionPago: 'Crédito 15 días', anticipo: '$ 50,00', iva: '$ 9,28', igtf: '', descuento: '',
            notas: 'Entrega en mina', motivoDescarte: '', adjuntos: 'cotizacion1.pdf',
            items: [{ num: '1', sku: 'CON-057', nombre: 'BATEA C/BAJANTE', cantidad: '1 UND', unitario: '$ 58,00', subtotal: '$ 58,00', finalidad: '' }],
          },
          {
            indice: 2, elegida: false, proveedor: 'FERRETERIA SUR CA', estado: 'Descartada',
            registrada: '04-12-2026 12:25 · Kelvin Peña', decision: '04-12-2026 14:30 · Kelvin Peña',
            precioBcv: '$ 190,00', precioDivisa: '$ 190,00', monedaOriginal: 'USD',
            tasaBcvUsd: '45.50', tasaBcvEur: '', entregaPrometida: '2026-12-10',
            condicionPago: 'Contado', anticipo: '', iva: '', igtf: '', descuento: '',
            notas: '', motivoDescarte: 'Mayor precio y entrega tardía', adjuntos: '',
            items: [],
          },
        ],
        historialFilas: [['04-12-2026 14:38', 'oc creada · Kelvin Peña']] as [string, string][],
      },
      secciones: [],
    };
    const doc = await construirComprasPdf(filas, resumen, columnas, { ...meta, formato: 'detallado' }, [fichaCompleta]);
    const out = doc.output();
    expect(out).toContain('OC-2026-0330');
    expect(out).toContain('SP-2026-0749');
    expect(out).toContain('ORDEN: URGENTE');
    expect(out).toContain('CUENTA ABIERTA');
    expect(out).toContain('CON ANTICIPO');
    expect(out).toContain('Mejor tiempo de entrega');
    expect(out).toContain('ELEGIDA POR EL ANALISTA');
    expect(out).toContain('Mayor precio y entrega tard');
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(2);
  });

});
