/* ============================================================
   MGG · Modal Estándar de Reporte Dinámico
   Sigue el patrón visual de ExportarCombustibleModal / ExportarTesoreriaModal:
   1) 📅 Rango de Fechas (Hoy, Ayer, Este mes, Mes anterior, 30d, 90d, Año, Todo)
   2) Grid 2 columnas: 🎯 Dimensión Principal (Agrupar por) + 📊 Formato y Columnas
   3) 🔍 Filtros por pestañas con contador + caja informativa de alcance
   4) Footer: conteo de filas a exportar + Cerrar / CSV / Excel / PDF
   ============================================================ */

import { CargaEnLinea, CargaModulo } from '@/shared/ui/CargaModulo';
import { useEffect, useMemo, useState } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { toast } from '@/shared/ui/Toast';
import { norm } from '@/shared/lib/texto';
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

type RangoPreset = 'hoy' | 'ayer' | 'mes' | 'mes_ant' | '30d' | '90d' | 'anio' | 'todo' | 'custom';

function hoyCaracas(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(new Date());
}

function diasAtras(hoy: string, n: number): string {
  const dt = new Date(`${hoy}T12:00:00-04:00`);
  dt.setDate(dt.getDate() - n);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(dt);
}

function primerDiaMesAnterior(hoy: string): string {
  const [y, m] = hoy.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 2, 1));
  return dt.toISOString().slice(0, 10);
}

function ultimoDiaMesAnterior(hoy: string): string {
  const [y, m] = hoy.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, 0));
  return dt.toISOString().slice(0, 10);
}

function fmtFechaCorta(iso: string): string {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-');
  return y && m && d ? `${d}/${m}/${y}` : iso;
}

const CARD_BOX: React.CSSProperties = {
  background: 'var(--bg-2, #141b26)',
  border: '1px solid var(--border, rgba(255,255,255,.09))',
  borderRadius: 10,
  padding: '.85rem .95rem',
};

