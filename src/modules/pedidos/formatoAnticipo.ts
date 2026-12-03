import { montoMoneda } from '@/shared/lib/format';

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
  destino?: DestinoBinance | null;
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


export const TIPOS_DESTINO_BINANCE = {
  usuario: 'Usuario / correo en Binance',
  binance_id: 'ID de Binance',
  trc20: 'TRC20 (TRON)',
  erc20: 'ERC20 (Ethereum)',
  bep20: 'BEP20 (BNB Smart Chain)',
} as const;

export type TipoDestinoBinance = keyof typeof TIPOS_DESTINO_BINANCE;
export interface DestinoBinance { tipo: TipoDestinoBinance; valor: string }

export function rotuloDestinoBinance(plan: AnticipoProgramado | null | undefined): string | null {
  if (plan?.metodo !== 'usdt') return null;
  if (!plan.destino?.valor) return 'Destino de Binance por indicar';
  return TIPOS_DESTINO_BINANCE[plan.destino.tipo] + ' · ' + plan.destino.valor;
}

export function saldoTrasAnticipo(plan: AnticipoProgramado, abonado: number, saldo: number): number {
  return Math.max(0, Math.round((saldo - anticipoPendiente(plan, abonado)) * 100) / 100);
}

export function lineasAnticipoWhatsapp(plan: AnticipoProgramado | null | undefined, abonado: number, saldo?: number): string[] {
  const saldoAnticipo = anticipoPendiente(plan, abonado);
  if (!saldoAnticipo || !plan) return [];
  const importe = Math.round((plan.monto * saldoAnticipo / plan.monto_aplicado) * 100) / 100;
  const metodo = [METODOS_ANTICIPO[plan.metodo], rotuloDestinoBinance(plan)].filter(Boolean).join(' · ');
  return [
    '💵 *Anticipo pendiente de Tesorería:* ' + montoMoneda(importe, plan.moneda),
    '💳 *Método de pago:* ' + metodo,
    ...(saldo == null ? [] : ['🧾 *TOTAL PENDIENTE:* ' + montoMoneda(saldoTrasAnticipo(plan, abonado, saldo), plan.moneda_orden) + ' (después del anticipo)']),
  ];
}
