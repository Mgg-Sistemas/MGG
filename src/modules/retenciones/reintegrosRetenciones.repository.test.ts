import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { rpc, from, filas, ordenes, retenciones } = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  filas: vi.fn(),
  ordenes: vi.fn(),
  retenciones: vi.fn(),
}));
vi.mock('@/shared/lib/supabase', () => ({ supabase: { rpc, from } }));
vi.mock('@/shared/lib/todasLasFilas', () => ({ todasLasFilas: filas }));
vi.mock('@/modules/conciliacion/conciliacionEntradas', () => ({ cargarOrdenesEsperandoReintegro: ordenes }));
vi.mock('@/modules/libroFiscal/retencionesFiscal.repository', () => ({ listRetenciones: retenciones }));

import {
  confirmarIngresoRetencion,
  guardarReintegroRetencion,
  listarReintegrosRetenciones,
  registrarReintegroPendiente,
  sincronizarReintegrosRetenciones,
  ingresosParaVincular,
} from './reintegrosRetenciones.repository';
import type { ReintegroRetencion } from './reintegrosRetenciones';

const base: ReintegroRetencion = {
  id: 'local-1',
  empresaId: 'empresa-mgg',
  proveedor: 'Proveedor de prueba',
  facturas: ['F1'],
  fechaEmision: '2026-12-01',
  moneda: 'Bs',
  montoBs: 1234.56,
  tipoRetencion: 'ISLR',
  estado: 'esperando_reintegro',
  registradoEn: '2026-12-01T10:00:00Z',
};

const fila = {
  id: 'bd-1',
  empresa_id: 'empresa-mgg',
  clave_origen: 'local:local-1',
  datos: base,
  orden_id: 'orden-resuelta',
  documento_id: null,
  monto: 1234.56,
  moneda: 'Bs',
  monto_bs: 1234.56,
  monto_usd: null,
  estado: 'pendiente',
  movimiento_id: null,
  caja_id: null,
  cuenta: null,
  referencia: null,
  comprobante_path: null,
  fecha_reintegro: null,
};

let datos: Map<string, string>;
beforeEach(() => {
  vi.clearAllMocks();
  datos = new Map();
  vi.stubGlobal('localStorage', { getItem: (k: string) => datos.get(k) ?? null, setItem: (k: string, v: string) => datos.set(k, v) });
  rpc.mockResolvedValue({ data: fila, error: null });
  filas.mockResolvedValue([]);
  ordenes.mockResolvedValue([]);
  retenciones.mockResolvedValue([]);
});
afterEach(() => vi.unstubAllGlobals());

describe('persistencia y migración de reintegros fiscales', () => {
  it('guarda el importe exacto, la empresa y una clave estable en la base', async () => {
    await guardarReintegroRetencion(base, base);
    expect(rpc).toHaveBeenCalledWith('retencion_reintegro_guardar', expect.objectContaining({
      p_datos: expect.objectContaining({ empresa_id: 'empresa-mgg', monto: 1234.56, monto_bs: 1234.56, clave_origen: 'local:local-1' }),
      p_original: base,
    }));
  });

  it('un guardado sin fila confirmada no se informa como exitoso', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await expect(guardarReintegroRetencion(base)).rejects.toThrow('no confirmó');
  });

  it('conserva la cola local y el respaldo si la red falla después de emitir la retención', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'Sin conexión' } });
    await expect(registrarReintegroPendiente({ ...base, documentoId: 'doc-1' })).rejects.toThrow('Sin conexión');
    const locales = JSON.parse(datos.get('mgg.retenciones.pendientes_reintegro')!);
    expect(locales[0]).toMatchObject({ documentoId: 'doc-1', montoBs: 1234.56 });
    expect(datos.has('mgg.retenciones.reintegros.respaldos.v1')).toBe(true);
  });

  it('migra cada original, incluido el marcado reintegrado, sin borrarlos ni crear ingresos', async () => {
    const historico = { id: 'espera-oc-1', codigoOc: 'OC-1', fechaReintegro: '2026-11-30', referencia: 'R1', cuentaBanco: 'Banco anterior', montoBs: 100.5, registradoEn: '2026-11-30T12:00:00Z' };
    datos.set('mgg.retenciones.reintegros', JSON.stringify([historico]));
    datos.set('mgg.retenciones.pendientes_reintegro', JSON.stringify([base]));
    await sincronizarReintegrosRetenciones();
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc.mock.calls.every(([nombre]) => nombre === 'retencion_reintegro_guardar')).toBe(true);
    expect(rpc.mock.calls[1][1].p_original).toEqual(historico);
    expect(datos.get('mgg.retenciones.reintegros')).toBe(JSON.stringify([historico]));
    expect(datos.get('mgg.retenciones.pendientes_reintegro')).toBe(JSON.stringify([base]));
  });

  it('lista el estado y la orden confirmados por la base, no los datos locales viejos', async () => {
    filas.mockResolvedValue([{ ...fila, estado: 'recibido', movimiento_id: 'mov-1' }]);
    expect((await listarReintegrosRetenciones())[0]).toMatchObject({
      id: 'bd-1',
      ordenId: 'orden-resuelta',
      estado: 'reintegrado',
      movimientoId: 'mov-1',
    });
  });

  it('un correlativo repetido en otra empresa no enlaza la migración a una factura ajena', async () => {
    const local = { ...base, empresaId: 'empresa-otra', numeroComprobante: '0001' };
    datos.set('mgg.retenciones.pendientes_reintegro', JSON.stringify([local]));
    retenciones.mockResolvedValue([
      { empresaId: 'empresa-mgg', numeroComprobante: '0001', documentoId: 'doc-mgg', facturaNumero: 'F1', docKind: 'manual' },
      { empresaId: 'empresa-otra', numeroComprobante: '0001', documentoId: 'doc-otra', facturaNumero: 'F1', docKind: 'manual' },
    ]);
    await sincronizarReintegrosRetenciones();
    expect(rpc.mock.calls[0][1].p_datos).toMatchObject({ empresa_id: 'empresa-otra', documento_id: 'doc-otra' });
  });

  it('consulta la fecha real del movimiento (at), que es la columna de Tesorería', async () => {
    const ingreso = { id: 'm-1', at: '2026-12-01T10:00:00Z', monto: 1234.56, moneda: 'Bs' };
    const q = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({ data: [ingreso], error: null }),
    };
    from.mockReturnValue(q);
    expect(await ingresosParaVincular(base)).toEqual([ingreso]);
    expect(q.select).toHaveBeenCalledWith('id, at, monto, moneda, motivo, caja_id, cuenta');
    expect(q.order).toHaveBeenCalledWith('at', { ascending: false });
  });

  it('una confirmación fallida de Tesorería no se transforma en un guardado local', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'Cuenta inválida' } });
    await expect(confirmarIngresoRetencion('bd-1', {
      cajaId: 'caja',
      cuenta: 'juridica',
      referencia: 'REF1',
      comprobantePath: 'soporte.pdf',
      monto: 1234.56,
      moneda: 'Bs',
      fecha: '2026-12-01',
    })).rejects.toThrow('Cuenta inválida');
    expect(datos.size).toBe(0);
  });
});
