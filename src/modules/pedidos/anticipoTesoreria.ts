import { supabase } from '@/shared/lib/supabase';
import { getTasaHoy } from '@/modules/tesoreria/tasas.repository';

export * from './formatoAnticipo';
import type { DestinoBinance, MetodoAnticipo, MonedaAnticipo } from './formatoAnticipo';

export async function guardarAnticipoConMetodo(input: {
  id: string; monto: number; moneda: MonedaAnticipo; monedaOrden: MonedaAnticipo;
  metodo: MetodoAnticipo | 'ya_pagado' | '';
  directo?: boolean;
  destino?: DestinoBinance | null;
}) {
  if (input.monto > 0 && !input.metodo) throw new Error('Selecciona el método de pago del anticipo.');
  const tasa = input.monto > 0 && input.moneda !== input.monedaOrden ? Number((await getTasaHoy()).usd) : null;
  const { error } = await supabase.rpc(input.directo ? 'programar_anticipo_servicio_directo' : 'programar_anticipo_orden', {
    p_id: input.id, p_monto: input.monto, p_moneda: input.moneda, p_metodo: input.metodo || null, p_tasa: tasa, p_destino: input.destino ?? null,
  });
  if (error) throw new Error(error.message);
}
