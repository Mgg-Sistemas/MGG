/* ============================================================
   MGG · Modal Reutilizable de Reporte Dinámico
   Permite filtrar por fechas, multiselects y búsqueda libre,
   personalizar columnas, elegir presentación (Ambos / Tarjetas / Tabla)
   y exportar a CSV, Excel (.xlsx) o Vista previa PDF.
   ============================================================ */

import { useEffect, useMemo, useState } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { SearchMultiSelect } from '@/shared/ui/SearchMultiSelect';
import { toast } from '@/shared/ui/Toast';
import {
  agruparFilasDinamicas,
  exportarFilasDinamicasCsv,
  filtrarFilasDinamicas,
  type ConfigReporteDinamico,
  type FilaDinamica,
} from '@/shared/lib/reporteDinamicoGenerico';
import { descargarReporteDinamicoGenericoPdf } from '@/shared/lib/reporteDinamicoGenericoPdf';

interface Props {
  config: ConfigReporteDinamico;
  onClose: () => void;
}

type RangoPreset = 'hoy' | '7d' | 'mes' | 'todo' | 'custom';

function hoyCaracas(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(new Date());
}

function restarDias(iso: string, dias: number): string {
  const dt = new Date(`${iso}T12:00:00-04:00`);
  dt.setDate(dt.getDate() - dias);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(dt);
}

function fmtFechaCorta(iso: string): string {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-');
  return y && m && d ? `${d}/${m}/${y}` : iso;
}

const MAX_PREVIEW_FILAS = 250;

