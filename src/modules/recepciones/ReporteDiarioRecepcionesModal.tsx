/* ============================================================
   Mineral Group Guayana · Recepciones · Modal Reporte del Día (WhatsApp)
   Muestra actividad puntual (creó, modificó, eliminó, cerró, reabrió,
   guardó/eliminó copia) por centro o «No hubo actividad», en Caracas (-04:00).
   ============================================================ */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BotonReporteDia } from '@/shared/ui/RecordatorioJornada';
import { WhatsappReporteEjecutivoModal } from '@/shared/ui/WhatsappReporteEjecutivoModal';
import { Modal } from '@/shared/ui/Modal';
import { fechaEnCaracas } from '@/shared/lib/recordatorioJornada';
import { useQuien } from '@/shared/lib/directorioUsuarios';
import { useRealtime } from '@/shared/lib/useRealtime';
import { cargarJornadaRecepciones } from './reporteDiarioRecepciones.repository';
import {
  ACCIONES_RECEPCION,
  actividadPorCentroRecepcion,
  armarReporteDiarioRecepciones,
  listarCentrosReporteRecepciones,
  type AccionActividadRecepcion,
  type DatosJornadaRecepciones,
} from './reporteDiarioRecepciones';

export function ReporteDiaRecepcionesAcceso({
  grupoIdInicial,
}: {
  grupoIdInicial?: string;
} = {}) {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <BotonReporteDia avisoActivo={false} onClick={() => setAbierto(true)} />
      {abierto && (
        <ReporteDiarioRecepcionesModal
          grupoIdInicial={grupoIdInicial}
          onClose={() => setAbierto(false)}
        />
      )}
    </>
  );
}

