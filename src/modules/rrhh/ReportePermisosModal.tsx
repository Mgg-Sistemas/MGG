import { useMemo, useState } from 'react';
import { date } from '@/shared/lib/format';
import type { Personal, RrhhEvento } from '@/shared/lib/types';
import { Modal } from '@/shared/ui/Modal';
import { toast } from '@/shared/ui/Toast';
import { detallePermisos, diasParaResumen, REFERENCIA_ANUAL, resumirPermisos } from './ControlPermisos';

import { reglaPermiso, TIPOS_PERMISO_LOTTT, type TipoPermisoLottt } from './permisosLottt';

type FiltroTipo = TipoPermisoLottt | 'todos' | 'pendiente';
const remuneraciones = { todas: 'Todas', con: 'Con goce', sin: 'Sin goce', pendiente: 'Por clasificar' } as const;
type FiltroGoce = keyof typeof remuneraciones;

type Periodo = 'anio' | 'mes' | 'rango';
type Alcance = 'todos' | 'uno' | 'seleccion';
const periodos: Record<Periodo, string> = { anio: 'Por año', mes: 'Por mes', rango: 'Rango de fechas' };
const alcances: Record<Alcance, string> = { todos: 'Todos con permisos', uno: 'Un trabajador', seleccion: 'Trabajadores seleccionados' };
const meses = Array.from({ length: 12 }, (_, i) =>
  new Intl.DateTimeFormat('es-VE', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2000, i, 1))),
);
const nombre = (p: Personal) => `${p.nombre} ${p.apellido ?? ''}`.trim();
const formatoDias = new Intl.NumberFormat('es-VE', { maximumFractionDigits: 2 });
const dias = (v = 0) => formatoDias.format(v);
const normalizar = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').trim();

export function filtrarPeriodoPermisos(
  eventos: RrhhEvento[], desde: string, hasta: string, tipo: FiltroTipo = 'todos', goce: FiltroGoce = 'todas',
) {
  return eventos.filter((evento) => {
    const inicio = (evento.fecha_desde || evento.fecha_hasta || evento.created_at).slice(0, 10);
    if (inicio < desde || inicio > hasta || !diasParaResumen(evento, '')) return false;
    const control = evento.control_permiso;
    const tipoCoincide = tipo === 'todos' || (tipo === 'pendiente' ? !reglaPermiso(control?.tipo) : control?.tipo === tipo);
    const remuneracion = control?.sinGoce == null ? 'pendiente' : control.sinGoce ? 'sin' : 'con';
    return tipoCoincide && (goce === 'todas' || goce === remuneracion);
  });
}

