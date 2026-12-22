/* ============================================================
   Software Product Line (GT + MGG) · Modal «Reporte Dinámico de Casiterita»
   Modelado sobre «Descarga de datos» de RRHH:
     · Selector de ámbitos (Inventario Casiterita, Exportaciones y Lotes,
       Recepciones y Libro PMP, Traslados GT ↔ MGG)
     · Rango de fechas con atajos rápidos
     · Agrupación dinámica (Por N° de recepción, Por Aliado, Por Exportación,
       Por Estado, Por Categoría, Por Mes, Detallado)
     · Filtros secundarios con chips y checks + buscador libre
     · Selector de columnas por casillas con presets (Principales / Todas / Ninguna)
     · Vista previa en vivo (Tabla o Fichas) + KPIs dinámicos en cabecera
     · Descarga en TODOS los formatos: PDF, Excel, CSV, TXT y WhatsApp
   ============================================================ */
import { CargaEnLinea, CargaModulo } from '@/shared/ui/CargaModulo';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { toast } from '@/shared/ui/Toast';
import { CompartirWhatsapp } from '@/shared/ui/CompartirWhatsapp';
import {
  AMBITOS_CASITERITA,
  CAMPOS_PRINCIPALES_POR_AMBITO,
  MODOS_AGRUPACION_CASITERITA,
  agruparFilasCasiterita,
  calcularTotalesCasiterita,
  columnasDisponiblesAmbito,
  filtrarFilasCasiterita,
  formatearCeldaCasiterita,
  ordenNumeroRecepcion,
  type AmbitoCasiterita,
  type FilaReporteCasiterita,
  type FormatoPresentacionCasiterita,
  type ModoAgrupacionCasiterita,
  type OrientacionCasiterita,
} from './casiteritaReporteDinamico';
import { cargarDatosReporteCasiterita, type DatosReporteCasiterita } from './casiteritaReporteDinamicoData';
import {
  descargarCasiteritaDinamicoCsv,
  descargarCasiteritaDinamicoExcel,
  descargarCasiteritaDinamicoPdf,
  descargarCasiteritaDinamicoTxt,
  textoWhatsappCasiteritaDinamico,
  type MetadatosCasiteritaDinamico,
} from './casiteritaReporteDinamicoExport';

function hoyVE(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
function primerDiaMesActual(): string { return `${hoyVE().slice(0, 7)}-01`; }
function primerDiaMesAnterior(): string { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return d.toISOString().slice(0, 7) + '-01'; }
function ultimoDiaMesAnterior(): string { const d = new Date(); d.setDate(0); return d.toISOString().slice(0, 10); }
function diasAtras(n: number): string { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); }
function primerDiaAnioActual(): string { return `${new Date().getFullYear()}-01-01`; }

