import { useMemo, useState } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { SearchMultiSelect } from '@/shared/ui/SearchMultiSelect';
import { toast } from '@/shared/ui/Toast';
import { fmtDuracion, type SesionRow } from '@/modules/usuarios/actividadUsuarios';
import {
  eventosPorModulo,
  eventosPorUsuario,
  moduloDe,
  type AuditoriaEvento,
} from './auditoria.repository';
import {
  descargarAuditoriaDinamicaPdf,
  type PresentacionReporteAuditoria,
} from './auditoriaPdf';
import { EMPRESA_NOMBRE, EMPRESA_RIF } from '@/shared/lib/empresa';
import {
  COLUMNAS_DEFECTO_POR_MODO,
  COLUMNAS_POR_MODO,
  MODOS_REPORTE_AUDITORIA,
  construirFilasReporteAuditoria,
  construirTarjetasUsuariosAuditoria,
  exportarAuditoriaCsv,
  exportarAuditoriaExcel,
  filtrarEventosAuditoria,
  filtrarSesionesAuditoria,
  resumirAcciones,
  type AccionAuditoria,
  type ModoReporteAuditoria,
} from './auditoriaReporte';

interface Props {
  eventos: AuditoriaEvento[];
  sesiones: SesionRow[];
  rangoLabel: string;
  usuariosIniciales?: string[];
  modulosIniciales?: string[];
  accionesIniciales?: AccionAuditoria[];
  textoInicial?: string;
  onClose: () => void;
}

const MAX_PREVIEW_FILAS = 300;

