/* ============================================================
   MGG · Tesorería · Tasas de cambio (BCV)
   Tasa oficial del BCV para USD y EUR. La trae una Edge Function
   (`tasa-bcv`) desde una API pública y la cachea por día en `config`
   + historial en `tasa_cambio`. El euro es solo referencial (no hay
   caja en euros). Conversión con la fórmula del BCV, 2 decimales.
   ============================================================ */
import { supabase } from '@/shared/lib/supabase';
import type { MonedaTasa, TasaCambio, TasaHoy, TasaSnapshot } from '@/shared/lib/types';
import {
  infoDiaBancario,
  sincronizarCalendarioBancarioApi,
  diaSemanaNombre,
} from '@/shared/lib/calendarioBancario';

export { diaSemanaNombre };

const CONFIG_KEY = 'tesoreria.tasa_hoy';

/** Redondeo a 2 decimales (se aplica en cada cálculo). */
export function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/** Redondeo a 4 decimales: el Real vale ~5 por dólar y con 2 decimales se perdería más del 1 %. */
export function round4(n: number): number {
  return Math.round((Number(n) || 0) * 10000) / 10000;
}

/** Real brasileño = dólares × tasa (R$ por 1 USD). Ej.: 20 $ × 5,0428 = R$ 100,86. */
export function aReal(usd: number, tasaBrl: number): number {
  return round2((Number(usd) || 0) * (Number(tasaBrl) || 0));
}

/** Dólares = Real brasileño ÷ tasa (R$ por 1 USD). */
export function aDolaresDesdeReal(brl: number, tasaBrl: number): number {
  const t = Number(tasaBrl) || 0;
  if (t <= 0) return 0;
  return round2((Number(brl) || 0) / t);
}

/** Bs = monto extranjero × tasa BCV. */
export function aBs(montoExtranjero: number, tasa: number): number {
  return round2((Number(montoExtranjero) || 0) * (Number(tasa) || 0));
}

/** Monto extranjero = Bs ÷ tasa BCV. */
export function aExtranjero(montoBs: number, tasa: number): number {
  const t = Number(tasa) || 0;
  if (t <= 0) return 0;
  return round2((Number(montoBs) || 0) / t);
}

/** Fecha de hoy (YYYY-MM-DD) en horario de Venezuela. */
export function hoyVE(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(new Date());
}

/** Fecha del día siguiente (YYYY-MM-DD) en horario de Venezuela. */
export function diaSiguienteVE(fechaIso?: string): string {
  const f = fechaIso || hoyVE();
  const d = new Date(`${f}T12:00:00-04:00`);
  d.setDate(d.getDate() + 1);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(d);
}

/** Lee el snapshot guardado en config (puede ser de un día anterior). */
async function leerSnapshot(): Promise<TasaHoy | null> {
  const { data } = await supabase.from('config').select('value').eq('key', CONFIG_KEY).maybeSingle();
  const v = data?.value as { usd?: number; eur?: number; fecha?: string } | undefined;
  if (!v || typeof v.usd !== 'number') return null;
  return { usd: v.usd, eur: typeof v.eur === 'number' ? v.eur : null, fecha: v.fecha ?? null };
}

/**
 * Tasa del día. Si el snapshot no es de hoy, invoca la Edge Function para
 * traerla (cache on-demand: el primer acceso del día la actualiza). Si la
 * API falla, cae a la última tasa conocida para no romper el navbar.
 */
/* ── Cache TTL en memoria para lecturas repetidas (tasa del día / mercado) ──
   Estas dos se piden en casi todos los modales de Tesorería/Compras (conversor,
   pagar, traslado, detalle de caja, compra directa…). Como las tasas cambian
   ~2×/día, un cache corto evita decenas de lecturas/Edge calls al abrir cada
   modal. Los botones "↻ Actualizar" lo invalidan con bustTasasCache(). */
const TASAS_TTL_MS = 60_000;
let _tasaHoyCache: { at: number; val: TasaHoy } | null = null;
let _mercadoCache: { at: number; val: TasasMercado } | null = null;

/** Invalida el cache en memoria de tasas (lo llaman las funciones de refresco).
 *  Emite un evento global para que el chip del navbar (y quien escuche) re-sincronice. */
export function bustTasasCache(): void {
  _tasaHoyCache = null; _mercadoCache = null;
  if (typeof window !== 'undefined') { try { window.dispatchEvent(new Event('mgg:tasas')); } catch { /* SSR/no-DOM */ } }
}

export async function getTasaHoy(): Promise<TasaHoy> {
  if (_tasaHoyCache && Date.now() - _tasaHoyCache.at < TASAS_TTL_MS) return _tasaHoyCache.val;
  const val = await _resolverTasaHoy();
  _tasaHoyCache = { at: Date.now(), val };
  return val;
}