export function ReporteDinamicoGenericoModal({ config, onClose }: Props) {
  const hoy = useMemo(() => hoyCaracas(), []);
  const usarFechas = config.conRangoFechas !== false;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [todas, setTodas] = useState<FilaDinamica[]>([]);

  const [preset, setPreset] = useState<RangoPreset>(usarFechas ? 'mes' : 'todo');
  const [desde, setDesde] = useState<string>(() => (usarFechas ? `${hoy.slice(0, 8)}01` : ''));
  const [hasta, setHasta] = useState<string>(() => (usarFechas ? hoy : ''));

  const [dimension, setDimension] = useState<string>('detallado');
  const [formato, setFormato] = useState<'fichas' | 'tabla' | 'combinado'>('fichas');
  const [seleccion, setSeleccion] = useState<Record<string, string[]>>({});
  const [tabFiltro, setTabFiltro] = useState<string>(() => config.filtros[0]?.key ?? '_buscar');
  const [busquedaFiltro, setBusquedaFiltro] = useState('');
  const [texto, setTexto] = useState('');
  const [colsActivas, setColsActivas] = useState<string[]>(() =>
    config.columnas.filter((c) => c.defecto !== false).map((c) => c.key),
  );
  const [exportando, setExportando] = useState<'csv' | 'xlsx' | 'pdf' | null>(null);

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
    return () => { alive = false; };
  }, [config]);

  const aplicarPreset = (p: RangoPreset) => {
    setPreset(p);
    if (p === 'hoy') { setDesde(hoy); setHasta(hoy); }
    else if (p === 'ayer') { const a = diasAtras(hoy, 1); setDesde(a); setHasta(a); }
    else if (p === 'mes') { setDesde(`${hoy.slice(0, 8)}01`); setHasta(hoy); }
    else if (p === 'mes_ant') { setDesde(primerDiaMesAnterior(hoy)); setHasta(ultimoDiaMesAnterior(hoy)); }
    else if (p === '30d') { setDesde(diasAtras(hoy, 29)); setHasta(hoy); }
    else if (p === '90d') { setDesde(diasAtras(hoy, 89)); setHasta(hoy); }
    else if (p === 'anio') { setDesde(`${hoy.slice(0, 4)}-01-01`); setHasta(hoy); }
    else if (p === 'todo') { setDesde(''); setHasta(''); }
  };

  const enRango = useMemo(
    () => filtrarFilasDinamicas(todas, { desde: desde || undefined, hasta: hasta || undefined }),
    [todas, desde, hasta],
  );

  const opcionesPorFiltro = useMemo(() => {
    const mapa: Record<string, Array<{ valor: string; count: number }>> = {};
    for (const flt of config.filtros) {
      const counts = new Map<string, number>();
      for (const r of enRango) {
        const v = (r.filtros?.[flt.key] ?? '').trim();
        if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
      }
      mapa[flt.key] = Array.from(counts.entries())
        .map(([valor, count]) => ({ valor, count }))
        .sort((a, b) => a.valor.localeCompare(b.valor, 'es'));
    }
    return mapa;
  }, [enRango, config.filtros]);

  const filasFiltradas = useMemo(
    () =>
      filtrarFilasDinamicas(todas, {
        desde: desde || undefined,
        hasta: hasta || undefined,
        seleccion,
        texto,
      }),
    [todas, desde, hasta, seleccion, texto],
  );

  // Aplicar agrupación elegida en `Dimensión Principal`
  const filasAgrupadas = useMemo(() => {
    if (dimension === 'detallado') return filasFiltradas;
    return filasFiltradas.map((f) => {
      let grupo = f.grupo || 'General';
      if (dimension === '_dia') grupo = f.fechaDia ? fmtFechaCorta(f.fechaDia) : 'Sin fecha';
      else if (dimension === '_mes') grupo = f.fechaDia ? f.fechaDia.slice(0, 7) : 'Sin fecha';
      else grupo = f.filtros?.[dimension] || f.valores[dimension] || f.grupo || 'General';
      return { ...f, grupo };
    });
  }, [filasFiltradas, dimension]);

  const grupos = useMemo(() => agruparFilasDinamicas(filasAgrupadas), [filasAgrupadas]);
  const columnasVisibles = useMemo(
    () => config.columnas.filter((c) => colsActivas.includes(c.key)),
    [config.columnas, colsActivas],
  );

  const kpis = useMemo(() => {
    if (config.resumirKpis) return config.resumirKpis(filasAgrupadas);
    return [
      { label: 'Registros', value: String(filasAgrupadas.length) },
      { label: config.tituloGrupo || 'Grupos', value: String(grupos.length) },
    ];
  }, [config, filasAgrupadas, grupos.length]);

  const dimensionesDisponibles = useMemo(() => {
    const list: Array<{ id: string; label: string }> = config.filtros.map((f) => ({
      id: f.key,
      label: `Por ${f.label}`,
    }));
    if (usarFechas) {
      list.push({ id: '_dia', label: 'Por Día' });
      list.push({ id: '_mes', label: 'Por Mes' });
    }
    list.push({ id: 'detallado', label: 'Detallado' });
    return list;
  }, [config.filtros, usarFechas]);

  const dimensionLabel = dimensionesDisponibles.find((d) => d.id === dimension)?.label ?? 'Detallado';

  const rangoLabel = useMemo(() => {
    if (!usarFechas) return config.subtitulo || 'Listado general';
    if (!desde && !hasta) return 'Todo el historial';
    if (desde && hasta) return `${fmtFechaCorta(desde)} al ${fmtFechaCorta(hasta)}`;
    if (desde) return `Desde ${fmtFechaCorta(desde)}`;
    return `Hasta ${fmtFechaCorta(hasta)}`;
  }, [usarFechas, config.subtitulo, desde, hasta]);

  const filtrosResumen = useMemo(() => {
    const parts: string[] = [];
    for (const flt of config.filtros) {
      const vals = seleccion[flt.key] ?? [];
      if (vals.length) parts.push(`${flt.label}: ${vals.join(', ')}`);
    }
    if (texto.trim()) parts.push(`Texto: "${texto.trim()}"`);
    return parts.join(' · ');
  }, [config.filtros, seleccion, texto]);

  const toggleValorFiltro = (key: string, val: string) => {
    setSeleccion((prev) => {
      const cur = prev[key] ?? [];
      const next = cur.includes(val) ? cur.filter((x) => x !== val) : [...cur, val];
      return { ...prev, [key]: next };
    });
  };

  const toggleCol = (key: string) => {
    setColsActivas((prev) => (prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]));
  };

  const hayFiltros = Object.values(seleccion).some((v) => v.length > 0) || Boolean(texto.trim());

  const restablecerFiltros = () => {
    setSeleccion({});
    setTexto('');
    setBusquedaFiltro('');
  };

  const handleCsv = () => {
    if (!filasAgrupadas.length || !columnasVisibles.length) return;
    setExportando('csv');
    try {
      const csv = exportarFilasDinamicasCsv(filasAgrupadas, columnasVisibles);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${config.nombreArchivo}-${hoy}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setExportando(null);
    }
  };

  const handleExcel = async () => {
    if (!filasAgrupadas.length || !columnasVisibles.length) return;
    setExportando('xlsx');
    try {
      const ExcelJS = (await import('exceljs')).default;
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet('Reporte');
      ws.columns = columnasVisibles.map((c) => ({ header: c.label, key: c.key, width: 22 }));
      ws.getRow(1).font = { bold: true };
      for (const r of filasAgrupadas) {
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
      setExportando(null);
    }
  };

  const handlePdf = async () => {
    if (!filasAgrupadas.length || !columnasVisibles.length) return;
    setExportando('pdf');
    try {
      await descargarReporteDinamicoGenericoPdf({
        titulo: config.titulo.replace(/^[^\wÁÉÍÓÚÑáéíóúñ]+/, '').trim(),
        subtitulo: config.subtitulo,
        nombreArchivo: config.nombreArchivo,
        rangoLabel,
        agrupacionLabel: dimensionLabel.toUpperCase(),
        esDetallado: dimension === 'detallado',
        filtrosResumen,
        formato,
        columnas: columnasVisibles,
        filas: filasAgrupadas,
        kpis,
      });
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo generar el PDF', 'error');
    } finally {
      setExportando(null);
    }
  };

  const opcionesTabActual = useMemo(() => {
    const lista = opcionesPorFiltro[tabFiltro] ?? [];
    const q = norm(busquedaFiltro);
    return q ? lista.filter((o) => norm(o.valor).includes(q)) : lista;
  }, [opcionesPorFiltro, tabFiltro, busquedaFiltro]);

  return (
    <Modal
      title={config.titulo}
      size="lg"
      style={{ width: 'min(920px, 95vw)', maxWidth: 'min(920px, 95vw)' }}
      onClose={onClose}
      footer={
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', flexWrap: 'wrap', gap: '.5rem' }}>
          <span className="muted" style={{ fontSize: '.82rem' }}>
            {loading
              ? <CargaEnLinea etiqueta={"Cargando registros…"} />
              : `${filasAgrupadas.length} fila(s) a exportar · ${dimension === 'detallado' ? 'Detallado' : `${grupos.length} grupo(s)`}`}
          </span>
          <div style={{ display: 'flex', gap: '.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={!!exportando}>
              Cerrar
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={handleCsv}
              disabled={loading || !!exportando || !filasAgrupadas.length || !columnasVisibles.length}
            >
              📄 CSV
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => void handleExcel()}
              disabled={loading || !!exportando || !filasAgrupadas.length || !columnasVisibles.length}
            >
              {exportando === 'xlsx' ? 'Generando…' : '📊 Excel'}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void handlePdf()}
              disabled={loading || !!exportando || !filasAgrupadas.length || !columnasVisibles.length}
            >
              {exportando === 'pdf' ? 'Generando…' : '📄 PDF'}
            </button>
          </div>
        </div>
      }
    >
      <div style={{ display: 'grid', gap: '.85rem' }}>
        {error && (
          <div className="badge badge-danger" style={{ padding: '.65rem' }}>{error}</div>
        )}

        {/* 1) Rango de Fechas */}
        {usarFechas && (
          <div style={CARD_BOX}>
            <div style={{ fontWeight: 700, fontSize: '.86rem', marginBottom: '.55rem' }}>
              📅 Rango de Fechas
            </div>
            <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap', marginBottom: '.65rem' }}>
              {([
                ['hoy', 'Hoy'],
                ['ayer', 'Ayer'],
                ['mes', 'Este mes'],
                ['mes_ant', 'Mes anterior'],
                ['30d', 'Últimos 30d'],
                ['90d', 'Últimos 90d'],
                ['anio', 'Este año'],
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
            </div>
            <div style={{ display: 'flex', gap: '.6rem', alignItems: 'center', flexWrap: 'wrap', fontSize: '.84rem' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '.4rem' }}>
                <span className="muted">Desde:</span>
                <input
                  type="date"
                  className="input"
                  value={desde}
                  onChange={(e) => { setPreset('custom'); setDesde(e.target.value); }}
                  style={{ width: 'auto' }}
                />
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '.4rem' }}>
                <span className="muted">Hasta:</span>
                <input
                  type="date"
                  className="input"
                  value={hasta}
                  onChange={(e) => { setPreset('custom'); setHasta(e.target.value); }}
                  style={{ width: 'auto' }}
                />
              </label>
            </div>
          </div>
        )}

        {/* 2) Grid 2 columnas: Dimensión Principal + Formato y Columnas */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '.85rem' }}>
          <div style={CARD_BOX}>
            <div style={{ fontWeight: 700, fontSize: '.86rem', marginBottom: '.55rem' }}>
              🎯 Dimensión Principal (Agrupar por)
            </div>
            <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap' }}>
              {dimensionesDisponibles.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  className={`btn btn-sm ${dimension === d.id ? 'btn-primary' : ''}`}
                  aria-pressed={dimension === d.id}
                  onClick={() => setDimension(d.id)}
                >
                  {d.label}
                </button>
              ))}
            </div>
            <p className="muted" style={{ fontSize: '.76rem', margin: '.55rem 0 0' }}>
              {loading ? <CargaEnLinea etiqueta="Cargando agrupación del reporte…" /> : dimension === 'detallado'
                ? `Vista detallada: ${filasAgrupadas.length} registro(s) individuales.`
                : `Agrupando ${dimensionLabel}: ${grupos.length} grupo(s) en el reporte.`}
            </p>
          </div>

          <div style={CARD_BOX}>
            <div style={{ fontWeight: 700, fontSize: '.86rem', marginBottom: '.55rem' }}>
              📊 Presentación y Columnas
            </div>
            <div style={{ display: 'flex', gap: '.35rem', flexWrap: 'wrap', marginBottom: '.6rem' }}>
              {([
                { id: 'fichas', label: '🗂 Fichas ejecutivas' },
                { id: 'tabla', label: '📋 Tabla' },
                { id: 'combinado', label: '🧩 Ambos' },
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
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '.35rem' }}>
              <span className="muted" style={{ fontSize: '.75rem' }}>Columnas ({columnasVisibles.length}/{config.columnas.length})</span>
              <div style={{ display: 'flex', gap: '.35rem' }}>
                <button type="button" className="btn btn-sm btn-ghost" style={{ padding: '.1rem .4rem', fontSize: '.73rem', height: 'auto' }}
                  onClick={() => setColsActivas(config.columnas.map((c) => c.key))}>
                  Todas
                </button>
                <button type="button" className="btn btn-sm btn-ghost" style={{ padding: '.1rem .4rem', fontSize: '.73rem', height: 'auto' }}
                  onClick={() => setColsActivas(config.columnas.filter((c) => c.defecto !== false).map((c) => c.key))}>
                  Principales
                </button>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(135px, 1fr))', gap: '.25rem .5rem' }}>
              {config.columnas.map((c) => (
                <label key={c.key} style={{ display: 'flex', alignItems: 'center', gap: '.35rem', fontSize: '.78rem', cursor: 'pointer' }}>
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
        </div>

        {/* 3) Filtros por pestañas */}
        <div style={CARD_BOX}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '.5rem', marginBottom: '.6rem' }}>
            <div style={{ fontWeight: 700, fontSize: '.86rem' }}>
              🔍 Filtros ({config.filtros.map((f) => f.label).join(', ')})
            </div>
            <button
              type="button"
              className="btn btn-sm btn-outline"
              onClick={restablecerFiltros}
              disabled={!hayFiltros}
            >
              ↺ Restablecer filtros
            </button>
          </div>

          <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap', marginBottom: '.65rem' }}>
            {config.filtros.map((flt) => {
              const cnt = (seleccion[flt.key] ?? []).length;
              const active = tabFiltro === flt.key;
              return (
                <button
                  key={flt.key}
                  type="button"
                  className={`btn btn-sm ${active ? 'btn-primary' : ''}`}
                  onClick={() => { setTabFiltro(flt.key); setBusquedaFiltro(''); }}
                >
                  {flt.label}
                  {cnt > 0 && (
                    <span style={{
                      marginLeft: '.35rem',
                      background: active ? 'rgba(0,0,0,.25)' : 'var(--brand, #ff8a00)',
                      color: '#fff',
                      borderRadius: 999,
                      padding: '0 .4rem',
                      fontSize: '.7rem',
                      fontWeight: 700,
                    }}>
                      {cnt}
                    </span>
                  )}
                </button>
              );
            })}
            <button
              type="button"
              className={`btn btn-sm ${tabFiltro === '_buscar' ? 'btn-primary' : ''}`}
              onClick={() => setTabFiltro('_buscar')}
            >
              🔎 Búsqueda libre
              {texto.trim() && (
                <span style={{
                  marginLeft: '.35rem',
                  background: 'var(--brand, #ff8a00)',
                  color: '#fff',
                  borderRadius: 999,
                  padding: '0 .4rem',
                  fontSize: '.7rem',
                }}>1</span>
              )}
            </button>
          </div>

          {tabFiltro === '_buscar' ? (
            <input
              type="search"
              className="input"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder="Buscar por código, descripción, persona, placa, nota…"
            />
          ) : (
            <div style={{ display: 'grid', gap: '.5rem' }}>
              <div style={{ display: 'flex', gap: '.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
                <input
                  type="search"
                  className="input"
                  value={busquedaFiltro}
                  onChange={(e) => setBusquedaFiltro(e.target.value)}
                  placeholder={`Filtrar opciones de ${config.filtros.find((f) => f.key === tabFiltro)?.label ?? ''}…`}
                  style={{ flex: '1 1 200px' }}
                />
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => setSeleccion((prev) => ({ ...prev, [tabFiltro]: opcionesTabActual.map((o) => o.valor) }))}
                  disabled={!opcionesTabActual.length}
                >
                  Marcar visibles
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={() => setSeleccion((prev) => ({ ...prev, [tabFiltro]: [] }))}
                  disabled={!(seleccion[tabFiltro]?.length)}
                >
                  Limpiar
                </button>
              </div>

              {loading ? (
                <CargaEnLinea etiqueta={"Cargando opciones…"} />
              ) : !opcionesTabActual.length ? (
                <span className="muted" style={{ fontSize: '.78rem' }}>Sin opciones en el período seleccionado.</span>
              ) : (
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))',
                  gap: '.3rem .6rem',
                  maxHeight: 150,
                  overflowY: 'auto',
                  padding: '.25rem',
                }}>
                  {opcionesTabActual.map((op) => {
                    const checked = (seleccion[tabFiltro] ?? []).includes(op.valor);
                    return (
                      <label key={op.valor} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '.4rem', fontSize: '.78rem', cursor: 'pointer' }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: '.35rem', minWidth: 0 }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleValorFiltro(tabFiltro, op.valor)}
                          />
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{op.valor}</span>
                        </span>
                        <span className="muted" style={{ fontSize: '.72rem' }}>{op.count}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Cajas informativas de alcance */}
          <div style={{
            marginTop: '.7rem',
            padding: '.6rem .75rem',
            borderRadius: 8,
            background: 'rgba(37, 99, 235, .10)',
            border: '1px solid rgba(59, 130, 246, .35)',
            fontSize: '.78rem',
            display: 'grid',
            gap: '.3rem',
          }}>
            <div style={{ color: '#93c5fd', fontWeight: 600 }}>
              ℹ Criterio del reporte: {rangoLabel} · Agrupación: {dimensionLabel}
            </div>
            <div className="muted">
              {loading ? <CargaModulo tipo="tarjetas" etiqueta="Cargando indicadores del reporte…" /> : kpis.map((k) => `${k.label}: ${k.value}`).join(' · ')}
            </div>
            {!loading && hayFiltros && (
              <div style={{ color: '#fbbf24' }}>
                ⚠ Filtros activos ({filtrosResumen}): mostrando {filasAgrupadas.length} de {enRango.length} registro(s) del período.
              </div>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
