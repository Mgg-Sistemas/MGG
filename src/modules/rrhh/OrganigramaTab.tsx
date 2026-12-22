/* ============================================================
   RRHH · Organigrama de Departamentos
   Generado desde la nómina activa (con Jesús Lozada como Director
   General), editable, con historial de quién y cuándo lo modificó,
   vista previa, y descarga en Imagen (PNG) y PDF.
   ============================================================ */
import { CargaModulo } from '@/shared/ui/CargaModulo';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { Personal } from '@/shared/lib/types';
import { toast } from '@/shared/ui/Toast';
import { Modal } from '@/shared/ui/Modal';
import { listDepartamentos } from './catalogos';
import { listPersonal } from './personal.repository';
import {
  construirOrganigramaDesdeNomina,
  contarIntegrantesOrganigrama,
  eliminarNodoYSubarbol,
  esDescendiente,
  hijosDe,
  moverNodoOrden,
  nombreCompletoPersonal,
  resumirCambioOrganigrama,
  sincronizarOrganigramaConNomina,
  type ColorNodoOrganigrama,
  type EstiloOrganigrama,
  type IntegranteOrganigrama,
  type NivelOrganigrama,
  type NodoOrganigrama,
  type OrganigramaData,
} from './organigrama';
import { cargarOrganigrama, guardarOrganigrama } from './organigrama.repository';
import {
  exportarOrganigramaImagen,
  exportarOrganigramaPdf,
} from './organigramaExport';

interface Props {
  empresa: string;
  empresaNombre: string;
  canWrite: boolean;
  actor: string;
  actorName: string | null;
}

const PALETA_NODOS: Record<ColorNodoOrganigrama, { border: string; headerBg: string; badgeBg: string; text: string }> = {
  amber: {
    border: 'rgba(245, 158, 11, 0.72)',
    headerBg: 'linear-gradient(135deg, rgba(245, 158, 11, 0.28), rgba(217, 119, 6, 0.16))',
    badgeBg: 'rgba(245, 158, 11, 0.2)',
    text: '#fbbf24',
  },
  blue: {
    border: 'rgba(59, 130, 246, 0.55)',
    headerBg: 'linear-gradient(135deg, rgba(59, 130, 246, 0.24), rgba(37, 99, 235, 0.12))',
    badgeBg: 'rgba(59, 130, 246, 0.18)',
    text: '#60a5fa',
  },
  emerald: {
    border: 'rgba(16, 185, 129, 0.55)',
    headerBg: 'linear-gradient(135deg, rgba(16, 185, 129, 0.24), rgba(5, 150, 105, 0.12))',
    badgeBg: 'rgba(16, 185, 129, 0.18)',
    text: '#34d399',
  },
  purple: {
    border: 'rgba(168, 85, 247, 0.55)',
    headerBg: 'linear-gradient(135deg, rgba(168, 85, 247, 0.24), rgba(147, 51, 234, 0.12))',
    badgeBg: 'rgba(168, 85, 247, 0.18)',
    text: '#c084fc',
  },
  rose: {
    border: 'rgba(244, 63, 94, 0.55)',
    headerBg: 'linear-gradient(135deg, rgba(244, 63, 94, 0.24), rgba(225, 29, 72, 0.12))',
    badgeBg: 'rgba(244, 63, 94, 0.18)',
    text: '#fb7185',
  },
  slate: {
    border: 'rgba(148, 163, 184, 0.45)',
    headerBg: 'linear-gradient(135deg, rgba(148, 163, 184, 0.2), rgba(100, 116, 139, 0.1))',
    badgeBg: 'rgba(148, 163, 184, 0.18)',
    text: '#cbd5e1',
  },
};

const LABEL_NIVEL: Record<NivelOrganigrama, string> = {
  direccion: 'Dirección General',
  gerencia: 'Gerencia / División',
  departamento: 'Departamento',
  subarea: 'Sub-área / Equipo',
};