const fmtNum = (n: number) => (Number(n) || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtUsd = (n: number) => `$ ${fmtNum(n)}`;

interface Props {
  ambitoInicial?: AmbitoCasiterita;
  onClose: () => void;
}

export function ReporteDinamicoCasiteritaModal({ ambitoInicial = 'inventario', onClose }: Props) {
  const [ambito, setAmbito] = useState<AmbitoCasiterita>(ambitoInicial);
  const [agrupacion, setAgrupacion] = useState<ModoAgrupacionCasiterita>('recepcion');
  const [formato, setFormato] = useState<FormatoPresentacionCasiterita>('tabla');
  const [orientacion, setOrientacion] = useState<OrientacionCasiterita>('landscape');
  const [desde, setDesde] = useState<string>('');
  const [hasta, setHasta] = useState<string>('');
  const [busqueda, setBusqueda] = useState<string>('');
  const [recepcionesSel, setRecepcionesSel] = useState<string[]>([]);
  const [aliadosSel, setAliadosSel] = useState<string[]>([]);
  const [estadosSel, setEstadosSel] = useState<string[]>([]);
  const [categoriasSel, setCategoriasSel] = useState<string[]>([]);
  const [seccionFiltro, setSeccionFiltro] = useState<'recepciones' | 'aliados' | 'estados' | 'categorias'>('recepciones');
  const [marcados, setMarcados] = useState<(keyof FilaReporteCasiterita)[]>(CAMPOS_PRINCIPALES_POR_AMBITO[ambitoInicial]);
  const [verWhatsapp, setVerWhatsapp] = useState(false);

  const [cargando, setCargando] = useState(true);
  const [ocupado, setOcupado] = useState<'pdf' | 'xlsx' | 'csv' | 'txt' | null>(null);
  const [datos, setDatos] = useState<DatosReporteCasiterita | null>(null);

  useEffect(() => {
    let cancelado = false;
    setCargando(true);
    cargarDatosReporteCasiterita()
      .then((d) => { if (!cancelado) setDatos(d); })
      .catch((e) => { if (!cancelado) toast(e instanceof Error ? e.message : 'No se pudieron cargar los datos de casiterita', 'error'); })
      .finally(() => { if (!cancelado) setCargando(false); });
    return () => { cancelado = true; };
  }, []);

  const cambiarAmbito = (nuevo: AmbitoCasiterita) => {
    setAmbito(nuevo);
    setMarcados(CAMPOS_PRINCIPALES_POR_AMBITO[nuevo]);
    setRecepcionesSel([]);
    setAliadosSel([]);
    setEstadosSel([]);
    setCategoriasSel([]);
    if (nuevo === 'exportaciones') setAgrupacion('exportacion');
    else if (nuevo === 'traslados') setAgrupacion('estado');
    else setAgrupacion('recepcion');
  };

  const filasAmbito = useMemo(() => datos?.porAmbito[ambito] ?? [], [datos, ambito]);
  const columnasAmbito = useMemo(() => columnasDisponiblesAmbito(ambito), [ambito]);
  const marcadosVisibles = useMemo(
    () => marcados.filter((k) => columnasAmbito.some((c) => c.clave === k)),
    [marcados, columnasAmbito],
  );
  const columnasActivas = useMemo(
    () => marcadosVisibles.map((k) => columnasAmbito.find((c) => c.clave === k)!).filter(Boolean),
    [marcadosVisibles, columnasAmbito],
  );

  // Catálogos dinámicos de filtros secundarios
  const catalogos = useMemo(() => {
    const contar = (vals: string[], sortRec = false) => {
      const m = new Map<string, number>();
      for (const v of vals) if (v) m.set(v, (m.get(v) ?? 0) + 1);
      return Array.from(m.entries())
        .map(([nombre, count]) => ({ nombre, count }))
        .sort((a, b) => sortRec
          ? (ordenNumeroRecepcion(a.nombre) - ordenNumeroRecepcion(b.nombre) || a.nombre.localeCompare(b.nombre, 'es'))
          : a.nombre.localeCompare(b.nombre, 'es'));
    };
    return {
      recepciones: contar(filasAmbito.map((f) => f.recepcion), true),
      aliados: contar(filasAmbito.map((f) => f.aliado)),
      estados: contar(filasAmbito.map((f) => f.estado)),
      categorias: contar(filasAmbito.map((f) => f.categoria)),
    };
  }, [filasAmbito]);

  const filtradas = useMemo(() => filtrarFilasCasiterita(filasAmbito, {
    desde: desde || undefined,
    hasta: hasta || undefined,
    recepcionesSel: recepcionesSel.length ? recepcionesSel : undefined,
    aliadosSel: aliadosSel.length ? aliadosSel : undefined,
    estadosSel: estadosSel.length ? estadosSel : undefined,
    categoriasSel: categoriasSel.length ? categoriasSel : undefined,
    busqueda,
  }), [filasAmbito, desde, hasta, recepcionesSel, aliadosSel, estadosSel, categoriasSel, busqueda]);

  const grupos = useMemo(() => agruparFilasCasiterita(filtradas, agrupacion), [filtradas, agrupacion]);
  const totales = useMemo(() => calcularTotalesCasiterita(filtradas), [filtradas]);

  const subtituloFiltros = useMemo(() => {
    const p: string[] = [];
    if (recepcionesSel.length) p.push(`Recep.: ${recepcionesSel.join(', ')}`);
    if (aliadosSel.length) p.push(aliadosSel.length === 1 ? aliadosSel[0] : `${aliadosSel.length} aliados`);
    if (estadosSel.length) p.push(`Estados: ${estadosSel.join(', ')}`);
    if (categoriasSel.length) p.push(`Categorías: ${categoriasSel.join(', ')}`);
    if (busqueda.trim()) p.push(`«${busqueda.trim()}»`);
    return p.length ? p.join(' · ') : undefined;
  }, [recepcionesSel, aliadosSel, estadosSel, categoriasSel, busqueda]);

  const meta: MetadatosCasiteritaDinamico = useMemo(() => ({
    ambito, agrupacion, formato, orientacion,
    desde: desde || undefined,
    hasta: hasta || undefined,
    subtituloFiltros,
  }), [ambito, agrupacion, formato, orientacion, desde, hasta, subtituloFiltros]);

  const textoWsp = useMemo(() => textoWhatsappCasiteritaDinamico(grupos, totales, meta), [grupos, totales, meta]);

  const toggleItem = (setLista: React.Dispatch<React.SetStateAction<string[]>>, val: string) =>
    setLista((prev) => (prev.includes(val) ? prev.filter((x) => x !== val) : [...prev, val]));

  const alternarColumna = (clave: keyof FilaReporteCasiterita) =>
    setMarcados((prev) => (prev.includes(clave) ? prev.filter((k) => k !== clave) : [...prev, clave]));

  const hayFiltros = Boolean(desde || hasta || recepcionesSel.length || aliadosSel.length || estadosSel.length || categoriasSel.length || busqueda.trim());
  const limpiarFiltros = () => { setDesde(''); setHasta(''); setRecepcionesSel([]); setAliadosSel([]); setEstadosSel([]); setCategoriasSel([]); setBusqueda(''); };

  const exportar = async (tipo: 'pdf' | 'xlsx' | 'csv' | 'txt') => {
    if (!filtradas.length) { toast('No hay registros con los filtros actuales.', 'warning'); return; }
    if (!marcadosVisibles.length) { toast('Selecciona al menos una columna.', 'warning'); return; }
    setOcupado(tipo);
    try {
      if (tipo === 'pdf') await descargarCasiteritaDinamicoPdf(grupos, totales, marcadosVisibles, meta);
      else if (tipo === 'xlsx') await descargarCasiteritaDinamicoExcel(grupos, totales, marcadosVisibles, meta);
      else if (tipo === 'csv') descargarCasiteritaDinamicoCsv(grupos, marcadosVisibles, meta);
      else descargarCasiteritaDinamicoTxt(grupos, totales, marcadosVisibles, meta);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo generar el reporte', 'error');
    } finally {
      setOcupado(null);
    }
  };

  const surf2 = { background: 'var(--surface-2, #182230)', border: '1px solid var(--border)', borderRadius: '8px', padding: '.65rem .8rem' } as const;
  const tituloSec = { fontSize: '.84rem', fontWeight: 600, color: 'var(--text, #f1f5f9)' } as const;

  const renderPills = (items: { nombre: string; count: number }[], lista: string[], setLista: React.Dispatch<React.SetStateAction<string[]>>, vacio: string) => (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '.35rem' }}>
        <span className="muted" style={{ fontSize: '.74rem' }}>{lista.length === 0 ? 'Todos incluidos' : `${lista.length} seleccionado(s)`}</span>
        <button type="button" className="btn btn-ghost btn-xs" onClick={() => setLista([])}>Todos</button>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.3rem', maxHeight: 130, overflowY: 'auto' }}>
        {!items.length && <span className="muted" style={{ fontSize: '.74rem' }}>{vacio}</span>}
        {items.map((it) => {
          const activo = lista.length === 0 || lista.includes(it.nombre);
          return (
            <button key={it.nombre} type="button" onClick={() => toggleItem(setLista, it.nombre)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '.3rem', padding: '.22rem .58rem', borderRadius: '999px', fontSize: '.75rem', border: '1px solid', borderColor: activo ? 'var(--primary, #f97316)' : 'var(--border, #334155)', background: activo ? 'rgba(249, 115, 22, 0.15)' : 'var(--surface-1, #0f172a)', color: activo ? 'var(--text, #f1f5f9)' : 'var(--text-muted, #94a3b8)', cursor: 'pointer' }}>
              <input type="checkbox" checked={activo} readOnly style={{ pointerEvents: 'none', margin: 0, accentColor: 'var(--primary, #f97316)' }} />
              <span>{it.nombre}</span>
              <span className="muted" style={{ fontSize: '.68rem' }}>({it.count})</span>
            </button>
          );
        })}
      </div>
    </div>
  );

  const modosVisibles = MODOS_AGRUPACION_CASITERITA.filter((m) => !m.ambitos || m.ambitos.includes(ambito));

  return (
    <Modal
      title="📊 Reporte Dinámico · Casiterita"
      size="xl"
      onClose={onClose}
      footer={
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: '.5rem', flexWrap: 'wrap' }}>
          <div className="muted" style={{ fontSize: '.8rem' }}>
            {cargando ? <CargaEnLinea etiqueta={"Cargando datos de casiterita…"} /> : datos && `${totales.registros} registro(s) · ${fmtNum(totales.pesoCasiteritaKg)} Kg Casiterita`}
          </div>
          <div style={{ display: 'flex', gap: '.35rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={!!ocupado}>Cerrar</button>
            <button type="button" className="btn btn-ghost" onClick={() => void exportar('txt')} disabled={!!ocupado || cargando || !filtradas.length}>{ocupado === 'txt' ? 'Generando…' : '📃 TXT'}</button>
            <button type="button" className="btn btn-ghost" onClick={() => void exportar('csv')} disabled={!!ocupado || cargando || !filtradas.length}>{ocupado === 'csv' ? 'Generando…' : '📝 CSV'}</button>
            <button type="button" className="btn btn-ghost" onClick={() => void exportar('xlsx')} disabled={!!ocupado || cargando || !filtradas.length}>{ocupado === 'xlsx' ? 'Generando…' : '📊 Excel'}</button>
            <button type="button" className="btn btn-ghost" onClick={() => setVerWhatsapp((v) => !v)} disabled={!!ocupado || cargando || !filtradas.length}>💬 WhatsApp</button>
            <button type="button" className="btn btn-primary" onClick={() => void exportar('pdf')} disabled={!!ocupado || cargando || !filtradas.length}>{ocupado === 'pdf' ? 'Generando…' : '📄 PDF'}</button>
          </div>
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '.75rem' }}>
        {/* 1. Ámbitos */}
        <div style={surf2}>
          <div style={{ ...tituloSec, marginBottom: '.4rem' }}>🧭 ¿Qué reporte de Casiterita deseas generar?</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.35rem' }}>
            {AMBITOS_CASITERITA.map((a) => {
              const cnt = datos?.porAmbito[a.id]?.length ?? 0;
              return (
                <button key={a.id} type="button" className={`btn btn-xs ${ambito === a.id ? 'btn-primary' : 'btn-ghost'}`} onClick={() => cambiarAmbito(a.id)}>
                  {a.icon} {a.label} {cargando ? <CargaEnLinea etiqueta="Cargando registros del ámbito…" /> : datos && <span style={{ opacity: 0.78 }}>({cnt})</span>}
                </button>
              );
            })}
          </div>
          <div className="muted" style={{ fontSize: '.73rem', marginTop: '.35rem', fontStyle: 'italic' }}>
            {AMBITOS_CASITERITA.find((a) => a.id === ambito)?.hint}
          </div>
        </div>

        {/* 2. KPIs dinámicos en vivo */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '.5rem' }}>
          <div style={surf2}><div className="muted" style={{ fontSize: '.72rem' }}>REGISTROS</div><strong style={{ fontSize: '1.05rem' }}>{cargando ? <CargaEnLinea etiqueta="Cargando total de registros…" /> : datos ? totales.registros : '—'}</strong>{!cargando && datos && <div className="muted" style={{ fontSize: '.7rem' }}>{grupos.length} grupo(s)</div>}</div>
          <div style={surf2}><div className="muted" style={{ fontSize: '.72rem' }}>PESO NETO</div><strong className="mono" style={{ fontSize: '1.05rem' }}>{cargando ? <CargaEnLinea etiqueta="Cargando peso neto…" /> : datos ? `${fmtNum(totales.pesoNetoKg)} Kg` : '—'}</strong>{totales.taraKg !== 0 && <div className="muted" style={{ fontSize: '.7rem' }}>Tara: {fmtNum(totales.taraKg)} Kg</div>}</div>
          <div style={surf2}><div className="muted" style={{ fontSize: '.72rem' }}>PESO CASITERITA</div><strong className="mono" style={{ fontSize: '1.05rem', color: 'var(--primary, #f97316)' }}>{cargando ? <CargaEnLinea etiqueta="Cargando peso de casiterita…" /> : datos ? `${fmtNum(totales.pesoCasiteritaKg)} Kg` : '—'}</strong>{totales.tenorPromPonderadoPct != null && <div className="muted" style={{ fontSize: '.7rem' }}>Tenor Sn prom: {fmtNum(totales.tenorPromPonderadoPct)} %</div>}</div>
          <div style={surf2}><div className="muted" style={{ fontSize: '.72rem' }}>PURO SN / VALOR</div><strong className="mono" style={{ fontSize: '1.05rem', color: '#22c55e' }}>{cargando ? <CargaEnLinea etiqueta="Cargando valor y peso de estaño…" /> : datos ? (totales.valorUsd > 0 ? fmtUsd(totales.valorUsd) : `${fmtNum(totales.pesoPuroSnKg)} Kg Sn`) : '—'}</strong>{totales.pesoPuroSnKg > 0 && totales.valorUsd > 0 && <div className="muted" style={{ fontSize: '.7rem' }}>{fmtNum(totales.pesoPuroSnKg)} Kg Sn puro</div>}</div>
        </div>

        {verWhatsapp && (
          <div style={{ ...surf2, borderColor: '#25D366' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '.4rem' }}>
              <span style={tituloSec}>💬 Mensaje listo para WhatsApp</span>
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => setVerWhatsapp(false)}>✕ Ocultar</button>
            </div>
            <CompartirWhatsapp texto={textoWsp} />
          </div>
        )}

        {/* 3. Rango de fechas + Buscador libre */}
        <div style={surf2}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '.4rem', marginBottom: '.45rem' }}>
            <span style={tituloSec}>📅 Rango de fechas y búsqueda</span>
            <div style={{ display: 'flex', gap: '.25rem', flexWrap: 'wrap' }}>
              <button type="button" className={`btn btn-xs ${!desde && !hasta ? 'btn-primary' : 'btn-ghost'}`} onClick={() => { setDesde(''); setHasta(''); }}>Todo</button>
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => { setDesde(hoyVE()); setHasta(hoyVE()); }}>Hoy</button>
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => { setDesde(primerDiaMesActual()); setHasta(hoyVE()); }}>Este mes</button>
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => { setDesde(primerDiaMesAnterior()); setHasta(ultimoDiaMesAnterior()); }}>Mes anterior</button>
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => { setDesde(diasAtras(30)); setHasta(hoyVE()); }}>Últimos 30d</button>
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => { setDesde(primerDiaAnioActual()); setHasta(hoyVE()); }}>Este año</button>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <label style={{ fontSize: '.78rem', display: 'flex', alignItems: 'center', gap: '.25rem' }}>Desde: <input type="date" className="input" style={{ width: 'auto', padding: '.25rem .45rem' }} value={desde} onChange={(e) => setDesde(e.target.value)} /></label>
            <label style={{ fontSize: '.78rem', display: 'flex', alignItems: 'center', gap: '.25rem' }}>Hasta: <input type="date" className="input" style={{ width: 'auto', padding: '.25rem .45rem' }} value={hasta} onChange={(e) => setHasta(e.target.value)} /></label>
            <input className="input" style={{ flex: '1 1 220px', minWidth: 180 }} value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="🔎 Buscar por recepción (#76), aliado, análisis, precinto, lote…" />
            {hayFiltros && <button type="button" className="btn btn-ghost btn-xs" onClick={limpiarFiltros}>↺ Limpiar</button>}
          </div>
        </div>

        {/* 4. Agrupación + Presentación + Orientación */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '.6rem' }}>
          <div style={surf2}>
            <div style={{ ...tituloSec, marginBottom: '.35rem' }}>🎯 Agrupar por</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.3rem' }}>
              {modosVisibles.map((m) => (
                <button key={m.id} type="button" className={`btn btn-xs ${agrupacion === m.id ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setAgrupacion(m.id)}>
                  {m.icon} {m.label}
                </button>
              ))}
            </div>
          </div>
          <div style={surf2}>
            <div style={{ ...tituloSec, marginBottom: '.35rem' }}>📐 Presentación PDF</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.35rem' }}>
              <button type="button" className={`btn btn-xs ${formato === 'tabla' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setFormato('tabla')}>📋 Tabla tabular</button>
              <button type="button" className={`btn btn-xs ${formato === 'fichas' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setFormato('fichas')}>🗂 Fichas ejecutivas</button>
              <span style={{ opacity: 0.3 }}>|</span>
              <button type="button" className={`btn btn-xs ${orientacion === 'landscape' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setOrientacion('landscape')}>↔ Horizontal</button>
              <button type="button" className={`btn btn-xs ${orientacion === 'portrait' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setOrientacion('portrait')}>↕ Vertical</button>
            </div>
          </div>
        </div>

        {/* 5. Filtros secundarios con chips y checks */}
        <div style={surf2}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.35rem', marginBottom: '.45rem' }}>
            {([
              ['recepciones', '📋 Recepciones', recepcionesSel],
              ['aliados', '🏭 Aliados / Procedencias', aliadosSel],
              ['estados', '🟢 Estados', estadosSel],
              ['categorias', '📦 Categorías', categoriasSel],
            ] as const).map(([id, lbl, sel]) => (
              <button key={id} type="button" className={`btn btn-xs ${seccionFiltro === id ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setSeccionFiltro(id)}>
                {lbl}{sel.length > 0 && <span className="badge" style={{ marginLeft: '.3rem' }}>{sel.length}</span>}
              </button>
            ))}
          </div>
          {cargando && <CargaEnLinea etiqueta="Cargando opciones de filtro…" />}
          {!cargando && datos && seccionFiltro === 'recepciones' && renderPills(catalogos.recepciones, recepcionesSel, setRecepcionesSel, 'Sin recepciones.')}
          {!cargando && datos && seccionFiltro === 'aliados' && renderPills(catalogos.aliados, aliadosSel, setAliadosSel, 'Sin aliados.')}
          {!cargando && datos && seccionFiltro === 'estados' && renderPills(catalogos.estados, estadosSel, setEstadosSel, 'Sin estados.')}
          {!cargando && datos && seccionFiltro === 'categorias' && renderPills(catalogos.categorias, categoriasSel, setCategoriasSel, 'Sin categorías.')}
        </div>

        {/* 6. Selector dinámico de columnas */}
        <div style={surf2}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '.35rem', marginBottom: '.4rem' }}>
            <span style={tituloSec}>☑️ Columnas del reporte ({marcadosVisibles.length} de {columnasAmbito.length})</span>
            <div style={{ display: 'flex', gap: '.25rem' }}>
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => setMarcados(CAMPOS_PRINCIPALES_POR_AMBITO[ambito])}>Principales</button>
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => setMarcados(columnasAmbito.map((c) => c.clave))}>Todas</button>
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => setMarcados([])}>Ninguna</button>
            </div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.35rem' }}>
            {columnasAmbito.map((c) => {
              const checked = marcadosVisibles.includes(c.clave);
              return (
                <label key={String(c.clave)} style={{ display: 'inline-flex', alignItems: 'center', gap: '.3rem', fontSize: '.75rem', padding: '.2rem .55rem', borderRadius: 6, border: '1px solid var(--border)', background: checked ? 'rgba(249,115,22,0.12)' : 'transparent', cursor: 'pointer' }}>
                  <input type="checkbox" checked={checked} onChange={() => alternarColumna(c.clave)} style={{ margin: 0, accentColor: 'var(--primary, #f97316)' }} />
                  <span>{c.etiqueta}</span>
                </label>
              );
            })}
          </div>
        </div>

        {/* 7. Vista previa en vivo */}
        <div style={surf2}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '.4rem' }}>
            <span style={tituloSec}>👁 Vista previa en vivo{!cargando && datos && ` (${filtradas.length} registro(s))`}</span>
          </div>
          {cargando ? (
            <CargaModulo tipo={formato === 'tabla' ? 'tabla' : 'tarjetas'} etiqueta="Cargando datos…" />
          ) : !datos ? (
            <p role="alert">No se pudieron cargar los datos del reporte.</p>
          ) : !filtradas.length ? (
            <p className="muted" style={{ margin: 0, fontSize: '.8rem' }}>Sin registros para este ámbito o filtros. Prueba seleccionar «Todo» en fechas o cambiar de ámbito.</p>
          ) : (
            <div className="table-wrap" style={{ maxHeight: 280, overflowY: 'auto' }}>
              <table className="table" style={{ fontSize: '.76rem', margin: 0 }}>
                <thead>
                  <tr>
                    {columnasActivas.map((c) => (
                      <th key={String(c.clave)} style={{ textAlign: c.alineacion }}>{c.etiqueta}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {grupos.map((g) => (
                    <Fragment key={g.clave}>
                      {agrupacion !== 'detallado' && (
                        <tr style={{ background: 'rgba(255,138,0,0.12)' }}>
                          <td colSpan={Math.max(1, columnasActivas.length)} style={{ fontWeight: 700 }}>
                            {g.titulo} · {g.filas.length} registro(s) · {fmtNum(g.totales.pesoCasiteritaKg)} Kg Casiterita{g.totales.valorUsd > 0 ? ` · ${fmtUsd(g.totales.valorUsd)}` : ''}
                          </td>
                        </tr>
                      )}
                      {g.filas.slice(0, 60).map((f) => (
                        <tr key={f.id}>
                          {columnasActivas.map((c) => (
                            <td key={String(c.clave)} className={c.formato !== 'texto' ? 'mono' : undefined} style={{ textAlign: c.alineacion }}>
                              {formatearCeldaCasiterita(f, c)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
