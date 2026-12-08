import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getTasaUsdDeFecha } from '@/modules/tesoreria/tasas.repository';
import { consultarTasaFactura } from './tasaFactura';

vi.mock('@/modules/tesoreria/tasas.repository', () => ({ getTasaUsdDeFecha: vi.fn() }));
beforeEach(() => vi.clearAllMocks());

describe('tasa inicial del formulario de retención', () => {
  it('consulta automáticamente la BCV de hoy cuando todavía no hay fecha de factura', async () => {
    vi.mocked(getTasaUsdDeFecha).mockResolvedValue(924.35);
    const r = await consultarTasaFactura('', '2026-12-04');
    expect(getTasaUsdDeFecha).toHaveBeenCalledWith('2026-12-04');
    expect(r.tasa).toBe(924.35);
    expect(r.nota).toContain('valor inicial');
  });

  it('al elegir otra fecha consulta esa fecha, sin conservar la tasa de hoy', async () => {
    vi.mocked(getTasaUsdDeFecha).mockResolvedValueOnce(924.35).mockResolvedValueOnce(800);
    await consultarTasaFactura('', '2026-12-04');
    const r = await consultarTasaFactura('2026-11-26', '2026-12-04');
    expect(getTasaUsdDeFecha).toHaveBeenLastCalledWith('2026-11-26');
    expect(r.tasa).toBe(800);
    expect(r.nota).not.toContain('valor inicial');
  });

  it('si no hay tasa histórica devuelve vacío y no sustituye por la de hoy', async () => {
    vi.mocked(getTasaUsdDeFecha).mockResolvedValue(null);
    expect((await consultarTasaFactura('2026-11-26', '2026-12-04')).tasa).toBeNull();
    expect(getTasaUsdDeFecha).toHaveBeenCalledTimes(1);
  });

  it('conserva la regla de fecha bancaria de la factura y usa hoy para la carga inicial de fin de semana', async () => {
    vi.mocked(getTasaUsdDeFecha).mockResolvedValue(900);
    await consultarTasaFactura('2026-12-05', '2026-12-05');
    expect(getTasaUsdDeFecha).toHaveBeenLastCalledWith('2026-12-07');
    await consultarTasaFactura('', '2026-12-05');
    expect(getTasaUsdDeFecha).toHaveBeenLastCalledWith('2026-12-05');
  });

  it('no acepta una tasa inválida y propaga el error de red para mostrarlo en pantalla', async () => {
    vi.mocked(getTasaUsdDeFecha).mockResolvedValue(0);
    expect((await consultarTasaFactura('', '2026-12-04')).tasa).toBeNull();
    vi.mocked(getTasaUsdDeFecha).mockRejectedValue(new Error('Sin conexión'));
    await expect(consultarTasaFactura('', '2026-12-04')).rejects.toThrow('Sin conexión');
  });
});
