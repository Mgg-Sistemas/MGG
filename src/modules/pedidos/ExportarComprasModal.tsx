import { CargaEnLinea, CargaModulo } from '@/shared/ui/CargaModulo';
import {
  descargarResumenOcCsv,
  descargarResumenOcExcel,
  mostrarResumenOcPdf,
  resumenOc,
  textoWhatsappResumenOc,
} from './resumenOcPdf';
import {
  cargarDatosPendientesBloques,
  descargarPendientesBloquesCsv,
  descargarPendientesBloquesExcel,
  mostrarPendientesBloquesPdf,
  type AlcancePendientesBloques,
} from './reportePendientesBloques';
/* ============================================================
   Golden Touch · Compras · Diálogo del Reporte Moldeable
   (10/11/2026)

   Modal interactivo moldeable (patrón de ExportInventarioModal / ExportarTesoreria):
   - Ámbito: Compras (una fila = una compra) · Ítems (una fila = un ítem de orden).
   - Dimensión principal (departamento, proveedor, estado, tipo, categoría,
     producto, mes, día, detallado).
   - Formato: Resumen · Detallado · Híbrido.
   - Rango de fechas con atajos (ancla: fecha de la compra).
   - Filtros por departamento, proveedor, estado, tipo de compra y categoría.
   - Columnas por casillas; interruptores $ / Bs; orden del ranking; vista previa.
   - Exporta a PDF/Excel/CSV y arma el aviso de WhatsApp (con emojis).
   Las preferencias se guardan en localStorage (por usuario del navegador).

   Une las TRES fuentes (órdenes, compras directas, servicios directos). El
   ranking por departamento NO incluye las compras directas (se agrupan por
   categoría de gasto), pero el total del rango SÍ las incluye.
   ============================================================ */

import { useEffect, useMemo, useState } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { toast } from '@/shared/ui/Toast';
import { mensajeError } from '@/shared/lib/errores';
import { CompartirWhatsapp } from '@/shared/ui/CompartirWhatsapp';
import {
  CAMPOS_REPORTE_COMPRAS,
  CAMPOS_POR_DEFECTO_POR_MODO,
  CAMPOS_DETALLE_POR_AMBITO,
  ETIQUETA_TIPO_COMPRA,
  filtrarFilasCompras,
  filtrarCreditosCompras,
  normalizarFilasSoloCreditos,
  resumenCompras,
  procesarFilasCompras,
  type AmbitoCompras,
  type ModoAgrupacionCompras,
  type TipoCompra,
  type ClaseEstadoCompra,
  type OrdenReporteCompras,
  type FiltrosCompras,
  type FilaReporteCompras,
  type ResumenReporteCompras,
} from './comprasMoldeable';
import {
  descargarComprasCsv,
  descargarComprasExcel,
  descargarComprasPdf,
  type MetadatosExportacionCompras,
} from './exportarComprasMoldeable';
import { textoWhatsappCompras } from './whatsappCompras';
import { cargarDatosReporteCompras, type DatosReporteCompras } from './datosReporteCompras';

const CLAVE_CAMPOS = 'compras.reporte.campos.v1';
const CLAVE_AMBITO = 'compras.reporte.ambito.v1';
const CLAVE_AGRUPACION = 'compras.reporte.agrupacion.v1';
const CLAVE_FORMATO = 'compras.reporte.formato.v1';

type Formato = 'resumen' | 'detallado' | 'hibrido' | 'resumen_oc' | 'pendientes_bloques';

const AMBITOS: { id: AmbitoCompras; icon: string; label: string }[] = [
  { id: 'ordenes', icon: '🧾', label: 'Órdenes de Compra' },
  { id: 'items', icon: '📦', label: 'Ítems' },
  { id: 'creditos', icon: '💳', label: 'Cuentas a Crédito (OC / OS)' },
];

const MODOS: { id: ModoAgrupacionCompras; icon: string; label: string; ambito?: AmbitoCompras }[] = [
  { id: 'departamento', icon: '🏢', label: 'Por Departamento' },
  { id: 'proveedor', icon: '🚚', label: 'Por Proveedor' },
  { id: 'estado', icon: '🗂️', label: 'Por Estado' },
  { id: 'tipo', icon: '🔀', label: 'Por Tipo' },
  { id: 'categoria', icon: '🏷️', label: 'Por Categoría', ambito: 'items' },
  { id: 'producto', icon: '📦', label: 'Por Ítem', ambito: 'items' },
  { id: 'mes', icon: '📅', label: 'Por Mes' },
  { id: 'dia', icon: '📆', label: 'Por Día' },
  { id: 'detallado', icon: '📋', label: 'Detallado' },
];

const FORMATOS: { id: Formato; icon: string; label: string; hint: string }[] = [
  { id: 'resumen', icon: '📊', label: 'Resumen', hint: 'Solo la página de resumen y analítica (descargable en PDF, Excel, CSV y WhatsApp).' },
  { id: 'detallado', icon: '📋', label: 'DETALLADO + COTIZACIONES', hint: 'Listado completo y ficha por compra o servicio estilo WhatsApp con sus cotizaciones e ítems por proveedor (PDF, Excel, CSV y WhatsApp).' },
  { id: 'hibrido', icon: '🧩', label: 'Consolidado', hint: 'Resumen ejecutivo + compras pendientes (PDF, Excel, CSV y WhatsApp).' },
  { id: 'resumen_oc', icon: '📄', label: 'Resumen de OC y servicios', hint: 'Órdenes de compra, servicios y cuentas a crédito pendientes por pagar (descargable en PDF, Excel, CSV y WhatsApp).' },
  { id: 'pendientes_bloques', icon: '📑', label: 'Pendientes por pagar (3 bloques)', hint: 'Formato en 3 bloques (1. Compras Directas, 2. Órdenes de Compra, 3. Cuentas por Pagar y Servicios) con fecha de solicitud, días de deuda, datos de cuenta, moneda y subtotales (Excel, PDF y CSV).' },
];

const TIPOS: { id: TipoCompra; label: string }[] = [
  { id: 'orden', label: 'Órdenes' },
  { id: 'directa', label: 'Compras directas' },
  { id: 'servicio', label: 'Servicios' },
];
const ESTADOS: { id: ClaseEstadoCompra; label: string }[] = [
  { id: 'finalizada', label: 'Finalizadas' },
  { id: 'pendiente', label: 'Pendientes' },
];

function hoyVE(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
function primerDiaMesActual(): string { return `${hoyVE().slice(0, 7)}-01`; }
function primerDiaMesAnterior(): string { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return d.toISOString().slice(0, 7) + '-01'; }
function ultimoDiaMesAnterior(): string { const d = new Date(); d.setDate(0); return d.toISOString().slice(0, 10); }
function diasAtras(n: number): string { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); }
function primerDiaAnioActual(): string { return `${new Date().getFullYear()}-01-01`; }

function leerPrefs() {
  let ambito: AmbitoCompras = 'ordenes';
  try { const a = localStorage.getItem(CLAVE_AMBITO) as AmbitoCompras; if (a && AMBITOS.some((x) => x.id === a)) ambito = a; } catch { /* default */ }
  let agrupacion: ModoAgrupacionCompras = 'departamento';
  try { const a = localStorage.getItem(CLAVE_AGRUPACION) as ModoAgrupacionCompras; if (a && MODOS.some((x) => x.id === a)) agrupacion = a; } catch { /* default */ }
  let formato: Formato = 'hibrido';
  try { const f = localStorage.getItem(CLAVE_FORMATO) as Formato; if (f && FORMATOS.some((x) => x.id === f)) formato = f; } catch { /* default */ }
  let campos = CAMPOS_POR_DEFECTO_POR_MODO[agrupacion];
  try { const c = JSON.parse(localStorage.getItem(CLAVE_CAMPOS) ?? 'null'); if (Array.isArray(c) && c.length) campos = c; } catch { /* default */ }
  return { ambito, agrupacion, formato, campos };
}