export function ReporteDiarioRecepcionesModal({
  grupoIdInicial,
  onClose,
}: {
  grupoIdInicial?: string;
  onClose: () => void;
}) {
  const quien = useQuien();
  const [fechaVe, setFechaVe] = useState(() => fechaEnCaracas());
  const [datos, setDatos] = useState<DatosJornadaRecepciones | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [acciones, setAcciones] = useState<Set<AccionActividadRecepcion>>(
    () => new Set(Object.keys(ACCIONES_RECEPCION) as AccionActividadRecepcion[]),
  );
  const [seleccionados, setSeleccionados] = useState<Set<string> | null>(null);
  const secuencia = useRef(0);

  const cargar = useCallback(async () => {
    const consulta = ++secuencia.current;
    setCargando(true);
    setError('');
    try {
      const res = await cargarJornadaRecepciones(fechaVe);
      if (consulta === secuencia.current) setDatos(res);
    } catch (e) {
      if (consulta === secuencia.current) {
        setError(e instanceof Error ? e.message : 'No se pudo cargar la actividad de recepciones.');
      }
    } finally {
      if (consulta === secuencia.current) setCargando(false);
    }
  }, [fechaVe]);

  useEffect(() => {
    void cargar();
    const refSec = secuencia;
    return () => {
      refSec.current += 1;
    };
  }, [cargar]);

  useRealtime(
    [
      'recepcion_actividad_log',
      'recepcion_grupos',
      'recepciones',
      'recepcion_pesajes',
      'recepcion_analisis',
      'recepcion_humedad_prov',
      'recepcion_humedad_final',
      'recepcion_conciliaciones',
      'recepcion_totales',
      'recepcion_cierres',
      'recepcion_resumen_snapshots',
    ],
    () => {
      void cargar();
    },
  );

  const centros = useMemo(
    () => (datos ? listarCentrosReporteRecepciones(datos, fechaVe) : []),
    [datos, fechaVe],
  );
  const actividad = useMemo(
    () => (datos ? actividadPorCentroRecepcion(datos, fechaVe, acciones) : []),
    [datos, fechaVe, acciones],
  );
  const conteosPorCentro = useMemo(
    () => new Map(actividad.map((a) => [a.clave, a.eventosHoy])),
    [actividad],
  );

  useEffect(() => {
    if (cargando || !datos) return;
    if (grupoIdInicial && centros.some((c) => c.id === grupoIdInicial)) {
      setSeleccionados(new Set([grupoIdInicial]));
      return;
    }
    const conActividad = actividad.filter((a) => a.eventosHoy > 0).map((a) => a.clave);
    setSeleccionados(new Set(conActividad.length > 0 ? conActividad : centros.map((c) => c.id)));
  }, [cargando, datos, grupoIdInicial, centros, actividad]);

  const setActivo = useMemo(() => seleccionados ?? new Set<string>(), [seleccionados]);

  const resultado = useMemo(
    () =>
      datos
        ? armarReporteDiarioRecepciones({
            fechaVe,
            datos,
            centrosSeleccionados: setActivo,
            accionesSeleccionadas: acciones,
            resolverActor: quien,
          })
        : null,
    [datos, fechaVe, setActivo, acciones, quien],
  );

  const toggleCentro = (id: string) => {
    setSeleccionados((prev) => {
      const next = new Set(prev ?? []);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAccion = (acc: AccionActividadRecepcion) => {
    setAcciones((prev) => {
      const next = new Set(prev);
      if (next.has(acc)) next.delete(acc);
      else next.add(acc);
      return next;
    });
  };

  if (error) {
    return (
      <Modal
        title="Reporte del día · Recepciones"
        compact
        style={{ width: 'min(780px, 95vw)', maxWidth: 780 }}
        onClose={onClose}
      >
        <p role="alert">{error}</p>
        <button type="button" className="btn btn-primary" onClick={() => void cargar()}>
          Reintentar
        </button>
      </Modal>
    );
  }

  const controles = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '.6rem' }}>
      <div style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: '.2rem', fontSize: '.82rem' }}>
          <span>Fecha (VE)</span>
          <input
            className="input"
            type="date"
            value={fechaVe}
            max={fechaEnCaracas()}
            onChange={(e) => {
              if (e.target.value) setFechaVe(e.target.value);
            }}
          />
        </label>
        <button type="button" className="btn btn-ghost btn-sm" disabled={cargando} onClick={() => void cargar()}>
          Actualizar
        </button>
        {datos && !datos.usandoBitacora && (
          <span className="muted" style={{ fontSize: '.74rem' }}>
            Modo compatibilidad: ejecuta la migración de bitácora en Supabase para registrar eliminaciones y ediciones históricas.
          </span>
        )}
      </div>

      <div>
        <div className="muted" style={{ fontSize: '.74rem', marginBottom: '.3rem' }}>
          Tipo de actividad
        </div>
        <div className="wsp-empresas-grid">
          {(Object.keys(ACCIONES_RECEPCION) as AccionActividadRecepcion[]).map((acc) => {
            const on = acciones.has(acc);
            return (
              <label key={acc} className={`wsp-empresa-chip${on ? ' active' : ''}`}>
                <input type="checkbox" checked={on} onChange={() => toggleAccion(acc)} />
                <span>
                  {ACCIONES_RECEPCION[acc].emoji} {ACCIONES_RECEPCION[acc].label}
                </span>
              </label>
            );
          })}
        </div>
      </div>

      {centros.length > 0 && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '.3rem', flexWrap: 'wrap', gap: '.4rem' }}>
            <span className="muted" style={{ fontSize: '.74rem' }}>
              Centros ({setActivo.size} de {centros.length})
            </span>
            <div style={{ display: 'flex', gap: '.3rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-xs btn-ghost"
                onClick={() => setSeleccionados(new Set(centros.map((c) => c.id)))}
              >
                Todos
              </button>
              <button
                type="button"
                className="btn btn-xs btn-ghost"
                onClick={() => {
                  const conAct = actividad.filter((a) => a.eventosHoy > 0).map((a) => a.clave);
                  setSeleccionados(new Set(conAct));
                }}
              >
                Solo con actividad
              </button>
              <button type="button" className="btn btn-xs btn-ghost" onClick={() => setSeleccionados(new Set())}>
                Ninguno
              </button>
            </div>
          </div>
          <div className="wsp-empresas-grid">
            {centros.map((c) => {
              const checked = setActivo.has(c.id);
              const n = conteosPorCentro.get(c.id) ?? 0;
              return (
                <label key={c.id} className={`wsp-empresa-chip${checked ? ' active' : ''}`}>
                  <input type="checkbox" checked={checked} onChange={() => toggleCentro(c.id)} />
                  <span>{c.nombre}</span>
                  <span className="badge" style={{ marginLeft: '.25rem', fontSize: '.7rem' }}>
                    {n}
                  </span>
                </label>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <WhatsappReporteEjecutivoModal
      titulo="Recepciones · Reporte del día"
      subtitulo="Detalle puntual de lo creado, modificado, eliminado, cerrado, reabierto o sin actividad en la jornada."
      texto={resultado?.texto || ''}
      cargando={cargando || !resultado}
      controles={controles}
      onClose={onClose}
    />
  );
}
