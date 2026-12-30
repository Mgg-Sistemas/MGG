import { Modal } from '@/shared/ui/Modal';
import { EMPRESA_NOMBRE } from '@/shared/lib/empresa';
import { estadoAvisoReintegro, RegistrarAvisoReintegroProveedor, VerAvisoReintegroProveedor } from './AvisoReintegroProveedor';
import { MensajeCobroReintegroModal } from './MensajeCobroReintegroModal';
/* ============================================================
   MGG · Retenciones · Devoluciones Pendientes (Reintegros Post-Pago)

   Módulo dedicado al seguimiento y cobranza de retenciones emitidas
   sobre compras u órdenes que ya fueron canceladas al 100% al proveedor.
   El proveedor debe reembolsar el monto retenido a banco o caja.
   ============================================================ */

import { CargaModulo } from '@/shared/ui/CargaModulo';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useRealtime } from '@/shared/lib/useRealtime';
import { urlAdjuntoOc } from '@/modules/pedidos/pedidos.repository';
import { previewArchivo } from '@/shared/lib/reportePreview';
import { toast } from '@/shared/ui/Toast';
import { esEmpresaPrincipal, esIdEmpresaPrincipal, ID_EMPRESA_PRINCIPAL } from './empresaActual';
import { CobrarReintegroRetencion } from './CobrarReintegroRetencion';
import {
  listarReintegrosRetenciones,
  listarReintegrosFiscalesDesdeCompras,
  sincronizarReintegrosRetenciones,
  TABLA_REINTEGROS_RETENCIONES,
} from './reintegrosRetenciones.repository';
import { esReintegroPendienteConSaldo, type EstadoReintegro, type ReintegroRetencion } from './reintegrosRetenciones';
export {
  esOrdenReintegroPostPago,
  cargarOrdenesEsperandoReintegro,
  type ReintegroEsperandoOrden,
} from '@/modules/conciliacion/conciliacionEntradas';
export {
  leerReintegrosLocales,
  leerReintegrosManuales,
  guardarReintegrosManuales,
  registrarReintegroManual,
  type ReintegroManual,
  type ReintegroPersistido,
} from './reintegrosLocales';

const fmtMonto = (n: number) => n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const bs = (n: number | null) => (n == null ? '—' : `Bs ${fmtMonto(n)}`);

/**
 * Calcula con rigor matemático los días transcurridos entre la fecha de emisión y hoy.
 * Valida estrictamente formato ISO AAAA-MM-DD y rango 2020..2050 para evitar años irreales.
 */
export function calcularDiasEspera(fechaStr?: string | null): number {
  if (!fechaStr || typeof fechaStr !== 'string') return 0;
  const limpio = fechaStr.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(limpio)) return 0;
  const anio = parseInt(limpio.slice(0, 4), 10);
  if (anio < 2020 || anio > 2050) return 0;
  const fechaMs = new Date(limpio + 'T12:00:00Z').getTime();
  if (isNaN(fechaMs)) return 0;
  const hoyMs = Date.now();
  if (fechaMs > hoyMs) return 0;
  return Math.floor((hoyMs - fechaMs) / 86400000);
}

export interface ReintegroItemFila extends ReintegroRetencion { diasEspera: number }

export interface ReintegrosPendientesViewProps {
  empresaId?: string | null;
  empresaNombre?: string;
  canWrite: boolean;
  actorName?: string | null;
  tesoreria?: boolean;
  puedeRegistrarRecepcion?: boolean;
  todasEmpresas?: boolean;
  desdeCompras?: boolean;
  soloValidados?: boolean;
  estadoInicial?: EstadoReintegro | 'todas';
}

export interface ReintegroPendienteResumen {
  empresaId: string;
  montoBs: number;
  montoUsd: number;
}

