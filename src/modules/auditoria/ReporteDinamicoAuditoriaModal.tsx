import { useMemo, useState } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { SearchMultiSelect } from '@/shared/ui/SearchMultiSelect';
import { toast } from '@/shared/ui/Toast';
import { fmtDuracion, type SesionRow } from '@/modules/usuarios/actividadUsuarios';
import { moduloDe, type AuditoriaEvento } from './auditoria.repository';
import { descargarAuditoriaDinamicaPdf } from './auditoriaPdf';
import {
  COLUMNAS_DEFECTO_POR_MODO,
  COLUMNAS_POR_MODO,
  MODOS_REPORTE_AUDITORIA,
  construirFilasReporteAuditoria,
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
    const map = new Map<string, string>();
    for (const s of sesiones) {
      const lbl = s.email ? `${s.nombre || s.email} (${s.email})` : (s.nombre || 'Usuario');
      map.set(s.user_id, lbl);
    }
    for (const e of eventos) {
      const k = e.user_id ?? '—sistema—';
      if (!map.has(k)) {
        const nom = e.nombre || e.email || 'Sistema';
        map.set(k, e.email && e.nombre ? `${nom} (${e.email})` : nom);
      }
    }
    const rev = new Map<string, string>();
    for (const [k, lbl] of map.entries()) rev.set(lbl, k);
    return {
      opcionesUsuarios: Array.from(map.values()).sort((a, b) => a.localeCompare(b, 'es')),
      labelPorUsuario: map,
      usuarioPorLabel: rev,
    };
  }, [eventos, sesiones]);

  const opcionesModulos = useMemo<string[]>(() => {
    const set = new Set<string>();
    for (const e of eventos) set.add(moduloDe(e.tabla).modulo);
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [eventos]);

  const opcionesTablas = useMemo<string[]>(() => {
    const set = new Set<string>();
    for (const e of eventos) set.add(e.tabla);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [eventos]);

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
        subtitulo: `GOLDEN TOUCH 1127 C.A. · ${rangoLabel}`,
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
        kpisTexto: `Registros: ${filas.length}  ·  Acciones: ${resumen.total} (Creó ${resumen.creaciones} / Editó ${resumen.ediciones} / Eliminó ${resumen.eliminaciones})  ·  Usuarios: ${resumen.usuariosDistintos}  ·  ${resumen.usuariosDistintos > 1 ? `Tiempo acumulado (${resumen.usuariosDistintos} usuarios)` : 'Tiempo conectado'}: ${fmtDuracion(tiempoFiltradoMin)}`,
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
      compact
      style={{ width: 'min(1080px, 95vw)', maxWidth: 'min(1080px, 95vw)' }}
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
        <div>
          <div className="aud-periodo-label" style={{ marginBottom: '.3rem' }}>Columnas del reporte</div>
          <div style={{ display: 'flex', gap: '.45rem', flexWrap: 'wrap' }}>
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

        {/* Resumen rápido */}
        <div style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', fontSize: '.8rem' }}>
          <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <span className="badge">{resumen.total} acciones</span>
            <span className="badge success">Creó: {resumen.creaciones}</span>
            <span className="badge warning">Editó: {resumen.ediciones}</span>
            <span className="badge danger">Eliminó: {resumen.eliminaciones}</span>
            <span className="badge">{resumen.usuariosDistintos} usuario(s)</span>
            <span className="badge">{resumen.modulosDistintos} módulo(s)</span>
            <span className="badge">{resumen.usuariosDistintos > 1 ? `Tiempo acumulado (${resumen.usuariosDistintos} u.):` : 'Tiempo conectado:'} {fmtDuracion(tiempoFiltradoMin)}</span>
          </div>
          {modo !== 'detallado' && resumen.total > 0 && (
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setModo('detallado')}>
              📋 Ver qué hizo cada usuario y hora ({resumen.total})
            </button>
          )}
        </div>

        {/* Tabla vista previa */}
        <div className="table-wrap" style={{ maxHeight: '360px', overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 'var(--r-md)' }}>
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
      </div>
    </Modal>
  );
}