function formatearFechaHora(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('es-VE', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function OrganigramaTab({ empresa, empresaNombre, canWrite, actor, actorName }: Props) {
  const [data, setData] = useState<OrganigramaData | null>(null);
  const [personalActivo, setPersonalActivo] = useState<Personal[]>([]);
  const [departamentos, setDepartamentos] = useState<string[]>([]);
  const [cargando, setCargando] = useState(true);
  const [estilo, setEstilo] = useState<EstiloOrganigrama>('jerarquico');
  const [modoEdicion, setModoEdicion] = useState(false);
  const [sinGuardar, setSinGuardar] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [exportando, setExportando] = useState<'png' | 'pdf' | 'preview' | null>(null);
  const [zoom, setZoom] = useState(1);
  const [notaCambio, setNotaCambio] = useState('');

  // Modales
  const [nodoEditando, setNodoEditando] = useState<NodoOrganigrama | null>(null);
  const [esNuevoNodo, setEsNuevoNodo] = useState(false);
  const [verHistorial, setVerHistorial] = useState(false);
  const [verVistaPrevia, setVerVistaPrevia] = useState(false);
  const [confirmacion, setConfirmacion] = useState<{
    titulo: string;
    mensaje: string;
    labelConfirmar: string;
    peligro?: boolean;
    onConfirm: () => void;
  } | null>(null);

  const lienzoRef = useRef<HTMLDivElement | null>(null);

  const cargarTodo = useCallback(async () => {
    setCargando(true);
    try {
      const [guardado, listaPersonal, listaDeptos] = await Promise.all([
        cargarOrganigrama(empresa),
        listPersonal(true, empresa).catch(() => [] as Personal[]),
        listDepartamentos().catch(() => [] as string[]),
      ]);
      setPersonalActivo(listaPersonal);
      setDepartamentos(listaDeptos);
      if (guardado) {
        setData(guardado);
        setEstilo(guardado.estiloPreferido || 'jerarquico');
      } else {
        const auto = construirOrganigramaDesdeNomina(empresa, listaPersonal, listaDeptos);
        setData(auto);
        setEstilo(auto.estiloPreferido);
      }
      setSinGuardar(false);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo cargar el organigrama', 'error');
    } finally {
      setCargando(false);
    }
  }, [empresa]);

  useEffect(() => {
    void cargarTodo();
  }, [cargarTodo]);

  const actualizarData = (updater: (prev: OrganigramaData) => OrganigramaData) => {
    setData((prev) => (prev ? updater(prev) : prev));
    setSinGuardar(true);
  };

  const cambiarEstilo = (nuevo: EstiloOrganigrama) => {
    setEstilo(nuevo);
    setData((prev) => (prev ? { ...prev, estiloPreferido: nuevo } : prev));
    if (modoEdicion) setSinGuardar(true);
  };

  const handleSincronizarNomina = () => {
    if (!data) return;
    const { data: synced, agregados } = sincronizarOrganigramaConNomina(data, personalActivo, departamentos);
    setData(synced);
    if (agregados > 0) {
      setSinGuardar(true);
      toast(`Se incorporaron ${agregados} elemento(s) nuevo(s) desde la nómina activa.`, 'success');
    } else {
      toast('El organigrama ya incluye a todo el personal activo de la nómina.', 'info');
    }
  };

  const handleRestablecerDesdeNomina = () => {
    if (!data) return;
    setConfirmacion({
      titulo: '↺ Restablecer desde nómina',
      mensaje: '¿Reconstruir el organigrama desde cero usando la nómina activa (con Jesús Lozada como Director General)? Podrás revisar antes de guardar.',
      labelConfirmar: 'Sí, reconstruir',
      onConfirm: () => {
        const auto = construirOrganigramaDesdeNomina(empresa, personalActivo, departamentos);
        setData({
          ...auto,
          estiloPreferido: estilo,
          historial: data.historial,
          updatedAt: data.updatedAt,
          updatedBy: data.updatedBy,
          updatedByName: data.updatedByName,
        });
        setSinGuardar(true);
        toast('Organigrama reconstruido desde la nómina. Pulsa "Guardar modificación" para confirmar.', 'info');
      },
    });
  };

  const handleGuardar = async () => {
    if (!data) return;
    setGuardando(true);
    try {
      const resumen = resumirCambioOrganigrama(data.nodos, notaCambio);
      const { data: guardado, remotoOk } = await guardarOrganigrama(
        empresa,
        { ...data, estiloPreferido: estilo },
        actor,
        actorName,
        resumen,
      );
      setData(guardado);
      setSinGuardar(false);
      setNotaCambio('');
      toast(
        remotoOk
          ? 'Organigrama guardado y registrado en el historial.'
          : 'Guardado localmente (no se pudo sincronizar con Supabase).',
        remotoOk ? 'success' : 'info',
      );
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo guardar el organigrama', 'error');
    } finally {
      setGuardando(false);
    }
  };

  const abrirNuevoNodo = (parentId: string | null, nivel: NivelOrganigrama = 'departamento') => {
    if (!data) return;
    const orden = hijosDe(data.nodos, parentId).length;
    setEsNuevoNodo(true);
    setNodoEditando({
      id: `area-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      parentId,
      nivel,
      departamento: '',
      tituloCargo: 'RESPONSABLE DE ÁREA',
      responsable: 'POR ASIGNAR',
      responsablePersonalId: null,
      color: 'blue',
      orden,
      integrantes: [],
      nota: null,
    });
  };

  const abrirEditarNodo = (nodo: NodoOrganigrama) => {
    setEsNuevoNodo(false);
    setNodoEditando({
      ...nodo,
      integrantes: nodo.integrantes.map((i) => ({ ...i })),
    });
  };

  const guardarNodoModal = (nodo: NodoOrganigrama) => {
    if (!nodo.departamento.trim()) {
      toast('Indica el nombre del departamento o área.', 'error');
      return;
    }
    const limpio: NodoOrganigrama = {
      ...nodo,
      departamento: nodo.departamento.trim().toUpperCase(),
      tituloCargo: nodo.tituloCargo.trim().toUpperCase() || 'RESPONSABLE',
      responsable: nodo.responsable.trim().toUpperCase() || 'POR ASIGNAR',
      nota: nodo.nota?.trim() || null,
    };
    actualizarData((prev) => ({
      ...prev,
      nodos: esNuevoNodo
        ? [...prev.nodos, limpio]
        : prev.nodos.map((n) => (n.id === limpio.id ? limpio : n)),
    }));
    setNodoEditando(null);
  };

  const eliminarNodo = (nodo: NodoOrganigrama) => {
    if (nodo.parentId === null) {
      toast('El nodo raíz (Dirección General) no se puede eliminar; puedes editarlo.', 'error');
      return;
    }
    setConfirmacion({
      titulo: '🗑 Eliminar área',
      mensaje: `¿Eliminar "${nodo.departamento}" y sus sub-áreas del organigrama?`,
      labelConfirmar: 'Eliminar',
      peligro: true,
      onConfirm: () => {
        actualizarData((prev) => ({
          ...prev,
          nodos: eliminarNodoYSubarbol(prev.nodos, nodo.id),
        }));
      },
    });
  };

  const capturarParaExportar = async (fn: (el: HTMLElement) => Promise<void>, tipo: 'png' | 'pdf' | 'preview') => {
    if (!lienzoRef.current) return;
    setExportando(tipo);
    const zoomPrevio = zoom;
    try {
      // Capturar siempre al 100% para máxima nitidez sin recortes por transform
      if (zoom !== 1) setZoom(1);
      await new Promise((r) => setTimeout(r, 120));
      await fn(lienzoRef.current);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo exportar el organigrama', 'error');
    } finally {
      if (zoomPrevio !== 1) setZoom(zoomPrevio);
      setExportando(null);
    }
  };

  const fechaArchivo = new Date().toISOString().slice(0, 10);
  const baseArchivo = `Organigrama_${empresa}_${fechaArchivo}`;

  const handleVistaPrevia = () => {
    setVerVistaPrevia(true);
  };

  const handleDescargarPng = () =>
    capturarParaExportar((el) => exportarOrganigramaImagen(el, `${baseArchivo}.png`), 'png');

  const handleDescargarPdf = () =>
    capturarParaExportar((el) => exportarOrganigramaPdf(el, `${baseArchivo}.pdf`), 'pdf');

  const raices = useMemo(() => (data ? hijosDe(data.nodos, null) : []), [data]);
  const totalAreas = data?.nodos.length ?? 0;
  const totalColaboradores = useMemo(() => (data ? contarIntegrantesOrganigrama(data.nodos) : 0), [data]);

  if (cargando || !data) {
    return (
      <div className="card" style={{ padding: '1.5rem' }}>
        <CargaModulo tipo="tabla" etiqueta={"Cargando organigrama de departamentos desde la nómina…"} />
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {/* Barra superior de acciones y estado */}
      <div className="card" style={{ padding: '1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '.85rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem', flexWrap: 'wrap' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '.5rem' }}>
              <span>🏛</span>
              <span>ORGANIGRAMA DE DEPARTAMENTOS · {empresa}</span>
            </h2>
            <div className="muted" style={{ fontSize: '.85rem', marginTop: '.25rem', display: 'flex', gap: '.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <span>{totalAreas} áreas / niveles</span>
              <span>·</span>
              <span>{totalColaboradores} colaboradores en estructura</span>
              <span>·</span>
              {data.updatedAt ? (
                <span style={{ color: '#fbbf24' }}>
                  🕒 Última modificación: <strong>{data.updatedByName || data.updatedBy || 'Sistema'}</strong> · {formatearFechaHora(data.updatedAt)}
                </span>
              ) : (
                <span>Generado automáticamente desde la nómina activa</span>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', gap: '.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
            {/* Selector de estilo (Jerárquico vs Escalar) */}
            <div className="view-toggle" role="group" aria-label="Estilo del organigrama" style={{ margin: 0 }}>
              <button type="button" className={estilo === 'jerarquico' ? 'active' : ''} onClick={() => cambiarEstilo('jerarquico')}>
                🏛 Jerárquico
              </button>
              <button type="button" className={estilo === 'escalar' ? 'active' : ''} onClick={() => cambiarEstilo('escalar')}>
                🪜 Escalar
              </button>
            </div>

            <button type="button" className="btn btn-sm btn-ghost" onClick={handleVistaPrevia} disabled={exportando !== null}>
              👁 Vista previa
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => void handleDescargarPng()} disabled={exportando !== null}>
              {exportando === 'png' ? '⏳ PNG…' : '🖼 Imagen (PNG)'}
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => void handleDescargarPdf()} disabled={exportando !== null}>
              {exportando === 'pdf' ? '⏳ PDF…' : '📄 PDF'}
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setVerHistorial(true)}>
              📜 Registro ({data.historial.length})
            </button>

            {canWrite && (
              <button
                type="button"
                className={`btn btn-sm ${modoEdicion ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setModoEdicion((v) => !v)}
              >
                {modoEdicion ? '✓ Listo' : '✏ Modificar'}
              </button>
            )}
          </div>
        </div>

        {/* Barra de edición y guardado */}
        {(modoEdicion || sinGuardar) && canWrite && (
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '.75rem',
              flexWrap: 'wrap',
              padding: '.75rem .9rem',
              borderRadius: '10px',
              background: sinGuardar ? 'rgba(245, 158, 11, 0.12)' : 'rgba(148, 163, 184, 0.08)',
              border: `1px solid ${sinGuardar ? 'rgba(245, 158, 11, 0.45)' : 'var(--border)'}`,
            }}
          >
            <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => abrirNuevoNodo(raices[0]?.id ?? null, 'departamento')}>
                ➕ Agregar departamento / área
              </button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={handleSincronizarNomina}>
                ↻ Sincronizar nómina
              </button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={handleRestablecerDesdeNomina}>
                ↺ Restablecer desde nómina
              </button>
            </div>

            <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', alignItems: 'center', flex: '1 1 280px', justifyContent: 'flex-end' }}>
              <input
                type="text"
                className="input"
                value={notaCambio}
                onChange={(e) => setNotaCambio(e.target.value)}
                placeholder="Detalle opcional del cambio (para el registro)…"
                style={{ minWidth: '220px', maxWidth: '340px', flex: '1 1 200px', fontSize: '.85rem' }}
              />
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => void handleGuardar()}
                disabled={guardando}
              >
                {guardando ? '⏳ Guardando…' : sinGuardar ? '💾 Guardar modificación*' : '💾 Guardar modificación'}
              </button>
            </div>
          </div>
        )}

        {/* Controles de zoom */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap', fontSize: '.82rem' }}>
          <span className="muted">
            {estilo === 'jerarquico'
              ? 'Vista jerárquica corporativa · Haz clic en Editar para reorganizar áreas, responsables o integrantes.'
              : 'Vista escalar · Estructura descendente por niveles desde Dirección General.'}
          </span>
          <div style={{ display: 'flex', gap: '.35rem', alignItems: 'center' }}>
            <span className="muted">Zoom:</span>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setZoom((z) => Math.max(0.55, +(z - 0.1).toFixed(2)))}>−</button>
            <span className="mono" style={{ minWidth: '44px', textAlign: 'center' }}>{Math.round(zoom * 100)}%</span>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setZoom((z) => Math.min(1.4, +(z + 0.1).toFixed(2)))}>+</button>
            {zoom !== 1 && (
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setZoom(1)}>100%</button>
            )}
          </div>
        </div>
      </div>

      {/* Contenedor scrollable del lienzo */}
      <div
        className="card"
        style={{
          padding: '1rem',
          overflowX: 'auto',
          background: '#0b1220',
          border: '1px solid var(--border)',
        }}
      >
        <div
          ref={lienzoRef}
          style={{
            transform: `scale(${zoom})`,
            transformOrigin: 'top left',
            width: zoom < 1 ? `${(100 / zoom).toFixed(2)}%` : 'max-content',
            minWidth: '100%',
            padding: '1.4rem 1.6rem',
            background: '#0b1220',
            color: '#f8fafc',
            borderRadius: '12px',
          }}
        >
          {/* Encabezado oficial dentro del lienzo exportable */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '1rem',
              flexWrap: 'wrap',
              paddingBottom: '1rem',
              marginBottom: '1.4rem',
              borderBottom: '2px solid rgba(245, 158, 11, 0.55)',
            }}
          >
            <div>
              <div style={{ fontSize: '.75rem', letterSpacing: '.1em', textTransform: 'uppercase', color: '#fbbf24', fontWeight: 700 }}>
                {empresaNombre} ({empresa}) · RECURSOS HUMANOS
              </div>
              <h3 style={{ margin: '.15rem 0 0', fontSize: '1.35rem', fontWeight: 800, letterSpacing: '.02em', color: '#f8fafc' }}>
                ORGANIGRAMA DE DEPARTAMENTOS
              </h3>
            </div>
            <div style={{ textAlign: 'right', fontSize: '.78rem', color: '#94a3b8' }}>
              <div>{totalAreas} áreas · {totalColaboradores} colaboradores</div>
              <div>
                {data.updatedAt
                  ? `Modificado por ${data.updatedByName || data.updatedBy} · ${formatearFechaHora(data.updatedAt)}`
                  : `Generado desde nómina · ${formatearFechaHora(new Date().toISOString())}`}
              </div>
            </div>
          </div>

          {estilo === 'jerarquico' ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0', minWidth: 'max-content' }}>
              {raices.map((raiz) => (
                <RamaJerarquica
                  key={raiz.id}
                  nodo={raiz}
                  todos={data.nodos}
                  modoEdicion={modoEdicion}
                  onEditar={abrirEditarNodo}
                  onAgregarHijo={(pId) => abrirNuevoNodo(pId, 'subarea')}
                  onMover={(id, dir) => actualizarData((prev) => ({ ...prev, nodos: moverNodoOrden(prev.nodos, id, dir) }))}
                  onEliminar={eliminarNodo}
                />
              ))}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '.6rem', maxWidth: '1050px', margin: '0 auto' }}>
              {raices.map((raiz) => (
                <RamaEscalar
                  key={raiz.id}
                  nodo={raiz}
                  todos={data.nodos}
                  profundidad={0}
                  modoEdicion={modoEdicion}
                  onEditar={abrirEditarNodo}
                  onAgregarHijo={(pId) => abrirNuevoNodo(pId, 'subarea')}
                  onMover={(id, dir) => actualizarData((prev) => ({ ...prev, nodos: moverNodoOrden(prev.nodos, id, dir) }))}
                  onEliminar={eliminarNodo}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Modal: Editar / Agregar nodo */}
      {nodoEditando && (
        <EditorNodoModal
          nodo={nodoEditando}
          todos={data.nodos}
          personalActivo={personalActivo}
          departamentos={departamentos}
          esNuevo={esNuevoNodo}
          onClose={() => setNodoEditando(null)}
          onSave={guardarNodoModal}
        />
      )}

      {/* Modal: Registro de modificaciones */}
      {verHistorial && (
        <Modal
          title="📜 Registro de modificaciones del organigrama"
          size="lg"
          onClose={() => setVerHistorial(false)}
          footer={<button type="button" className="btn btn-sm btn-ghost" onClick={() => setVerHistorial(false)}>Cerrar</button>}
        >
          {data.historial.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              Todavía no se han guardado modificaciones manuales. El organigrama actual fue generado automáticamente desde la nómina.
            </p>
          ) : (
            <div className="table-wrap">
              <table className="table" style={{ fontSize: '.88rem' }}>
                <thead>
                  <tr>
                    <th>Fecha y hora</th>
                    <th>Modificado por</th>
                    <th>Detalle</th>
                  </tr>
                </thead>
                <tbody>
                  {data.historial.map((h) => (
                    <tr key={h.id}>
                      <td style={{ whiteSpace: 'nowrap' }}>{formatearFechaHora(h.fecha)}</td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{h.usuario}</div>
                        {h.correo && h.correo !== h.usuario && <div className="muted" style={{ fontSize: '.76rem' }}>{h.correo}</div>}
                      </td>
                      <td>{h.resumen}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Modal>
      )}

      {/* Modal: Vista previa antes de descargar (renderizado directo y nítido) */}
      {verVistaPrevia && (
        <Modal
          title={`👁 Vista previa · Organigrama de Departamentos (${empresa})`}
          size="xl"
          onClose={() => setVerVistaPrevia(false)}
          footer={
            <>
              <button type="button" className="btn btn-sm btn-primary" onClick={() => void handleDescargarPng()} disabled={exportando !== null}>
                {exportando === 'png' ? '⏳ Generando PNG…' : '⬇ Descargar Imagen (PNG)'}
              </button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => void handleDescargarPdf()} disabled={exportando !== null}>
                {exportando === 'pdf' ? '⏳ Generando PDF…' : '📄 Descargar / Imprimir PDF'}
              </button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setVerVistaPrevia(false)}>Cerrar</button>
            </>
          }
        >
          <div style={{ background: '#0b1220', padding: '1rem', borderRadius: '8px', border: '1px solid var(--border)', overflow: 'auto', maxHeight: '72vh' }}>
            <div style={{ minWidth: 'max-content', color: '#f8fafc' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '1rem',
                  flexWrap: 'wrap',
                  paddingBottom: '.85rem',
                  marginBottom: '1.1rem',
                  borderBottom: '2px solid rgba(245, 158, 11, 0.55)',
                }}
              >
                <div>
                  <div style={{ fontSize: '.74rem', letterSpacing: '.1em', textTransform: 'uppercase', color: '#fbbf24', fontWeight: 700 }}>
                    {empresaNombre} ({empresa}) · RECURSOS HUMANOS
                  </div>
                  <h3 style={{ margin: '.15rem 0 0', fontSize: '1.25rem', fontWeight: 800, color: '#f8fafc' }}>
                    ORGANIGRAMA DE DEPARTAMENTOS
                  </h3>
                </div>
                <div style={{ textAlign: 'right', fontSize: '.76rem', color: '#94a3b8' }}>
                  <div>{totalAreas} áreas · {totalColaboradores} colaboradores</div>
                  <div>
                    {data.updatedAt
                      ? `Modificado por ${data.updatedByName || data.updatedBy} · ${formatearFechaHora(data.updatedAt)}`
                      : `Generado desde nómina · ${formatearFechaHora(new Date().toISOString())}`}
                  </div>
                </div>
              </div>

              {estilo === 'jerarquico' ? (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 'max-content' }}>
                  {raices.map((raiz) => (
                    <RamaJerarquica
                      key={raiz.id}
                      nodo={raiz}
                      todos={data.nodos}
                      modoEdicion={false}
                      onEditar={() => {}}
                      onAgregarHijo={() => {}}
                      onMover={() => {}}
                      onEliminar={() => {}}
                    />
                  ))}
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '.6rem', maxWidth: '1050px', margin: '0 auto' }}>
                  {raices.map((raiz) => (
                    <RamaEscalar
                      key={raiz.id}
                      nodo={raiz}
                      todos={data.nodos}
                      profundidad={0}
                      modoEdicion={false}
                      onEditar={() => {}}
                      onAgregarHijo={() => {}}
                      onMover={() => {}}
                      onEliminar={() => {}}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        </Modal>
      )}

      {/* Modal compacto de confirmación (estilo del sistema) */}
      {confirmacion && (
        <Modal
          compact
          title={confirmacion.titulo}
          onClose={() => setConfirmacion(null)}
          footer={
            <>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setConfirmacion(null)}>Cancelar</button>
              <button
                type="button"
                className={`btn btn-sm ${confirmacion.peligro ? 'btn-danger' : 'btn-primary'}`}
                onClick={() => { confirmacion.onConfirm(); setConfirmacion(null); }}
              >
                {confirmacion.labelConfirmar}
              </button>
            </>
          }
        >
          <p style={{ margin: 0, fontSize: '.92rem', lineHeight: 1.45 }}>{confirmacion.mensaje}</p>
        </Modal>
      )}
    </div>
  );
}

/* ───────── Tarjeta de nodo reutilizable ───────── */

interface TarjetaProps {
  nodo: NodoOrganigrama;
  modoEdicion: boolean;
  esPrimero: boolean;
  esUltimo: boolean;
  anchoMinimo?: number;
  onEditar: (n: NodoOrganigrama) => void;
  onAgregarHijo: (parentId: string) => void;
  onMover: (id: string, dir: -1 | 1) => void;
  onEliminar: (n: NodoOrganigrama) => void;
}

function TarjetaNodo({
  nodo,
  modoEdicion,
  esPrimero,
  esUltimo,
  anchoMinimo = 240,
  onEditar,
  onAgregarHijo,
  onMover,
  onEliminar,
}: TarjetaProps) {
  const pal = PALETA_NODOS[nodo.color] ?? PALETA_NODOS.blue;
  const esRaiz = nodo.parentId === null;

  const boxStyle: CSSProperties = {
    minWidth: `${anchoMinimo}px`,
    maxWidth: esRaiz ? '340px' : '270px',
    background: '#111827',
    border: `1.5px solid ${pal.border}`,
    borderRadius: '10px',
    overflow: 'hidden',
    boxShadow: esRaiz ? '0 8px 24px rgba(245, 158, 11, 0.14)' : '0 4px 14px rgba(0, 0, 0, 0.28)',
    textAlign: 'left',
  };

  return (
    <div style={boxStyle}>
      <div style={{ padding: '.55rem .75rem', background: pal.headerBg, borderBottom: `1px solid ${pal.border}` }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.4rem' }}>
          <span style={{ fontSize: '.68rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.06em', color: pal.text }}>
            {LABEL_NIVEL[nodo.nivel]}
          </span>
          <span
            style={{
              fontSize: '.68rem',
              padding: '.1rem .4rem',
              borderRadius: '999px',
              background: pal.badgeBg,
              color: pal.text,
              fontWeight: 600,
            }}
          >
            {nodo.integrantes.length + (nodo.responsable && nodo.responsable !== 'POR ASIGNAR' ? 1 : 0)} pers.
          </span>
        </div>
        <div style={{ fontWeight: 800, fontSize: esRaiz ? '1rem' : '.92rem', color: '#f8fafc', marginTop: '.15rem', lineHeight: 1.2 }}>
          {nodo.departamento}
        </div>
      </div>

      <div style={{ padding: '.6rem .75rem', display: 'flex', flexDirection: 'column', gap: '.4rem' }}>
        <div style={{ paddingBottom: nodo.integrantes.length > 0 ? '.4rem' : 0, borderBottom: nodo.integrantes.length > 0 ? '1px solid rgba(148,163,184,0.16)' : 'none' }}>
          <div style={{ fontSize: '.7rem', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '.04em' }}>
            {nodo.tituloCargo}
          </div>
          <div style={{ fontWeight: 700, fontSize: '.88rem', color: '#f8fafc', marginTop: '.08rem' }}>
            {nodo.responsable}
          </div>
        </div>

        {nodo.integrantes.length > 0 && (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '.28rem' }}>
            {nodo.integrantes.map((i) => (
              <li
                key={i.id}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  padding: '.25rem .4rem',
                  borderRadius: '6px',
                  background: 'rgba(148, 163, 184, 0.07)',
                  fontSize: '.76rem',
                }}
              >
                <span style={{ fontWeight: 600, color: '#e2e8f0', lineHeight: 1.2 }}>{i.nombre}</span>
                <span style={{ fontSize: '.68rem', color: '#94a3b8' }}>{i.cargo}</span>
              </li>
            ))}
          </ul>
        )}

        {nodo.nota && (
          <div style={{ fontSize: '.72rem', color: '#94a3b8', fontStyle: 'italic' }}>{nodo.nota}</div>
        )}

        {modoEdicion && (
          <div style={{ display: 'flex', gap: '.25rem', flexWrap: 'wrap', paddingTop: '.35rem', borderTop: '1px dashed rgba(148,163,184,0.22)' }}>
            <button type="button" className="btn btn-sm btn-ghost" style={{ padding: '.2rem .45rem', fontSize: '.74rem' }} onClick={() => onEditar(nodo)}>
              ✏ Editar
            </button>
            <button type="button" className="btn btn-sm btn-ghost" style={{ padding: '.2rem .45rem', fontSize: '.74rem' }} onClick={() => onAgregarHijo(nodo.id)}>
              ➕ Sub-área
            </button>
            {!esRaiz && !esPrimero && (
              <button type="button" className="btn btn-sm btn-ghost" style={{ padding: '.2rem .4rem', fontSize: '.74rem' }} onClick={() => onMover(nodo.id, -1)} title="Mover antes">
                ◀
              </button>
            )}
            {!esRaiz && !esUltimo && (
              <button type="button" className="btn btn-sm btn-ghost" style={{ padding: '.2rem .4rem', fontSize: '.74rem' }} onClick={() => onMover(nodo.id, 1)} title="Mover después">
                ▶
              </button>
            )}
            {!esRaiz && (
              <button type="button" className="btn btn-sm btn-ghost" style={{ padding: '.2rem .4rem', fontSize: '.74rem', color: '#fb7185' }} onClick={() => onEliminar(nodo)} title="Eliminar área">
                🗑
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ───────── Vista Jerárquica (estilo árbol clásico) ───────── */

interface RamaProps {
  nodo: NodoOrganigrama;
  todos: NodoOrganigrama[];
  modoEdicion: boolean;
  esPrimero?: boolean;
  esUltimo?: boolean;
  onEditar: (n: NodoOrganigrama) => void;
  onAgregarHijo: (parentId: string) => void;
  onMover: (id: string, dir: -1 | 1) => void;
  onEliminar: (n: NodoOrganigrama) => void;
}

function RamaJerarquica({
  nodo,
  todos,
  modoEdicion,
  esPrimero = true,
  esUltimo = true,
  onEditar,
  onAgregarHijo,
  onMover,
  onEliminar,
}: RamaProps) {
  const hijos = hijosDe(todos, nodo.id);
  const colorLinea = 'rgba(148, 163, 184, 0.45)';

  // Si hay muchos departamentos hijos (>5), agrupar en filas de 5 para que
  // el organigrama no se estire miles de píxeles a lo ancho y quepa bien en
  // pantalla, vista previa, imagen y PDF.
  const filas: NodoOrganigrama[][] = [];
  const porFila = 5;
  for (let i = 0; i < hijos.length; i += porFila) {
    filas.push(hijos.slice(i, i + porFila));
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <TarjetaNodo
        nodo={nodo}
        modoEdicion={modoEdicion}
        esPrimero={esPrimero}
        esUltimo={esUltimo}
        onEditar={onEditar}
        onAgregarHijo={onAgregarHijo}
        onMover={onMover}
        onEliminar={onEliminar}
      />

      {filas.map((fila, fIdx) => (
        <div key={fIdx} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          {/* Tallo vertical desde el padre o fila anterior */}
          <div style={{ width: '2px', height: fIdx === 0 ? '22px' : '18px', background: colorLinea }} />

          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'center' }}>
            {fila.map((hijo, idx) => {
              const globalIdx = fIdx * porFila + idx;
              const primeroEnFila = idx === 0;
              const ultimoEnFila = idx === fila.length - 1;
              const unicoEnFila = fila.length === 1;
              return (
                <div
                  key={hijo.id}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    position: 'relative',
                    padding: '0 8px',
                  }}
                >
                  {/* Barra horizontal superior entre hermanos */}
                  {!unicoEnFila && (
                    <div
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: primeroEnFila ? '50%' : 0,
                        right: ultimoEnFila ? '50%' : 0,
                        height: '2px',
                        background: colorLinea,
                      }}
                    />
                  )}
                  {/* Tallo vertical al hijo */}
                  <div style={{ width: '2px', height: '18px', background: colorLinea }} />

                  <RamaJerarquica
                    nodo={hijo}
                    todos={todos}
                    modoEdicion={modoEdicion}
                    esPrimero={globalIdx === 0}
                    esUltimo={globalIdx === hijos.length - 1}
                    onEditar={onEditar}
                    onAgregarHijo={onAgregarHijo}
                    onMover={onMover}
                    onEliminar={onEliminar}
                  />
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ───────── Vista Escalar (estilo cascada / sangría) ───────── */

function RamaEscalar({
  nodo,
  todos,
  profundidad,
  modoEdicion,
  esPrimero = true,
  esUltimo = true,
  onEditar,
  onAgregarHijo,
  onMover,
  onEliminar,
}: RamaProps & { profundidad: number }) {
  const hijos = hijosDe(todos, nodo.id);
  const colorLinea = 'rgba(148, 163, 184, 0.45)';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '.5rem' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start' }}>
        {profundidad > 0 && (
          <div
            style={{
              width: `${profundidad * 34}px`,
              flexShrink: 0,
              display: 'flex',
              justifyContent: 'flex-end',
              paddingTop: '18px',
            }}
          >
            <div
              style={{
                width: '26px',
                height: '22px',
                marginTop: '-22px',
                borderLeft: `2px solid ${colorLinea}`,
                borderBottom: `2px solid ${colorLinea}`,
                borderBottomLeftRadius: '10px',
              }}
            />
          </div>
        )}

        <div style={{ flex: '0 1 460px' }}>
          <TarjetaNodo
            nodo={nodo}
            modoEdicion={modoEdicion}
            esPrimero={esPrimero}
            esUltimo={esUltimo}
            anchoMinimo={300}
            onEditar={onEditar}
            onAgregarHijo={onAgregarHijo}
            onMover={onMover}
            onEliminar={onEliminar}
          />
        </div>
      </div>

      {hijos.map((hijo, idx) => (
        <RamaEscalar
          key={hijo.id}
          nodo={hijo}
          todos={todos}
          profundidad={profundidad + 1}
          modoEdicion={modoEdicion}
          esPrimero={idx === 0}
          esUltimo={idx === hijos.length - 1}
          onEditar={onEditar}
          onAgregarHijo={onAgregarHijo}
          onMover={onMover}
          onEliminar={onEliminar}
        />
      ))}
    </div>
  );
}

/* ───────── Modal editor de nodo ───────── */

interface EditorModalProps {
  nodo: NodoOrganigrama;
  todos: NodoOrganigrama[];
  personalActivo: Personal[];
  departamentos: string[];
  esNuevo: boolean;
  onClose: () => void;
  onSave: (n: NodoOrganigrama) => void;
}

function EditorNodoModal({ nodo, todos, personalActivo, departamentos, esNuevo, onClose, onSave }: EditorModalProps) {
  const [form, setForm] = useState<NodoOrganigrama>(nodo);
  const [personaAgregarId, setPersonaAgregarId] = useState('');
  const [nuevoNombre, setNuevoNombre] = useState('');
  const [nuevoCargo, setNuevoCargo] = useState('');

  const esRaiz = form.parentId === null && !esNuevo;
  const posiblesPadres = useMemo(
    () => todos.filter((n) => n.id !== form.id && !esDescendiente(todos, n.id, form.id)),
    [todos, form.id],
  );

  const elegirResponsableDeNomina = (personalId: string) => {
    const p = personalActivo.find((x) => x.id === personalId);
    if (!p) {
      setForm((prev) => ({ ...prev, responsablePersonalId: null }));
      return;
    }
    setForm((prev) => ({
      ...prev,
      responsablePersonalId: p.id,
      responsable: nombreCompletoPersonal(p).toUpperCase(),
      tituloCargo: p.cargo?.trim().toUpperCase() || prev.tituloCargo,
    }));
  };

  const agregarIntegranteDesdeNomina = () => {
    const p = personalActivo.find((x) => x.id === personaAgregarId);
    if (!p) return;
    const nuevo: IntegranteOrganigrama = {
      id: `int-${p.id}-${Date.now().toString(36).slice(-3)}`,
      personalId: p.id,
      nombre: nombreCompletoPersonal(p).toUpperCase(),
      cargo: p.cargo?.trim().toUpperCase() || 'COLABORADOR',
    };
    setForm((prev) => ({ ...prev, integrantes: [...prev.integrantes, nuevo] }));
    setPersonaAgregarId('');
  };

  const agregarIntegranteManual = () => {
    if (!nuevoNombre.trim()) return;
    const nuevo: IntegranteOrganigrama = {
      id: `int-man-${Date.now().toString(36)}`,
      personalId: null,
      nombre: nuevoNombre.trim().toUpperCase(),
      cargo: nuevoCargo.trim().toUpperCase() || 'COLABORADOR',
    };
    setForm((prev) => ({ ...prev, integrantes: [...prev.integrantes, nuevo] }));
    setNuevoNombre('');
    setNuevoCargo('');
  };

  const quitarIntegrante = (id: string) => {
    setForm((prev) => ({ ...prev, integrantes: prev.integrantes.filter((i) => i.id !== id) }));
  };

  return (
    <Modal
      title={esNuevo ? '➕ Agregar departamento / área' : `✏ Editar · ${form.departamento}`}
      size="lg"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-sm btn-ghost" onClick={onClose}>Cancelar</button>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => onSave(form)}>
            {esNuevo ? 'Agregar área' : 'Aplicar cambios'}
          </button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '.85rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '.75rem' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '.25rem', fontSize: '.84rem' }}>
              <span>Departamento / Área *</span>
              <input
                type="text"
                className="input"
                list="org-deptos-sugeridos"
                value={form.departamento}
                onChange={(e) => setForm((p) => ({ ...p, departamento: e.target.value }))}
                placeholder="Ej. ADMINISTRACIÓN"
              />
              <datalist id="org-deptos-sugeridos">
                {departamentos.map((d) => <option key={d} value={d} />)}
              </datalist>
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: '.25rem', fontSize: '.84rem' }}>
              <span>Nivel</span>
              <select
                className="select"
                value={form.nivel}
                onChange={(e) => setForm((p) => ({ ...p, nivel: e.target.value as NivelOrganigrama }))}
              >
                <option value="direccion">Dirección General</option>
                <option value="gerencia">Gerencia / División</option>
                <option value="departamento">Departamento</option>
                <option value="subarea">Sub-área / Equipo</option>
              </select>
            </label>

            {!esRaiz && (
              <label style={{ display: 'flex', flexDirection: 'column', gap: '.25rem', fontSize: '.84rem' }}>
                <span>Depende de (Superior)</span>
                <select
                  className="select"
                  value={form.parentId ?? ''}
                  onChange={(e) => setForm((p) => ({ ...p, parentId: e.target.value || null }))}
                >
                  {posiblesPadres.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.departamento} ({p.responsable})
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label style={{ display: 'flex', flexDirection: 'column', gap: '.25rem', fontSize: '.84rem' }}>
              <span>Color de tarjeta</span>
              <select
                className="select"
                value={form.color}
                onChange={(e) => setForm((p) => ({ ...p, color: e.target.value as ColorNodoOrganigrama }))}
              >
                <option value="amber">Ámbar / Dorado (Dirección)</option>
                <option value="blue">Azul</option>
                <option value="emerald">Verde Esmeralda</option>
                <option value="purple">Morado</option>
                <option value="rose">Rojo / Coral</option>
                <option value="slate">Gris Pizarra</option>
              </select>
            </label>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '.75rem' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '.25rem', fontSize: '.84rem' }}>
              <span>Seleccionar responsable de nómina (opcional)</span>
              <select
                className="select"
                value={form.responsablePersonalId ?? ''}
                onChange={(e) => elegirResponsableDeNomina(e.target.value)}
              >
                <option value="">— Escribir manualmente —</option>
                {personalActivo.map((p) => (
                  <option key={p.id} value={p.id}>
                    {nombreCompletoPersonal(p)} · {p.cargo || 'Sin cargo'}
                  </option>
                ))}
              </select>
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: '.25rem', fontSize: '.84rem' }}>
              <span>Nombre del responsable</span>
              <input
                type="text"
                className="input"
                value={form.responsable}
                onChange={(e) => setForm((p) => ({ ...p, responsable: e.target.value, responsablePersonalId: null }))}
                placeholder="Ej. JESÚS LOZADA"
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: '.25rem', fontSize: '.84rem' }}>
              <span>Cargo del responsable</span>
              <input
                type="text"
                className="input"
                value={form.tituloCargo}
                onChange={(e) => setForm((p) => ({ ...p, tituloCargo: e.target.value }))}
                placeholder="Ej. DIRECTOR GENERAL"
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: '.25rem', fontSize: '.84rem' }}>
              <span>Nota breve (opcional)</span>
              <input
                type="text"
                className="input"
                value={form.nota ?? ''}
                onChange={(e) => setForm((p) => ({ ...p, nota: e.target.value }))}
                placeholder="Ej. Turno administrativo / Operaciones"
              />
            </label>
          </div>

          {/* Integrantes del área */}
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: '.75rem', display: 'flex', flexDirection: 'column', gap: '.55rem' }}>
            <strong style={{ fontSize: '.88rem' }}>Colaboradores / Puestos del área ({form.integrantes.length})</strong>

            <div style={{ display: 'flex', gap: '.45rem', flexWrap: 'wrap' }}>
              <select
                className="select"
                value={personaAgregarId}
                onChange={(e) => setPersonaAgregarId(e.target.value)}
                style={{ flex: '1 1 240px', fontSize: '.84rem' }}
              >
                <option value="">+ Agregar desde nómina activa…</option>
                {personalActivo.map((p) => (
                  <option key={p.id} value={p.id}>
                    {nombreCompletoPersonal(p)} ({p.cargo || 'Sin cargo'})
                  </option>
                ))}
              </select>
              <button type="button" className="btn btn-sm btn-ghost" onClick={agregarIntegranteDesdeNomina} disabled={!personaAgregarId}>
                ➕ Añadir de nómina
              </button>
            </div>

            <div style={{ display: 'flex', gap: '.45rem', flexWrap: 'wrap' }}>
              <input
                type="text"
                className="input"
                value={nuevoNombre}
                onChange={(e) => setNuevoNombre(e.target.value)}
                placeholder="Nombre manual…"
                style={{ flex: '1 1 180px', fontSize: '.84rem' }}
              />
              <input
                type="text"
                className="input"
                value={nuevoCargo}
                onChange={(e) => setNuevoCargo(e.target.value)}
                placeholder="Cargo…"
                style={{ flex: '1 1 160px', fontSize: '.84rem' }}
              />
              <button type="button" className="btn btn-sm btn-ghost" onClick={agregarIntegranteManual} disabled={!nuevoNombre.trim()}>
                ➕ Añadir manual
              </button>
            </div>

            {form.integrantes.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '.3rem', maxHeight: '180px', overflowY: 'auto' }}>
                {form.integrantes.map((i) => (
                  <div
                    key={i.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '.5rem',
                      padding: '.35rem .55rem',
                      borderRadius: '6px',
                      background: 'rgba(148,163,184,0.08)',
                      fontSize: '.82rem',
                    }}
                  >
                    <div>
                      <strong>{i.nombre}</strong> <span className="muted">· {i.cargo}</span>
                    </div>
                    <button type="button" className="btn btn-sm btn-ghost" style={{ color: '#fb7185', padding: '.1rem .4rem' }} onClick={() => quitarIntegrante(i.id)}>
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
    </Modal>
  );
}
