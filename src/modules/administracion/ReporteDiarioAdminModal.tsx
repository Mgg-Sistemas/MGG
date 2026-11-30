/* ============================================================
   Mineral Group Guayana · Administración · Modal Unificado de Reportes WhatsApp
   ============================================================ */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from '@/shared/ui/Toast';
import { fechaEnCaracas } from '@/shared/lib/recordatorioJornada';
import { useQuien } from '@/shared/lib/directorioUsuarios';
import { WhatsappReporteEjecutivoModal, type OpcionReporteWhatsapp } from '@/shared/ui/WhatsappReporteEjecutivoModal';
import { cargarTasaBcv, TASA_FALLBACK } from './administracionTasa';
import type { AdminRepo, DocumentoEmpresa, Empresa, EnvioTesoreria, Gestion, Movimiento, OpcionRef, Profesional } from './admin.repository';
import { actividadPorEmpresaAdmin, armarReporteDiarioAdmin } from './administracionReporteDiario';

export type VistaWhatsappAdmin = 'diario' | 'centros' | 'docs' | 'gastos';

const OPCIONES_ADMIN: OpcionReporteWhatsapp[] = [
  { id: 'diario', label: '📲 Reporte del día', title: 'Cargas y actualizaciones realizadas hoy en el módulo' },
  { id: 'centros', label: '🏢 Centros y Fases', title: 'Estado ejecutivo de Centros de Acopio, fases y responsables' },
  { id: 'docs', label: '📁 Documentos', title: 'Resumen general de documentos, permisos y vencimientos' },
  { id: 'gastos', label: '📌 Gastos', title: 'Resumen de gastos fijos y movimientos del período' },
];

