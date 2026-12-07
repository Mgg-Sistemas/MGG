import { describe, expect, it, vi } from 'vitest';
import type { Orden } from '@/shared/lib/types';
import type { FilaReporteCompras } from './comprasMoldeable';
import {
  armarBloquesPendientesPuro,
  calcularDiasDeuda,
  construirPendientesBloquesCsv,
  construirPendientesBloquesExcel,
  construirPendientesBloquesPdf,
  formatearInfoCuenta,
} from './reportePendientesBloques';

vi.mock('@/shared/lib/pdfLogo', () => ({
  loadLogoPdfEmpresa: async () => null,
  dibujarLogoPdf: vi.fn(),
  anchoLogoPdf: () => 0,
}));
vi.mock('@/shared/lib/reportePreview', () => ({ previewPdf: vi.fn(), previewExcelArchivo: vi.fn() }));

describe('reportePendientesBloques (SPL · 3 bloques Excel y PDF)', () => {
  it('calcula días de deuda y formatea información bancaria de cuenta', () => {
    const hoy = new Date('2026-12-07T12:00:00Z').getTime();
    expect(calcularDiasDeuda('2026-12-03', hoy)).toBe(4);
    expect(calcularDiasDeuda('2026-12-07', hoy)).toBe(0);
    const info = formatearInfoCuenta(
      [{ metodo: 'transferencia', moneda: 'Bs', monto: 100, datos: { cuenta: '01340348183481087331', nombre: 'FLORIDA', ci: 'J407784420', banco: '0134' } }],
    );
    expect(info).toContain('01340348183481087331');
    expect(info).toContain('RIF J-40778442-0');
    expect(info).toContain('Banesco (0134)');
  });

  it('separa los 3 bloques (Directas, OC y Cuentas por Pagar/Servicios) con subtotales y genera Excel, PDF y CSV', async () => {
    const filas: FilaReporteCompras[] = [
      {
        id: 'cd-11111111-1111-1111-1111-111111111111', ambito: 'ordenes', tipo_compra: 'directa', fecha: '2026-12-05',
        codigo: 'CD-2026-0010', departamento: 'COCINA', proveedor: 'PROVEEDOR DIRECTO', estado: 'por_pagar',
        estado_rotulo: 'Por pagar', clase_estado: 'pendiente', categoria: '', categoria_gasto: 'Insumos',
        nombre_item: '', cantidad: null, moneda_original: 'USD', monto_original: 50, monto_usd: 50, monto_bs: 46817.5,
        pagado_usd: 0, pagado_bs: 0, solicitante_nombre: 'JAIME CAMPOS',
      },
      {
        id: 'oc-22222222-2222-2222-2222-222222222222', ambito: 'ordenes', tipo_compra: 'orden', fecha: '2026-12-07',
        codigo: 'OC-2026-0333', departamento: 'MANTENIMIENTO', proveedor: 'FLORIDA', estado: 'oc_aprobada',
        estado_rotulo: 'Confirmada pagar', clase_estado: 'pendiente', categoria: '', categoria_gasto: null,
        nombre_item: '', cantidad: null, moneda_original: 'USD', monto_original: 1421, monto_usd: 1421, monto_bs: 1330553.35,
        pagado_usd: 0, pagado_bs: 0, solicitante_nombre: 'KEYMER VALERO', nota_oc: 'GRASA INDUSTRIAL D9R',
      },
      {
        id: 'cred-oc-33333333-3333-3333-3333-333333333333', ambito: 'creditos', tipo_compra: 'orden', fecha: '2026-12-01',
        codigo: 'OC-2026-0312', departamento: 'MANTENIMIENTO', proveedor: '=MAYBELL F.P', estado: 'cuenta_abierta',
        estado_rotulo: 'Cuenta abierta', clase_estado: 'pendiente', categoria: '', categoria_gasto: null,
        nombre_item: '', cantidad: null, moneda_original: 'USD', monto_original: 588.12, monto_usd: 588.12, monto_bs: 550686.16,
        pagado_usd: 100, pagado_bs: 0, solicitante_nombre: 'JESUS CAMPOS',
      },
    ];
    const ordenesMap = new Map<string, Orden>([
      ['22222222-2222-2222-2222-222222222222', {
        id: '22222222-2222-2222-2222-222222222222',
        codigo: 'SP-2026-0755',
        oc_codigo: 'OC-2026-0333',
        created_at: '2026-12-07T12:00:00Z',
        metodo_pago: [{ metodo: 'transferencia', moneda: 'Bs', monto: 1421, datos: { cuenta: '01340348183481087331', nombre: 'FLORIDA', ci: 'J407784420', banco: '0134' } }],
      } as unknown as Orden],
    ]);

    const datos = armarBloquesPendientesPuro(filas, [], 936.35, {
      ordenesMap,
      hoyMs: new Date('2026-12-07T12:00:00Z').getTime(),
    });
    expect(datos.directas).toHaveLength(1);
    expect(datos.ordenes).toHaveLength(1);
    expect(datos.cuentasPagar).toHaveLength(1);
    expect(datos.ordenes[0].solicitudCodigo).toBe('SP-2026-0755');
    expect(datos.ordenes[0].infoCuenta).toContain('01340348183481087331');
    expect(datos.cuentasPagar[0].diasDeuda).toBe(6);
    expect(datos.cuentasPagar[0].montoUsd).toBe(488.12);
    expect(datos.totales.generalUsd).toBe(1959.12);

    const xlsx = await construirPendientesBloquesExcel(datos);
    expect(xlsx.byteLength).toBeGreaterThan(0);

    const pdf = await construirPendientesBloquesPdf(datos);
    const pdfRaw = new TextDecoder('latin1').decode(pdf.output('arraybuffer'));
    expect(pdfRaw).toContain('OC-2026-0333');
    expect(pdfRaw).toContain('SP-2026-0755');
    expect(pdfRaw).toContain('OC-2026-0312');

    const csv = construirPendientesBloquesCsv(datos);
    expect(csv).toContain("'=MAYBELL F.P");
    expect(csv).toContain('SP-2026-0755');
  });

  it('omite los bloques vacíos en PDF y Excel (no muestra COMPRAS DIRECTAS si tiene 0 registros)', async () => {
    const soloOc: FilaReporteCompras[] = [{
      id: 'oc-99', ambito: 'ordenes', tipo_compra: 'orden', fecha: '2026-12-07',
      codigo: 'OC-2026-0400', departamento: 'COMPRAS', proveedor: 'PROVEEDOR UNO',
      estado: 'oc_aprobada', estado_rotulo: 'Confirmada pagar', clase_estado: 'pendiente',
      categoria: '', categoria_gasto: null, nombre_item: '', cantidad: null,
      moneda_original: 'USD', monto_original: 250, monto_usd: 250, monto_bs: 234087.5,
      pagado_usd: 0, pagado_bs: 0,
    }];
    const datos = armarBloquesPendientesPuro(soloOc, [], 936.35);
    expect(datos.directas).toHaveLength(0);
    expect(datos.ordenes).toHaveLength(1);
    expect(datos.cuentasPagar).toHaveLength(0);

    const pdf = await construirPendientesBloquesPdf(datos);
    const pdfRaw = new TextDecoder('latin1').decode(pdf.output('arraybuffer'));
    expect(pdfRaw).not.toContain('COMPRAS DIRECTAS');
    expect(pdfRaw).not.toContain('Sin registros pendientes en este bloque');
    expect(pdfRaw).toContain('OC-2026-0400');

    const xlsx = await construirPendientesBloquesExcel(datos);
    expect(xlsx.byteLength).toBeGreaterThan(0);
  });
});