const fmtUsd = (v: number) => `$ ${v.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtBs = (v: number) => `Bs ${v.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtNum = (v: number) => v.toLocaleString('es-VE', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const claveOrdenFila = (f: FilaReporteCompras) => f.id.replace(/^cred-/, '').replace(/-\d+$/, '');

interface Props { onClose: () => void; onCierreDiario?: () => void; onReporteRenglon?: () => void }

export function ExportarComprasModal({ onClose, onCierreDiario, onReporteRenglon }: Props) {
  const prefs = useMemo(() => leerPrefs(), []);

  const [desde, setDesde] = useState<string>(primerDiaMesActual());
  const [hasta, setHasta] = useState<string>(hoyVE());
  const [ambito, setAmbito] = useState<AmbitoCompras>(prefs.ambito);
  const [agrupacion, setAgrupacion] = useState<ModoAgrupacionCompras>(prefs.agrupacion);
  const [formato, setFormato] = useState<Formato>(prefs.formato);
  const [marcados, setMarcados] = useState<string[]>(prefs.campos);
  const [mostrarUsd, setMostrarUsd] = useState(true);
  const [mostrarBs, setMostrarBs] = useState(true);
  const [incluirCreditos, setIncluirCreditos] = useState(true);
  const [ordenarPor, setOrdenarPor] = useState<OrdenReporteCompras>('monto');
  const [ordenRanking, setOrdenRanking] = useState<'desc' | 'asc'>('desc');
  const [orientacion, setOrientacion] = useState<'landscape' | 'portrait'>('landscape');
  const [verWhatsapp, setVerWhatsapp] = useState(false);

  // Filtros (vacío = todos)
  const [departamentosSel, setDepartamentosSel] = useState<string[]>([]);
  const [proveedoresSel, setProveedoresSel] = useState<string[]>([]);
  const [categoriasSel, setCategoriasSel] = useState<string[]>([]);
  const [estadosSel, setEstadosSel] = useState<ClaseEstadoCompra[]>([]);
  const [tiposSel, setTiposSel] = useState<TipoCompra[]>([]);
  const [seccionFiltro, setSeccionFiltro] = useState<'departamentos' | 'proveedores' | 'categorias' | 'estados' | 'tipos'>('departamentos');

  const claveRango = JSON.stringify([desde, hasta]);
  const [rangoResuelto, setRangoResuelto] = useState<string | null>(null);
  const cargando = rangoResuelto !== claveRango;
  const [ocupado, setOcupado] = useState<'pdf' | 'xlsx' | 'csv' | null>(null);
  const [datos, setDatos] = useState<DatosReporteCompras | null>(null);
  const [soloOrdenesIds, setSoloOrdenesIds] = useState<Set<string> | null>(null);
  const [busquedaOrdenes, setBusquedaOrdenes] = useState('');
  const [filtrarPendientesPorFecha, setFiltrarPendientesPorFecha] = useState(false);
  const [filtroTipoDetallado, setFiltroTipoDetallado] = useState<'todas' | 'orden' | 'servicio'>('todas');
  const [alcanceBloques, setAlcanceBloques] = useState<AlcancePendientesBloques>('todas');

  // Al cambiar el rango de fechas, tipo (OC/OS) o el modo de filtro de fecha, se restablece la selección manual
  useEffect(() => {
    setSoloOrdenesIds(null);
  }, [desde, hasta, filtrarPendientesPorFecha, filtroTipoDetallado]);

  // Carga de datos (une las tres fuentes) por rango
  useEffect(() => {
    let cancelado = false;
    async function cargar() {
      try {
        const d = await cargarDatosReporteCompras(desde, hasta);
        if (!cancelado) setDatos(d);
      } catch (e) {
        if (!cancelado) {
          setDatos(null);
          toast(mensajeError(e, 'No se pudieron cargar las compras'), 'error');
        }
      } finally {
        if (!cancelado) setRangoResuelto(claveRango);
      }
    }
    void cargar();
    return () => { cancelado = true; };
  }, [desde, hasta, claveRango]);

  const filasOrdenes = datos?.filasOrdenes ?? [];
  const filasItems = datos?.filasItems ?? [];
  const creditosCompras = datos?.creditosCompras ?? [];
  const tasaBcv = datos?.tasaBcv ?? 0;

  // Filtros comunes (sin categoría; la categoría solo aplica a ítems)
  const filtrosBase: FiltrosCompras = useMemo(() => ({
    departamentosSel: departamentosSel.length ? departamentosSel : undefined,
    proveedoresSel: proveedoresSel.length ? proveedoresSel : undefined,
    estadosSel: estadosSel.length ? estadosSel : undefined,
    tiposSel: tiposSel.length ? tiposSel : undefined,
  }), [departamentosSel, proveedoresSel, estadosSel, tiposSel]);

  const resumenPendientes = resumenOc(datos?.filasComprasPorPagar ?? []);
  const periodoResumenOc = `Pendientes por pagar al ${hoyVE().split('-').reverse().join('/')}`;
  const hayDatosResumenOc = resumenPendientes.ordenes.length > 0 || resumenPendientes.servicios.length > 0;

  const filasPendientesBloques = useMemo(() => {
    const directasPend = filasOrdenes.filter((f) => f.tipo_compra === 'directa' && f.clase_estado === 'pendiente');
    const todas = [...(datos?.filasComprasPorPagar ?? []), ...directasPend];
    return [...new Map(todas.map((f) => [f.id, f])).values()];
  }, [datos?.filasComprasPorPagar, filasOrdenes]);
  const filasPendientesBloquesComprasCount = useMemo(
    () => filasPendientesBloques.filter((f) => f.tipo_compra !== 'servicio' && !/^CS-|^OS-|^SD-/i.test(f.codigo)).length,
    [filasPendientesBloques],
  );
  const filasPendientesBloquesServiciosCount = useMemo(
    () => filasPendientesBloques.filter((f) => f.tipo_compra === 'servicio' || /^CS-|^OS-|^SD-/i.test(f.codigo)).length,
    [filasPendientesBloques],
  );
  const hayDatosPendientesBloques = alcanceBloques === 'compras'
    ? (filasPendientesBloquesComprasCount > 0 || creditosCompras.some((c) => c.tipo !== 'OS'))
    : alcanceBloques === 'servicios'
      ? (filasPendientesBloquesServiciosCount > 0 || creditosCompras.some((c) => c.tipo === 'OS'))
      : (filasPendientesBloques.length > 0 || creditosCompras.length > 0);

  const creditosActivos = ambito === 'creditos' || incluirCreditos;

  // Listado base (en DETALLADO + COTIZACIONES: todas las OC y CS pendientes por pagar, o solo las del rango si se activa)
  const filasSoloCreditos = useMemo(() => normalizarFilasSoloCreditos(creditosCompras), [creditosCompras]);
  const filasPendientesPorPagarTodas = useMemo(() => {
    const unicas = [...new Map((datos?.filasComprasPorPagar ?? []).map((f) => [f.id, f])).values()];
    return unicas.filter((f) => f.tipo_compra === 'orden' || f.tipo_compra === 'servicio');
  }, [datos?.filasComprasPorPagar]);
  const filasPendientesPorPagarRango = useMemo(() =>
    filasPendientesPorPagarTodas.filter((f) =>
      (!desde || !f.fecha || f.fecha >= desde) &&
      (!hasta || !f.fecha || f.fecha <= hasta),
    ),
  [filasPendientesPorPagarTodas, desde, hasta]);
  const filasPendientesDetalladoBase = filtrarPendientesPorFecha ? filasPendientesPorPagarRango : filasPendientesPorPagarTodas;
  const filasPendientesOcCount = useMemo(
    () => filasPendientesDetalladoBase.filter((f) => f.tipo_compra === 'orden').length,
    [filasPendientesDetalladoBase],
  );
  const filasPendientesOsCount = useMemo(
    () => filasPendientesDetalladoBase.filter((f) => f.tipo_compra === 'servicio').length,
    [filasPendientesDetalladoBase],
  );
  const filasPendientesDetallado = useMemo(() => {
    if (filtroTipoDetallado === 'todas') return filasPendientesDetalladoBase;
    return filasPendientesDetalladoBase.filter((f) => f.tipo_compra === filtroTipoDetallado);
  }, [filasPendientesDetalladoBase, filtroTipoDetallado]);
  const filasDetalle = formato === 'detallado'
    ? filasPendientesDetallado
    : ambito === 'creditos'
      ? filasSoloCreditos
      : ambito === 'ordenes'
        ? filasOrdenes
        : filasItems;
  const filtradasBase = useMemo(() => filtrarFilasCompras(filasDetalle, {
    ...filtrosBase,
    categoriasSel: ambito === 'items' && formato !== 'detallado' && categoriasSel.length ? categoriasSel : undefined,
  }), [filasDetalle, filtrosBase, categoriasSel, ambito, formato]);

  // Catálogo de órdenes/servicios únicos disponibles en el rango para el selector dinámico
  const ordenesDisponibles = useMemo(() => {
    const mapa = new Map<string, {
      key: string; codigo: string; fecha: string; proveedor: string;
      departamento: string; estado: string; tipo: TipoCompra; montoUsd: number;
    }>();
    for (const f of filtradasBase) {
      const key = claveOrdenFila(f);
      const prev = mapa.get(key);
      if (prev) {
        if (ambito === 'items') prev.montoUsd += f.monto_usd;
      } else {
        mapa.set(key, {
          key,
          codigo: f.codigo,
          fecha: f.fecha,
          proveedor: f.proveedor,
          departamento: f.departamento,
          estado: f.estado_rotulo,
          tipo: f.tipo_compra,
          montoUsd: f.monto_usd,
        });
      }
    }
    return [...mapa.values()].sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '') || b.codigo.localeCompare(a.codigo));
  }, [filtradasBase, ambito]);

  const ordenesFiltradasBuscador = useMemo(() => {
    const q = busquedaOrdenes.trim().toLowerCase();
    if (!q) return ordenesDisponibles;
    return ordenesDisponibles.filter((o) =>
      o.codigo.toLowerCase().includes(q) ||
      o.proveedor.toLowerCase().includes(q) ||
      o.departamento.toLowerCase().includes(q) ||
      o.estado.toLowerCase().includes(q) ||
      o.fecha.includes(q),
    );
  }, [ordenesDisponibles, busquedaOrdenes]);

  const filtradas = useMemo(() => {
    if (formato !== 'detallado' || soloOrdenesIds === null) return filtradasBase;
    return filtradasBase.filter((f) => soloOrdenesIds.has(claveOrdenFila(f)));
  }, [filtradasBase, formato, soloOrdenesIds]);

  const toggleOrdenSeleccionada = (key: string) => {
    setSoloOrdenesIds((prev) => {
      const base = prev === null ? new Set(ordenesDisponibles.map((o) => o.key)) : new Set(prev);
      if (base.has(key)) base.delete(key);
      else base.add(key);
      return base.size === ordenesDisponibles.length ? null : base;
    });
  };

  const cantidadOrdenesSel = soloOrdenesIds === null
    ? ordenesDisponibles.length
    : ordenesDisponibles.filter((o) => soloOrdenesIds.has(o.key)).length;

  // Resumen (en DETALLADO + COTIZACIONES: refleja exclusivamente las OC y CS pendientes por pagar seleccionadas)
  const resumen: ResumenReporteCompras = useMemo(() => {
    if (formato === 'detallado') {
      const ordPend = filtradas.map((f) => ({ ...f, clase_estado: 'pendiente' as const }));
      const idsActivos = new Set(filtradas.map(claveOrdenFila));
      const itFilt = filtrarFilasCompras(filasItems, { ...filtrosBase, categoriasSel: categoriasSel.length ? categoriasSel : undefined })
        .filter((f) => idsActivos.has(claveOrdenFila(f)));
      const cot = departamentosSel.length ? (datos?.cotizaciones ?? []).filter((c) => departamentosSel.includes(c.departamento)) : (datos?.cotizaciones ?? []);
      const credFilt = creditosActivos
        ? filtrarCreditosCompras(creditosCompras, filtrosBase).filter((c) => idsActivos.has(c.id.replace(/^cred-/, '')))
        : [];
      return resumenCompras(ordPend, itFilt, cot, tasaBcv, credFilt);
    }
    const ordFilt = filtrarFilasCompras(filasOrdenes, filtrosBase);
    const itFilt = filtrarFilasCompras(filasItems, { ...filtrosBase, categoriasSel: categoriasSel.length ? categoriasSel : undefined });
    const cot = departamentosSel.length ? (datos?.cotizaciones ?? []).filter((c) => departamentosSel.includes(c.departamento)) : (datos?.cotizaciones ?? []);
    const credFilt = creditosActivos ? filtrarCreditosCompras(creditosCompras, filtrosBase) : [];
    return resumenCompras(ordFilt, itFilt, cot, tasaBcv, credFilt);
  }, [filasOrdenes, filasItems, creditosCompras, creditosActivos, filtrosBase, categoriasSel, departamentosSel, datos, tasaBcv, formato, filtradas]);

  // Resumen mostrado (ranking asc/desc)
  const resumenMostrado: ResumenReporteCompras = useMemo(() => {
    if (ordenRanking === 'desc') return resumen;
    return {
      ...resumen,
      rankingDeptoGasto: [...resumen.rankingDeptoGasto].reverse(),
      rankingDeptoCotizaciones: [...resumen.rankingDeptoCotizaciones].reverse(),
    };
  }, [resumen, ordenRanking]);

  const { filas } = useMemo(() => procesarFilasCompras(filtradas, agrupacion, { ordenarPor, ambito }), [filtradas, agrupacion, ordenarPor, ambito]);

  // Catálogos presentes (para los filtros)
  const catalogos = useMemo(() => {
    const cuenta = (vals: string[]) => {
      const m = new Map<string, number>();
      for (const v of vals) if (v) m.set(v, (m.get(v) || 0) + 1);
      return Array.from(m.entries()).map(([nombre, count]) => ({ nombre, count })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    };
    return {
      departamentos: cuenta([...filasOrdenes.map((f) => f.departamento), ...creditosCompras.map((c) => c.departamento)]),
      proveedores: cuenta([...filasOrdenes.map((f) => f.proveedor), ...creditosCompras.map((c) => c.proveedor)].filter((p) => p !== '—')),
      categorias: cuenta(filasItems.map((f) => f.categoria)),
    };
  }, [filasOrdenes, filasItems, creditosCompras]);

  const columnasAmbito = useMemo(() => CAMPOS_REPORTE_COMPRAS.filter((c) => !c.ambito || c.ambito === 'ambos' || c.ambito === ambito), [ambito]);
  const marcadosVisibles = useMemo(() => marcados.filter((c) => columnasAmbito.some((col) => col.clave === c)), [marcados, columnasAmbito]);
  const modosDisponibles = MODOS.filter((m) => !m.ambito || m.ambito === ambito);

  const cambiarAmbito = (nuevo: AmbitoCompras) => {
    setAmbito(nuevo);
    const modo = MODOS.find((m) => m.id === agrupacion);
    if (modo?.ambito && modo.ambito !== nuevo) {
      const base: ModoAgrupacionCompras = 'departamento';
      setAgrupacion(base);
      setMarcados(CAMPOS_POR_DEFECTO_POR_MODO[base]);
    }
  };
  const cambiarAgrupacion = (modo: ModoAgrupacionCompras) => {
    setAgrupacion(modo);
    setMarcados(modo === 'detallado' ? CAMPOS_DETALLE_POR_AMBITO[ambito] : CAMPOS_POR_DEFECTO_POR_MODO[modo]);
  };
  const alternarColumna = (clave: string) => setMarcados((prev) => (prev.includes(clave) ? prev.filter((c) => c !== clave) : [...prev, clave]));
  const toggleFiltro = <T extends string>(setLista: React.Dispatch<React.SetStateAction<T[]>>, item: T) =>
    setLista((prev) => (prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]));
  const filtroActivo = (lista: string[], item: string) => lista.length === 0 || lista.includes(item);

  const hayFiltros = departamentosSel.length || proveedoresSel.length || categoriasSel.length || estadosSel.length || tiposSel.length;
  const limpiarFiltros = () => { setDepartamentosSel([]); setProveedoresSel([]); setCategoriasSel([]); setEstadosSel([]); setTiposSel([]); };

  const subtituloFiltros = useMemo(() => {
    const partes: string[] = [];
    if (formato === 'detallado' && filtroTipoDetallado !== 'todas') {
      partes.push(filtroTipoDetallado === 'orden' ? 'Solo Órdenes de Compra' : 'Solo Órdenes de Servicio');
    }
    if (departamentosSel.length) partes.push(departamentosSel.length === 1 ? departamentosSel[0] : `${departamentosSel.length} departamentos`);
    if (proveedoresSel.length) partes.push(proveedoresSel.length === 1 ? proveedoresSel[0] : `${proveedoresSel.length} proveedores`);
    if (categoriasSel.length) partes.push(categoriasSel.length === 1 ? categoriasSel[0] : `${categoriasSel.length} categorías`);
    if (estadosSel.length) partes.push(estadosSel.map((e) => ESTADOS.find((x) => x.id === e)?.label ?? e).join('/'));
    if (tiposSel.length) partes.push(tiposSel.map((t) => ETIQUETA_TIPO_COMPRA[t]).join('/'));
    return partes.length ? `Filtros: ${partes.join(' · ')}` : undefined;
  }, [formato, filtroTipoDetallado, departamentosSel, proveedoresSel, categoriasSel, estadosSel, tiposSel]);

  const dinero = (usd: number, bs: number) => (mostrarUsd && mostrarBs ? `${fmtUsd(usd)} · ${fmtBs(bs)}` : mostrarUsd ? fmtUsd(usd) : fmtBs(bs));
  const sinDatosExportar = formato === 'resumen_oc'
    ? !hayDatosResumenOc
    : formato === 'pendientes_bloques'
      ? !hayDatosPendientesBloques
      : (ambito === 'creditos' ? false : (resumen.totalCompras === 0 && resumen.creditosCount === 0));
  const sinDatosCsv = formato === 'resumen_oc'
    ? !hayDatosResumenOc
    : formato === 'pendientes_bloques'
      ? !hayDatosPendientesBloques
      : (filas.length === 0 && filtradas.length === 0);

  const metaDe = (): MetadatosExportacionCompras => ({
    desde, hasta, ambito, agrupacion,
    formato: formato === 'resumen_oc' || formato === 'pendientes_bloques' ? 'resumen' : formato,
    subtituloFiltros, mostrarUsd, mostrarBs, tasaBcv, orientacion, incluirCreditos: creditosActivos,
  });

  const descargar = async (fmt: 'pdf' | 'xlsx' | 'csv') => {
    if (formato === 'pendientes_bloques') {
      if (!hayDatosPendientesBloques) {
        toast('No hay compras ni cuentas pendientes por pagar.', 'warning');
        return;
      }
      setOcupado(fmt);
      try { localStorage.setItem(CLAVE_FORMATO, formato); } catch { /* no crítico */ }
      try {
        const bloques = await cargarDatosPendientesBloques(filasPendientesBloques, creditosCompras, tasaBcv, {
          alcance: alcanceBloques,
          incluirFichas: fmt === 'pdf',
        });
        if (fmt === 'pdf') await mostrarPendientesBloquesPdf(bloques);
        else if (fmt === 'xlsx') await descargarPendientesBloquesExcel(bloques);
        else descargarPendientesBloquesCsv(bloques);
      } catch (e) {
        toast(mensajeError(e, 'No se pudo generar el reporte de pendientes por pagar (3 bloques)'), 'error');
      } finally {
        setOcupado(null);
      }
      return;
    }

    if (formato === 'resumen_oc') {
      const filasOc = datos?.filasComprasPorPagar ?? [];
      if (!hayDatosResumenOc) {
        toast('No hay órdenes de compra ni servicios pendientes por pagar.', 'warning');
        return;
      }
      setOcupado(fmt);
      try { localStorage.setItem(CLAVE_FORMATO, formato); } catch { /* no crítico */ }
      try {
        if (fmt === 'pdf') await mostrarResumenOcPdf(filasOc, periodoResumenOc);
        else if (fmt === 'xlsx') await descargarResumenOcExcel(filasOc, periodoResumenOc, tasaBcv);
        else descargarResumenOcCsv(filasOc, tasaBcv);
      } catch (e) {
        toast(mensajeError(e, 'No se pudo generar el Resumen de OC y servicios'), 'error');
      } finally {
        setOcupado(null);
      }
      return;
    }

    if (!mostrarUsd && !mostrarBs) { toast('Deja encendida al menos una moneda ($ o Bs).', 'warning'); return; }
    if (formato !== 'resumen' && ambito !== 'creditos' && marcadosVisibles.length === 0) { toast('Marca al menos una columna para el listado.', 'warning'); return; }
    if (fmt === 'csv' ? sinDatosCsv : (fmt === 'xlsx' && ambito === 'creditos' ? resumen.creditosCount === 0 : sinDatosExportar)) {
      toast('No hay compras ni cuentas a crédito con los filtros seleccionados.', 'warning');
      return;
    }
    setOcupado(fmt);
    try { localStorage.setItem(CLAVE_CAMPOS, JSON.stringify(marcados)); localStorage.setItem(CLAVE_AMBITO, ambito); localStorage.setItem(CLAVE_AGRUPACION, agrupacion); localStorage.setItem(CLAVE_FORMATO, formato); } catch { /* no crítico */ }
    const meta = metaDe();
    try {
      if (fmt === 'pdf') await descargarComprasPdf(filtradas, resumenMostrado, marcados, meta);
      else if (fmt === 'xlsx') await descargarComprasExcel(filas, resumenMostrado, marcados, meta);
      else descargarComprasCsv(filas.length ? filas : filtradas, marcados, meta);
    } catch (e) {
      toast(mensajeError(e, 'No se pudo generar la exportación'), 'error');
    } finally {
      setOcupado(null);
    }
  };

  const textoWsp = useMemo(
    () => formato === 'resumen_oc'
      ? textoWhatsappResumenOc(datos?.filasComprasPorPagar ?? [], periodoResumenOc, tasaBcv)
      : textoWhatsappCompras(resumenMostrado, {
          desde, hasta, mostrarUsd, mostrarBs, tasaBcv,
          incluirCreditos: creditosActivos,
          mostrarCeroCreditos: creditosActivos,
          soloCreditos: ambito === 'creditos',
        }),
    [formato, datos?.filasComprasPorPagar, periodoResumenOc, resumenMostrado, desde, hasta, mostrarUsd, mostrarBs, tasaBcv, creditosActivos, ambito],
  );

  const surf2 = { background: 'var(--surface-2, #182230)', border: '1px solid var(--border)', borderRadius: '8px', padding: '.65rem .8rem' } as const;
  const tituloSec = { fontSize: '.84rem', fontWeight: 600, color: 'var(--text, #f1f5f9)' } as const;

  const renderPills = (
    items: { nombre: string; count: number }[],
    lista: string[],
    setLista: React.Dispatch<React.SetStateAction<string[]>>,
    vacio: string,
  ) => (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '.4rem', flexWrap: 'wrap', gap: '.3rem' }}>
        <span className="muted" style={{ fontSize: '.76rem' }}>{lista.length === 0 ? 'Todos incluidos' : `${lista.length} seleccionado(s)`}</span>
        <button type="button" className="btn btn-ghost btn-xs" onClick={() => setLista([])}>Todos</button>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.35rem', maxHeight: '150px', overflowY: 'auto', padding: '.2rem 0' }}>
        {!items.length && <span className="muted" style={{ fontSize: '.76rem' }}>{vacio}</span>}
        {items.map((it) => {
          const activo = filtroActivo(lista, it.nombre);
          return (
            <button key={it.nombre} type="button" onClick={() => toggleFiltro(setLista, it.nombre)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '.35rem', padding: '.25rem .65rem', borderRadius: '999px', fontSize: '.78rem', border: '1px solid', borderColor: activo ? 'var(--primary, #f97316)' : 'var(--border, #334155)', background: activo ? 'rgba(249, 115, 22, 0.15)' : 'var(--surface-1, #0f172a)', color: activo ? 'var(--text, #f1f5f9)' : 'var(--text-muted, #94a3b8)', cursor: 'pointer' }}>
              <input type="checkbox" checked={activo} readOnly style={{ pointerEvents: 'none', margin: 0, accentColor: 'var(--primary, #f97316)' }} />
              <span>{it.nombre}</span>
              <span className="muted" style={{ fontSize: '.7rem', opacity: 0.85 }}>({it.count})</span>
            </button>
          );
        })}
      </div>
    </div>
  );

  const renderChips = <T extends string>(opts: { id: T; label: string }[], lista: T[], setLista: React.Dispatch<React.SetStateAction<T[]>>) => (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '.4rem' }}>
        <span className="muted" style={{ fontSize: '.76rem' }}>{lista.length === 0 ? 'Todos incluidos' : `${lista.length} seleccionado(s)`}</span>
        <button type="button" className="btn btn-ghost btn-xs" onClick={() => setLista([])}>Todos</button>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.35rem' }}>
        {opts.map((o) => {
          const activo = filtroActivo(lista, o.id);
          return (
            <button key={o.id} type="button" onClick={() => toggleFiltro(setLista, o.id)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '.35rem', padding: '.25rem .65rem', borderRadius: '999px', fontSize: '.78rem', border: '1px solid', borderColor: activo ? 'var(--primary, #f97316)' : 'var(--border, #334155)', background: activo ? 'rgba(249, 115, 22, 0.15)' : 'var(--surface-1, #0f172a)', color: activo ? 'var(--text, #f1f5f9)' : 'var(--text-muted, #94a3b8)', cursor: 'pointer' }}>
              <input type="checkbox" checked={activo} readOnly style={{ pointerEvents: 'none', margin: 0, accentColor: 'var(--primary, #f97316)' }} />
              <span>{o.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );

  const incluyeDetalle = formato === 'detallado' || formato === 'hibrido';

  return (
    <Modal
      title="📄 Reporte de Compras"
      size="lg"
      onClose={onClose}
      footer={
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: '.5rem', flexWrap: 'wrap' }}>
          <div className="muted" style={{ fontSize: '.8rem' }}>
            {cargando
              ? <CargaEnLinea etiqueta={"Cargando datos..."} />
              : formato === 'resumen_oc'
                ? `${resumenPendientes.ordenes.length} OC · ${resumenPendientes.servicios.length} servicio(s) pendientes`
                : formato === 'pendientes_bloques'
                  ? `${filasPendientesBloques.filter((f) => f.tipo_compra === 'directa').length} directas · ${resumenPendientes.ordenes.length} OC · ${resumenPendientes.servicios.length} servicios · ${creditosCompras.length} crédito(s)`
                  : `${resumen.totalCompras} compra(s) · ${filas.length} fila(s)${incluirCreditos && resumen.creditosCount > 0 ? ` · ${resumen.creditosCount} a crédito (OC/OS)` : ''}`}
          </div>
          <div style={{ display: 'flex', gap: '.4rem', alignItems: 'center' }}>
            {onReporteRenglon && <button className="btn btn-ghost" onClick={onReporteRenglon}>📊 Reporte por renglón</button>}
            {onCierreDiario && <button className="btn btn-ghost" onClick={onCierreDiario}>📊 Cierre diario</button>}
            <button className="btn btn-ghost" onClick={onClose} disabled={!!ocupado}>Cerrar</button>
            <button className="btn btn-ghost" onClick={() => void descargar('csv')} disabled={!!ocupado || cargando || sinDatosCsv}>{ocupado === 'csv' ? 'Generando...' : '📝 CSV'}</button>
            <button className="btn btn-ghost" onClick={() => void descargar('xlsx')} disabled={!!ocupado || cargando || sinDatosExportar}>{ocupado === 'xlsx' ? 'Generando...' : '📊 Excel'}</button>
            <button className="btn btn-ghost" onClick={() => setVerWhatsapp(true)} disabled={!!ocupado || cargando || sinDatosExportar}>💬 WhatsApp</button>
            <button className="btn btn-primary" onClick={() => void descargar('pdf')} disabled={!!ocupado || cargando || sinDatosExportar}>{ocupado === 'pdf' ? 'Generando...' : '📄 PDF'}</button>
          </div>
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '.85rem' }}>
        {verWhatsapp && (
          <div style={{ ...surf2, borderColor: 'var(--primary, #25D366)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '.5rem', flexWrap: 'wrap', gap: '.4rem' }}>
              <span style={tituloSec}>💬 Enviar por WhatsApp</span>
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => setVerWhatsapp(false)}>← Volver al reporte</button>
            </div>
            <p className="muted" style={{ fontSize: '.76rem', marginTop: 0, marginBottom: '.5rem' }}>
              Resumen puntual: totales del rango, por estado, el departamento que más gastó y el ítem más comprado. Respeta el período, los filtros y las monedas.
            </p>
            <CompartirWhatsapp texto={textoWsp} />
          </div>
        )}

        {/* Ámbito */}
        <div style={surf2}>
          <div style={{ ...tituloSec, marginBottom: '.4rem' }}>🧭 Ámbito del reporte</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.3rem' }}>
            {AMBITOS.map((a) => (
              <button key={a.id} type="button" className={`btn btn-xs ${ambito === a.id ? 'btn-primary' : 'btn-ghost'}`} onClick={() => cambiarAmbito(a.id)} style={{ display: 'flex', alignItems: 'center', gap: '.25rem' }}>
                <span>{a.icon}</span><span>{a.label}</span>
              </button>
            ))}
          </div>
          <div className="muted" style={{ fontSize: '.73rem', marginTop: '.4rem', fontStyle: 'italic' }}>
            {ambito === 'creditos'
              ? 'Exclusivamente las Órdenes de Compra (OC) y Órdenes de Servicio (OS) con cuenta a crédito abierta.'
              : ambito === 'ordenes'
                ? 'Una fila por compra (órdenes, compras directas y servicios) + cuentas a crédito OC y OS.'
                : 'Una fila por ítem de orden (para categorías de inventario e ítem más comprado).'}
          </div>
        </div>

        {/* Fechas */}
        <div style={surf2}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '.4rem', marginBottom: '.5rem' }}>
            <span style={tituloSec}>📅 Rango de Fechas</span>
            <div style={{ display: 'flex', gap: '.3rem', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => { setDesde(hoyVE()); setHasta(hoyVE()); }}>Hoy</button>
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => { setDesde(primerDiaMesActual()); setHasta(hoyVE()); }}>Este mes</button>
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => { setDesde(primerDiaMesAnterior()); setHasta(ultimoDiaMesAnterior()); }}>Mes anterior</button>
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => { setDesde(diasAtras(30)); setHasta(hoyVE()); }}>Últimos 30d</button>
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => { setDesde(primerDiaAnioActual()); setHasta(hoyVE()); }}>Este año</button>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '.6rem', flexWrap: 'wrap' }}>
            <label style={{ fontSize: '.8rem', display: 'flex', alignItems: 'center', gap: '.3rem' }}><span>Desde:</span><input type="date" className="form-control form-control-sm" value={desde} onChange={(e) => setDesde(e.target.value)} /></label>
            <label style={{ fontSize: '.8rem', display: 'flex', alignItems: 'center', gap: '.3rem' }}><span>Hasta:</span><input type="date" className="form-control form-control-sm" value={hasta} onChange={(e) => setHasta(e.target.value)} /></label>
            {tasaBcv > 0 && <span className="muted" style={{ fontSize: '.76rem', marginLeft: 'auto' }}>Tasa BCV: Bs {fmtNum(tasaBcv)} / $</span>}
          </div>
        </div>

        {/* Formato */}
        <div style={surf2}>
          <div style={{ ...tituloSec, marginBottom: '.4rem' }}>🧩 Formato</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.3rem' }}>
            {FORMATOS.map((f) => (
              <button key={f.id} type="button" className={`btn btn-xs ${formato === f.id ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setFormato(f.id)} title={f.hint} style={{ display: 'flex', alignItems: 'center', gap: '.25rem' }}>
                <span>{f.icon}</span><span>{f.label}</span>
              </button>
            ))}
          </div>
          <div className="muted" style={{ fontSize: '.73rem', marginTop: '.4rem', fontStyle: 'italic' }}>{FORMATOS.find((f) => f.id === formato)?.hint}</div>
          {cargando ? <CargaModulo tipo="tarjetas" etiqueta="Cargando totales de OC y servicios…" /> : datos && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.55rem', marginTop: '.55rem' }}>
            <div style={surf2}><div className="muted">Total de OC</div><strong>{resumenPendientes.ordenes.length}</strong></div>
            <div style={surf2}><div className="muted">Total OC ($)</div><strong>{fmtUsd(resumenPendientes.totalOcUsd)}</strong></div>
            <div style={surf2}><div className="muted">Total de servicios</div><strong>{resumenPendientes.servicios.length}</strong></div>
            <div style={surf2}><div className="muted">Total servicios ($)</div><strong>{fmtUsd(resumenPendientes.totalServiciosUsd)}</strong></div>
          </div>
          )}
          {formato === 'pendientes_bloques' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '.35rem', flexWrap: 'wrap', marginTop: '.6rem', paddingTop: '.55rem', borderTop: '1px dashed var(--border)' }}>
              <span className="muted" style={{ fontSize: '.74rem', fontWeight: 600 }}>Separar reporte por:</span>
              <button
                type="button"
                className={`btn btn-xs ${alcanceBloques === 'todas' ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setAlcanceBloques('todas')}
              >
                📋 Todas {!cargando && datos && `(${filasPendientesBloques.length})`}
              </button>
              <button
                type="button"
                className={`btn btn-xs ${alcanceBloques === 'compras' ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setAlcanceBloques('compras')}
              >
                🧾 Solo Compras {!cargando && datos && `(${filasPendientesBloquesComprasCount})`}
              </button>
              <button
                type="button"
                className={`btn btn-xs ${alcanceBloques === 'servicios' ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setAlcanceBloques('servicios')}
              >
                🛠️ Solo Servicios {!cargando && datos && `(${filasPendientesBloquesServiciosCount})`}
              </button>
              <span className="muted" style={{ fontSize: '.72rem', marginLeft: 'auto' }}>
                En PDF incluye fichas completas estilo WhatsApp + todas las cotizaciones y selección del analista.
              </span>
            </div>
          )}
        </div>

        {/* Selector dinámico de órdenes cuando se elige DETALLADO + COTIZACIONES */}
        {formato === 'detallado' && (
          <div style={{ ...surf2, borderColor: 'var(--primary, #f97316)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '.4rem', marginBottom: '.45rem' }}>
              <span style={{ ...tituloSec, display: 'flex', alignItems: 'center', gap: '.4rem' }}>
                ☑️ OC y CS pendientes por pagar en DETALLADO + COTIZACIONES
                <span className="badge" style={{ fontSize: '.7rem', background: 'rgba(249, 115, 22, 0.2)', color: '#fb923c' }}>
                  {cargando ? <CargaEnLinea etiqueta="Cargando cantidad de órdenes…" /> : datos && `${cantidadOrdenesSel} de ${ordenesDisponibles.length}`}
                </span>
              </span>
              <div style={{ display: 'flex', gap: '.3rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`btn btn-xs ${!filtrarPendientesPorFecha ? 'btn-primary' : 'btn-ghost'}`}
                  onClick={() => setFiltrarPendientesPorFecha(false)}
                >
                  Todas {!cargando && datos && `(${filasPendientesPorPagarTodas.length})`}
                </button>
                <button
                  type="button"
                  className={`btn btn-xs ${filtrarPendientesPorFecha ? 'btn-primary' : 'btn-ghost'}`}
                  onClick={() => setFiltrarPendientesPorFecha(true)}
                >
                  📅 Solo del rango {!cargando && datos && `(${filasPendientesPorPagarRango.length})`}
                </button>
                <button type="button" className="btn btn-ghost btn-xs" onClick={() => setSoloOrdenesIds(null)}>Marcar todas</button>
                <button type="button" className="btn btn-ghost btn-xs" onClick={() => setSoloOrdenesIds(new Set())}>Ninguna</button>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '.35rem', flexWrap: 'wrap', marginBottom: '.55rem' }}>
              <span className="muted" style={{ fontSize: '.74rem', fontWeight: 600 }}>Separar por:</span>
              <button
                type="button"
                className={`btn btn-xs ${filtroTipoDetallado === 'todas' ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setFiltroTipoDetallado('todas')}
              >
                📋 Todas {!cargando && datos && `(${filasPendientesDetalladoBase.length})`}
              </button>
              <button
                type="button"
                className={`btn btn-xs ${filtroTipoDetallado === 'orden' ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setFiltroTipoDetallado('orden')}
              >
                🧾 Órdenes de Compra {!cargando && datos && `(${filasPendientesOcCount})`}
              </button>
              <button
                type="button"
                className={`btn btn-xs ${filtroTipoDetallado === 'servicio' ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setFiltroTipoDetallado('servicio')}
              >
                🛠️ Órdenes de Servicio {!cargando && datos && `(${filasPendientesOsCount})`}
              </button>
            </div>
            <div style={{ position: 'relative', margin: '.65rem 0' }}>
              <svg
                aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"
                fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
                className="muted"
                style={{ position: 'absolute', left: '.85rem', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m16 16 4 4" />
              </svg>
              <input
                type="search"
                className="input"
                aria-label="Buscar órdenes y servicios por código, proveedor, departamento o estado"
                placeholder="Buscar por código, proveedor, departamento o estado"
                value={busquedaOrdenes}
                onChange={(e) => setBusquedaOrdenes(e.target.value)}
                style={{ width: '100%', minHeight: '44px', paddingInlineStart: '2.55rem' }}
              />
            </div>
            {cargando ? (
              <CargaModulo tipo="tabla" etiqueta={"Cargando órdenes del rango..."} />
            ) : ordenesFiltradasBuscador.length === 0 ? (
              <div className="muted" style={{ fontSize: '.78rem', padding: '.5rem 0' }}>No hay órdenes que coincidan con el rango o búsqueda.</div>
            ) : (
              <div style={{ maxHeight: '210px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '.25rem', paddingRight: '.2rem' }}>
                {ordenesFiltradasBuscador.map((ord) => {
                  const marcado = soloOrdenesIds === null || soloOrdenesIds.has(ord.key);
                  return (
                    <label
                      key={ord.key}
                      style={{
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '.5rem',
                        padding: '.35rem .55rem', borderRadius: '6px', cursor: 'pointer', fontSize: '.77rem',
                        border: '1px solid',
                        borderColor: marcado ? 'rgba(249, 115, 22, 0.45)' : 'var(--border, #334155)',
                        background: marcado ? 'rgba(249, 115, 22, 0.08)' : 'var(--surface-1, #0f172a)',
                      }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: '.45rem', minWidth: 0, flex: 1 }}>
                        <input
                          type="checkbox"
                          checked={marcado}
                          onChange={() => toggleOrdenSeleccionada(ord.key)}
                          style={{ margin: 0, accentColor: 'var(--primary, #f97316)' }}
                        />
                        <span
                          className="badge"
                          style={{
                            fontSize: '.64rem',
                            padding: '1px 5px',
                            background: ord.tipo === 'servicio' ? 'rgba(167, 139, 250, 0.2)' : 'rgba(249, 115, 22, 0.2)',
                            color: ord.tipo === 'servicio' ? '#c4b5fd' : '#fb923c',
                          }}
                        >
                          {ord.tipo === 'servicio' ? 'OS' : 'OC'}
                        </span>
                        <strong style={{ whiteSpace: 'nowrap', color: ord.tipo === 'servicio' ? '#c4b5fd' : '#fb923c' }}>{ord.codigo}</strong>
                        <span className="muted" style={{ whiteSpace: 'nowrap' }}>{ord.fecha || '—'}</span>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--text, #f1f5f9)' }}>
                          {ord.proveedor}
                        </span>
                        <span className="muted" style={{ fontSize: '.72rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          · {ord.departamento}
                        </span>
                      </span>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '.45rem', whiteSpace: 'nowrap' }}>
                        <span className="badge" style={{ fontSize: '.68rem', background: 'rgba(255,255,255,0.06)', color: '#cbd5e1' }}>{ord.estado}</span>
                        <strong style={{ color: '#22c55e' }}>{fmtUsd(ord.montoUsd)}</strong>
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
            {soloOrdenesIds !== null && cantidadOrdenesSel === 0 && (
              <div style={{ fontSize: '.74rem', color: '#f59e0b', marginTop: '.35rem' }}>
                ⚠️ Selecciona al menos una orden o presiona «Todas» para generar el PDF.
              </div>
            )}
          </div>
        )}

        {/* Dimensión */}
        {incluyeDetalle && (
          <div style={surf2}>
            <div style={{ ...tituloSec, marginBottom: '.4rem' }}>🎯 Dimensión del listado (Agrupar por)</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.3rem' }}>
              {modosDisponibles.map((m) => (
                <button key={m.id} type="button" className={`btn btn-xs ${agrupacion === m.id ? 'btn-primary' : 'btn-ghost'}`} onClick={() => cambiarAgrupacion(m.id)} style={{ display: 'flex', alignItems: 'center', gap: '.25rem' }}>
                  <span>{m.icon}</span><span>{m.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Filtros */}
        <div style={surf2}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '.4rem', marginBottom: '.5rem' }}>
            <span style={tituloSec}>🔍 Filtros</span>
            {!!hayFiltros && <button type="button" className="btn btn-ghost btn-xs" onClick={limpiarFiltros} style={{ color: 'var(--primary, #f97316)' }}>↺ Restablecer filtros</button>}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.35rem', marginBottom: '.6rem' }}>
            {([
              ['departamentos', '🏢 Departamentos', departamentosSel],
              ['proveedores', '🚚 Proveedores', proveedoresSel],
              ...(ambito === 'items' ? [['categorias', '🏷️ Categorías', categoriasSel] as const] : []),
              ['estados', '🗂️ Estados', estadosSel],
              ['tipos', '🔀 Tipos', tiposSel],
            ] as const).map(([id, label, sel]) => (
              <button key={id} type="button" className={`btn btn-xs ${seccionFiltro === id ? 'btn-primary' : 'btn-ghost'}`} style={{ borderRadius: '999px', padding: '.25rem .65rem' }} onClick={() => setSeccionFiltro(id)}>
                {label}
                {sel.length > 0 && <span className="badge" style={{ marginLeft: '.35rem', background: 'var(--primary, #f97316)', color: '#000', fontSize: '.68rem', padding: '1px 5px', borderRadius: '999px', fontWeight: 700 }}>{sel.length}</span>}
              </button>
            ))}
          </div>
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: '.5rem' }}>
            {seccionFiltro === 'departamentos' && renderPills(catalogos.departamentos, departamentosSel, setDepartamentosSel, 'Sin departamentos.')}
            {seccionFiltro === 'proveedores' && renderPills(catalogos.proveedores, proveedoresSel, setProveedoresSel, 'Sin proveedores.')}
            {seccionFiltro === 'categorias' && ambito === 'items' && renderPills(catalogos.categorias, categoriasSel, setCategoriasSel, 'Sin categorías.')}
            {seccionFiltro === 'estados' && renderChips(ESTADOS, estadosSel, setEstadosSel)}
            {seccionFiltro === 'tipos' && renderChips(TIPOS, tiposSel, setTiposSel)}
          </div>
        </div>

        {/* Columnas (solo si hay listado) */}
        {incluyeDetalle && (
          <div style={surf2}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '.4rem', marginBottom: '.4rem' }}>
              <span style={tituloSec}>☑️ Columnas del listado ({marcadosVisibles.length} seleccionadas)</span>
              <div style={{ display: 'flex', gap: '.3rem' }}>
                <button type="button" className="btn btn-ghost btn-xs" onClick={() => setMarcados(agrupacion === 'detallado' ? CAMPOS_DETALLE_POR_AMBITO[ambito] : CAMPOS_POR_DEFECTO_POR_MODO[agrupacion])}>Principales</button>
                <button type="button" className="btn btn-ghost btn-xs" onClick={() => setMarcados(columnasAmbito.map((c) => c.clave))}>Todas</button>
                <button type="button" className="btn btn-ghost btn-xs" onClick={() => setMarcados([])}>Ninguna</button>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '.35rem .5rem', maxHeight: '160px', overflowY: 'auto' }}>
              {columnasAmbito.map((col) => {
                const marcado = marcados.includes(col.clave);
                return (
                  <label key={col.clave} style={{ display: 'flex', alignItems: 'center', gap: '.35rem', fontSize: '.78rem', cursor: 'pointer', color: marcado ? 'var(--text, #f1f5f9)' : 'var(--text-muted, #94a3b8)' }} title={col.descripcion}>
                    <input type="checkbox" checked={marcado} onChange={() => alternarColumna(col.clave)} />
                    <span>{col.etiqueta}</span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        {/* Moneda / orden / orientación */}
        <div style={{ ...surf2, display: 'flex', flexWrap: 'wrap', gap: '.8rem', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
            <span style={{ ...tituloSec, fontSize: '.82rem' }}>💱 Mostrar:</span>
            <button type="button" className={`btn btn-xs ${mostrarUsd ? 'btn-primary' : 'btn-ghost'}`} style={{ borderRadius: '999px', padding: '.2rem .7rem' }} onClick={() => setMostrarUsd((v) => !v)}>$ Dólares</button>
            <button type="button" className={`btn btn-xs ${mostrarBs ? 'btn-primary' : 'btn-ghost'}`} style={{ borderRadius: '999px', padding: '.2rem .7rem' }} onClick={() => setMostrarBs((v) => !v)}>Bs Bolívares</button>
            <button
              type="button"
              className={`btn btn-xs ${incluirCreditos ? 'btn-primary' : 'btn-ghost'}`}
              style={{ borderRadius: '999px', padding: '.2rem .7rem' }}
              onClick={() => setIncluirCreditos((v) => !v)}
              title="Incluir en el PDF, Excel y WhatsApp las cuentas a crédito abiertas originadas en Compras (OC y OS)"
            >
              💳 Cuentas a crédito (OC/OS)
            </button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
            <span style={{ ...tituloSec, fontSize: '.82rem' }}>📊 Ranking:</span>
            <button type="button" className={`btn btn-xs ${ordenRanking === 'desc' ? 'btn-primary' : 'btn-ghost'}`} style={{ borderRadius: '999px', padding: '.2rem .6rem' }} onClick={() => setOrdenRanking('desc')}>Mayor a menor</button>
            <button type="button" className={`btn btn-xs ${ordenRanking === 'asc' ? 'btn-primary' : 'btn-ghost'}`} style={{ borderRadius: '999px', padding: '.2rem .6rem' }} onClick={() => setOrdenRanking('asc')}>Menor a mayor</button>
          </div>
          {incluyeDetalle && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
              <span style={{ ...tituloSec, fontSize: '.82rem' }}>🎯 Ordenar listado:</span>
              <button type="button" className={`btn btn-xs ${ordenarPor === 'monto' ? 'btn-primary' : 'btn-ghost'}`} style={{ borderRadius: '999px', padding: '.2rem .6rem' }} onClick={() => setOrdenarPor('monto')}>💵 Monto</button>
              <button type="button" className={`btn btn-xs ${ordenarPor === 'nombre' ? 'btn-primary' : 'btn-ghost'}`} style={{ borderRadius: '999px', padding: '.2rem .6rem' }} onClick={() => setOrdenarPor('nombre')}>🔤 Nombre</button>
              <button type="button" className={`btn btn-xs ${ordenarPor === 'fecha' ? 'btn-primary' : 'btn-ghost'}`} style={{ borderRadius: '999px', padding: '.2rem .6rem' }} onClick={() => setOrdenarPor('fecha')}>📆 Fecha</button>
            </div>
          )}
          {incluyeDetalle && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
              <span style={{ ...tituloSec, fontSize: '.82rem' }}>📐 Orientación:</span>
              <button type="button" className={`btn btn-xs ${orientacion === 'landscape' ? 'btn-primary' : 'btn-ghost'}`} style={{ borderRadius: '999px', padding: '.2rem .6rem' }} onClick={() => setOrientacion('landscape')}>Horizontal</button>
              <button type="button" className={`btn btn-xs ${orientacion === 'portrait' ? 'btn-primary' : 'btn-ghost'}`} style={{ borderRadius: '999px', padding: '.2rem .6rem' }} onClick={() => setOrientacion('portrait')}>Vertical</button>
            </div>
          )}
        </div>

        {/* KPIs */}
        {cargando ? <CargaModulo tipo="tarjetas" etiqueta="Cargando indicadores de compras…" /> : datos && (
        <div style={{ background: 'var(--surface-1, #0f172a)', border: '1px solid var(--border)', borderRadius: '8px', padding: '.5rem .8rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '.5rem' }}>
          <div><div className="muted" style={{ fontSize: '.68rem', fontWeight: 600 }}>TOTAL DE COMPRAS</div><div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#f59e0b' }}>{resumen.totalCompras}</div><div className="muted" style={{ fontSize: '.68rem' }}>{dinero(resumen.totalUsd, resumen.totalBs)}</div></div>
          <div><div className="muted" style={{ fontSize: '.68rem', fontWeight: 600 }}>FINALIZADAS</div><div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#22c55e' }}>{resumen.finalizadasCount}</div><div className="muted" style={{ fontSize: '.68rem' }}>{dinero(resumen.finalizadasUsd, resumen.finalizadasBs)}</div></div>
          <div><div className="muted" style={{ fontSize: '.68rem', fontWeight: 600 }}>PENDIENTES</div><div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#eab308' }}>{resumen.pendientesCount}</div><div className="muted" style={{ fontSize: '.68rem' }}>{dinero(resumen.pendientesUsd, resumen.pendientesBs)}</div></div>
          {incluirCreditos && (
            <div>
              <div className="muted" style={{ fontSize: '.68rem', fontWeight: 600 }}>CRÉDITOS (OC / OS)</div>
              <div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#f87171' }}>
                {resumen.creditosCount} <span className="muted" style={{ fontSize: '.7rem', fontWeight: 500 }}>({resumen.creditosOcCount} OC · {resumen.creditosOsCount} OS)</span>
              </div>
              <div className="muted" style={{ fontSize: '.68rem' }}>Saldo: {dinero(resumen.creditosSaldoUsd, resumen.creditosSaldoBs)}</div>
            </div>
          )}
          <div><div className="muted" style={{ fontSize: '.68rem', fontWeight: 600 }}>MÁS GASTÓ</div><div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#38bdf8' }}>{resumenMostrado.deptoQueMasGasto ?? '—'}</div><div className="muted" style={{ fontSize: '.68rem' }}>no incluye compras directas</div></div>
        </div>
        )}

        {/* Vista previa del listado */}
        {incluyeDetalle && (
          <div style={surf2}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '.5rem', flexWrap: 'wrap', gap: '.4rem' }}>
              <span style={{ ...tituloSec, display: 'flex', alignItems: 'center', gap: '.4rem' }}>
                👁️ Vista previa del listado
                <span className="badge" style={{ fontSize: '.7rem', background: 'rgba(255,255,255,0.08)', color: '#cbd5e1' }}>{cargando ? <CargaEnLinea etiqueta="Cargando cantidad de filas…" /> : datos && `${filas.length} ${filas.length === 1 ? 'fila' : 'filas'}`}</span>
              </span>
            </div>
            {cargando ? (
              <CargaModulo tipo="tabla" etiqueta={"Cargando compras..."} />
            ) : !datos ? <p role="alert">No se pudieron cargar las compras del período.</p> : filas.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '1.2rem', color: '#94a3b8', fontSize: '.82rem' }}>No hay compras para el período o los filtros seleccionados.</div>
            ) : (
              <div style={{ maxHeight: '260px', overflow: 'auto', border: '1px solid var(--border)', borderRadius: '6px' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '.76rem' }}>
                  <thead>
                    <tr style={{ background: 'var(--surface-1, #0f172a)', borderBottom: '1px solid var(--border)' }}>
                      {marcadosVisibles.map((cKey) => {
                        const cDef = columnasAmbito.find((c) => c.clave === cKey);
                        return <th key={cKey} style={{ padding: '.4rem .55rem', textAlign: cDef?.alineacion || 'left', color: '#94a3b8', fontWeight: 600, whiteSpace: 'nowrap' }}>{cDef?.etiqueta || cKey}</th>;
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {filas.map((f, idx) => (
                      <tr key={f.id || idx} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)', background: idx % 2 === 1 ? 'rgba(255,255,255,0.02)' : 'transparent' }}>
                        {marcadosVisibles.map((cKey) => {
                          const cDef = columnasAmbito.find((c) => c.clave === cKey);
                          const txt = celdaTexto(f, cKey);
                          return <td key={cKey} style={{ padding: '.35rem .55rem', textAlign: cDef?.alineacion || 'left', whiteSpace: 'nowrap', color: cKey === 'monto_usd' ? '#22c55e' : '#f1f5f9' }}>{txt}</td>;
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Vista previa de la analítica */}
        <div style={surf2}>
          <div style={{ ...tituloSec, marginBottom: '.5rem' }}>📊 Analítica (resumen)</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '.6rem' }}>
            <div>
              <div className="muted" style={{ fontSize: '.72rem', fontWeight: 600, marginBottom: '.25rem' }}>RANKING POR DEPARTAMENTO (GASTO)</div>
              <div className="muted" style={{ fontSize: '.66rem', fontStyle: 'italic', marginBottom: '.3rem' }}>No incluye las compras directas.</div>
              {resumenMostrado.rankingDeptoGasto.slice(0, 6).map((d) => (
                <div key={d.departamento} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '.76rem', padding: '.1rem 0' }}>
                  <span>{d.departamento} <span className="muted">({d.pct.toFixed(1)}%)</span></span>
                  <span style={{ color: '#22c55e' }}>{dinero(d.usd, d.bs)}</span>
                </div>
              ))}
              {!resumenMostrado.rankingDeptoGasto.length && <span className="muted" style={{ fontSize: '.74rem' }}>Sin datos en el rango.</span>}
            </div>
            {resumenMostrado.comprasDirectasPorCategoriaGasto.length > 0 && (
              <div>
                <div className="muted" style={{ fontSize: '.72rem', fontWeight: 600, marginBottom: '.3rem' }}>COMPRAS DIRECTAS POR CATEGORÍA DE GASTO</div>
                {resumenMostrado.comprasDirectasPorCategoriaGasto.slice(0, 6).map((c) => (
                  <div key={c.categoria} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '.76rem', padding: '.1rem 0' }}>
                    <span>{c.categoria}</span>
                    <span style={{ color: '#38bdf8' }}>{dinero(c.usd, c.bs)}</span>
                  </div>
                ))}
              </div>
            )}
            {resumenMostrado.topItems.length > 0 && (
              <div>
                <div className="muted" style={{ fontSize: '.72rem', fontWeight: 600, marginBottom: '.3rem' }}>TOP ÍTEMS (POR MONTO)</div>
                {resumenMostrado.topItems.slice(0, 6).map((t) => (
                  <div key={t.nombre} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '.76rem', padding: '.1rem 0' }}>
                    <span>{t.nombre}{t.cantidad != null ? ` · ${fmtNum(t.cantidad)} u.` : ''}</span>
                    <span style={{ color: '#22c55e' }}>{fmtUsd(t.usd)}</span>
                  </div>
                ))}
              </div>
            )}
            {incluirCreditos && (
              <div>
                <div className="muted" style={{ fontSize: '.72rem', fontWeight: 600, marginBottom: '.3rem' }}>
                  CUENTAS A CRÉDITO COMPRAS · OC Y OS ({resumenMostrado.creditosCount})
                </div>
                {resumenMostrado.cuentasCredito.slice(0, 6).map((c) => (
                  <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '.4rem', fontSize: '.76rem', padding: '.1rem 0' }}>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      <strong style={{ color: c.tipo === 'OS' ? '#a78bfa' : '#fb923c' }}>[{c.tipo}]</strong> {c.codigo} · {c.proveedor}
                    </span>
                    <span style={{ color: '#f87171', whiteSpace: 'nowrap', fontWeight: 600 }}>{dinero(c.saldo_usd, c.saldo_bs)}</span>
                  </div>
                ))}
                {!resumenMostrado.cuentasCredito.length && <span className="muted" style={{ fontSize: '.74rem' }}>Sin cuentas a crédito abiertas.</span>}
              </div>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}

/** Texto de una celda del listado para la vista previa. */
function celdaTexto(f: FilaReporteCompras, cKey: string): string {
  switch (cKey) {
    case 'monto_usd': return fmtUsd(f.monto_usd);
    case 'monto_bs': return fmtBs(f.monto_bs);
    case 'pagado_usd': return fmtUsd(f.pagado_usd);
    case 'cantidad': return f.cantidad != null ? fmtNum(f.cantidad) : '—';
    case 'pct_total': return f.pct_del_total != null ? `${f.pct_del_total.toFixed(1)}%` : '—';
    case 'tipo_compra': return ETIQUETA_TIPO_COMPRA[f.tipo_compra];
    case 'fecha': return f.fecha || '—';
    default: {
      const raw = (f as unknown as Record<string, unknown>)[cKey];
      return raw != null && raw !== '' ? String(raw) : '—';
    }
  }
}
