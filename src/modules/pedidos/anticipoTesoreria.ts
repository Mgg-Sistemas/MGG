import { supabase } from '@/shared/lib/supabase';
import { montoMoneda } from '@/shared/lib/format';
import { getTasaHoy } from '@/modules/tesoreria/tasas.repository';

export const METODOS_ANTICIPO = {
  transferencia_bs: 'Transferencia en Bs',
  transferencia_usd: 'Transferencia en USD',
  efectivo_usd: 'Efectivo USD',
  zelle: 'Zelle',
  usdt: 'Binance / USDT',
} as const;

export type MonedaAnticipo = 'USD' | 'Bs';
export type MetodoAnticipo = keyof typeof METODOS_ANTICIPO;
export interface AnticipoProgramado {
  monto: number;
  moneda: MonedaAnticipo;
  metodo: MetodoAnticipo;
  monto_aplicado: number;
  moneda_orden: MonedaAnticipo;
  abonado_base: number;
  tasa?: number | null;
}

export function anticipoPendiente(anticipo: AnticipoProgramado | null | undefined, abonado: number): number {
  if (!anticipo) return 0;
  const restante = Math.max(0, anticipo.monto_aplicado - Math.max(0, abonado - anticipo.abonado_base));
  return Math.round(restante * 100) / 100;
}

export function rotuloAnticipo(anticipo: AnticipoProgramado | null | undefined, abonado: number): string | null {
  const saldo = anticipoPendiente(anticipo, abonado);
  if (!anticipo || !saldo) return null;
  const montoPendiente = Math.round((anticipo.monto * saldo / anticipo.monto_aplicado) * 100) / 100;
  return 'Anticipo pendiente de Tesorería · ' + montoMoneda(montoPendiente, anticipo.moneda) + ' · ' + METODOS_ANTICIPO[anticipo.metodo];
}

export async function guardarAnticipoConMetodo(input: {
  id: string; monto: number; moneda: MonedaAnticipo; monedaOrden: MonedaAnticipo;
  metodo: MetodoAnticipo | 'ya_pagado' | '';
  directo?: boolean;
}) {
  if (input.monto > 0 && !input.metodo) throw new Error('Selecciona el método de pago del anticipo.');
  const tasa = input.monto > 0 && input.moneda !== input.monedaOrden ? Number((await getTasaHoy()).usd) : null;
  const { error } = await supabase.rpc(input.directo ? 'programar_anticipo_servicio_directo' : 'programar_anticipo_orden', {
    p_id: input.id, p_monto: input.monto, p_moneda: input.moneda, p_metodo: input.metodo || null, p_tasa: tasa,
  });
  if (error) throw new Error(error.message);
}
