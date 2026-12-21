import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type CSSProperties } from 'react';
import { useSearchParams, useParams, Navigate, Link } from 'react-router-dom';
import { money, num } from '@/shared/lib/format';
import { toast } from '@/shared/ui/Toast';
import { notify } from '@/shared/lib/notify';
import { useRealtime } from '@/shared/lib/useRealtime';
import { ConfirmDialog, Modal } from '@/shared/ui/Modal';
import { EnviarRegistroPapelera } from '@/shared/ui/PapeleraRegistros';
import { bustCache } from '@/shared/lib/queryCache';
import { cambiarPapeleraAlmacen } from './papeleraAlmacenes.repository';
import { EmptyState } from '@/shared/ui/EmptyState';
import { useSession } from '@/modules/auth/authStore';
import { usePermissions } from '@/modules/auth/PermissionsContext';
import type { Almacen, Existencia, Orden, Producto } from '@/shared/lib/types';
import {
  addCategoria,
  addUnidad,
  contarProductosPorCategoria,
  contarProductosPorUnidad,
  createProducto,
  eliminarCategoria,
  eliminarUnidad,
  findBySku,
  getCategorias,
  getUnidadesRaw,
  listProductos,
  listRecepcionesPendientes,
  renombrarCategoria,
  renombrarUnidad,
  setEstadoProducto,
  updateProducto,
  type ProductoInput,
  type Espacio,
} from './inventario.repository';
import { contarProduccionEnProceso } from '@/modules/produccion/produccion.repository';
import { listComprasPorRecibir, type CompraDirecta } from '@/modules/pedidos/compras.repository';
import { GestionarCategoriasModal } from '@/shared/ui/GestionarCategoriasModal';
import {
  registrarMovimiento,
  transferir,

  type MovimientoInput,
} from './movimientos.repository';
import { DEFAULT_POLICY, decorate, type ProductoDecorado } from './restock';
import { ProductosTable } from './ProductosTable';
import { ProductoForm } from './ProductoForm';
import { ProductoDetail } from './ProductoDetail';
import { nombreSedeCorto, almacenPrincipalDeSede, agregarExistencias } from './stockPorAlmacen';
import { MovimientoForm } from './MovimientoForm';
import { AlertasStock } from './AlertasStock';
import { RecepcionesPendientes } from './RecepcionesPendientes';
import { RecepcionesHistorialModal } from './RecepcionesHistorial';
import { CasiteritaResumen, CasiteritaDetalleView } from './CasiteritaDetalleView';
import { CasiteritaPmpView, AvisoCierresPorPasar } from './CasiteritaPmpView';
import { ExportInventarioModal } from './ExportInventarioModal';
import { ReporteInventarioMatanzasModal } from './ReporteInventarioMatanzasModal';
import { ReporteDinamicoCasiteritaModal } from './ReporteDinamicoCasiteritaModal';
import { ReporteDinamicoGenericoModal } from '@/shared/ui/ReporteDinamicoGenericoModal';
import { CONFIG_REPORTE_INVENTARIO } from './inventarioReporteDinamico';
import type { AmbitoInventarioMatanzas } from './reporteInventarioMatanzasDinamico';
import { ResumenInventarioModal } from './ResumenInventarioModal';
import { ProductosInactivosModal } from './ProductosInactivosModal';
import { estaEnPapeleraProducto } from './productosInactivos';
import { FILTRO_SIN_UBICACION, sinUbicacion } from './ubicacionProducto';
import { SinCostoModal } from './SinCostoModal';
import { contarSinCosto } from './sinCosto.repository';
import { ImportarExcelModal } from './ImportarExcelModal';
import { PaginacionBarra } from './PaginacionBarra';
import { paginarLista } from './paginacionLista';
import { analizarExcel, descargarPlantillaExcel, type AnalisisImport } from './inventarioBulk';
import { InventarioFilterbar, type FilterValues } from './InventarioFilterbar';
import { pasaFiltroCategorias } from './filtroCategorias';
import { AlmacenesView, SedesView, hijosDe, raices, type AlmacenLayout } from './AlmacenesView';
import { ArbolAlmacenesPanel } from './ArbolAlmacenesPanel';
import { MoverProductoModal } from './MoverProductoModal';
import { PreSalidasModal } from './PreSalidasModal';
import { listPreSalidas } from './presalidas.repository';
import { PresenciaAlmacenModal } from './PresenciaAlmacenModal';
import { ConsumoChartModal } from '@/shared/ui/ConsumoChartModal';
import { AlmacenKanban } from './AlmacenKanban';
// Los generadores de PDF/Excel de almacén se importan dinámicamente (al generar) para no cargar jsPDF/xlsx al abrir.
import { AlmacenForm } from './AlmacenForm';
import { GestionAlmacenesModal } from './GestionAlmacenesModal';
import { MaterialGtPorRecibir } from './MaterialGtPorRecibir';
import {
  listAlmacenes,
  listExistencias,
  agruparValores,
  movStatsDeAlmacen,
  consumoDeAlmacen,
  consumoPorProductoEnAlmacen,
  crearAlmacen,
  crearExistenciaInicial,
  actualizarAlmacen,
  renombrarSede,
  nombreCortoAlmacen,
  type AlmacenInput,
  type AlmacenValor,
  type ConsumoProducto,
} from './almacenes.repository';

interface UiState extends FilterValues {
  view: 'productos' | 'recepciones' | 'almacenes';
  almacenLayout: AlmacenLayout;
}

const INITIAL_UI: UiState = {
  view: 'productos',
  almacenLayout: 'kanban',
  filterText: '',
  filterCat: [],
  filterClass: '',
  filterStock: '',
  filterEstado: 'activo',
  filterFundicion: '',
  filterAlmacen: '',
};

/** Pre-salidas: listo pero oculto hasta que se pida activar en producción. */
const MOSTRAR_PRESALIDAS = false;

/** Predicado de filtros compartido por inventario general y el detalle de almacén. */
function coincideFiltros(p: ProductoDecorado, ui: UiState): boolean {
  const q = ui.filterText.trim().toLowerCase();
  // Un producto dado de baja NO EXISTE: no se ve en el inventario ni en los almacenes.
  // Vive solo en el botón «Productos dados de baja», hasta que alguien lo reactive.
  if (p.estado !== 'activo') return false;
  if (!pasaFiltroCategorias(ui.filterCat, p.categoria)) return false;
  if (ui.filterClass && p._klass !== ui.filterClass) return false;
  if (ui.filterFundicion === 'si' && !p.receta_fundicion) return false;
  if (ui.filterFundicion === 'no' && p.receta_fundicion) return false;
  if (ui.filterFundicion === 'en_proceso' && !p.en_fundicion) return false;
  if (ui.filterStock === 'critico' && !p._critical) return false;
  if (ui.filterStock === 'restock' && !(p._needsRestock && !p._critical)) return false;
  if (ui.filterStock === 'ok' && p._needsRestock) return false;
  if (ui.filterStock === 'sin_mov' && (p.stock ?? 0) > 0) return false;
  if (q) {
    // Búsqueda por PALABRAS sobre el nombre + todos los datos del «Detalle del producto»
    // (alias, marca, modelo, fabricante, color, serial, N°, código, presentación,
    // descripción, ubicación, categoría, unidad), ignorando acentos y mayúsculas.
    const normTxt = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const haystack = [
      p.sku, p.nombre, p.nombre_busqueda, p.marca, p.modelo, p.fabricante,
      p.color, p.codigo, p.serial, p.numero, p.presentacion, p.descripcion,
      p.ubicacion_fisica, p.categoria, p.unidad,
    ].filter(Boolean).map((s) => normTxt(String(s))).join(' ');
    const tokens = normTxt(q).split(/\s+/).filter(Boolean);
    if (!tokens.every((t) => haystack.includes(t))) return false;
  }
  return true;
}

type ModalState =
  | { kind: 'none' }
  | { kind: 'crear' }
  | { kind: 'editar'; producto: Producto }
  | { kind: 'detalle'; producto: Producto }
  | { kind: 'movimiento'; producto: Producto }
  | { kind: 'confirmToggle'; producto: Producto }
  | { kind: 'export' }
  | { kind: 'import'; analisis: AnalisisImport }
  | { kind: 'almacenCrear'; parentId?: string | null; sede?: string | null }
  | { kind: 'almacenEditar'; almacen: Almacen }
  | { kind: 'almacenEliminar'; almacen: Almacen }
  | { kind: 'sedeEditar'; sede: string }
  | { kind: 'gestionAlmacenes' }
  | { kind: 'reporteFiltro' }
  | { kind: 'resumen' }
  | { kind: 'sinCosto' }
  | { kind: 'inactivos' }
  | { kind: 'reporteDinamicoMatanzas'; ambito?: AmbitoInventarioMatanzas; subalmacen?: string | null }
  | { kind: 'reporteDinamicoCasiterita' }
  | { kind: 'presalidas' };

/**
 * «🏗 Almacenes» (gestor de almacenes y subalmacenes) queda OCULTO a pedido:
 * no se usa por ahora y se quiere conservar para más adelante. El modal y su
 * repositorio siguen enteros; poner esto en `true` lo devuelve a la barra.
 */
const MOSTRAR_GESTION_ALMACENES = false;

/** Metadatos de cada espacio (título, icono, ruta, clave de permiso). */
const ESPACIOS: Record<Espacio, { titulo: string; icono: string; ruta: string; modulo: 'inventario' | 'deposito' }> = {
  principal: { titulo: 'Inventario Matanza', icono: '⬢', ruta: 'inventario', modulo: 'inventario' },
  deposito: { titulo: 'Depósito', icono: '🏬', ruta: 'deposito', modulo: 'deposito' },
};

/** Sedes que se navegan con el panel lateral en árbol. Matanzas queda fuera (usa la
 *  vista de tarjetas actual). Las demás sedes también siguen accesibles por tarjetas. */
const SEDES_ARBOL = [
  'LOS PINOS',
  'CENTRO DE ACOPIO - EL BURRO',
  'CENTRO DE ACOPIO - LA ESPERANZA',
  'CENTRO DE ACOPIO - LOS PIJIGUAOS',
  'CENTRO DE ACOPIO - PARGUAZA',
];

/** Página parametrizada por ESPACIO: 'principal' = Inventario, 'deposito' = submódulo
 *  Depósito (mismas funciones, datos separados; su total NO suma con el inventario).
 *  `centroSede`: si viene, la página vive como una VISTA DE CENTRO en el submenú del
 *  sidebar (Los Pinos, El Burro, La Esperanza…): se bloquea en la vista de almacenes de
 *  ESA sede, sin las pestañas de Inventario. Matanzas se queda dentro de Inventario. */