export function ReporteDiarioAdminModal({
  repo,
  empresas,
  vistaInicial = 'diario',
  empresaClaveInicial = null,
  textoCentros,
  textoDocs,
  textoGastos,
  onAccionWhatsapp,
  onAbrirConfig,
  onClose,
}: {
  repo: AdminRepo;
  empresas: readonly Empresa[];
  vistaInicial?: VistaWhatsappAdmin;
  empresaClaveInicial?: string | null;
  textoCentros: string;
  textoDocs: string;
  textoGastos: string;
  onAccionWhatsapp?: () => void;
  onAbrirConfig?: () => void;
  onClose: () => void;
}) {
  const quien = useQuien();
  const [vista, setVista] = useState<VistaWhatsappAdmin>(vistaInicial);
  const [fechaVe, setFechaVe] = useState(() => fechaEnCaracas(new Date()));
  const [cargando, setCargando] = useState(true);

  const [movs, setMovs] = useState<Movimiento[]>([]);
  const [cats, setCats] = useState<OpcionRef[]>([]);
  const [docs, setDocs] = useState<DocumentoEmpresa[]>([]);
  const [gestiones, setGestiones] = useState<Gestion[]>([]);
  const [envios, setEnvios] = useState<EnvioTesoreria[]>([]);
  const [profesionales, setProfesionales] = useState<Profesional[]>([]);
  const [tasaBcv, setTasaBcv] = useState(TASA_FALLBACK);
  const [seleccionadas, setSeleccionadas] = useState<Set<string> | null>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const [ms, cs, ds, gs, es, ps, t] = await Promise.all([
        repo.listMovimientos().catch(() => [] as Movimiento[]),
        repo.listCategorias().catch(() => [] as OpcionRef[]),
        repo.listDocumentos().catch(() => [] as DocumentoEmpresa[]),
        repo.listGestiones().catch(() => [] as Gestion[]),
        repo.listEnvios().catch(() => [] as EnvioTesoreria[]),
        repo.listProfesionales().catch(() => [] as Profesional[]),
        cargarTasaBcv().catch(() => ({ tasa: TASA_FALLBACK })),
      ]);
      setMovs(ms);
      setCats(cs);
      setDocs(ds);
      setGestiones(gs);
      setEnvios(es);
      setProfesionales(ps);
      setTasaBcv(t.tasa);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudieron cargar los datos del reporte.', 'error');
    } finally {
      setCargando(false);
    }
  }, [repo]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const empActivas = useMemo(() => empresas.filter((e) => e.activa), [empresas]);
  const actividadEmp = useMemo(
    () => actividadPorEmpresaAdmin({ fechaVe, empresas, movimientos: movs, documentos: docs, gestiones, envios }),
    [fechaVe, empresas, movs, docs, gestiones, envios],
  );
  const actPorClave = useMemo(() => new Map(actividadEmp.map((a) => [a.clave, a.totalActividad])), [actividadEmp]);

  useEffect(() => {
    if (cargando) return;
    if (empresaClaveInicial && empActivas.some((e) => e.clave === empresaClaveInicial)) {
      setSeleccionadas(new Set([empresaClaveInicial]));
      return;
    }
    const conAct = actividadEmp.filter((a) => a.totalActividad > 0).map((a) => a.clave);
    setSeleccionadas(new Set(conAct.length > 0 ? conAct : empActivas.map((e) => e.clave)));
  }, [cargando, fechaVe, empresaClaveInicial, actividadEmp, empActivas]);

  const setActivo = seleccionadas ?? new Set<string>();

  const resultadoDiario = useMemo(
    () => armarReporteDiarioAdmin({
      fechaVe,
      empresas,
      empresasSeleccionadas: setActivo,
      movimientos: movs,
      categorias: cats,
      documentos: docs,
      gestiones,
      envios,
      profesionales,
      tasaBcv,
      resolverActor: quien,
    }),
    [fechaVe, empresas, setActivo, movs, cats, docs, gestiones, envios, profesionales, tasaBcv, quien],
  );

  const textoFinal = useMemo(() => {
    if (vista === 'centros') return textoCentros;
    if (vista === 'docs') return textoDocs;
    if (vista === 'gastos') return textoGastos;
    return resultadoDiario.texto;
  }, [vista, textoCentros, textoDocs, textoGastos, resultadoDiario.texto]);

  const toggleEmp = (clave: string) => {
    setSeleccionadas((prev) => {
      const next = new Set(prev ?? []);
      if (next.has(clave)) next.delete(clave);
      else next.add(clave);
      return next;
    });
  };

  const controles = vista === 'diario' ? (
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
          <button type="button" className="btn btn-xs btn-ghost" onClick={() => setSeleccionadas(new Set(empActivas.map((e) => e.clave)))}>Todas</button>
          <button type="button" className="btn btn-xs btn-ghost" onClick={() => setSeleccionadas(new Set())}>Ninguna</button>
        </div>
      </div>
      <div className="wsp-empresas-grid">
        {empActivas.map((emp) => {
          const checked = setActivo.has(emp.clave);
          const act = actPorClave.get(emp.clave) ?? 0;
          return (
            <label key={emp.id} className={`wsp-emp-chip ${checked ? 'checked' : ''}`}>
              <input type="checkbox" checked={checked} onChange={() => toggleEmp(emp.clave)} />
              <span>{emp.nombre}</span>
              <span className="muted" style={{ fontSize: '.72rem' }}>({act} hoy)</span>
            </label>
          );
        })}
      </div>
    </>
  ) : null;

  const sugerencia = vista === 'diario' && !cargando && !resultadoDiario.hayActividadHoy && setActivo.size > 0 ? (
    <>
      <span>💡 Es normal que no todos los días se actualicen documentos o gastos. Puedes enviar el estado general de Centros o Documentos:</span>
      <div style={{ display: 'flex', gap: '.35rem', flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-xs btn-ghost" onClick={() => setVista('centros')}>
          Ver 🏢 Centros y Fases
        </button>
        <button type="button" className="btn btn-xs btn-ghost" onClick={() => setVista('docs')}>
          Ver 📁 Documentos
        </button>
      </div>
    </>
  ) : null;

  return (
    <WhatsappReporteEjecutivoModal
      titulo={
        vista === 'centros'
          ? 'Administración · Centros de Acopio y Fases'
          : vista === 'docs'
          ? 'Administración · Documentos y Vencimientos'
          : vista === 'gastos'
          ? 'Administración · Gastos y Movimientos'
          : 'Administración · Reporte del día'
      }
      subtitulo="Selecciona el reporte o cambia de pestaña para desplazarte entre los mensajes WhatsApp del módulo."
      icono={vista === 'centros' ? '🏢' : vista === 'docs' ? '📁' : vista === 'gastos' ? '📌' : '📲'}
      texto={textoFinal}
      cargando={vista === 'diario' && cargando}
      opciones={OPCIONES_ADMIN}
      opcionActiva={vista}
      onCambiarOpcion={(id) => setVista(id as VistaWhatsappAdmin)}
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
