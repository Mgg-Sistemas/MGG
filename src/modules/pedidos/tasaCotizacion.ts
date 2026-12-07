/* ============================================================
   Línea de producto · Cotizaciones · Tasa de trabajo de la oferta
   (Dólar BCV · Euro BCV · USDT / Paralelo · Tasa acordada)

   Unifica la selección visual y el cálculo de conversión a Bolívares (Bs)
   de una cotización para Golden Touch y Mineral Group Guayana.
   ============================================================ */

export type TipoTasaCotizacion = 'usd_bcv' | 'eur_bcv' | 'usdt' | 'acordada';

export interface TasasReferenciaCotizacion {
  /** Bs por 1 USD (BCV). */
  usdBcv: number;
  /** Bs por 1 EUR (BCV). */
  eurBcv: number;
  /** Bs por 1 USDT (Binance P2P / Paralelo). */
  usdt: number;
}

export interface MetadataTasaCotizacion {
  tipo: TipoTasaCotizacion;
  /** Tasa aplicada a la cotización (Bs por unidad de la moneda elegida). */
  tasa_aplicada: number;
  tasa_usd_bcv?: number | null;
  tasa_eur_bcv?: number | null;
  tasa_usdt?: number | null;
}

export interface ConfigTipoTasa {
  tipo: TipoTasaCotizacion;
  emoji: string;
  titulo: string;
  badgeCorto: string;
  codigoMoneda: 'USD' | 'EUR' | 'USDT';
  simbolo: string;
  unidadTasa: string;
  descripcion: string;
}

export const OPCIONES_TASA_COTIZACION: readonly ConfigTipoTasa[] = [
  {
    tipo: 'usd_bcv',
    emoji: '💵',
    titulo: 'Dólar BCV',
    badgeCorto: 'USD BCV',
    codigoMoneda: 'USD',
    simbolo: '$',
    unidadTasa: 'BS/$',
    descripcion: 'Cotización referenciada al dólar oficial BCV',
  },
  {
    tipo: 'eur_bcv',
    emoji: '💶',
    titulo: 'Euro BCV',
    badgeCorto: 'EUR BCV',
    codigoMoneda: 'EUR',
    simbolo: '€',
    unidadTasa: 'BS/€',
    descripcion: 'Cotización referenciada al euro oficial BCV',
  },
  {
    tipo: 'usdt',
    emoji: '🪙',
    titulo: 'USDT / Paralelo',
    badgeCorto: 'USDT',
    codigoMoneda: 'USDT',
    simbolo: 'USDT',
    unidadTasa: 'BS/USDT',
    descripcion: 'Cotización referenciada a USDT / mercado P2P',
  },
  {
    tipo: 'acordada',
    emoji: '✏️',
    titulo: 'Tasa acordada',
    badgeCorto: 'Acordada',
    codigoMoneda: 'USD',
    simbolo: '$',
    unidadTasa: 'BS/$',
    descripcion: 'Tasa personalizada pactada con el proveedor',
  },
] as const;

const TIPOS_VALIDOS = new Set<TipoTasaCotizacion>(['usd_bcv', 'eur_bcv', 'usdt', 'acordada']);

export function configTipoTasa(tipo: TipoTasaCotizacion): ConfigTipoTasa {
  return OPCIONES_TASA_COTIZACION.find((o) => o.tipo === tipo) ?? OPCIONES_TASA_COTIZACION[0];
}

export function normalizarTipoTasa(
  valor: unknown,
  fallbackMoneda?: string | null,
): TipoTasaCotizacion {
  if (typeof valor === 'string' && TIPOS_VALIDOS.has(valor as TipoTasaCotizacion)) {
    return valor as TipoTasaCotizacion;
  }
  return fallbackMoneda === 'EUR' ? 'eur_bcv' : 'usd_bcv';
}

export function monedaBaseDeTipoTasa(tipo: TipoTasaCotizacion): 'USD' | 'EUR' {
  return tipo === 'eur_bcv' ? 'EUR' : 'USD';
}

