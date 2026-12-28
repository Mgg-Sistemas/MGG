import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/shared/lib/supabase';
import { useRealtime } from '@/shared/lib/useRealtime';
import { CargaModulo } from '@/shared/ui/CargaModulo';
import { toast } from '@/shared/ui/Toast';
import { listRetenciones } from '@/modules/libroFiscal/retencionesFiscal.repository';
import type { ConfigRetencion } from '@/modules/libroFiscal/retencionesCalculo';
import { cargarOrdenesEsperandoReintegro } from '@/modules/conciliacion/conciliacionEntradas';
import { listarReintegrosRetenciones } from './reintegrosRetenciones.repository';
import { TABLA_REINTEGROS_RETENCIONES } from './reintegrosRetenciones.repository';
import { claveReintegro, type ReintegroRetencion } from './reintegrosRetenciones';
import { formatoMonto, type TablaReporte } from './reportesRetenciones';
import { descargarCsv, reporteExcel, type CabeceraReporte } from './reportesRetencionesArchivos';

type FiltroStatus = 'todos' | 'PENDIENTE' | 'REINTEGRADA';

interface ReintegroFila {
  id: string;
  codigoOc: string;
  fechaPago: string;
  proveedor: string;
  rifCi: string;
  montoBs: number;
  status: 'PENDIENTE' | 'REINTEGRADA';
}

const COLUMNAS_DEF = [
  'Código OC / SV',
  'Fecha de pago',
  'Proveedor',
  'RIF / Cédula',
  'Monto a reintegrar (Bs)',
  'Status',
] as const;

function fechaIso(v?: string | null): string {
  if (!v) return '';
  return String(v).slice(0, 10);
}

