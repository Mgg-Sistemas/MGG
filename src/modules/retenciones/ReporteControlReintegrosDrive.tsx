import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/shared/lib/supabase';
import { useRealtime } from '@/shared/lib/useRealtime';
import { CargaModulo } from '@/shared/ui/CargaModulo';
import { toast } from '@/shared/ui/Toast';
import type { ConfigRetencion } from '@/modules/libroFiscal/retencionesCalculo';
import { listRetenciones } from '@/modules/libroFiscal/retencionesFiscal.repository';
import { cargarOrdenesEsperandoReintegro } from '@/modules/conciliacion/conciliacionEntradas';
import { listarReintegrosRetenciones, TABLA_REINTEGROS_RETENCIONES } from './reintegrosRetenciones.repository';
import { claveReintegro, type ReintegroRetencion } from './reintegrosRetenciones';
import { formatoMonto, type TablaReporte } from './reportesRetenciones';
import { descargarCsv, reporteExcel, type CabeceraReporte } from './reportesRetencionesArchivos';
import {
  cruzarReintegrosDrive,
  registrosDriveDeSistema,
  type EstadoCruce,
  type EstatusDrive,
  type HojaDrive,
  type OrdenSistemaCruce,
  type OrigenRetencionCruce,
  type ReintegroSistemaCruce,
  type SistemaDrive,
} from './controlReintegrosDrive';

type FiltroHoja = 'todas' | HojaDrive;
type FiltroEstatus = 'todos' | EstatusDrive;
type FiltroCruce =
  | 'todos'
  | 'oc_externa'
  | 'sin_oc_externa'
  | 'oc_no_encontrada'
  | 'interno'
  | 'diferencia';

interface OrdenRaw {
  id: string;
  codigo?: string | null;
  oc_codigo?: string | null;
  estado?: string | null;
  pagada_en?: string | null;
  proveedor_id?: string | null;
  factura_numero?: string | null;
  total?: number | string | null;
  total_bs?: number | string | null;
  tasa?: number | string | null;
  tasa_bcv?: number | string | null;
  eliminado_en?: string | null;
}

const COLUMNAS_DEF = [
  'ID Control',            // 0
  'Sede / Hoja',           // 1
  'OC (Drive)',            // 2
  'N° Factura / Control',  // 3
  'Proveedor (Drive)',     // 4
  'Fecha Pago (Drive)',    // 5
  'Monto Factura (Bs)',    // 6
  'Total Retenciones (Bs)',// 7
  'Monto Reint. Drive (Bs)',// 8
  'Estatus Drive',         // 9
  'Origen Retención',      // 10
  'OC Sistema',            // 11
  'Estado OC (Sis.)',      // 12
  'Fecha Pago (Sis.)',     // 13
  'Total OC (Bs)',         // 14
  'Reint. Sistema (Bs)',   // 15
  'Estatus Reint. (Sis.)', // 16
  'Cruce',                 // 17
  'Criterio',              // 18
  'Dif. (Bs)',             // 19
] as const;

const COL_DEFAULT = [
  true,  // 0 ID Control
  true,  // 1 Sede / Hoja
  true,  // 2 OC (Drive)
  true,  // 3 N° Factura / Control
  true,  // 4 Proveedor (Drive)
  false, // 5 Fecha Pago (Drive)
  true,  // 6 Monto Factura (Bs)
  true,  // 7 Total Retenciones (Bs)
  true,  // 8 Monto Reint. Drive (Bs)
  true,  // 9 Estatus Drive
  true,  // 10 Origen Retención
  true,  // 11 OC Sistema
  true,  // 12 Estado OC (Sis.)
  false, // 13 Fecha Pago (Sis.)
  true,  // 14 Total OC (Bs)
  false, // 15 Reint. Sistema (Bs)
  false, // 16 Estatus Reint. (Sis.)
  true,  // 17 Cruce
  true,  // 18 Criterio
  true,  // 19 Dif. (Bs)
];

const NUM_ORIG = new Set([6, 7, 8, 14, 15, 19]);

function fechaIso(v?: string | null): string {
  if (!v) return '';
  return String(v).slice(0, 10);
}

function montoOrdenBs(o: OrdenRaw): number {
  const tasa = Number(o.tasa_bcv || o.tasa || 0);
  const totalBs = Number(o.total_bs ?? 0) || (tasa > 0 ? (Number(o.total ?? 0) * tasa) : Number(o.total ?? 0));
  return Math.round(totalBs * 100) / 100;
}