export function ReporteDinamicoGenericoModal({ config, onClose }: Props) {
  const hoy = useMemo(() => hoyCaracas(), []);
  const usarFechas = config.conRangoFechas !== false;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [todas, setTodas] = useState<FilaDinamica[]>([]);

  const [preset, setPreset] = useState<RangoPreset>(usarFechas ? 'mes' : 'todo');
  const [desde, setDesde] = useState<string>(() => (usarFechas ? `${hoy.slice(0, 8)}01` : ''));
  const [hasta, setHasta] = useState<string>(() => (usarFechas ? hoy : ''));
  const [formato, setFormato] = useState<'combinado' | 'tabla' | 'fichas'>('combinado');
  const [seleccion, setSeleccion] = useState<Record<string, string[]>>({});
  const [texto, setTexto] = useState('');
  const [colsActivas, setColsActivas] = useState<string[]>(() =>
    config.columnas.filter((c) => c.defecto !== false).map((c) => c.key),
  );
  const [exportando, setExportando] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    config
      .cargarFilas()
      .then((rows) => {
        if (alive) setTodas(rows);
      })
      .catch((e) => {
        if (alive) setError(e instanceof Error ? e.message : 'No se pudo cargar la información');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [config]);

  const aplicarPreset = (p: RangoPreset) => {
    setPreset(p);
    if (p === 'hoy') {
      setDesde(hoy);
      setHasta(hoy);
    } else if (p === '7d') {
      setDesde(restarDias(hoy, 6));
      setHasta(hoy);
    } else if (p === 'mes') {
      setDesde(`${hoy.slice(0, 8)}01`);
      setHasta(hoy);
    } else if (p === 'todo') {
      setDesde('');
      setHasta('');
    }
  };

  const enRango = useMemo(
    () => filtrarFilasDinamicas(todas, { desde: desde || undefined, hasta: hasta || undefined }),
    [todas, desde, hasta],
  );

  const opcionesPorFiltro = useMemo(() => {
    const mapa: Record<string, string[]> = {};
    for (const flt of config.filtros) {
      const set = new Set<string>();
      for (const r of enRango) {
        const v = (r.filtros?.[flt.key] ?? '').trim();
        if (v) set.add(v);
      }
      mapa[flt.key] = Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
    }
    return mapa;
  }, [enRango, config.filtros]);

  const filas = useMemo(
    () =>
      filtrarFilasDinamicas(todas, {
        desde: desde || undefined,
        hasta: hasta || undefined,
        seleccion,
        texto,
      }),
    [todas, desde, hasta, seleccion, texto],
  );

  const grupos = useMemo(() => agruparFilasDinamicas(filas), [filas]);
  const columnasVisibles = useMemo(
    () => config.columnas.filter((c) => colsActivas.includes(c.key)),
    [config.columnas, colsActivas],
  );

  const kpis = useMemo(() => {
    if (config.resumirKpis) return config.resumirKpis(filas);
    return [
      { label: 'Registros', value: String(filas.length) },
      { label: config.tituloGrupo || 'Grupos', value: String(grupos.length) },
    ];
  }, [config, filas, grupos.length]);

  const rangoLabel = useMemo(() => {
    if (!usarFechas) return config.subtitulo || 'Listado general';
    if (!desde && !hasta) return 'Todo el historial';
    if (desde && hasta) return `${fmtFechaCorta(desde)} — ${fmtFechaCorta(hasta)}`;
    if (desde) return `Desde ${fmtFechaCorta(desde)}`;
    return `Hasta ${fmtFechaCorta(hasta)}`;
  }, [usarFechas, config.subtitulo, desde, hasta]);

  const filtrosResumen = useMemo(() => {
    const parts: string[] = [];
    for (const flt of config.filtros) {
      const vals = seleccion[flt.key] ?? [];
      if (vals.length) parts.push(`${flt.label}: ${vals.join(', ')}`);
    }
    if (texto.trim()) parts.push(`Búsqueda: "${texto.trim()}"`);
    return parts.join(' · ');
  }, [config.filtros, seleccion, texto]);

  const toggleCol = (key: string) => {
    setColsActivas((prev) =>
      prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key],
    );
  };

  const hayFiltros = Object.values(seleccion).some((v) => v.length > 0) || Boolean(texto.trim());

  const limpiar = () => {
    setSeleccion({});
    setTexto('');
  };

  const handleCsv = () => {
    if (!filas.length || !columnasVisibles.length) return;
    const csv = exportarFilasDinamicasCsv(filas, columnasVisibles);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${config.nombreArchivo}-${hoy}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExcel = async () => {
    if (!filas.length || !columnasVisibles.length) return;
    setExportando(true);
    try {
      const ExcelJS = (await import('exceljs')).default;
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet('Reporte');
      ws.columns = columnasVisibles.map((c) => ({
        header: c.label,
        key: c.key,
        width: 22,
      }));
      ws.getRow(1).font = { bold: true };
      for (const r of filas) {
        const obj: Record<string, string> = {};
        for (const c of columnasVisibles) obj[c.key] = r.valores[c.key] ?? '—';
        ws.addRow(obj);
      }
      const buf = await wb.xlsx.writeBuffer();
      const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${config.nombreArchivo}-${hoy}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo generar el Excel', 'error');
    } finally {
      setExportando(false);
    }
  };

  const handlePdf = async () => {
    if (!filas.length || !columnasVisibles.length) return;
    setExportando(true);
    try {
      await descargarReporteDinamicoGenericoPdf({
        titulo: config.titulo.replace(/^[^\wÁÉÍÓÚÑáéíóúñ]+/, '').trim(),
        subtitulo: config.subtitulo,
        nombreArchivo: config.nombreArchivo,
        rangoLabel,
        filtrosResumen,
        formato,
        columnas: columnasVisibles,
        filas,
        kpis,
      });
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo generar el PDF', 'error');
    } finally {
      setExportando(false);
    }
  };

  const previewFilas = filas.slice(0, MAX_PREVIEW_FILAS);

  return (
    <Modal
      title={config.titulo}
      size="xl"
      style={{ width: 'min(1120px, 95vw)', maxWidth: 'min(1120px, 95vw)' }}
      onClose={onClose}
      footer={
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', flexWrap: 'wrap', gap: '.5rem' }}>
          <span className="muted" style={{ fontSize: '.78rem' }}>
            Mostrando {previewFilas.length} de {filas.length} registro(s) · {columnasVisibles.length} columna(s)
          </span>
          <div style={{ display: 'flex', gap: '.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={exportando}>
              Cerrar
            </button>
            <button type="button" className="btn btn-outline" onClick={handleCsv} disabled={exportando || !filas.length || !columnasVisibles.length}>
              📄 CSV
            </button>
            <button type="button" className="btn btn-outline" onClick={() => void handleExcel()} disabled={exportando || !filas.length || !columnasVisibles.length}>
              📊 Excel (.xlsx)
            </button>
            <button type="button" className="btn btn-primary" onClick={() => void handlePdf()} disabled={exportando || !filas.length || !columnasVisibles.length}>
              🖨 Vista previa PDF
            </button>
          </div>
        </div>
      }
    >
      <div style={{ display: 'grid', gap: '.8rem' }}>
        {/* Período + Formato */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '.75rem' }}>
          {usarFechas ? (
            <div style={{ display: 'grid', gap: '.35rem' }}>
              <div className="aud-periodo-label">Rango de fechas ({rangoLabel})</div>
              <div style={{ display: 'flex', gap: '.35rem', flexWrap: 'wrap', alignItems: 'center' }}>
                {([
                  ['hoy', 'Hoy'],
                  ['7d', 'Últimos 7 días'],
                  ['mes', 'Este mes'],
                  ['todo', 'Todo'],
                ] as const).map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    className={`btn btn-sm ${preset === id ? 'btn-primary' : ''}`}
                    onClick={() => aplicarPreset(id)}
                  >
                    {lbl}
                  </button>
                ))}
                <input
                  type="date"
                  className="input"
                  aria-label="Desde"
                  value={desde}
                  onChange={(e) => { setPreset('custom'); setDesde(e.target.value); }}
                  style={{ width: 'auto' }}
                />
                <span className="muted">→</span>
                <input
                  type="date"
                  className="input"
                  aria-label="Hasta"
                  value={hasta}
                  onChange={(e) => { setPreset('custom'); setHasta(e.target.value); }}
                  style={{ width: 'auto' }}
                />
              </div>
            </div>
          ) : (
            <div className="muted" style={{ fontSize: '.84rem' }}>{config.subtitulo}</div>
          )}

          <div>
            <div className="aud-periodo-label" style={{ marginBottom: '.35rem' }}>
              Presentación (Vista y PDF)
            </div>
            <div style={{ display: 'flex', gap: '.35rem', flexWrap: 'wrap' }}>
              {([
                { id: 'combinado', label: '🧩 Ambos' },
                { id: 'fichas', label: `🗂 Por ${config.tituloGrupo || 'Grupo'}` },
                { id: 'tabla', label: '📋 Tabla' },
              ] as const).map((fmt) => (
                <button
                  key={fmt.id}
                  type="button"
                  className={`btn btn-sm ${formato === fmt.id ? 'btn-primary' : ''}`}
                  aria-pressed={formato === fmt.id}
                  onClick={() => setFormato(fmt.id)}
                >
                  {fmt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Filtros combinados */}
        <div className="card" style={{ background: 'var(--bg-2)', padding: '.75rem', display: 'grid', gap: '.65rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '.6rem' }}>
            {config.filtros.map((flt) => (
              <div key={flt.key} className="form-row" style={{ margin: 0 }}>
                <label>{flt.label}</label>
                <SearchMultiSelect
                  options={opcionesPorFiltro[flt.key] ?? []}
                  selected={seleccion[flt.key] ?? []}
                  onChange={(vals) => setSeleccion((prev) => ({ ...prev, [flt.key]: vals }))}
                  placeholder={flt.placeholder}
                />
              </div>
            ))}
            <div className="form-row" style={{ margin: 0 }}>
              <label>Buscar</label>
              <div style={{ display: 'flex', gap: '.35rem' }}>
                <input
                  type="search"
                  className="input"
                  value={texto}
                  onChange={(e) => setTexto(e.target.value)}
                  placeholder="Texto libre…"
                  style={{ flex: 1 }}
                />
                {hayFiltros && (
                  <button type="button" className="btn btn-sm btn-ghost" onClick={limpiar}>
                    Limpiar
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Selector de columnas */}
          <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <span className="aud-periodo-label">Columnas:</span>
            {config.columnas.map((c) => (
              <label key={c.key} style={{ display: 'inline-flex', alignItems: 'center', gap: '.25rem', fontSize: '.78rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={colsActivas.includes(c.key)}
                  onChange={() => toggleCol(c.key)}
                />
                {c.label}
              </label>
            ))}
          </div>
        </div>

        {/* KPIs */}
        <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
          {kpis.map((k) => (
            <span key={k.label} className="badge">
              {k.label}: <strong>{k.value}</strong>
            </span>
          ))}
        </div>

        {/* Vista previa */}
        {loading ? (
          <div className="muted" style={{ padding: '1.5rem', textAlign: 'center' }}>Cargando datos del reporte…</div>
        ) : error ? (
          <div className="badge badge-danger" style={{ padding: '.75rem' }}>{error}</div>
        ) : !filas.length ? (
          <div className="muted" style={{ padding: '1.5rem', textAlign: 'center' }}>No hay registros con los filtros seleccionados.</div>
        ) : !columnasVisibles.length ? (
          <div className="muted" style={{ padding: '1.5rem', textAlign: 'center' }}>Marca al menos una columna para mostrar el reporte.</div>
        ) : (
          <div style={{ display: 'grid', gap: '.85rem', maxHeight: '44vh', overflowY: 'auto', paddingRight: '.2rem' }}>
            {(formato === 'fichas' || formato === 'combinado') && (
              <div style={{ display: 'grid', gap: '.55rem' }}>
                {grupos.map((g) => (
                  <div key={g.grupo} className="card" style={{ padding: '.65rem .8rem', borderLeft: '3px solid var(--accent, #ff8a00)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '.4rem' }}>
                      <strong style={{ fontSize: '.88rem' }}>{g.grupo}</strong>
                      <span className="muted" style={{ fontSize: '.76rem' }}>{g.items.length} registro(s)</span>
                    </div>
                    <div style={{ overflowX: 'auto' }}>
                      <table className="table" style={{ fontSize: '.76rem' }}>
                        <thead>
                          <tr>
                            {columnasVisibles.map((c) => <th key={c.key}>{c.label}</th>)}
                          </tr>
                        </thead>
                        <tbody>
                          {g.items.slice(0, 30).map((r) => (
                            <tr key={r.id}>
                              {columnasVisibles.map((c) => (
                                <td key={c.key} style={{ textAlign: c.align ?? 'left' }}>{r.valores[c.key] ?? '—'}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {(formato === 'tabla' || formato === 'combinado') && (
              <div style={{ overflowX: 'auto' }}>
                <table className="table" style={{ fontSize: '.77rem' }}>
                  <thead>
                    <tr>
                      {columnasVisibles.map((c) => <th key={c.key}>{c.label}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {previewFilas.map((r) => (
                      <tr key={r.id}>
                        {columnasVisibles.map((c) => (
                          <td key={c.key} style={{ textAlign: c.align ?? 'left' }}>{r.valores[c.key] ?? '—'}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
