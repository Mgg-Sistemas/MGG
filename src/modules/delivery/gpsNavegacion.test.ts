import { afterEach, describe, expect, it, vi } from 'vitest';
import { gpsReciente, solicitarGps } from './gpsNavegacion';
afterEach(() => vi.useRealTimers());
describe('GPS de navegación', () => {
  it('solo permite recalcular sin otra espera con GPS reciente y preciso', () => {
    expect(gpsReciente({ t: 90000, precision: 20 }, 100000)).toBe(true);
    for (const p of [null, { t: 80000, precision: 20 }, { t: 90000, precision: 200 }, { precision: 20 }, { t: 110000, precision: 10 }]) expect(gpsReciente(p, 100000)).toBe(false);
  });
  it('pide GPS nuevo y conserva la fecha de la lectura real', async () => {
    const geo = { getCurrentPosition: vi.fn((ok: PositionCallback) => ok({ timestamp: 12345, coords: { latitude: 8.2, longitude: -62.7, accuracy: 10, speed: null, heading: null } } as GeolocationPosition)) };
    await expect(solicitarGps(geo)).resolves.toMatchObject({ lat: 8.2, lng: -62.7, t: 12345, precision: 10 });
    expect(geo.getCurrentPosition).toHaveBeenCalledWith(expect.any(Function), expect.any(Function), expect.objectContaining({ maximumAge: 0, timeout: 12000 }));
  });
  it('libera la espera aunque el navegador no llame ningún callback', async () => {
    vi.useFakeTimers();
    const resultado = solicitarGps({ getCurrentPosition: vi.fn() });
    const comprobacion = expect(resultado).rejects.toThrow('GPS tarda');
    await vi.advanceTimersByTimeAsync(12000);
    await comprobacion;
  });
  it('informa permisos denegados y ausencia de GPS', async () => {
    await expect(solicitarGps(null)).rejects.toThrow('GPS no disponible');
    const geo = { getCurrentPosition: vi.fn((_ok: PositionCallback, error?: PositionErrorCallback | null) => error?.({ code: 1 } as GeolocationPositionError)) };
    await expect(solicitarGps(geo)).rejects.toThrow();
  });
});