export function tasaSugeridaPorTipo(
  tipo: TipoTasaCotizacion,
  refs: TasasReferenciaCotizacion,
  tasaAcordadaActual = 0,
): number {
  const num = (v: number) => (Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : 0);
  if (tipo === 'usd_bcv') return num(refs.usdBcv);
  if (tipo === 'eur_bcv') return num(refs.eurBcv);
  if (tipo === 'usdt') return num(refs.usdt);
  return num(tasaAcordadaActual);
}

/** Convierte un monto en la moneda de la cotización a Bolívares según la tasa elegida. */
export function calcularMontoBs(monto: number, tasaAplicada: number): number {
  const m = Number(monto) || 0;
  const t = Number(tasaAplicada) || 0;
  if (!(m > 0) || !(t > 0)) return 0;
  return Math.round(Number((m * t).toPrecision(15)) * 100) / 100;
}

/** Formatea un número en español venezolano (1.013,25). */
export function formatearNumeroEs(valor: number): string {
  return (Number(valor) || 0).toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** Formatea un monto en Bolívares (ej. Bs 1.013,25). */
export function formatearBs(valor: number): string {
  return `Bs ${formatearNumeroEs(valor)}`;
}

/** Formatea un monto con el símbolo correspondiente al tipo de tasa elegido. */
export function formatearMontoEnTipo(valor: number, tipo: TipoTasaCotizacion): string {
  const cfg = configTipoTasa(tipo);
  const txt = formatearNumeroEs(valor);
  if (cfg.tipo === 'eur_bcv') return `€ ${txt}`;
  if (cfg.tipo === 'usdt') return `USDT ${txt}`;
  return `$ ${txt}`;
}

/** Texto de la píldora superior derecha (ej. "💶 EUR BCV: Bs 1.013,25"). */
export function etiquetaPillTasa(tipo: TipoTasaCotizacion, tasaAplicada: number): string {
  const cfg = configTipoTasa(tipo);
  const t = Number(tasaAplicada) || 0;
  if (t > 0) return `${cfg.emoji} ${cfg.badgeCorto}: ${formatearBs(t)}`;
  return `${cfg.emoji} ${cfg.badgeCorto}: ${tipo === 'acordada' ? 'Definir abajo' : 'Sin tasa'}`;
}

/**
 * Resume la tasa aplicada guardada en una cotización (metadata nueva o legado EUR/USD)
 * para mostrar badges y conversión a Bolívares en comparativas y vistas de detalle.
 */
export function resumenTasaGuardada(params: {
  metadata?: Partial<MetadataTasaCotizacion> | null;
  monedaLegado?: string | null;
  tasaUsdBcv?: number | null;
  tasaEurBcv?: number | null;
}): {
  tipo: TipoTasaCotizacion;
  emoji: string;
  badgeCorto: string;
  titulo: string;
  tasaAplicada: number;
} | null {
  const meta = params.metadata;
  const tipo = normalizarTipoTasa(meta?.tipo, params.monedaLegado);
  const tasaMeta = Number(meta?.tasa_aplicada) || 0;
  const tasaUsd = Number(meta?.tasa_usd_bcv ?? params.tasaUsdBcv) || 0;
  const tasaEur = Number(meta?.tasa_eur_bcv ?? params.tasaEurBcv) || 0;
  const tasaUsdt = Number(meta?.tasa_usdt) || 0;

  let tasaAplicada = tasaMeta;
  if (!(tasaAplicada > 0)) {
    if (tipo === 'eur_bcv') tasaAplicada = tasaEur;
    else if (tipo === 'usdt') tasaAplicada = tasaUsdt;
    else if (tipo === 'usd_bcv') tasaAplicada = tasaUsd;
  }

  // Si no hay metadata explícita y tampoco moneda EUR ni tasa guardada, no inventamos.
  if (!meta?.tipo && params.monedaLegado !== 'EUR' && !(tasaAplicada > 0)) {
    return null;
  }

  const cfg = configTipoTasa(tipo);
  return {
    tipo,
    emoji: cfg.emoji,
    badgeCorto: cfg.badgeCorto,
    titulo: cfg.titulo,
    tasaAplicada,
  };
}