export function InventarioModulo({ espacio, centroSede = null }: { espacio: Espacio; centroSede?: string | null }) {
  const meta = ESPACIOS[espacio];
  const centroMode = !!centroSede;
  const { user } = useSession();
  const { can, appUser, puedeVista } = usePermissions();
  const canWrite = can(meta.modulo, 'escritura');
  const basePath = `#/app/${meta.ruta}`;
  const esDeposito = espacio === 'deposito';
  // Almacén elegido en el modal "Reporte por almacén" (filtro + vista previa PDF).
  const [reporteFiltroSel, setReporteFiltroSel] = useState<string>('');
  const [productos, setProductos] = useState<Producto[]>([]);
  const [recepciones, setRecepciones] = useState<Orden[]>([]);
  const [comprasRecibir, setComprasRecibir] = useState<CompraDirecta[]>([]);
  const [almacenes, setAlmacenes] = useState<Almacen[]>([]);
  const [existencias, setExistencias] = useState<Existencia[]>([]);
  const [almacenSel, setAlmacenSel] = useState<string | null>(null);
  const [sedeSel, setSedeSel] = useState<string | null>(centroSede);
  // Toggle "General ⟷ Casiterita ⟷ Estaño en bruto ⟷ Estaño refinado" dentro de la sede.
  const [subVista, setSubVista] = useState<'general' | 'casiterita' | 'bruto' | 'refinado'>('general');
  // ⛏ Casiterita → vista «Inventario Detallado (SnO₂)» (reemplaza el listado mientras está abierta).
  const [casDetalleOpen, setCasDetalleOpen] = useState(false);
  // 📒 Libro de promedios (PMP) y exportaciones de casiterita: solo Los Pinos.
  const [casPmpOpen, setCasPmpOpen] = useState(false);
  // Almacén padre cuyo nivel de subalmacenes estamos viendo (drill-down dentro de la sede).
  const [almacenNavId, setAlmacenNavId] = useState<string | null>(null);
  const [consumoAlmacen, setConsumoAlmacen] = useState<string | null>(null);
  const [reporteAlmacen, setReporteAlmacen] = useState<string | null>(null);
  const [reporteDinamicoGeneralOpen, setReporteDinamicoGeneralOpen] = useState(false);
  const [moverProd, setMoverProd] = useState<ProductoDecorado | null>(null);
  const [presenciaProd, setPresenciaProd] = useState<ProductoDecorado | null>(null);
  const [movStats, setMovStats] = useState<Map<string, { entradas: number; salidas: number }>>(new Map());
  const [consumo, setConsumo] = useState<Map<string, ConsumoProducto>>(new Map());
  const [detalleLayout, setDetalleLayout] = useState<'kanban' | 'lista'>('lista');
  const [enProduccion, setEnProduccion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [ui, setUi] = useState<UiState>(centroMode ? { ...INITIAL_UI, view: 'almacenes' } : INITIAL_UI);

  // Vista de CENTRO (submenú del sidebar): se bloquea en la sede indicada y
  // arranca directo en su lista de almacenes (sin pasar por las tarjetas de sede).
  useEffect(() => {
    if (!centroSede) return;
    setUi((prev) => ({ ...prev, view: 'almacenes' }));
    setSedeSel(centroSede);
    setAlmacenSel(null);
    setAlmacenNavId(null);
  }, [centroSede]);
  const [modal, setModal] = useState<ModalState>({ kind: 'none' });
  const [histRecepciones, setHistRecepciones] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const [gestionCatsOpen, setGestionCatsOpen] = useState(false);
  // Cuántas existencias esperan que les carguen el costo (badge del botón «Sin costo»).
  const [sinCosto, setSinCosto] = useState(0);
  const [conteoPresalidas, setConteoPresalidas] = useState(0);
  const cargarConteoPresalidas = useCallback(async () => {
    try {
      const ps = await listPreSalidas(ui.filterAlmacen || undefined, true);
      setConteoPresalidas(ps.length);
    } catch {
      setConteoPresalidas(0);
    }
  }, [ui.filterAlmacen]);
  useEffect(() => { void cargarConteoPresalidas(); }, [cargarConteoPresalidas]);
  useRealtime(['inventario_presalidas'], () => { void cargarConteoPresalidas(); });
  const [conteoCats, setConteoCats] = useState<Record<string, number>>({});
  const [unidadesGestion, setUnidadesGestion] = useState<string[]>([]);
  const [conteoMedidas, setConteoMedidas] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!gestionCatsOpen) return;
    contarProductosPorCategoria().then(setConteoCats).catch(() => setConteoCats({}));
    contarProductosPorUnidad().then(setConteoMedidas).catch(() => setConteoMedidas({}));
    getUnidadesRaw(productos).then(setUnidadesGestion).catch(() => setUnidadesGestion([]));
  }, [gestionCatsOpen, productos]);

  // Realtime multiusuario: el stock y las recepciones se reflejan al instante.
  useRealtime(['productos', 'movimientos', 'almacenes', 'existencias', 'ordenes', 'compras_directas'], () => { void reload({ silencioso: true }); });

  // Cola de existencias con stock pero valoradas en $0. Se recuenta con cada
  // recarga (incluida la de realtime), así el contador baja solo cuando otro
  // usuario está cargando costos en paralelo.
  useEffect(() => {
    let vivo = true;
    contarSinCosto().then((n) => { if (vivo) setSinCosto(n); }).catch(() => { if (vivo) setSinCosto(0); });
    return () => { vivo = false; };
  }, [productos]);

  async function handleFileImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const analisis = await analizarExcel(file);
      setModal({ kind: 'import', analisis });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'No se pudo leer el archivo', 'error');
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function reload(opts?: { silencioso?: boolean }) {
    // La recarga por TIEMPO REAL es silenciosa: antes cada movimiento de cualquier
    // usuario reemplazaba la tabla por «Cargando productos…» (y se perdía el scroll).
    if (!opts?.silencioso) setLoading(true);
    setError(null);
    try {
      const [prods, ords, comprasRec, alms, exs, nEnProduccion] = await Promise.all([
        listProductos(espacio),
        listRecepcionesPendientes().catch(() => [] as Orden[]),
        listComprasPorRecibir().catch(() => [] as CompraDirecta[]),
        listAlmacenes(espacio).catch(() => [] as Almacen[]),
        listExistencias().catch(() => [] as Existencia[]),
        contarProduccionEnProceso().catch(() => 0),
      ]);
      setProductos(prods);
      setRecepciones(ords);
      setComprasRecibir(comprasRec);
      setAlmacenes(alms);
      // Existencias del ESPACIO: solo las de productos de este espacio (así el total,
      // el valor por almacén y los reportes del depósito no se mezclan con el inventario).
      const idsEspacio = new Set(prods.map((p) => p.id));
      setExistencias(exs.filter((e) => idsEspacio.has(e.producto_id)));
      setEnProduccion(nEnProduccion);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar el inventario.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    reload();
    // Carga única al montar. La recarga se dispara tras cada mutación exitosa.
  }, []);

  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    const accion = searchParams.get('accion');
    if (!accion) return;
    if (accion === 'crear' && canWrite) setModal({ kind: 'crear' });
    const next = new URLSearchParams(searchParams);
    next.delete('accion');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, canWrite]);
  useEffect(() => {
    const id = searchParams.get('detalle');
    if (!id || !productos.length) return;
    const p = productos.find((x) => x.id === id);
    if (p) {
      setModal({ kind: 'detalle', producto: p });
      const next = new URLSearchParams(searchParams);
      next.delete('detalle');
      setSearchParams(next, { replace: true });
    }
  }, [productos, searchParams, setSearchParams]);

  /** Cuántos productos están dados de baja (para el botón que los saca a la luz). */
  const inactivosCount = useMemo(() => productos.filter(estaEnPapeleraProducto).length, [productos]);

  const decorated = useMemo<ProductoDecorado[]>(
    () => decorate(productos, DEFAULT_POLICY),
    [productos],
  );

  // Valor por almacén (desde existencias: stock × costo propio del almacén).
  const valoresAlm = useMemo<Record<string, AlmacenValor>>(() => agruparValores(existencias), [existencias]);

  // Nombres de un almacén + TODOS sus subalmacenes (descendientes), para el roll-up:
  // un almacén "contiene" lo suyo y lo de sus subalmacenes.
  const descendientesDe = useCallback((nombre: string): string[] => {
    const root = almacenes.find((a) => a.nombre === nombre);
    if (!root) return [nombre];
    const out = [root.nombre];
    const stack = [root.id];
    while (stack.length) {
      const pid = stack.pop()!;
      for (const h of almacenes) if ((h.parent_id ?? null) === pid) { out.push(h.nombre); stack.push(h.id); }
    }
    return out;
  }, [almacenes]);

  // Valor/conteo ROLL-UP por almacén (incluye sus subalmacenes) para las tarjetas:
  // así un almacén padre no aparece en $0 cuando el stock está en sus subalmacenes.
  const valoresRollup = useMemo<Record<string, AlmacenValor>>(() => {
    const out: Record<string, AlmacenValor> = {};
    for (const a of almacenes) {
      const nombres = new Set(descendientesDe(a.nombre));
      let valor = 0, items = 0, unidades = 0;
      for (const e of existencias) {
        if (!nombres.has(e.almacen)) continue;
        const st = Number(e.stock) || 0;
        if (st === 0) continue; // no contar filas fantasma (stock 0) en el nº de productos
        valor += st * (Number(e.costo_promedio) || 0);
        items += 1;
        unidades += st;
      }
      out[a.nombre] = { valor, items, unidades };
    }
    return out;
  }, [almacenes, existencias, descendientesDe]);

  // Existencias agrupadas por producto (para pasarlas al formulario de movimiento).
  const existMap = useMemo(() => {
    const m = new Map<string, Existencia[]>();
    existencias.forEach((e) => {
      const arr = m.get(e.producto_id) ?? [];
      arr.push(e);
      m.set(e.producto_id, arr);
    });
    return m;
  }, [existencias]);

  // Detalle de almacén: "productos virtuales" = producto con el stock y costo
  // (PMP) propios del almacén seleccionado, decorados y filtrados como inventario.
  // Roll-up de un almacén (incluye sus subalmacenes): cada producto con su stock sumado
  // y costo = promedio ponderado en ese almacén. Lo usan el detalle de almacén y el
  // filtro "por almacén" de la vista general.
  const rollupAlmacen = useCallback((nombre: string, incluirSub = true): ProductoDecorado[] => {
    const prodMap = new Map(productos.map((p) => [p.id, p]));
    // incluirSub=false → SOLO los productos propios de ese almacén (no los de sus
    // subalmacenes). Lo usa el detalle: al entrar a un almacén se ven sus productos,
    // y al entrar a un subalmacén, los del subalmacén (cada nivel por separado).
    const nombres = incluirSub ? new Set(descendientesDe(nombre)) : new Set([nombre]);
    const agg = agregarExistencias(existencias, (a) => nombres.has(a));
    const virtuales: Producto[] = [...agg.entries()]
      .map(([pid, v]) => {
        const p = prodMap.get(pid);
        if (!p) return null;
        // Si ninguna existencia guardó costo, se cae al precio del maestro antes que a 0.
        const costo = v.costo > 0 ? v.costo : (Number(p.precio) || 0);
        return ({ ...p, stock: v.stock, precio: costo, almacen: nombre } as Producto);
      })
      .filter((p): p is Producto => p !== null);
    // Incluir también productos activos cuyo almacén hogar pertenece a este conjunto
    // aunque todavía no tengan fila en `existencias` (igual que hace la vista móvil).
    for (const p of productos) {
      if (p.estado === 'activo' && !agg.has(p.id) && nombres.has((p.almacen ?? '').trim())) {
        virtuales.push({ ...p, stock: 0, precio: Number(p.precio) || 0, almacen: nombre } as Producto);
      }
    }
    return decorate(virtuales, DEFAULT_POLICY);
  }, [productos, existencias, descendientesDe]);

  const almacenRows = useMemo<ProductoDecorado[]>(
    () => (almacenSel ? rollupAlmacen(almacenSel, false).filter((p) => coincideFiltros(p, ui)) : []),
    [almacenSel, rollupAlmacen, ui],
  );
  const [paginaAlmacen, setPaginaAlmacen] = useState(1);
  useEffect(() => {
    setPaginaAlmacen(1);
  }, [ui, almacenSel]);
  const paginacionAlmacen = useMemo(
    () => paginarLista(almacenRows, paginaAlmacen),
    [almacenRows, paginaAlmacen],
  );

  // ── Vista "inventario por almacén": cada centro (y Matanzas en Inventario) se ve
  // igual que el Inventario general (KPIs + alertas + filtros + lista), pero con los
  // productos de ESE centro. Casiterita se ve aparte con un toggle. ──────────────────
  const productosDeAlmacenes = useCallback((nombres: string[]): ProductoDecorado[] => {
    if (!nombres.length) return [];
    const prodMap = new Map(productos.map((p) => [p.id, p]));
    const set = new Set(nombres);
    const agg = agregarExistencias(existencias, (a) => set.has(a));
    const virtuales: Producto[] = [...agg.entries()]
      .map(([pid, v]) => {
        const p = prodMap.get(pid);
        if (!p) return null;
        // Si ninguna existencia guardó costo, se cae al precio del maestro antes que a 0.
        const costo = v.costo > 0 ? v.costo : (Number(p.precio) || 0);
        return ({ ...p, stock: v.stock, precio: costo } as Producto);
      })
      .filter((p): p is Producto => p !== null);
    // Incluir también productos activos cuyo almacén hogar está en la sede/subalmacén
    // aunque todavía no tengan fila en `existencias` (evita que falten ítems en PC).
    for (const p of productos) {
      if (p.estado === 'activo' && !agg.has(p.id) && set.has((p.almacen ?? '').trim())) {
        virtuales.push({ ...p, stock: 0, precio: Number(p.precio) || 0 } as Producto);
      }
    }
    return decorate(virtuales, DEFAULT_POLICY);
  }, [productos, existencias]);

  // Sede que "scopea" el inventario. Inventario principal = Matanzas; cada centro del
  // submenú = su propia sede; el Depósito conserva su espacio aparte (sin scope de sede).
  const sedeScope = centroMode ? centroSede : (esDeposito ? null : 'CENTRO DE FUNDICION - MATANZAS');
  // Solo Matanza y Los Pinos segmentan por subalmacén (casiterita, estaño en bruto/refinado).
  // El resto de los centros (acopio: La Esperanza, El Burro, Pijiguaos, Parguaza) muestran
  // TODOS sus productos juntos en una sola lista (sin separar por subalmacén): al estar en
  // ese centro se ve TODO su inventario.
  const segmentaSubalmacenes = sedeScope === 'CENTRO DE FUNDICION - MATANZAS' || sedeScope === 'LOS PINOS';
  const almacenesDeScope = useMemo(() => {
    if (!sedeScope) return null;
    const alms = almacenes.filter((a) => (a.sede?.trim() || '') === sedeScope);
    // Centro de acopio: sin segmentación → todos los almacenes van a "resto" (una vista con todo).
    if (!segmentaSubalmacenes) {
      return { cas: [], bruto: [], refinado: [], resto: alms.map((a) => a.nombre) };
    }
    // Clasifica el almacén por su nombre: casiterita, estaño refinado, estaño en bruto, o el resto (general).
    const clase = (n: string): 'cas' | 'refinado' | 'bruto' | 'resto' =>
      /casiterita/i.test(n) ? 'cas' : /refinad/i.test(n) ? 'refinado' : /bruto/i.test(n) ? 'bruto' : 'resto';
    const nombres = (c: 'cas' | 'refinado' | 'bruto' | 'resto') => alms.filter((a) => clase(a.nombre) === c).map((a) => a.nombre);
    return { cas: nombres('cas'), bruto: nombres('bruto'), refinado: nombres('refinado'), resto: nombres('resto') };
  }, [sedeScope, almacenes, segmentaSubalmacenes]);
  /**
   * Los almacenes que se pueden OFRECER estando parado en esta sede.
   *
   * Los formularios que salen de acá —cargar un movimiento, mover un producto,
   * el árbol del reporte— se poblaban con la tabla entera: en Los Pinos te
   * ofrecían «ALMACEN CASITERITA» de Los Pijiguaos, y de ahí a mandar stock a
   * otro centro por error hay un clic. Sin sede (Depósito) queda todo, que es
   * lo correcto ahí.
   */
  const almacenesOfrecibles = useMemo(
    () => (sedeScope ? almacenes.filter((a) => (a.sede?.trim() || '') === sedeScope) : almacenes),
    [almacenes, sedeScope],
  );
  // Lista de almacenes que corresponde a la sub-vista actual.
  const almsDeSubvista = (sv: typeof subVista, s: NonNullable<typeof almacenesDeScope>) =>
    sv === 'casiterita' ? s.cas : sv === 'bruto' ? s.bruto : sv === 'refinado' ? s.refinado : s.resto;
  const decoratedScope = useMemo<ProductoDecorado[]>(() => {
    if (!almacenesDeScope) return decorated;
    return productosDeAlmacenes(almsDeSubvista(subVista, almacenesDeScope));
  }, [almacenesDeScope, subVista, productosDeAlmacenes, decorated]);
  // ¿Estamos en una vista tipo "inventario" (KPIs + lista)? Sí en el general, en un centro
  // y en la pestaña Subalmacenes (Matanzas). En Depósito, la vista de almacenes sigue con tarjetas.
  const modoInventario = ui.view === 'productos' || (ui.view === 'almacenes' && !esDeposito);
  // Título de la vista de inventario según el contexto.
  const tituloInventario = centroMode ? centroSede! : (esDeposito ? meta.titulo : 'Matanza');
  // Productos del scope separados en General y Casiterita (para el Exportar contextual).
  const scopeGeneral = useMemo(() => (almacenesDeScope ? productosDeAlmacenes(almacenesDeScope.resto) : []), [almacenesDeScope, productosDeAlmacenes]);
  const scopeCasiterita = useMemo(() => (almacenesDeScope ? productosDeAlmacenes(almacenesDeScope.cas) : []), [almacenesDeScope, productosDeAlmacenes]);

  // Lista de la vista general. Si hay filtro por almacén, las filas son las de ese
  // almacén (stock/PMP propios); si no, el catálogo global. Luego aplica los demás filtros.
  // Almacenes del scope actual (según General/Casiterita) para el filtro de subalmacén.
  const almacenesScopeActual = useMemo<string[]>(
    () => (!almacenesDeScope ? [] : almsDeSubvista(subVista, almacenesDeScope)),
    [almacenesDeScope, subVista],
  );
  // Almacén por defecto al CREAR un producto: el subalmacén filtrado (si aplica) o el
  // principal del scope actual. Así el producto entra donde lo estás creando y NO en el
  // "General" invisible (que lo dejaba fuera de todas las vistas por centro).
  const defaultAlmacenCrear = useMemo<string | null>(() => {
    if (ui.filterAlmacen && almacenesScopeActual.includes(ui.filterAlmacen)) return ui.filterAlmacen;
    // El almacén PRINCIPAL de la sede, no el primero de la lista: viene ordenada por
    // nombre, así que Matanza caería en «COMBUSTIBLE» y Los Pinos en «INSUMOS Y
    // CONSUMIBLES». Con el desplegable esto se corregía a mano; ahora que la ubicación
    // queda fija, el default TIENE que ser el correcto (ver almacenPrincipalDeSede).
    const principal = almacenPrincipalDeSede(sedeScope, almacenes);
    if (principal && almacenesScopeActual.includes(principal)) return principal;
    // La sub-vista manda sobre el principal de la sede: parado en «⛏ Casiterita» el
    // producto va al almacén de casiterita, no al general del centro.
    if (almacenesScopeActual[0]) return almacenesScopeActual[0];
    if (principal) return principal;
    // Estricto en un centro/Matanza: si la sub-vista no tiene almacén (p.ej. un centro sin
    // sub-almacén de casiterita), NO caer en el "General" suelto de Matanza. Se usa cualquier
    // almacén de ESA sede, para que el producto quede SIEMPRE en el centro donde lo creás.
    if (almacenesDeScope) {
      const todosDelScope = [...almacenesDeScope.resto, ...almacenesDeScope.cas, ...almacenesDeScope.refinado, ...almacenesDeScope.bruto];
      return todosDelScope[0] ?? null;
    }
    return null;
  }, [ui.filterAlmacen, almacenesScopeActual, almacenesDeScope, sedeScope, almacenes]);
  const filtered = useMemo<ProductoDecorado[]>(() => {
    // En un centro/Matanzas la base son los productos de ESE scope; si además se eligió
    // un SUBALMACÉN en el filtro (dentro del centro), se acota a ese subalmacén para
    // "segmentar" la lista. En el inventario general (Depósito), el filtro por almacén
    // usa el roll-up del desplegable.
    // «Sin ubicación» no es un almacén: son los productos que no están en ninguno.
    // Se buscan siempre sobre el catálogo completo, porque por definición no
    // pertenecen a la sede en la que estés parado.
    if (ui.filterAlmacen === FILTRO_SIN_UBICACION) {
      return decorated.filter((p) => sinUbicacion(p) && coincideFiltros(p, ui));
    }
    const base = almacenesDeScope
      ? (ui.filterAlmacen && almacenesScopeActual.includes(ui.filterAlmacen)
          ? productosDeAlmacenes([ui.filterAlmacen])
          : decoratedScope)
      : (ui.filterAlmacen ? rollupAlmacen(ui.filterAlmacen) : decorated);
    return base.filter((p) => coincideFiltros(p, ui));
  }, [decorated, decoratedScope, almacenesDeScope, almacenesScopeActual, productosDeAlmacenes, rollupAlmacen, ui]);
  const [paginaProductos, setPaginaProductos] = useState(1);
  useEffect(() => {
    setPaginaProductos(1);
  }, [ui, sedeSel, subVista, espacio]);
  const paginacionProductos = useMemo(
    () => paginarLista(filtered, paginaProductos),
    [filtered, paginaProductos],
  );
  // Ámbito REAL de la columna de stock (lo que suman las filas de `filtered`): subalmacén
  // filtrado > sub-vista > sede > Depósito. La etiqueta debe decir lo mismo que el número.
  const filtroAlmEnScope = ui.filterAlmacen && ui.filterAlmacen !== FILTRO_SIN_UBICACION
    && (almacenesDeScope ? almacenesScopeActual.includes(ui.filterAlmacen) : true) ? ui.filterAlmacen : null;
  const etiquetaStock = ui.filterAlmacen === FILTRO_SIN_UBICACION
    ? 'Stock (sin ubicación)'
    : filtroAlmEnScope
    ? (almacenesDeScope ? `Stock en ${filtroAlmEnScope}` : `Stock en ${filtroAlmEnScope} (con subalmacenes)`)
    : sedeScope
      ? `Stock en ${nombreSedeCorto(sedeScope)}${subVista === 'casiterita' ? ' · Casiterita' : subVista === 'bruto' ? ' · Estaño en bruto' : subVista === 'refinado' ? ' · Estaño refinado' : ''}`
      : 'Stock en Depósito';

  // Opciones del filtro de SUBALMACÉN cuando estamos dentro de un centro/Matanzas:
  // los subalmacenes del scope actual (General o Casiterita), con nombre corto.
  // Almacenes que todavía tienen algo: un almacén inactivo con stock no se esconde.
  const almacenesConStock = useMemo(() => {
    const s = new Set<string>();
    for (const e of existencias) if ((Number(e.stock) || 0) > 0) s.add(e.almacen);
    return s;
  }, [existencias]);
  const subalmacenesScopeOpts = useMemo<{ value: string; label: string }[] | undefined>(() => {
    if (!almacenesDeScope) return undefined;
    return almacenesScopeActual
      .map((n) => ({ n, a: almacenes.find((x) => x.nombre === n) }))
      /* Solo los ACTIVOS (12-10-2026). Los que se unificaron en septiembre quedaron
         inactivos a propósito (los movimientos viejos los nombran) y el desplegable
         los seguía ofreciendo: en Matanza salían DEPOSITO, Materias Primas, Papelería…
         Un inactivo aparece solo si todavía tiene stock, marcado, para que nada quede
         invisible hasta que se termine de vaciar. */
      .filter(({ n, a }) => !a || a.estado === 'activo' || almacenesConStock.has(n))
      .map(({ n, a }) => ({
        value: n,
        label: (a ? nombreCortoAlmacen(a, almacenes) : n) + (a && a.estado !== 'activo' ? ' (inactivo · con stock)' : ''),
      }))
      .sort((x, y) => x.label.localeCompare(y.label, 'es'));
  }, [almacenesDeScope, almacenesScopeActual, almacenes, almacenesConStock]);

  // Almacén PRESELECCIONADO al registrar un movimiento (Entrada/Salida/…) dentro de una
  // sede/centro: prioriza el subalmacén filtrado; si no, el almacén de ESA sede donde el
  // producto YA tiene existencia (el que más stock tiene); si no, el principal del scope.
  // Evita que una Entrada hecha en la vista de un centro (ej. La Esperanza) caiga en el
  // almacén global del producto, que suele ser de otra sede (ej. Los Pinos).
  const preferAlmacenMovimiento = (productoId: string): string | null => {
    if (!almacenesDeScope || !almacenesScopeActual.length) return null;
    if (ui.filterAlmacen && almacenesScopeActual.includes(ui.filterAlmacen)) return ui.filterAlmacen;
    // Solo almacenes ACTIVOS de la sede que se está mirando: el movimiento entra
    // donde uno está parado. Antes caía en una fila vieja de un almacén inactivo o
    // en el primero por nombre, y las 24 sardinas cargadas «en Matanza» terminaron
    // en Los Pinos (30-09-2026).
    const activos = new Set(almacenes.filter((a) => a.estado === 'activo').map((a) => a.nombre));
    const scopeSet = new Set(almacenesScopeActual.filter((n) => activos.has(n)));
    const exs = existMap.get(productoId) ?? [];
    const conStock = exs
      .filter((e) => scopeSet.has(e.almacen) && (Number(e.stock) || 0) > 0)
      .sort((a, b) => (Number(b.stock) || 0) - (Number(a.stock) || 0))[0];
    if (conStock) return conStock.almacen;
    // Sin stock en esta sede: al almacén PRINCIPAL de la sede (el mismo que al crear).
    if (defaultAlmacenCrear && scopeSet.has(defaultAlmacenCrear)) return defaultAlmacenCrear;
    return [...scopeSet][0] ?? null;
  };

  // Opciones del filtro por almacén, JERÁRQUICAS: primero el almacén PADRE (elegirlo
  // "sin subalmacén" trae TODOS sus productos y los de sus subalmacenes vía roll-up) y
  // debajo, indentados, sus subalmacenes por si se quiere acotar a uno. Incluye nombres
  // legados con existencias (fuera del catálogo) al final.
  const almacenNombres = useMemo<{ value: string; label: string }[]>(() => {
    const activos = almacenes.filter((a) => a.estado === 'activo');
    const hijosDe = new Map<string | null, typeof activos>();
    for (const a of activos) {
      const k = a.parent_id ?? null;
      const arr = hijosDe.get(k) ?? [];
      arr.push(a); hijosDe.set(k, arr);
    }
    for (const arr of hijosDe.values()) arr.sort((x, y) => x.nombre.localeCompare(y.nombre, 'es'));
    const out: { value: string; label: string }[] = [];
    const seen = new Set<string>();
    const walk = (parentId: string | null, depth: number) => {
      for (const a of hijosDe.get(parentId) ?? []) {
        if (seen.has(a.nombre)) continue;
        out.push({ value: a.nombre, label: depth === 0 ? a.nombre : `${'  '.repeat(depth)}↳ ${a.nombre}` });
        seen.add(a.nombre);
        walk(a.id, depth + 1);
      }
    };
    walk(null, 0);
    // Almacenes activos cuyo padre no está activo/existe: mostrarlos como raíz.
    for (const a of activos) if (!seen.has(a.nombre)) { out.push({ value: a.nombre, label: a.nombre }); seen.add(a.nombre); }
    // Nombres legados con existencias, fuera del catálogo.
    const legados = new Set<string>();
    existencias.forEach((e) => { if (e.almacen && !seen.has(e.almacen)) legados.add(e.almacen); });
    Array.from(legados).sort((x, y) => x.localeCompare(y, 'es')).forEach((n) => out.push({ value: n, label: n }));
    return out;
  }, [almacenes, existencias]);

  // Filas (con stock/PMP propios del almacén) de CUALQUIER almacén por nombre, sin
  // tener que entrar a su detalle. Lo usa el reporte por almacén desde la lista.
  const rowsDeAlmacen = useCallback((nombre: string): ProductoDecorado[] => {
    const prodMap = new Map(productos.map((p) => [p.id, p]));
    const virtuales = existencias
      .filter((e) => e.almacen === nombre)
      .map((e) => {
        const p = prodMap.get(e.producto_id);
        return p ? ({ ...p, stock: e.stock, precio: e.costo_promedio, almacen: nombre } as Producto) : null;
      })
      .filter((p): p is Producto => p !== null);
    return decorate(virtuales, DEFAULT_POLICY);
  }, [existencias, productos]);

  // Al entrar al detalle de un almacén, cargamos entradas/salidas y consumo de ESE almacén.
  useEffect(() => {
    if (!almacenSel) { setMovStats(new Map()); setConsumo(new Map()); return; }
    let cancelled = false;
    // Ambas consultas son independientes: en paralelo para abrir el detalle más rápido.
    Promise.all([
      movStatsDeAlmacen(almacenSel).catch(() => new Map()),
      consumoDeAlmacen(almacenSel).catch(() => new Map()),
    ]).then(([m, c]) => {
      if (cancelled) return;
      setMovStats(m);
      setConsumo(c);
    });
    return () => { cancelled = true; };
  }, [almacenSel, existencias]);

  const [categorias, setCategorias] = useState<string[]>([]);
  useEffect(() => {
    let cancelled = false;
    getCategorias(productos)
      .then((cs) => { if (!cancelled) setCategorias(cs); })
      .catch(() => { /* defaults via repo */ });
    return () => { cancelled = true; };
  }, [productos]);

  const kpis = useMemo(() => {
    const activos = decoratedScope.filter((p) => p.estado === 'activo');
    const valorTotal = activos.reduce((a, p) => a + p._valor, 0);
    const stockTotal = activos.reduce((a, p) => a + (p.stock ?? 0), 0);
    const promedio = activos.length ? stockTotal / activos.length : 0;
    const criticos = activos.filter((p) => p._critical).length;
    const enFundicion = activos.filter((p) => p.en_fundicion).length;
    return {
      total: activos.length,
      valor: valorTotal,
      promedio,
      criticos,
      enFundicion,
    };
  }, [decoratedScope]);

  const productoActor = appUser?.email ?? user?.email ?? 'sistema';
  const actorName = appUser?.nombre ?? null;

  // ─── handlers ───
  const openVer = useCallback((id: string) => {
    setProductos((curr) => {
      const p = curr.find((x) => x.id === id);
      if (p) setModal({ kind: 'detalle', producto: p });
      return curr;
    });
  }, []);

  const openEditar = useCallback((id: string) => {
    setProductos((curr) => {
      const p = curr.find((x) => x.id === id);
      if (p) setModal({ kind: 'editar', producto: p });
      return curr;
    });
  }, []);

  const openMovimiento = useCallback((id: string) => {
    setProductos((curr) => {
      const p = curr.find((x) => x.id === id);
      if (p) setModal({ kind: 'movimiento', producto: p });
      return curr;
    });
  }, []);

  const askToggleEstado = useCallback((id: string) => {
    setProductos((curr) => {
      const p = curr.find((x) => x.id === id);
      if (p) setModal({ kind: 'confirmToggle', producto: p });
      return curr;
    });
  }, []);

  async function handleCreateOrUpdate(data: ProductoInput) {
    if (modal.kind === 'crear') {
      const dup = await findBySku(data.sku);
      if (dup) throw new Error('Ya existe un producto con ese SKU.');
      const stockInicial = data.stock;
      const created = await createProducto({ ...data, stock: 0, espacio });
      if (stockInicial > 0) {
        await registrarMovimiento({
          producto_id: created.id,
          tipo: 'creacion',
          delta: stockInicial,
          almacen: data.almacen,
          actor: productoActor,
          actor_name: actorName,
          detalle: `Stock inicial al dar de alta el producto · almacén ${data.almacen}`,
          // Costo inicial: fija la línea base del PMP del almacén y queda en la traza.
          precio_unitario: data.precio,
        });
      } else {
        // Sin stock inicial: aun así anclamos el producto a su almacén con una
        // existencia en 0. Las vistas por sede/almacén (inventario, centros) listan
        // desde `existencias`; sin esta fila el producto quedaba invisible ahí y solo
        // aparecía en el catálogo global. Así "creado en inventario → visible en inventario".
        await crearExistenciaInicial(created.id, data.almacen, data.precio);
      }
      notify(`Producto creado: ${data.sku} · ${data.nombre}`, 'success', { link: basePath });
      await reload();
      return;
    }
    if (modal.kind === 'editar') {
      const previo = modal.producto;
      const dup = await findBySku(data.sku);
      if (dup && dup.id !== previo.id) throw new Error('Ya existe otro producto con ese SKU.');
      // El stock es por almacén (existencias); no se edita desde aquí.
      // Se ajusta vía "Movimiento" (entrada/salida/ajuste) en cada almacén.
      const rest: Partial<ProductoInput> = { ...data };
      delete (rest as Partial<ProductoInput>).stock;
      // La ubicación NO se edita desde acá: el formulario la muestra bloqueada.
      // Antes se elegía en un desplegable y cambiarla consolidaba TODO el stock
      // disperso del producto en el almacén elegido —un movimiento grande escondido
      // detrás de un campo que parecía un dato más—. Mover material es explícito:
      // «⇄ Mover producto» o un traslado. Se conserva la ubicación guardada.
      rest.almacen = (previo.almacen || 'General').trim();
      await updateProducto(previo.id, rest);
      notify(`Producto actualizado: ${data.sku} · ${data.nombre}`, 'success', { link: basePath });
      await reload();
    }
  }

  async function handleRegistrarMovimiento(input: MovimientoInput, transfer?: { almacenDestino: string }) {
    if (transfer) {
      await transferir({
        producto_id: input.producto_id,
        almacenOrigen: input.almacen || 'General',
        almacenDestino: transfer.almacenDestino,
        cantidad: Math.abs(input.delta),
        actor: input.actor,
        actor_name: input.actor_name,
        detalle: input.detalle,
      });
      notify(`Transferencia: ${input.almacen} → ${transfer.almacenDestino}`, 'success', { link: basePath });
    } else {
      await registrarMovimiento(input);
      notify(`Movimiento de inventario registrado (${input.tipo})`, 'success', { link: basePath });
    }
    await reload();
  }

  async function handleToggleEstado(p: Producto, motivo?: string) {
    const nuevo = p.estado === 'activo' ? 'inactivo' : 'activo';
    try {
      await setEstadoProducto(p.id, nuevo, { actor: productoActor, motivo });
      notify(`Producto ${nuevo === 'activo' ? 'activado' : 'desactivado'}: ${p.sku}`, 'success', { link: basePath });
      await reload();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'No se pudo cambiar el estado', 'error');
    } finally {
      setModal({ kind: 'none' });
    }
  }

  // ─── almacenes ───
  function setFilter2(key: keyof FilterValues, value: string | string[]) {
    setUi((prev) => ({ ...prev, [key]: value }) as UiState);
  }

  async function handleCrearAlmacen(data: AlmacenInput) {
    await crearAlmacen({ ...data, espacio }, productoActor);
    notify(`Almacén creado: ${data.nombre}`, 'success', { link: basePath });
    await reload();
  }

  async function handleEditarAlmacen(id: string, data: AlmacenInput) {
    await actualizarAlmacen(id, data);
    notify(`Almacén actualizado: ${data.nombre}`, 'success', { link: basePath });
    await reload();
  }

  async function handleEliminarAlmacen(a: Almacen, motivo: string) {
    await cambiarPapeleraAlmacen(a.id, motivo);
    bustCache(['almacenes', 'existencias', 'productos']);
    notify(`Almacén enviado a la papelera: ${a.nombre}`, 'success', { link: basePath });
    if (almacenSel === a.nombre) setAlmacenSel(null);
    setModal({ kind: 'none' });
    await reload();
  }

  // ─── render ───
  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{centroMode ? '▣' : meta.icono} {centroMode ? centroSede : meta.titulo}{esDeposito && <span className="badge" style={{ marginLeft: '.5rem', verticalAlign: 'middle' }}>separado del inventario</span>}</h1>
          <p className="hint muted">
            {centroMode
              ? <>Almacenes y subalmacenes de <strong>{centroSede}</strong>. <span className="muted">Salidas y traslados se hacen desde el módulo Salidas.</span></>
              : esDeposito
              ? <>Depósito aparte: mismos controles que el inventario, con <strong>sus propios almacenes</strong>. <span className="muted">Su total NO suma con el inventario.</span></>
              : <>Catálogo de productos. <span className="muted">Política ABC · A 120% · B 100% · C 80% del stock mínimo</span></>}
          </p>
        </div>
        <div className="actions">
          {!esDeposito && puedeVista('inventario') && (
            <Link to="/app/inventario/telefono" className="btn btn-ghost" title="Inventario y Almacenes con botones grandes para el teléfono: producto nuevo, entrada, salida, traslado y WhatsApp">📱 Vista teléfono</Link>
          )}
          {!centroMode && (
          <button
            className={`btn ${ui.view === 'productos' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setUi((prev) => ({ ...prev, view: 'productos' }))}
          >
            {esDeposito ? 'Depósito general' : '📦 Matanza'}
          </button>
          )}
          {/* Pestaña de almacenes: SOLO en Depósito (mantiene sus tarjetas). En Inventario y en
              los centros, la casiterita se ve con el toggle General/Casiterita. */}
          {!centroMode && esDeposito && (
          <button
            className={`btn ${ui.view === 'almacenes' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => { setAlmacenSel(null); setUi((prev) => ({ ...prev, view: 'almacenes' })); }}
          >
            ▣ Almacenes
          </button>
          )}
          <button
            className="btn btn-ghost"
            onClick={() => {
              // Reporte CONTEXTUAL: en un centro/Matanzas, vista previa directa del PDF de esos
              // productos; en el inventario general (Depósito), abre el selector por almacén.
              if (subVista === 'casiterita') {
                setModal({ kind: 'reporteDinamicoCasiterita' });
              } else if (sedeScope === 'CENTRO DE FUNDICION - MATANZAS') {
                setModal({ kind: 'reporteDinamicoMatanzas', ambito: 'stock', subalmacen: ui.filterAlmacen || null });
              } else if (sedeScope) {
                import('./almacenExport').then(({ descargarAlmacenPdf }) => descargarAlmacenPdf(tituloInventario, filtered)).catch((e) => toast(e instanceof Error ? e.message : 'No se pudo generar el PDF', 'error'));
              } else {
                setReporteFiltroSel(''); setModal({ kind: 'reporteFiltro' });
              }
            }}
            title={subVista === 'casiterita' ? 'Reporte Dinámico de Casiterita (inventario, exportaciones, recepciones y traslados en PDF, Excel, CSV, TXT y WhatsApp)' : (sedeScope === 'CENTRO DE FUNDICION - MATANZAS' ? 'Reporte Dinámico configurable de Matanzas (stock, kárdex, casiterita, alertas)' : (sedeScope ? `Vista previa del PDF de ${tituloInventario}` : 'Reporte de productos por almacén (filtro) con vista previa PDF'))}
          >
            {subVista === 'casiterita' ? '📄 Reporte · Casiterita' : (sedeScope === 'CENTRO DE FUNDICION - MATANZAS' ? '📊 Reporte Dinámico' : `📄 Reporte ${sedeScope ? `· ${tituloInventario}` : 'por almacén'}`)}
          </button>
          {!esDeposito && !centroMode && (
          <button
            className={`btn ${ui.view === 'recepciones' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setUi((prev) => ({ ...prev, view: 'recepciones' }))}
          >
            Recepciones {recepciones.length + comprasRecibir.length > 0 && <span className="badge warning" style={{ marginLeft: '.35rem' }}>{recepciones.length + comprasRecibir.length}</span>}
          </button>
          )}
          {canWrite && (
            <button
              className="btn btn-ghost"
              onClick={() => setGestionCatsOpen(true)}
              title="Gestionar categorías y medidas (renombrar, depurar, eliminar)"
            >
              ⚙ Categorías
            </button>
          )}
          <button
            className="btn btn-ghost"
            onClick={() => { void descargarPlantillaExcel(); }}
            title="Descargar plantilla de carga masiva"
          >
            ↓ Plantilla
          </button>
          {canWrite && (
            <>
              <button
                className="btn btn-ghost"
                onClick={() => fileInputRef.current?.click()}
                disabled={importing}
                title="Importar productos desde un Excel"
              >
                {importing ? 'Importando…' : '↑ Importar Excel'}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                style={{ display: 'none' }}
                onChange={handleFileImport}
              />
            </>
          )}
          {MOSTRAR_GESTION_ALMACENES && canWrite && (
            <button className="btn btn-ghost" onClick={() => setModal({ kind: 'gestionAlmacenes' })} title="Crear, renombrar, organizar y cerrar almacenes y sus secciones">
              🏗 Almacenes
            </button>
          )}
          <button className="btn btn-ghost" onClick={() => setModal({ kind: 'resumen' })} title="Resumen de inventario: almacenes, productos nuevos, salidas y traslados">
            📊 Resumen
          </button>
          {MOSTRAR_PRESALIDAS && (
            <button
              className="btn btn-ghost"
              onClick={() => setModal({ kind: 'presalidas' })}
              title="Borradores de pre-salida para pedir autorización por WhatsApp"
            >
              ⏳ Pre-salidas {conteoPresalidas > 0 && <span className="badge warning" style={{ marginLeft: '.35rem' }}>{conteoPresalidas}</span>}
            </button>
          )}
          {/* 10/11/2026: lo que Golden Touch envió a Los Pinos por el puente (se confirma aquí). */}
          <MaterialGtPorRecibir actor={productoActor} actorName={actorName} canWrite={canWrite} />
          {/* Cola de valuación: solo aparece si hay algo pendiente, y desaparece al vaciarse. */}
          {sinCosto > 0 && (
            <button
              className="btn btn-ghost"
              onClick={() => setModal({ kind: 'sinCosto' })}
              title="Existencias con stock pero valoradas en $0: cargales el costo unitario"
            >
              ⚠ Sin costo <span className="badge warning" style={{ marginLeft: '.35rem' }}>{sinCosto}</span>
            </button>
          )}
          <button
            className="btn btn-ghost"
            onClick={() => setModal({ kind: 'inactivos' })}
            title="Recuperar productos deshabilitados"
          >
            🗑 Papelera de productos <span className="badge" style={{ marginLeft: '.35rem' }}>{inactivosCount}</span>
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setReporteDinamicoGeneralOpen(true)}
            title="Consulta configurable de existencias, mínimos y valorización por almacén"
          >
            📊 Reporte dinámico
          </button>
          <button
            className="btn btn-ghost"
            onClick={() => {
              if (sedeScope === 'CENTRO DE FUNDICION - MATANZAS') {
                setModal({ kind: 'reporteDinamicoMatanzas', ambito: 'stock', subalmacen: ui.filterAlmacen || null });
              } else {
                setModal({ kind: 'export' });
              }
            }}
            title={sedeScope === 'CENTRO DE FUNDICION - MATANZAS' ? 'Reporte Dinámico y exportación de Matanzas' : 'Exportar inventario filtrado'}
          >
            ↓ Exportar
          </button>
          {canWrite && (
            <button className="btn btn-primary" style={{ marginLeft: 'auto' }} onClick={() => setModal({ kind: 'crear' })}>
              + Nuevo producto
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="card" style={{ borderColor: 'var(--danger)', marginBottom: '1rem' }}>
          <strong>Error:</strong> {error}
        </div>
      )}

      {/* KPIs y alertas: en el inventario general, en cada centro y en Subalmacenes (Matanza). */}
      {modoInventario && !(subVista === 'casiterita' && (casDetalleOpen || casPmpOpen)) && (
      <>
      {sedeScope && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '.6rem', marginBottom: '.85rem', flexWrap: 'wrap' }}>
          <h2 style={{ margin: 0 }}>📍 {tituloInventario}</h2>
          {almacenesDeScope && (almacenesDeScope.cas.length > 0 || almacenesDeScope.bruto.length > 0 || almacenesDeScope.refinado.length > 0) && (
            <div className="view-toggle" role="tablist" aria-label="Vista de inventario" style={{ marginLeft: '.25rem' }}>
              <button className={subVista === 'general' ? 'active' : ''} onClick={() => { setSubVista('general'); setCasDetalleOpen(false); setCasPmpOpen(false); }}>📦 General</button>
              {almacenesDeScope.cas.length > 0 && (
                <button className={subVista === 'casiterita' ? 'active' : ''} onClick={() => setSubVista('casiterita')}>⛏ Casiterita</button>
              )}
              {almacenesDeScope.bruto.length > 0 && (
                <button className={subVista === 'bruto' ? 'active' : ''} onClick={() => { setSubVista('bruto'); setCasDetalleOpen(false); setCasPmpOpen(false); }}>🔩 Estaño en bruto</button>
              )}
              {almacenesDeScope.refinado.length > 0 && (
                <button className={subVista === 'refinado' ? 'active' : ''} onClick={() => { setSubVista('refinado'); setCasDetalleOpen(false); setCasPmpOpen(false); }}>✨ Estaño refinado</button>
              )}
            </div>
          )}
        </div>
      )}
      <div className="kpi-grid" style={{ marginBottom: '1rem' }}>
        <div className="kpi">
          <div className="icon">⬢</div>
          <div className="label">Productos activos</div>
          <div className="value">{num(kpis.total)}</div>
          <div className="delta">SKUs en catálogo</div>
        </div>
        <div className="kpi">
          <div className="icon">$</div>
          <div className="label">Valor del inventario</div>
          <div className="value">{money(kpis.valor)}</div>
          <div className="delta">stock × precio</div>
        </div>
        <div className="kpi">
          <div className="icon">⚠</div>
          <div className="label">En estado crítico</div>
          <div className="value">{num(kpis.criticos)}</div>
          <div className={kpis.criticos > 0 ? 'delta down' : 'delta'}>
            {kpis.criticos > 0 ? 'requieren atención' : 'todo en orden'}
          </div>
        </div>
        {!esDeposito && (
        <a
          className="kpi"
          href="#/app/produccion"
          style={{ cursor: 'pointer', textDecoration: 'none', color: 'inherit' }}
          title="Ver órdenes de fundición en curso"
        >
          <div className="icon">🔥</div>
          <div className="label">En fundición</div>
          <div className="value">{num(enProduccion)}</div>
          <div className={enProduccion > 0 ? 'delta down' : 'delta'}>
            {enProduccion > 0 ? `${num(enProduccion)} en curso` : 'ninguno en proceso'}
          </div>
        </a>
        )}
      </div>

      <AlertasStock productos={decoratedScope} onVerProducto={openVer} />
      </>
      )}

      {/* ⛏ Casiterita: banner valorizado (Peso Casiterita × Tasa por centro/aliado) + botón al detalle. */}
      {subVista === 'casiterita' && !casDetalleOpen && !casPmpOpen && sedeScope === 'LOS PINOS' && (
        <AvisoCierresPorPasar onAbrir={() => setCasPmpOpen(true)} />
      )}
      {subVista === 'casiterita' && !casDetalleOpen && !casPmpOpen && sedeScope && (
        <CasiteritaResumen onOpenDetalle={() => setCasDetalleOpen(true)}
          onOpenPmp={sedeScope === 'LOS PINOS' ? () => setCasPmpOpen(true) : undefined} />
      )}

      {(subVista === 'casiterita' && casPmpOpen) ? (
        <CasiteritaPmpView actorName={actorName} canWrite={canWrite} esAdmin={appUser?.role === 'admin'} onClose={() => setCasPmpOpen(false)} />
      ) : (subVista === 'casiterita' && casDetalleOpen) ? (
        <CasiteritaDetalleView actor={productoActor} actorName={actorName} canWrite={canWrite} onClose={() => setCasDetalleOpen(false)} />
      ) : ui.view === 'recepciones' ? (
        <>
          {/* El histórico va junto a lo pendiente: es la misma pregunta en dos
              tiempos —qué falta recibir y qué se recibió—, y hasta ahora la
              segunda solo se podía responder consultando la base. */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '.6rem' }}>
            <button className="btn btn-ghost" onClick={() => setHistRecepciones(true)}
              title="Qué se recibió, quién lo recibió y a qué almacén entró">
              🧾 Histórico de recepciones
            </button>
          </div>
          <RecepcionesPendientes ordenes={recepciones} compras={comprasRecibir} almacenes={almacenes} actor={productoActor} actorName={actorName} onRecibida={reload} />
        </>
      ) : (ui.view === 'almacenes' && esDeposito) ? (
        <div style={{ display: 'flex', gap: '1rem', alignItems: 'flex-start' }}>
          {centroMode && (
          <aside style={{ width: 270, flexShrink: 0, position: 'sticky', top: '.5rem', maxHeight: '82vh', overflowY: 'auto', borderRight: '1px solid var(--border)', paddingRight: '.5rem' }}>
            <div style={{ fontWeight: 700, margin: '.2rem .3rem .5rem' }}>▣ Almacenes</div>
            <ArbolAlmacenesPanel
              almacenes={almacenes}
              sedesIncluidas={[centroSede!]}
              seleccionado={almacenSel}
              valores={valoresRollup}
              onSelect={(n) => { setAlmacenSel(n); }}
            />
          </aside>
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
        {almacenSel ? (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: '.75rem', marginBottom: '.75rem', flexWrap: 'wrap' }}>
              <button className="btn btn-ghost" onClick={() => setAlmacenSel(null)}>← Volver a almacenes</button>
              <h2 style={{ margin: 0 }}>▣ {almacenSel}</h2>
              <span className="muted mono">{money(almacenRows.reduce((s, p) => s + (Number(p.stock) || 0) * (Number(p.precio) || 0), 0))} · {num(almacenRows.length)} producto(s) propios</span>
              {(() => {
                const almObj = almacenes.find((a) => a.nombre === almacenSel);
                const subs = almObj ? hijosDe(almObj.id, almacenes) : [];
                return subs.length > 0 ? (
                  <button
                    className="btn btn-ghost btn-sm"
                    title={`Ver los ${subs.length} subalmacén(es) de ${almacenSel}`}
                    onClick={() => { setSedeSel(almObj!.sede?.trim() || 'Sin sede'); setAlmacenNavId(almObj!.id); setAlmacenSel(null); }}
                  >▣ Subalmacenes ({subs.length}) ›</button>
                ) : null;
              })()}
              <div style={{ display: 'flex', gap: '.4rem', marginLeft: 'auto', flexWrap: 'wrap' }}>
                {canWrite && (
                  <button className="btn btn-primary btn-sm" onClick={() => setModal({ kind: 'crear' })} title={`Agregar un producto directamente en ${almacenSel}`}>+ Nuevo producto</button>
                )}
                {canWrite && (
                  <button className="btn btn-ghost btn-sm" onClick={() => setGestionCatsOpen(true)} title="Gestionar categorías y medidas">⚙ Categorías</button>
                )}
                <button className="btn btn-ghost btn-sm" onClick={() => { void descargarPlantillaExcel(); }} title="Descargar plantilla de carga masiva">↓ Plantilla</button>
                <button className="btn btn-primary btn-sm" onClick={() => setConsumoAlmacen(almacenSel)} title="Gráfica de consumo por producto de este almacén">📊 Consumo</button>
                <button className="btn btn-ghost btn-sm" disabled={!almacenRows.length}
                  onClick={() => import('./almacenExport').then(({ descargarAlmacenExcel }) => descargarAlmacenExcel(almacenSel, almacenRows)).catch((e) => toast(e instanceof Error ? e.message : 'No se pudo generar el Excel', 'error'))}>↓ Excel</button>
                <button className="btn btn-ghost btn-sm" disabled={!almacenRows.length}
                  onClick={() => import('./almacenExport').then(({ descargarAlmacenPdf }) => descargarAlmacenPdf(almacenSel, almacenRows)).catch((e) => toast(e instanceof Error ? e.message : 'No se pudo generar el PDF', 'error'))}>↓ PDF</button>
              </div>
            </div>
            <div className="view-toggle" role="tablist" aria-label="Vista del almacén" style={{ marginBottom: '.75rem', marginLeft: 0 }}>
              <button className={detalleLayout === 'kanban' ? 'active' : ''} onClick={() => setDetalleLayout('kanban')}>▦ Kanban</button>
              <button className={detalleLayout === 'lista' ? 'active' : ''} onClick={() => setDetalleLayout('lista')}>☰ Lista</button>
            </div>
            <InventarioFilterbar values={ui} categorias={categorias} onChange={setFilter2} />
            {loading ? (
              <EmptyState message="Cargando productos…" icon="◔" />
            ) : detalleLayout === 'kanban' ? (
              <AlmacenKanban rows={almacenRows} consumo={consumo} onView={openVer} />
            ) : (
              <>
                <ProductosTable
                  rows={paginacionAlmacen.items}
                  onView={openVer}
                  onEdit={openEditar}
                  onMovimiento={openMovimiento}
                  onToggleEstado={askToggleEstado}
                  canWrite={canWrite}
                  movStats={movStats}
                  onMover={canWrite ? setMoverProd : undefined}
                  onPresencia={canWrite ? setPresenciaProd : undefined}
                  stockLabel={`Stock en ${almacenSel ?? 'almacén'}`}
                />
                <PaginacionBarra
                  pagina={paginacionAlmacen.pagina}
                  totalPaginas={paginacionAlmacen.totalPaginas}
                  totalItems={paginacionAlmacen.totalItems}
                  desde={paginacionAlmacen.desde}
                  hasta={paginacionAlmacen.hasta}
                  onCambiarPagina={setPaginaAlmacen}
                />
              </>
            )}
          </>
        ) : !sedeSel ? (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', marginBottom: '.85rem', flexWrap: 'wrap' }}>
              <h2 style={{ margin: 0 }}>📍 Sedes</h2>
              <span className="muted" style={{ fontSize: '.85rem' }}>Elegí una sede para ver sus almacenes.</span>
              <button
                className="btn btn-ghost"
                style={{ marginLeft: 'auto' }}
                title="Descargar un PDF de todo el inventario, por almacenes y subalmacenes"
                onClick={() => import('./almacenExport').then(({ descargarReporteAlmacenesPdf }) => descargarReporteAlmacenesPdf(espacio)).catch((e) => toast(e instanceof Error ? e.message : 'No se pudo generar el reporte', 'error'))}
              >
                📄 Reporte general (PDF)
              </button>
              {canWrite && (
                <button className="btn btn-primary" style={{ padding: '.7rem 1.3rem', fontSize: '1.02rem', fontWeight: 700 }} onClick={() => setModal({ kind: 'almacenCrear' })}>
                  + Agregar almacén
                </button>
              )}
            </div>
            {loading ? (
              <EmptyState message="Cargando almacenes…" icon="◔" />
            ) : (
              // En Inventario, la vista "Subalmacenes" muestra SOLO las sedes que NO se
              // movieron al submenú del sidebar (Matanzas y legados). Los Pinos y los
              // centros de acopio ahora viven en el submenú "Almacenes".
              <SedesView almacenes={almacenes.filter((a) => !SEDES_ARBOL.includes((a.sede ?? '').trim().toUpperCase()))} valores={valoresAlm} canWrite={canWrite}
                onSelectSede={(s) => { setSedeSel(s); setAlmacenNavId(null); }}
                onEditarSede={(s) => setModal({ kind: 'sedeEditar', sede: s })} />
            )}
          </>
        ) : (() => {
          const sedeAlmacenes = almacenes.filter((a) => (a.sede?.trim() || 'Sin sede') === sedeSel);
          // Si la sede tiene un único almacén padre (ej. "Los Pinos"), se salta ese
          // nivel redundante y se muestran directo sus subalmacenes.
          const roots = raices(sedeAlmacenes);
          // Se salta el almacén raíz único (nivel redundante) SOLO si ese almacén no tiene
          // productos propios. Si los tiene (ej. "General" con 250 productos), NO se salta,
          // para que el usuario pueda verlo y entrar a sus productos.
          const rootPropios = roots.length === 1 ? (valoresAlm[roots[0].nombre]?.items ?? 0) : 0;
          const autoPadre = !almacenNavId && roots.length === 1 && hijosDe(roots[0].id, sedeAlmacenes).length > 0 && rootPropios === 0 ? roots[0] : null;
          const nivelParentId = almacenNavId ?? (autoPadre ? autoPadre.id : null);
          const padre = almacenNavId ? almacenes.find((a) => a.id === almacenNavId) ?? null : null;
          // Contenedor donde se agregaría: el padre que estamos viendo (manual o auto).
          const contenedor = padre ?? autoPadre;
          return (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', marginBottom: '.85rem', flexWrap: 'wrap' }}>
              {padre ? (
                <>
                  <button className="btn btn-ghost" onClick={() => setAlmacenNavId(null)}>← Volver a {sedeSel}</button>
                  <h2 style={{ margin: 0 }}>▣ {nombreCortoAlmacen(padre, almacenes)}</h2>
                </>
              ) : (
                <>
                  {!centroMode && <button className="btn btn-ghost" onClick={() => setSedeSel(null)}>← Volver a sedes</button>}
                  <h2 style={{ margin: 0 }}>📍 {sedeSel}</h2>
                </>
              )}
              <div className="view-toggle" role="tablist" aria-label="Vista de almacenes" style={{ marginLeft: '.5rem' }}>
                <button
                  className={ui.almacenLayout === 'kanban' ? 'active' : ''}
                  onClick={() => setUi((prev) => ({ ...prev, almacenLayout: 'kanban' }))}
                >
                  ▦ Kanban
                </button>
                <button
                  className={ui.almacenLayout === 'lista' ? 'active' : ''}
                  onClick={() => setUi((prev) => ({ ...prev, almacenLayout: 'lista' }))}
                >
                  ☰ Lista
                </button>
              </div>
              {canWrite && (
                <button className="btn btn-primary" style={{ marginLeft: 'auto', padding: '.7rem 1.3rem', fontSize: '1.02rem', fontWeight: 700 }}
                  onClick={() => setModal(contenedor ? { kind: 'almacenCrear', parentId: contenedor.id } : { kind: 'almacenCrear', sede: sedeSel })}>
                  + Agregar subalmacén
                </button>
              )}
            </div>
            {loading ? (
              <EmptyState message="Cargando almacenes…" icon="◔" />
            ) : (
              <AlmacenesView
                almacenes={sedeAlmacenes}
                valores={valoresRollup}
                layout={ui.almacenLayout}
                canWrite={canWrite}
                parentId={nivelParentId}
                onSelect={setAlmacenSel}
                onDrill={(a) => setAlmacenNavId(a.id)}
                onConsumo={setConsumoAlmacen}
                onReporte={setReporteAlmacen}
                onEditar={(a) => setModal({ kind: 'almacenEditar', almacen: a })}
                onEliminar={(a) => setModal({ kind: 'almacenEliminar', almacen: a })}
                onAgregarSub={(a) => setModal({ kind: 'almacenCrear', parentId: a.id })}
              />
            )}
          </>
          );
        })()}
          </div>
        </div>
      ) : (
        <>
          <InventarioFilterbar
            values={ui}
            categorias={categorias}
            almacenes={almacenesDeScope ? subalmacenesScopeOpts : almacenNombres}
            almacenTodosLabel={almacenesDeScope ? 'Todos los subalmacenes' : 'Todos los almacenes'}
            almacenPlaceholder={almacenesDeScope ? 'Subalmacén' : undefined}
            onChange={setFilter2}
          />
          {loading ? (
            <EmptyState message="Cargando productos…" icon="◔" />
          ) : (
            <>
              <ProductosTable
                rows={paginacionProductos.items}
                onView={openVer}
                onEdit={openEditar}
                onMovimiento={openMovimiento}
                onToggleEstado={askToggleEstado}
                canWrite={canWrite}
                stockLabel={etiquetaStock}
              />
              <PaginacionBarra
                pagina={paginacionProductos.pagina}
                totalPaginas={paginacionProductos.totalPaginas}
                totalItems={paginacionProductos.totalItems}
                desde={paginacionProductos.desde}
                hasta={paginacionProductos.hasta}
                onCambiarPagina={setPaginaProductos}
              />
            </>
          )}
        </>
      )}

      {/* Modales */}
      {modal.kind === 'sinCosto' && (
        <SinCostoModal
          actor={productoActor}
          actorName={actorName}
          canWrite={canWrite}
          onClose={() => setModal({ kind: 'none' })}
          onValuado={() => { void reload(); }}
        />
      )}

      {modal.kind === 'resumen' && (
        <ResumenInventarioModal
          productos={productos}
          existencias={existencias}
          almacenes={almacenes}
          onClose={() => setModal({ kind: 'none' })}
        />
      )}
      {modal.kind === 'crear' && (
        <ProductoForm
          producto={null}
          productos={productos}
          /* Anti-duplicados: para mostrar DÓNDE tiene stock un producto que ya existe. */
          existencias={existencias}
          /* «Usar este»: en vez de crear un SKU nuevo, se abre el movimiento del que ya
             existe para cargarle stock en el almacén que haga falta. */
          onUsarExistente={(p) => setModal({ kind: 'movimiento', producto: p })}
          espacio={espacio}
          /* La ubicación NO se elige: el producto se crea donde estás parado. Dentro de un
             almacén/sub-almacén, ese almacén; en una sede, su almacén principal. Solo el
             Depósito (sin sede) sigue mostrando el selector, porque no hay qué deducir. */
          fixedAlmacen={ui.view === 'almacenes' ? (almacenSel ?? defaultAlmacenCrear) : defaultAlmacenCrear}
          /* En un centro/scope (lista normal): arranca en el almacén del scope, no en "General". */
          defaultAlmacen={defaultAlmacenCrear}
          /* Parado en una sede/centro: el selector se limita a ESA sede (Matanza→Matanza,
             La Esperanza→La Esperanza…), así el producto no salta por error a otra sede. */
          soloSede={sedeScope}
          onClose={() => setModal({ kind: 'none' })}
          onSubmit={handleCreateOrUpdate}
        />
      )}
      {modal.kind === 'editar' && (
        <ProductoForm
          producto={modal.producto}
          productos={productos}
          espacio={espacio}
          onClose={() => setModal({ kind: 'none' })}
          onSubmit={handleCreateOrUpdate}
        />
      )}
      {modal.kind === 'detalle' && (
        <ProductoDetail
          producto={modal.producto}
          origen={{ sede: sedeScope, almacen: ui.view === 'almacenes' ? almacenSel : (almacenesDeScope ? filtroAlmEnScope : null) }}
          onClose={() => setModal({ kind: 'none' })}
        />
      )}
      {modal.kind === 'movimiento' && (
        <MovimientoForm
          producto={modal.producto}
          existencias={existMap.get(modal.producto.id) ?? []}
          almacenesList={almacenesOfrecibles.filter((a) => a.estado === 'activo').map((a) => a.nombre)}
          fixedAlmacen={ui.view === 'almacenes' ? almacenSel : null}
          preferAlmacen={preferAlmacenMovimiento(modal.producto.id)}
          actorEmail={productoActor}
          actorName={actorName}
          onClose={() => setModal({ kind: 'none' })}
          onSubmit={handleRegistrarMovimiento}
        />
      )}
      {modal.kind === 'inactivos' && (
        <ProductosInactivosModal
          productos={productos}
          canWrite={canWrite}
          modulo={espacio === 'deposito' ? 'deposito' : 'inventario'}
          puedeVaciar={can(meta.modulo, 'vaciar_papelera')}
          onClose={() => setModal({ kind: 'none' })}
          onReactivado={reload}
        />
      )}
      {modal.kind === 'confirmToggle' && modal.producto.estado === 'activo' && (
        // Borrado (desactivación): destructivo → exige escribir el nombre del producto.
        <EliminarProductoDialog
          producto={modal.producto}
          onCancel={() => setModal({ kind: 'none' })}
          onConfirm={(motivo) => handleToggleEstado(modal.producto, motivo)}
        />
      )}
      {modal.kind === 'confirmToggle' && modal.producto.estado !== 'activo' && (
        <ConfirmDialog
          title="Activar producto"
          message={`¿Confirmas activar "${modal.producto.nombre}" (${modal.producto.sku})?`}
          confirmText="Activar"
          onCancel={() => setModal({ kind: 'none' })}
          onConfirm={() => handleToggleEstado(modal.producto)}
        />
      )}
      {/* Consumo por producto de un almacén — disponible desde la tarjeta y desde el detalle. */}
      {moverProd && almacenSel && (
        <MoverProductoModal
          producto={{ id: moverProd.id, nombre: moverProd.nombre }}
          almacenOrigen={almacenSel}
          stockDisponible={Number(moverProd.stock) || 0}
          almacenes={almacenesOfrecibles.map((a) => a.nombre)}
          actor={productoActor}
          actorName={actorName}
          onClose={() => setMoverProd(null)}
          onDone={() => { void reload(); }}
        />
      )}
      {presenciaProd && (
        <PresenciaAlmacenModal
          producto={{ id: presenciaProd.id, nombre: presenciaProd.nombre, sku: presenciaProd.sku, precio: Number(presenciaProd.precio) || 0 }}
          almacenes={almacenesOfrecibles}
          existencias={existencias.filter((e) => e.producto_id === presenciaProd.id)}
          onClose={() => setPresenciaProd(null)}
          onDone={() => { void reload(); }}
        />
      )}
      {consumoAlmacen && (
        <ConsumoChartModal
          title={`Consumo · ${consumoAlmacen}`}
          subtitle="Consumo de productos de este almacén (salidas y consumo de fundición). La gráfica muestra cada producto; el valor en $ usa el costo del movimiento."
          cargar={async (desde, hasta) => {
            const items = await consumoPorProductoEnAlmacen(consumoAlmacen, desde, hasta);
            return items.map((x) => ({ id: x.producto_id, label: x.nombre, sub: x.sku, unidad: x.unidad, cantidad: x.cantidad, valor: x.valor }));
          }}
          onClose={() => setConsumoAlmacen(null)}
        />
      )}
      {reporteAlmacen && (() => {
        const rows = rowsDeAlmacen(reporteAlmacen);
        const valor = rows.reduce((a, p) => a + ((p as ProductoDecorado)._valor ?? (Number(p.stock) || 0) * (Number(p.precio) || 0)), 0);
        return (
          <Modal
            title={`📄 Reporte · ${reporteAlmacen}`}
            size="sm"
            onClose={() => setReporteAlmacen(null)}
            footer={
              <>
                <button className="btn btn-ghost" onClick={() => setReporteAlmacen(null)}>Cerrar</button>
                <button className="btn btn-ghost" disabled={!rows.length}
                  onClick={() => import('./almacenExport').then(({ descargarAlmacenExcel }) => descargarAlmacenExcel(reporteAlmacen, rows)).catch((e) => toast(e instanceof Error ? e.message : 'No se pudo generar el Excel', 'error'))}>↓ Excel</button>
                <button className="btn btn-primary" disabled={!rows.length}
                  onClick={() => import('./almacenExport').then(({ descargarAlmacenPdf }) => descargarAlmacenPdf(reporteAlmacen, rows)).catch((e) => toast(e instanceof Error ? e.message : 'No se pudo generar el PDF', 'error'))}>↓ PDF</button>
              </>
            }
          >
            {!rows.length ? (
              <p className="hint muted" style={{ margin: 0 }}>Este almacén no tiene productos con existencia. Si tiene subalmacenes, generá el reporte de cada uno.</p>
            ) : (
              <p style={{ margin: 0 }}>
                <strong>{num(rows.length)}</strong> producto(s) · valor total <strong className="mono">{money(valor)}</strong>.<br />
                <span className="muted" style={{ fontSize: '.84rem' }}>Elegí el formato. El PDF se abre en vista previa con botón de descarga.</span>
              </p>
            )}
          </Modal>
        );
      })()}
      {modal.kind === 'reporteFiltro' && (() => {
        const rows = reporteFiltroSel ? rollupAlmacen(reporteFiltroSel) : [];
        const valor = rows.reduce((a, p) => a + (p._valor ?? (Number(p.stock) || 0) * (Number(p.precio) || 0)), 0);
        return (
          <Modal
            title={`📄 Reporte por almacén · ${meta.titulo}`}
            size="sm"
            onClose={() => setModal({ kind: 'none' })}
            footer={
              <>
                <button className="btn btn-ghost" onClick={() => setModal({ kind: 'none' })}>Cerrar</button>
                <button className="btn btn-ghost" disabled={!rows.length}
                  onClick={() => import('./almacenExport').then(({ descargarAlmacenExcel }) => descargarAlmacenExcel(reporteFiltroSel, rows)).catch((e) => toast(e instanceof Error ? e.message : 'No se pudo generar el Excel', 'error'))}>↓ Excel</button>
                <button className="btn btn-primary" disabled={!rows.length}
                  onClick={() => import('./almacenExport').then(({ descargarAlmacenPdf }) => descargarAlmacenPdf(reporteFiltroSel, rows)).catch((e) => toast(e instanceof Error ? e.message : 'No se pudo generar el PDF', 'error'))}>↓ PDF (vista previa)</button>
              </>
            }
          >
            <div className="form-row">
              <label>Almacén {reporteFiltroSel && <span className="muted" style={{ fontWeight: 400 }}>· elegido: <strong>{reporteFiltroSel}</strong></span>}</label>
              <AlmacenArbol almacenes={almacenesOfrecibles} existencias={existencias} value={reporteFiltroSel} onChange={setReporteFiltroSel} />
              <small className="hint muted" style={{ fontSize: '.72rem' }}>Tocá un almacén <strong>general</strong> (trae también sus subalmacenes) o desplegá con ▸ para elegir un <strong>subalmacén</strong>.</small>
            </div>
            {reporteFiltroSel ? (
              !rows.length ? (
                <p className="hint muted" style={{ margin: '.4rem 0 0' }}>Ese almacén no tiene productos con existencia.</p>
              ) : (
                <p style={{ margin: '.4rem 0 0' }}>
                  <strong>{num(rows.length)}</strong> producto(s) · valor total <strong className="mono">{money(valor)}</strong>.<br />
                  <span className="muted" style={{ fontSize: '.84rem' }}>El PDF se abre en vista previa con botón de descarga.</span>
                </p>
              )
            ) : (
              <p className="hint muted" style={{ margin: '.4rem 0 0' }}>Elegí un almacén para ver su total y descargar el reporte. Para TODOS los almacenes usá «📄 Reporte general» en la vista de Almacenes.</p>
            )}
          </Modal>
        );
      })()}
      {modal.kind === 'reporteDinamicoMatanzas' && (
        <ReporteInventarioMatanzasModal
          ambitoInicial={modal.ambito ?? 'stock'}
          subalmacenInicial={modal.subalmacen ?? null}
          onClose={() => setModal({ kind: 'none' })}
        />
      )}
      {modal.kind === 'reporteDinamicoCasiterita' && (
        <ReporteDinamicoCasiteritaModal onClose={() => setModal({ kind: 'none' })} />
      )}
      {reporteDinamicoGeneralOpen && (
        <ReporteDinamicoGenericoModal
          config={CONFIG_REPORTE_INVENTARIO}
          onClose={() => setReporteDinamicoGeneralOpen(false)}
        />
      )}
      {modal.kind === 'export' && (
        <ExportInventarioModal
          productos={productos}
          scope={sedeScope ? { titulo: tituloInventario, general: scopeGeneral, casiterita: scopeCasiterita } : undefined}
          almacenesTabla={almacenes}
          onClose={() => setModal({ kind: 'none' })}
        />
      )}
      {modal.kind === 'presalidas' && (
        <PreSalidasModal
          almacen={ui.filterAlmacen || almacenSel || 'General'}
          productos={productos.map((p) => ({ ...p, stock_almacen: p.stock }))}
          actor={productoActor}
          actorName={actorName}
          quien={actorName || productoActor}
          onClose={() => {
            setModal({ kind: 'none' });
            void cargarConteoPresalidas();
          }}
        />
      )}
      {modal.kind === 'import' && (
        <ImportarExcelModal
          analisis={modal.analisis}
          /* Filas sin columna «almacen» entran al almacén del scope actual, no en "General". */
          defaultAlmacen={defaultAlmacenCrear}
          onClose={() => setModal({ kind: 'none' })}
          onImportado={() => { void reload(); }}
        />
      )}
      {modal.kind === 'almacenCrear' && (
        <AlmacenForm
          almacenes={almacenes}
          parentPreset={modal.parentId ?? null}
          sedePreset={modal.sede ?? null}
          onClose={() => setModal({ kind: 'none' })}
          onSubmit={handleCrearAlmacen}
        />
      )}
      {modal.kind === 'almacenEditar' && (
        <AlmacenForm
          almacen={modal.almacen}
          almacenes={almacenes}
          onClose={() => setModal({ kind: 'none' })}
          onSubmit={(data) => handleEditarAlmacen(modal.almacen.id, data)}
        />
      )}
      {modal.kind === 'almacenEliminar' && (
        <EnviarRegistroPapelera nombre={modal.almacen.nombre} conAdjuntos={false}
          aviso="Para archivar un almacén con productos asignados, abre Gestión de almacenes."
          onClose={() => setModal({ kind: 'none' })}
          onConfirm={(motivo) => handleEliminarAlmacen(modal.almacen, motivo)}
        />
      )}
      {modal.kind === 'gestionAlmacenes' && (
        <GestionAlmacenesModal
          espacio={espacio}
          actor={productoActor}
          actorName={actorName}
          canFull={can(meta.modulo, 'full')}
          onClose={() => setModal({ kind: 'none' })}
          onChanged={async () => { setAlmacenSel(null); setSedeSel(centroSede); await reload(); }}
        />
      )}
      {modal.kind === 'sedeEditar' && (
        <SedeRenameModal
          sede={modal.sede}
          onClose={() => setModal({ kind: 'none' })}
          onSaved={async () => { setModal({ kind: 'none' }); setSedeSel(null); await reload(); }}
        />
      )}

      {gestionCatsOpen && (
        <GestionarCategoriasModal
          titulo="Categorías y medidas de inventario"
          onClose={() => setGestionCatsOpen(false)}
          modos={[
            {
              key: 'categorias',
              label: 'Categorías',
              categorias,
              conteoUso: conteoCats,
              entidadLabel: 'producto',
              terminoSingular: 'categoría',
              onRenombrar: (o, n) => renombrarCategoria(o, n, productoActor),
              onEliminar: (n) => eliminarCategoria(n),
              onAgregar: (n) => addCategoria(n, productoActor),
              onCambioAplicado: async () => {
                await reload();
                setCategorias(await getCategorias(productos));
                setConteoCats(await contarProductosPorCategoria());
              },
            },
            {
              key: 'medidas',
              label: 'Medidas',
              categorias: unidadesGestion,
              conteoUso: conteoMedidas,
              entidadLabel: 'producto',
              terminoSingular: 'medida',
              onRenombrar: (o, n) => renombrarUnidad(o, n, productoActor),
              // Borrar una medida ya existente es acción de FULL CONTROL: los analistas
              // (escritura, sin full) pueden agregar/renombrar pero NO eliminar medidas.
              onEliminar: can('inventario', 'full') ? (n) => eliminarUnidad(n) : undefined,
              onAgregar: (n) => addUnidad(n, productoActor),
              onCambioAplicado: async () => {
                await reload();
                setUnidadesGestion(await getUnidadesRaw(productos));
                setConteoMedidas(await contarProductosPorUnidad());
              },
            },
          ]}
        />
      )}

      {histRecepciones && (
        <RecepcionesHistorialModal productos={productos} onClose={() => setHistRecepciones(false)} />
      )}
    </div>
  );
}

/** Inventario principal (ruta /app/inventario). */
export function InventarioPage() {
  return <InventarioModulo espacio="principal" />;
}

/** DEPÓSITO: mismo módulo, espacio separado (ruta /app/deposito). Su total no suma con el inventario. */
export function DepositoPage() {
  return <InventarioModulo espacio="deposito" />;
}

/** Centros que viven como VISTA propia en el submenú "Almacenes" del sidebar.
 *  slug (URL) → nombre de sede (tal como está en la tabla `almacenes`). */
export const CENTROS_ALMACEN: Array<{ slug: string; sede: string; label: string; icon: string }> = [
  { slug: 'los-pinos', sede: 'LOS PINOS', label: 'Los Pinos', icon: '🌲' },
  { slug: 'el-burro', sede: 'CENTRO DE ACOPIO - EL BURRO', label: 'El Burro', icon: '🏭' },
  { slug: 'la-esperanza', sede: 'CENTRO DE ACOPIO - LA ESPERANZA', label: 'La Esperanza', icon: '🏭' },
  { slug: 'los-pijiguaos', sede: 'CENTRO DE ACOPIO - LOS PIJIGUAOS', label: 'Los Pijiguaos', icon: '🏭' },
  { slug: 'parguaza', sede: 'CENTRO DE ACOPIO - PARGUAZA', label: 'Parguaza', icon: '🏭' },
];

/** VISTA DE CENTRO (ruta /app/almacenes/:sede): reutiliza el módulo de inventario
 *  bloqueado en la sede del centro (Los Pinos, El Burro, La Esperanza…). */
export function AlmacenCentroPage() {
  const { sede: slug } = useParams<{ sede: string }>();
  const centro = CENTROS_ALMACEN.find((c) => c.slug === slug);
  if (!centro) return <Navigate to="/app/inventario" replace />;
  // key: fuerza el remonte del módulo al cambiar de centro (reinicia el estado interno).
  return <InventarioModulo key={centro.slug} espacio="principal" centroSede={centro.sede} />;
}

/* ───────── Árbol de almacenes: general (padre) → desplegar subalmacenes ─────────
   Reemplaza al <select> plano del reporte por almacén: se listan los almacenes
   GENERALES y cada uno se despliega (▸/▾) para ver sus subalmacenes. Elegir un
   padre trae su roll-up (con subalmacenes); elegir un subalmacén acota a ese. */
function AlmacenArbol({ almacenes, existencias, value, onChange }: {
  almacenes: Almacen[]; existencias: Existencia[]; value: string; onChange: (n: string) => void;
}) {
  const activos = useMemo(() => almacenes.filter((a) => a.estado === 'activo'), [almacenes]);
  const hijosDeMap = useMemo(() => {
    const m = new Map<string | null, Almacen[]>();
    for (const a of activos) {
      const k = a.parent_id ?? null;
      const arr = m.get(k) ?? [];
      arr.push(a); m.set(k, arr);
    }
    for (const arr of m.values()) arr.sort((x, y) => x.nombre.localeCompare(y.nombre, 'es'));
    return m;
  }, [activos]);
  const catNames = useMemo(() => new Set(activos.map((a) => a.nombre)), [activos]);
  const legados = useMemo(
    () => Array.from(new Set(existencias.map((e) => e.almacen).filter((n) => n && !catNames.has(n)))).sort((a, b) => a.localeCompare(b, 'es')),
    [existencias, catNames],
  );
  const [abiertos, setAbiertos] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setAbiertos((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const btnSel = (activo: boolean): CSSProperties => ({
    flex: 1, textAlign: 'left', padding: '.32rem .5rem', borderRadius: 6, border: 'none', cursor: 'pointer',
    background: activo ? 'var(--brand, #ff8a00)' : 'transparent', color: activo ? '#1a1a1a' : 'inherit',
  });

  const renderNodo = (a: Almacen, depth: number): ReactNode => {
    const kids = hijosDeMap.get(a.id) ?? [];
    const abierto = abiertos.has(a.id);
    const sel = value === a.nombre;
    return (
      <div key={a.id}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '.2rem', paddingLeft: depth * 16 }}>
          {kids.length ? (
            <button type="button" className="btn btn-sm btn-ghost" style={{ padding: '0 .3rem', minWidth: 24 }}
              onClick={() => toggle(a.id)} title={abierto ? 'Contraer' : 'Ver subalmacenes'}>{abierto ? '▾' : '▸'}</button>
          ) : <span style={{ display: 'inline-block', width: 24 }} />}
          <button type="button" onClick={() => onChange(a.nombre)} style={{ ...btnSel(sel), fontWeight: depth === 0 ? 600 : 400 }}>
            {nombreCortoAlmacen(a, almacenes)}
            {kids.length ? <span className="muted" style={{ fontSize: '.72rem', color: sel ? '#1a1a1a' : undefined }}> · {kids.length} sub</span> : null}
          </button>
        </div>
        {abierto && kids.map((k) => renderNodo(k, depth + 1))}
      </div>
    );
  };

  const roots = hijosDeMap.get(null) ?? [];
  if (!roots.length && !legados.length) return <p className="hint muted" style={{ margin: 0 }}>No hay almacenes en este espacio.</p>;
  return (
    <div className="card" style={{ margin: 0, padding: '.3rem', maxHeight: 320, overflowY: 'auto' }}>
      {roots.map((a) => renderNodo(a, 0))}
      {legados.map((n) => (
        <div key={`leg-${n}`} style={{ display: 'flex', alignItems: 'center', gap: '.2rem' }}>
          <span style={{ display: 'inline-block', width: 24 }} />
          <button type="button" onClick={() => onChange(n)} style={btnSel(value === n)}>
            {n} <span className="muted" style={{ fontSize: '.7rem', color: value === n ? '#1a1a1a' : undefined }}>(sin catálogo)</span>
          </button>
        </div>
      ))}
    </div>
  );
}

/* ───────── Eliminar almacén: confirmación escribiendo el nombre ───────── */
const DIACRITICOS = /[̀-ͯ]/g; // marcas diacríticas combinantes
function normalizarTexto(s: string): string {
  return (s || '').normalize('NFD').replace(DIACRITICOS, '').trim().toLowerCase().replace(/\s+/g, ' ');
}
/** Palabra a escribir para confirmar: el nombre sin el prefijo genérico
 *  (ej. "Almacén de Víveres" → "Víveres"; si no hay prefijo, el nombre completo). */
/* ───────── Renombrar sede (se aplica a todos los almacenes de esa sede) ───────── */
function SedeRenameModal({ sede, onClose, onSaved }: {
  sede: string; onClose: () => void; onSaved: () => void | Promise<void>;
}) {
  // La tarjeta «Sin sede» agrupa los almacenes con sede nula: renombrarla les asigna una sede.
  const esSinSede = sede === 'Sin sede';
  const actual = esSinSede ? null : sede;
  const [nombre, setNombre] = useState(esSinSede ? '' : sede);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function guardar() {
    const n = nombre.trim();
    if (!n) { setError('Escribí el nombre de la sede.'); return; }
    setError(null); setSaving(true);
    try {
      await renombrarSede(actual, n);
      toast(esSinSede ? `Almacenes sin sede asignados a «${n}»` : `Sede renombrada a «${n}»`, 'success');
      await onSaved();
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar'); setSaving(false); }
  }

  return (
    <Modal title={esSinSede ? 'Asignar sede' : `Renombrar sede · ${sede}`} size="md" onClose={onClose} footer={
      <>
        <button className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancelar</button>
        <button className="btn btn-primary" onClick={() => void guardar()} disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</button>
      </>
    }>
      {error && <div className="card" style={{ borderColor: 'var(--danger)', marginBottom: '.75rem' }}><strong>Error:</strong> {error}</div>}
      <p className="hint muted" style={{ marginTop: 0, fontSize: '.85rem' }}>
        {esSinSede
          ? 'Se asignará esta sede a todos los almacenes que hoy no tienen una.'
          : 'El nuevo nombre se aplica a todos los almacenes de esta sede.'}
      </p>
      <div className="form-row">
        <label>Nombre de la sede</label>
        <input className="input" autoFocus value={nombre} onChange={(e) => setNombre(e.target.value.toUpperCase())}
          placeholder="Ej.: MATANZAS, LOS PINOS…" onKeyDown={(e) => { if (e.key === 'Enter') void guardar(); }} />
      </div>
    </Modal>
  );
}

/* ───────── Borrar producto: confirmación escribiendo el nombre ───────── */
function EliminarProductoDialog({ producto, onCancel, onConfirm }: {
  producto: Producto; onCancel: () => void; onConfirm: (motivo: string) => void;
}) {
  const [texto, setTexto] = useState('');
  const [motivo, setMotivo] = useState('');
  // El motivo es obligatorio, igual que en las entradas y salidas: el listado de
  // bajas sirve de poco si dice quién y cuándo pero no por qué.
  const motivoOk = motivo.trim().length >= 5;
  const ok = texto.trim() !== '' && normalizarTexto(texto) === normalizarTexto(producto.nombre) && motivoOk;
  return (
    <Modal title="Borrar producto" size="md" onClose={onCancel} footer={
      <>
        <button className="btn btn-ghost" onClick={onCancel}>Cancelar</button>
        <button className="btn btn-danger" disabled={!ok} onClick={() => { if (ok) onConfirm(motivo.trim()); }}>
          Borrar producto
        </button>
      </>
    }>
      <p style={{ marginTop: 0 }}>
        ¿Seguro que deseas borrar el producto <strong>«{producto.nombre}»</strong> ({producto.sku})?
        Quedará <strong>inactivo</strong>: deja de existir para el sistema (no aparece en el inventario, ni en
        los almacenes, ni en el buscador) y su historial se conserva. Se puede reactivar desde el botón
        <strong>«Papelera de productos»</strong>.
      </p>
      <div className="form-row">
        <label>¿Por qué se da de baja? <span style={{ color: 'var(--danger)' }}>*</span></label>
        <input
          className="input"
          value={motivo}
          placeholder="Ej. Unificado en VIV-122 VINAGRE · ya no se compra · ficha repetida"
          onChange={(e) => setMotivo(e.target.value)}
        />
        {motivo.trim() !== '' && !motivoOk && (
          <small className="hint muted" style={{ color: 'var(--danger)' }}>Escribí un motivo un poco más claro.</small>
        )}
      </div>
      <div className="form-row">
        <label>Para confirmar, escribí el nombre del producto: <strong>{producto.nombre}</strong></label>
        <input
          className="input"
          autoFocus
          value={texto}
          placeholder={producto.nombre}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && ok) onConfirm(motivo.trim()); }}
        />
        {texto.trim() !== '' && !ok && (
          <small className="hint muted" style={{ color: 'var(--danger)' }}>El nombre no coincide.</small>
        )}
      </div>
    </Modal>
  );
}
