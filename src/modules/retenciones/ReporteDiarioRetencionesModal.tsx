/* ============================================================
   Mineral Group Guayana · Retenciones · Modal de Reporte del Día (WhatsApp)
   - Selector de empresas con checkboxes + "Todas" / "Ninguna"
     (premarca por defecto las empresas con actividad en la fecha).
   - Navegación directa entre: Reporte del día, Estatus Consolidado y Reintegros.
   ============================================================ */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from '@/shared/ui/Toast';
import { fechaEnCaracas } from '@/shared/lib/recordatorioJornada';
import { WhatsappReporteEjecutivoModal, type OpcionReporteWhatsapp } from '@/shared/ui/WhatsappReporteEjecutivoModal';
import { listRetenciones, type RetencionPracticada } from '@/modules/libroFiscal/retencionesFiscal.repository';
import { cargarConciliacion } from '@/modules/conciliacion/conciliacion.repository';
import { armarFilaEntrada, ordenLlevaRetencion } from '@/modules/conciliacion/conciliacionEntradas';
import { listEmpresasReceptoras, type EmpresaReceptora } from './empresasReceptoras.repository';
import {
  armarEstatusConsolidadoWhatsappRetenciones,
  armarReintegrosPendientesWhatsapp,
  armarReporteDiarioRetenciones,
  filtrarRetencionesDeJornada,
  normalizarEmpresasRetencion,
  type ReintegroPendienteResumen,
} from './reporteDiarioRetenciones';

const OPCIONES_RET: OpcionReporteWhatsapp[] = [
  { id: 'diario', label: '📲 Reporte del día', title: 'Actividad de retenciones cargadas en la fecha' },
  { id: 'consolidado', label: '📊 Estatus Consolidado', title: 'Consolidado del mes por empresa y estatus de declaración' },
  { id: 'reintegros', label: '🔄 Reintegros Pendientes', title: 'Totales cuantitativos de reintegros por cobrar' },
];

async function cargarReintegrosPendientesDesdeConciliacion(): Promise<ReintegroPendienteResumen[]> {
  const datos = await cargarConciliacion().catch(() => null);
  if (!datos) return [];
  const out: ReintegroPendienteResumen[] = [];
  let item = 1;
  for (const f of datos.filas) {
    const o = datos.ordenes.get(f.id);
    if (!o) continue;
    if (!(f.retencion.lleva || ordenLlevaRetencion(o))) continue;
    const fila = armarFilaEntrada(o, f.proveedor, f.tasa, item++, [], f.facturas);
    if (fila.tieneReintegro || fila.estadoReintegro !== 'pendiente') continue;
    const empRaw = (o as unknown as { empresa_id?: string | null }).empresa_id;
    out.push({
      empresaId: empRaw?.trim() || 'empresa-golden-touch',
      montoBs: Number(fila.montoRetencionBs ?? 0) || 0,
      montoUsd: Number(fila.montoRetencionUsd ?? 0) || 0,
    });
  }
  return out;
}