export function ReporteReintegroProveedores({ empresaId, empresaNombre, config }: { empresaId?: string | null; empresaNombre?: string; config: ConfigRetencion | null }) {
  const hoy = new Date().toISOString().slice(0, 10);
  const inicioAnio = `${hoy.slice(0, 4)}-01-01`;
  const [desde, setDesde] = useState(inicioAnio);
  const [hasta, setHasta] = useState(hoy);
  const [busquedaProv, setBusquedaProv] = useState('');
  const [filtroStatus, setFiltroStatus] = useState<FiltroStatus>('todos');
  const [colsActivas, setColsActivas] = useState<boolean[]>(() => COLUMNAS_DEF.map(() => true));
  const [pagina, setPagina] = useState(1);
  const [datos, setDatos] = useState<ReintegroFila[] | null>(null);
  const [error, setError] = useState('');
  const [generando, setGenerando] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const [guardados, pendientesOrd, retenciones] = await Promise.all([
        listarReintegrosRetenciones(empresaId),
        cargarOrdenesEsperandoReintegro().catch(() => []),
        listRetenciones({ direccion: 'practicada', empresaId }).catch(() => []),
      ]);

      const combinados = new Map<string, ReintegroRetencion>();
      for (const r of guardados) {
        combinados.set(claveReintegro(r), r);
      }
      for (const o of pendientesOrd) {
        const cand: ReintegroRetencion = {
          id: o.id,
          empresaId: empresaId || 'empresa-golden-touch',
          ordenId: o.ordenId,
          codigoOc: o.codigoOc,
          proveedor: o.proveedor,
          proveedorRif: '',
          facturas: [],
          fechaEmision: o.fechaReintegro || '',
          moneda: 'Bs',
          montoBs: o.montoRetenidoBs ?? o.montoBs,
          montoUsd: o.montoRetenidoUsd ?? o.montoUsd,
          tipoRetencion: o.tipoRetencion,
          estado: 'esperando_reintegro',
          registradoEn: o.fechaReintegro || '',
        };
        const key = claveReintegro(cand);
        if (!combinados.has(key)) combinados.set(key, cand);
      }

      const codigosPorDocumento = new Map<string, Set<string>>();
      for (const linea of retenciones) {
        if (!linea.documentoId || linea.anulada || !linea.docCodigo) continue;
        const codigos = codigosPorDocumento.get(linea.documentoId) ?? new Set<string>();
        codigos.add(linea.docCodigo);
        codigosPorDocumento.set(linea.documentoId, codigos);
      }

      const ordenIds = [...new Set([...combinados.values()].map((r) => r.ordenId).filter((id): id is string => Boolean(id)))];
      const ordenMap = new Map<string, { id: string; oc_codigo: string | null; codigo: string | null; pagada_en: string | null; proveedor_id: string | null }>();
      for (let i = 0; i < ordenIds.length; i += 100) {
        const { data, error } = await supabase.from('ordenes').select('id, oc_codigo, codigo, pagada_en, proveedor_id').in('id', ordenIds.slice(i, i + 100));
        if (error) throw error;
        for (const orden of data ?? []) ordenMap.set(orden.id, orden);
      }

      const proveedorIds = [...new Set([...ordenMap.values()].map((o) => o.proveedor_id).filter((id): id is string => Boolean(id)))];
      const proveedores = new Map<string, { nombre: string; rif: string | null }>();
      for (let i = 0; i < proveedorIds.length; i += 100) {
        const { data } = await supabase.from('proveedores').select('id, nombre, rif').in('id', proveedorIds.slice(i, i + 100));
        for (const proveedor of data ?? []) proveedores.set(proveedor.id, proveedor);
      }

      const lista: ReintegroFila[] = [...combinados.values()]
        .filter((r) => r.estado === 'reintegrado' || r.montoBs > 0)
        .map((r) => {
          const ord = r.ordenId ? ordenMap.get(r.ordenId) : undefined;
          const proveedor = ord?.proveedor_id ? proveedores.get(ord.proveedor_id) : undefined;
          const codigosFiscales = r.documentoId ? codigosPorDocumento.get(r.documentoId) : undefined;
          const status: 'PENDIENTE' | 'REINTEGRADA' = r.estado === 'reintegrado' ? 'REINTEGRADA' : 'PENDIENTE';
          const fechaPago = fechaIso(
            r.fechaReintegro
            || ord?.pagada_en
            || r.fechaEmision
            || r.registradoEn,
          );
          return {
            id: r.id,
            codigoOc: ord?.oc_codigo || r.codigoOc || (codigosFiscales?.size ? [...codigosFiscales].sort().join(' / ') : '') || (ord?.codigo && /^(OC|CS|SV)-/i.test(ord.codigo) ? ord.codigo : '') || 'Sin OC/SV vinculada',
            fechaPago: fechaPago || '—',
            proveedor: r.proveedor || proveedor?.nombre || '—',
            rifCi: r.proveedorRif || proveedor?.rif || '—',
            montoBs: Math.round((Number(r.montoBs) || 0) * 100) / 100,
            status,
          };
        });

      setDatos(lista);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron leer los reintegros de proveedores.');
    }
  }, [empresaId]);

  useEffect(() => { void cargar(); }, [cargar]);
  useRealtime([TABLA_REINTEGROS_RETENCIONES, 'ordenes'], () => { void cargar(); });

  const filas = useMemo(() => {
    const q = busquedaProv.trim().toLowerCase();
    return (datos ?? []).filter((r) => {
      if (r.fechaPago !== '—') {
        if (desde && r.fechaPago < desde) return false;
        if (hasta && r.fechaPago > hasta) return false;
      }
      if (filtroStatus !== 'todos' && r.status !== filtroStatus) return false;
      if (q && !r.proveedor.toLowerCase().includes(q) && !r.rifCi.toLowerCase().includes(q) && !r.codigoOc.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [datos, desde, hasta, filtroStatus, busquedaProv]);

  const totales = useMemo(() => {
    let totalBs = 0;
    let pendiente = 0;
    let pendienteBs = 0;
    let reintegrada = 0;
    let reintegradaBs = 0;
    for (const r of filas) {
      totalBs += r.montoBs;
      if (r.status === 'REINTEGRADA') {
        reintegrada += 1;
        reintegradaBs += r.montoBs;
      } else {
        pendiente += 1;
        pendienteBs += r.montoBs;
      }
    }
    const r2 = (n: number) => Math.round(n * 100) / 100;
    return {
      cantidad: filas.length,
      totalBs: r2(totalBs),
      pendiente,
      pendienteBs: r2(pendienteBs),
      reintegrada,
      reintegradaBs: r2(reintegradaBs),
    };
  }, [filas]);

  const indicesActivos = useMemo(
    () => colsActivas.map((on, idx) => (on ? idx : -1)).filter((idx) => idx >= 0),
    [colsActivas],
  );
  const idxStatus = indicesActivos.indexOf(5);

  const tabla: TablaReporte = useMemo(() => {
    const encabezados = indicesActivos.map((idx) => COLUMNAS_DEF[idx]);
    const numeros = indicesActivos
      .map((origIdx, pos) => (origIdx === 4 ? pos : -1))
      .filter((pos) => pos >= 0);
    return {
      encabezados,
      numeros,
      totales: [],
      filas: filas.map((r) => {
        const todas: (string | number)[] = [
          r.codigoOc,
          r.fechaPago,
          r.proveedor,
          r.rifCi,
          r.montoBs,
          r.status,
        ];
        return indicesActivos.map((idx) => todas[idx]);
      }),
    };
  }, [filas, indicesActivos]);

  async function exportarPdfConTarjetas() {
    const [{ jsPDF }, { default: autoTable }, { loadLogoPdfEmpresa, dibujarLogoPdf, anchoLogoPdf }, { previewPdfDoc }] = await Promise.all([
      import('jspdf'),
      import('jspdf-autotable'),
      import('@/shared/lib/pdfLogo'),
      import('@/shared/lib/reportPreview'),
    ]);
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'letter' });
    const W = doc.internal.pageSize.getWidth();
    const M = 36;
    let y = 32;
    const logo = await loadLogoPdfEmpresa().catch(() => null);
    if (logo) dibujarLogoPdf(doc, logo, M, y, 42);
    const tx = logo ? M + anchoLogoPdf(42) + 14 : M;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(217, 119, 6);
    doc.text(`Reintegro de Proveedores · ${empresaNombre || 'Sistema'}`, tx, y + 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`Del ${desde} al ${hasta} · ${filas.length} registro(s) · Status: ${filtroStatus === 'todos' ? 'TODOS' : filtroStatus}`, tx, y + 28);
    y += 54;

    const gap = 10;
    const cardW = (W - M * 2 - gap * 3) / 4;
    const cardH = 50;
    const cards: Array<{ label: string; value: string; sub: string; border: [number, number, number]; text: [number, number, number] }> = [
      { label: 'REGISTROS', value: String(totales.cantidad), sub: `Pend.: ${totales.pendiente} · Reint.: ${totales.reintegrada}`, border: [59, 130, 246], text: [30, 41, 59] },
      { label: 'TOTAL A REINTEGRAR (BS)', value: `Bs ${formatoMonto(totales.totalBs)}`, sub: 'Monto acumulado', border: [147, 51, 234], text: [30, 41, 59] },
      { label: 'PENDIENTE', value: String(totales.pendiente), sub: `Bs ${formatoMonto(totales.pendienteBs)}`, border: [245, 158, 11], text: [180, 83, 9] },
      { label: 'REINTEGRADA', value: String(totales.reintegrada), sub: `Bs ${formatoMonto(totales.reintegradaBs)}`, border: [16, 185, 129], text: [4, 120, 87] },
    ];
    cards.forEach((c, idx) => {
      const cx = M + idx * (cardW + gap);
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(cx, y, cardW, cardH, 3, 3, 'FD');
      doc.setFillColor(...c.border);
      doc.rect(cx, y, cardW, 3, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text(c.label, cx + 8, y + 14);
      doc.setFontSize(11);
      doc.setTextColor(...c.text);
      doc.text(c.value, cx + 8, y + 30);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text(c.sub, cx + 8, y + 43);
    });
    y += cardH + 14;

    autoTable(doc, {
      startY: y,
      margin: { left: M, right: M },
      head: [tabla.encabezados],
      body: tabla.filas.map((f) => f.map((v, idx) => (tabla.numeros.includes(idx) && typeof v === 'number' ? formatoMonto(v) : String(v)))),
      styles: { fontSize: 8, cellPadding: 4 },
      headStyles: { fillColor: [234, 88, 12], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [250, 250, 249] },
      didParseCell: (data) => {
        if (data.section !== 'body') return;
        if (data.column.index === idxStatus) {
          const txt = String(data.cell.raw ?? '');
          data.cell.styles.textColor = txt === 'REINTEGRADA' ? [4, 120, 87] : [180, 83, 9];
          data.cell.styles.fontStyle = 'bold';
        }
      },
    });
    previewPdfDoc(doc, `reintegro-proveedores-${desde}-${hasta}.pdf`);
  }

  async function exportar(tipo: 'pdf' | 'excel' | 'csv') {
    const cabecera: CabeceraReporte = {
      titulo: `Reintegro de Proveedores · ${empresaNombre || 'Sistema'}`,
      rango: { desde, hasta },
      filtros: `Status: ${filtroStatus === 'todos' ? 'TODOS' : filtroStatus}${busquedaProv ? ` · Proveedor: ${busquedaProv}` : ''}`,
      registros: filas.length,
      orientacion: 'horizontal',
      resumen: `Registros: ${totales.cantidad} · Total Bs: ${formatoMonto(totales.totalBs)} · Pendiente: ${totales.pendiente} (Bs ${formatoMonto(totales.pendienteBs)}) · Reintegrada: ${totales.reintegrada} (Bs ${formatoMonto(totales.reintegradaBs)})`,
      totales: { retenidoBs: 0, sinTasa: 0, porMoneda: [] },
    };
    setGenerando(true);
    try {
      if (tipo === 'pdf') await exportarPdfConTarjetas();
      else if (tipo === 'excel') await reporteExcel(tabla, cabecera, config);
      else descargarCsv(tabla, cabecera);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo generar el reporte.', 'error');
    } finally {
      setGenerando(false);
    }
  }

  useEffect(() => { setPagina(1); }, [desde, hasta, filtroStatus, busquedaProv]);

  const POR_PAGINA = 10;
  const totalPaginas = Math.max(1, Math.ceil(tabla.filas.length / POR_PAGINA));
  const paginaActual = Math.min(pagina, totalPaginas);
  const inicioPag = (paginaActual - 1) * POR_PAGINA;
  const filasPagina = tabla.filas.slice(inicioPag, inicioPag + POR_PAGINA);

  return (
    <section className="lfv8-rep-constructor" style={{ minWidth: 0 }}>
      <h2>Reintegro de Proveedores</h2>
      <p className="muted">Control de retenciones pendientes por reintegrar o ya reintegradas por proveedor, vinculadas a órdenes de compra y servicio.</p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '.65rem', margin: '.75rem 0' }}>
        <div className="card" style={{ padding: '.75rem', borderTop: '3px solid #3b82f6', background: 'rgba(59, 130, 246, .07)' }}>
          <div className="muted" style={{ fontSize: '.72rem', fontWeight: 700, color: '#60a5fa' }}>REGISTROS</div>
          <div className="mono" style={{ fontSize: '1.3rem', fontWeight: 800 }}>{totales.cantidad}</div>
          <div className="muted" style={{ fontSize: '.72rem' }}>Pend.: {totales.pendiente} · Reint.: {totales.reintegrada}</div>
        </div>
        <div className="card" style={{ padding: '.75rem', borderTop: '3px solid #a855f7', background: 'rgba(168, 85, 247, .07)' }}>
          <div className="muted" style={{ fontSize: '.72rem', fontWeight: 700, color: '#c084fc' }}>TOTAL A REINTEGRAR (BS)</div>
          <div className="mono" style={{ fontSize: '1.3rem', fontWeight: 800 }}>Bs {formatoMonto(totales.totalBs)}</div>
          <div className="muted" style={{ fontSize: '.72rem' }}>Acumulado filtrado</div>
        </div>
        <div className="card" style={{ padding: '.75rem', borderTop: '3px solid #f59e0b', background: 'rgba(245, 158, 11, .07)' }}>
          <div className="muted" style={{ fontSize: '.72rem', fontWeight: 700, color: '#fbbf24' }}>PENDIENTE</div>
          <div className="mono" style={{ fontSize: '1.3rem', fontWeight: 800 }}>{totales.pendiente}</div>
          <div className="muted" style={{ fontSize: '.72rem' }}>Bs {formatoMonto(totales.pendienteBs)}</div>
        </div>
        <div className="card" style={{ padding: '.75rem', borderTop: '3px solid #10b981', background: 'rgba(16, 185, 129, .07)' }}>
          <div className="muted" style={{ fontSize: '.72rem', fontWeight: 700, color: '#34d399' }}>REINTEGRADA</div>
          <div className="mono" style={{ fontSize: '1.3rem', fontWeight: 800 }}>{totales.reintegrada}</div>
          <div className="muted" style={{ fontSize: '.72rem' }}>Bs {formatoMonto(totales.reintegradaBs)}</div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '.75rem' }}>
        <label>Desde <input type="date" className="input" value={desde} onChange={(e) => setDesde(e.target.value)} /></label>
        <label>Hasta <input type="date" className="input" value={hasta} onChange={(e) => setHasta(e.target.value)} /></label>
        <label>Proveedor / RIF / OC
          <input type="search" className="input" placeholder="Buscar…" value={busquedaProv} onChange={(e) => setBusquedaProv(e.target.value)} />
        </label>
        <label>Status
          <select className="select" value={filtroStatus} onChange={(e) => setFiltroStatus(e.target.value as FiltroStatus)}>
            <option value="todos">Todos</option>
            <option value="PENDIENTE">PENDIENTE</option>
            <option value="REINTEGRADA">REINTEGRADA</option>
          </select>
        </label>
        {(['pdf', 'excel', 'csv'] as const).map((tipo) => (
          <button type="button" className="btn btn-ghost" key={tipo} disabled={generando || !datos || !!error || !filas.length}
            onClick={() => void exportar(tipo)}>{generando ? 'Preparando…' : tipo.toUpperCase()}</button>
        ))}
      </div>

      <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '.75rem' }}>
        <span className="muted" style={{ fontSize: '.78rem', fontWeight: 700 }}>Columnas:</span>
        {COLUMNAS_DEF.map((col, idx) => (
          <label key={col} style={{ display: 'inline-flex', alignItems: 'center', gap: '.25rem', fontSize: '.78rem', cursor: 'pointer', padding: '.2rem .45rem', borderRadius: 6, border: '1px solid rgba(148,163,184,.25)' }}>
            <input
              type="checkbox"
              checked={colsActivas[idx]}
              onChange={() => {
                if (colsActivas[idx] && indicesActivos.length <= 1) return;
                setColsActivas((prev) => prev.map((v, i) => (i === idx ? !v : v)));
              }}
            />
            {col}
          </label>
        ))}
      </div>

      {error && <p role="alert">{error} <button type="button" className="btn btn-ghost" onClick={() => void cargar()}>Reintentar</button></p>}
      {!datos && !error && <CargaModulo tipo="tabla" etiqueta="Cargando reintegros de proveedores…" />}

      <div className="table-wrap" style={{ overflowX: 'auto' }}>
        <table className="table">
          <thead><tr>{tabla.encabezados.map((c) => <th key={c}>{c}</th>)}</tr></thead>
          <tbody>
            {filasPagina.map((f, i) => (
              <tr key={filas[inicioPag + i].id}>
                {f.map((c, j) => (
                  <td key={j}>
                    {j === idxStatus ? (
                      <span className="badge" style={{
                        background: String(c) === 'REINTEGRADA' ? 'rgba(16, 185, 129, .16)' : 'rgba(245, 158, 11, .16)',
                        color: String(c) === 'REINTEGRADA' ? '#10b981' : '#f59e0b',
                        fontWeight: 700,
                      }}>{c}</span>
                    ) : typeof c === 'number' ? formatoMonto(c) : c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {datos && !error && !filas.length && <p className="muted">Sin registros para el rango de fechas y filtros seleccionados.</p>}
      {datos && !error && tabla.filas.length > POR_PAGINA && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '.65rem', gap: '.5rem', flexWrap: 'wrap' }}>
          <span className="muted" style={{ fontSize: '.8rem' }}>
            Mostrando {inicioPag + 1}–{Math.min(inicioPag + POR_PAGINA, tabla.filas.length)} de {tabla.filas.length}
          </span>
          <div style={{ display: 'flex', gap: '.4rem', alignItems: 'center' }}>
            <button type="button" className="btn btn-ghost btn-sm" disabled={paginaActual <= 1} onClick={() => setPagina((p) => Math.max(1, p - 1))}>← Anterior</button>
            <span className="muted" style={{ fontSize: '.8rem' }}>Página {paginaActual} de {totalPaginas}</span>
            <button type="button" className="btn btn-ghost btn-sm" disabled={paginaActual >= totalPaginas} onClick={() => setPagina((p) => Math.min(totalPaginas, p + 1))}>Siguiente →</button>
          </div>
        </div>
      )}
    </section>
  );
}
