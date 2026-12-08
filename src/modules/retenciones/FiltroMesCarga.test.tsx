import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FiltroMesCarga, mesAnteriorCarga } from './FiltroMesCarga';

afterEach(() => vi.useRealTimers());

describe('botones visibles para filtrar el buzón', () => {
  it('ofrece mes actual, anterior, todos y un selector para otro mes', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T04:30:00Z'));
    const html = renderToStaticMarkup(<FiltroMesCarga mes="2025-12" onChange={() => {}} />);
    expect(html).toContain('Mes actual');
    expect(html).toContain('Todos los meses');
    expect(html).toContain('type="month"');
    expect(html).toMatch(/aria-pressed="true"[^>]*>Mes anterior/);
  });

  it('el mes anterior funciona también al cambiar de año', () => {
    expect(mesAnteriorCarga('2026-01')).toBe('2025-12');
    expect(mesAnteriorCarga('2026-12')).toBe('2026-11');
  });

  it('muestra campos de rango desde/hasta y selector de criterio de fecha cuando se habilitan', () => {
    const html = renderToStaticMarkup(
      <FiltroMesCarga
        mes=""
        onChange={() => {}}
        desde="2026-12-01"
        hasta="2026-12-03"
        onDesdeChange={() => {}}
        onHastaChange={() => {}}
        campoFecha="factura"
        onCampoFechaChange={() => {}}
      />,
    );
    expect(html).toContain('type="date"');
    expect(html).toContain('2026-12-01');
    expect(html).toContain('2026-12-03');
    expect(html).toContain('Limpiar fechas');
    expect(html).toContain('Fecha de carga');
    expect(html).toContain('Fecha de factura');
    expect(html).toMatch(/aria-pressed="true"[^>]*>.*Fecha de factura/);
    expect(html).toContain('Por fecha de factura, más recientes primero.');
  });
});
