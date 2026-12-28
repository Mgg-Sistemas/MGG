import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/shared/lib/supabase';
import { useRealtime } from '@/shared/lib/useRealtime';
import { CargaModulo } from '@/shared/ui/CargaModulo';
import { toast } from '@/shared/ui/Toast';
import type { ConfigRetencion } from '@/modules/libroFiscal/retencionesCalculo';
import { formatoMonto, type TablaReporte } from './reportesRetenciones';
import { descargarCsv, reporteExcel, type CabeceraReporte } from './reportesRetencionesArchivos';

interface OrdenFila {
  id: string;
  codigo?: string | null;
  oc_codigo?: string | null;
  tipo?: string | null;
  estado?: string | null;
  metodo_pago?: string | null;
  fecha_pago?: string | null;
  pago_fecha?: string | null;
  pagado_en?: string | null;
  fecha_pagado?: string | null;
  updated_at?: string | null;
  created_at?: string | null;
  proveedor_id?: string | null;
  proveedor_nombre?: string | null;
  proveedor_rif?: string | null;
  beneficiario_nombre?: string | null;
  beneficiario_rif?: string | null;
  total?: number | null;
  total_bs?: number | null;
  tasa_bcv?: number | null;
  tasa?: number | null;
  iva_monto?: number | null;
  iva_pct?: number | null;
  lleva_iva?: boolean | null;
  con_iva?: boolean | null;
  factura_url?: string | null;
  factura_numero?: string | null;
  facturas?: unknown[] | null;
  retencion_iva?: number | null;
  retencion_islr?: number | null;
  retiene_iva?: boolean | null;
  retiene_islr?: boolean | null;
  [key: string]: unknown;
}

type RetFlag = 'iva' | 'islr' | 'sin';

function fechaIso(v?: string | null): string {
  if (!v) return '';
  return String(v).slice(0, 10);
}

function statusOrden(o: OrdenFila): string {
  const est = String(o.estado ?? '').toLowerCase();
  const met = String(o.metodo_pago ?? '').toLowerCase();
  if (est.includes('pagad') || est.includes('finaliz')) {
    if (met.includes('contado')) return 'Pagada · De contado';
    if (met.includes('credito') || met.includes('crédito')) return 'Pagada · A crédito';
    return 'Pagada';
  }
  if (est.includes('pagar') || est === 'pendiente_pago') return 'Por pagar';
  if (met.includes('credito') || met.includes('crédito')) return 'A crédito';
  if (met.includes('contado')) return 'De contado';
  if (est === 'aprobada' || est === 'comprada' || est === 'recibida') return 'Aprobada';
  return o.estado ? String(o.estado) : '—';
}

function tipoRetencion(o: OrdenFila): { tiene: boolean; etiqueta: string; clave: 'iva' | 'islr' | 'ambas' | 'sin' } {
  const iva = Boolean(o.retiene_iva || (Number(o.retencion_iva) || 0) > 0);
  const islr = Boolean(o.retiene_islr || (Number(o.retencion_islr) || 0) > 0);
  if (iva && islr) return { tiene: true, etiqueta: 'SÍ · IVA + ISLR', clave: 'ambas' };
  if (iva) return { tiene: true, etiqueta: 'SÍ · IVA', clave: 'iva' };
  if (islr) return { tiene: true, etiqueta: 'SÍ · ISLR', clave: 'islr' };
  return { tiene: false, etiqueta: 'NO', clave: 'sin' };
}

function montosBs(o: OrdenFila): { brutoBs: number; impuestoBs: number; netoBs: number; tipoImpuesto: string } {
  const tasa = Number(o.tasa_bcv || o.tasa || 0);
  const totalBs = Number(o.total_bs ?? 0) || (tasa > 0 ? (Number(o.total ?? 0) * tasa) : Number(o.total ?? 0));
  const ivaOrig = Number(o.iva_monto ?? 0);
  const pct = Number(o.iva_pct ?? 16) || 16;
  let impuestoBs = 0;
  let tipoImpuesto = 'Sin impuesto';
  if (ivaOrig > 0) {
    impuestoBs = Number(o.total_bs ?? 0) > 0 && tasa > 0 && Number(o.total ?? 0) > 0
      ? ivaOrig * (totalBs / Number(o.total))
      : (tasa > 0 ? ivaOrig * tasa : ivaOrig);
    tipoImpuesto = `IVA ${pct}%`;
  } else if (o.lleva_iva || o.con_iva || (Number(o.iva_pct ?? 0) > 0)) {
    impuestoBs = totalBs - totalBs / (1 + pct / 100);
    tipoImpuesto = `IVA ${pct}%`;
  }
  const netoBs = Math.round(totalBs * 100) / 100;
  const imp = Math.round(impuestoBs * 100) / 100;
  const brutoBs = Math.round((netoBs - imp) * 100) / 100;
  return { brutoBs, impuestoBs: imp, netoBs, tipoImpuesto };
}

