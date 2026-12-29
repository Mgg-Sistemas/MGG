import { useEffect, useState } from 'react';
import { EMPRESA_NOMBRE } from '@/shared/lib/empresa';
import { supabase } from '@/shared/lib/supabase';
import { todasLasFilas } from '@/shared/lib/todasLasFilas';
import { CargaModulo } from '@/shared/ui/CargaModulo';
import { Modal } from '@/shared/ui/Modal';
import { RegistrarAvisoReintegroProveedor, VerAvisoReintegroProveedor, type AvisoReintegroProveedor } from './AvisoReintegroProveedor';
import { MensajeCobroReintegroModal } from './MensajeCobroReintegroModal';

interface Fila {
  id: string;
  fecha: string;
  origen: 'Compras' | 'Retenciones';
  codigo: string | null;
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

const columnas = ['Fecha', 'Origen', 'OC / SV', 'Proveedor', 'RIF / CI', 'Factura', 'Comprobante', 'Monto', 'Estado', 'Fecha de ingreso', 'Referencia', 'Cruce'];
const cruces = ['Verificado', 'Sin ingreso', 'Por verificar'];
const formato = new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fechaLocal = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Caracas' }).format(new Date());

const estados = ['Pendiente', 'Reintegrado', 'Histórico por verificar'];
const diasDesde = (fecha: string) => Math.max(0, Math.round((Date.parse(fechaLocal()) - Date.parse(fecha)) / 86400000));

function saldoPorMoneda(filas: Fila[]) {
  const totales = new Map<string, number>();
  for (const fila of filas) {
    totales.set(fila.moneda, (totales.get(fila.moneda) ?? 0) + Number(fila.monto));
  }
  return [...totales].map(([moneda, total]) => moneda + ' ' + formato.format(total)).join(' · ') || 'Bs 0,00';
}

function celdas(f: Fila) {
  return [f.fecha, f.origen, f.codigo, f.proveedor, f.rif, f.factura, f.comprobante,
    f.moneda + ' ' + formato.format(f.monto), f.estado, f.fecha_ingreso, f.referencia, f.cruce].map((v) => v || '—');
}

export function ReporteReintegrosCompras({ onClose, soloImpuestos = false, puedeRegistrar = false }: { onClose?: () => void; soloImpuestos?: boolean; puedeRegistrar?: boolean }) {
  const [rango, setRango] = useState(() => {
    const hasta = fechaLocal();
    return { desde: soloImpuestos ? hasta.slice(0, 4) + '-01-01' : hasta.slice(0, 7) + '-01', hasta };
  });
  const [origenFiltro, setOrigen] = useState('');
  const origen = soloImpuestos ? 'Retenciones' : origenFiltro;
  const titulo = soloImpuestos ? 'Reintegros de impuestos' : 'Reintegros por proveedores';
  const [cruce, setCruce] = useState('');
  const [estado, setEstado] = useState(soloImpuestos ? 'Pendiente' : '');
  const [registro, setRegistro] = useState<Fila | null>(null);
  const [resultadoAvisos, setResultadoAvisos] = useState<{
    filas: Fila[];
    avisos?: Record<string, AvisoReintegroProveedor>;
    error?: true;
  }>();
  const [cobro, setCobro] = useState<Fila | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [resultado, setResultado] = useState<{ rango: typeof rango; filas?: Fila[]; error?: string }>();
  const [errorPdf, setErrorPdf] = useState('');
  const [exportando, setExportando] = useState(false);
  const rangoValido = Boolean(rango.desde && rango.hasta && rango.desde <= rango.hasta);

  useEffect(() => {
    if (!rangoValido) return;
    let vigente = true;
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), 25000);
    void todasLasFilas<Fila>((inicio, fin) => supabase.rpc('reporte_reintegros_proveedores_compras', {
      p_desde: rango.desde,
      p_hasta: rango.hasta,
    }).order('fecha', { ascending: false }).order('origen').order('id').range(inicio, fin).abortSignal(abort.signal))
      .then((filas) => { if (vigente) setResultado({ rango, filas }); })
      .catch(() => { if (vigente) setResultado({ rango, error: 'No se pudo cargar el reporte de reintegros.' }); });
    return () => { vigente = false; clearTimeout(timeout); abort.abort(); };
  }, [rango, rangoValido]);

  const actual = resultado?.rango === rango ? resultado : undefined;
  const filasCargadas = actual?.filas;
  useEffect(() => {
    if (!soloImpuestos || !filasCargadas) return;
    let vigente = true;
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), 25000);
    const ids = filasCargadas.filter((fila) => fila.origen === 'Retenciones').map((fila) => fila.id);
    const cargar = async () => {
      const nuevos: Record<string, AvisoReintegroProveedor> = {};
      for (let desde = 0; desde < ids.length && vigente; desde += 200) {
        const { data, error } = await supabase.rpc('compras_listar_avisos_reintegros_proveedor', {
          p_ids: ids.slice(desde, desde + 200),
        }).abortSignal(abort.signal);
        if (error) throw error;
        for (const fila of data ?? []) nuevos[fila.id] = fila.aviso;
      }
      if (vigente) setResultadoAvisos({ filas: filasCargadas, avisos: nuevos });
    };
    void cargar()
      .catch(() => { if (vigente) setResultadoAvisos({ filas: filasCargadas, error: true }); })
      .finally(() => clearTimeout(timeout));
    return () => { vigente = false; clearTimeout(timeout); abort.abort(); };
  }, [filasCargadas, soloImpuestos]);
  const avisosActuales = resultadoAvisos?.filas === filasCargadas ? resultadoAvisos : undefined;
  const avisos = avisosActuales?.avisos;
  const criterio = busqueda.trim().toLocaleLowerCase('es');
  const delOrigen = (actual?.filas ?? []).filter((f) => !origen || f.origen === origen);
  const pendientes = delOrigen.filter((f) => f.estado === 'Pendiente');
  const reintegrados = delOrigen.filter((f) => f.estado === 'Reintegrado');
  const esperaPromedio = pendientes.length
    ? Math.round(pendientes.reduce((suma, fila) => suma + diasDesde(fila.fecha), 0) / pendientes.length)
    : 0;
  const filas = delOrigen.filter((f) => (!estado || f.estado === estado)
    && (!cruce || f.cruce === cruce)
    && [f.codigo, f.proveedor, f.rif, f.factura, f.comprobante, f.referencia, avisos?.[f.id]?.referencia]
      .some((valor) => (valor ?? '').toLocaleLowerCase('es').includes(criterio)));

  async function exportar() {
    setExportando(true);
    setErrorPdf('');
    try {
      const { reportePdf } = await import('./reportesRetencionesArchivos');
      await reportePdf({ encabezados: columnas, filas: filas.length ? filas.map(celdas) : [['Sin reintegros para el período y filtros seleccionados']], numeros: [], totales: [] }, {
        empresa: EMPRESA_NOMBRE,
        titulo,
        rango,
        filtros: [origen || 'Todos los orígenes', cruce || 'Todos los estados de cruce', estado, busqueda.trim()].filter(Boolean).join(' · '),
        totales: { retenidoBs: 0, sinTasa: 0, porMoneda: [] },
        registros: filas.length,
        orientacion: 'horizontal',
        resumen: filas.length + ' reintegro(s) · Fecha de registro',
      });
    } catch {
      setErrorPdf('No se pudo generar el PDF.');
    } finally {
      setExportando(false);
    }
  }

  const botonPdf = (
    <button type="button" className="btn btn-primary" onClick={exportar} disabled={!actual?.filas || exportando}>
      {exportando ? 'Generando PDF…' : 'PDF'}
    </button>
  );

  const contenido = (
    <>
      {soloImpuestos && actual?.filas && (
        <div className="kpi-grid" style={{ marginBottom: '1rem' }}>
          <div className="card"><small>Por recuperar</small><h3>{saldoPorMoneda(pendientes)}</h3><span className="muted">{pendientes.length} en espera</span></div>
          <div className="card"><small>Reintegrados</small><h3>{saldoPorMoneda(reintegrados)}</h3><span className="muted">{reintegrados.length} registrados</span></div>
          <div className="card"><small>Espera promedio</small><h3>{esperaPromedio} días</h3><span className="muted">Desde el registro</span></div>
        </div>
      )}
      <div className="card" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 10rem), 1fr))', gap: '.75rem', marginBottom: '1rem' }}>
        <label className="form-row" style={{ margin: 0 }}>Desde (registro)<input className="input" type="date" value={rango.desde} onChange={(e) => setRango({ ...rango, desde: e.target.value })} /></label>
        <label className="form-row" style={{ margin: 0 }}>Hasta (registro)<input className="input" type="date" value={rango.hasta} onChange={(e) => setRango({ ...rango, hasta: e.target.value })} /></label>
        {!soloImpuestos && <label className="form-row" style={{ margin: 0 }}>Origen<select className="input" value={origen} onChange={(e) => setOrigen(e.target.value)}>
          <option value="">Todos</option><option>Compras</option><option>Retenciones</option>
        </select></label>}
        {soloImpuestos && <label className="form-row" style={{ margin: 0 }}>Estado<select className="input" value={estado} onChange={(e) => setEstado(e.target.value)}>
          <option value="">Todos</option>{estados.map((e) => <option key={e}>{e}</option>)}
        </select></label>}
        <label className="form-row" style={{ margin: 0 }}>Cruce<select className="input" value={cruce} onChange={(e) => setCruce(e.target.value)}>
          <option value="">Todos</option>{cruces.map((c) => <option key={c}>{c}</option>)}
        </select></label>
        <label className="form-row" style={{ margin: 0 }}>Buscar<input className="input" type="search" placeholder="Proveedor, OC, factura o referencia" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} /></label>
      </div>
      {errorPdf && <p role="alert">{errorPdf}</p>}
      {avisosActuales?.error && <p role="alert">
        No se pudieron verificar los avisos de Compras.{' '}
        <button type="button" className="btn btn-ghost" onClick={() => setRango({ ...rango })}>Reintentar</button>
      </p>}
      {!rangoValido ? <p>Selecciona un rango de fechas válido.</p>
        : !actual ? <CargaModulo tipo="tabla" etiqueta="Cargando reintegros…" />
        : actual.error ? <p role="alert">{actual.error} <button type="button" className="btn btn-ghost" onClick={() => setRango({ ...rango })}>Reintentar</button></p>
        : !filas.length ? <p className="muted">No hay reintegros con estos filtros.</p>
        : <div className="table-wrap">
            <table className="table" data-sin-ficha>
              <thead><tr>{columnas.map((c) => <th key={c} scope="col">{c}</th>)}{soloImpuestos && <th scope="col">Acciones</th>}</tr></thead>
              <tbody>{filas.map((f) => <tr key={f.origen + f.id}>{celdas(f).map((valor, i) => <td key={columnas[i]}>{valor}</td>)}{soloImpuestos && <td>
                {!avisosActuales && <span className="muted">Verificando aviso…</span>}
                {avisos?.[f.id] && <VerAvisoReintegroProveedor aviso={avisos[f.id]} />}
                {f.estado === 'Pendiente' && f.proveedor && !f.fecha_ingreso && avisos && !avisos[f.id] && (
                  <button type="button" className="btn btn-ghost" onClick={() => setCobro(f)}>💬 Cobro</button>
                )}
                {puedeRegistrar && f.estado === 'Pendiente' && f.moneda === 'Bs' && !f.fecha_ingreso && avisos && !avisos[f.id] && (
                  <button type="button" className="btn btn-ghost" onClick={() => setRegistro(f)}>Registrar reintegro</button>
                )}
              </td>}</tr>)}</tbody>
            </table>
          </div>}
      {registro && <RegistrarAvisoReintegroProveedor
        id={registro.id} proveedor={registro.proveedor ?? registro.codigo ?? 'Proveedor'}
        monto={registro.moneda + ' ' + formato.format(registro.monto)}
        onClose={() => setRegistro(null)}
        onSaved={(aviso) => {
          setResultadoAvisos((previo) => previo?.avisos
            ? { ...previo, avisos: { ...previo.avisos, [registro.id]: aviso } }
            : previo);
          setRegistro(null);
        }}
      />}
      {cobro && <MensajeCobroReintegroModal onClose={() => setCobro(null)} cobro={{
        empresa: EMPRESA_NOMBRE,
        proveedor: cobro.proveedor ?? '',
        codigoOc: cobro.codigo,
        numeroComprobante: cobro.comprobante,
        facturas: cobro.factura?.split(', ') ?? [],
        monto: cobro.moneda + ' ' + formato.format(cobro.monto),
        diasEspera: diasDesde(cobro.fecha),
      }} />}
    </>
  );

  if (!onClose) return <section aria-label={titulo}>{contenido}<div className="form-row">{botonPdf}</div></section>;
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