export function ReporteDinamicoAuditoriaModal({
  eventos,
  sesiones,
  rangoLabel,
  usuariosIniciales = [],
  modulosIniciales = [],
  accionesIniciales = [],
  textoInicial = '',
  onClose,
}: Props) {
  const [modo, setModo] = useState<ModoReporteAuditoria>('detallado');
  const [presentacion, setPresentacion] = useState<PresentacionReporteAuditoria>('combinado');
  const [orientacion, setOrientacion] = useState<'landscape' | 'portrait'>('landscape');
  const [incluirResumen, setIncluirResumen] = useState(true);
  const [usuariosSel, setUsuariosSel] = useState<string[]>(usuariosIniciales);
  const [modulosSel, setModulosSel] = useState<string[]>(modulosIniciales);
  const [accionesSel, setAccionesSel] = useState<AccionAuditoria[]>(accionesIniciales);
  const [tablasSel, setTablasSel] = useState<string[]>([]);
  const [texto, setTexto] = useState(textoInicial);
  const [columnasPorModo, setColumnasPorModo] = useState<Record<ModoReporteAuditoria, string[]>>(() => ({
    ...COLUMNAS_DEFECTO_POR_MODO,
  }));
  const [exportando, setExportando] = useState(false);

  const { opcionesUsuarios, labelPorUsuario, usuarioPorLabel } = useMemo(() => {
    const todos = new Map<string, string>();
    for (const s of sesiones) {
      const lbl = s.email ? `${s.nombre || s.email} (${s.email})` : (s.nombre || 'Usuario');
      todos.set(s.user_id, lbl);
    }
    for (const e of eventos) {
      const k = e.user_id ?? '—sistema—';
      if (!todos.has(k)) {
        const nom = e.nombre || e.email || 'Sistema';
        todos.set(k, e.email && e.nombre ? `${nom} (${e.email})` : nom);
      }
    }
    const hayOtroFiltro = modulosSel.length > 0 || tablasSel.length > 0 || accionesSel.length > 0 || texto.trim().length > 0;
    const disponibles = new Map<string, string>();
    if (!hayOtroFiltro) {
      for (const [k, lbl] of todos.entries()) disponibles.set(k, lbl);
    } else {
      const evs = filtrarEventosAuditoria(eventos, {
        modulos: modulosSel,
        tablas: tablasSel,
        acciones: accionesSel,
        texto,
      });
      for (const e of evs) {
        const k = e.user_id ?? '—sistema—';
        if (todos.has(k)) disponibles.set(k, todos.get(k)!);
      }
      for (const k of usuariosSel) {
        if (todos.has(k)) disponibles.set(k, todos.get(k)!);
      }
    }
    const rev = new Map<string, string>();
    for (const [k, lbl] of todos.entries()) rev.set(lbl, k);
    return {
      opcionesUsuarios: Array.from(disponibles.values()).sort((a, b) => a.localeCompare(b, 'es')),
      labelPorUsuario: todos,
      usuarioPorLabel: rev,
    };
  }, [eventos, sesiones, modulosSel, tablasSel, accionesSel, texto, usuariosSel]);

  const opcionesModulos = useMemo<string[]>(() => {
    const evs = filtrarEventosAuditoria(eventos, {
      usuarios: usuariosSel,
      tablas: tablasSel,
      acciones: accionesSel,
      texto,
    });
    const set = new Set<string>(modulosSel);
    for (const e of evs) set.add(moduloDe(e.tabla).modulo);
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [eventos, usuariosSel, tablasSel, accionesSel, texto, modulosSel]);

  const opcionesTablas = useMemo<string[]>(() => {
    const evs = filtrarEventosAuditoria(eventos, {
      usuarios: usuariosSel,
      modulos: modulosSel,
      acciones: accionesSel,
      texto,
    });
    const set = new Set<string>(tablasSel);
    for (const e of evs) set.add(e.tabla);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [eventos, usuariosSel, modulosSel, accionesSel, texto, tablasSel]);

  const eventosFiltrados = useMemo(
    () =>
      filtrarEventosAuditoria(eventos, {
        usuarios: usuariosSel,
        modulos: modulosSel,
        acciones: accionesSel,
        tablas: tablasSel,
        texto,
      }),
    [eventos, usuariosSel, modulosSel, accionesSel, tablasSel, texto],
  );

  const sesionesFiltradas = useMemo(
    () => filtrarSesionesAuditoria(sesiones, usuariosSel),
    [sesiones, usuariosSel],
  );

  const resumen = useMemo(() => resumirAcciones(eventosFiltrados), [eventosFiltrados]);
  const topUsuariosBarra = useMemo(
    () => eventosPorUsuario(eventosFiltrados).slice(0, 5).map((u) => ({ label: u.nombre, valor: u.eventos })),
    [eventosFiltrados],
  );
  const topModulosBarra = useMemo(
    () => eventosPorModulo(eventosFiltrados).slice(0, 5).map((m) => ({ label: m.modulo, valor: m.eventos })),
    [eventosFiltrados],
  );
  const tiempoFiltradoMin = useMemo(
    () => sesionesFiltradas.reduce((a, s) => a + s.duracionMin, 0),
    [sesionesFiltradas],
  );

  const columnasDisponibles = COLUMNAS_POR_MODO[modo];
  const columnasActivasKeys = columnasPorModo[modo];
  const columnasVisibles = useMemo(() => {
    const set = new Set(columnasActivasKeys);
    const list = columnasDisponibles.filter((c) => set.has(c.key));
    return list.length ? list : columnasDisponibles;
  }, [columnasDisponibles, columnasActivasKeys]);

  const filas = useMemo(
    () => construirFilasReporteAuditoria(modo, eventosFiltrados, sesionesFiltradas),
    [modo, eventosFiltrados, sesionesFiltradas],
  );

  const filtrosResumen = useMemo(() => {
    const partes: string[] = [];
    if (usuariosSel.length) {
      const nombres = usuariosSel.map((id) => labelPorUsuario.get(id) ?? id);
      partes.push(`Usuarios: ${nombres.join(', ')}`);
    } else {
      partes.push('Todos los usuarios');
    }
    if (modulosSel.length) partes.push(`Módulos: ${modulosSel.join(', ')}`);
    if (accionesSel.length) {
      const mapAcc: Record<AccionAuditoria, string> = { insert: 'Creó', update: 'Editó', delete: 'Eliminó' };
      partes.push(`Acciones: ${accionesSel.map((a) => mapAcc[a]).join(', ')}`);
    }
    if (tablasSel.length) partes.push(`Tablas: ${tablasSel.join(', ')}`);
    if (texto.trim()) partes.push(`Búsqueda: "${texto.trim()}"`);
    return partes.join(' · ');
  }, [usuariosSel, modulosSel, accionesSel, tablasSel, texto, labelPorUsuario]);

  const toggleAccion = (acc: AccionAuditoria) => {
    setAccionesSel((prev) => (prev.includes(acc) ? prev.filter((x) => x !== acc) : [...prev, acc]));
  };

  const toggleColumna = (key: string) => {
    setColumnasPorModo((prev) => {
      const actual = prev[modo];
      if (actual.includes(key)) {
        if (actual.length <= 1) return prev;
        return { ...prev, [modo]: actual.filter((k) => k !== key) };
      }
      return { ...prev, [modo]: [...actual, key] };
    });
  };

  const limpiarFiltros = () => {
    setUsuariosSel([]);
    setModulosSel([]);
    setAccionesSel([]);
    setTablasSel([]);
    setTexto('');
  };

  const modoObj = MODOS_REPORTE_AUDITORIA.find((m) => m.id === modo)!;
  const fechaArchivo = new Date().toISOString().slice(0, 10);
  const nombreBase = `auditoria-${modo}-${fechaArchivo}`;

  const handleExcel = async () => {
    if (!filas.length) { toast('No hay registros para exportar.', 'warning'); return; }
    setExportando(true);
    try {
      await exportarAuditoriaExcel({
        titulo: `AUDITORÍA DEL SISTEMA · ${modoObj.label.toUpperCase()}`,
        subtitulo: `${EMPRESA_NOMBRE} · RIF ${EMPRESA_RIF} · ${rangoLabel}`,
        filtrosResumen,
        columnas: columnasVisibles,
        filas,
        nombreArchivo: `${nombreBase}.xlsx`,
      });
      toast('Excel descargado.', 'success');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo generar el archivo Excel.', 'error');
    } finally {
      setExportando(false);
    }
  };

  const handleCsv = () => {
    if (!filas.length) { toast('No hay registros para exportar.', 'warning'); return; }
    exportarAuditoriaCsv({
      columnas: columnasVisibles,
      filas,
      nombreArchivo: `${nombreBase}.csv`,
    });
    toast('CSV descargado.', 'success');
  };

  const handlePdf = async () => {
    if (!filas.length) { toast('No hay registros para exportar.', 'warning'); return; }
    setExportando(true);
    try {
      await descargarAuditoriaDinamicaPdf({
        titulo: `REPORTE DE AUDITORÍA · ${modoObj.label.toUpperCase()}`,
        rango: rangoLabel,
        filtrosResumen,
        presentacion,
        orientacion,
        incluirResumen,
        kpisTexto: `Registros: ${filas.length}  ·  Acciones: ${resumen.total} (Creó ${resumen.creaciones} / Editó ${resumen.ediciones} / Eliminó ${resumen.eliminaciones})  ·  Usuarios: ${resumen.usuariosDistintos}  ·  ${resumen.usuariosDistintos > 1 ? `Tiempo acumulado (${resumen.usuariosDistintos} usuarios)` : 'Tiempo conectado'}: ${fmtDuracion(tiempoFiltradoMin)}`,
        kpisTarjetas: [
          { label: 'Acciones / Registros', valor: `${resumen.total}`, detalle: `${filas.length} fila(s) en el reporte` },
          { label: 'Distribución', valor: `${resumen.creaciones}C · ${resumen.ediciones}E · ${resumen.eliminaciones}B`, detalle: 'Creó · Editó · Eliminó' },
          { label: 'Usuarios / Módulos', valor: `${resumen.usuariosDistintos} u. · ${resumen.modulosDistintos} m.`, detalle: 'Con actividad filtrada' },
          { label: 'Tiempo conectado', valor: fmtDuracion(tiempoFiltradoMin), detalle: `${sesionesFiltradas.length} sesión(es)` },
        ],
        resumenBarras: [
          { titulo: 'Top Usuarios', items: topUsuariosBarra },
          { titulo: 'Top Módulos', items: topModulosBarra },
        ],
        tarjetasUsuarios: construirTarjetasUsuariosAuditoria(eventosFiltrados, sesionesFiltradas),
        columnas: columnasVisibles,
        filas,
        nombreArchivo: `${nombreBase}.pdf`,
      });
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo generar el PDF.', 'error');
    } finally {
      setExportando(false);
    }
  };

  const previewFilas = filas.slice(0, MAX_PREVIEW_FILAS);

  return (
    <Modal
      title="📊 Reporte dinámico de Auditoría"
      size="xl"
      onClose={onClose}
      footer={
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', flexWrap: 'wrap', gap: '.5rem' }}>
          <span className="muted" style={{ fontSize: '.78rem' }}>
            Mostrando {previewFilas.length} de {filas.length} fila(s) · {resumen.total} acción(es) en el filtro
          </span>
          <div style={{ display: 'flex', gap: '.45rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={exportando}>
              Cerrar
            </button>
            <button type="button" className="btn btn-outline" onClick={handleCsv} disabled={exportando || !filas.length}>
              📄 CSV
            </button>
            <button type="button" className="btn btn-outline" onClick={() => void handleExcel()} disabled={exportando || !filas.length}>
              📊 Excel (.xlsx)
            </button>
            <button type="button" className="btn btn-primary" onClick={() => void handlePdf()} disabled={exportando || !filas.length}>
              🖨 Vista previa PDF
            </button>
          </div>
        </div>
      }
    >
      <div style={{ display: 'grid', gap: '.85rem' }}>
        {/* Modos de agrupación / consulta */}
        <div>
          <div className="aud-periodo-label" style={{ marginBottom: '.35rem' }}>
            Modo de consulta ({rangoLabel})
          </div>
          <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap' }}>
            {MODOS_REPORTE_AUDITORIA.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`btn btn-sm ${modo === m.id ? 'btn-primary' : ''}`}
                aria-pressed={modo === m.id}
                onClick={() => setModo(m.id)}
                title={m.desc}
              >
                {m.label}
              </button>
            ))}
          </div>
          <p className="muted" style={{ fontSize: '.76rem', margin: '.3rem 0 0' }}>{modoObj.desc}</p>
        </div>

        {/* Filtros combinados */}
        <div className="card" style={{ background: 'var(--bg-2)', padding: '.75rem', display: 'grid', gap: '.65rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '.6rem' }}>
            <div className="form-row" style={{ margin: 0 }}>
              <label>Usuarios</label>
              <SearchMultiSelect
                options={opcionesUsuarios}
                selected={usuariosSel.map((id) => labelPorUsuario.get(id) ?? id)}
                onChange={(lbls) => setUsuariosSel(lbls.map((l) => usuarioPorLabel.get(l) ?? l))}
                placeholder="Todos los usuarios…"
              />
            </div>
            <div className="form-row" style={{ margin: 0 }}>
              <label>Módulos</label>
              <SearchMultiSelect
                options={opcionesModulos}
                selected={modulosSel}
                onChange={setModulosSel}
                placeholder="Todos los módulos…"
              />
            </div>
            <div className="form-row" style={{ margin: 0 }}>
              <label>Tablas BD (opcional)</label>
              <SearchMultiSelect
                options={opcionesTablas}
                selected={tablasSel}
                onChange={setTablasSel}
                placeholder="Todas las tablas…"
              />
            </div>
          </div>

          <div style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', gap: '.35rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <span className="aud-periodo-label">Acciones:</span>
              {([
                ['insert', '🟢 Creó'],
                ['update', '🟡 Editó'],
                ['delete', '🔴 Eliminó'],
              ] as const).map(([acc, lbl]) => {
                const activo = accionesSel.includes(acc);
                return (
                  <button
                    key={acc}
                    type="button"
                    className={`btn btn-sm ${activo ? 'btn-primary' : 'btn-ghost'}`}
                    aria-pressed={activo}
                    onClick={() => toggleAccion(acc)}
                  >
                    {lbl}
                  </button>
                );
              })}
            </div>
            <div style={{ display: 'flex', gap: '.4rem', flex: '1 1 240px', maxWidth: 360 }}>
              <input
                type="search"
                className="input"
                placeholder="Buscar referencia, código, proveedor, cambio…"
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                style={{ width: '100%' }}
              />
              {(usuariosSel.length > 0 || modulosSel.length > 0 || accionesSel.length > 0 || tablasSel.length > 0 || texto.trim()) && (
                <button type="button" className="btn btn-sm btn-ghost" onClick={limpiarFiltros}>
                  Limpiar
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Selector de columnas */}
        <div className="card" style={{ background: 'var(--bg-2)', padding: '.75rem', display: 'grid', gap: '.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '.4rem' }}>
            <span className="aud-periodo-label" style={{ margin: 0 }}>
              ☑️ Columnas del reporte ({columnasActivasKeys.length})
            </span>
            <div style={{ display: 'flex', gap: '.3rem' }}>
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={() => setColumnasPorModo((p) => ({ ...p, [modo]: COLUMNAS_DEFECTO_POR_MODO[modo] }))}
              >
                Principales
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={() => setColumnasPorModo((p) => ({ ...p, [modo]: columnasDisponibles.map((c) => c.key) }))}
              >
                Todas
              </button>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '.45rem .85rem', flexWrap: 'wrap' }}>
            {columnasDisponibles.map((c) => {
              const checked = columnasActivasKeys.includes(c.key);
              return (
                <label key={c.key} style={{ display: 'inline-flex', alignItems: 'center', gap: '.28rem', fontSize: '.78rem', cursor: 'pointer' }}>
                  <input type="checkbox" checked={checked} onChange={() => toggleColumna(c.key)} />
                  <span>{c.label}</span>
                </label>
              );
            })}
          </div>
        </div>

        {/* Presentación, orientación y resumen (estándar Tesorería / Maquinaria) */}
        <div className="card" style={{ background: 'var(--bg-2)', padding: '.75rem', display: 'flex', flexDirection: 'column', gap: '.6rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '.6rem', borderBottom: '1px solid var(--border)', paddingBottom: '.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '.45rem', flexWrap: 'wrap' }}>
              <span className="aud-periodo-label" style={{ margin: 0, fontSize: '.8rem' }}>🎨 Presentación:</span>
              {([
                ['combinado', '🧩 Ambos'],
                ['fichas', '🗂️ Tarjetas'],
                ['tabla', '📊 Tabla'],
              ] as const).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  className={`btn btn-xs ${presentacion === k ? 'btn-primary' : 'btn-ghost'}`}
                  style={{ borderRadius: '999px', padding: '.25rem .75rem' }}
                  aria-pressed={presentacion === k}
                  onClick={() => setPresentacion(k)}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '.45rem', flexWrap: 'wrap' }}>
              <span className="aud-periodo-label" style={{ margin: 0, fontSize: '.8rem' }}>📐 Orientación:</span>
              <button
                type="button"
                className={`btn btn-xs ${orientacion === 'landscape' ? 'btn-primary' : 'btn-ghost'}`}
                style={{ borderRadius: '999px', padding: '.25rem .75rem' }}
                onClick={() => setOrientacion('landscape')}
              >
                Horizontal
              </button>
              <button
                type="button"
                className={`btn btn-xs ${orientacion === 'portrait' ? 'btn-primary' : 'btn-ghost'}`}
                style={{ borderRadius: '999px', padding: '.25rem .75rem' }}
                onClick={() => setOrientacion('portrait')}
              >
                Vertical
              </button>
            </div>
          </div>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '.4rem', cursor: 'pointer', fontSize: '.8rem' }}>
            <input type="checkbox" checked={incluirResumen} onChange={(e) => setIncluirResumen(e.target.checked)} />
            <span><strong>Incluir resumen visual (KPIs y gráficos)</strong> en el reporte</span>
          </label>
        </div>

        {/* Resumen visual inicial con membrete */}
        <div className="card" style={{ background: 'var(--bg-2)', borderTop: '3px solid var(--primary)', padding: '.75rem', display: 'grid', gap: '.65rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '.4rem' }}>
            <div>
              <strong style={{ fontSize: '.86rem' }}>{EMPRESA_NOMBRE}</strong>{' '}
              <span className="muted mono" style={{ fontSize: '.75rem' }}>· RIF {EMPRESA_RIF}</span>
            </div>
            <span className="muted" style={{ fontSize: '.75rem' }}>
              {modoObj.label} · {rangoLabel}
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '.5rem' }}>
            <div className="card" style={{ padding: '.5rem .65rem', background: 'var(--surface)' }}>
              <div className="muted" style={{ fontSize: '.7rem', textTransform: 'uppercase' }}>Acciones</div>
              <strong style={{ fontSize: '1.05rem' }}>{resumen.total}</strong>
              <div className="muted" style={{ fontSize: '.72rem' }}>Creó {resumen.creaciones} · Editó {resumen.ediciones} · Elim. {resumen.eliminaciones}</div>
            </div>
            <div className="card" style={{ padding: '.5rem .65rem', background: 'var(--surface)' }}>
              <div className="muted" style={{ fontSize: '.7rem', textTransform: 'uppercase' }}>Usuarios / Módulos</div>
              <strong style={{ fontSize: '1.05rem' }}>{resumen.usuariosDistintos} u. · {resumen.modulosDistintos} m.</strong>
              <div className="muted" style={{ fontSize: '.72rem' }}>{filas.length} fila(s) en detalle</div>
            </div>
            <div className="card" style={{ padding: '.5rem .65rem', background: 'var(--surface)' }}>
              <div className="muted" style={{ fontSize: '.7rem', textTransform: 'uppercase' }}>Tiempo conectado</div>
              <strong style={{ fontSize: '1.05rem' }}>{fmtDuracion(tiempoFiltradoMin)}</strong>
              <div className="muted" style={{ fontSize: '.72rem' }}>{sesionesFiltradas.length} sesión(es)</div>
            </div>
          </div>
          {(topUsuariosBarra.length > 0 || topModulosBarra.length > 0) && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '.75rem', fontSize: '.76rem' }}>
              {[
                { titulo: 'Top Usuarios', items: topUsuariosBarra },
                { titulo: 'Top Módulos', items: topModulosBarra },
              ].map((b) => {
                const maxVal = Math.max(1, ...b.items.map((i) => i.valor));
                return (
                  <div key={b.titulo}>
                    <div className="muted" style={{ fontWeight: 700, marginBottom: '.25rem', textTransform: 'uppercase', fontSize: '.7rem' }}>{b.titulo}</div>
                    <div style={{ display: 'grid', gap: '.22rem' }}>
                      {b.items.map((it) => (
                        <div key={it.label} style={{ display: 'grid', gridTemplateColumns: 'minmax(90px, 1fr) 90px 36px', gap: '.4rem', alignItems: 'center' }}>
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.label}</span>
                          <div style={{ height: 6, borderRadius: 4, background: 'var(--bg-1)', overflow: 'hidden' }}>
                            <div style={{ width: `${Math.round((it.valor / maxVal) * 100)}%`, height: '100%', background: 'var(--primary)' }} />
                          </div>
                          <strong style={{ textAlign: 'right' }}>{it.valor}</strong>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {modo !== 'detallado' && resumen.total > 0 && (
            <div>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setModo('detallado')}>
                📋 Ver qué hizo cada usuario y hora ({resumen.total})
              </button>
            </div>
          )}
        </div>

        {/* Vista previa: Tarjetas resumen por usuario (en 'fichas' o 'combinado') */}
        {(presentacion === 'fichas' || presentacion === 'combinado') && (() => {
          const tarjetas = construirTarjetasUsuariosAuditoria(eventosFiltrados, sesionesFiltradas);
          return (
            <div style={{ display: 'grid', gap: '.45rem' }}>
              <div className="aud-periodo-label">
                🗂 Resumen por usuario ({tarjetas.length})
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '.6rem', maxHeight: presentacion === 'fichas' ? '360px' : '240px', overflowY: 'auto' }}>
                {tarjetas.length === 0 ? (
                  <div className="card muted" style={{ margin: 0, textAlign: 'center', padding: '1rem' }}>
                    Ningún usuario coincide con los filtros actuales.
                  </div>
                ) : (
                  tarjetas.map((t) => (
                    <div key={t.userKey} className="card" style={{ margin: 0, padding: '.75rem .9rem', borderLeft: '3px solid var(--primary)', background: 'var(--surface)', fontSize: '.78rem', display: 'grid', gap: '.4rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.5rem' }}>
                        <div>
                          <strong style={{ fontSize: '.86rem' }}>{t.usuario}</strong>
                          {t.correo && <div className="muted" style={{ fontSize: '.72rem' }}>{t.correo}</div>}
                        </div>
                        <span className="badge">{t.acciones} acc.</span>
                      </div>
                      <div style={{ display: 'flex', gap: '.35rem', flexWrap: 'wrap' }}>
                        <span className="badge success">Creó: {t.creaciones}</span>
                        <span className="badge warning">Editó: {t.ediciones}</span>
                        <span className="badge danger">Eliminó: {t.eliminaciones}</span>
                        <span className="badge">{t.sesiones} ses. · {t.tiempo}</span>
                      </div>
                      {t.modulosDetalle.length > 0 ? (
                        <div style={{ display: 'grid', gap: '.3rem', marginTop: '.15rem' }}>
                          {t.modulosDetalle.slice(0, 8).map((m) => {
                            const maxMod = t.modulosDetalle[0]?.total || 1;
                            const pct = Math.max(8, Math.round((m.total / maxMod) * 100));
                            return (
                              <div key={m.modulo} style={{ display: 'grid', gridTemplateColumns: 'minmax(110px, 1.2fr) 2fr auto', alignItems: 'center', gap: '.5rem', fontSize: '.74rem' }}>
                                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={m.modulo}>
                                  {m.icono} {m.modulo}
                                </span>
                                <div style={{ height: '9px', borderRadius: '999px', background: 'rgba(148,163,184,0.16)', overflow: 'hidden', border: '1px solid rgba(148,163,184,0.2)' }}>
                                  <div style={{ width: `${pct}%`, height: '100%', borderRadius: '999px', background: 'linear-gradient(90deg, #f59e0b, #fde047)' }} />
                                </div>
                                <span className="mono" style={{ fontWeight: 700, minWidth: '24px', textAlign: 'right' }}>{m.total}</span>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="muted" style={{ fontSize: '.74rem' }}>Sin acciones registradas en módulos.</div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })()}

        {/* Vista previa: Tabla (en 'tabla' o 'combinado') */}
        {(presentacion === 'tabla' || presentacion === 'combinado') && (
        <div className="table-wrap" style={{ maxHeight: '320px', overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 'var(--r-md)' }}>
          <table className="table" style={{ fontSize: '.8rem', width: '100%' }}>
            <thead style={{ position: 'sticky', top: 0, background: 'var(--surface-2)', zIndex: 1 }}>
              <tr>
                {columnasVisibles.map((c) => (
                  <th key={c.key} style={c.align ? { textAlign: c.align } : undefined}>{c.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {previewFilas.length === 0 ? (
                <tr>
                  <td colSpan={columnasVisibles.length} className="muted" style={{ textAlign: 'center', padding: '1rem' }}>
                    Ningún registro coincide con los filtros actuales.
                  </td>
                </tr>
              ) : (
                previewFilas.map((f, idx) => (
                  <tr key={idx}>
                    {columnasVisibles.map((c) => (
                      <td key={c.key} style={c.align ? { textAlign: c.align } : undefined}>
                        {String(f[c.key] ?? '—')}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        )}
      </div>
    </Modal>
  );
}
