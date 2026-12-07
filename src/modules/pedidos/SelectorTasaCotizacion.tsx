import { useRef } from 'react';
import {
  calcularMontoBs,
  configTipoTasa,
  etiquetaPillTasa,
  formatearBs,
  formatearMontoEnTipo,
  formatearNumeroEs,
  OPCIONES_TASA_COTIZACION,
  type TasasReferenciaCotizacion,
  type TipoTasaCotizacion,
} from './tasaCotizacion';

export interface SelectorTasaCotizacionProps {
  tipo: TipoTasaCotizacion;
  tasaAplicada: number;
  referencias: TasasReferenciaCotizacion;
  onSelectTipo: (tipo: TipoTasaCotizacion) => void;
  onChangeTasaAplicada: (valor: number) => void;
  /** Opcional: cuando está en Euro BCV, permite ver/ajustar también la tasa USD BCV para la paridad €/$. */
  tasaUsdBcv?: number;
  onChangeTasaUsdBcv?: (valor: number) => void;
  /** Monto total en la moneda de la cotización (para mostrar siempre su conversión a Bs). */
  totalEnMoneda?: number;
  /** Equivalente en USD a BCV (cuando aplica conversión desde EUR). */
  totalUsdBcv?: number | null;
  /** Factor de conversión informativo (ej. 1 € = $1,0821). */
  notaConversion?: string | null;
}

const ACCENT = '#ea580c';
const ACCENT_SOFT = 'rgba(234, 88, 12, 0.14)';
const PILL_BG = 'rgba(245, 158, 11, 0.16)';
const PILL_BORDER = 'rgba(245, 158, 11, 0.38)';
const PILL_TEXT = '#f59e0b';