function tieneFactura(o: OrdenFila): boolean {
  return Boolean(
    o.comprobante_tipo === 'factura'
    || o.factura_url
    || o.factura_path
    || o.pago_factura_path
    || o.comprobante_path
    || o.factura_numero
    || (Array.isArray(o.factura_paths) && o.factura_paths.length > 0)
    || (Array.isArray(o.facturas) && o.facturas.length > 0),
  );
}

const COLUMNAS_DEF = [
  'Código OC - SV',
  'Fecha de pago',
  'Nombre proveedor',
  'RIF - CI',
  'Total Bruto (Bs)',
  'Tipo de Impuesto',
  'Impuesto (Bs)',
  'Total Neto (Bs)',
  'Retención',
  'Factura',
  'Status',
] as const;

export function ReporteFacturasSistema({ empresaNombre, config }: { empresaNombre?: string; config: ConfigRetencion | null }) {
  const hoy = new Date().toISOString().slice(0, 10);
  const inicioMes = `${hoy.slice(0, 7)}-01`;
  const [desde, setDesde] = useState(inicioMes);
  const [hasta, setHasta] = useState(hoy);
  const [retFlags, setRetFlags] = useState<Set<RetFlag>>(() => new Set(['iva', 'islr', 'sin']));
  const [filtroStatus, setFiltroStatus] = useState<string>('todos');
  const [colsActivas, setColsActivas] = useState<boolean[]>(() => COLUMNAS_DEF.map(() => true));
  const [pagina, setPagina] = useState(1);
  const [datos, setDatos] = useState<OrdenFila[] | null>(null);
  const [provMap, setProvMap] = useState<Map<string, { nombre: string; rif: string }>>(new Map());
  const [ofertaProvMap, setOfertaProvMap] = useState<Map<string, string>>(new Map());
  const [pagoMap, setPagoMap] = useState<Map<string, string>>(new Map());
  const [error, setError] = useState('');
  const [generando, setGenerando] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const [resOrd, resPagos] = await Promise.all([
        (async () => {
          let r = await supabase
            .from('ordenes')
            .select('*')
            .is('eliminado_en', null)
            .order('created_at', { ascending: false })
            .limit(2000);
          if (r.error && /eliminado_en/i.test(r.error.message ?? '')) {
            r = await supabase
              .from('ordenes')
              .select('*')
              .order('created_at', { ascending: false })
              .limit(2000);
          }
          return r;
        })(),
        supabase.from('tesoreria_movimientos').select('orden_id, fecha, created_at').not('orden_id', 'is', null).order('created_at', { ascending: false }).limit(2000),
      ]);
      if (resOrd.error) throw resOrd.error;
      const ordenes = ((resOrd.data ?? []) as OrdenFila[]).filter((o) => !o.eliminado_en);
      const sinProveedor = ordenes.filter((o) => !o.proveedor_id).map((o) => o.id);
      const proveedorPorOferta = new Map<string, string>();
      for (let i = 0; i < sinProveedor.length; i += 100) {
        const { data, error } = await supabase.from('ofertas_proveedor')
          .select('orden_id, proveedor_id')
          .in('orden_id', sinProveedor.slice(i, i + 100))
          .eq('estado', 'aceptada')
          .order('decidida_en', { ascending: false, nullsFirst: false })
          .order('id');
        if (error) throw error;
        for (const oferta of data ?? []) {
          if (oferta.proveedor_id && !proveedorPorOferta.has(oferta.orden_id)) {
            proveedorPorOferta.set(oferta.orden_id, oferta.proveedor_id);
          }
        }
      }

      const ids = [...new Set(ordenes.flatMap((o) => {
        const id = o.proveedor_id || proveedorPorOferta.get(o.id);
        return id ? [id] : [];
      }))];
      const pMap = new Map<string, { nombre: string; rif: string }>();
      for (let i = 0; i < ids.length; i += 100) {
        const { data, error } = await supabase.from('proveedores')
          .select('id, razon_social, rif')
          .in('id', ids.slice(i, i + 100));
        if (error) throw error;
        for (const p of data ?? []) {
          pMap.set(p.id, { nombre: p.razon_social?.trim() || '', rif: p.rif?.trim() || '' });
        }
      }
      setProvMap(pMap);
      setOfertaProvMap(proveedorPorOferta);
      const tMap = new Map<string, string>();
      for (const t of (resPagos.data ?? []) as Array<{ orden_id?: string | null; fecha?: string | null; created_at?: string | null }>) {
        if (t.orden_id && !tMap.has(t.orden_id)) {
          tMap.set(t.orden_id, fechaIso(t.fecha || t.created_at));
        }
      }
      setPagoMap(tMap);
      setDatos(ordenes);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron leer las órdenes del sistema.');
    }
  }, []);

  useEffect(() => { void cargar(); }, [cargar]);
  useRealtime(['ordenes'], () => { void cargar(); });

  const filas = useMemo(() => {
    const excluidos = new Set(['rechazada', 'cancelada', 'borrador', 'anulada']);
    return (datos ?? []).filter((o) => {
      const est = String(o.estado ?? '').toLowerCase();
      if (excluidos.has(est)) return false;
      const met = String(o.metodo_pago ?? '').toLowerCase();
      const cod = String(o.oc_codigo || o.codigo || '').toUpperCase();
      const esOcOSv = cod.startsWith('OC') || cod.startsWith('CS') || cod.startsWith('SV') || o.tipo === 'servicio';
      if (!esOcOSv) return false;
      const esPermitida = est.includes('pagad') || est.includes('finaliz') || met.includes('credito') || met.includes('crédito');
      if (!esPermitida) return false;
      const f = fechaIso(o.fecha_pago || o.created_at);
      if (desde && f && f < desde) return false;
      if (hasta && f && f > hasta) return false;
      const ret = tipoRetencion(o);
      const coincideRet =
        (ret.clave === 'iva' && retFlags.has('iva'))
        || (ret.clave === 'islr' && retFlags.has('islr'))
        || (ret.clave === 'ambas' && (retFlags.has('iva') || retFlags.has('islr')))
        || (ret.clave === 'sin' && retFlags.has('sin'));
      if (!coincideRet) return false;
      if (filtroStatus !== 'todos' && statusOrden(o) !== filtroStatus) return false;
      return true;
    }).sort((a, b) =>
      (a.oc_codigo || a.codigo || '').localeCompare(b.oc_codigo || b.codigo || '', 'es', { numeric: true }),
    );
  }, [datos, desde, hasta, retFlags, filtroStatus]);

  const statusesDisponibles = useMemo(() => {
    const set = new Set<string>();
    for (const o of datos ?? []) set.add(statusOrden(o));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [datos]);

  const totales = useMemo(() => {
    let totalBs = 0;
    let totalImpuesto = 0;
    let conFactura = 0;
    let conFacturaBs = 0;
    let sinFactura = 0;
    let sinFacturaBs = 0;
    let conRetencion = 0;
    let conRetencionBs = 0;
    let cantOc = 0;
    let cantSv = 0;
    for (const o of filas) {
      const m = montosBs(o);
      const cod = String(o.oc_codigo || o.codigo || '').toUpperCase();
      if (cod.startsWith('OC')) cantOc += 1;
      else cantSv += 1;
      totalBs += m.netoBs;
      totalImpuesto += m.impuestoBs;
      if (tieneFactura(o)) {
        conFactura += 1;
        conFacturaBs += m.netoBs;
      } else {
        sinFactura += 1;
        sinFacturaBs += m.netoBs;
      }
      if (tipoRetencion(o).tiene) {
        conRetencion += 1;
        conRetencionBs += m.netoBs;
      }
    }
    const r2 = (n: number) => Math.round(n * 100) / 100;
    return {
      cantidad: filas.length,
      cantOc,
      cantSv,
      totalBs: r2(totalBs),
      totalImpuesto: r2(totalImpuesto),
      conFactura,
      conFacturaBs: r2(conFacturaBs),
      sinFactura,
      sinFacturaBs: r2(sinFacturaBs),
      conRetencion,
      conRetencionBs: r2(conRetencionBs),
    };
  }, [filas]);

  const indicesActivos = useMemo(
    () => colsActivas.map((on, idx) => (on ? idx : -1)).filter((idx) => idx >= 0),
    [colsActivas],
  );
  const idxRetencion = indicesActivos.indexOf(8);
  const idxFactura = indicesActivos.indexOf(9);
  const idxStatus = indicesActivos.indexOf(10);

  const tabla: TablaReporte = useMemo(() => {
    const encabezados = indicesActivos.map((idx) => COLUMNAS_DEF[idx]);
    const numeros = indicesActivos
      .map((origIdx, pos) => (origIdx === 4 || origIdx === 6 || origIdx === 7 ? pos : -1))
      .filter((pos) => pos >= 0);
    return {
      encabezados,
      numeros,
      totales: [],
      filas: filas.map((o) => {
        const m = montosBs(o);
        const ret = tipoRetencion(o);
        const proveedorId = o.proveedor_id || ofertaProvMap.get(o.id);
        const prov = proveedorId ? provMap.get(proveedorId) : undefined;
        const nombreProv = prov?.nombre || o.proveedor_nombre?.trim() || o.beneficiario_nombre?.trim() || '—';
        const rifProv = prov?.rif || o.proveedor_rif?.trim() || o.beneficiario_rif?.trim() || '—';
        const estOrd = String(o.estado ?? '').toLowerCase();
        const fechaPago = fechaIso(o.fecha_pago || o.pago_fecha || o.pagado_en || o.fecha_pagado)
          || pagoMap.get(o.id)
          || (estOrd.includes('pagad') ? fechaIso(o.updated_at || o.created_at) : '')
          || '—';
        const todas: (string | number)[] = [
          o.oc_codigo || o.codigo || '—',
          fechaPago,
          nombreProv,
          rifProv,
          m.brutoBs,
          m.tipoImpuesto,
          m.impuestoBs > 0 ? m.impuestoBs : 'No (0,00)',
          m.netoBs,
          ret.etiqueta,
          tieneFactura(o) ? 'SÍ' : 'NO',
          statusOrden(o),
        ];
        return indicesActivos.map((idx) => todas[idx]);
      }),
    };
  }, [filas, indicesActivos, provMap, ofertaProvMap, pagoMap]);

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
    doc.text(`Relación de Facturas cargadas por Sistemas · ${empresaNombre || 'Sistema'}`, tx, y + 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    const retTexto = retFlags.size === 3 ? 'TODAS' : Array.from(retFlags).map((x) => x.toUpperCase()).join(', ') || 'NINGUNA';
    doc.text(`Del ${desde} al ${hasta} · ${filas.length} registro(s) · Retención: ${retTexto} · Status: ${filtroStatus === 'todos' ? 'TODOS' : filtroStatus}`, tx, y + 28);
    y += 54;

    // 6 tarjetas resumen con colores
    const gap = 8;
    const cardW = (W - M * 2 - gap * 5) / 6;
    const cardH = 50;
    const cards: Array<{ label: string; value: string; sub: string; border: [number, number, number]; text: [number, number, number] }> = [
      { label: 'REGISTROS', value: String(totales.cantidad), sub: `OC: ${totales.cantOc} · SV: ${totales.cantSv}`, border: [59, 130, 246], text: [30, 41, 59] },
      { label: 'TOTAL EN BS', value: `Bs ${formatoMonto(totales.totalBs)}`, sub: 'Total neto', border: [147, 51, 234], text: [30, 41, 59] },
      { label: 'IMPUESTOS (BS)', value: `Bs ${formatoMonto(totales.totalImpuesto)}`, sub: 'IVA acumulado', border: [245, 158, 11], text: [180, 83, 9] },
      { label: 'CON FACTURA (SÍ)', value: String(totales.conFactura), sub: `Bs ${formatoMonto(totales.conFacturaBs)}`, border: [16, 185, 129], text: [4, 120, 87] },
      { label: 'SIN FACTURA (NO)', value: String(totales.sinFactura), sub: `Bs ${formatoMonto(totales.sinFacturaBs)}`, border: [239, 68, 68], text: [185, 28, 28] },
      { label: 'CON RETENCIÓN', value: String(totales.conRetencion), sub: `Bs ${formatoMonto(totales.conRetencionBs)}`, border: [71, 85, 105], text: [30, 41, 59] },
    ];
    cards.forEach((c, idx) => {
      const cx = M + idx * (cardW + gap);
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(cx, y, cardW, cardH, 3, 3, 'FD');
      doc.setFillColor(...c.border);
      doc.rect(cx, y, cardW, 3, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(100, 116, 139);
      doc.text(c.label, cx + 7, y + 14);
      doc.setFontSize(10.5);
      doc.setTextColor(...c.text);
      doc.text(c.value, cx + 7, y + 30);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(100, 116, 139);
      doc.text(c.sub, cx + 7, y + 43);
    });
    y += cardH + 14;

    autoTable(doc, {
      startY: y,
      margin: { left: M, right: M },
      head: [tabla.encabezados],
      body: tabla.filas.map((f) => f.map((v, idx) => (tabla.numeros.includes(idx) && typeof v === 'number' ? formatoMonto(v) : String(v)))),
      styles: { fontSize: 7.5, cellPadding: 4 },
      headStyles: { fillColor: [234, 88, 12], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [250, 250, 249] },
      didParseCell: (data) => {
        if (data.section !== 'body') return;
        const txt = String(data.cell.raw ?? '');
        if (data.column.index === idxStatus && txt.toLowerCase().includes('pagada')) {
          data.cell.styles.textColor = [4, 120, 87];
          data.cell.styles.fontStyle = 'bold';
        } else if (data.column.index === idxFactura) {
          data.cell.styles.textColor = txt === 'SÍ' ? [4, 120, 87] : [185, 28, 28];
          data.cell.styles.fontStyle = 'bold';
        } else if (data.column.index === idxRetencion) {
          data.cell.styles.textColor = txt.startsWith('SÍ') ? [180, 83, 9] : [185, 28, 28];
          data.cell.styles.fontStyle = 'bold';
        }
      },
    });
    previewPdfDoc(doc, `relacion-facturas-${desde}-${hasta}.pdf`);
  }

  async function exportar(tipo: 'pdf' | 'excel' | 'csv') {
    const retTexto = retFlags.size === 3 ? 'TODAS' : Array.from(retFlags).map((x) => x.toUpperCase()).join(', ') || 'NINGUNA';
    const cabecera: CabeceraReporte = {
      titulo: `Relación de Facturas cargadas por Sistemas · ${empresaNombre || 'Sistema'}`,
      rango: { desde, hasta },
      filtros: `Retención: ${retTexto} · Status: ${filtroStatus === 'todos' ? 'TODOS' : filtroStatus}`,
      registros: filas.length,
      orientacion: 'horizontal',
      resumen: `Total OC/SV: ${totales.cantidad} · Total en Bs: Bs ${formatoMonto(totales.totalBs)} · Total Impuesto: Bs ${formatoMonto(totales.totalImpuesto)}`,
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

  useEffect(() => { setPagina(1); }, [desde, hasta, retFlags, filtroStatus]);

  const POR_PAGINA = 10;
  const totalPaginas = Math.max(1, Math.ceil(tabla.filas.length / POR_PAGINA));
  const paginaActual = Math.min(pagina, totalPaginas);
  const inicioPag = (paginaActual - 1) * POR_PAGINA;
  const filasPagina = tabla.filas.slice(inicioPag, inicioPag + POR_PAGINA);

  return (
    <section className="lfv8-rep-constructor" style={{ minWidth: 0 }}>
      <h2>Relación de Facturas cargadas por Sistemas</h2>
      <p className="muted">Órdenes de compra y servicio registradas en el sistema, con montos en Bs, impuesto, bandera de retención y soporte de factura.</p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '.65rem', margin: '.75rem 0' }}>
        <div className="card" style={{ padding: '.75rem', borderTop: '3px solid #3b82f6', background: 'rgba(59, 130, 246, .07)' }}>
          <div className="muted" style={{ fontSize: '.72rem', fontWeight: 700, color: '#60a5fa' }}>REGISTROS</div>
          <div className="mono" style={{ fontSize: '1.3rem', fontWeight: 800 }}>{totales.cantidad}</div>
          <div className="muted" style={{ fontSize: '.72rem' }}>OC: {totales.cantOc} · SV: {totales.cantSv}</div>
        </div>
        <div className="card" style={{ padding: '.75rem', borderTop: '3px solid #a855f7', background: 'rgba(168, 85, 247, .07)' }}>
          <div className="muted" style={{ fontSize: '.72rem', fontWeight: 700, color: '#c084fc' }}>TOTAL EN BS</div>
          <div className="mono" style={{ fontSize: '1.3rem', fontWeight: 800 }}>Bs {formatoMonto(totales.totalBs)}</div>
          <div className="muted" style={{ fontSize: '.72rem' }}>Total neto</div>
        </div>
        <div className="card" style={{ padding: '.75rem', borderTop: '3px solid #f59e0b', background: 'rgba(245, 158, 11, .07)' }}>
          <div className="muted" style={{ fontSize: '.72rem', fontWeight: 700, color: '#fbbf24' }}>TOTAL IMPUESTOS (BS)</div>
          <div className="mono" style={{ fontSize: '1.3rem', fontWeight: 800 }}>Bs {formatoMonto(totales.totalImpuesto)}</div>
          <div className="muted" style={{ fontSize: '.72rem' }}>IVA acumulado</div>
        </div>
        <div className="card" style={{ padding: '.75rem', borderTop: '3px solid #10b981', background: 'rgba(16, 185, 129, .07)' }}>
          <div className="muted" style={{ fontSize: '.72rem', fontWeight: 700, color: '#34d399' }}>CON FACTURA (SÍ)</div>
          <div className="mono" style={{ fontSize: '1.3rem', fontWeight: 800 }}>{totales.conFactura}</div>
          <div className="muted" style={{ fontSize: '.72rem' }}>Bs {formatoMonto(totales.conFacturaBs)}</div>
        </div>
        <div className="card" style={{ padding: '.75rem', borderTop: '3px solid #ef4444', background: 'rgba(239, 68, 68, .07)' }}>
          <div className="muted" style={{ fontSize: '.72rem', fontWeight: 700, color: '#f87171' }}>SIN FACTURA (NO)</div>
          <div className="mono" style={{ fontSize: '1.3rem', fontWeight: 800 }}>{totales.sinFactura}</div>
          <div className="muted" style={{ fontSize: '.72rem' }}>Bs {formatoMonto(totales.sinFacturaBs)}</div>
        </div>
        <div className="card" style={{ padding: '.75rem', borderTop: '3px solid #64748b', background: 'rgba(100, 116, 139, .07)' }}>
          <div className="muted" style={{ fontSize: '.72rem', fontWeight: 700, color: '#94a3b8' }}>CON RETENCIÓN</div>
          <div className="mono" style={{ fontSize: '1.3rem', fontWeight: 800 }}>{totales.conRetencion}</div>
          <div className="muted" style={{ fontSize: '.72rem' }}>Bs {formatoMonto(totales.conRetencionBs)}</div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '.75rem' }}>
        <label>Desde <input type="date" className="input" value={desde} onChange={(e) => setDesde(e.target.value)} /></label>
        <label>Hasta <input type="date" className="input" value={hasta} onChange={(e) => setHasta(e.target.value)} /></label>
        <div style={{ display: 'flex', gap: '.35rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <span className="muted" style={{ fontSize: '.78rem', fontWeight: 700 }}>Retención:</span>
          {([['iva', 'IVA'], ['islr', 'ISLR'], ['sin', 'Sin retención']] as const).map(([k, lbl]) => (
            <label key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: '.25rem', fontSize: '.78rem', cursor: 'pointer', padding: '.2rem .45rem', borderRadius: 6, border: '1px solid rgba(148,163,184,.25)' }}>
              <input
                type="checkbox"
                checked={retFlags.has(k)}
                onChange={() => setRetFlags((prev) => {
                  const next = new Set(prev);
                  if (next.has(k)) next.delete(k);
                  else next.add(k);
                  return next;
                })}
              />
              {lbl}
            </label>
          ))}
        </div>
        <label>Status
          <select className="select" value={filtroStatus} onChange={(e) => setFiltroStatus(e.target.value)}>
            <option value="todos">Todos</option>
            {statusesDisponibles.map((s) => <option key={s} value={s}>{s}</option>)}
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
      {!datos && !error && <CargaModulo tipo="tabla" etiqueta="Cargando órdenes del sistema…" />}

      <div className="table-wrap" style={{ overflowX: 'auto' }}>
        <table className="table">
          <thead><tr>{tabla.encabezados.map((c) => <th key={c}>{c}</th>)}</tr></thead>
          <tbody>
            {filasPagina.map((f, i) => (
              <tr key={filas[inicioPag + i].id}>
                {f.map((c, j) => (
                  <td key={j}>
                    {j === idxRetencion ? (
                      <span className="badge" style={{
                        background: String(c).startsWith('SÍ') ? 'rgba(245, 158, 11, .16)' : 'rgba(148, 163, 184, .14)',
                        color: String(c).startsWith('SÍ') ? '#f59e0b' : 'inherit',
                        fontWeight: 700,
                      }}>{c}</span>
                    ) : j === idxStatus && String(c).toLowerCase().includes('pagada') ? (
                      <span style={{ color: '#10b981', fontWeight: 700 }}>{c}</span>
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
