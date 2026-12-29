/* ============================================================
   MGG · Retenciones · Referencia de Compras y Tesorería
   Lectura estrictamente de SOLO LECTURA sobre los datos que ya
   existen en la orden (`ordenes`) y en el egreso real de caja.
   No modifica Compras ni Tesorería y nunca bloquea la emisión.
   ============================================================ */
import { retencionesDe, type TipoRetencion } from '@/modules/pedidos/retencionesOc';
import type { TipoImpuesto } from '@/modules/libroFiscal/retencionesCalculo';
import type { Orden } from '@/shared/lib/types';
import type { MontoPagado } from './pagoOrden.repository';

export interface ImpuestoReferenciaCompras {
  tipo: TipoImpuesto;
  etiqueta: string;
  pct: number | null;
  monto: number;
  moneda: 'Bs' | 'USD';
}

export interface EstadoTesoreriaReferencia {
  pagada: boolean;
  retencionAplicada: boolean;
  montoDescontado: number | null;
  montoDescontadoBs: number | null;
  moneda: 'Bs' | 'USD';
  pagoReal: MontoPagado | null;
}

export interface ReferenciaComprasTesoreria {
  momento: 'antes' | 'despues' | null;
  impuestos: ImpuestoReferenciaCompras[];
  totalCompras: number;
  monedaOrden: 'Bs' | 'USD';
  tesoreria: EstadoTesoreriaReferencia;
  modalidadSugerida: 'deduccion_pago' | 'espera_reintegro' | null;
}

export type ContrasteTesoreria =
  | { estado: 'sin_pago' }
  | { estado: 'pago_completo'; pagoReal: MontoPagado | null }
  | { estado: 'coincide'; descontado: number; moneda: 'Bs' | 'USD' }
  | { estado: 'difiere'; descontado: number; calculado: number; diferencia: number; moneda: 'Bs' | 'USD' };

const r2 = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;

const MAP_TIPO_MGG: Record<TipoRetencion, { tipo: TipoImpuesto; etiqueta: string }> = {
  IVA: { tipo: 'iva', etiqueta: 'IVA' },
  ISLR: { tipo: 'islr', etiqueta: 'ISLR' },
  ISAE: { tipo: 'municipal', etiqueta: 'ISAE' },
  IGTF: { tipo: 'igtf', etiqueta: 'IGTF' },
};

function normalizarMomento(raw: string | null | undefined): 'antes' | 'despues' | null {
  if (raw === 'antes_de_pagar' || raw === 'antes') return 'antes';
  if (raw === 'despues_de_pagar' || raw === 'despues') return 'despues';
  return null;
}

export function leerReferenciaOrden(
  o: Orden | null | undefined,
  pagoReal?: MontoPagado | null,
): ReferenciaComprasTesoreria | null {
  if (!o) return null;

  const monedaOrden: 'Bs' | 'USD' = o.total_moneda === 'Bs' ? 'Bs' : 'USD';
  const momento = normalizarMomento(o.retencion_momento);
  const lista = retencionesDe(o);

  const impuestos: ImpuestoReferenciaCompras[] = lista.map((r) => ({
    tipo: MAP_TIPO_MGG[r.tipo].tipo,
    etiqueta: MAP_TIPO_MGG[r.tipo].etiqueta,
    pct: r.modo === 'pct' && r.valor > 0 ? r.valor : null,
    monto: r2(r.monto),
    moneda: monedaOrden,
  }));

  const estadoStr = String(o.estado ?? '');
  const pagada = Boolean(
    o.pagada_en
      || o.retencion_pagada
      || estadoStr === 'pagada'
      || estadoStr === 'finalizada'
      || (pagoReal && pagoReal.monto > 0),
  );
  const retBsRaw = (o as { retencion_monto_bs?: number | null }).retencion_monto_bs;
  const montoDescontado = Number(o.retencion_monto) > 0 ? r2(Number(o.retencion_monto)) : null;
  const montoDescontadoBs = Number(retBsRaw) > 0 ? r2(Number(retBsRaw)) : null;
  const retencionAplicada = Boolean(
    o.retencion_aplicada
      || (montoDescontado != null && montoDescontado > 0)
      || (montoDescontadoBs != null && montoDescontadoBs > 0),
  );

  const modalidadSugerida: 'deduccion_pago' | 'espera_reintegro' | null =
    pagada && !retencionAplicada
      ? 'espera_reintegro'
      : momento === 'despues'
        ? 'espera_reintegro'
        : momento === 'antes'
          ? 'deduccion_pago'
          : null;

  return {
    momento,
    impuestos,
    totalCompras: r2(impuestos.reduce((acc, it) => acc + it.monto, 0)),
    monedaOrden,
    tesoreria: {
      pagada,
      retencionAplicada,
      montoDescontado,
      montoDescontadoBs,
      moneda: monedaOrden,
      pagoReal: pagoReal ?? null,
    },
    modalidadSugerida,
  };
}

export function contrastarConTesoreria(
  ref: ReferenciaComprasTesoreria | null,
  totalRetenidoMoneda: number,
  monedaFormulario: 'Bs' | 'USD',
  totalRetenidoBs: number,
): ContrasteTesoreria | null {
  if (!ref) return null;
  if (!ref.tesoreria.pagada) return { estado: 'sin_pago' };
  if (!ref.tesoreria.retencionAplicada) return { estado: 'pago_completo', pagoReal: ref.tesoreria.pagoReal };

  let descontado: number;
  let calculado: number;
  let moneda: 'Bs' | 'USD';

  if (ref.tesoreria.montoDescontadoBs != null && ref.tesoreria.montoDescontadoBs > 0 && totalRetenidoBs > 0) {
    descontado = ref.tesoreria.montoDescontadoBs;
    calculado = r2(totalRetenidoBs);
    moneda = 'Bs';
  } else if (
    ref.tesoreria.montoDescontado != null
    && ref.tesoreria.montoDescontado > 0
    && ref.tesoreria.moneda === monedaFormulario
  ) {
    descontado = ref.tesoreria.montoDescontado;
    calculado = r2(totalRetenidoMoneda);
    moneda = monedaFormulario;
  } else {
    return { estado: 'sin_pago' };
  }

  const diferencia = r2(calculado - descontado);
  if (Math.abs(diferencia) <= 0.05) {
    return { estado: 'coincide', descontado, moneda };
  }
  return { estado: 'difiere', descontado, calculado, diferencia, moneda };
}