export function ReportePermisosModal({ empresa, eventos, personal, anios, anioInicial, onClose }: {
  empresa: string;
  eventos: RrhhEvento[];
  personal: Personal[];
  anios: string[];
  anioInicial: string;
  onClose: () => void;
}) {
  const [periodo, setPeriodo] = useState<Periodo>('anio');
  const [anio, setAnio] = useState(anioInicial);
  const [mes, setMes] = useState(() => new Intl.DateTimeFormat('en', { month: '2-digit', timeZone: 'America/Caracas' }).format(new Date()));
  const [inicio, setInicio] = useState(`${anioInicial}-01-01`);
  const [fin, setFin] = useState(`${anioInicial}-12-31`);
  const [alcance, setAlcance] = useState<Alcance>('todos');
  const [persona, setPersona] = useState('');
  const [seleccion, setSeleccion] = useState<string[]>([]);
  const [busqueda, setBusqueda] = useState('');
  const [tipo, setTipo] = useState<FiltroTipo>('todos');
  const [goce, setGoce] = useState<FiltroGoce>('todas');
  const [formato, setFormato] = useState<'resumen' | 'detalle'>('resumen');
  const [exportando, setExportando] = useState(false);

  const ultimoDia = new Date(Date.UTC(Number(anio), Number(mes), 0)).toISOString().slice(0, 10);
  const desde = periodo === 'rango' ? inicio : periodo === 'mes' ? `${anio}-${mes}-01` : `${anio}-01-01`;
  const hasta = periodo === 'rango' ? fin : periodo === 'mes' ? ultimoDia : `${anio}-12-31`;
  const fechasValidas = Boolean(desde && hasta && desde <= hasta);
  const textoPeriodo = periodo === 'anio' ? anio : periodo === 'mes'
    ? `${meses[Number(mes) - 1]} de ${anio}` : `${date(desde)} al ${date(hasta)}`;
  const permisos = useMemo(() => fechasValidas ? filtrarPeriodoPermisos(eventos, desde, hasta, tipo, goce) : [],
    [eventos, desde, hasta, fechasValidas, tipo, goce]);
  const totales = useMemo(() => resumirPermisos(permisos, ''), [permisos]);
  const trabajadores = useMemo(() => personal.filter((p) => totales.has(p.id))
    .sort((a, b) => nombre(a).localeCompare(nombre(b), 'es')), [personal, totales]);
  const visibles = trabajadores.filter((p) => normalizar(`${nombre(p)} ${p.cedula ?? ''}`).includes(normalizar(busqueda)));
  const incluidos = trabajadores.filter((p) => alcance === 'todos' || (alcance === 'uno' ? p.id === persona : seleccion.includes(p.id)));
  const porTrabajador = useMemo(() => {
    const grupos = new Map<string, RrhhEvento[]>();
    for (const permiso of permisos) {
      const grupo = grupos.get(permiso.personal_id);
      if (grupo) grupo.push(permiso);
      else grupos.set(permiso.personal_id, [permiso]);
    }
    return new Map([...grupos].map(([id, grupo]) => [id, detallePermisos(grupo, '', id)]));
  }, [permisos]);
  const cantidadPermisos = incluidos.reduce((total, p) => total + (porTrabajador.get(p.id)?.length ?? 0), 0);

  async function descargar() {
    if (!fechasValidas || !cantidadPermisos || exportando) return;
    setExportando(true);
    try {
      const { construirControlPermisosPdf } = await import('./controlPermisosPdf');
      const resumen = formato === 'resumen';
      const saldoAnual = periodo === 'anio';
      const doc = await construirControlPermisosPdf({
        empresa,
        titulo: resumen ? 'Resumen de permisos por días' : 'Detalle de permisos por días',
        subtitulo: `${textoPeriodo} · ${incluidos.length} trabajador(es) · Por fecha de inicio`
          + (tipo !== 'todos' ? ` · ${tipo === 'pendiente' ? 'Tipo por clasificar' : reglaPermiso(tipo)?.etiqueta}` : '')
          + (goce !== 'todas' ? ` · ${remuneraciones[goce]}` : '')
          + (resumen && saldoAnual ? ` · Referencia interna de ${REFERENCIA_ANUAL} días por año` : ''),
        columnas: resumen
          ? ['Trabajador', saldoAnual ? 'Días del año' : 'Días solicitados', 'Con goce', 'Sin goce', 'Por clasificar']
          : ['Trabajador', 'Fecha del permiso', 'Días', 'Tipo de permiso', 'Motivo', 'Remuneración', 'Responsable del pago'],
        filas: resumen ? incluidos.map((p) => {
          const valor = totales.get(p.id);
          const total = dias(valor?.dias);
          return [nombre(p), saldoAnual ? `${total}/${REFERENCIA_ANUAL}` : total,
            dias(valor?.conGoce), dias(valor?.sinGoce), dias(valor?.sinClasificar)];
        }) : incluidos.flatMap((p) => (porTrabajador.get(p.id) ?? []).map((fila) => [
          nombre(p), (fila.desde ? date(fila.desde) : '—') + (fila.hasta !== fila.desde ? ` a ${date(fila.hasta)}` : ''),
          dias(fila.dias), fila.tipo, fila.motivo, fila.remuneracion, fila.responsable,
        ])),
      });
      doc.save(`permisos-${formato}-${desde}-${hasta}.pdf`);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo generar el PDF.', 'error');
    } finally {
      setExportando(false);
    }
  }

  return (
    <Modal title="📊 Reporte dinámico de permisos" size="lg" onClose={onClose} footer={<>
      <span className="muted" role="status">{incluidos.length} trabajador(es) · {cantidadPermisos} permiso(s) por días</span>
      <button type="button" className="btn btn-ghost" onClick={onClose}>Cerrar</button>
      <button type="button" className="btn btn-primary" disabled={!fechasValidas || !cantidadPermisos || exportando}
        onClick={() => void descargar()}>{exportando ? 'Preparando PDF…' : '📄 Descargar PDF'}</button>
    </>}>
      <div className="card" style={{ padding: '.85rem', marginBottom: '.65rem' }}>
        <h3 className="card-title">Período del permiso</h3>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.4rem', marginBottom: '.65rem' }}>
          {(Object.keys(periodos) as Periodo[]).map((p) => <button type="button" key={p}
            className={`btn btn-sm ${periodo === p ? 'btn-primary' : 'btn-ghost'}`} aria-pressed={periodo === p}
            onClick={() => setPeriodo(p)}>{periodos[p]}</button>)}
        </div>
        <div className="form-grid">
          {periodo === 'rango' ? <>
            <label>Desde<input type="date" className="input" value={inicio} max={fin || undefined} onChange={(e) => setInicio(e.target.value)} /></label>
            <label>Hasta<input type="date" className="input" value={fin} min={inicio || undefined} onChange={(e) => setFin(e.target.value)} /></label>
          </> : <>
            <label>Año<select className="select" value={anio} onChange={(e) => setAnio(e.target.value)}>
              {anios.map((a) => <option key={a}>{a}</option>)}
            </select></label>
            {periodo === 'mes' && <label>Mes<select className="select" value={mes} onChange={(e) => setMes(e.target.value)}>
              {meses.map((m, i) => <option key={m} value={String(i + 1).padStart(2, '0')}>{m}</option>)}
            </select></label>}
          </>}
        </div>
        {!fechasValidas && <p role="alert">Indica ambas fechas en orden.</p>}
      </div>

      <div className="card" style={{ padding: '.85rem', marginBottom: '.65rem' }}>
        <h3 className="card-title">Filtros del permiso</h3>
        <div className="form-grid">
          <label>Tipo de permiso<select className="select" value={tipo} onChange={(e) => setTipo(e.target.value as FiltroTipo)}>
            <option value="todos">Todos los tipos</option>
            <option value="pendiente">Por clasificar</option>
            {Object.entries(TIPOS_PERMISO_LOTTT).map(([clave, opcion]) =>
              <option key={clave} value={clave}>{opcion.etiqueta}</option>)}
          </select></label>
          <label>Remuneración<select className="select" value={goce} onChange={(e) => setGoce(e.target.value as FiltroGoce)}>
            {Object.entries(remuneraciones).map(([clave, etiqueta]) => <option key={clave} value={clave}>{etiqueta}</option>)}
          </select></label>
        </div>
      </div>

      <div className="card" style={{ padding: '.85rem', marginBottom: '.65rem' }}>
        <h3 className="card-title">Trabajadores</h3>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.4rem', marginBottom: '.65rem' }}>
          {(Object.keys(alcances) as Alcance[]).map((a) => <button type="button" key={a}
            className={`btn btn-sm ${alcance === a ? 'btn-primary' : 'btn-ghost'}`} aria-pressed={alcance === a}
            onClick={() => setAlcance(a)}>{alcances[a]}</button>)}
        </div>
        {!trabajadores.length && <p className="muted">Sin trabajadores con permisos por días para estos filtros.</p>}
        {alcance === 'todos' && trabajadores.length > 0 && (
          <ul style={{ maxHeight: 160, overflow: 'auto', paddingInlineStart: '1.5rem', marginBottom: 0 }}>
            {trabajadores.map((p) => <li key={p.id}>{nombre(p)}</li>)}
          </ul>
        )}
        {alcance !== 'todos' && trabajadores.length > 0 && <>
          <input type="search" className="input" aria-label="Buscar trabajador" placeholder="Buscar por nombre o cédula"
            value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
          <div style={{ maxHeight: 200, overflow: 'auto', display: 'grid', gap: '.3rem', marginTop: '.55rem' }}>
            {visibles.map((p) => <label key={p.id} style={{ padding: '.3rem .2rem' }}>
              <input type={alcance === 'uno' ? 'radio' : 'checkbox'} name="permiso-trabajador"
                checked={alcance === 'uno' ? p.id === persona : seleccion.includes(p.id)}
                onChange={() => alcance === 'uno' ? setPersona(p.id)
                  : setSeleccion((prev) => prev.includes(p.id) ? prev.filter((id) => id !== p.id) : [...prev, p.id])} />
              {' '}{nombre(p)}
            </label>)}
            {!visibles.length && <p className="muted">Sin coincidencias.</p>}
          </div>
        </>}
      </div>

      <div className="card" style={{ padding: '.85rem' }}>
        <h3 className="card-title">Formato</h3>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.4rem' }}>
          <button type="button" className={`btn btn-sm ${formato === 'resumen' ? 'btn-primary' : 'btn-ghost'}`}
            aria-pressed={formato === 'resumen'} onClick={() => setFormato('resumen')}>Resumen por trabajador</button>
          <button type="button" className={`btn btn-sm ${formato === 'detalle' ? 'btn-primary' : 'btn-ghost'}`}
            aria-pressed={formato === 'detalle'} onClick={() => setFormato('detalle')}>Detalle de cada permiso</button>
        </div>
      </div>
    </Modal>
  );
}