/** Último euro oficial disponible para la fecha efectiva del BCV. */
export async function getEuroBcvVigente(): Promise<number | null> {
  const fecha = infoDiaBancario(hoyVE()).fechaEfectivaBcv;
  const { data, error } = await supabase.from('tasa_cambio')
    .select('tasa').eq('moneda', 'EUR').eq('fuente', 'bcv')
    .lte('fecha', fecha).order('fecha', { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  return data ? Number(data.tasa) : null;
}

async function _resolverTasaHoy(): Promise<TasaHoy> {
  const hoy = hoyVE();
  const info = infoDiaBancario(hoy);
  const fechaEfectiva = info.fechaEfectivaBcv;
  const diaNombre = diaSemanaNombre(fechaEfectiva);

  // Sincronizar en segundo plano si hay conexión
  void sincronizarCalendarioBancarioApi().catch(() => {});

  // 1. Verificación directa en base de datos (`tasa_cambio`):
  //    Regla de la empresa (feriados bancarios / fines de semana / corrección manual):
  //    a) Si hay corrección MANUAL registrada para hoy o para fechaEfectiva, esa manda sobre cualquier otra.
  //    b) Si hoy es feriado bancario / fin de semana, y ya está disponible la tasa del siguiente día hábil (fechaEfectiva), se toma esa.
  //    c) Si hay tasa registrada de hoy.
  let tasaHoyFallback: TasaHoy | null = null;
  let eurManualOverride: number | null = null;
  try {
    const { data: filas, error: errRows } = await supabase
      .from('tasa_cambio')
      .select('fecha, moneda, tasa, fuente')
      .in('moneda', ['USD', 'EUR'])
      .gte('fecha', hoy)
      .lte('fecha', fechaEfectiva)
      .order('fecha', { ascending: false });

    if (!errRows && filas && filas.length > 0) {
      const rows = filas as Array<{ fecha: string; moneda: MonedaTasa; tasa: number; fuente: string }>;

      // a) Corrección manual: si existe en [hoy, fechaEfectiva], toma prioridad absoluta por moneda
      const usdManual = rows.find((r) => r.moneda === 'USD' && r.fuente === 'manual');
      const eurManual = rows.find((r) => r.moneda === 'EUR' && r.fuente === 'manual');
      if (eurManual) eurManualOverride = Number(eurManual.tasa);
      if (usdManual) {
        return {
          usd: Number(usdManual.tasa),
          eur: eurManual ? Number(eurManual.tasa) : null,
          fecha: usdManual.fecha,
          fechaValor: fechaEfectiva,
          esBancario: info.esBancario,
          motivoBancario: info.motivo,
          diaNombre,
          fuente: 'manual',
        };
      }

      // b) Tasa de fechaEfectiva disponible (ej. lunes en fin de semana o martes en feriado bancario)
      const usdEfectiva = rows.find((r) => r.moneda === 'USD' && r.fecha === fechaEfectiva);
      const eurEfectiva = rows.find((r) => r.moneda === 'EUR' && r.fecha === fechaEfectiva);
      const usdHoy = rows.find((r) => r.moneda === 'USD' && r.fecha === hoy);
      const eurHoy = rows.find((r) => r.moneda === 'EUR' && r.fecha === hoy);

      if (usdEfectiva) {
        const valEfectiva = Number(usdEfectiva.tasa);
        const valHoy = usdHoy ? Number(usdHoy.tasa) : 0;
        const usaHoyPorMayor = usdHoy && valHoy > valEfectiva;
        const usdRow = usaHoyPorMayor ? usdHoy : usdEfectiva;
        const eurRow = usaHoyPorMayor ? (eurHoy ?? eurEfectiva) : (eurEfectiva ?? eurHoy);
        return {
          usd: Number(usdRow.tasa),
          eur: eurManualOverride ?? (eurRow ? Number(eurRow.tasa) : null),
          fecha: fechaEfectiva,
          fechaValor: fechaEfectiva,
          esBancario: info.esBancario,
          motivoBancario: info.motivo,
          diaNombre,
          etiquetaBancaria: info.esBancario ? `Tasa efectiva para el ${diaNombre}` : null,
          fuente: eurManualOverride != null ? 'manual' : (usdRow.fuente ?? 'bcv'),
        };
      }

      // c) Tasa registrada de hoy: en días hábiles se retorna directo; en fin de semana/feriado
      //    se guarda como fallback para intentar primero resolver la del próximo día hábil (lunes).
      if (usdHoy) {
        const fallback: TasaHoy = {
          usd: Number(usdHoy.tasa),
          eur: eurManualOverride ?? (eurHoy ? Number(eurHoy.tasa) : null),
          fecha: fechaEfectiva,
          fechaValor: fechaEfectiva,
          esBancario: info.esBancario,
          motivoBancario: info.motivo,
          diaNombre,
          etiquetaBancaria: info.esBancario ? `Tasa efectiva para el ${diaNombre}` : null,
          fuente: eurManualOverride != null ? 'manual' : (usdHoy.fuente ?? 'bcv'),
        };
        if (!info.esBancario) return fallback;
        tasaHoyFallback = fallback;
      }
    }
  } catch { /* si falla la lectura de tabla, continuamos con snapshot/edge */ }

  // 2. Snapshot guardado en config (solo si corresponde a fechaEfectiva; en fin de semana no sirve el del viernes/sábado)
  const snap = await leerSnapshot();
  if (snap && snap.fecha === fechaEfectiva && snap.usd != null) {
    return {
      ...snap,
      eur: eurManualOverride ?? snap.eur ?? null,
      fecha: fechaEfectiva,
      fechaValor: fechaEfectiva,
      esBancario: info.esBancario,
      motivoBancario: info.motivo,
      diaNombre,
      etiquetaBancaria: info.esBancario ? `Tasa efectiva para el ${diaNombre}` : null,
      fuente: eurManualOverride != null ? 'manual' : snap.fuente,
    };
  }

  // 3. Consultar vía Edge Function
  try {
    const { data, error } = await supabase.functions.invoke<
      { ok: true; usd: number; eur: number | null; fecha: string } | { error: string }
    >('tasa-bcv', { body: {} });
    if (!error && data && 'ok' in data) {
      const usdEdge = tasaHoyFallback?.usd != null ? Math.max(data.usd, tasaHoyFallback.usd) : data.usd;
      return {
        usd: usdEdge,
        eur: eurManualOverride ?? data.eur ?? tasaHoyFallback?.eur ?? null,
        fecha: fechaEfectiva,
        fechaValor: fechaEfectiva,
        esBancario: info.esBancario,
        motivoBancario: info.motivo,
        diaNombre,
        etiquetaBancaria: info.esBancario ? `Tasa efectiva para el ${diaNombre}` : null,
        fuente: eurManualOverride != null ? 'manual' : undefined,
      };
    }
  } catch { /* sin conexión / función no desplegada: usamos lo último conocido */ }

  if (tasaHoyFallback) return tasaHoyFallback;

  // 4. Fallback directo a API oficial
  try {
    const res = await fetch('https://ve.dolarapi.com/v1/dolares/oficial', {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      const dataApi = (await res.json()) as { promedio?: number; price?: number };
      const valorUsd = Number(dataApi?.promedio ?? dataApi?.price);
      if (Number.isFinite(valorUsd) && valorUsd > 0) {
        const u = round2(valorUsd);
        void Promise.resolve(supabase.from('config').upsert(
          { key: CONFIG_KEY, value: { usd: u, eur: snap?.eur ?? null, fecha: fechaEfectiva }, updated_at: new Date().toISOString() },
          { onConflict: 'key' },
        )).catch(() => {});
        return {
          usd: u,
          eur: snap?.eur ?? null,
          fecha: fechaEfectiva,
          fechaValor: fechaEfectiva,
          esBancario: info.esBancario,
          motivoBancario: info.motivo,
          diaNombre,
          etiquetaBancaria: info.esBancario ? `Tasa efectiva para el ${diaNombre}` : null,
        };
      }
    }
  } catch { /* offline */ }

  if (snap) {
    return {
      ...snap,
      fecha: fechaEfectiva,
      fechaValor: fechaEfectiva,
      esBancario: info.esBancario,
      motivoBancario: info.motivo,
      diaNombre,
    };
  }

  // 5. Último recurso: última fila por moneda del historial
  const ult = await ultimaConocida();
  return {
    ...ult,
    fecha: fechaEfectiva,
    fechaValor: fechaEfectiva,
    esBancario: info.esBancario,
    motivoBancario: info.motivo,
    diaNombre,
  };
}

/** Fuerza la actualización vía Edge Function o API directa (botón "Actualizar"). */
export async function refrescarTasa(): Promise<TasaHoy> {
  const hoy = hoyVE();
  const info = infoDiaBancario(hoy);
  const fechaEfectiva = info.fechaEfectivaBcv;
  const diaNombre = diaSemanaNombre(fechaEfectiva);

  let respData: { usd: number; eur: number | null; fecha: string } | null = null;
  try {
    const { data, error } = await supabase.functions.invoke<
      { ok: true; usd: number; eur: number | null; fecha: string } | { error: string }
    >('tasa-bcv', { body: { force: true } });
    if (!error && data && 'ok' in data) {
      respData = data;
    }
  } catch { /* fallback a API */ }

  if (!respData) {
    const res = await fetch('https://ve.dolarapi.com/v1/dolares/oficial', {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error('No se pudo consultar la API del BCV');
    const dataApi = (await res.json()) as { promedio?: number; price?: number };
    const valor = Number(dataApi?.promedio ?? dataApi?.price);
    if (!Number.isFinite(valor) || valor <= 0) throw new Error('Respuesta inválida de la API BCV');
    respData = { usd: round2(valor), eur: null, fecha: fechaEfectiva };
  }

  bustTasasCache();
  const vigente = await _resolverTasaHoy().catch(() => null);
  if (vigente && vigente.fuente === 'manual' && vigente.usd != null) {
    return vigente;
  }
  const resFinal: TasaHoy = {
    usd: respData.usd,
    eur: respData.eur ?? null,
    fecha: fechaEfectiva,
    fechaValor: fechaEfectiva,
    esBancario: info.esBancario,
    motivoBancario: info.motivo,
    diaNombre,
    etiquetaBancaria: info.esBancario ? `Tasa efectiva para el ${diaNombre}` : null,
  };
  return resFinal;
}

/** Última tasa conocida (por si no hay snapshot ni conexión). */
async function ultimaConocida(): Promise<TasaHoy> {
  const { data } = await supabase
    .from('tasa_cambio')
    .select('fecha, moneda, tasa, fuente')
    .order('fecha', { ascending: false })
    .order('fuente', { ascending: false })
    .limit(10);
  const rows = (data ?? []) as Array<{ fecha: string; moneda: MonedaTasa; tasa: number; fuente: string }>;
  const usdRows = rows.filter((r) => r.moneda === 'USD');
  const usdRow = usdRows.find((r) => r.fuente === 'manual') ?? usdRows[0];
  const eurRows = rows.filter((r) => r.moneda === 'EUR');
  const eurRow = eurRows.find((r) => r.fuente === 'manual') ?? eurRows[0];
  return {
    usd: usdRow ? Number(usdRow.tasa) : null,
    eur: eurRow ? Number(eurRow.tasa) : null,
    fecha: usdRow?.fecha ?? eurRow?.fecha ?? null,
  };
}

/** Tasa USD del BCV de una fecha (YYYY-MM-DD), o null si no está registrada. En fin de semana/feriado usa la fecha valor hábil (lunes). */
export async function getTasaUsdDeFecha(fecha: string): Promise<number | null> {
  const hoy = hoyVE();
  const fechaRef = infoDiaBancario(fecha).fechaEfectivaBcv;
  if (fecha === hoy || fechaRef === infoDiaBancario(hoy).fechaEfectivaBcv) {
    const th = await getTasaHoy();
    if (th.usd != null) return th.usd;
  }
  const fechas = Array.from(new Set([fechaRef, fecha]));
  const { data, error } = await supabase.from('tasa_cambio').select('fecha, tasa, fuente')
    .eq('moneda', 'USD').in('fecha', fechas);
  if (error) throw error;
  const rows = (data ?? []) as Array<{ fecha: string; tasa: number; fuente: string | null }>;
  const manual = rows.find((x) => x.fuente === 'manual' && x.fecha === fechaRef)
    ?? rows.find((x) => x.fuente === 'manual');
  if (manual) return Number(manual.tasa);
  const deRef = rows.find((x) => x.fecha === fechaRef);
  if (deRef) return Number(deRef.tasa);
  if (rows[0]) return Number(rows[0].tasa);
  return null;
}

/** Tasas USD del BCV de varias fechas (fecha → tasa; la manual manda). Las que no estén registradas no vienen. */
export async function getTasasUsdDeFechas(fechas: string[]): Promise<Map<string, number>> {
  const unicas = [...new Set(fechas.filter(Boolean))];
  const out = new Map<string, number>();
  if (!unicas.length) return out;
  const { data, error } = await supabase.from('tasa_cambio').select('fecha, tasa, fuente')
    .eq('moneda', 'USD').in('fecha', unicas);
  if (error) throw error;
  for (const r of (data ?? []) as Array<{ fecha: string; tasa: number; fuente: string | null }>) {
    if (!out.has(r.fecha) || r.fuente === 'manual') out.set(r.fecha, Number(r.tasa));
  }
  return out;
}

/** Fecha (YYYY-MM-DD) en horario de Venezuela de un instante ISO. */
export function diaVE(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(d);
}

/** Corrección / carga manual de la tasa de una moneda (admin). Acepta cualquier
 *  moneda registrada (USD/EUR/USDT/COP o personalizada). */
export async function setTasaManual(input: { moneda: string; tasa: number; fecha?: string }): Promise<void> {
  // El Real lleva 4 decimales (vale ~5 por dólar); las demás, 2.
  const tasa = input.moneda === 'BRL' ? round4(Number(input.tasa) || 0) : round2(Number(input.tasa) || 0);
  if (tasa <= 0) throw new Error('La tasa debe ser mayor que 0.');
  const fecha = input.fecha || hoyVE();
  const hoy = hoyVE();

  const { error } = await supabase
    .from('tasa_cambio')
    .upsert({ fecha, moneda: input.moneda, tasa, fuente: 'manual' }, { onConflict: 'fecha,moneda,fuente' });
  if (error) throw error;

  // Si es la tasa de hoy o del día siguiente/futura, actualizamos el snapshot en config
  if (fecha >= hoy) {
    const snap = (await leerSnapshot()) ?? { usd: null, eur: null, fecha };
    const nuevo = {
      usd: input.moneda === 'USD' ? tasa : snap.usd,
      eur: input.moneda === 'EUR' ? tasa : snap.eur,
      fecha,
      fuente: 'manual',
    };
    try {
      await supabase.from('config').upsert(
        { key: CONFIG_KEY, value: nuevo, updated_at: new Date().toISOString() },
        { onConflict: 'key' },
      );
    } catch { /* permiso config */ }
  }

  // USDT/COP cargadas a mano también alimentan el gráfico (serie histórica).
  const par = input.moneda === 'USDT' ? 'USDT_VES' : input.moneda === 'COP' ? 'COP_USD' : input.moneda === 'BRL' ? 'BRL_USD' : null;
  if (par) {
    try {
      await supabase.from('tasa_snapshot').insert({ par, tasa, fuente: 'manual' });
    } catch { /* tabla snapshot */ }
  }

  // Invalidar caché en memoria y notificar a la interfaz de inmediato
  bustTasasCache();
}

/** Historial de tasas filtrable por rango de fecha y moneda. */
export async function listHistorialTasas(filtros: { desde?: string; hasta?: string; moneda?: string } = {}): Promise<TasaCambio[]> {
  let q = supabase.from('tasa_cambio').select('*').order('fecha', { ascending: false }).order('moneda', { ascending: true });
  if (filtros.desde) q = q.gte('fecha', filtros.desde);
  if (filtros.hasta) q = q.lte('fecha', filtros.hasta);
  if (filtros.moneda) q = q.eq('moneda', filtros.moneda);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as TasaCambio[];
}

/** Tasa BCV del USD vigente en una fecha: la última registrada en `tasa_cambio` con
 *  fecha <= la pedida (si hay bcv y manual el mismo día, gana la MANUAL: es la corrección
 *  que cargó Tesorería, igual que en el snapshot de hoy). Sirve para valorar
 *  compras directas en Bs que no guardaron su tasa al montar. */
export async function tasaBcvEnFecha(fecha: string): Promise<{ tasa: number; fecha: string } | null> {
  const hoy = hoyVE();
  const fechaRef = infoDiaBancario(fecha).fechaEfectivaBcv;
  if (fecha === hoy || fechaRef === infoDiaBancario(hoy).fechaEfectivaBcv) {
    const th = await getTasaHoy().catch(() => null);
    if (th?.usd != null) return { tasa: th.usd, fecha: th.fechaValor || th.fecha || fechaRef };
  }
  const { data, error } = await supabase
    .from('tasa_cambio')
    .select('tasa, fecha')
    .eq('moneda', 'USD')
    .lte('fecha', fechaRef)
    .order('fecha', { ascending: false })
    .order('fuente', { ascending: false })   // 'manual' > 'bcv'
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return { tasa: Number(data.tasa), fecha: String(data.fecha) };
}

/* ───────────── Tasas de mercado (USDT/VES Binance, COP/USD) ───────────── */

/** Tasas vigentes para el módulo multimoneda. */
export interface TasasMercado {
  bcvUsd: number | null;    // Bs por 1 USD (BCV)
  usdtVes: number | null;   // Bs por 1 USDT (Binance P2P)
  copUsd: number | null;    // COP por 1 USD
  fecha: string | null;
}

/** Corrección manual vigente (hoy o futura) en `tasa_cambio` para cualquier moneda. */
async function tasaManualVigente(moneda: MonedaTasa): Promise<{ tasa: number; fecha: string } | null> {
  const { data } = await supabase
    .from('tasa_cambio')
    .select('tasa, fecha')
    .eq('moneda', moneda)
    .eq('fuente', 'manual')
    .gte('fecha', hoyVE())
    .order('fecha', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return null;
  return { tasa: Number(data.tasa), fecha: data.fecha as string };
}

/** Última tasa conocida de una moneda en `tasa_cambio` (la manual manda sobre API en la misma fecha o hoy). */
async function ultimaTasaMoneda(moneda: MonedaTasa): Promise<{ tasa: number; fecha: string; fuente?: string | null } | null> {
  const manual = await tasaManualVigente(moneda);
  if (manual) return { ...manual, fuente: 'manual' };
  const { data } = await supabase
    .from('tasa_cambio')
    .select('tasa, fecha, fuente')
    .eq('moneda', moneda)
    .order('fecha', { ascending: false })
    .limit(10);
  const rows = (data ?? []) as Array<{ tasa: number; fecha: string; fuente: string | null }>;
  if (!rows.length) return null;
  const topFecha = rows[0].fecha;
  const r = rows.find((x) => x.fecha === topFecha && x.fuente === 'manual') ?? rows[0];
  return { tasa: Number(r.tasa), fecha: r.fecha, fuente: r.fuente };
}

/** Las 3 tasas de referencia del P2P de Binance (Bs por 1 USDT). */
export interface Binance3 {
  buy: number | null;       // COMPRA (lo que cobran al vender USDT)
  sell: number | null;      // VENTA (lo que pagan por USDT)
  promedio: number | null;  // punto medio
  at: string | null;
}

/** Fuerza la actualización (Edge Function Binance P2P) y devuelve las 3 tasas. La manual vigente manda. */
export async function refrescarBinanceP2P(force = true): Promise<Binance3> {
  const { data, error } = await supabase.functions.invoke<
    { ok: true; promedio: number; buy: number | null; sell: number | null; at: string } | { error: string }
  >('tasa-binance-p2p', { body: { force } });
  if (error) throw new Error(error.message ?? 'No se pudo actualizar la tasa Binance');
  if (!data || 'error' in data) throw new Error((data as { error?: string })?.error || 'Respuesta inválida');
  bustTasasCache();
  const manualUsdt = await tasaManualVigente('USDT').catch(() => null);
  return {
    buy: data.buy ?? null,
    sell: data.sell ?? null,
    promedio: manualUsdt ? manualUsdt.tasa : (data.promedio ?? null),
    at: data.at,
  };
}

/** Últimas 3 tasas Binance guardadas (compra/venta/promedio). La manual vigente manda sobre la API. */
export async function getBinance3(): Promise<Binance3> {
  const { data: compartida } = await supabase.from('binance_turno_v2')
    .select('tasa,buy,sell,at').order('fecha', { ascending: false })
    .order('hora', { ascending: false }).limit(1).maybeSingle();
  if (compartida) {
    return {
      buy: compartida.buy == null ? null : Number(compartida.buy),
      sell: compartida.sell == null ? null : Number(compartida.sell),
      promedio: Number(compartida.tasa),
      at: compartida.at,
    };
  }
  const [{ data }, manualUsdt] = await Promise.all([
    supabase
      .from('tasa_snapshot')
      .select('par, tasa, at')
      .in('par', ['USDT_VES', 'USDT_VES_BUY', 'USDT_VES_SELL'])
      .order('at', { ascending: false })
      .limit(30),
    tasaManualVigente('USDT').catch(() => null),
  ]);
  const rows = (data ?? []) as Array<{ par: string; tasa: number; at: string }>;
  const ultima = (par: string): number | null => {
    const r = rows.find((x) => x.par === par);
    return r ? Number(r.tasa) : null;
  };
  return {
    buy: ultima('USDT_VES_BUY'),
    sell: ultima('USDT_VES_SELL'),
    promedio: manualUsdt ? manualUsdt.tasa : ultima('USDT_VES'),
    at: rows[0]?.at ?? null,
  };
}

/** Fuerza la actualización de la tasa COP/USD (Edge Function). La manual vigente manda. */
export async function refrescarCop(): Promise<number> {
  const { data, error } = await supabase.functions.invoke<
    { ok: true; cop_usd: number } | { error: string }
  >('tasa-cop', { body: {} });
  if (error) throw new Error(error.message ?? 'No se pudo actualizar la tasa COP');
  if (!data || 'error' in data) throw new Error((data as { error?: string })?.error || 'Respuesta inválida');
  bustTasasCache();
  const manualCop = await tasaManualVigente('COP').catch(() => null);
  return manualCop ? manualCop.tasa : data.cop_usd;
}

/* ───────────── Real brasileño (RRHH) ───────────── */

/** Última tasa guardada del Real (R$ por 1 USD), de cualquier fuente. Sin consultar la API. */
export async function ultimaTasaBrl(): Promise<{ tasa: number; fecha: string } | null> {
  return ultimaTasaMoneda('BRL');
}

/** Fuerza la actualización de la tasa BRL/USD (Edge Function `tasa-brl`, que consulta una API pública). */
export async function refrescarBrl(): Promise<{ tasa: number; fecha: string }> {
  const { data, error } = await supabase.functions.invoke<
    { ok: true; brl_usd: number; fecha: string } | { error: string }
  >('tasa-brl', { body: {} });
  if (error) throw new Error(error.message ?? 'No se pudo actualizar la tasa del Real');
  if (!data || 'error' in data) throw new Error((data as { error?: string })?.error || 'Respuesta inválida');
  bustTasasCache();
  return { tasa: data.brl_usd, fecha: data.fecha };
}

/**
 * La tasa del Real para hoy. Si la última guardada no es de hoy, la trae de la API; si
 * la API falla, queda la última conocida (con su fecha) para que se pueda seguir trabajando.
 */
export async function getTasaBrl(): Promise<{ tasa: number | null; fecha: string | null }> {
  const ultima = await ultimaTasaBrl().catch(() => null);
  if (ultima && ultima.fecha === hoyVE()) return ultima;
  try { return await refrescarBrl(); } catch { /* sin función o sin red */ }
  return ultima ?? { tasa: null, fecha: null };
}

/**
 * Tasas de mercado para conversor/caja: BCV (USD), USDT/VES y COP/USD.
 * Lee lo último de BD; si USDT no está cargado hoy, intenta el Edge Function.
 */
export async function getTasasMercado(): Promise<TasasMercado> {
  if (_mercadoCache && Date.now() - _mercadoCache.at < TASAS_TTL_MS) return _mercadoCache.val;
  const val = await _resolverTasasMercado();
  _mercadoCache = { at: Date.now(), val };
  return val;
}

async function _resolverTasasMercado(): Promise<TasasMercado> {
  const [bcv, binance, usdtDia, cop] = await Promise.all([
    getTasaHoy().catch(() => ({ usd: null, eur: null, fecha: null } as TasaHoy)),
    getBinance3(),
    ultimaTasaMoneda('USDT'),
    ultimaTasaMoneda('COP'),
  ]);
  let usdtVes = binance.promedio ?? usdtDia?.tasa ?? null;
  if (usdtVes == null) {
    try { usdtVes = (await refrescarBinanceP2P()).promedio; } catch { /* sin función desplegada */ }
  }
  let copUsd = cop?.tasa ?? null;
  if (copUsd == null) {
    try { copUsd = await refrescarCop(); } catch { /* sin función desplegada */ }
  }
  return {
    bcvUsd: bcv.usd,
    usdtVes,
    copUsd,
    fecha: bcv.fecha ?? usdtDia?.fecha ?? cop?.fecha ?? null,
  };
}

/* ───────────── Cripto (CoinGecko, CORS público — se trae en el cliente) ───────────── */

export interface CriptoTasa {
  key: string;      // par snapshot (BTC_USD…)
  label: string;    // "Bitcoin (BTC)"
  usd: number | null;
  at: string | null;
}

const CRIPTO_DEF: Array<{ id: string; key: string; label: string }> = [
  { id: 'bitcoin', key: 'BTC_USD', label: 'Bitcoin (BTC)' },
  { id: 'ethereum', key: 'ETH_USD', label: 'Ethereum (ETH)' },
  { id: 'solana', key: 'SOL_USD', label: 'Solana (SOL)' },
  { id: 'binancecoin', key: 'BNB_USD', label: 'BNB (BNB)' },
];

/** Lectura rápida de cripto desde los últimos snapshots (sin red), en paralelo.
 *  Para la carga inicial: el cron y CoinGecko mantienen la serie al día. */
export async function getCriptoCache(): Promise<CriptoTasa[]> {
  const lasts = await Promise.all(CRIPTO_DEF.map((c) => ultimoSnapshot(c.key)));
  return CRIPTO_DEF.map((c, i) => ({ key: c.key, label: c.label, usd: lasts[i]?.tasa ?? null, at: lasts[i]?.at ?? null }));
}

/** Precios cripto en USD desde CoinGecko (CORS habilitado). Guarda snapshot
 *  para el historial, como máximo una vez por hora para no saturar la serie. */
export async function getCripto(): Promise<CriptoTasa[]> {
  const ids = CRIPTO_DEF.map((c) => c.id).join(',');
  let precios: Record<string, { usd?: number }> = {};
  try {
    const resp = await fetch(`https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd`, {
      headers: { accept: 'application/json' },
    });
    if (resp.ok) precios = await resp.json();
  } catch { /* sin conexión: caemos a último snapshot */ }

  const out: CriptoTasa[] = [];
  const aGuardar: Array<{ par: string; tasa: number; fuente: string }> = [];
  for (const c of CRIPTO_DEF) {
    const usd = Number(precios?.[c.id]?.usd);
    if (Number.isFinite(usd) && usd > 0) {
      out.push({ key: c.key, label: c.label, usd: round2(usd), at: null });
      aGuardar.push({ par: c.key, tasa: round2(usd), fuente: 'coingecko' });
    } else {
      const last = await ultimoSnapshot(c.key);
      out.push({ key: c.key, label: c.label, usd: last?.tasa ?? null, at: last?.at ?? null });
    }
  }
  if (aGuardar.length) await guardarSnapshotsThrottled(aGuardar, 'BTC_USD', 60);
  return out;
}

/** Fuerza la actualización de metales (Edge Function tasa-metales). */
export async function refrescarMetales(): Promise<void> {
  const { error } = await supabase.functions.invoke('tasa-metales', { body: {} });
  if (error) throw new Error(error.message ?? 'No se pudo actualizar metales');
}

/* ───────────── Metales (requiere fuente con API key vía Edge Function tasa-metales) ───────────── */

export interface MetalTasa {
  key: string;      // par snapshot (METAL_ESTANO…)
  label: string;
  usd: number | null;
  unidad: string;
  at: string | null;
  manual?: boolean; // true = no lo trae la API (se carga a mano), p. ej. estaño
}

/** Guarda manualmente el precio (USD) de un metal (admin). Alimenta la tarjeta y el historial. */
export async function setMetalManual(key: string, usd: number): Promise<void> {
  const v = round2(Number(usd) || 0);
  if (v <= 0) throw new Error('El precio debe ser mayor que 0.');
  await supabase.from('tasa_snapshot').insert({ par: key, tasa: v, fuente: 'manual' });
}

// Fuente: commoditypriceapi.com (incluye estaño/TIN). Unidades según la API.
const METAL_DEF: Array<{ key: string; label: string; unidad: string; manual?: boolean }> = [
  { key: 'METAL_ESTANO', label: 'Estaño', unidad: 'Tonelada' },
  { key: 'METAL_COBRE', label: 'Cobre', unidad: 'Libra' },
  { key: 'METAL_ALUMINIO', label: 'Aluminio', unidad: 'Tonelada' },
  { key: 'METAL_NIQUEL', label: 'Níquel', unidad: 'Tonelada' },
  { key: 'METAL_ZINC', label: 'Zinc', unidad: 'Tonelada' },
  { key: 'METAL_PLOMO', label: 'Plomo', unidad: 'Tonelada' },
  { key: 'METAL_ORO', label: 'Oro', unidad: 'Onza' },
  { key: 'METAL_PLATA', label: 'Plata', unidad: 'Onza' },
];

/** Precios de metales (USD) desde el último snapshot guardado por la Edge
 *  Function `tasa-metales`. Si no hay key configurada, devuelven null. */
export async function getMetales(): Promise<MetalTasa[]> {
  // Lecturas en paralelo (antes eran 8 consultas en serie).
  const lasts = await Promise.all(METAL_DEF.map((m) => ultimoSnapshot(m.key)));
  return METAL_DEF.map((m, i) => ({
    key: m.key, label: m.label, unidad: m.unidad,
    usd: lasts[i]?.tasa ?? null, at: lasts[i]?.at ?? null, manual: m.manual,
  }));
}

/* ───────────── Auto-refresco "2× al día" del lado del cliente (respaldo del cron) ───────────── */

/** Último snapshot de un par. */
async function ultimoSnapshot(par: string): Promise<{ tasa: number; at: string } | null> {
  const { data } = await supabase
    .from('tasa_snapshot')
    .select('tasa, at')
    .eq('par', par)
    .order('at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return null;
  return { tasa: Number(data.tasa), at: data.at as string };
}

/** Inserta snapshots solo si el par "ancla" no se guardó en los últimos `minutos`. */
async function guardarSnapshotsThrottled(
  snaps: Array<{ par: string; tasa: number; fuente: string }>,
  parAncla: string,
  minutos: number,
): Promise<void> {
  const last = await ultimoSnapshot(parAncla);
  if (last) {
    const edadMin = (Date.now() - new Date(last.at).getTime()) / 60000;
    if (edadMin < minutos) return;
  }
  await supabase.from('tasa_snapshot').insert(snaps).select('id').then(() => {}, () => {});
}

let _binanceRefreshInFlight: Promise<boolean> | null = null;

/**
 * Refresca la tasa Binance P2P (USDT/VES) automáticamente si el último snapshot
 * tiene más de `minutos` (por defecto 15). Evita llamadas simultáneas duplicadas.
 */
export async function refrescarBinanceSiVencido(minutos = 15): Promise<boolean> {
  if (_binanceRefreshInFlight) return _binanceRefreshInFlight;
  _binanceRefreshInFlight = (async () => {
    try {
      const s = await ultimoSnapshot('USDT_VES');
      const edadMin = s ? (Date.now() - new Date(s.at).getTime()) / 60000 : Infinity;
      if (edadMin < minutos) return false;
      await refrescarBinanceP2P(false);
      bustTasasCache();
      return true;
    } catch {
      return false;
    } finally {
      _binanceRefreshInFlight = null;
    }
  })();
  return _binanceRefreshInFlight;
}

/**
 * Refresco "perezoso" de respaldo: evalúa de forma independiente Binance (USDT_VES)
 * y COP (COP_USD) para que una moneda fresca no bloquee a la otra.
 */
export async function refrescarTasasSiVencido(horas = 11): Promise<void> {
  const [usdtSnap, copSnap] = await Promise.all([
    ultimoSnapshot('USDT_VES'),
    ultimoSnapshot('COP_USD'),
  ]);
  const ahora = Date.now();
  const vencido = (s: { at: string } | null) =>
    !s || (ahora - new Date(s.at).getTime()) / 3600000 >= horas;

  const tareas: Promise<unknown>[] = [];
  if (vencido(usdtSnap)) tareas.push(refrescarTasa(), refrescarBinanceP2P());
  if (vencido(copSnap)) tareas.push(refrescarCop());
  if (tareas.length === 0) return;
  await Promise.allSettled(tareas);
}

/** Serie histórica de un par para el gráfico (más reciente primero). */
export async function listSnapshots(
  filtros: { par: string; desde?: string; hasta?: string; limit?: number } ,
): Promise<TasaSnapshot[]> {
  let q = supabase.from('tasa_snapshot').select('*').eq('par', filtros.par).order('at', { ascending: false });
  if (filtros.desde) q = q.gte('at', filtros.desde);
  if (filtros.hasta) q = q.lte('at', filtros.hasta);
  q = q.limit(filtros.limit ?? 200);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as TasaSnapshot[];
}
