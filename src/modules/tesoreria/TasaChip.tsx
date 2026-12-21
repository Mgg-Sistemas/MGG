import { useCallback, useEffect, useState } from 'react';
import type { TasaHoy } from '@/shared/lib/types';
import { useRealtime } from '@/shared/lib/useRealtime';
import { bustTasasCache, getEuroBcvVigente, getTasaHoy, getTasasMercado, refrescarBinanceSiVencido, refrescarTasasSiVencido, type TasasMercado } from './tasas.repository';
import { HistorialTasasModal } from './HistorialTasasModal';

/** Tasa (Bs por unidad) con 2 decimales, es-VE. */
function r2(n: number | null | undefined): string {
  if (n == null) return '—';
  return Number(n).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Fecha corta DD MMM (es-VE, Caracas). */
function fechaCorta(iso: string | null): string {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('es-VE', { day: '2-digit', month: 'short', timeZone: 'America/Caracas' }).format(new Date(`${iso}T12:00:00`));
  } catch { return iso; }
}

/** Chip de tasas BCV (USD/EUR del día) en el navbar. Clic → Historial de Tasas. */
export function TasaChip() {
  const [tasa, setTasa] = useState<TasaHoy | null>(null);
  const [euroBcv, setEuroBcv] = useState<number | null>(null);
  const [mercado, setMercado] = useState<TasasMercado | null>(null);
  const [open, setOpen] = useState(false);

  const cargar = useCallback(() => {
    getEuroBcvVigente().then(setEuroBcv).catch(() => { /* conserva el último valor oficial visible */ });
    getTasaHoy().then(setTasa).catch(() => { /* offline / sin desplegar */ });
    getTasasMercado().then(setMercado).catch(() => { /* sin función desplegada */ });
  }, []);

  useEffect(() => {
    cargar();
    // Si las tasas están vencidas (>4 h) o Binance (>15 min), refresca al abrir y re-lee.
    refrescarTasasSiVencido(4).then(() => { bustTasasCache(); cargar(); }).catch(() => { /* sin red / función */ });
    const revisarBinance = () => {
      void refrescarBinanceSiVencido(15)
        .then((ok) => { if (ok) { bustTasasCache(); cargar(); } })
        .catch(() => { /* sin red / función */ });
    };
    revisarBinance();

    const onTasas = () => cargar();
    const onFocus = () => { cargar(); revisarBinance(); };
    window.addEventListener('mgg:tasas', onTasas);
    window.addEventListener('focus', onFocus);
    const id = window.setInterval(cargar, 5 * 60_000);
    // Cada 15 min: actualiza Binance P2P si pasaron >=15 min e invalida caché.
    const idBinance = window.setInterval(revisarBinance, 15 * 60_000);
    // Cada hora: fuerza el refresco general (BCV/Binance/COP) si venció (>=1 h).
    const idHora = window.setInterval(() => {
      refrescarTasasSiVencido(1).then(() => { bustTasasCache(); cargar(); }).catch(() => { /* sin red / función */ });
    }, 60 * 60_000);
    return () => {
      window.removeEventListener('mgg:tasas', onTasas);
      window.removeEventListener('focus', onFocus);
      window.clearInterval(id);
      window.clearInterval(idBinance);
      window.clearInterval(idHora);
    };
  }, [cargar]);

  // En vivo: cuando entra una tasa nueva (BCV/Binance/COP/manual), el chip se refresca al instante.
  useRealtime(['config', 'tasa_cambio', 'tasa_snapshot'], () => {
    bustTasasCache();
    cargar();
  });

  if (!tasa || tasa.usd == null) return null;

  // Tasa Binance (USDT/VES) y margen de ahorro vs BCV, para mostrarlos junto al BCV.
  const binance = mercado?.usdtVes ?? null;
  const bcvRef = mercado?.bcvUsd ?? tasa.usd;
  const margen = binance && bcvRef && binance > 0 ? ((binance - bcvRef) / binance) * 100 : null;

  return (
    <>
      <button
        type="button"
        className="tasa-chip"
        onClick={() => setOpen(true)}
        title={`Tasas de referencia (Bs por USD) · BCV ${r2(tasa.usd)}${tasa.esBancario ? ` · Rige al ${tasa.diaNombre ?? 'martes'} (feriado bancario)` : ''}${binance != null ? ` · Binance ${r2(binance)}${margen != null ? ` · ahorro ${r2(margen)} %` : ''}` : ''} · ${tasa.fecha ?? ''} · clic para ver el historial`}
        style={{
          display: 'inline-flex', alignItems: 'center', gap: '.5rem',
          background: 'transparent', border: '1px solid var(--border)', color: 'var(--text)',
          padding: '.35rem .6rem', borderRadius: 'var(--r-md)', cursor: 'pointer',
          fontSize: '.8rem', lineHeight: 1, whiteSpace: 'nowrap',
        }}
      >
        <span style={{ color: 'var(--brand, #ff8a00)', fontWeight: 700 }}>BCV</span>
        <span className="mono">$ {r2(tasa.usd)}</span>
        {euroBcv != null && <span className="mono tc-eur">€ {r2(euroBcv)}</span>}
        {binance != null && (
          <>
            <span className="tc-sep" style={{ opacity: .35 }}>·</span>
            <span style={{ color: '#f0b90b', fontWeight: 700 }} title="Binance P2P (USDT/VES)">BIN</span>
            <span className="mono">Bs {r2(binance)}</span>
            {margen != null && (
              <span className="mono tc-margen" style={{ color: margen > 0 ? '#16c784' : 'var(--muted)' }} title="Margen de ahorro pagando a BCV en vez de Binance">↓{r2(margen)}%</span>
            )}
          </>
        )}
        <span className="muted tc-fecha" style={{ fontSize: '.7rem', display: 'inline-flex', alignItems: 'center', gap: '.25rem' }}>
          {fechaCorta(tasa.fecha)}
          {tasa.esBancario && (
            <span
              style={{
                color: '#f59e0b',
                background: 'rgba(245, 158, 11, 0.15)',
                padding: '1px 4px',
                borderRadius: '3px',
                fontWeight: 600,
                fontSize: '.68rem',
              }}
              title={`Feriado Bancario (${tasa.motivoBancario ?? 'Bancario'}): Tasa oficial efectiva para el próximo día hábil (${tasa.diaNombre ?? 'martes'} ${tasa.fecha})`}
            >
              🏛 Bancario
            </span>
          )}
        </span>
      </button>
      {open && <HistorialTasasModal tasaHoy={tasa} onClose={() => setOpen(false)} onRefreshed={setTasa} />}
    </>
  );
}