export function ReporteDiarioRetencionesModal({
  onAccionWhatsapp,
  onAbrirConfig,
  onClose,
}: {
  onAccionWhatsapp?: () => void;
  onAbrirConfig?: () => void;
  onClose: () => void;
}) {
  const [vista, setVista] = useState<'diario' | 'consolidado' | 'reintegros'>('diario');
  const [fechaVe, setFechaVe] = useState(() => fechaEnCaracas(new Date()));
  const [cargando, setCargando] = useState(true);
  const [empresas, setEmpresas] = useState<EmpresaReceptora[]>([]);
  const [retenciones, setRetenciones] = useState<RetencionPracticada[]>([]);
  const [reintegros, setReintegros] = useState<ReintegroPendienteResumen[]>([]);
  const [seleccionadas, setSeleccionadas] = useState<Set<string> | null>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const [emps, rets, reint] = await Promise.all([
        listEmpresasReceptoras().catch(() => [] as EmpresaReceptora[]),
        listRetenciones({ incluirAnuladas: false, direccion: 'practicada' }),
        cargarReintegrosPendientesDesdeConciliacion().catch(() => [] as ReintegroPendienteResumen[]),
      ]);
      setEmpresas(emps);
      setRetenciones(rets);
      setReintegros(reint);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo cargar la información del reporte.', 'error');
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const deHoy = useMemo(() => filtrarRetencionesDeJornada(retenciones, fechaVe), [retenciones, fechaVe]);
  const { empresasLista } = useMemo(() => normalizarEmpresasRetencion(empresas, deHoy), [empresas, deHoy]);

  useEffect(() => {
    if (cargando) return;
    const conActividad = empresasLista.filter((e) => e.retencionesHoyCount > 0).map((e) => e.id);
    setSeleccionadas(new Set(conActividad.length > 0 ? conActividad : empresasLista.map((e) => e.id)));
  }, [cargando, fechaVe, empresasLista]);

  const setActivo = seleccionadas ?? new Set<string>();

  const resultadoDiario = useMemo(
    () => armarReporteDiarioRetenciones({
      fechaVe,
      empresas,
      empresasSeleccionadas: setActivo,
      retenciones,
      reintegrosPendientes: reintegros,
    }),
    [fechaVe, empresas, setActivo, retenciones, reintegros],
  );

  const textoFinal = useMemo(() => {
    if (vista === 'consolidado') {
      return armarEstatusConsolidadoWhatsappRetenciones({
        fechaVe,
        empresas,
        empresasSeleccionadas: setActivo,
        retenciones,
        reintegrosPendientes: reintegros,
      });
    }
    if (vista === 'reintegros') {
      return armarReintegrosPendientesWhatsapp({
        fechaVe,
        empresas,
        empresasSeleccionadas: setActivo,
        reintegrosPendientes: reintegros,
      });
    }
    return resultadoDiario.texto;
  }, [vista, resultadoDiario.texto, fechaVe, empresas, setActivo, retenciones, reintegros]);

  const toggleEmpresa = (id: string) => {
    setSeleccionadas((prev) => {
      const next = new Set(prev ?? []);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const seleccionarTodas = () => setSeleccionadas(new Set(empresasLista.map((e) => e.id)));
  const seleccionarNinguna = () => setSeleccionadas(new Set());

  const controles = (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.6rem', flexWrap: 'wrap' }}>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '.4rem', fontSize: '.82rem' }}>
          <span className="muted">Jornada:</span>
          <input
            type="date"
            className="input"
            style={{ padding: '.25rem .45rem', fontSize: '.82rem' }}
            value={fechaVe}
            onChange={(e) => { if (e.target.value) setFechaVe(e.target.value); }}
          />
        </label>
        <div style={{ display: 'flex', gap: '.35rem', alignItems: 'center' }}>
          <span className="muted" style={{ fontSize: '.76rem' }}>Empresas:</span>
          <button type="button" className="btn btn-xs btn-ghost" onClick={seleccionarTodas}>Todas</button>
          <button type="button" className="btn btn-xs btn-ghost" onClick={seleccionarNinguna}>Ninguna</button>
        </div>
      </div>

      <div className="wsp-empresas-grid">
        {empresasLista.map((emp) => {
          const checked = setActivo.has(emp.id);
          return (
            <label key={emp.id} className={`wsp-emp-chip ${checked ? 'checked' : ''}`}>
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggleEmpresa(emp.id)}
              />
              <span>{emp.nombre}</span>
              <span className="muted" style={{ fontSize: '.72rem' }}>
                ({emp.retencionesHoyCount > 0 ? `${emp.retencionesHoyCount} hoy` : '0 hoy'})
              </span>
            </label>
          );
        })}
      </div>
    </>
  );

  const sugerencia = vista === 'diario' && !cargando && resultadoDiario.totalRetencionesHoy === 0 && setActivo.size > 0 ? (
    <>
      <span>💡 Hoy no hubo retenciones cargadas en las empresas elegidas. ¿Deseas enviar un reporte de estado complementario?</span>
      <div style={{ display: 'flex', gap: '.35rem', flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-xs btn-ghost" onClick={() => setVista('consolidado')}>
          Ver 📊 Estatus Consolidado
        </button>
        {resultadoDiario.totalReintegrosPendientes > 0 && (
          <button type="button" className="btn btn-xs btn-ghost" onClick={() => setVista('reintegros')}>
            Ver 🔄 Reintegros ({resultadoDiario.totalReintegrosPendientes})
          </button>
        )}
      </div>
    </>
  ) : null;

  return (
    <WhatsappReporteEjecutivoModal
      titulo={
        vista === 'consolidado'
          ? 'Retenciones · Estatus Consolidado'
          : vista === 'reintegros'
          ? 'Retenciones · Reintegros Pendientes'
          : 'Retenciones · Reporte del día'
      }
      subtitulo="Selecciona las empresas activas y envía el resumen directo al grupo de WhatsApp."
      icono={vista === 'consolidado' ? '📊' : vista === 'reintegros' ? '🔄' : '📲'}
      texto={textoFinal}
      cargando={cargando}
      opciones={OPCIONES_RET}
      opcionActiva={vista}
      onCambiarOpcion={(id) => setVista(id as typeof vista)}
      controles={controles}
      sugerencia={sugerencia}
      accionHeader={onAbrirConfig && (
        <button type="button" className="btn btn-xs btn-ghost" onClick={onAbrirConfig} title="Configurar horario y probar aviso Push">
          ⚙ Aviso
        </button>
      )}
      onAccionWhatsapp={onAccionWhatsapp}
      onClose={onClose}
    />
  );
}
