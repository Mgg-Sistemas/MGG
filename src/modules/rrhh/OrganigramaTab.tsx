/* ============================================================
   RRHH · Organigrama de Departamentos
   Generado desde la nómina activa (con Jesús Lozada como Director
   General), editable, con historial de quién y cuándo lo modificó,
   vista previa, y descarga en Imagen (PNG) y PDF.
   ============================================================ */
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
  estructuraComparacionDepartamento,
  hijosDe,
  moverNodoOrden,
  nombreCompletoPersonal,
  resumirCambioOrganigrama,
  rutaJerarquiaNodo,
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
  generarDataUrlImagenOrganigrama,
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
  const [focoNodoId, setFocoNodoId] = useState<string | null>(null);
  const [mostrarEquipos, setMostrarEquipos] = useState(true);
  const [modoComparar, setModoComparar] = useState(false);
  const [compararIds, setCompararIds] = useState<string[]>([]);

  // Modales
  const [nodoEditando, setNodoEditando] = useState<NodoOrganigrama | null>(null);
  const [esNuevoNodo, setEsNuevoNodo] = useState(false);
  const [verHistorial, setVerHistorial] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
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

  const handleVistaPrevia = () =>
    capturarParaExportar(async (el) => {
      const url = await generarDataUrlImagenOrganigrama(el);
      setPreviewUrl(url);
    }, 'preview');

  const handleDescargarPng = () =>
    capturarParaExportar((el) => exportarOrganigramaImagen(el, `${baseArchivo}.png`), 'png');

  const handleDescargarPdf = () =>
    capturarParaExportar((el) => exportarOrganigramaPdf(el, `${baseArchivo}.pdf`), 'pdf');

  const raices = useMemo(() => (data ? hijosDe(data.nodos, null) : []), [data]);
  const totalAreas = data?.nodos.length ?? 0;
  const totalColaboradores = useMemo(() => (data ? contarIntegrantesOrganigrama(data.nodos) : 0), [data]);

  const rutaFoco = useMemo(
    () => (data ? rutaJerarquiaNodo(data.nodos, focoNodoId) : rutaJerarquiaNodo([], null)),
    [data, focoNodoId],
  );

  const nodosComparables = useMemo(() => {
    if (!data) return [];
    return data.nodos
      .filter((n) => n.parentId !== null)
      .sort((a, b) => a.orden - b.orden || a.departamento.localeCompare(b.departamento, 'es-VE'));
  }, [data]);

  const comparaciones = useMemo(() => {
    if (!data || !modoComparar) return [];
    return compararIds
      .map((id) => estructuraComparacionDepartamento(data.nodos, id))
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [data, modoComparar, compararIds]);

  useEffect(() => {
    if (!focoNodoId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !nodoEditando && !verHistorial && !previewUrl) {
        setFocoNodoId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [focoNodoId, nodoEditando, verHistorial, previewUrl]);

  const toggleCompararModo = () => {
    setModoComparar((prev) => {
      const next = !prev;
      if (next && compararIds.length === 0 && nodosComparables.length >= 2) {
        setCompararIds([nodosComparables[0].id, nodosComparables[1].id]);
      } else if (next && compararIds.length === 0 && nodosComparables.length === 1) {
        setCompararIds([nodosComparables[0].id]);
      }
      return next;
    });
  };

  const toggleNodoComparacion = (id: string) => {
    setCompararIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 3) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  const toggleFocoNodo = (id: string) => {
    setFocoNodoId((prev) => (prev === id ? null : id));
  };

  if (cargando || !data) {
    return (
      <div className="card" style={{ padding: '1.5rem' }}>
        <p className="muted">Cargando organigrama de departamentos desde la nómina…</p>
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

            <button type="button" className="btn btn-sm btn-ghost" onClick={() => void handleVistaPrevia()} disabled={exportando !== null}>
              {exportando === 'preview' ? '⏳ Generando…' : '👁 Vista previa'}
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
            <button
              type="button"
              className={`btn btn-sm ${modoComparar ? 'btn-primary' : 'btn-ghost'}`}
              onClick={toggleCompararModo}
              disabled={nodosComparables.length === 0}
              title="Comparar estructura jerárquica y nómina de departamentos lado a lado"
            >
              ⚖️ Comparar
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

        {/* Controles de interacción, equipos y zoom */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.6rem', flexWrap: 'wrap', fontSize: '.82rem' }}>
          <span className="muted">
            {estilo === 'jerarquico'
              ? 'Vista macro → micro · Haz clic en cualquier departamento para resaltar su ruta jerárquica y atenuar el resto.'
              : 'Vista escalar · Haz clic en un área para resaltar su cadena de mando y sub-áreas.'}
          </span>
          <div style={{ display: 'flex', gap: '.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => setMostrarEquipos((v) => !v)}
              title="Mostrar u ocultar listas de integrantes dentro de las tarjetas"
            >
              {mostrarEquipos ? '👥 Ocultar equipos' : '👥 Ver equipos'}
            </button>
            <span className="muted" style={{ marginLeft: '.2rem' }}>Zoom:</span>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setZoom((z) => Math.max(0.55, +(z - 0.1).toFixed(2)))}>−</button>
            <span className="mono" style={{ minWidth: '44px', textAlign: 'center' }}>{Math.round(zoom * 100)}%</span>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setZoom((z) => Math.min(1.4, +(z + 0.1).toFixed(2)))}>+</button>
            {zoom !== 1 && (
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setZoom(1)}>100%</button>
            )}
          </div>
        </div>

        {/* Barra de ruta jerárquica activa al hacer clic en un departamento */}
        {rutaFoco.activo && rutaFoco.nodoSeleccionado && (
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '.65rem',
              flexWrap: 'wrap',
              padding: '.6rem .85rem',
              borderRadius: '10px',
              background: 'rgba(245, 158, 11, 0.12)',
              border: '1px solid rgba(245, 158, 11, 0.45)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '.4rem', flexWrap: 'wrap', fontSize: '.84rem' }}>
              <span style={{ fontWeight: 700, color: '#fbbf24' }}>🎯 Ruta jerárquica:</span>
              {rutaFoco.breadcrumb.map((b, idx) => (
                <span key={b.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '.35rem' }}>
                  {idx > 0 && <span className="muted">›</span>}
                  <button
                    type="button"
                    onClick={() => setFocoNodoId(b.id)}
                    style={{
                      background: b.id === rutaFoco.nodoSeleccionado?.id ? 'rgba(245, 158, 11, 0.28)' : 'rgba(148, 163, 184, 0.14)',
                      color: b.id === rutaFoco.nodoSeleccionado?.id ? '#fde68a' : '#e2e8f0',
                      border: `1px solid ${b.id === rutaFoco.nodoSeleccionado?.id ? 'rgba(245, 158, 11, 0.65)' : 'rgba(148, 163, 184, 0.25)'}`,
                      borderRadius: '999px',
                      padding: '.15rem .55rem',
                      fontSize: '.78rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {b.departamento}
                  </button>
                </span>
              ))}
              {rutaFoco.descendientesIds.size > 0 && (
                <span className="muted" style={{ fontSize: '.78rem', marginLeft: '.25rem' }}>
                  (+{rutaFoco.descendientesIds.size} sub-área{rutaFoco.descendientesIds.size === 1 ? '' : 's'})
                </span>
              )}
            </div>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setFocoNodoId(null)}>
              ✕ Mostrar todo
            </button>
          </div>
        )}
      </div>

      {/* Panel de comparación de estructuras departamentales */}
      {modoComparar && (
        <div className="card" style={{ padding: '1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '.85rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.75rem', flexWrap: 'wrap' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>
                ⚖️ Comparador de Estructura por Departamento
              </h3>
              <div className="muted" style={{ fontSize: '.82rem', marginTop: '.15rem' }}>
                Selecciona hasta 3 departamentos o áreas para comparar su cadena de mando, liderazgo, sub-áreas y nómina.
              </div>
            </div>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setModoComparar(false)}>
              ✕ Cerrar comparador
            </button>
          </div>

          <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap' }}>
            {nodosComparables.map((n) => {
              const activo = compararIds.includes(n.id);
              const pal = PALETA_NODOS[n.color] ?? PALETA_NODOS.blue;
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => toggleNodoComparacion(n.id)}
                  style={{
                    padding: '.28rem .65rem',
                    borderRadius: '999px',
                    fontSize: '.78rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    border: `1px solid ${activo ? pal.border : 'var(--border)'}`,
                    background: activo ? pal.badgeBg : 'rgba(148, 163, 184, 0.08)',
                    color: activo ? pal.text : '#cbd5e1',
                  }}
                >
                  {activo ? '✓ ' : ''}{n.departamento}
                </button>
              );
            })}
          </div>

          {comparaciones.length === 0 ? (
            <div className="muted" style={{ fontSize: '.85rem' }}>
              Elige al menos un departamento arriba para ver su estructura comparativa.
            </div>
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                gap: '.85rem',
              }}
            >
              {comparaciones.map((comp) => {
                const pal = PALETA_NODOS[comp.nodo.color] ?? PALETA_NODOS.blue;
                return (
                  <div
                    key={comp.nodo.id}
                    style={{
                      background: '#0f172a',
                      border: `1.5px solid ${pal.border}`,
                      borderRadius: '10px',
                      overflow: 'hidden',
                      display: 'flex',
                      flexDirection: 'column',
                    }}
                  >
                    <div style={{ padding: '.65rem .85rem', background: pal.headerBg, borderBottom: `1px solid ${pal.border}` }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.4rem' }}>
                        <span style={{ fontSize: '.68rem', fontWeight: 700, textTransform: 'uppercase', color: pal.text }}>
                          {LABEL_NIVEL[comp.nodo.nivel]}
                        </span>
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          style={{ padding: '.15rem .45rem', fontSize: '.72rem' }}
                          onClick={() => setFocoNodoId(comp.nodo.id)}
                        >
                          🎯 Enfocar
                        </button>
                      </div>
                      <div style={{ fontWeight: 800, fontSize: '1rem', color: '#f8fafc', marginTop: '.15rem' }}>
                        {comp.nodo.departamento}
                      </div>
                      <div style={{ fontSize: '.72rem', color: '#cbd5e1', marginTop: '.2rem' }}>
                        Ruta: {comp.ruta.map((r) => r.departamento).join(' › ')}
                      </div>
                    </div>

                    <div style={{ padding: '.75rem .85rem', display: 'flex', flexDirection: 'column', gap: '.65rem', fontSize: '.82rem' }}>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '.4rem', textAlign: 'center' }}>
                        <div style={{ background: 'rgba(148,163,184,0.08)', borderRadius: '8px', padding: '.4rem .3rem' }}>
                          <div style={{ fontWeight: 800, fontSize: '1.05rem', color: '#f8fafc' }}>{comp.totalColaboradores}</div>
                          <div className="muted" style={{ fontSize: '.7rem' }}>Colaboradores</div>
                        </div>
                        <div style={{ background: 'rgba(148,163,184,0.08)', borderRadius: '8px', padding: '.4rem .3rem' }}>
                          <div style={{ fontWeight: 800, fontSize: '1.05rem', color: '#f8fafc' }}>{comp.nivelesProfundidad}</div>
                          <div className="muted" style={{ fontSize: '.7rem' }}>Niveles</div>
                        </div>
                        <div style={{ background: 'rgba(148,163,184,0.08)', borderRadius: '8px', padding: '.4rem .3rem' }}>
                          <div style={{ fontWeight: 800, fontSize: '1.05rem', color: '#f8fafc' }}>{comp.subareas.length}</div>
                          <div className="muted" style={{ fontSize: '.7rem' }}>Sub-áreas</div>
                        </div>
                      </div>

                      <div>
                        <div className="muted" style={{ fontSize: '.7rem', textTransform: 'uppercase' }}>Liderazgo principal</div>
                        <div style={{ fontWeight: 700, color: '#f8fafc' }}>{comp.nodo.responsable}</div>
                        <div style={{ fontSize: '.75rem', color: '#94a3b8' }}>{comp.nodo.tituloCargo}</div>
                      </div>

                      <div>
                        <div className="muted" style={{ fontSize: '.7rem', textTransform: 'uppercase', marginBottom: '.25rem' }}>
                          Jerarquía interna ({comp.totalNodos} {comp.totalNodos === 1 ? 'nodo' : 'nodos'})
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '.25rem' }}>
                          <div style={{ fontSize: '.76rem', fontWeight: 700, color: pal.text }}>
                            • {comp.nodo.departamento} ({comp.nodo.integrantes.length + (comp.nodo.responsable !== 'POR ASIGNAR' ? 1 : 0)} pers.)
                          </div>
                          {comp.subareas.map((s) => (
                            <div
                              key={s.nodo.id}
                              style={{
                                paddingLeft: `${s.profundidad * 12}px`,
                                fontSize: '.75rem',
                                color: '#cbd5e1',
                              }}
                            >
                              ↳ <strong>{s.nodo.departamento}</strong> · {s.nodo.responsable} ({s.totalPersonas} pers.)
                            </div>
                          ))}
                        </div>
                      </div>

                      {comp.cargosResumen.length > 0 && (
                        <div>
                          <div className="muted" style={{ fontSize: '.7rem', textTransform: 'uppercase', marginBottom: '.25rem' }}>
                            Cargos en nómina
                          </div>
                          <div style={{ display: 'flex', gap: '.3rem', flexWrap: 'wrap' }}>
                            {comp.cargosResumen.map((c) => (
                              <span
                                key={c.cargo}
                                style={{
                                  fontSize: '.72rem',
                                  padding: '.15rem .45rem',
                                  borderRadius: '6px',
                                  background: 'rgba(148, 163, 184, 0.12)',
                                  color: '#e2e8f0',
                                }}
                              >
                                {c.cargo} <strong>×{c.cantidad}</strong>
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Contenedor del lienzo (fluido sin desbordamiento horizontal excesivo) */}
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
            width: zoom < 1 ? `${(100 / zoom).toFixed(2)}%` : '100%',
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
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: '1rem', width: '100%' }}>
              {raices.map((raiz) => (
                <RamaJerarquica
                  key={raiz.id}
                  nodo={raiz}
                  todos={data.nodos}
                  modoEdicion={modoEdicion}
                  mostrarEquipos={mostrarEquipos}
                  focoNodoId={focoNodoId}
                  cadenaFocoIds={rutaFoco.activo ? rutaFoco.cadenaIds : null}
                  onToggleFoco={toggleFocoNodo}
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
                  mostrarEquipos={mostrarEquipos}
                  focoNodoId={focoNodoId}
                  cadenaFocoIds={rutaFoco.activo ? rutaFoco.cadenaIds : null}
                  onToggleFoco={toggleFocoNodo}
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

      {/* Modal: Vista previa antes de descargar */}
      {previewUrl && (
        <Modal
          title={`👁 Vista previa · Organigrama de Departamentos (${empresa})`}
          size="xl"
          onClose={() => setPreviewUrl(null)}
          footer={
            <>
              <a href={previewUrl} download={`${baseArchivo}.png`} className="btn btn-sm btn-primary" style={{ textDecoration: 'none' }}>
                ⬇ Descargar Imagen (PNG)
              </a>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => { setPreviewUrl(null); void handleDescargarPdf(); }}>
                📄 Descargar / Imprimir PDF
              </button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setPreviewUrl(null)}>Cerrar</button>
            </>
          }
        >
          <div style={{ background: '#070b14', textAlign: 'center', padding: '.75rem', borderRadius: '8px', border: '1px solid var(--border)' }}>
            <img
              src={previewUrl}
              alt={`Vista previa organigrama ${empresa}`}
              style={{ maxWidth: '100%', height: 'auto', borderRadius: '6px' }}
            />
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

type FocoEstado = 'normal' | 'seleccionado' | 'en_ruta' | 'atenuado';

function calcularFocoEstado(
  nodoId: string,
  focoNodoId: string | null,
  cadenaFocoIds: Set<string> | null,
): FocoEstado {
  if (!focoNodoId || !cadenaFocoIds) return 'normal';
  if (nodoId === focoNodoId) return 'seleccionado';
  if (cadenaFocoIds.has(nodoId)) return 'en_ruta';
  return 'atenuado';
}

interface TarjetaProps {
  nodo: NodoOrganigrama;
  modoEdicion: boolean;
  esPrimero: boolean;
  esUltimo: boolean;
  anchoMinimo?: number;
  anchoCompleto?: boolean;
  mostrarEquipos: boolean;
  focoEstado: FocoEstado;
  cantidadSubareas?: number;
  onToggleFoco: (id: string) => void;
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
  anchoCompleto = false,
  mostrarEquipos,
  focoEstado,
  cantidadSubareas = 0,
  onToggleFoco,
  onEditar,
  onAgregarHijo,
  onMover,
  onEliminar,
}: TarjetaProps) {
  const [equipoOverride, setEquipoOverride] = useState<boolean | null>(null);
  const pal = PALETA_NODOS[nodo.color] ?? PALETA_NODOS.blue;
  const esRaiz = nodo.parentId === null;

  const verIntegrantes =
    equipoOverride !== null
      ? equipoOverride
      : mostrarEquipos || focoEstado === 'seleccionado' || focoEstado === 'en_ruta';

  const boxShadowPorEstado =
    focoEstado === 'seleccionado'
      ? '0 0 0 2px #f59e0b, 0 12px 28px rgba(245, 158, 11, 0.28)'
      : focoEstado === 'en_ruta'
        ? '0 0 0 1.5px rgba(245, 158, 11, 0.55), 0 6px 18px rgba(0, 0, 0, 0.35)'
        : esRaiz
          ? '0 8px 24px rgba(245, 158, 11, 0.14)'
          : '0 4px 14px rgba(0, 0, 0, 0.28)';

  const boxStyle: CSSProperties = {
    minWidth: anchoCompleto ? 0 : `${anchoMinimo}px`,
    width: anchoCompleto ? '100%' : undefined,
    maxWidth: anchoCompleto ? '100%' : esRaiz ? '380px' : '320px',
    background: '#111827',
    border: `1.5px solid ${focoEstado === 'seleccionado' ? '#f59e0b' : pal.border}`,
    borderRadius: '10px',
    overflow: 'hidden',
    boxShadow: boxShadowPorEstado,
    textAlign: 'left',
    cursor: 'pointer',
    opacity: focoEstado === 'atenuado' ? 0.2 : 1,
    filter: focoEstado === 'atenuado' ? 'grayscale(0.55)' : 'none',
    transform: focoEstado === 'atenuado' ? 'scale(0.985)' : 'none',
    transition: 'opacity .22s ease, filter .22s ease, transform .2s ease, box-shadow .2s ease',
  };

  return (
    <div
      style={boxStyle}
      onClick={() => onToggleFoco(nodo.id)}
      title={
        focoEstado === 'seleccionado'
          ? 'Clic para mostrar todo el organigrama'
          : 'Clic para resaltar la ruta jerárquica de este departamento'
      }
    >
      <div style={{ padding: '.55rem .75rem', background: pal.headerBg, borderBottom: `1px solid ${pal.border}` }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.4rem' }}>
          <span style={{ fontSize: '.68rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.06em', color: pal.text }}>
            {LABEL_NIVEL[nodo.nivel]}
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '.3rem' }}>
            {cantidadSubareas > 0 && (
              <span
                style={{
                  fontSize: '.66rem',
                  padding: '.1rem .38rem',
                  borderRadius: '999px',
                  background: 'rgba(148, 163, 184, 0.16)',
                  color: '#e2e8f0',
                  fontWeight: 600,
                }}
              >
                {cantidadSubareas} sub
              </span>
            )}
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
        </div>
        <div style={{ fontWeight: 800, fontSize: esRaiz ? '1rem' : '.92rem', color: '#f8fafc', marginTop: '.15rem', lineHeight: 1.2 }}>
          {nodo.departamento}
        </div>
      </div>

      <div style={{ padding: '.6rem .75rem', display: 'flex', flexDirection: 'column', gap: '.4rem' }}>
        <div style={{ paddingBottom: nodo.integrantes.length > 0 ? '.35rem' : 0, borderBottom: nodo.integrantes.length > 0 ? '1px solid rgba(148,163,184,0.16)' : 'none' }}>
          <div style={{ fontSize: '.7rem', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '.04em' }}>
            {nodo.tituloCargo}
          </div>
          <div style={{ fontWeight: 700, fontSize: '.88rem', color: '#f8fafc', marginTop: '.08rem' }}>
            {nodo.responsable}
          </div>
        </div>

        {nodo.integrantes.length > 0 && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setEquipoOverride((prev) => (prev === null ? !verIntegrantes : !prev));
              }}
              style={{
                background: 'transparent',
                border: 'none',
                padding: 0,
                color: '#94a3b8',
                fontSize: '.73rem',
                fontWeight: 600,
                textAlign: 'left',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '.3rem',
              }}
            >
              <span>{verIntegrantes ? '▾' : '▸'}</span>
              <span>Equipo en nómina ({nodo.integrantes.length})</span>
            </button>

            {verIntegrantes && (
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
          </>
        )}

        {nodo.nota && (
          <div style={{ fontSize: '.72rem', color: '#94a3b8', fontStyle: 'italic' }}>{nodo.nota}</div>
        )}

        {modoEdicion && (
          <div
            style={{ display: 'flex', gap: '.25rem', flexWrap: 'wrap', paddingTop: '.35rem', borderTop: '1px dashed rgba(148,163,184,0.22)' }}
            onClick={(e) => e.stopPropagation()}
          >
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

/* ───────── Vista Jerárquica Macro → Micro (fluida sin scroll horizontal excesivo) ───────── */

interface RamaProps {
  nodo: NodoOrganigrama;
  todos: NodoOrganigrama[];
  modoEdicion: boolean;
  mostrarEquipos: boolean;
  focoNodoId: string | null;
  cadenaFocoIds: Set<string> | null;
  esPrimero?: boolean;
  esUltimo?: boolean;
  onToggleFoco: (id: string) => void;
  onEditar: (n: NodoOrganigrama) => void;
  onAgregarHijo: (parentId: string) => void;
  onMover: (id: string, dir: -1 | 1) => void;
  onEliminar: (n: NodoOrganigrama) => void;
}

function RamaJerarquica({
  nodo,
  todos,
  modoEdicion,
  mostrarEquipos,
  focoNodoId,
  cadenaFocoIds,
  esPrimero = true,
  esUltimo = true,
  onToggleFoco,
  onEditar,
  onAgregarHijo,
  onMover,
  onEliminar,
}: RamaProps) {
  const hijos = hijosDe(todos, nodo.id);
  const focoEstado = calcularFocoEstado(nodo.id, focoNodoId, cadenaFocoIds);
  const esNivelMacro = nodo.nivel === 'direccion' || nodo.nivel === 'gerencia';
  const colorLinea = focoEstado === 'atenuado' ? 'rgba(148, 163, 184, 0.16)' : 'rgba(148, 163, 184, 0.4)';

  if (esNivelMacro) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: '100%' }}>
        <TarjetaNodo
          nodo={nodo}
          modoEdicion={modoEdicion}
          esPrimero={esPrimero}
          esUltimo={esUltimo}
          anchoMinimo={270}
          mostrarEquipos={mostrarEquipos}
          focoEstado={focoEstado}
          cantidadSubareas={hijos.length}
          onToggleFoco={onToggleFoco}
          onEditar={onEditar}
          onAgregarHijo={onAgregarHijo}
          onMover={onMover}
          onEliminar={onEliminar}
        />

        {hijos.length > 0 && (
          <>
            <div style={{ width: '2px', height: '20px', background: colorLinea }} />
            <div
              style={{
                width: '100%',
                borderTop: `2px solid ${colorLinea}`,
                paddingTop: '1rem',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(295px, 1fr))',
                gap: '1rem',
                alignItems: 'start',
              }}
            >
              {hijos.map((hijo, idx) => (
                <div key={hijo.id} style={{ display: 'flex', flexDirection: 'column', width: '100%' }}>
                  <RamaJerarquica
                    nodo={hijo}
                    todos={todos}
                    modoEdicion={modoEdicion}
                    mostrarEquipos={mostrarEquipos}
                    focoNodoId={focoNodoId}
                    cadenaFocoIds={cadenaFocoIds}
                    esPrimero={idx === 0}
                    esUltimo={idx === hijos.length - 1}
                    onToggleFoco={onToggleFoco}
                    onEditar={onEditar}
                    onAgregarHijo={onAgregarHijo}
                    onMover={onMover}
                    onEliminar={onEliminar}
                  />
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    );
  }

  // Si hay muchos departamentos hijos (>5), agrupar en filas de 5 para que
  // el organigrama no se estire miles de píxeles a lo ancho y quepa bien en
  // pantalla, vista previa, imagen y PDF.
  const filas: NodoOrganigrama[][] = [];
  const porFila = 5;
  for (let i = 0; i < hijos.length; i += porFila) {
    filas.push(hijos.slice(i, i + porFila));
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', width: '100%' }}>
      <TarjetaNodo
        nodo={nodo}
        modoEdicion={modoEdicion}
        esPrimero={esPrimero}
        esUltimo={esUltimo}
        anchoCompleto
        mostrarEquipos={mostrarEquipos}
        focoEstado={focoEstado}
        cantidadSubareas={hijos.length}
        onToggleFoco={onToggleFoco}
        onEditar={onEditar}
        onAgregarHijo={onAgregarHijo}
        onMover={onMover}
        onEliminar={onEliminar}
      />

      {hijos.length > 0 && (
        <div
          style={{
            marginLeft: '14px',
            paddingLeft: '14px',
            borderLeft: `2px solid ${colorLinea}`,
            marginTop: '.55rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '.55rem',
          }}
        >
          {hijos.map((hijo, idx) => (
            <RamaJerarquica
              key={hijo.id}
              nodo={hijo}
              todos={todos}
              modoEdicion={modoEdicion}
              mostrarEquipos={mostrarEquipos}
              focoNodoId={focoNodoId}
              cadenaFocoIds={cadenaFocoIds}
              esPrimero={idx === 0}
              esUltimo={idx === hijos.length - 1}
              onToggleFoco={onToggleFoco}
              onEditar={onEditar}
              onAgregarHijo={onAgregarHijo}
              onMover={onMover}
              onEliminar={onEliminar}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/* ───────── Vista Escalar (estilo cascada / sangría) ───────── */

function RamaEscalar({
  nodo,
  todos,
  profundidad,
  modoEdicion,
  mostrarEquipos,
  focoNodoId,
  cadenaFocoIds,
  esPrimero = true,
  esUltimo = true,
  onToggleFoco,
  onEditar,
  onAgregarHijo,
  onMover,
  onEliminar,
}: RamaProps & { profundidad: number }) {
  const hijos = hijosDe(todos, nodo.id);
  const focoEstado = calcularFocoEstado(nodo.id, focoNodoId, cadenaFocoIds);
  const colorLinea = focoEstado === 'atenuado' ? 'rgba(148, 163, 184, 0.16)' : 'rgba(148, 163, 184, 0.45)';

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
            mostrarEquipos={mostrarEquipos}
            focoEstado={focoEstado}
            cantidadSubareas={hijos.length}
            onToggleFoco={onToggleFoco}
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
          mostrarEquipos={mostrarEquipos}
          focoNodoId={focoNodoId}
          cadenaFocoIds={cadenaFocoIds}
          esPrimero={idx === 0}
          esUltimo={idx === hijos.length - 1}
          onToggleFoco={onToggleFoco}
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
