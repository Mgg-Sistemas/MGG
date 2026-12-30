import { useEffect, useState } from 'react';
import { EMPRESA_NOMBRE } from '@/shared/lib/empresa';
import { supabase } from '@/shared/lib/supabase';
import { todasLasFilas } from '@/shared/lib/todasLasFilas';
import { CargaModulo } from '@/shared/ui/CargaModulo';
import { Modal } from '@/shared/ui/Modal';
import { estadoAvisoReintegro, RegistrarAvisoReintegroProveedor, VerAvisoReintegroProveedor, type AvisoReintegroProveedor } from './AvisoReintegroProveedor';
import { MensajeCobroReintegroModal } from './MensajeCobroReintegroModal';

interface Fila {
  id: string;
  fecha: string;
  origen: 'Compras' | 'Retenciones';
  codigo: string | null;
  orden_id: string | null;
  proveedor: string | null;
  rif: string | null;
  factura: string | null;
  comprobante: string | null;
  monto: number;
  moneda: string;
  estado: string;
  fecha_ingreso: string | null;
  referencia: string | null;
  cruce: string;
}

interface DatosFiscales {
  id: string;
  aviso: AvisoReintegroProveedor | null;
  fecha_emision: string | null;
}

const estados = [
  { valor: 'Pendiente', etiqueta: 'Pendientes' },
  { valor: 'Reintegrado', etiqueta: 'Histórico de reintegrados' },
  { valor: 'Histórico por verificar', etiqueta: 'Históricos por verificar' },
  { valor: '', etiqueta: 'Todos' },
];
const cruces = ['Verificado', 'Sin ingreso', 'Por verificar'];
const formato = new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fechaLocal = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Caracas' }).format(new Date());
const fechaDeOrigen = (fila: Fila, fiscal?: DatosFiscales) => fila.origen === 'Compras' ? fila.fecha : fiscal?.fecha_emision ?? null;
const monto = (fila: Fila) => fila.moneda + ' ' + formato.format(fila.monto);
const diasDesde = (hoy: string, fecha: string) => Math.max(0, Math.round((Date.parse(hoy) - Date.parse(fecha)) / 86400000));
const estadoVisible = (fila: Fila, aviso?: AvisoReintegroProveedor | null) =>
  fila.estado === 'Pendiente' ? estadoAvisoReintegro(aviso) : fila.estado;

function saldoPorMoneda(filas: Fila[]) {
  const totales = new Map<string, number>();
  for (const fila of filas) totales.set(fila.moneda, (totales.get(fila.moneda) ?? 0) + Number(fila.monto));
  return [...totales].map(([moneda, total]) => moneda + ' ' + formato.format(total)).join(' · ') || 'Bs 0,00';
}

function Indicador({ titulo, valor, detalle, color }: { titulo: string; valor: string; detalle: string; color: string }) {
  return (
    <div className="card" style={{ padding: '.85rem 1rem', borderLeft: '4px solid ' + color }}>
      <div className="muted" style={{ fontSize: '.76rem', fontWeight: 600, textTransform: 'uppercase' }}>{titulo}</div>
      <div style={{ fontSize: '1.25rem', fontWeight: 800, color, marginTop: '.2rem' }}>{valor}</div>
      <div className="muted" style={{ fontSize: '.74rem', marginTop: '.15rem' }}>{detalle}</div>
    </div>
  );
}

const celda = { padding: '.55rem .75rem', verticalAlign: 'middle' } as const;
const celdaCentro = { ...celda, textAlign: 'center' } as const;
const celdaDerecha = { ...celda, textAlign: 'right' } as const;
const nota = { display: 'block', fontSize: '.72rem' } as const;

function Espera({ dias }: { dias: number | null }) {
  if (dias === null) return <span className="muted">—</span>;
  const color = dias >= 15 ? '#ef4444' : dias >= 7 ? '#f59e0b' : '#22c55e';
  return (
    <span className="badge" style={{ color, borderColor: color, borderRadius: '999px', whiteSpace: 'nowrap' }}>
      {dias} {dias === 1 ? 'día' : 'días'}
    </span>
  );
}