/** Carga el resumen cuantitativo de todos los reintegros aún en estado 'esperando_reintegro'. */
export async function cargarResumenReintegrosPendientes(): Promise<ReintegroPendienteResumen[]> {
  return (await listarReintegrosRetenciones())
    .filter(esReintegroPendienteConSaldo)
    .map((r) => ({ empresaId: r.empresaId || ID_EMPRESA_PRINCIPAL, montoBs: r.montoBs, montoUsd: 0 }));
}

export function ReintegrosPendientesView({
  empresaId,
  empresaNombre,
  desdeCompras = false,
  soloValidados = false,
  canWrite,
  tesoreria = false, puedeRegistrarRecepcion = false,
  todasEmpresas = false,
  estadoInicial = 'esperando_reintegro',
}: ReintegrosPendientesViewProps) {
  const [cargando, setCargando] = useState(true);
  const [filas, setFilas] = useState<ReintegroItemFila[]>([]);
  const [busqueda, setBusqueda] = useState('');
  const [filtroEstado, setFiltroEstado] = useState<EstadoReintegro | 'todas'>(estadoInicial);
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');

  const [detalleId, setDetalleId] = useState<string | null>(null);
  const detalleItem = filas.find((r) => r.id === detalleId) ?? null;
  const [recepcionItem, setRecepcionItem] = useState<ReintegroItemFila | null>(null);
  const [modalItem, setModalItem] = useState<ReintegroItemFila | null>(null);
  const [cobroItem, setCobroItem] = useState<ReintegroItemFila | null>(null);
  const [errorCarga, setErrorCarga] = useState('');
  const [exportandoHistorico, setExportandoHistorico] = useState(false);
  const esPrincipal = !empresaId || esIdEmpresaPrincipal(empresaId) || esEmpresaPrincipal({ id: empresaId });

  const cargarDatos = useCallback(async (migrar = false) => {
    setCargando(true);
    setErrorCarga('');
    try {
      if (migrar && canWrite && !tesoreria && !desdeCompras) {
        try {
          await sincronizarReintegrosRetenciones();
        } catch (e) {
          const msg = e instanceof Error ? e.message : 'revisa la conexión y los permisos.';
          // Si la tabla/RPC aún no está desplegada en MGG, `listarReintegrosRetenciones` usa el respaldo local sin alarmar al operador.
          if (!/Could not find|does not exist|42P01|PGRST205|PGRST202/i.test(msg)) {
            setErrorCarga(`No se completó la migración. Los originales locales se conservan: ${msg}`);
          }
        }
      }
      const registros = desdeCompras ? await listarReintegrosFiscalesDesdeCompras() : await listarReintegrosRetenciones(todasEmpresas ? null : empresaId || ID_EMPRESA_PRINCIPAL);
      setFilas(registros.filter((r) => r.estado !== 'esperando_reintegro' || (esReintegroPendienteConSaldo(r)
        && (!soloValidados || (r.avisoCompras && r.avisoCompras.recibido !== false))))
        .map((r) => ({ ...r, diasEspera: calcularDiasEspera(r.fechaEmision) })));
    } catch (e) {
      setErrorCarga(e instanceof Error ? e.message : 'No se pudieron leer los reintegros de la base.');
    } finally {
      setCargando(false);
    }
  }, [empresaId, todasEmpresas, canWrite, tesoreria, desdeCompras, soloValidados]);

  useEffect(() => { void cargarDatos(true); }, [cargarDatos]);
  useRealtime([TABLA_REINTEGROS_RETENCIONES], () => { void cargarDatos(); });

  const filtradas = useMemo(() => {
    return filas.filter((f) => {
      if (!todasEmpresas && esPrincipal) {
        if (f.empresaId && !esIdEmpresaPrincipal(f.empresaId) && !esEmpresaPrincipal({ id: f.empresaId })) {
          return false;
        }
      } else if (!todasEmpresas) {
        if (f.empresaId !== empresaId) {
          return false;
        }
      }

      if (filtroEstado !== 'todas' && f.estado !== filtroEstado) {
        return false;
      }

      if (desde && f.fechaEmision && f.fechaEmision < desde) return false;
      if (hasta && f.fechaEmision && f.fechaEmision > hasta) return false;

      if (busqueda.trim()) {
        const q = busqueda.trim().toLowerCase();
        const enOc = (f.codigoOc ?? '').toLowerCase().includes(q);
        const enComp = (f.numeroComprobante ?? '').toLowerCase().includes(q);
        const enProv = f.proveedor.toLowerCase().includes(q);
        const enRif = (f.proveedorRif ?? '').toLowerCase().includes(q);
        const enFact = f.facturas.some((x) => x.toLowerCase().includes(q));
        const enRef = (f.referencia ?? '').toLowerCase().includes(q);
        if (!enOc && !enComp && !enProv && !enRif && !enFact && !enRef) return false;
      }

      return true;
    });
  }, [filas, esPrincipal, todasEmpresas, empresaId, filtroEstado, desde, hasta, busqueda]);

  const kpis = useMemo(() => {
    const pendientes = filtradas.filter((f) => f.estado === 'esperando_reintegro');
    const reintegradas = filtradas.filter((f) => f.estado === 'reintegrado');

    const totalBsPendiente = pendientes.reduce((acc, f) => acc + (f.montoBs || 0), 0);

    const totalBsCobrado = reintegradas.reduce((acc, f) => acc + (f.montoBs || 0), 0);

    const promedioDias = pendientes.length
      ? Math.round(pendientes.reduce((acc, f) => acc + f.diasEspera, 0) / pendientes.length)
      : 0;

    return {
      pendientesCount: pendientes.length,
      totalBsPendiente,
      reintegradasCount: reintegradas.length,
      totalBsCobrado,
      promedioDias,
    };
  }, [filtradas]);

  async function exportarHistorico() {
    setExportandoHistorico(true);
    try {
      const { abrirPdfReintegros } = await import('./reintegrosProveedoresPdf');
      const total = bs(filtradas.reduce((suma, fila) => suma + fila.montoBs, 0));
      const hoy = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Caracas' }).format(new Date());
      await abrirPdfReintegros({
        tabla: {
          encabezados: ['OC / SV', 'Comprobante', 'Proveedor', 'RIF / CI', 'Factura', 'Emisión', 'Ingreso', 'Monto', 'Estatus'],
          filas: filtradas.map((fila) => [
            fila.codigoOc || '—', fila.numeroComprobante || '—', fila.proveedor, fila.proveedorRif || '—',
            fila.facturas.join(', ') || '—', fila.fechaEmision || '—', fila.fechaReintegro || '—',
            bs(fila.montoBs), 'Reintegrado',
          ]),
          numeros: [], totales: [],
        },
        titulo: `Histórico de reintegros · ${empresaNombre || EMPRESA_NOMBRE}`,
        subtitulo: [`${filtradas.length} registro(s)`, desde && `Desde ${desde}`, hasta && `Hasta ${hasta}`, busqueda.trim()].filter(Boolean).join(' · '),
        archivo: `historico-de-reintegros-${hoy}.pdf`,
        idxStatus: 8,
        totales: { cantidad: filtradas.length, pendiente: 0, reintegrada: filtradas.length, total, saldoPendiente: bs(0), saldoReintegrado: total },
      });
    } catch {
      toast('No se pudo generar el PDF del histórico.', 'error');
    } finally {
      setExportandoHistorico(false);
    }
  }

  return (
    <div style={{ display: 'grid', gap: '1rem' }}>
      {errorCarga && <p role="alert" className="aviso error">{errorCarga}</p>}
      {/* ── Banner explicativo normativo / operativo ── */}
      <div
        style={{
          display: 'flex',
          gap: '.85rem',
          alignItems: 'flex-start',
          padding: '1rem 1.25rem',
          borderRadius: '10px',
          background: 'rgba(245, 158, 11, 0.07)',
          border: '1.5px solid rgba(245, 158, 11, 0.35)',
        }}
      >
        <div style={{ fontSize: '1.4rem', lineHeight: 1 }}>⚠️</div>
        <div>
          <div style={{ fontWeight: 700, fontSize: '.92rem', color: '#fbbf24', marginBottom: '.25rem' }}>
            Devoluciones pendientes de proveedores (Reintegros post-pago)
          </div>
          <div style={{ fontSize: '.82rem', color: '#cbd5e1', lineHeight: 1.45 }}>
            Retenciones emitidas después de haber pagado la orden de compra al 100%. El proveedor debe reembolsar el monto retenido en banco o caja. Al recibir los fondos, Tesorería debe confirmar el ingreso con caja, cuenta, referencia y comprobante. Los históricos importados se cotejan con un ingreso existente, sin volver a acreditar dinero.
          </div>
        </div>
      </div>

      {/* ── KPI Cards de Gestión ── */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '.75rem',
        }}
      >
        <div className="card" style={{ padding: '.85rem 1rem', borderLeft: '4px solid #f59e0b' }}>
          <div className="muted" style={{ fontSize: '.76rem', fontWeight: 600, textTransform: 'uppercase' }}>
            Por Recuperar (Pendientes)
          </div>
          <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#f59e0b', marginTop: '.2rem' }}>
            {bs(kpis.totalBsPendiente)}
          </div>
          <div style={{ fontSize: '.74rem', color: '#94a3b8', marginTop: '.15rem' }}>
            {kpis.pendientesCount} comprobante(s) en espera
          </div>
        </div>

        <div className="card" style={{ padding: '.85rem 1rem', borderLeft: '4px solid #22c55e' }}>
          <div className="muted" style={{ fontSize: '.76rem', fontWeight: 600, textTransform: 'uppercase' }}>
            Reintegrados (Cobrados)
          </div>
          <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#22c55e', marginTop: '.2rem' }}>
            {bs(kpis.totalBsCobrado)}
          </div>
          <div style={{ fontSize: '.74rem', color: '#94a3b8', marginTop: '.15rem' }}>
            {kpis.reintegradasCount} reembolso(s) confirmados en banco
          </div>
        </div>

        <div className="card" style={{ padding: '.85rem 1rem', borderLeft: '4px solid #38bdf8' }}>
          <div className="muted" style={{ fontSize: '.76rem', fontWeight: 600, textTransform: 'uppercase' }}>
            Tiempo Promedio en Espera
          </div>
          <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#38bdf8', marginTop: '.2rem' }}>
            {kpis.promedioDias} {kpis.promedioDias === 1 ? 'día' : 'días'}
          </div>
          <div style={{ fontSize: '.74rem', color: '#94a3b8', marginTop: '.15rem' }}>
            Desde la emisión de la orden o comprobante
          </div>
        </div>
      </div>

      {/* ── Barra de filtros y búsqueda ── */}
      <div
        className="card"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '.75rem',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '.75rem 1rem',
        }}
      >
        <div style={{ display: 'flex', gap: '.6rem', alignItems: 'center', flexWrap: 'wrap', flex: '1 1 360px' }}>
          <div style={{ position: 'relative', flex: '1 1 240px', minWidth: '220px', maxWidth: '420px' }}>
            <input
              className="input"
              style={{ width: '100%', paddingRight: busqueda ? '2rem' : undefined }}
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar por OC, comprobante, proveedor o factura…"
            />
            {busqueda && (
              <button
                type="button"
                onClick={() => setBusqueda('')}
                aria-label="Limpiar búsqueda"
                title="Limpiar búsqueda"
                style={{
                  position: 'absolute',
                  right: '8px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  fontSize: '.9rem',
                  padding: '2px 6px',
                }}
              >
                ✕
              </button>
            )}
          </div>

          <div className="view-toggle" style={{ margin: 0, flexShrink: 0 }}>
            <button
              type="button"
              className={filtroEstado === 'esperando_reintegro' ? 'active' : ''}
              onClick={() => setFiltroEstado('esperando_reintegro')}
            >
              Pendientes ({kpis.pendientesCount})
            </button>
            <button
              type="button"
              className={filtroEstado === 'reintegrado' ? 'active' : ''}
              onClick={() => setFiltroEstado('reintegrado')}
            >
              Histórico de reintegrados ({kpis.reintegradasCount})
            </button>
            <button
              type="button"
              className={filtroEstado === 'por_verificar' ? 'active' : ''}
              onClick={() => setFiltroEstado('por_verificar')}
            >
              Históricos por verificar ({filas.filter((r) => r.estado === 'por_verificar').length})
            </button>
            <button
              type="button"
              className={filtroEstado === 'todas' ? 'active' : ''}
              onClick={() => setFiltroEstado('todas')}
            >
              Todos ({filas.length})
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', flexShrink: 0 }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '.45rem',
              background: 'rgba(255, 255, 255, 0.04)',
              border: '1px solid var(--border)',
              borderRadius: '8px',
              padding: '.35rem .65rem',
            }}
          >
            <span style={{ fontSize: '.78rem', color: 'var(--text-muted)', fontWeight: 600, whiteSpace: 'nowrap' }}>
              📅 Emisión:
            </span>
            <input
              type="date"
              className="input sm"
              style={{
                width: '135px',
                padding: '.25rem .45rem',
                fontSize: '.8rem',
                border: '1px solid rgba(255, 255, 255, 0.12)',
                background: 'rgba(0, 0, 0, 0.35)',
                colorScheme: 'dark',
              }}
              value={desde}
              onChange={(e) => setDesde(e.target.value)}
              title="Fecha desde"
              aria-label="Fecha desde"
            />
            <span style={{ fontSize: '.78rem', color: 'var(--text-muted)' }}>al</span>
            <input
              type="date"
              className="input sm"
              style={{
                width: '135px',
                padding: '.25rem .45rem',
                fontSize: '.8rem',
                border: '1px solid rgba(255, 255, 255, 0.12)',
                background: 'rgba(0, 0, 0, 0.35)',
                colorScheme: 'dark',
              }}
              value={hasta}
              onChange={(e) => setHasta(e.target.value)}
              title="Fecha hasta"
              aria-label="Fecha hasta"
            />
            {(desde || hasta) && (
              <button
                type="button"
                className="btn btn-xs btn-ghost"
                onClick={() => { setDesde(''); setHasta(''); }}
                title="Limpiar rango de fechas"
                style={{ padding: '2px 6px', fontSize: '.72rem', color: 'var(--text-muted)', marginLeft: '.2rem' }}
              >
                ✕
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ── Tabla de Reintegros ── */}
      {filtroEstado === 'reintegrado' && !cargando && <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '.75rem' }}>
        <button type="button" className="btn btn-primary" onClick={() => void exportarHistorico()} disabled={exportandoHistorico || !!errorCarga}>
          {exportandoHistorico ? 'Generando PDF…' : 'PDF del histórico'}
        </button>
      </div>}

      {cargando ? (
        <div className="card text-center" style={{ padding: '2.5rem' }}>
          <CargaModulo tipo="tabla" etiqueta={"Consultando reintegros de retenciones post-pago…"} />
        </div>
      ) : errorCarga && !filas.length ? null : filtradas.length === 0 ? (
        <div
          className="card text-center"
          style={{
            padding: '3rem 1.5rem',
            border: '1.5px dashed var(--border)',
            background: 'rgba(255, 255, 255, 0.01)',
          }}
        >
          <div style={{ fontSize: '2.5rem', marginBottom: '.6rem' }}>✅</div>
          <div style={{ fontWeight: 700, fontSize: '1rem', color: '#f8fafc' }}>
            No hay reintegros {filtroEstado === 'esperando_reintegro' ? 'pendientes de cobro' : 'para mostrar'}
          </div>
          <p className="muted" style={{ maxWidth: '420px', margin: '.4rem auto 0', fontSize: '.82rem' }}>
            {filtroEstado === 'esperando_reintegro'
              ? 'No hay pendientes registrados que coincidan con estos filtros. Revisa también los históricos por verificar.'
              : 'No se encontraron registros con los filtros seleccionados.'}
          </p>
        </div>
      ) : (
        <div className="table-responsive card" style={{ padding: 0, overflow: 'hidden' }}>
          <table className="table" style={{ margin: 0, width: '100%', fontSize: '.82rem' }}>
            <thead style={{ background: 'rgba(255, 255, 255, 0.03)', borderBottom: '1px solid var(--border)' }}>
              <tr>
                <th style={{ padding: '.65rem .85rem' }}>Comprobante / OC</th>
                <th style={{ padding: '.65rem .85rem' }}>Proveedor / Contacto</th>
                <th style={{ padding: '.65rem .85rem' }}>Factura</th>
                <th style={{ padding: '.65rem .85rem' }}>Emisión</th>
                <th style={{ padding: '.65rem .85rem', textAlign: 'right' }}>Por Reintegrar</th>
                <th style={{ padding: '.65rem .85rem', textAlign: 'center' }}>Espera</th>
                <th style={{ padding: '.65rem .85rem', textAlign: 'center' }}>Estatus</th>
                <th style={{ padding: '.65rem .85rem', textAlign: 'right' }}>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {filtradas.map((item) => {
                const esPendiente = item.estado === 'esperando_reintegro';
                const badgeColor = item.diasEspera >= 15 ? '#ef4444' : item.diasEspera >= 7 ? '#f59e0b' : '#22c55e';
                const badgeBg = item.diasEspera >= 15 ? 'rgba(239, 68, 68, 0.15)' : item.diasEspera >= 7 ? 'rgba(245, 158, 11, 0.15)' : 'rgba(34, 197, 94, 0.15)';

                return (
                  <tr key={item.id} style={{ borderBottom: '1px solid var(--border)', background: !esPendiente ? 'rgba(34, 197, 94, 0.02)' : 'transparent' }}>
                    <td style={{ padding: '.65rem .85rem', verticalAlign: 'middle' }}>
                      <div className="mono font-semibold" style={{ color: 'var(--text)' }}>
                        {item.ordenId && item.codigoOc
                          ? <a href={'#/app/pedidos?detalle=' + encodeURIComponent(item.ordenId)}
                              target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent)', textDecoration: 'underline' }}>
                              {item.codigoOc}
                            </a>
                          : item.codigoOc || 'S/N'}
                      </div>
                      {item.numeroComprobante && (
                        <div style={{ fontSize: '.72rem', color: '#94a3b8' }}>
                          Comp: <span className="mono">{item.numeroComprobante}</span>
                        </div>
                      )}
                    </td>

                    <td style={{ padding: '.65rem .85rem', verticalAlign: 'middle' }}>
                      <div style={{ fontWeight: 600, color: '#f8fafc' }}>{item.proveedor}</div>
                      {item.proveedorRif && (
                        <div className="muted mono" style={{ fontSize: '.74rem' }}>{item.proveedorRif}</div>
                      )}
                    </td>

                    <td style={{ padding: '.65rem .85rem', verticalAlign: 'middle' }}>
                      {item.facturas.length ? (
                        item.facturas.map((fc) => (
                          <span key={fc} className="mono" style={{ fontSize: '.76rem', background: 'rgba(255,255,255,0.04)', padding: '2px 5px', borderRadius: '4px', marginRight: '4px' }}>
                            {fc}
                          </span>
                        ))
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>

                    <td style={{ padding: '.65rem .85rem', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                      <span className="muted">{item.fechaEmision}</span>
                    </td>

                    <td style={{ padding: '.65rem .85rem', textAlign: 'right', verticalAlign: 'middle' }}>
                      <div style={{ fontWeight: 700, color: esPendiente ? '#f59e0b' : '#22c55e', fontSize: '.9rem' }}>
                        {bs(item.montoBs)}
                      </div>
                    </td>

                    <td style={{ padding: '.65rem .85rem', textAlign: 'center', verticalAlign: 'middle' }}>
                      {esPendiente ? (
                        <span
                          style={{
                            fontSize: '.72rem',
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: '999px',
                            color: badgeColor, whiteSpace: 'nowrap',
                            background: badgeBg,
                            border: `1px solid ${badgeColor}`,
                          }}
                        >
                          {item.diasEspera} {item.diasEspera === 1 ? 'día' : 'días'}
                        </span>
                      ) : (
                        <span className="muted" style={{ fontSize: '.74rem' }}>—</span>
                      )}
                    </td>

                    <td style={{ padding: '.65rem .85rem', textAlign: 'center', verticalAlign: 'middle' }}>
                      {esPendiente ? (
                        <span style={{ fontSize: '.74rem', color: '#f59e0b', background: 'rgba(245, 158, 11, 0.1)', padding: '2px 8px', borderRadius: '4px', fontWeight: 600 }}>
                          {estadoAvisoReintegro(item.avisoCompras)}
                        </span>
                      ) : item.estado === 'por_verificar' ? (
                        <span className="badge warning">Histórico por verificar</span>
                      ) : (
                        <div>
                          <span style={{ fontSize: '.74rem', color: '#22c55e', background: 'rgba(34, 197, 94, 0.1)', padding: '2px 8px', borderRadius: '4px', fontWeight: 600 }}>
                            Reintegrado
                          </span>
                          {tesoreria && item.referencia && (
                            <div style={{ fontSize: '.68rem', color: '#94a3b8', marginTop: '.2rem' }}>
                              Ref: <span className="mono">{item.referencia}</span>
                            </div>
                          )}
                          {item.fechaReintegro && (
                            <small className="muted">Ingreso: {item.fechaReintegro}{tesoreria && item.cuenta ? ` · Cuenta: ${item.cuenta}` : ''}</small>
                          )}
                        </div>
                      )}
                      {item.avisoCompras && <VerAvisoReintegroProveedor aviso={item.avisoCompras} />}
                    </td>

                    <td style={{ padding: '.65rem .85rem', textAlign: 'right', verticalAlign: 'middle' }}>
                      <div style={{ display: 'flex', gap: '.35rem', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                        {puedeRegistrarRecepcion && esPendiente && (!item.avisoCompras || item.avisoCompras.recibido === false) && (
                          <button type="button" className="btn btn-xs btn-primary" onClick={() => setRecepcionItem(item)}>
                            Registrar recepción
                          </button>
                        )}
                        {tesoreria && canWrite && item.estado !== 'reintegrado' && (
                          <button
                            type="button"
                            className="btn btn-xs btn-primary"
                            onClick={() => setModalItem(item)}
                            title="Registrar devolución bancaria o en caja"
                          >
                            {item.estado === 'por_verificar' ? 'Cotejar ingreso' : 'Registrar reintegro'}
                          </button>
                        )}

                        {!tesoreria && !tesoreria && canWrite && item.estado !== 'reintegrado' && (
                          <Link className="btn btn-xs btn-ghost" to="/app/tesoreria">Ver en Tesorería</Link>
                        )}
                        {(item.soportes?.length ? item.soportes : item.comprobantePath ? [{
                          path: item.comprobantePath, nombre: item.comprobantePath.split('/').pop() || 'Comprobante',
                        }] : []).map((soporte, indice) => (
                          <button key={soporte.path} type="button" className="btn btn-xs btn-ghost" title={soporte.nombre}
                            onClick={() => void urlAdjuntoOc(soporte.path).then((url) => previewArchivo(url, soporte.nombre))
                              .catch(() => toast('No se pudo abrir el comprobante.', 'error'))}>
                            {item.soportes?.length ? 'Ver soporte ' + (indice + 1) : 'Ver comprobante'}
                          </button>
                        ))}
                        {esPendiente && (!item.avisoCompras || item.avisoCompras.recibido === false) && <button
                          type="button"
                          className="btn btn-xs btn-ghost"
                          onClick={() => setCobroItem(item)}
                          title="Ver mensaje de cobro y compartir por WhatsApp"
                        >
                          💬 Cobro
                        </button>}
                        <button type="button" className="btn btn-xs btn-ghost" aria-label="Ver detalle del reintegro"
                          title="Ver detalle del reintegro" onClick={() => setDetalleId(item.id)}>ℹ</button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {detalleItem && <Modal title={`Reintegro · ${detalleItem.codigoOc || detalleItem.facturas.join(', ') || detalleItem.proveedor}`} onClose={() => setDetalleId(null)} footer={<button type="button" className="btn btn-ghost" onClick={() => setDetalleId(null)}>Cerrar</button>}>
        <p><strong>{detalleItem.proveedor}</strong> {detalleItem.proveedorRif}</p>
        <dl style={{ display: 'grid', gridTemplateColumns: 'minmax(100px, 1fr) 2fr', gap: '.65rem' }}>
          <dt>Estado</dt><dd>{detalleItem.estado === 'reintegrado' ? 'Ingreso confirmado por Tesorería' : detalleItem.estado === 'por_verificar' ? 'Histórico pendiente de cotejo en Tesorería' : 'Pendiente de recibir en Tesorería'}</dd>
          <dt>Factura(s)</dt><dd>{detalleItem.facturas.join(', ') || 'Sin número'}</dd>
          <dt>Comprobante fiscal</dt><dd>{detalleItem.numeroComprobante || 'Sin número'}</dd>
          <dt>Emisión</dt><dd>{detalleItem.fechaEmision || '—'}</dd>
          <dt>Importe por recuperar</dt><dd>{bs(detalleItem.montoBs)}</dd>
          <dt>Fecha del ingreso</dt><dd>{detalleItem.fechaReintegro || 'Todavía sin ingreso confirmado'}</dd>
          {tesoreria && <><dt>Cuenta</dt><dd>{detalleItem.cuenta || detalleItem.cuentaBanco || '—'}</dd>
          <dt>Referencia</dt><dd>{detalleItem.referencia || '—'}</dd></>}
          <dt>Nota</dt><dd style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{detalleItem.nota || '—'}</dd>
        </dl>
        <p className="muted">Tesorería confirma el ingreso.</p>
      </Modal>}
      {cobroItem && <MensajeCobroReintegroModal
        cobro={{
          empresa: empresaNombre || 'MINERAL GROUP GUAYANA',
          proveedor: cobroItem.proveedor,
          codigoOc: cobroItem.codigoOc,
          numeroComprobante: cobroItem.numeroComprobante,
          facturas: cobroItem.facturas,
          monto: bs(cobroItem.montoBs),
          diasEspera: cobroItem.diasEspera,
        }}
        onClose={() => setCobroItem(null)}
      />}
      {recepcionItem && <RegistrarAvisoReintegroProveedor
        id={recepcionItem.id} proveedor={recepcionItem.proveedor} monto={bs(recepcionItem.montoBs)}
        onClose={() => setRecepcionItem(null)}
        onSaved={() => { setRecepcionItem(null); void cargarDatos(); }}
      />}
      {modalItem && (
        <CobrarReintegroRetencion
          item={modalItem}
          onClose={() => setModalItem(null)}
          onSaved={() => cargarDatos()}
        />
      )}
    </div>
  );
}
