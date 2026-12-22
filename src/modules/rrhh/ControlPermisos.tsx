import { CargaModulo } from '@/shared/ui/CargaModulo';
import { reglaPermiso, RESPONSABLES_PERMISO, type ResponsablePermiso, type TipoPermisoLottt } from './permisosLottt';
import { lazy, Suspense, useMemo, useState } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { toast } from '@/shared/ui/Toast';
import { date } from '@/shared/lib/format';
import type { Personal, RrhhEvento } from '@/shared/lib/types';

export const REFERENCIA_ANUAL = 7;
export type ControlPermiso = { unidad: 'dias' | 'horas'; cantidad: number; sinGoce: boolean | null; tipo?: TipoPermisoLottt; responsable?: ResponsablePermiso };

export function leerDuracionPermiso(texto: string): Pick<ControlPermiso, 'unidad' | 'cantidad'> | null {
  const valor = texto.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').trim();
  const partes = /^(\d+(?:[.,]\d+)?)\s*(dia(?:s|\(s\))?|h(?:oras?|rs?\.?)?)$/.exec(valor);
  if (!partes) return null;
  const cantidad = Number(partes[1].replace(',', '.'));
  if (!Number.isFinite(cantidad) || cantidad <= 0) return null;
  return { cantidad, unidad: partes[2].startsWith('h') ? 'horas' : 'dias' };
}

export function duracionGuardada(evento: RrhhEvento) {
  return evento.control_permiso ?? leerDuracionPermiso(evento.solicitud?.tiempo_solicitado ?? '');
}

function anioPermiso(evento: RrhhEvento) {
  return (evento.fecha_desde || evento.fecha_hasta || evento.created_at).slice(0, 4);
}

export function diasParaResumen(evento: RrhhEvento, anio: string): number {
  if (evento.tipo !== 'permiso' || /^(anulad|cancelad|rechazad)/i.test(evento.estado) || (anio && anioPermiso(evento) !== anio)) return 0;
  const duracion = duracionGuardada(evento);
  if (duracion?.unidad === 'horas') return 0;
  const dias = duracion?.cantidad ?? Number(evento.dias);
  return Number.isFinite(dias) && dias > 0 ? dias : 0;
}

export function detallePermisos(eventos: RrhhEvento[], anio: string, trabajadorId: string) {
  return eventos.filter((evento) => evento.personal_id === trabajadorId).flatMap((evento) => {
    const dias = diasParaResumen(evento, anio);
    if (!dias) return [];
    const desde = evento.fecha_desde || evento.fecha_hasta || '';
    const hasta = evento.fecha_hasta || desde;
    const goce = evento.control_permiso?.sinGoce;
    const responsable = evento.control_permiso?.responsable;
    const regla = reglaPermiso(evento.control_permiso?.tipo);
    return [{
      id: evento.id, dias, desde, hasta,
      tipo: regla?.etiqueta ?? 'Por clasificar',
      responsable: goce === false && responsable ? RESPONSABLES_PERMISO[responsable] ?? '—' : '—',
      motivo: evento.solicitud?.motivo?.trim() || evento.descripcion?.trim() || '—',
      remuneracion: goce === true ? 'Sin goce' : goce === false ? 'Con goce' : 'Por clasificar',
    }];
  }).sort((a, b) => b.desde.localeCompare(a.desde));
}

export function resumirPermisos(eventos: RrhhEvento[], anio: string) {
  const resumen = new Map<string, { dias: number; conGoce: number; sinGoce: number; sinClasificar: number }>();
  for (const evento of eventos) {
    const dias = diasParaResumen(evento, anio);
    if (!dias) continue;
    const fila = resumen.get(evento.personal_id) ?? { dias: 0, conGoce: 0, sinGoce: 0, sinClasificar: 0 };
    fila.dias += dias;
    if (evento.control_permiso?.sinGoce === false) fila.conGoce += dias;
    if (evento.control_permiso?.sinGoce === true) fila.sinGoce += dias;
    if (evento.control_permiso?.sinGoce == null) fila.sinClasificar += dias;
    resumen.set(evento.personal_id, fila);
  }
  return resumen;
}