function colorCruce(estado: EstadoCruce): { bg: string; fg: string } {
  if (estado === 'coincide_pendiente' || estado === 'coincide_reintegrada' || estado === 'externo_oc_encontrada') {
    return { bg: 'rgba(16, 185, 129, .16)', fg: '#10b981' };
  }
  if (estado === 'diferencia_estatus' || estado === 'diferencia_monto' || estado === 'externo_sin_oc') {
    return { bg: 'rgba(245, 158, 11, .16)', fg: '#f59e0b' };
  }
  return { bg: 'rgba(239, 68, 68, .16)', fg: '#ef4444' };
}

function colorOrigen(origen: OrigenRetencionCruce): { bg: string; fg: string } {
  return origen === 'SISTEMA EXTERNO'
    ? { bg: 'rgba(168, 85, 247, .16)', fg: '#c084fc' }
    : { bg: 'rgba(16, 185, 129, .16)', fg: '#10b981' };
}

async function leerOrdenesSistema(): Promise<OrdenRaw[]> {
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
  if (r.error) throw r.error;
  return ((r.data ?? []) as OrdenRaw[]).filter((o) => !o.eliminado_en);
}

export function ReporteControlReintegrosDrive({
  sistema,
  empresaNombre,
  config,
}: {
  sistema: SistemaDrive;
  empresaNombre?: string;
  config: ConfigRetencion | null;
}) {
  const driveBase = useMemo(() => registrosDriveDeSistema(sistema), [sistema]);
  const [filtroHoja, setFiltroHoja] = useState<FiltroHoja>('todas');
  const [filtroEstatus, setFiltroEstatus] = useState<FiltroEstatus>('todos');
  const [filtroCruce, setFiltroCruce] = useState<FiltroCruce>('todos');
  const [busqueda, setBusqueda] = useState('');
  const [colsActivas, setColsActivas] = useState<boolean[]>(() => [...COL_DEFAULT]);
  const [pagina, setPagina] = useState(1);
  const [sistemaRows, setSistemaRows] = useState<ReintegroSistemaCruce[] | null>(null);
  const [ordenesRows, setOrdenesRows] = useState<OrdenSistemaCruce[] | null>(null);
  const [error, setError] = useState('');
  const [generando, setGenerando] = useState(false);

  const cargar = useCallback(async () => {
    try {
      // Leemos todos los reintegros del sistema + todas las órdenes para validar cada OC del Drive
      // y marcar como «SISTEMA EXTERNO» las retenciones que no están registradas en el sistema.
      const [guardados, pendientesOrd, retenciones, ordenesLista, resPagos] = await Promise.all([
        listarReintegrosRetenciones(),
        cargarOrdenesEsperandoReintegro().catch(() => []),
        listRetenciones({ direccion: 'practicada' }).catch(() => []),
        leerOrdenesSistema(),
        supabase
          .from('tesoreria_movimientos')
          .select('orden_id, fecha, created_at')
          .not('orden_id', 'is', null)
          .order('created_at', { ascending: false })
          .limit(2000),
      ]);

      const combinados = new Map<string, ReintegroRetencion>();
      for (const r of guardados) {
        combinados.set(claveReintegro(r), r);
      }
      for (const o of pendientesOrd) {
        const cand: ReintegroRetencion = {
          id: o.id,
          empresaId: sistema === 'MGG' ? 'mgg' : 'empresa-golden-touch',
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

      const ordenMap = new Map<string, OrdenRaw>();
      for (const o of ordenesLista) ordenMap.set(o.id, o);

      // Si algún reintegro apunta a una orden fuera del último lote de 2000, la traemos por id.
      const ordenIdsFaltantes = Array.from(new Set(
        Array.from(combinados.values())
          .map((r) => r.ordenId)
          .filter((id): id is string => Boolean(id && !ordenMap.has(id))),
      ));
      for (let i = 0; i < ordenIdsFaltantes.length; i += 100) {
        const { data, error: errOrd } = await supabase
          .from('ordenes')
          .select('*')
          .in('id', ordenIdsFaltantes.slice(i, i + 100));
        if (errOrd) throw errOrd;
        for (const o of (data ?? []) as OrdenRaw[]) {
          ordenMap.set(o.id, o);
          ordenesLista.push(o);
        }
      }

      const pagoMap = new Map<string, string>();
      for (const m of (resPagos.data ?? []) as Array<{ orden_id?: string | null; fecha?: string | null; created_at?: string | null }>) {
        if (m.orden_id && !pagoMap.has(m.orden_id)) {
          const f = fechaIso(m.fecha || m.created_at);
          if (f) pagoMap.set(m.orden_id, f);
        }
      }

      const sinProveedor = ordenesLista.filter((o) => !o.proveedor_id).map((o) => o.id);
      const proveedorPorOferta = new Map<string, string>();
      for (let i = 0; i < sinProveedor.length; i += 100) {
        const { data } = await supabase
          .from('ofertas_proveedor')
          .select('orden_id, proveedor_id')
          .in('orden_id', sinProveedor.slice(i, i + 100))
          .eq('estado', 'aceptada')
          .order('decidida_en', { ascending: false, nullsFirst: false })
          .order('id');
        for (const ofe of (data ?? []) as Array<{ orden_id?: string | null; proveedor_id?: string | null }>) {
          if (ofe.orden_id && ofe.proveedor_id && !proveedorPorOferta.has(ofe.orden_id)) {
            proveedorPorOferta.set(ofe.orden_id, ofe.proveedor_id);
          }
        }
      }

      const proveedorIds = Array.from(new Set(
        ordenesLista.flatMap((o) => {
          const id = o.proveedor_id || proveedorPorOferta.get(o.id);
          return id ? [id] : [];
        }),
      ));
      const provMap = new Map<string, { nombre: string; rif: string | null }>();
      for (let i = 0; i < proveedorIds.length; i += 100) {
        const { data } = await supabase
          .from('proveedores')
          .select('id, nombre:razon_social, rif')
          .in('id', proveedorIds.slice(i, i + 100));
        for (const p of (data ?? []) as Array<{ id: string; nombre: string; rif: string | null }>) {
          provMap.set(p.id, { nombre: p.nombre || '', rif: p.rif });
        }
      }

      const ordenesCruce: OrdenSistemaCruce[] = ordenesLista.map((o) => {
        const provId = o.proveedor_id || proveedorPorOferta.get(o.id) || '';
        const prov = provId ? provMap.get(provId) : undefined;
        return {
          id: o.id,
          codigoOc: o.oc_codigo || o.codigo || '',
          estado: o.estado || '—',
          fechaPago: fechaIso(o.pagada_en || pagoMap.get(o.id)) || '—',
          proveedor: prov?.nombre || '—',
          proveedorRif: prov?.rif || '—',
          facturaNumero: o.factura_numero || '',
          montoBs: montoOrdenBs(o),
        };
      });

      const lista: ReintegroSistemaCruce[] = Array.from(combinados.values()).map((r) => {
        const ord = r.ordenId ? ordenMap.get(r.ordenId) : undefined;
        const provId = ord ? (ord.proveedor_id || proveedorPorOferta.get(ord.id) || '') : '';
        const prov = provId ? provMap.get(provId) : undefined;
        const codigosFiscales = r.documentoId ? codigosPorDocumento.get(r.documentoId) : undefined;
        const status: ReintegroSistemaCruce['status'] = r.estado === 'reintegrado'
          ? 'REINTEGRADA'
          : r.estado === 'por_verificar'
            ? 'POR_VERIFICAR'
            : 'PENDIENTE';
        return {
          id: r.id,
          codigoOc: ord?.oc_codigo || r.codigoOc || (codigosFiscales?.size ? [...codigosFiscales].sort().join(' / ') : '') || (ord?.codigo && /^(OC|CS|SV)-/i.test(ord.codigo) ? ord.codigo : '') || '',
          facturas: Array.isArray(r.facturas) ? r.facturas.filter(Boolean) : [],
          proveedor: r.proveedor || prov?.nombre || '—',
          proveedorRif: r.proveedorRif || prov?.rif || '—',
          numeroComprobante: r.numeroComprobante || '',
          fechaPago: fechaIso(r.fechaReintegro || ord?.pagada_en || (ord ? pagoMap.get(ord.id) : null) || r.fechaEmision || r.registradoEn) || '—',
          montoBs: Math.round((Number(r.montoBs) || 0) * 100) / 100,
          status,
          origen: r.empresaId || '',
        };
      });

      setSistemaRows(lista);
      setOrdenesRows(ordenesCruce);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron leer las órdenes ni los reintegros del sistema.');
    }
  }, [sistema]);

  useEffect(() => { void cargar(); }, [cargar]);
  useRealtime([TABLA_REINTEGROS_RETENCIONES, 'ordenes'], () => { void cargar(); });

  const resultado = useMemo(
    () => cruzarReintegrosDrive(driveBase, sistemaRows ?? [], ordenesRows ?? []),
    [driveBase, sistemaRows, ordenesRows],
  );

  const filasFiltradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return resultado.filas.filter((f) => {
      if (filtroHoja !== 'todas' && f.drive.hoja !== filtroHoja) return false;
      if (filtroEstatus !== 'todos' && f.drive.estatus !== filtroEstatus) return false;
      if (filtroCruce === 'oc_externa' && f.estadoCruce !== 'externo_oc_encontrada') return false;
      if (filtroCruce === 'sin_oc_externa' && f.estadoCruce !== 'externo_sin_oc') return false;
      if (filtroCruce === 'oc_no_encontrada' && f.estadoCruce !== 'externo_oc_no_encontrada' && f.estadoCruce !== 'no_en_sistema') return false;
      if (filtroCruce === 'interno' && f.origenRetencion !== 'SISTEMA INTERNO') return false;
      if (filtroCruce === 'diferencia' && f.estadoCruce !== 'diferencia_estatus' && f.estadoCruce !== 'diferencia_monto') return false;
      if (q) {
        const hay = [
          f.drive.idControl,
          f.drive.codigoOc,
          f.drive.facturaControlRaw,
          f.drive.proveedor,
          f.drive.hojaLabel,
          f.origenRetencion,
          f.sistema?.codigoOc ?? '',
          f.ordenSistema?.codigoOc ?? '',
          f.ordenSistema?.proveedor ?? '',
          f.ordenSistema?.estado ?? '',
        ].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [resultado.filas, filtroHoja, filtroEstatus, filtroCruce, busqueda]);

  const soloSistemaFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return resultado.soloEnSistemaPendientes.filter((s) => {
      if (!q) return true;
      const hay = [s.codigoOc, s.facturas.join(' '), s.proveedor, s.proveedorRif, s.numeroComprobante].join(' ').toLowerCase();
      return hay.includes(q);
    });
  }, [resultado.soloEnSistemaPendientes, busqueda]);

  const totales = useMemo(() => {
    let totalDriveReintBs = 0;
    let totalDriveRetBs = 0;
    let pendDrive = 0;
    let cerrDrive = 0;
    let ocValidadas = 0;
    let externos = 0;
    let alertas = 0;
    for (const f of filasFiltradas) {
      totalDriveReintBs += f.drive.montoReintegrarBs;
      totalDriveRetBs += f.drive.totalRetencionesBs;
      if (f.drive.estatus === 'Reintegrado / Cerrado') cerrDrive += 1;
      else pendDrive += 1;
      if (f.ordenSistema || f.sistema) ocValidadas += 1;
      if (f.origenRetencion === 'SISTEMA EXTERNO') externos += 1;
      if (
        f.estadoCruce === 'diferencia_estatus'
        || f.estadoCruce === 'diferencia_monto'
        || f.estadoCruce === 'externo_oc_no_encontrada'
        || f.estadoCruce === 'no_en_sistema'
      ) {
        alertas += 1;
      }
    }
    const soloSysBs = soloSistemaFiltrados.reduce((a, s) => a + s.montoBs, 0);
    const r2 = (n: number) => Math.round(n * 100) / 100;
    return {
      cantidadDrive: filasFiltradas.length,
      pendDrive,
      cerrDrive,
      totalDriveReintBs: r2(totalDriveReintBs),
      totalDriveRetBs: r2(totalDriveRetBs),
      ocValidadas,
      externos,
      alertas,
      soloSysCount: soloSistemaFiltrados.length,
      soloSysBs: r2(soloSysBs),
    };
  }, [filasFiltradas, soloSistemaFiltrados]);

  const indicesActivos = useMemo(
    () => colsActivas.map((on, idx) => (on ? idx : -1)).filter((idx) => idx >= 0),
    [colsActivas],
  );
  const idxEstatusDrive = indicesActivos.indexOf(9);
  const idxOrigen = indicesActivos.indexOf(10);
  const idxEstatusSys = indicesActivos.indexOf(16);
  const idxCruce = indicesActivos.indexOf(17);

  const tabla: TablaReporte = useMemo(() => {
    const encabezados = indicesActivos.map((idx) => COLUMNAS_DEF[idx]);
    const numeros = indicesActivos
      .map((origIdx, pos) => (NUM_ORIG.has(origIdx) ? pos : -1))
      .filter((pos) => pos >= 0);
    return {
      encabezados,
      numeros,
      totales: [],
      filas: filasFiltradas.map((f) => {
        const todas: (string | number)[] = [
          f.drive.idControl,
          f.drive.hojaLabel,
          f.drive.codigoOc,
          f.drive.facturaControlRaw,
          f.drive.proveedor,
          f.drive.fechaPago || '—',
          f.drive.montoFacturaBs,
          f.drive.totalRetencionesBs,
          f.drive.montoReintegrarBs,
          f.drive.estatus,
          f.origenRetencion,
          f.ordenSistema?.codigoOc || f.sistema?.codigoOc || '—',
          f.ordenSistema?.estado || '—',
          f.ordenSistema?.fechaPago || f.sistema?.fechaPago || '—',
          f.ordenSistema && f.ordenSistema.montoBs > 0 ? f.ordenSistema.montoBs : '—',
          f.sistema ? f.sistema.montoBs : '—',
          f.sistema ? f.sistema.status : '—',
          f.etiquetaCruce,
          f.criterioMatch,
          f.diferenciaMontoBs != null ? f.diferenciaMontoBs : '—',
        ];
        return indicesActivos.map((idx) => todas[idx]);
      }),
    };
  }, [filasFiltradas, indicesActivos]);

  async function exportarPdfConTarjetas() {
    const [{ jsPDF }, { default: autoTable }, { loadLogoPdfEmpresa, dibujarLogoPdf, anchoLogoPdf }, { previewPdfDoc }] = await Promise.all([
      import('jspdf'),
      import('jspdf-autotable'),
      import('@/shared/lib/pdfLogo'),
      import('@/shared/lib/reportPreview'),
    ]);
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'letter' });
    const W = doc.internal.pageSize.getWidth();
    const M = 28;
    let y = 26;
    const logo = await loadLogoPdfEmpresa().catch(() => null);
    if (logo) dibujarLogoPdf(doc, logo, M, y, 38);
    const tx = logo ? M + anchoLogoPdf(38) + 12 : M;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(217, 119, 6);
    doc.text(`CONTROL DE REINTEGROS - DRIVE · ${empresaNombre || sistema}`, tx, y + 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(100, 116, 139);
    const subtituloSistema = sistema === 'GT'
      ? 'Hojas: GT (0 reg.) + GT La Guaira (8 reg.) · Validado contra OC · Retenciones externas: SISTEMA EXTERNO'
      : 'Hoja: Mineral Group Guayana (8 reg.) · Validado contra OC · Retenciones externas: SISTEMA EXTERNO';
    doc.text(`${subtituloSistema} · Filtrado: ${filasFiltradas.length} registro(s)`, tx, y + 26);
    y += 48;

    const gap = 7;
    const cardW = (W - M * 2 - gap * 5) / 6;
    const cardH = 44;
    const cards: Array<{ label: string; value: string; sub: string; border: [number, number, number]; text: [number, number, number] }> = [
      { label: 'REGISTROS DRIVE', value: String(totales.cantidadDrive), sub: `Pend: ${totales.pendDrive} · Cerr: ${totales.cerrDrive}`, border: [59, 130, 246], text: [30, 41, 59] },
      { label: 'REINT. DRIVE (BS)', value: `Bs ${formatoMonto(totales.totalDriveReintBs)}`, sub: `Ret: Bs ${formatoMonto(totales.totalDriveRetBs)}`, border: [147, 51, 234], text: [30, 41, 59] },
      { label: 'OC VALIDADAS', value: String(totales.ocValidadas), sub: 'Halladas en sistema', border: [16, 185, 129], text: [4, 120, 87] },
      { label: 'SISTEMA EXTERNO', value: String(totales.externos), sub: 'Retención externa', border: [168, 85, 247], text: [107, 33, 168] },
      { label: 'ALERTAS / DIF.', value: String(totales.alertas), sub: 'Dif. o OC faltante', border: [239, 68, 68], text: [185, 28, 28] },
      { label: 'SOLO SISTEMA (P)', value: String(totales.soloSysCount), sub: `Bs ${formatoMonto(totales.soloSysBs)}`, border: [71, 85, 105], text: [30, 41, 59] },
    ];
    cards.forEach((c, idx) => {
      const cx = M + idx * (cardW + gap);
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(cx, y, cardW, cardH, 3, 3, 'FD');
      doc.setFillColor(...c.border);
      doc.rect(cx, y, cardW, 3, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.8);
      doc.setTextColor(100, 116, 139);
      doc.text(c.label, cx + 6, y + 13);
      doc.setFontSize(9.2);
      doc.setTextColor(...c.text);
      doc.text(c.value, cx + 6, y + 27);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.8);
      doc.setTextColor(100, 116, 139);
      doc.text(c.sub, cx + 6, y + 39);
    });
    y += cardH + 12;

    autoTable(doc, {
      startY: y,
      margin: { left: M, right: M },
      head: [tabla.encabezados],
      body: tabla.filas.map((f) => f.map((v, idx) => (tabla.numeros.includes(idx) && typeof v === 'number' ? formatoMonto(v) : String(v)))),
      styles: { fontSize: 6.1, cellPadding: 2.8 },
      headStyles: { fillColor: [234, 88, 12], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [250, 250, 249] },
      didParseCell: (data) => {
        if (data.section !== 'body') return;
        const txt = String(data.cell.raw ?? '');
        if (data.column.index === idxOrigen) {
          data.cell.styles.textColor = txt === 'SISTEMA EXTERNO' ? [107, 33, 168] : [4, 120, 87];
          data.cell.styles.fontStyle = 'bold';
        } else if (data.column.index === idxCruce) {
          if (txt.startsWith('Coincide') || txt.startsWith('OC encontrada')) data.cell.styles.textColor = [4, 120, 87];
          else if (txt.startsWith('Diferencia') || txt.startsWith('S/OC')) data.cell.styles.textColor = [180, 83, 9];
          else data.cell.styles.textColor = [185, 28, 28];
          data.cell.styles.fontStyle = 'bold';
        }
      },
    });

    if (soloSistemaFiltrados.length > 0) {
      const lastY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y + 60;
      let nextY = lastY + 18;
      if (nextY > doc.internal.pageSize.getHeight() - 70) {
        doc.addPage();
        nextY = 36;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(30, 41, 59);
      doc.text(`Pendientes en sistema NO registrados en Drive (${soloSistemaFiltrados.length})`, M, nextY);
      autoTable(doc, {
        startY: nextY + 6,
        margin: { left: M, right: M },
        head: [['OC / SV', 'Facturas', 'Proveedor', 'RIF / CI', 'Fecha', 'Monto (Bs)', 'Status']],
        body: soloSistemaFiltrados.map((s) => [
          s.codigoOc || '—',
          s.facturas.join(', ') || '—',
          s.proveedor,
          s.proveedorRif,
          s.fechaPago,
          formatoMonto(s.montoBs),
          s.status,
        ]),
        styles: { fontSize: 6.8, cellPadding: 3 },
        headStyles: { fillColor: [51, 65, 85], textColor: 255, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [248, 250, 252] },
      });
    }

    previewPdfDoc(doc, `control-reintegros-drive-${sistema.toLowerCase()}.pdf`);
  }

  async function exportar(tipo: 'pdf' | 'excel' | 'csv') {
    const hoy = new Date().toISOString().slice(0, 10);
    const cabecera: CabeceraReporte = {
      titulo: `CONTROL DE REINTEGROS - DRIVE · ${empresaNombre || sistema}`,
      rango: { desde: '2026-11-01', hasta: hoy },
      filtros: `Sistema: ${sistema} · Hoja: ${filtroHoja} · Estatus Drive: ${filtroEstatus} · Cruce: ${filtroCruce}`,
      registros: filasFiltradas.length,
      orientacion: 'horizontal',
      resumen: `Drive: ${totales.cantidadDrive} (Bs ${formatoMonto(totales.totalDriveReintBs)}) · OC validadas: ${totales.ocValidadas} · SISTEMA EXTERNO: ${totales.externos} · Alertas/Dif.: ${totales.alertas} · Solo en sistema pend.: ${totales.soloSysCount} (Bs ${formatoMonto(totales.soloSysBs)})`,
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

  useEffect(() => { setPagina(1); }, [filtroHoja, filtroEstatus, filtroCruce, busqueda]);

  const POR_PAGINA = 10;
  const totalPaginas = Math.max(1, Math.ceil(tabla.filas.length / POR_PAGINA));
  const paginaActual = Math.min(pagina, totalPaginas);
  const inicioPag = (paginaActual - 1) * POR_PAGINA;
  const filasPagina = tabla.filas.slice(inicioPag, inicioPag + POR_PAGINA);

  return (
    <section className="lfv8-rep-constructor" style={{ minWidth: 0 }}>
      <h2>CONTROL DE REINTEGROS - DRIVE</h2>
      <p className="muted">
        {sistema === 'GT'
          ? 'Cruce en vivo de las hojas «Control de Reintegros -GT» (0 reg.) y «Control de Reintegros -GT La G» (8 reg.) contra las órdenes (OC) y reintegros de Golden Touch.'
          : 'Cruce en vivo de la hoja «Control de Reintegros - MINERAL» (8 reg.) contra las órdenes (OC) y reintegros de Mineral Group Guayana.'}
        {' '}Las retenciones que no figuran en el sistema se identifican como <strong>SISTEMA EXTERNO</strong>. Todos los importes se muestran en <strong>Bs</strong>.
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '.6rem', margin: '.75rem 0' }}>
        <div className="card" style={{ padding: '.75rem', borderTop: '3px solid #3b82f6', background: 'rgba(59, 130, 246, .07)' }}>
          <div className="muted" style={{ fontSize: '.7rem', fontWeight: 700, color: '#60a5fa' }}>REGISTROS DRIVE</div>
          <div className="mono" style={{ fontSize: '1.25rem', fontWeight: 800 }}>{totales.cantidadDrive}</div>
          <div className="muted" style={{ fontSize: '.7rem' }}>Pend: {totales.pendDrive} · Cerr: {totales.cerrDrive}</div>
        </div>
        <div className="card" style={{ padding: '.75rem', borderTop: '3px solid #a855f7', background: 'rgba(168, 85, 247, .07)' }}>
          <div className="muted" style={{ fontSize: '.7rem', fontWeight: 700, color: '#c084fc' }}>REINT. DRIVE (BS)</div>
          <div className="mono" style={{ fontSize: '1.2rem', fontWeight: 800 }}>Bs {formatoMonto(totales.totalDriveReintBs)}</div>
          <div className="muted" style={{ fontSize: '.7rem' }}>Ret.: Bs {formatoMonto(totales.totalDriveRetBs)}</div>
        </div>
        <div className="card" style={{ padding: '.75rem', borderTop: '3px solid #10b981', background: 'rgba(16, 185, 129, .07)' }}>
          <div className="muted" style={{ fontSize: '.7rem', fontWeight: 700, color: '#34d399' }}>OC VALIDADAS</div>
          <div className="mono" style={{ fontSize: '1.25rem', fontWeight: 800 }}>{totales.ocValidadas}</div>
          <div className="muted" style={{ fontSize: '.7rem' }}>Halladas en sistema</div>
        </div>
        <div className="card" style={{ padding: '.75rem', borderTop: '3px solid #c084fc', background: 'rgba(192, 132, 252, .08)' }}>
          <div className="muted" style={{ fontSize: '.7rem', fontWeight: 700, color: '#c084fc' }}>SISTEMA EXTERNO</div>
          <div className="mono" style={{ fontSize: '1.25rem', fontWeight: 800 }}>{totales.externos}</div>
          <div className="muted" style={{ fontSize: '.7rem' }}>Retención fuera del sistema</div>
        </div>
        <div className="card" style={{ padding: '.75rem', borderTop: '3px solid #ef4444', background: 'rgba(239, 68, 68, .07)' }}>
          <div className="muted" style={{ fontSize: '.7rem', fontWeight: 700, color: '#f87171' }}>ALERTAS / DIF.</div>
          <div className="mono" style={{ fontSize: '1.25rem', fontWeight: 800 }}>{totales.alertas}</div>
          <div className="muted" style={{ fontSize: '.7rem' }}>Dif. o OC faltante</div>
        </div>
        <div className="card" style={{ padding: '.75rem', borderTop: '3px solid #64748b', background: 'rgba(100, 116, 139, .07)' }}>
          <div className="muted" style={{ fontSize: '.7rem', fontWeight: 700, color: '#94a3b8' }}>SOLO EN SISTEMA (PEND.)</div>
          <div className="mono" style={{ fontSize: '1.25rem', fontWeight: 800 }}>{totales.soloSysCount}</div>
          <div className="muted" style={{ fontSize: '.7rem' }}>Bs {formatoMonto(totales.soloSysBs)}</div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '.7rem' }}>
        {sistema === 'GT' && (
          <label>Hoja
            <select className="select" value={filtroHoja} onChange={(e) => setFiltroHoja(e.target.value as FiltroHoja)}>
              <option value="todas">Todas (GT + La Guaira)</option>
              <option value="GT">Golden Touch (0)</option>
              <option value="GT_LA_GUAIRA">GT La Guaira (8)</option>
            </select>
          </label>
        )}
        <label>Estatus Drive
          <select className="select" value={filtroEstatus} onChange={(e) => setFiltroEstatus(e.target.value as FiltroEstatus)}>
            <option value="todos">Todos</option>
            <option value="En gestión de cobro">En gestión de cobro</option>
            <option value="Reintegrado / Cerrado">Reintegrado / Cerrado</option>
          </select>
        </label>
        <label>Cruce
          <select className="select" value={filtroCruce} onChange={(e) => setFiltroCruce(e.target.value as FiltroCruce)}>
            <option value="todos">Todos</option>
            <option value="oc_externa">OC encontrada · SISTEMA EXTERNO</option>
            <option value="sin_oc_externa">S/OC · SISTEMA EXTERNO</option>
            <option value="oc_no_encontrada">OC no encontrada · SISTEMA EXTERNO</option>
            <option value="interno">En sistema interno (Ret.)</option>
            <option value="diferencia">Con diferencia (estatus/monto)</option>
          </select>
        </label>
        <label>Buscar
          <input type="search" className="input" placeholder="REI / OC / Factura / Proveedor" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
        </label>
        {(['pdf', 'excel', 'csv'] as const).map((tipo) => (
          <button type="button" className="btn btn-ghost" key={tipo} disabled={generando || !sistemaRows || !!error}
            onClick={() => void exportar(tipo)}>{generando ? 'Preparando…' : tipo.toUpperCase()}</button>
        ))}
      </div>

      <div style={{ display: 'flex', gap: '.35rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '.7rem' }}>
        <span className="muted" style={{ fontSize: '.76rem', fontWeight: 700 }}>Columnas:</span>
        {COLUMNAS_DEF.map((col, idx) => (
          <label key={col} style={{ display: 'inline-flex', alignItems: 'center', gap: '.25rem', fontSize: '.74rem', cursor: 'pointer', padding: '.18rem .4rem', borderRadius: 6, border: '1px solid rgba(148,163,184,.25)' }}>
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
      {!sistemaRows && !error && <CargaModulo tipo="tabla" etiqueta="Validando OC y cruzando Drive contra el sistema…" />}

      <div className="table-wrap" style={{ overflowX: 'auto' }}>
        <table className="table">
          <thead><tr>{tabla.encabezados.map((c) => <th key={c}>{c}</th>)}</tr></thead>
          <tbody>
            {filasPagina.map((f, i) => {
              const item = filasFiltradas[inicioPag + i];
              const colCruce = colorCruce(item.estadoCruce);
              const colOrigen = colorOrigen(item.origenRetencion);
              return (
                <tr key={item.drive.key}>
                  {f.map((c, j) => (
                    <td key={j}>
                      {j === idxCruce ? (
                        <span className="badge" style={{ background: colCruce.bg, color: colCruce.fg, fontWeight: 700 }}>{c}</span>
                      ) : j === idxOrigen ? (
                        <span className="badge" style={{ background: colOrigen.bg, color: colOrigen.fg, fontWeight: 700 }}>{c}</span>
                      ) : j === idxEstatusDrive ? (
                        <span style={{ color: String(c) === 'Reintegrado / Cerrado' ? '#10b981' : '#f59e0b', fontWeight: 600 }}>{c}</span>
                      ) : j === idxEstatusSys && String(c) !== '—' ? (
                        <span style={{ color: String(c) === 'REINTEGRADA' ? '#10b981' : '#f59e0b', fontWeight: 600 }}>{c}</span>
                      ) : typeof c === 'number' ? formatoMonto(c) : c}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {sistemaRows && !error && !filasFiltradas.length && <p className="muted">Sin registros de Drive para los filtros seleccionados.</p>}
      {sistemaRows && !error && tabla.filas.length > POR_PAGINA && (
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

      {sistemaRows && !error && (
        <div style={{ marginTop: '1.25rem' }}>
          <h3 style={{ fontSize: '.98rem', marginBottom: '.35rem' }}>
            Pendientes en sistema NO registrados en Drive ({soloSistemaFiltrados.length})
          </h3>
          {soloSistemaFiltrados.length === 0 ? (
            <p className="muted" style={{ fontSize: '.85rem' }}>Todos los reintegros pendientes del sistema ya figuran en el Drive.</p>
          ) : (
            <div className="table-wrap" style={{ overflowX: 'auto' }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>OC / SV</th>
                    <th>Facturas</th>
                    <th>Proveedor</th>
                    <th>RIF / CI</th>
                    <th>Fecha</th>
                    <th>Monto (Bs)</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {soloSistemaFiltrados.map((s) => (
                    <tr key={s.id}>
                      <td className="mono">{s.codigoOc || '—'}</td>
                      <td className="mono">{s.facturas.join(', ') || '—'}</td>
                      <td>{s.proveedor}</td>
                      <td className="mono">{s.proveedorRif}</td>
                      <td>{s.fechaPago}</td>
                      <td className="mono">{formatoMonto(s.montoBs)}</td>
                      <td>
                        <span className="badge" style={{ background: 'rgba(245, 158, 11, .16)', color: '#f59e0b', fontWeight: 700 }}>{s.status}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
