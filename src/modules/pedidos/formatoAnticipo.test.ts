import { expect, it } from 'vitest';
import { lineasAnticipoWhatsapp, type AnticipoProgramado } from './formatoAnticipo';

const plan: AnticipoProgramado = {
  monto: 4000, moneda: 'USD', metodo: 'usdt', monto_aplicado: 4000, moneda_orden: 'USD', abonado_base: 0,
};

it('muestra en WhatsApp el anticipo, su medio y si falta el destino', () => {
  const texto = lineasAnticipoWhatsapp(plan, 0, 8000).join('\n');
  expect(texto).toContain('Anticipo pendiente de Tesorería:* $ 4.000,00');
  expect(texto).toContain('Método de pago:* Binance / USDT · Destino de Binance por indicar');
  expect(texto).toContain('TOTAL PENDIENTE:* $ 4.000,00 (después del anticipo)');
});

it('muestra el destino y solo la parte todavía pendiente', () => {
  const conDestino = { ...plan, destino: { tipo: 'trc20' as const, valor: 'TWJvSRLuLsyKgdftpqKUtAzjBaSpDL9CJ6' } };
  expect(lineasAnticipoWhatsapp(conDestino, 1000).join('\n')).toContain('$ 3.000,00');
  expect(lineasAnticipoWhatsapp(conDestino, 1000)[1]).toContain('TRC20 (TRON)');
  expect(lineasAnticipoWhatsapp(conDestino, 4000)).toEqual([]);
});