const ReportePermisosModal = lazy(() => import('./ReportePermisosModal').then((modulo) => ({ default: modulo.ReportePermisosModal })));

const formatoDias = new Intl.NumberFormat('es-VE', { maximumFractionDigits: 2 });

export function ResumenControlPermisos({ empresa, eventos, personal, loading, error }: {
  empresa: string;
  eventos: RrhhEvento[];
  personal: Personal[];
  loading: boolean;
  error: boolean;
}) {
  const actual = new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: 'America/Caracas' }).format(new Date());
  const [anio, setAnio] = useState(actual);
  const [busqueda, setBusqueda] = useState('');
  const [reporteAbierto, setReporteAbierto] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [trabajadorId, setTrabajadorId] = useState<string | null>(null);
  const permisos = useMemo(() => {
    const personas = new Set(personal.map((p) => p.id));
    return eventos.filter((e) => e.tipo === 'permiso' && personas.has(e.personal_id));
  }, [eventos, personal]);
  const anios = useMemo(() => [...new Set([actual, anio, ...permisos.map(anioPermiso)])].sort().reverse(), [actual, anio, permisos]);
  const totales = useMemo(() => resumirPermisos(permisos, anio), [permisos, anio]);
  const trabajador = trabajadorId ? personal.find((p) => p.id === trabajadorId) : null;
  const detalle = trabajador ? detallePermisos(permisos, anio, trabajador.id) : [];
  const normalizar = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').trim();
  const trabajadores = personal.filter((p) => totales.has(p.id))
    .sort((a, b) => `${a.nombre} ${a.apellido}`.localeCompare(`${b.nombre} ${b.apellido}`, 'es'));
  const consulta = normalizar(busqueda);
  const filas = trabajadores.filter((p) => normalizar(`${p.nombre} ${p.apellido} ${p.cedula ?? ''}`).includes(consulta));
  const nombreTrabajador = trabajador ? `${trabajador.nombre} ${trabajador.apellido ?? ''}`.trim() : '';
  const columnasResumen = ['Trabajador', 'Días del año', 'Con goce', 'Sin goce', 'Por clasificar'];
  const columnasDetalle = ['Fecha del permiso', 'Días', 'Tipo de permiso', 'Motivo', 'Remuneración', 'Responsable del pago'];
  const diasTexto = (dias = 0) => formatoDias.format(dias);
  const fechaPermiso = (p: (typeof detalle)[number]) => (p.desde ? date(p.desde) : '—')
    + (p.hasta !== p.desde ? ` → ${date(p.hasta)}` : '');


  async function descargarDetalle() {
    setExportando(true);
    try {
      const [{ construirControlPermisosPdf }, { previewPdfDoc }] = await Promise.all([import('./controlPermisosPdf'), import('@/shared/lib/reportPreview')]);
      const doc = await construirControlPermisosPdf({
        empresa,
        titulo: 'Detalle de permisos por días',
        subtitulo: `${anio} · ${nombreTrabajador}${trabajador?.cedula ? ` · C.I. ${trabajador.cedula}` : ''}`,
        columnas: columnasDetalle,
        filas: detalle.map((p) => [fechaPermiso(p), diasTexto(p.dias), p.tipo, p.motivo, p.remuneracion, p.responsable]),
      });
      const slug = nombreTrabajador.normalize('NFD').replace(/[^a-zA-Z0-9 ]/g, '').trim().replace(/\s+/g, '-').toLowerCase();
      previewPdfDoc(doc, `permisos-${anio}-${slug || 'trabajador'}.pdf`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'No se pudo generar el PDF de permisos.', 'error');
    } finally {
      setExportando(false);
    }
  }

  return (
    <section className="card" style={{ padding: '.85rem', marginBottom: '1rem' }} aria-label="Resumen de permisos por días">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '.5rem', flexWrap: 'wrap' }}>
        <h3 className="card-title" style={{ marginBottom: '.35rem' }}>Resumen de permisos por días</h3>
        <button type="button" className="btn btn-ghost btn-sm" disabled={loading || error || exportando || !permisos.length}
          onClick={() => setReporteAbierto(true)}>📊 Reporte dinámico de permisos</button>
      </div>
      <p className="muted" style={{ margin: '0 0 .7rem' }}>Referencia interna de {REFERENCIA_ANUAL} días por año de inicio del permiso. El total incluye días con goce, sin goce y por clasificar.</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.65rem', marginBottom: '.65rem' }}>
        <label>Año <select className="select" value={anio} onChange={(e) => setAnio(e.target.value)}>
          {anios.map((a) => <option key={a}>{a}</option>)}
        </select></label>
        <label style={{ flex: '1 1 240px' }}>Trabajador
          <input type="search" className="input" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar por nombre o cédula" />
        </label>
      </div>
      {loading ? <CargaModulo tipo="tabla" etiqueta="Cargando permisos…" /> : error ? <p role="alert">No se pudo cargar el resumen de permisos.</p> : (
        <div className="table-wrap" style={{ maxHeight: '22rem', overflow: 'auto' }}>
          <table className="table">
            <thead><tr>{columnasResumen.map((columna) => <th key={columna}>{columna}</th>)}</tr></thead>
            <tbody>
              {filas.map((p) => {
                const total = totales.get(p.id);

                return <tr key={p.id}>
                  <td><button type="button" className="btn btn-ghost btn-sm" style={{ textAlign: 'left', whiteSpace: 'normal' }}
                    onClick={() => setTrabajadorId(p.id)}>{p.nombre} {p.apellido}</button></td>
                  <td className="mono">{diasTexto(total?.dias)}/{REFERENCIA_ANUAL}</td>
                  <td>{diasTexto(total?.conGoce)}</td>
                  <td>{formatoDias.format(total?.sinGoce ?? 0)}</td>
                  <td>{formatoDias.format(total?.sinClasificar ?? 0)}</td>
                </tr>;
              })}
              {!filas.length && <tr><td colSpan={5}>Sin trabajadores con permisos por días para este año y búsqueda.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      {reporteAbierto && (
        <Suspense fallback={<Modal title="📊 Reporte dinámico de permisos" size="lg" onClose={() => setReporteAbierto(false)}>
          <CargaModulo tipo="formulario" etiqueta="Abriendo reporte de permisos…" />
          <CargaModulo tipo="tabla" etiqueta="Cargando vista previa de permisos…" />
        </Modal>}>
          <ReportePermisosModal empresa={empresa} eventos={permisos} personal={personal} anios={anios} anioInicial={anio}
            onClose={() => setReporteAbierto(false)} />
        </Suspense>
      )}
      {trabajador && !loading && !error && (
        <Modal title={`Permisos por días · ${trabajador.nombre} ${trabajador.apellido ?? ''} · ${anio}`} size="lg"
          onClose={() => setTrabajadorId(null)} footer={
            <button type="button" className="btn btn-primary" disabled={exportando}
              onClick={() => void descargarDetalle()}>📄 Vista previa PDF</button>
          }>
          {detalle.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead><tr>{columnasDetalle.map((columna) => <th key={columna}>{columna}</th>)}</tr></thead>
                <tbody>{detalle.map((p) => (
                  <tr key={p.id}>
                    <td>{fechaPermiso(p)}</td>
                    <td>{formatoDias.format(p.dias)}</td>
                    <td>{p.tipo}</td>
                    <td>{p.motivo}</td>
                    <td><span className="badge">{p.remuneracion}</span></td>
                    <td>{p.responsable}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : <p className="muted">Sin permisos por días en {anio}.</p>}
        </Modal>
      )}
    </section>
  );
}
