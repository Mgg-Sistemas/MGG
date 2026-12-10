/* ============================================================
   Mineral Group Guayana · Control de Maquinaria · Modal de Reporte del Día
   ============================================================ */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BotonReporteDia } from '@/shared/ui/RecordatorioJornada';
import { WhatsappReporteEjecutivoModal } from '@/shared/ui/WhatsappReporteEjecutivoModal';
import { useQuien } from '@/shared/lib/directorioUsuarios';
import { Modal } from '@/shared/ui/Modal';
import { fechaEnCaracas } from '@/shared/lib/recordatorioJornada';
import { useRealtime } from '@/shared/lib/useRealtime';
import { cargarJornadaMaquinaria } from './reporteDiarioMaquinaria.repository';
import {
  armarReporteDiarioMaquinaria,
  CATEGORIAS_JORNADA,
  type CategoriaJornada,
  type DatosJornadaMaquinaria,
} from './reporteDiarioMaquinaria';
import { descargarReporteDiarioMaquinariaPdf } from './reporteDiarioMaquinariaPdf';

export function ReporteDiaMaquinariaAcceso() {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <BotonReporteDia avisoActivo={false} onClick={() => setAbierto(true)} />
      {abierto && <ReporteDiarioMaquinariaModal onClose={() => setAbierto(false)} />}
    </>
  );
}

export function ReporteDiarioMaquinariaModal({ onClose }: { onClose: () => void }) {
  const quien = useQuien();
  const [fecha, setFecha] = useState(() => fechaEnCaracas());
  const [datos, setDatos] = useState<DatosJornadaMaquinaria | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [equipoId, setEquipoId] = useState('');
  const [usuarioFiltro, setUsuarioFiltro] = useState('');
  const [descargandoPdf, setDescargandoPdf] = useState(false);
  const [categorias, setCategorias] = useState<Set<CategoriaJornada>>(
    () => new Set(Object.keys(CATEGORIAS_JORNADA) as CategoriaJornada[]),
  );
  const secuencia = useRef(0);

  const cargar = useCallback(async () => {
    const consulta = ++secuencia.current;
    setCargando(true);
    setError('');
    setDatos(null);
    try {
      const resultado = await cargarJornadaMaquinaria(fecha);
      if (consulta === secuencia.current) setDatos(resultado);
    } catch (e) {
      if (consulta === secuencia.current) {
        setError(e instanceof Error ? e.message : 'No se pudo cargar la actividad de la jornada.');
      }
    } finally {
      if (consulta === secuencia.current) setCargando(false);
    }
  }, [fecha]);

  useEffect(() => {
    void cargar();
    const refSec = secuencia;
    return () => {
      refSec.current++;
    };
  }, [cargar]);

  useRealtime(
    [
      'maquinaria_equipos',
      'maquinaria_mantenimientos',
      'maquinaria_ordenes_servicio',
      'maquinaria_estado_eventos',
      'maquinaria_lecturas',
      'maquinaria_lavados',
      'maquinaria_documentos',
      'maquinaria_bitacora_historica',
    ],
    () => {
      void cargar();
    },
  );

  const resultado = useMemo(
    () => (datos ? armarReporteDiarioMaquinaria(datos, fecha, equipoId, categorias, quien, usuarioFiltro) : null),
    [datos, fecha, equipoId, categorias, quien, usuarioFiltro],
  );

  const controles = (
    <>
      <div style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <label>
          Fecha
          <input
            className="input"
            type="date"
            value={fecha}
            max={fechaEnCaracas()}
            onChange={(e) => {
              if (e.target.value) setFecha(e.target.value);
            }}
          />
        </label>
        <label>
          Equipo
          <select className="select" value={equipoId} onChange={(e) => setEquipoId(e.target.value)}>
            <option value="">Todos los equipos</option>
            {datos?.equipos.map((e) => (
              <option key={e.id} value={e.id}>
                {e.equipo}
                {e.placa ? ` · ${e.placa}` : ''}
              </option>
            ))}
          </select>
        </label>
        <label>
          Usuario
          <select className="select" value={usuarioFiltro} onChange={(e) => setUsuarioFiltro(e.target.value)}>
            <option value="">Todos los usuarios</option>
            {(resultado?.usuariosDisponibles ?? []).map((u) => (
              <option key={u} value={u}>{u}</option>
            ))}
          </select>
        </label>
        <button type="button" className="btn btn-ghost" disabled={cargando} onClick={() => void cargar()}>
          Actualizar
        </button>
      </div>
      <div style={{ display: 'flex', gap: '.7rem', flexWrap: 'wrap' }}>
        {(Object.keys(CATEGORIAS_JORNADA) as CategoriaJornada[]).map((categoria) => (
          <label key={categoria} style={{ display: 'flex', gap: '.3rem', alignItems: 'center', minHeight: 44 }}>
            <input
              type="checkbox"
              checked={categorias.has(categoria)}
              onChange={() =>
                setCategorias((prev) => {
                  const next = new Set(prev);
                  if (next.has(categoria)) next.delete(categoria);
                  else next.add(categoria);
                  return next;
                })
              }
            />
            {CATEGORIAS_JORNADA[categoria]}
          </label>
        ))}
      </div>
    </>
  );

  if (error) {
    return (
      <Modal
        title="Reporte del día · Maquinaria y Vehículos"
        compact
        style={{ width: 'min(780px, 95vw)', maxWidth: 780 }}
        onClose={onClose}
      >
        <p role="alert">{error}</p>
        <p>No se generó el reporte. Reintenta para obtener la actividad completa.</p>
        <button type="button" className="btn btn-primary" onClick={() => void cargar()}>
          Reintentar
        </button>
      </Modal>
    );
  }

  async function handleDescargarPdf() {
    if (!datos || !resultado) return;
    setDescargandoPdf(true);
    try {
      const equipoNombre = equipoId ? datos.equipos.find((e) => e.id === equipoId)?.equipo : '';
      await descargarReporteDiarioMaquinariaPdf({
        fecha,
        equipoNombre,
        usuarioFiltro,
        porUsuario: resultado.porUsuario,
        actividades: resultado.actividades,
        equipos: datos.equipos,
        resolverActor: quien,
      });
    } finally {
      setDescargandoPdf(false);
    }
  }

  return (
    <WhatsappReporteEjecutivoModal
      titulo="Control de Maquinaria y Vehículos · Reporte del día"
      subtitulo="Actividad registrada por usuario en la fecha seleccionada. Descarga en PDF o comparte por WhatsApp."
      texto={resultado?.texto || ''}
      cargando={cargando || !resultado}
      controles={controles}
      accionHeader={
        <button
          type="button"
          className="btn btn-sm btn-primary"
          disabled={cargando || !resultado || descargandoPdf}
          onClick={() => void handleDescargarPdf()}
        >
          {descargandoPdf ? 'Generando PDF…' : '📄 Descargar PDF'}
        </button>
      }
      onClose={onClose}
    />
  );
}
