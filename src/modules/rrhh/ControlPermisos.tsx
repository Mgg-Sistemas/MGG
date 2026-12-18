import { useMemo, useState } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { date } from '@/shared/lib/format';
import type { Personal, RrhhEvento } from '@/shared/lib/types';

const REFERENCIA_ANUAL = 7;
export type ControlPermiso = { unidad: 'dias' | 'horas'; cantidad: number; sinGoce: boolean | null };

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

function diasParaResumen(evento: RrhhEvento, anio: string): number {
  if (evento.tipo !== 'permiso' || /^(anulad|cancelad|rechazad)/i.test(evento.estado) || anioPermiso(evento) !== anio) return 0;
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
    return [{
      id: evento.id, dias, desde, hasta,
      motivo: evento.solicitud?.motivo?.trim() || evento.descripcion?.trim() || '—',
      remuneracion: goce === true ? 'Sin goce' : goce === false ? 'Con goce' : 'Por clasificar',
    }];
  }).sort((a, b) => b.desde.localeCompare(a.desde));
}

export function resumirPermisos(eventos: RrhhEvento[], anio: string) {
  const resumen = new Map<string, { dias: number; sinGoce: number; sinClasificar: number }>();
  for (const evento of eventos) {
    const dias = diasParaResumen(evento, anio);
    if (!dias) continue;
    const fila = resumen.get(evento.personal_id) ?? { dias: 0, sinGoce: 0, sinClasificar: 0 };
    fila.dias += dias;
    if (evento.control_permiso?.sinGoce === true) fila.sinGoce += dias;
    if (evento.control_permiso?.sinGoce == null) fila.sinClasificar += dias;
    resumen.set(evento.personal_id, fila);
  }
  return resumen;
}

const formatoDias = new Intl.NumberFormat('es-VE', { maximumFractionDigits: 2 });

export function ResumenControlPermisos({ eventos, personal, loading, error }: {
  eventos: RrhhEvento[];
  personal: Personal[];
  loading: boolean;
  error: boolean;
}) {
  const actual = new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: 'America/Caracas' }).format(new Date());
  const [anio, setAnio] = useState(actual);
  const [busqueda, setBusqueda] = useState('');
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
  const filas = personal.filter((p) => (p.activo || totales.has(p.id))
    && normalizar(`${p.nombre} ${p.apellido} ${p.cedula ?? ''}`).includes(normalizar(busqueda)))
    .sort((a, b) => `${a.nombre} ${a.apellido}`.localeCompare(`${b.nombre} ${b.apellido}`, 'es'));

  return (
    <section className="card" style={{ padding: '.85rem', marginBottom: '1rem' }} aria-label="Resumen de permisos por días">
      <h3 className="card-title" style={{ marginBottom: '.35rem' }}>Resumen de permisos por días</h3>
      <p className="muted" style={{ margin: '0 0 .7rem' }}>Referencia interna de {REFERENCIA_ANUAL} días sin goce por año de inicio del permiso. Los registros pendientes de clasificar requieren revisión de RRHH.</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.65rem', marginBottom: '.65rem' }}>
        <label>Año <select className="select" value={anio} onChange={(e) => setAnio(e.target.value)}>
          {anios.map((a) => <option key={a}>{a}</option>)}
        </select></label>
        <label style={{ flex: '1 1 240px' }}>Trabajador
          <input type="search" className="input" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar por nombre o cédula" />
        </label>
      </div>
      {loading ? <p className="muted">Cargando permisos…</p> : error ? <p role="alert">No se pudo cargar el resumen de permisos.</p> : (
        <div className="table-wrap" style={{ maxHeight: '22rem', overflow: 'auto' }}>
          <table className="table">
            <thead><tr><th>Trabajador</th><th>Días solicitados</th><th>Sin goce</th><th>Por clasificar</th><th>Saldo de referencia</th></tr></thead>
            <tbody>
              {filas.map((p) => {
                const total = totales.get(p.id);
                const saldo = REFERENCIA_ANUAL - (total?.sinGoce ?? 0);
                return <tr key={p.id}>
                  <td><button type="button" className="btn btn-ghost btn-sm" style={{ textAlign: 'left', whiteSpace: 'normal' }}
                    onClick={() => setTrabajadorId(p.id)}>{p.nombre} {p.apellido}</button></td>
                  <td>{formatoDias.format(total?.dias ?? 0)}</td>
                  <td>{formatoDias.format(total?.sinGoce ?? 0)}</td>
                  <td>{formatoDias.format(total?.sinClasificar ?? 0)}</td>
                  <td className={saldo <= 0 ? 'mono' : undefined}>{saldo < 0 ? `Excedido en ${formatoDias.format(-saldo)}` : formatoDias.format(saldo)}</td>
                </tr>;
              })}
              {!filas.length && <tr><td colSpan={5}>Sin trabajadores para mostrar.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      {trabajador && !loading && !error && (
        <Modal title={`Permisos por días · ${trabajador.nombre} ${trabajador.apellido ?? ''} · ${anio}`} size="lg"
          onClose={() => setTrabajadorId(null)}>
          {detalle.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Fecha del permiso</th><th>Días</th><th>Motivo</th><th>Remuneración</th></tr></thead>
                <tbody>{detalle.map((p) => (
                  <tr key={p.id}>
                    <td>{p.desde ? date(p.desde) : '—'}{p.hasta !== p.desde ? ` → ${date(p.hasta)}` : ''}</td>
                    <td>{formatoDias.format(p.dias)}</td>
                    <td>{p.motivo}</td>
                    <td><span className="badge">{p.remuneracion}</span></td>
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
