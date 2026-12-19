/* ============================================================
   MGG · Tesorería · Centro de Tasas Cambiarias
   Rediseño orientado a acción y lectura rápida:
     · Tasas vigentes con tarjetas individuales (BCV USD/EUR, Binance USDT,
       TRM COP, BRL) y botón de actualización individual o global.
     · Calculadora multimoneda en vivo (mismo motor `calcular()` de Tesorería).
     · Historial agrupado por día (matriz legible de un vistazo) + lista
       detallada filtrable.
     · Ajuste manual (Admin) plegable para no recargar la vista principal.
     · Calendario bancario SUDEBAN.
   ============================================================ */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { toast } from '@/shared/ui/Toast';
import { date } from '@/shared/lib/format';
import { usePermissions } from '@/modules/auth/PermissionsContext';
import type { TasaCambio, TasaHoy } from '@/shared/lib/types';
import { calcular } from '@/shared/lib/calculo';
import {
  bustTasasCache,
  diaSemanaNombre,
  getBinance3,
  getTasaHoy,
  getTasasMercado,
  hoyVE,
  listHistorialTasas,
  refrescarBinanceP2P,
  refrescarBrl,
  refrescarCop,
  refrescarTasa,
  setTasaManual,
  ultimaTasaBrl,
  type Binance3,
} from './tasas.repository';
import {
  desdeBolivares,
  mapasDeCalculo,
  nombreDeCalculo,
  simboloDeCalculo,
} from './calculadora/tasasParaCalculo';
import { CalendarioBancarioView } from './CalendarioBancarioView';
import { infoDiaBancario } from '@/shared/lib/calendarioBancario';

const MONEDA_ETIQUETAS: Record<string, string> = {
  USD: '🇺🇸 USD · Dólar BCV (Bs)',
  EUR: '🇪🇺 EUR · Euro BCV (Bs)',
  USDT: '🟡 USDT · Binance P2P (Bs)',
  COP: '🇨🇴 COP · TRM Colombia (COP/$)',
  BRL: '🇧🇷 BRL · Real brasileño (R$/$)',
};

type TabModal = 'tasas' | 'calculadora' | 'historial' | 'calendario';
type VistaHistorial = 'tarjetas' | 'por_dia' | 'detalle';

const DIAS_SEMANA_FILTRO = [
  { key: '', label: 'Todos los días' },
  { key: '1', label: 'Lunes' },
  { key: '2', label: 'Martes' },
  { key: '3', label: 'Miércoles' },
  { key: '4', label: 'Jueves' },
  { key: '5', label: 'Viernes' },
  { key: '6', label: 'Sábado' },
  { key: '0', label: 'Domingo' },
] as const;

function numeroDiaSemana(fechaISO: string): string {
  const parts = fechaISO.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return '';
  const [y, m, d] = parts;
  return String(new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay());
}

function nombreDiaCap(fechaISO: string): string {
  const n = diaSemanaNombre(fechaISO);
  return n ? n.charAt(0).toUpperCase() + n.slice(1) : '';
}