export function SelectorTasaCotizacion({
  tipo,
  tasaAplicada,
  referencias,
  onSelectTipo,
  onChangeTasaAplicada,
  tasaUsdBcv,
  onChangeTasaUsdBcv,
  totalEnMoneda = 0,
  totalUsdBcv = null,
  notaConversion = null,
}: SelectorTasaCotizacionProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const cfg = configTipoTasa(tipo);
  const totalBs = calcularMontoBs(totalEnMoneda, tasaAplicada);

  function valorTarjeta(t: TipoTasaCotizacion): string {
    if (t === 'usd_bcv') {
      const v = tipo === 'usd_bcv' && tasaAplicada > 0 ? tasaAplicada : referencias.usdBcv;
      return v > 0 ? formatearBs(v) : 'Sin tasa';
    }
    if (t === 'eur_bcv') {
      const v = tipo === 'eur_bcv' && tasaAplicada > 0 ? tasaAplicada : referencias.eurBcv;
      return v > 0 ? formatearBs(v) : 'Sin tasa';
    }
    if (t === 'usdt') {
      const v = tipo === 'usdt' && tasaAplicada > 0 ? tasaAplicada : referencias.usdt;
      return v > 0 ? formatearBs(v) : 'Sin tasa';
    }
    if (tipo === 'acordada' && tasaAplicada > 0) {
      return formatearBs(tasaAplicada);
    }
    return 'Definir abajo';
  }

  function handleElegir(next: TipoTasaCotizacion) {
    onSelectTipo(next);
    if (next === 'acordada') {
      window.setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 0);
    }
  }

  return (
    <div
      className="card"
      style={{
        padding: '.9rem 1rem',
        marginBottom: '.75rem',
        border: '1px solid rgba(234, 88, 12, 0.32)',
        borderRadius: 12,
      }}
    >
      {/* Encabezado + píldora de tasa activa */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: '.6rem',
          marginBottom: '.75rem',
        }}
      >
        <div style={{ minWidth: 220, flex: '1 1 320px' }}>
          <div style={{ fontWeight: 700, fontSize: '.92rem', display: 'flex', alignItems: 'center', gap: '.4rem' }}>
            <span aria-hidden="true">🔄</span>
            <span>Tasa a la que se trabaja esta cotización</span>
          </div>
          <div className="muted" style={{ fontSize: '.77rem', marginTop: '.2rem', lineHeight: 1.4 }}>
            Marcá a qué tasa cotizó el proveedor. Toda la cotización mostrará siempre su conversión en{' '}
            <strong style={{ color: 'var(--text, inherit)' }}>Bolívares (Bs)</strong> según la tasa elegida.
          </div>
        </div>
        <div
          className="mono"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '.35rem',
            padding: '.3rem .75rem',
            borderRadius: 999,
            background: PILL_BG,
            border: `1px solid ${PILL_BORDER}`,
            color: PILL_TEXT,
            fontWeight: 700,
            fontSize: '.78rem',
            whiteSpace: 'nowrap',
          }}
        >
          {etiquetaPillTasa(tipo, tasaAplicada)}
        </div>
      </div>

      {/* 4 tarjetas seleccionables */}
      <div
        role="radiogroup"
        aria-label="Tasa de referencia de la cotización"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
          gap: '.6rem',
        }}
      >
        {OPCIONES_TASA_COTIZACION.map((op) => {
          const activa = tipo === op.tipo;
          return (
            <button
              key={op.tipo}
              type="button"
              role="radio"
              aria-checked={activa}
              onClick={() => handleElegir(op.tipo)}
              style={{
                textAlign: 'left',
                cursor: 'pointer',
                padding: '.72rem .8rem',
                borderRadius: 10,
                border: activa ? `1.5px solid ${ACCENT}` : '1px solid var(--border)',
                background: activa ? ACCENT_SOFT : 'var(--bg-2, rgba(255,255,255,0.02))',
                color: 'inherit',
                display: 'flex',
                flexDirection: 'column',
                gap: '.35rem',
                transition: 'border-color .15s ease, background .15s ease',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '.45rem', width: '100%' }}>
                <span
                  aria-hidden="true"
                  style={{
                    width: 17,
                    height: 17,
                    borderRadius: 4,
                    flexShrink: 0,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '.72rem',
                    fontWeight: 800,
                    background: activa ? ACCENT : 'transparent',
                    border: activa ? `1.5px solid ${ACCENT}` : '1.5px solid var(--border-strong, rgba(148,163,184,0.5))',
                    color: '#fff',
                  }}
                >
                  {activa ? '✓' : ''}
                </span>
                <span aria-hidden="true" style={{ fontSize: '.9rem' }}>{op.emoji}</span>
                <span style={{ fontWeight: 700, fontSize: '.84rem', lineHeight: 1.2 }}>{op.titulo}</span>
                <span
                  className="muted mono"
                  style={{
                    marginLeft: 'auto',
                    fontSize: '.68rem',
                    fontWeight: 700,
                    letterSpacing: '.03em',
                  }}
                >
                  {op.codigoMoneda}
                </span>
              </div>

              <div
                className="mono"
                style={{
                  fontWeight: 700,
                  fontSize: '.86rem',
                  color: PILL_TEXT,
                  paddingLeft: '1.55rem',
                }}
              >
                {valorTarjeta(op.tipo)}
              </div>

              <div
                className="muted"
                style={{
                  fontSize: '.72rem',
                  lineHeight: 1.35,
                  paddingLeft: '1.55rem',
                }}
              >
                {op.descripcion}
              </div>
            </button>
          );
        })}
      </div>

      {/* Divisor + input de tasa aplicada ajustable + resumen en Bs */}
      <div
        style={{
          borderTop: '1px solid var(--border)',
          marginTop: '.8rem',
          paddingTop: '.7rem',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '.8rem',
          alignItems: 'flex-end',
        }}
      >
        <div className="form-row" style={{ margin: 0, minWidth: 220 }}>
          <label
            htmlFor="selector-tasa-aplicada-input"
            className="muted"
            style={{
              fontSize: '.7rem',
              fontWeight: 700,
              letterSpacing: '.04em',
              textTransform: 'uppercase',
            }}
          >
            Valor de tasa aplicada ({cfg.unidadTasa}) (ajustable)
          </label>
          <input
            ref={inputRef}
            id="selector-tasa-aplicada-input"
            className="input mono"
            type="number"
            min={0}
            step="any"
            value={tasaAplicada > 0 ? tasaAplicada : ''}
            onChange={(e) => onChangeTasaAplicada(Math.max(0, Number(e.target.value) || 0))}
            placeholder={tipo === 'acordada' ? 'Escribe la tasa pactada…' : '0,00'}
            style={{ width: 220, fontWeight: 700 }}
          />
        </div>

        {tipo === 'eur_bcv' && onChangeTasaUsdBcv && (
          <div className="form-row" style={{ margin: 0 }}>
            <label
              htmlFor="selector-tasa-usd-bcv-ref"
              className="muted"
              style={{
                fontSize: '.7rem',
                fontWeight: 700,
                letterSpacing: '.04em',
                textTransform: 'uppercase',
              }}
            >
              Referencia Dólar BCV (BS/$)
            </label>
            <input
              id="selector-tasa-usd-bcv-ref"
              className="input mono"
              type="number"
              min={0}
              step="any"
              value={(tasaUsdBcv ?? 0) > 0 ? tasaUsdBcv : ''}
              onChange={(e) => onChangeTasaUsdBcv(Math.max(0, Number(e.target.value) || 0))}
              placeholder="0,00"
              style={{ width: 150 }}
            />
          </div>
        )}

        <div style={{ marginLeft: 'auto', textAlign: 'right', fontSize: '.78rem', lineHeight: 1.55 }}>
          {tasaAplicada > 0 ? (
            <>
              <div className="muted">
                1 {cfg.simbolo} = <strong className="mono" style={{ color: 'var(--text, inherit)' }}>{formatearBs(tasaAplicada)}</strong>
                {notaConversion ? <> · {notaConversion}</> : null}
              </div>
              {totalEnMoneda > 0 && (
                <div>
                  <strong className="mono">{formatearMontoEnTipo(totalEnMoneda, tipo)}</strong>
                  {' → '}
                  <strong className="mono" style={{ color: PILL_TEXT }}>
                    {formatearBs(totalBs)}
                  </strong>
                  {totalUsdBcv != null && totalUsdBcv > 0 && tipo === 'eur_bcv' && (
                    <span className="muted mono"> ({`$ ${formatearNumeroEs(totalUsdBcv)}`} a BCV)</span>
                  )}
                </div>
              )}
            </>
          ) : (
            <div style={{ color: 'var(--warning, #d97706)', fontWeight: 600 }}>
              ⚠️ {tipo === 'acordada'
                ? 'Define la tasa acordada para calcular la conversión en Bolívares.'
                : 'Indica una tasa válida para calcular la conversión en Bolívares.'}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