export function ReporteReintegrosCompras({ onClose, soloImpuestos = false, puedeRegistrar = false }: { onClose?: () => void; soloImpuestos?: boolean; puedeRegistrar?: boolean }) {
  const [hoy] = useState(fechaLocal);
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [recarga, setRecarga] = useState(0);
  const [origenFiltro, setOrigen] = useState('');
  const origen = soloImpuestos ? 'Retenciones' : origenFiltro;
  const titulo = soloImpuestos ? 'Reintegros de impuestos' : 'Reintegros por proveedores';
  const [cruce, setCruce] = useState('');
  const [estado, setEstado] = useState('Pendiente');
  const [registro, setRegistro] = useState<Fila | null>(null);
  const [resultadoFiscal, setResultadoFiscal] = useState<{ filas: Fila[]; datos?: Record<string, DatosFiscales>; error?: true }>();
  const [detalle, setDetalle] = useState<Fila | null>(null);
  const [cobro, setCobro] = useState<Fila | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [resultado, setResultado] = useState<{ recarga: number; filas?: Fila[]; error?: true }>();
  const [errorPdf, setErrorPdf] = useState('');
  const [exportando, setExportando] = useState(false);

  useEffect(() => {
    let vigente = true;
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), 25000);
    void todasLasFilas<Fila>((inicio, fin) => supabase.rpc('reporte_reintegros_proveedores_compras', {
      p_desde: '1900-01-01',
      p_hasta: hoy,
    }).order('fecha', { ascending: false }).order('origen').order('id').range(inicio, fin).abortSignal(abort.signal))
      .then((filas) => { if (vigente) setResultado({ recarga, filas }); })
      .catch(() => { if (vigente) setResultado({ recarga, error: true }); })
      .finally(() => clearTimeout(timeout));
    return () => { vigente = false; clearTimeout(timeout); abort.abort(); };
  }, [hoy, recarga]);

  const actual = resultado?.recarga === recarga ? resultado : undefined;
  const filasCargadas = actual?.filas;
  useEffect(() => {
    if (!filasCargadas) return;
    let vigente = true;
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), 25000);
    const ids = filasCargadas.filter((fila) => fila.origen === 'Retenciones').map((fila) => fila.id);
    const cargar = async () => {
      const datos: Record<string, DatosFiscales> = {};
      for (let desde = 0; desde < ids.length && vigente; desde += 200) {
        const { data, error } = await supabase.rpc('compras_datos_fiscales_reintegros', {
          p_ids: ids.slice(desde, desde + 200),
        }).abortSignal(abort.signal);
        if (error) throw error;
        for (const fila of (data ?? []) as DatosFiscales[]) datos[fila.id] = fila;
      }
      if (vigente) setResultadoFiscal({ filas: filasCargadas, datos });
    };
    void cargar()
      .catch(() => { if (vigente) setResultadoFiscal({ filas: filasCargadas, error: true }); })
      .finally(() => clearTimeout(timeout));
    return () => { vigente = false; clearTimeout(timeout); abort.abort(); };
  }, [filasCargadas]);

  const fiscal = resultadoFiscal?.filas === filasCargadas ? resultadoFiscal : undefined;
  const datos = fiscal?.datos;
  const rangoValido = !desde || !hasta || desde <= hasta;
  const criterio = busqueda.trim().toLocaleLowerCase('es');
  const filtradas = (filasCargadas ?? []).filter((fila) => {
    if ((origen && fila.origen !== origen) || (cruce && fila.cruce !== cruce)) return false;
    const fecha = fechaDeOrigen(fila, datos?.[fila.id]);
    if ((desde && (!fecha || fecha < desde)) || (hasta && (!fecha || fecha > hasta))) return false;
    return [fila.codigo, fila.proveedor, fila.rif, fila.factura, fila.comprobante, fila.referencia, datos?.[fila.id]?.aviso?.referencia]
      .some((valor) => (valor ?? '').toLocaleLowerCase('es').includes(criterio));
  });
  const pendientes = filtradas.filter((fila) => fila.estado === 'Pendiente');
  const reintegrados = filtradas.filter((fila) => fila.estado === 'Reintegrado');
  const diasPendientes = pendientes.flatMap((fila) => {
    const fecha = fechaDeOrigen(fila, datos?.[fila.id]);
    return fecha ? [diasDesde(hoy, fecha)] : [];
  });
  const promedio = diasPendientes.length
    ? Math.round(diasPendientes.reduce((total, dias) => total + dias, 0) / diasPendientes.length)
    : pendientes.length ? null : 0;
  const filas = estado ? filtradas.filter((fila) => fila.estado === estado) : filtradas;
  const preparando = !actual || (!!filasCargadas && !fiscal);
  const reintentar = () => setRecarga((valor) => valor + 1);

  async function exportar() {
    setExportando(true);
    setErrorPdf('');
    try {
      const { abrirPdfReintegros } = await import('./reintegrosProveedoresPdf');
      const fechas = filas.flatMap((fila) => {
        const fecha = fechaDeOrigen(fila, datos?.[fila.id]);
        return fecha ? [fecha] : [];
      }).sort();
      const celdas = filas.map((fila) => {
        const dato = datos?.[fila.id];
        const fecha = fechaDeOrigen(fila, dato);
        return [fecha, fila.fecha, fila.origen, fila.codigo, fila.proveedor, fila.rif,
          fila.factura, fila.comprobante, monto(fila), estadoVisible(fila, dato?.aviso),
          fila.estado === 'Pendiente' && fecha ? diasDesde(hoy, fecha) + ' d' : null,
          fila.fecha_ingreso, fila.referencia ?? dato?.aviso?.referencia, fila.cruce].map((valor) => valor || '—');
      });
      const pendientesPdf = filas.filter((fila) => fila.estado === 'Pendiente');
      const reintegradosPdf = filas.filter((fila) => fila.estado === 'Reintegrado');
      const periodo = desde || hasta
        ? `Del ${desde || 'inicio'} al ${hasta || 'presente'}`
        : fechas.length ? `Del ${fechas[0]} al ${fechas.at(-1)}` : 'Sin límite de fechas';
      const sufijo = desde || hasta ? `${desde || 'inicio'}-${hasta || 'presente'}` : hoy;
      await abrirPdfReintegros({
        tabla: {
          encabezados: ['Emisión / registro', 'Registro', 'Origen', 'OC / SV', 'Proveedor', 'RIF / CI', 'Factura', 'Comprobante', 'Monto', 'Estatus', 'Espera', 'Ingreso', 'Referencia', 'Cruce'],
          filas: celdas,
          numeros: [], totales: [],
        },
        idxStatus: 9,
        titulo: `${titulo} · ${EMPRESA_NOMBRE}`,
        subtitulo: [periodo, `${filas.length} registro(s)`, origen, estado, cruce, busqueda.trim()].filter(Boolean).join(' · '),
        archivo: `${soloImpuestos ? 'reintegros-de-impuestos' : 'reintegros-por-proveedores'}-${sufijo}.pdf`,
        totales: {
          cantidad: filas.length,
          pendiente: pendientesPdf.length,
          reintegrada: reintegradosPdf.length,
          total: saldoPorMoneda(filas),
          saldoPendiente: saldoPorMoneda(pendientesPdf),
          saldoReintegrado: saldoPorMoneda(reintegradosPdf),
        },
      });
    } catch {
      setErrorPdf('No se pudo generar el PDF.');
    } finally {
      setExportando(false);
    }
  }

  const botonPdf = (
    <button type="button" className="btn btn-primary" onClick={exportar} disabled={!rangoValido || preparando || !actual?.filas || exportando || Boolean(fiscal?.error && (desde || hasta))}>
      {exportando ? 'Generando PDF…' : estado === 'Reintegrado' ? 'PDF del histórico' : 'PDF'}
    </button>
  );

  const contenido = (
    <div style={{ display: 'grid', gap: '1rem' }}>
      {!preparando && actual?.filas && rangoValido && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '.75rem' }}>
          <Indicador titulo="Por recuperar (pendientes)" valor={saldoPorMoneda(pendientes)} detalle={pendientes.length + ' en espera'} color="#f59e0b" />
          <Indicador titulo="Reintegrados (cobrados)" valor={saldoPorMoneda(reintegrados)} detalle={reintegrados.length + ' reembolsos confirmados'} color="#22c55e" />
          <Indicador titulo="Tiempo promedio en espera" valor={promedio === null ? '—' : promedio + (promedio === 1 ? ' día' : ' días')}
            detalle="Desde la emisión fiscal o el registro en Compras" color="#38bdf8" />
        </div>
      )}
      <div className="card" style={{ display: 'flex', flexWrap: 'wrap', gap: '.75rem', alignItems: 'center', padding: '.75rem 1rem' }}>
        <input aria-label="Buscar reintegros" className="input" type="search" placeholder="Buscar por OC, comprobante, proveedor o factura…"
          value={busqueda} onChange={(e) => setBusqueda(e.target.value)} style={{ flex: '1 1 15rem', minWidth: 0 }} />
        <div className="view-toggle" role="group" aria-label="Estatus del reintegro" style={{ margin: 0, flexWrap: 'wrap' }}>
          {estados.map(({ valor, etiqueta }) => {
            const cantidad = valor ? filtradas.filter((fila) => fila.estado === valor).length : filtradas.length;
            return (
              <button key={etiqueta} type="button" aria-pressed={estado === valor} className={estado === valor ? 'active' : ''} onClick={() => setEstado(valor)}>
                {etiqueta}{!preparando && actual?.filas && rangoValido ? ' (' + cantidad + ')' : ''}
              </button>
            );
          })}
        </div>
        <div role="group" aria-label="Período por emisión o registro" style={{ display: 'flex', gap: '.45rem', alignItems: 'center', flexWrap: 'wrap', border: '1px solid var(--border)', borderRadius: 8, padding: '.35rem .65rem' }}>
          <span className="muted" style={{ fontSize: '.78rem', whiteSpace: 'nowrap' }}>📅 Emisión{!soloImpuestos && ' / registro'}</span>
          <input className="input sm" aria-label="Fecha desde" type="date" value={desde} onChange={(e) => setDesde(e.target.value)} style={{ maxWidth: '9rem' }} />
          <span className="muted">al</span>
          <input className="input sm" aria-label="Fecha hasta" type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} style={{ maxWidth: '9rem' }} />
        </div>
        {!soloImpuestos && <label>Origen <select className="input sm" value={origen} onChange={(e) => setOrigen(e.target.value)}>
          <option value="">Todos</option><option>Compras</option><option>Retenciones</option>
        </select></label>}
        <label>Cruce <select className="input sm" value={cruce} onChange={(e) => setCruce(e.target.value)}>
          <option value="">Todos</option>{cruces.map((c) => <option key={c}>{c}</option>)}
        </select></label>
      </div>
      {errorPdf && <p className="aviso error" role="alert">{errorPdf}</p>}
      {fiscal?.error && <p className="aviso error" role="alert">
        No se pudieron consultar las fechas de emisión ni los avisos fiscales.{' '}
        <button type="button" className="btn btn-ghost" onClick={reintentar}>Reintentar</button>
      </p>}
      {!rangoValido ? <p>Selecciona un rango de fechas válido.</p>
        : preparando ? <CargaModulo tipo="tabla" etiqueta="Cargando reintegros…" />
        : actual?.error ? <p className="aviso error" role="alert">No se pudo cargar el reporte de reintegros. <button type="button" className="btn btn-ghost" onClick={reintentar}>Reintentar</button></p>
        : !filas.length ? <div className="card" style={{ borderStyle: 'dashed', textAlign: 'center', padding: '2rem' }}>
          <div aria-hidden="true" style={{ fontSize: '2rem', marginBottom: '.45rem' }}>✅</div>
          <strong>{estado === 'Pendiente' ? 'No hay reintegros pendientes de cobro' : 'No hay reintegros para mostrar'}</strong>
          <p className="muted" style={{ margin: '.35rem 0 0' }}>No se encontraron registros con los filtros seleccionados.</p>
        </div>
        : <div className="table-responsive card" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="table" data-sin-ficha style={{ margin: 0, width: '100%', minWidth: '61rem', fontSize: '.82rem' }}>
            <thead style={{ background: 'rgba(255, 255, 255, 0.03)' }}>
              <tr>
                <th scope="col" style={celda}>Comprobante / OC</th>
                <th scope="col" style={celda}>Proveedor / Contacto</th>
                <th scope="col" style={celda}>Factura</th>
                <th scope="col" style={celda}>Emisión{!soloImpuestos && ' / registro'}</th>
                <th scope="col" style={{ ...celdaDerecha, whiteSpace: 'nowrap' }}>{estado === 'Pendiente' ? 'Por reintegrar' : 'Monto'}</th>
                <th scope="col" style={celdaCentro}>Espera</th>
                <th scope="col" style={celdaCentro}>Estatus / Cruce</th>
                <th scope="col" style={celdaDerecha}>Acciones</th>
              </tr>
            </thead>
            <tbody>{filas.map((fila) => {
              const dato = fila.origen === 'Retenciones' ? datos?.[fila.id] : undefined;
              const fecha = fechaDeOrigen(fila, dato);
              const pendiente = fila.estado === 'Pendiente';
              const habilitaAcciones = pendiente && !!dato && !fila.fecha_ingreso && (!dato.aviso || dato.aviso.recibido === false);
              return (
                <tr key={fila.origen + fila.id}>
                  <td style={celda}>
                    {fila.orden_id && fila.codigo
                      ? <a className="mono" style={{ color: 'var(--accent)', fontWeight: 700, textDecoration: 'underline' }}
                          href={'#/app/pedidos?detalle=' + encodeURIComponent(fila.orden_id)} target="_blank" rel="noopener noreferrer"
                          aria-label={`Abrir ${fila.codigo} en Compras (nueva pestaña)`}>{fila.codigo}</a>
                      : <strong className="mono" title="Este reintegro no tiene una orden vinculada en Compras">{fila.codigo || 'S/N'}</strong>}
                    {fila.comprobante && <small className="muted mono" style={nota}>{fila.comprobante}</small>}
                    {!soloImpuestos && <small className="muted" style={nota}>{fila.origen}</small>}
                  </td>
                  <td style={celda}>
                    <strong>{fila.proveedor || '—'}</strong>
                    {fila.rif && <small className="muted mono" style={nota}>{fila.rif}</small>}
                  </td>
                  <td style={celda}>{fila.factura ? <small className="badge mono">{fila.factura}</small> : '—'}</td>
                  <td style={{ ...celda, whiteSpace: 'nowrap' }}><span className="muted">{fecha || '—'}</span></td>
                  <td style={{ ...celdaDerecha, whiteSpace: 'nowrap' }}>
                    <strong style={{ color: pendiente ? '#f59e0b' : fila.estado === 'Reintegrado' ? '#22c55e' : 'var(--text)' }}>{monto(fila)}</strong>
                  </td>
                  <td style={celdaCentro}><Espera dias={pendiente && fecha ? diasDesde(hoy, fecha) : null} /></td>
                  <td style={celdaCentro}>
                    <span className={fila.estado === 'Reintegrado' ? 'badge success' : 'badge warning'}>{estadoVisible(fila, dato?.aviso)}</span>
                    <small className="muted" style={nota}>{fila.cruce}</small>
                    {fila.referencia && <small className="muted mono" style={nota}>Ref. {fila.referencia}</small>}
                    {fila.fecha_ingreso && <small className="muted" style={nota}>Ingreso {fila.fecha_ingreso}</small>}
                  </td>
                  <td style={celdaDerecha}>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '.35rem', flexWrap: 'wrap', whiteSpace: 'nowrap' }}>
                      {dato?.aviso && <VerAvisoReintegroProveedor aviso={dato.aviso} />}
                      {(habilitaAcciones || (pendiente && fila.origen === 'Compras')) && fila.proveedor && <button type="button" className="btn btn-xs btn-ghost" onClick={() => setCobro(fila)}>💬 Cobro</button>}
                      {habilitaAcciones && puedeRegistrar && fila.moneda === 'Bs' &&
                        <button type="button" className="btn btn-xs btn-primary" onClick={() => setRegistro(fila)}>Registrar recepción</button>}
                      <button type="button" className="btn btn-xs btn-ghost" aria-label="Ver detalle del reintegro"
                        title="Ver detalle del reintegro" onClick={() => setDetalle(fila)}>ℹ</button>
                    </div>
                  </td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>}
      {detalle && <Modal title={`Reintegro · ${detalle.codigo || detalle.factura || detalle.proveedor || 'Proveedor'}`}
        onClose={() => setDetalle(null)}>
        <p><strong>{detalle.proveedor || '—'}</strong> {detalle.rif}</p>
        <dl style={{ display: 'grid', gridTemplateColumns: 'minmax(100px, 1fr) 2fr', gap: '.65rem' }}>
          <dt>Origen</dt><dd>{detalle.origen}</dd>
          <dt>Factura</dt><dd>{detalle.factura || '—'}</dd>
          <dt>Comprobante</dt><dd>{detalle.comprobante || '—'}</dd>
          <dt>Importe</dt><dd>{monto(detalle)}</dd>
          <dt>Estado</dt><dd>{estadoVisible(detalle, datos?.[detalle.id]?.aviso)}</dd>
          <dt>Cruce</dt><dd>{detalle.cruce}</dd>
        </dl>
      </Modal>}
      {registro && <RegistrarAvisoReintegroProveedor
        id={registro.id} proveedor={registro.proveedor ?? registro.codigo ?? 'Proveedor'}
        monto={monto(registro)}
        onClose={() => setRegistro(null)}
        onSaved={(aviso) => {
          setResultadoFiscal((previo) => {
            if (!previo?.datos || !previo.datos[registro.id]) return previo;
            return { ...previo, datos: { ...previo.datos, [registro.id]: { ...previo.datos[registro.id], aviso } } };
          });
          setRegistro(null);
        }}
      />}
      {cobro && <MensajeCobroReintegroModal onClose={() => setCobro(null)} cobro={{
        empresa: EMPRESA_NOMBRE,
        proveedor: cobro.proveedor ?? '',
        codigoOc: cobro.codigo,
        numeroComprobante: cobro.comprobante,
        facturas: cobro.factura?.split(', ') ?? [],
        monto: monto(cobro),
        diasEspera: diasDesde(hoy, datos?.[cobro.id]?.fecha_emision ?? cobro.fecha),
      }} />}
    </div>
  );

  if (!onClose) return <section aria-label={titulo}>{contenido}<div style={{ marginTop: '1rem' }}>{botonPdf}</div></section>;
  return (
    <Modal title={titulo} size="xl" onClose={onClose} footer={
      <>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cerrar</button>
        {botonPdf}
      </>
    }>
      {contenido}
    </Modal>
  );
}
