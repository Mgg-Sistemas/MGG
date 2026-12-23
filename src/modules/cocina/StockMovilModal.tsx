/* ============================================================
   MGG · Cocina · Consulta de stock + reporte por WhatsApp (Teléfono)

   Permite al cocinero buscar y consultar la existencia actual de los
   artículos de Cocina y emitir reportes por WhatsApp con el formato del
   módulo: del stock completo, de un artículo puntual o de una diferencia
   entre lo que muestra el sistema y lo real (notificando también a PC).
   ============================================================ */
import { useMemo, useState } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { CompartirWhatsapp } from '@/shared/ui/CompartirWhatsapp';
import { EmptyState } from '@/shared/ui/EmptyState';
import { toast } from '@/shared/ui/Toast';
import { num } from '@/shared/lib/format';
import { norm } from '@/shared/lib/texto';
import type { Producto } from '@/shared/lib/types';
import { esStockBajo, mensajeStockDiferencia, mensajeStockItem, mensajeStockTotal } from './mensajeStock';
import { reportarDiferenciaStock } from './reportesStock.repository';

export function StockMovilModal({
  cocinaId,
  cocinaNombre,
  viveres,
  actor,
  actorName,
  onClose,
}: {
  cocinaId: string;
  cocinaNombre: string;
  viveres: Producto[];
  actor: string;
  actorName?: string | null;
  onClose: () => void;
}) {
  const [buscar, setBuscar] = useState('');
  const [soloCriticos, setSoloCriticos] = useState(false);
  const [elegido, setElegido] = useState<Producto | null>(null);
  const [mostrarFormDif, setMostrarFormDif] = useState(false);
  const [cantidadReal, setCantidadReal] = useState('');
  const [notaDif, setNotaDif] = useState('');
  const [enviandoDif, setEnviandoDif] = useState(false);

  const reportadoPor = actorName?.trim() || actor;

  const criticosCount = useMemo(
    () => viveres.filter((p) => (Number(p.stock) || 0) <= 0 || esStockBajo(p)).length,
    [viveres],
  );

  const lista = useMemo(() => {
    const q = norm(buscar).trim();
    return viveres.filter((p) => {
      if (soloCriticos && !((Number(p.stock) || 0) <= 0 || esStockBajo(p))) return false;
      if (!q) return true;
      return norm(`${p.nombre} ${p.sku} ${p.categoria ?? ''}`).includes(q);
    });
  }, [viveres, buscar, soloCriticos]);

  function abrirItem(p: Producto) {
    setElegido(p);
    setMostrarFormDif(false);
    setCantidadReal('');
    setNotaDif('');
  }

  async function guardarDiferenciaEnSistema(p: Producto, parsedReal: number | null) {
    setEnviandoDif(true);
    try {
      await reportarDiferenciaStock({
        cocinaId,
        cocinaNombre,
        producto: p,
        cantidadReal: parsedReal,
        nota: notaDif,
        actor,
        actorName,
      });
      toast(`Diferencia reportada para ${cocinaNombre}`, 'success');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo enviar el aviso al sistema', 'error');
    } finally {
      setEnviandoDif(false);
    }
  }

  if (elegido) {
    const stock = Number(elegido.stock) || 0;
    const min = Number(elegido.stock_min) || 0;
    const critico = stock <= 0 || esStockBajo(elegido);
    const rawReal = cantidadReal.trim().replace(',', '.');
    const parsedReal = rawReal && Number.isFinite(Number(rawReal)) && Number(rawReal) >= 0
      ? Number(rawReal)
      : null;

    return (
      <Modal
        key={`stock-item-${elegido.id}`}
        className="coc-modal"
        title={`📦 ${elegido.nombre}`}
        size="md"
        minimizable={false}
        onClose={() => setElegido(null)}
        footer={
          <>
            <button type="button" className="btn btn-ghost btn-grande" onClick={() => setElegido(null)}>
              ↩ Volver al listado
            </button>
            <button type="button" className="btn btn-primary btn-grande" onClick={onClose}>
              Cerrar
            </button>
          </>
        }
      >
        <div className="coc-m-stats c2">
          <div className="coc-m-stat">
            <div className="coc-m-stat-lbl">Existencia en sistema</div>
            <div className="coc-m-stat-val" style={{ color: critico ? 'var(--danger)' : 'var(--success)' }}>
              {num(stock)} {elegido.unidad ?? ''}
            </div>
            <div className="coc-m-stat-sub">{elegido.sku}</div>
          </div>
          <div className="coc-m-stat">
            <div className="coc-m-stat-lbl">Mínimo configurado</div>
            <div className="coc-m-stat-val">{min > 0 ? `${num(min)} ${elegido.unidad ?? ''}` : '—'}</div>
            <div className="coc-m-stat-sub">{stock <= 0 ? 'Sin existencia' : esStockBajo(elegido) ? 'Bajo mínimo' : 'Disponible'}</div>
          </div>
        </div>

        <CompartirWhatsapp texto={mensajeStockItem(elegido, { cocina: cocinaNombre, reportadoPor })} />

        <div style={{ marginTop: '.85rem' }}>
          {!mostrarFormDif ? (
            <button
              type="button"
              className="btn btn-ghost btn-grande"
              style={{ width: '100%', borderColor: 'color-mix(in srgb, var(--warning) 45%, var(--border))', color: 'var(--warning)' }}
              onClick={() => setMostrarFormDif(true)}
            >
              🚨 Reportar diferencia de stock
            </button>
          ) : (
            <div className="coc-m-callout warn" style={{ display: 'grid', gap: '.55rem', marginBottom: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.5rem' }}>
                <strong style={{ fontSize: '.85rem' }}>Reportar diferencia de stock</strong>
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => setMostrarFormDif(false)}>
                  Cerrar
                </button>
              </div>
              <label style={{ display: 'grid', gap: '.25rem', fontSize: '.78rem' }}>
                <span>Existencia real observada ({elegido.unidad || 'und'}) · opcional</span>
                <input
                  className="input surt-input"
                  type="number"
                  step="any"
                  min="0"
                  inputMode="decimal"
                  value={cantidadReal}
                  onChange={(e) => setCantidadReal(e.target.value)}
                  placeholder={`Sistema indica ${num(stock)}`}
                />
              </label>
              <label style={{ display: 'grid', gap: '.25rem', fontSize: '.78rem' }}>
                <span>Observación · opcional</span>
                <input
                  className="input surt-input"
                  type="text"
                  maxLength={240}
                  value={notaDif}
                  onChange={(e) => setNotaDif(e.target.value)}
                  placeholder="Ej.: Solo quedan 2 bolsas abiertas en alacena"
                />
              </label>
              <button
                type="button"
                className="btn btn-ghost btn-grande"
                disabled={enviandoDif}
                onClick={() => void guardarDiferenciaEnSistema(elegido, parsedReal)}
              >
                {enviandoDif ? 'Enviando aviso…' : '🔔 Avisar al analista en sistema'}
              </button>
              <CompartirWhatsapp
                texto={mensajeStockDiferencia(elegido, {
                  cocina: cocinaNombre,
                  cantidadReal: parsedReal,
                  nota: notaDif,
                  reportadoPor,
                })}
                onAccion={() => { void reportarDiferenciaStock({ cocinaId, cocinaNombre, producto: elegido, cantidadReal: parsedReal, nota: notaDif, actor, actorName }).catch(() => {}); }}
              />
            </div>
          )}
        </div>
      </Modal>
    );
  }

  return (
      <Modal
      key="stock-list"
      className="coc-modal"
      title={`📦 Stock · ${cocinaNombre}`}
      size="md"
      minimizable={false}
      onClose={onClose}
      footer={
        <button type="button" className="btn btn-primary btn-grande" onClick={onClose}>
          Cerrar
        </button>
      }
    >
      <div style={{ marginBottom: '.65rem' }}>
        <CompartirWhatsapp
          texto={mensajeStockTotal(lista, {
            titulo: soloCriticos ? 'STOCK CRÍTICO DE COCINA' : 'STOCK ACTUAL DE COCINA',
            cocina: cocinaNombre,
            reportadoPor,
          })}
        />
      </div>

      <div className="coc-stock-tools">
        <input
          className="input surt-input"
          type="search"
          value={buscar}
          onChange={(e) => setBuscar(e.target.value)}
          placeholder="🔍 Buscar artículo o código…"
        />
        <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn btn-sm ${!soloCriticos ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setSoloCriticos(false)}
          >
            Todos ({viveres.length})
          </button>
          <button
            type="button"
            className={`btn btn-sm ${soloCriticos ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setSoloCriticos(true)}
          >
            Bajos / 0 ({criticosCount})
          </button>
        </div>
      </div>

      {!lista.length ? (
        <EmptyState icon="📦" message="No hay artículos que coincidan con el filtro." />
      ) : (
        <div className="coc-stock-list">
          {lista.map((p) => {
            const stock = Number(p.stock) || 0;
            const sinStock = stock <= 0;
            const bajo = !sinStock && esStockBajo(p);
            return (
              <button
                key={p.id}
                type="button"
                className="coc-stock-row"
                onClick={() => abrirItem(p)}
              >
                <span style={{ minWidth: 0, textAlign: 'left' }}>
                  <span className="coc-stock-name">{p.nombre}</span>
                  <span className="coc-stock-sku">{p.sku}</span>
                </span>
                <span className={`coc-stock-qty${sinStock ? ' danger' : bajo ? ' warn' : ''}`}>
                  {num(stock)} <small>{p.unidad ?? ''}</small>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </Modal>
  );
}