function bs(n: number | null | undefined): string {
  if (n == null) return '—';
  return `Bs ${Number(n).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function copUsdFmt(n: number | null | undefined): string {
  if (n == null) return '—';
  return `$ 1 = COP ${Number(n).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function brlUsdFmt(n: number | null | undefined): string {
  if (n == null) return '—';
  return `$ 1 = R$ ${Number(n).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
}

function fmtTasa(moneda: string, n: number | null | undefined): string {
  return moneda === 'COP' ? copUsdFmt(n) : moneda === 'BRL' ? brlUsdFmt(n) : bs(n);
}

function fmtResultadoCalc(valor: number, codigo: string): string {
  const txt = Number(valor).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${simboloDeCalculo(codigo)} ${txt}`;
}

function fuenteLabel(f: string | null | undefined): string {
  switch ((f ?? '').toLowerCase()) {
    case 'trm': return 'TRM Colombia';
    case 'er_api': return 'open.er-api.com';
    case 'frankfurter': return 'Frankfurter (BCE)';
    case 'bcv': return 'BCV';
    case 'binance_p2p':
    case 'binance': return 'Binance P2P';
    case 'coingecko': return 'CoinGecko';
    case 'metals_dev': return 'metals.dev';
    case 'commoditypriceapi': return 'CommodityPriceAPI';
    case 'manual': return 'Manual';
    default: return f || '—';
  }
}

function iso(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(d);
}

function rangoPreset(p: 'hoy' | 'ayer' | 'mes' | 'mespasado' | '7d' | '30d'): { desde: string; hasta: string } {
  const hoy = new Date();
  const h = iso(hoy);
  if (p === 'hoy') return { desde: h, hasta: h };
  if (p === 'ayer') { const a = new Date(hoy); a.setDate(a.getDate() - 1); return { desde: iso(a), hasta: iso(a) }; }
  if (p === '7d') { const d = new Date(hoy); d.setDate(d.getDate() - 6); return { desde: iso(d), hasta: h }; }
  if (p === '30d') { const d = new Date(hoy); d.setDate(d.getDate() - 29); return { desde: iso(d), hasta: h }; }
  if (p === 'mes') { const d = new Date(hoy.getFullYear(), hoy.getMonth(), 1); return { desde: iso(d), hasta: h }; }
  const ini = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1);
  const fin = new Date(hoy.getFullYear(), hoy.getMonth(), 0);
  return { desde: iso(ini), hasta: iso(fin) };
}

const EJEMPLOS_CALC = ['100 $', '850 usdt * 1,16', '(300 $ + 120 €) / 3', '50000 bs'];

interface FilaPorDia {
  fecha: string;
  usd?: { tasa: number; fuente: string | null };
  eur?: { tasa: number; fuente: string | null };
  usdt?: { tasa: number; fuente: string | null };
  cop?: { tasa: number; fuente: string | null };
  brl?: { tasa: number; fuente: string | null };
}

export function HistorialTasasModal({ tasaHoy, onClose, onRefreshed }: {
  tasaHoy: TasaHoy | null;
  onClose: () => void;
  onRefreshed?: (t: TasaHoy) => void;
}) {
  const { can } = usePermissions();
  const isAdmin = can('tesoreria', 'full');

  const [tab, setTab] = useState<TabModal>('tasas');
  const [vistaHist, setVistaHist] = useState<VistaHistorial>('tarjetas');
  const [diaFiltro, setDiaFiltro] = useState<string>('');
  const [tasaActual, setTasaActual] = useState<TasaHoy | null>(tasaHoy);
  const [binance, setBinance] = useState<Binance3 | null>(null);
  const [usdtVes, setUsdtVes] = useState<number | null>(null);
  const [copUsd, setCopUsd] = useState<number | null>(null);
  const [brlUsd, setBrlUsd] = useState<number | null>(null);

  const [filtros, setFiltros] = useState<{ desde: string; hasta: string; moneda: string }>(() => ({
    ...rangoPreset('30d'),
    moneda: '',
  }));
  const [filas, setFilas] = useState<TasaCambio[]>([]);
  const [loading, setLoading] = useState(true);

  const [busyAll, setBusyAll] = useState(false);
  const [busyBcv, setBusyBcv] = useState(false);
  const [busyBin, setBusyBin] = useState(false);
  const [busyCop, setBusyCop] = useState(false);
  const [busyBrl, setBusyBrl] = useState(false);

  // Calculadora rápida integrada
  const [calcTexto, setCalcTexto] = useState('');
  const [calcDestino, setCalcDestino] = useState('VES');

  // Corrección manual (plegada por defecto)
  const fechaEfectivaDefault = useMemo(() => infoDiaBancario(hoyVE()).fechaEfectivaBcv, []);
  const [manualAbierto, setManualAbierto] = useState(false);
  const [mFecha, setMFecha] = useState<string>(() => infoDiaBancario(hoyVE()).fechaEfectivaBcv);
  const [mMoneda, setMMoneda] = useState<string>('USD');
  const [mTasa, setMTasa] = useState('');
  const [mTasaKey, setMTasaKey] = useState(0);
  const [monedasTasa] = useState<string[]>(['USD', 'EUR', 'USDT', 'COP', 'BRL']);
  const manualInputRef = useRef<HTMLInputElement | null>(null);

  function abrirAjusteManual(moneda: string) {
    setMMoneda(moneda);
    setMFecha(moneda === 'USD' || moneda === 'EUR' ? fechaEfectivaDefault : hoyVE());
    setManualAbierto(true);
    setTimeout(() => manualInputRef.current?.focus(), 40);
  }

  useEffect(() => { setTasaActual(tasaHoy); }, [tasaHoy]);

  const cargarMercado = useCallback(async () => {
    const [m, b3, brl] = await Promise.all([
      getTasasMercado().catch(() => null),
      getBinance3().catch(() => null),
      ultimaTasaBrl().catch(() => null),
    ]);
    if (m) {
      setUsdtVes(m.usdtVes);
      setCopUsd(m.copUsd);
    }
    if (b3) {
      setBinance(b3);
      if (b3.promedio != null) setUsdtVes(b3.promedio);
    }
    if (brl) setBrlUsd(brl.tasa);
  }, []);

  useEffect(() => {
    void cargarMercado();
  }, [cargarMercado]);

  const mananaVE = useCallback(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(d);
  }, []);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setFilas(await listHistorialTasas({
        desde: filtros.desde || undefined,
        hasta: filtros.hasta || undefined,
        moneda: filtros.moneda || undefined,
      }));
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo cargar el historial', 'error');
    } finally { setLoading(false); }
  }, [filtros]);

  useEffect(() => { void reload(); }, [reload]);

  async function actualizarBcv() {
    setBusyBcv(true);
    try {
      const t = await refrescarTasa();
      setTasaActual(t);
      onRefreshed?.(t);
      toast(`BCV actualizado: ${bs(t.usd)}/$`, 'success');
      await Promise.all([cargarMercado(), reload()]);
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo actualizar BCV', 'error'); }
    finally { setBusyBcv(false); }
  }

  async function actualizarBinance() {
    setBusyBin(true);
    try {
      const b3 = await refrescarBinanceP2P(true);
      setBinance(b3);
      if (b3.promedio != null) setUsdtVes(b3.promedio);
      toast(`Binance P2P actualizado: ${bs(b3.promedio)}/USDT`, 'success');
      await reload();
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo actualizar Binance', 'error'); }
    finally { setBusyBin(false); }
  }

  async function actualizarCop() {
    setBusyCop(true);
    try {
      const cop = await refrescarCop();
      setCopUsd(cop);
      toast(`TRM Colombia actualizada: ${copUsdFmt(cop)}`, 'success');
      await reload();
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo actualizar la TRM', 'error'); }
    finally { setBusyCop(false); }
  }

  async function actualizarBrl() {
    setBusyBrl(true);
    try {
      const r = await refrescarBrl();
      setBrlUsd(r.tasa);
      toast(`Real brasileño actualizado: ${brlUsdFmt(r.tasa)}`, 'success');
      await reload();
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo actualizar la tasa del Real', 'error'); }
    finally { setBusyBrl(false); }
  }

  async function actualizarTodas() {
    setBusyAll(true);
    try {
      const [tRes, bRes, cRes, brlRes] = await Promise.allSettled([
        refrescarTasa(),
        refrescarBinanceP2P(true),
        refrescarCop(),
        refrescarBrl(),
      ]);
      if (tRes.status === 'fulfilled') {
        setTasaActual(tRes.value);
        onRefreshed?.(tRes.value);
      }
      if (bRes.status === 'fulfilled') {
        setBinance(bRes.value);
        if (bRes.value.promedio != null) setUsdtVes(bRes.value.promedio);
      }
      if (cRes.status === 'fulfilled') setCopUsd(cRes.value);
      if (brlRes.status === 'fulfilled') setBrlUsd(brlRes.value.tasa);
      bustTasasCache();
      toast('Todas las tasas actualizadas en vivo', 'success');
      await reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudieron actualizar todas las tasas', 'error');
    } finally {
      setBusyAll(false);
    }
  }

  async function guardarManual() {
    const v = Number(String(mTasa).trim().replace(',', '.'));
    if (!Number.isFinite(v) || v <= 0) { toast('Indica una tasa válida', 'error'); return; }
    setBusyBcv(true);
    try {
      bustTasasCache();
      const f = mFecha || hoyVE();
      await setTasaManual({ moneda: mMoneda, tasa: v, fecha: f });
      bustTasasCache();
      setMTasa('');
      setMTasaKey((k) => k + 1);
      const nueva = await getTasaHoy();
      setTasaActual(nueva);
      onRefreshed?.(nueva);
      await Promise.all([cargarMercado(), reload()]);
      toast(`Tasa manual guardada para ${date(f)}: ${fmtTasa(mMoneda, v)}`, 'success');
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo guardar', 'error'); }
    finally { setBusyBcv(false); }
  }

  // ── Calculadora multimoneda ───────────────────────────────────────────────
  const mapasCalc = useMemo(
    () => mapasDeCalculo({
      bcvUsd: tasaActual?.usd ?? null,
      bcvEur: tasaActual?.eur ?? null,
      usdtVes,
      copPorUsd: copUsd,
    }),
    [tasaActual?.usd, tasaActual?.eur, usdtVes, copUsd],
  );

  const calcEval = useMemo(() => {
    if (!calcTexto.trim()) return { salida: null, fallo: null as string | null };
    try {
      const r = calcular(calcTexto, mapasCalc.alias, mapasCalc.enBolivares, nombreDeCalculo, simboloDeCalculo);
      return { salida: r, fallo: null as string | null };
    } catch (e) {
      return { salida: null, fallo: e instanceof Error ? e.message : 'Expresión no válida' };
    }
  }, [calcTexto, mapasCalc]);

  const destinosCalc = useMemo(
    () => ['VES', 'USD', 'EUR', 'USDT', 'COP'].filter((c) => mapasCalc.enBolivares.has(c)),
    [mapasCalc.enBolivares],
  );

  const filasFiltradasDia = useMemo(() => {
    if (!diaFiltro) return filas;
    return filas.filter((r) => numeroDiaSemana(r.fecha) === diaFiltro);
  }, [filas, diaFiltro]);

  // ── Historial agrupado por día (lectura de un vistazo) ────────────────────
  const filasPorDia = useMemo<FilaPorDia[]>(() => {
    const mapa = new Map<string, FilaPorDia>();
    for (const r of filasFiltradasDia) {
      const f = r.fecha.slice(0, 10);
      let row = mapa.get(f);
      if (!row) {
        row = { fecha: f };
        mapa.set(f, row);
      }
      const m = r.moneda.toUpperCase();
      const val = { tasa: r.tasa, fuente: r.fuente ?? null };
      if (m === 'USD' && (!row.usd || r.fuente === 'manual')) row.usd = val;
      else if (m === 'EUR' && (!row.eur || r.fuente === 'manual')) row.eur = val;
      else if (m === 'USDT' && (!row.usdt || r.fuente === 'manual')) row.usdt = val;
      else if (m === 'COP' && (!row.cop || r.fuente === 'manual')) row.cop = val;
      else if (m === 'BRL' && (!row.brl || r.fuente === 'manual')) row.brl = val;
    }
    return Array.from(mapa.values()).sort((a, b) => b.fecha.localeCompare(a.fecha));
  }, [filasFiltradasDia]);

  const spreadPct = useMemo(() => {
    if (!(usdtVes && tasaActual?.usd && usdtVes > 0)) return null;
    return ((usdtVes - tasaActual.usd) / usdtVes) * 100;
  }, [usdtVes, tasaActual?.usd]);

  const bloqueCalculadora = (compacto: boolean) => (
    <div className="card" style={{ marginBottom: compacto ? '1rem' : 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '.5rem', marginBottom: '.55rem' }}>
        <div>
          <strong style={{ fontSize: '.92rem' }}>🧮 Calculadora rápida de tasas</strong>
          <div className="muted" style={{ fontSize: '.74rem' }}>
            Escribe montos mezclando monedas (<code>$</code>, <code>€</code>, <code>usdt</code>, <code>bs</code>, <code>cop</code>) y operadores.
          </div>
        </div>
        <div style={{ display: 'flex', gap: '.3rem', flexWrap: 'wrap' }}>
          {EJEMPLOS_CALC.map((ej) => (
            <button
              key={ej}
              type="button"
              className="btn btn-xs btn-ghost mono"
              onClick={() => setCalcTexto(ej)}
              title="Probar ejemplo"
            >
              {ej}
            </button>
          ))}
        </div>
      </div>

      <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <input
          className="input mono"
          style={{ flex: '1 1 240px', fontSize: '.95rem' }}
          value={calcTexto}
          onChange={(e) => setCalcTexto(e.target.value)}
          placeholder="Ej: (300 $ + 120 €) / 3  ó  850 usdt"
          spellCheck={false}
          autoComplete="off"
        />
        {calcTexto && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setCalcTexto('')}>✕ Limpiar</button>
        )}
      </div>

      {calcEval.fallo && (
        <div style={{ marginTop: '.45rem', fontSize: '.78rem', color: 'var(--danger)' }}>
          ⚠ {calcEval.fallo}
        </div>
      )}

      {calcEval.salida && calcEval.salida.valor.dim === 1 && (
        <div style={{ marginTop: '.7rem', paddingTop: '.65rem', borderTop: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', gap: '.35rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '.55rem' }}>
            <span className="muted" style={{ fontSize: '.74rem' }}>Ver resultado en:</span>
            {destinosCalc.map((c) => (
              <button
                key={c}
                type="button"
                className={`btn btn-xs ${calcDestino === c ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setCalcDestino(c)}
              >
                {c === 'VES' ? 'Bs' : c}
              </button>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '.55rem' }}>
            {destinosCalc.map((c) => {
              const v = desdeBolivares(calcEval.salida!.valor.bs, c, mapasCalc.enBolivares);
              if (v == null) return null;
              const esSel = calcDestino === c;
              const formatted = fmtResultadoCalc(v, c);
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => {
                    setCalcDestino(c);
                    void navigator.clipboard?.writeText(formatted).then(() => toast(`Copiado: ${formatted}`, 'success')).catch(() => {});
                  }}
                  title="Clic para copiar resultado"
                  style={{
                    textAlign: 'left',
                    padding: '.55rem .7rem',
                    borderRadius: '9px',
                    cursor: 'pointer',
                    border: `1px solid ${esSel ? 'var(--primary)' : 'var(--border)'}`,
                    background: esSel ? 'rgba(245, 158, 11, 0.10)' : 'var(--bg-2)',
                  }}
                >
                  <div className="muted" style={{ fontSize: '.7rem', fontWeight: 700 }}>
                    {c === 'VES' ? 'BOLÍVARES' : c === 'USDT' ? 'USDT (BINANCE)' : c === 'USD' ? 'USD (BCV)' : c === 'EUR' ? 'EUR (BCV)' : c}
                  </div>
                  <div className="mono" style={{ fontSize: '1.02rem', fontWeight: 800, color: esSel ? 'var(--primary)' : 'var(--text)', marginTop: '.12rem' }}>
                    {formatted}
                  </div>
                </button>
              );
            })}
          </div>
          <div className="muted" style={{ fontSize: '.72rem', marginTop: '.45rem' }}>
            Leído como: <span className="mono">{calcEval.salida.comoSeLeyo}</span> · Toca cualquier tarjeta para copiar.
          </div>
        </div>
      )}

      {calcEval.salida && calcEval.salida.valor.dim === 0 && (
        <div style={{ marginTop: '.6rem', paddingTop: '.55rem', borderTop: '1px solid var(--border)' }}>
          <div className="mono" style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--primary)' }}>
            = {calcEval.salida.valor.bs.toLocaleString('es-VE', { maximumFractionDigits: 4 })}
          </div>
        </div>
      )}
    </div>
  );

  const anyBusy = busyAll || busyBcv || busyBin || busyCop || busyBrl;

  const footer = (
    <>
      <button className="btn btn-ghost" onClick={onClose}>Cerrar</button>
      <button className="btn btn-ghost" onClick={actualizarBinance} disabled={anyBusy}>{busyBin ? 'Actualizando…' : '↻ USDT Binance'}</button>
      <button className="btn btn-ghost" onClick={actualizarBcv} disabled={anyBusy}>{busyBcv ? 'Actualizando…' : '↻ BCV'}</button>
      <button className="btn btn-primary" onClick={actualizarTodas} disabled={anyBusy}>
        {busyAll ? 'Actualizando todas…' : '↻ Actualizar todas'}
      </button>
    </>
  );

  const titulos: Record<TabModal, string> = {
    tasas: 'Centro de Tasas Cambiarias',
    calculadora: 'Calculadora de Tasas',
    historial: 'Historial de Tasas',
    calendario: 'Calendario bancario (SUDEBAN)',
  };

  return (
    <Modal title={titulos[tab]} size="xl" onClose={onClose} footer={footer}>
      {/* Navegación principal del modal */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '.5rem', marginBottom: '1rem', borderBottom: '1px solid var(--border)', paddingBottom: '.6rem' }}>
        <div style={{ display: 'flex', gap: '.35rem', flexWrap: 'wrap' }}>
          {([
            ['tasas', '💵 Tasas vigentes'],
            ['historial', '📊 Historial'],
            ['calculadora', '🧮 Calculadora'],
            ['calendario', '📅 Calendario SUDEBAN'],
          ] as const).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              className={`btn btn-sm ${tab === k ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setTab(k)}
              style={{ fontSize: '.84rem', fontWeight: tab === k ? 700 : 500 }}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div className="muted" style={{ fontSize: '.76rem', display: 'flex', alignItems: 'center', gap: '.4rem', flexWrap: 'wrap' }}>
          <span>Fecha valor: <strong>{(tasaActual?.fechaValor ?? tasaActual?.fecha) ? date(tasaActual?.fechaValor ?? tasaActual?.fecha ?? '') : '—'}</strong></span>
          {tasaActual?.fuente === 'manual' && <span className="badge badge-warning" style={{ fontSize: '.65rem' }}>Manual</span>}
          {tasaActual?.esBancario && (
            <span className="badge warning" style={{ fontSize: '.68rem' }} title={tasaActual.motivoBancario ?? 'Feriado bancario'}>
              Feriado bancario
            </span>
          )}
        </div>
      </div>

      {tab === 'calendario' ? (
        <CalendarioBancarioView fechaHoy={tasaActual?.fecha ?? hoyVE()} />
      ) : tab === 'calculadora' ? (
        bloqueCalculadora(false)
      ) : tab === 'tasas' ? (
        <>
          {/* Tarjetas ejecutivas por divisa con refresco puntual */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '.7rem', marginBottom: '1rem' }}>
            <div className="card" style={{ padding: '.85rem .95rem', borderColor: manualAbierto && mMoneda === 'USD' ? 'var(--primary)' : undefined }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '.25rem' }}>
                <span className="muted" style={{ fontSize: '.72rem', fontWeight: 700 }}>🇺🇸 USD · BCV</span>
                <div style={{ display: 'flex', gap: '.15rem' }}>
                  {isAdmin && (
                    <button type="button" className="btn btn-xs btn-ghost" onClick={() => abrirAjusteManual('USD')} disabled={anyBusy} title="Ajustar manualmente USD · BCV">
                      ✏️
                    </button>
                  )}
                  <button type="button" className="btn btn-xs btn-ghost" onClick={actualizarBcv} disabled={anyBusy} title="Actualizar BCV">
                    {busyBcv ? '⏳' : '↻'}
                  </button>
                </div>
              </div>
              <div className="mono" style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--primary)' }}>{bs(tasaActual?.usd)}</div>
              <div className="muted" style={{ fontSize: '.7rem', marginTop: '.15rem' }}>Oficial Venezuela</div>
            </div>

            <div className="card" style={{ padding: '.85rem .95rem', borderColor: manualAbierto && mMoneda === 'EUR' ? 'var(--primary)' : undefined }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '.25rem' }}>
                <span className="muted" style={{ fontSize: '.72rem', fontWeight: 700 }}>🇪🇺 EUR · BCV</span>
                <div style={{ display: 'flex', gap: '.15rem' }}>
                  {isAdmin && (
                    <button type="button" className="btn btn-xs btn-ghost" onClick={() => abrirAjusteManual('EUR')} disabled={anyBusy} title="Ajustar manualmente EUR · BCV">
                      ✏️
                    </button>
                  )}
                  <button type="button" className="btn btn-xs btn-ghost" onClick={actualizarBcv} disabled={anyBusy} title="Actualizar BCV">
                    {busyBcv ? '⏳' : '↻'}
                  </button>
                </div>
              </div>
              <div className="mono" style={{ fontSize: '1.2rem', fontWeight: 800 }}>{bs(tasaActual?.eur)}</div>
              <div className="muted" style={{ fontSize: '.7rem', marginTop: '.15rem' }}>Oficial Venezuela</div>
            </div>

            <div className="card" style={{ padding: '.85rem .95rem', borderColor: manualAbierto && mMoneda === 'USDT' ? 'var(--primary)' : 'rgba(245, 158, 11, 0.35)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '.25rem' }}>
                <span className="muted" style={{ fontSize: '.72rem', fontWeight: 700 }}>🟡 USDT · BINANCE</span>
                <div style={{ display: 'flex', gap: '.15rem' }}>
                  {isAdmin && (
                    <button type="button" className="btn btn-xs btn-ghost" onClick={() => abrirAjusteManual('USDT')} disabled={anyBusy} title="Ajustar manualmente USDT · Binance">
                      ✏️
                    </button>
                  )}
                  <button type="button" className="btn btn-xs btn-ghost" onClick={actualizarBinance} disabled={anyBusy} title="Actualizar Binance P2P ahora">
                    {busyBin ? '⏳' : '↻'}
                  </button>
                </div>
              </div>
              <div className="mono" style={{ fontSize: '1.2rem', fontWeight: 800, color: '#fbbf24' }}>{bs(usdtVes)}</div>
              <div className="muted" style={{ fontSize: '.7rem', marginTop: '.15rem' }}>
                {binance?.buy || binance?.sell
                  ? `C ${bs(binance.buy)} / V ${bs(binance.sell)}`
                  : 'P2P Promedio'}
                {spreadPct != null && ` · ${spreadPct >= 0 ? `+${spreadPct.toFixed(1)}%` : `${spreadPct.toFixed(1)}%`}`}
              </div>
            </div>

            <div className="card" style={{ padding: '.85rem .95rem', borderColor: manualAbierto && mMoneda === 'COP' ? 'var(--primary)' : undefined }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '.25rem' }}>
                <span className="muted" style={{ fontSize: '.72rem', fontWeight: 700 }}>🇨🇴 COP · TRM</span>
                <div style={{ display: 'flex', gap: '.15rem' }}>
                  {isAdmin && (
                    <button type="button" className="btn btn-xs btn-ghost" onClick={() => abrirAjusteManual('COP')} disabled={anyBusy} title="Ajustar manualmente COP · TRM">
                      ✏️
                    </button>
                  )}
                  <button type="button" className="btn btn-xs btn-ghost" onClick={actualizarCop} disabled={anyBusy} title="Actualizar TRM Colombia">
                    {busyCop ? '⏳' : '↻'}
                  </button>
                </div>
              </div>
              <div className="mono" style={{ fontSize: '1.12rem', fontWeight: 800 }}>{copUsdFmt(copUsd)}</div>
              <div className="muted" style={{ fontSize: '.7rem', marginTop: '.15rem' }}>Pesos por 1 USD</div>
            </div>

            <div className="card" style={{ padding: '.85rem .95rem', borderColor: manualAbierto && mMoneda === 'BRL' ? 'var(--primary)' : undefined }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '.25rem' }}>
                <span className="muted" style={{ fontSize: '.72rem', fontWeight: 700 }}>🇧🇷 BRL · REAL</span>
                <div style={{ display: 'flex', gap: '.15rem' }}>
                  {isAdmin && (
                    <button type="button" className="btn btn-xs btn-ghost" onClick={() => abrirAjusteManual('BRL')} disabled={anyBusy} title="Ajustar manualmente BRL · Real">
                      ✏️
                    </button>
                  )}
                  <button type="button" className="btn btn-xs btn-ghost" onClick={actualizarBrl} disabled={anyBusy} title="Actualizar Real brasileño">
                    {busyBrl ? '⏳' : '↻'}
                  </button>
                </div>
              </div>
              <div className="mono" style={{ fontSize: '1.12rem', fontWeight: 800 }}>{brlUsdFmt(brlUsd)}</div>
              <div className="muted" style={{ fontSize: '.7rem', marginTop: '.15rem' }}>Reales por 1 USD</div>
            </div>
          </div>

          {/* Calculadora integrada directamente en la vista principal */}
          {bloqueCalculadora(true)}

          {/* Corrección manual (plegable para no estorbar el uso diario) */}
          {isAdmin && (
            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '.5rem' }}>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => setManualAbierto((v) => !v)}
                  style={{ fontWeight: 700, paddingLeft: 0 }}
                >
                  {manualAbierto ? '▾' : '▸'} Corregir / registrar tasa manual
                </button>
                <span className="badge badge-warning" style={{ fontSize: '.7rem' }}>Admin</span>
              </div>

              {manualAbierto && (
                <div style={{ marginTop: '.75rem', paddingTop: '.75rem', borderTop: '1px solid var(--border)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '.45rem', flexWrap: 'wrap', marginBottom: '.55rem', fontSize: '.76rem' }}>
                    <span className="muted">Ajustando tarjeta:</span>
                    <span className="badge badge-info">{MONEDA_ETIQUETAS[mMoneda] ?? mMoneda}</span>
                  </div>
                  <div style={{ display: 'flex', gap: '.6rem', alignItems: 'flex-end', flexWrap: 'wrap' }}>
                    <div className="form-row" style={{ margin: 0 }}>
                      <label>Fecha valor</label>
                      <div style={{ display: 'flex', gap: '.25rem', flexWrap: 'wrap' }}>
                        <input
                          className="input"
                          type="date"
                          value={mFecha}
                          onChange={(e) => setMFecha(e.target.value)}
                          style={{ width: '145px' }}
                        />
                        <button
                          type="button"
                          className={`btn btn-xs ${mFecha === hoyVE() ? 'btn-primary' : 'btn-ghost'}`}
                          onClick={() => setMFecha(hoyVE())}
                        >
                          Hoy
                        </button>
                        <button
                          type="button"
                          className={`btn btn-xs ${mFecha === mananaVE() ? 'btn-primary' : 'btn-ghost'}`}
                          onClick={() => setMFecha(mananaVE())}
                        >
                          Mañana
                        </button>
                        {fechaEfectivaDefault !== hoyVE() && (
                          <button
                            type="button"
                            className={`btn btn-xs ${mFecha === fechaEfectivaDefault ? 'btn-primary' : 'btn-ghost'}`}
                            onClick={() => setMFecha(fechaEfectivaDefault)}
                            title="Próximo día hábil bancario (Lunes)"
                          >
                            {nombreDiaCap(fechaEfectivaDefault)}
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="form-row" style={{ margin: 0 }}>
                      <label>Tasa / Tarjeta</label>
                      <select className="select" value={mMoneda} onChange={(e) => setMMoneda(e.target.value)}>
                        {monedasTasa.map((m) => <option key={m} value={m}>{MONEDA_ETIQUETAS[m] ?? m}</option>)}
                      </select>
                    </div>
                    <div className="form-row" style={{ margin: 0 }}>
                      <label>{mMoneda === 'COP' ? 'Valor (COP por $)' : mMoneda === 'BRL' ? 'Valor (R$ por $)' : 'Valor (Bs)'}</label>
                      <input
                        ref={manualInputRef}
                        key={mTasaKey}
                        name="m-tasa"
                        className="input mono"
                        type="text"
                        inputMode="decimal"
                        defaultValue={mTasa}
                        onChange={(e) => setMTasa(e.target.value)}
                        placeholder="0,00"
                      />
                    </div>
                    <button className="btn btn-sm btn-primary" onClick={guardarManual} disabled={anyBusy}>
                      {busyBcv ? 'Guardando…' : 'Guardar manual'}
                    </button>
                  </div>
                  <div className="muted" style={{ fontSize: '.72rem', marginTop: '.45rem' }}>
                    💡 Puedes tocar el botón <strong>✏️</strong> en cualquier tarjeta arriba para seleccionarla directo. La tasa manual manda sobre la oficial.
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        /* ── Pestaña Historial: Vista por día (legible) o Detalle ─────────── */
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '.5rem', marginBottom: '.65rem' }}>
            <div style={{ display: 'flex', gap: '.35rem', flexWrap: 'wrap' }}>
              {([['hoy', 'Hoy'], ['ayer', 'Ayer'], ['7d', '7 días'], ['30d', '30 días'], ['mes', 'Este mes'], ['mespasado', 'Mes pasado']] as const).map(([k, lbl]) => (
                <button key={k} className="btn btn-sm btn-ghost" onClick={() => { const r = rangoPreset(k); setFiltros((f) => ({ ...f, ...r })); }}>
                  {lbl}
                </button>
              ))}
            </div>

            <div className="view-toggle" style={{ margin: 0 }}>
              <button type="button" className={vistaHist === 'tarjetas' ? 'active' : ''} onClick={() => setVistaHist('tarjetas')}>
                🗂 Tarjetas
              </button>
              <button type="button" className={vistaHist === 'por_dia' ? 'active' : ''} onClick={() => setVistaHist('por_dia')}>
                📅 Tabla por día
              </button>
              <button type="button" className={vistaHist === 'detalle' ? 'active' : ''} onClick={() => setVistaHist('detalle')}>
                📋 Lista detallada
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '.3rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '.65rem' }}>
            <span className="muted" style={{ fontSize: '.74rem', marginRight: '.2rem' }}>Día de la semana:</span>
            {DIAS_SEMANA_FILTRO.map((d) => (
              <button
                key={d.key || 'all'}
                type="button"
                className={`btn btn-xs ${diaFiltro === d.key ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setDiaFiltro(d.key)}
              >
                {d.label}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', gap: '.6rem', alignItems: 'flex-end', flexWrap: 'wrap', marginBottom: '.75rem' }}>
            <div className="form-row" style={{ margin: 0 }}>
              <label>Desde</label>
              <input className="input" type="date" value={filtros.desde} onChange={(e) => setFiltros((f) => ({ ...f, desde: e.target.value }))} />
            </div>
            <div className="form-row" style={{ margin: 0 }}>
              <label>Hasta</label>
              <input className="input" type="date" value={filtros.hasta} onChange={(e) => setFiltros((f) => ({ ...f, hasta: e.target.value }))} />
            </div>
            {vistaHist === 'detalle' && (
              <div className="form-row" style={{ margin: 0 }}>
                <label>Moneda</label>
                <select className="select" value={filtros.moneda} onChange={(e) => setFiltros((f) => ({ ...f, moneda: e.target.value }))}>
                  <option value="">Todas</option>
                  {monedasTasa.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
            )}
            {(filtros.desde || filtros.hasta || filtros.moneda || diaFiltro) && (
              <button className="btn btn-sm btn-ghost" onClick={() => { setFiltros({ desde: '', hasta: '', moneda: '' }); setDiaFiltro(''); }}>Limpiar</button>
            )}
          </div>

          {vistaHist === 'tarjetas' ? (
            loading ? (
              <div className="card muted" style={{ textAlign: 'center' }}>Cargando…</div>
            ) : !filasPorDia.length ? (
              <div className="card muted" style={{ textAlign: 'center' }}>Sin registros en ese rango o día.</div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(225px, 1fr))', gap: '.7rem' }}>
                {filasPorDia.map((d) => {
                  const tieneManual = d.usd?.fuente === 'manual' || d.eur?.fuente === 'manual' || d.usdt?.fuente === 'manual';
                  return (
                    <div key={d.fecha} className="card" style={{ padding: '.85rem .95rem', display: 'flex', flexDirection: 'column', gap: '.5rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border)', paddingBottom: '.45rem' }}>
                        <div>
                          <div style={{ fontSize: '.74rem', fontWeight: 700, color: 'var(--primary)' }}>
                            {nombreDiaCap(d.fecha)}
                          </div>
                          <div className="mono" style={{ fontSize: '.92rem', fontWeight: 700 }}>
                            {date(d.fecha)}
                          </div>
                        </div>
                        {tieneManual && <span className="badge badge-warning" style={{ fontSize: '.64rem' }}>Manual</span>}
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '.3rem', fontSize: '.82rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '.5rem' }}>
                          <span className="muted">USD (BCV)</span>
                          <strong className="mono">{d.usd ? bs(d.usd.tasa) : '—'}</strong>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '.5rem' }}>
                          <span className="muted">EUR (BCV)</span>
                          <span className="mono">{d.eur ? bs(d.eur.tasa) : '—'}</span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '.5rem' }}>
                          <span className="muted">USDT (Binance)</span>
                          <strong className="mono" style={{ color: d.usdt ? '#fbbf24' : undefined }}>
                            {d.usdt ? bs(d.usdt.tasa) : '—'}
                          </strong>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '.5rem' }}>
                          <span className="muted">COP (TRM)</span>
                          <span className="mono">{d.cop ? copUsdFmt(d.cop.tasa) : '—'}</span>
                        </div>
                        {d.brl && (
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '.5rem' }}>
                            <span className="muted">BRL (R$)</span>
                            <span className="mono">{brlUsdFmt(d.brl.tasa)}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : vistaHist === 'por_dia' ? (
            <div className="table-wrap">
              <table className="table" style={{ fontSize: '.85rem' }}>
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th style={{ textAlign: 'right' }}>USD (BCV)</th>
                    <th style={{ textAlign: 'right' }}>EUR (BCV)</th>
                    <th style={{ textAlign: 'right' }}>USDT (Binance)</th>
                    <th style={{ textAlign: 'right' }}>COP (TRM)</th>
                    <th style={{ textAlign: 'right' }}>BRL (R$)</th>
                  </tr>
                </thead>
                <tbody>
                  {loading && <tr><td colSpan={6} className="muted" style={{ textAlign: 'center' }}>Cargando…</td></tr>}
                  {!loading && !filasPorDia.length && <tr><td colSpan={6} className="muted" style={{ textAlign: 'center' }}>Sin registros en ese rango o día.</td></tr>}
                  {!loading && filasPorDia.map((d) => (
                    <tr key={d.fecha}>
                      <td style={{ fontWeight: 600 }}>
                        <span className="muted" style={{ fontSize: '.76rem', marginRight: '.4rem' }}>{nombreDiaCap(d.fecha).slice(0, 3)}</span>
                        {date(d.fecha)}
                      </td>
                      <td className="mono" style={{ textAlign: 'right' }}>
                        {d.usd ? bs(d.usd.tasa) : '—'}
                        {d.usd?.fuente === 'manual' && <span className="badge badge-warning" style={{ marginLeft: '.25rem', fontSize: '.62rem' }}>M</span>}
                      </td>
                      <td className="mono" style={{ textAlign: 'right' }}>{d.eur ? bs(d.eur.tasa) : '—'}</td>
                      <td className="mono" style={{ textAlign: 'right', color: d.usdt ? '#fbbf24' : undefined }}>
                        {d.usdt ? bs(d.usdt.tasa) : '—'}
                      </td>
                      <td className="mono" style={{ textAlign: 'right' }}>{d.cop ? copUsdFmt(d.cop.tasa) : '—'}</td>
                      <td className="mono" style={{ textAlign: 'right' }}>{d.brl ? brlUsdFmt(d.brl.tasa) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="table" style={{ fontSize: '.86rem' }}>
                <thead><tr><th>Fecha</th><th>Moneda</th><th style={{ textAlign: 'right' }}>Tasa</th><th>Fuente</th></tr></thead>
                <tbody>
                  {loading && <tr><td colSpan={4} className="muted" style={{ textAlign: 'center' }}>Cargando…</td></tr>}
                  {!loading && !filasFiltradasDia.length && <tr><td colSpan={4} className="muted" style={{ textAlign: 'center' }}>Sin registros.</td></tr>}
                  {!loading && filasFiltradasDia.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <span className="muted" style={{ fontSize: '.76rem', marginRight: '.4rem' }}>{nombreDiaCap(r.fecha).slice(0, 3)}</span>
                        {date(r.fecha)}
                      </td>
                      <td><strong>{r.moneda}</strong></td>
                      <td className="mono" style={{ textAlign: 'right' }}>{fmtTasa(r.moneda, r.tasa)}</td>
                      <td><span className="muted">{fuenteLabel(r.fuente)}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
