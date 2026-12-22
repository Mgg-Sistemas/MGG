import { CargaEnLinea } from '@/shared/ui/CargaModulo';
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePermissions } from '@/modules/auth/PermissionsContext';
import { useRealtime } from '@/shared/lib/useRealtime';
import { MODULES, type ModuleKey } from '@/modules/usuarios/permisos.repository';
import { date, money, num } from '@/shared/lib/format';
import { toast } from '@/shared/ui/Toast';
import {
  makePreset,
  nivelEfectivo,
  packGrid2D,
  sanitizeSize,
  widgetPermitido,
} from './bentoEngine';
import {
  cargarLayoutUsuario,
  guardarLayoutUsuario,
  loadDashboardByPermissions,
  tablasRealtimePermitidas,
  type DashboardSnapshot,
} from './dashboard.data';
import {
  TIER_RANK,
  VALID_HEIGHTS,
  VALID_WIDTHS,
  type DashboardDensity,
  type DashboardLayout,
  type DashboardWidgetDef,
  type LayoutPresetId,
  type PermTier,
  type TileAlign,
  type TileHeight,
  type TileWidth,
} from './dashboard.types';
import { DASHBOARD_WIDGETS, MODULOS_QUICK_META } from './dashboard.widgets';
import './dashboard.css';

const DashboardCharts = lazy(() => import('./DashboardCharts'));
const ALL_MODULE_KEYS: readonly ModuleKey[] = MODULES.map((m) => m.key);

interface TareaItem {
  id: string;
  modulo: ModuleKey;
  titulo: string;
  detalle: string;
  color: string;
  ruta: string;
  ctaEscritura: string;
  ctaLectura: string;
}

interface RegistroMovil {
  id: string;
  modulo: ModuleKey;
  codigo: string;
  titulo: string;
  estado: string;
  badgeCls: string;
  meta: string;
  ruta: string;
}

function verboAccionMovil(accionLabel: string): string {
  if (/tasas/i.test(accionLabel)) return 'Tasas';
  if (/emitir/i.test(accionLabel)) return '+ Emitir';
  if (/despacho/i.test(accionLabel)) return '+ Desp.';
  if (/recepci|muestra/i.test(accionLabel)) return '+ Recibir';
  if (/movimiento|informe|bit|entrega|permiso|asignar|registro/i.test(accionLabel)) return '+ Cargar';
  if (/gasto|doc|comprobante/i.test(accionLabel)) return '+ Cargar';
  if (/revisar|ver|configurar|permisos/i.test(accionLabel)) return 'Gestionar';
  return '+ Crear';
}

function formatEstadoOrden(estado: string): string {
  const map: Record<string, string> = {
    revision_almacen: 'Revisión almacén',
    pendiente: 'SP pendiente',
    aprobada: 'SP aprobada',
    oc_creada: 'OC por firmar',
    confirmada_metodo: 'Confirmada',
    oc_aprobada: 'OC aprobada',
    por_recibir: 'Por recibir',
    recibida: 'Recibida',
    pagada: 'Pagada',
    finalizada: 'Finalizada',
    cancelada: 'Cancelada',
    rechazada: 'Rechazada',
  };
  return map[estado] ?? estado.replace(/_/g, ' ');
}

function formatBs(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—';
  return `Bs ${n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function DashboardPage() {
  const navigate = useNavigate();
  const { can, appUser } = usePermissions();
  const userId = appUser?.id ?? appUser?.email ?? 'anon';

  const rootRef = useRef<HTMLDivElement | null>(null);
  const bentoRef = useRef<HTMLDivElement | null>(null);
  const flipRectsRef = useRef<Map<string, DOMRect> | null>(null);

  const [containerWidth, setContainerWidth] = useState(1400);
  const [snap, setSnap] = useState<DashboardSnapshot>({ errors: {} });
  const [loading, setLoading] = useState(true);
  const [editMode, setEditMode] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [opsTab, setOpsTab] = useState<string>('');
  const [mobTab, setMobTab] = useState<'resumen' | 'accesos'>('resumen');
  const [mobTrendsOpen, setMobTrendsOpen] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [saveLabel, setSaveLabel] = useState<'saved' | 'saving'>('saved');

  // Módulos y widgets estrictamente permitidos según permisos efectivos (sin hardcode por rol)
  const allowedWidgets = useMemo(
    () => DASHBOARD_WIDGETS.filter((w) => widgetPermitido(w, can, ALL_MODULE_KEYS)),
    [can],
  );
  const allowedIds = useMemo(() => new Set(allowedWidgets.map((w) => w.id)), [allowedWidgets]);
  const allowedModsMeta = useMemo(
    () => MODULOS_QUICK_META.filter((m) => can(m.key, 'lectura') || (can(m.key, 'escritura') && Boolean(m.accionRuta))),
    [can],
  );

  const defaultLayout = useMemo(
    () => makePreset('bento', DASHBOARD_WIDGETS, allowedIds, 'comfy'),
    [allowedIds],
  );

  const [layout, setLayout] = useState<DashboardLayout>(() => cargarLayoutUsuario(userId, defaultLayout));

  // Recargar preferencia si cambia el usuario autenticado
  useEffect(() => {
    setLayout(cargarLayoutUsuario(userId, defaultLayout));
  }, [userId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Rebalancear automáticamente si el usuario está en una vista predefinida y cambian sus permisos
  useEffect(() => {
    setLayout((prev) => {
      if (prev.presetId === 'custom' || prev.presetId === 'accesos') return prev;
      return {
        ...makePreset(prev.presetId, DASHBOARD_WIDGETS, allowedIds, prev.density, prev.mobile),
        ...(prev.combustibleTanquesIds ? { combustibleTanquesIds: prev.combustibleTanquesIds } : {}),
      };
    });
  }, [allowedIds]);

  // Observar ancho REAL del contenedor `main` (reacciona cuando la sidebar 248px abre o colapsa)
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect?.width;
      if (w && w > 0) setContainerWidth(Math.round(w));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Carga de datos aislada por módulo permitido
  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const data = await loadDashboardByPermissions(can);
      setSnap(data);
    } finally {
      setLoading(false);
    }
  }, [can]);

  useEffect(() => { void reload(); }, [reload]);

  const rtTables = useMemo(() => tablasRealtimePermitidas(can), [can]);
  useRealtime(rtTables, reload, { enabled: rtTables.length > 0 });

  // Capturar posiciones antes de un cambio espacial (FLIP sin parpadeo)
  const runWithFlip = useCallback((updater: (prev: DashboardLayout) => DashboardLayout) => {
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!reduced && bentoRef.current) {
      const map = new Map<string, DOMRect>();
      bentoRef.current.querySelectorAll<HTMLElement>('.dash-tile[data-tile-id]').forEach((el) => {
        const id = el.dataset.tileId;
        if (id) map.set(id, el.getBoundingClientRect());
      });
      flipRectsRef.current = map;
    }
    setSaveLabel('saving');
    setLayout((prev) => {
      const next = updater(prev);
      guardarLayoutUsuario(userId, next);
      return next;
    });
    window.setTimeout(() => setSaveLabel('saved'), 450);
  }, [userId]);

  useLayoutEffect(() => {
    const firstRects = flipRectsRef.current;
    flipRectsRef.current = null;
    if (!firstRects || !bentoRef.current) return;

    const nodes = bentoRef.current.querySelectorAll<HTMLElement>('.dash-tile[data-tile-id]');
    nodes.forEach((el) => {
      const id = el.dataset.tileId;
      if (!id) return;
      const first = firstRects.get(id);
      if (!first) return;
      const last = el.getBoundingClientRect();
      const dx = first.left - last.left;
      const dy = first.top - last.top;
      const sx = last.width > 0 ? first.width / last.width : 1;
      const sy = last.height > 0 ? first.height / last.height : 1;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(sx - 1) < 0.01 && Math.abs(sy - 1) < 0.01) return;

      el.style.transformOrigin = 'top left';
      el.style.transition = 'none';
      el.style.transform = `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`;
      void el.offsetWidth;
      el.style.transition = 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1)';
      el.style.transform = '';
      window.setTimeout(() => {
        el.style.transition = '';
        el.style.transformOrigin = '';
      }, 370);
    });
  }, [layout]);

  const visibles = useMemo(() => {
    const byId = new Map(DASHBOARD_WIDGETS.map((w) => [w.id, w]));
    return layout.orden
      .map((id) => byId.get(id))
      .filter((w): w is DashboardWidgetDef => Boolean(w && allowedIds.has(w.id) && !layout.ocultos.includes(w.id)));
  }, [layout.orden, layout.ocultos, allowedIds]);

  const principalWidget = useMemo(() => {
    return (
      visibles.find((w) => w.id === layout.principalId && w.canPrincipal) ??
      visibles.find((w) => w.canPrincipal) ??
      null
    );
  }, [visibles, layout.principalId]);

  const heroWidget = layout.mobile.showHero ? principalWidget : null;

  const bentoVisibles = useMemo(
    () => (heroWidget && visibles.length > 0 ? visibles.filter((w) => w.id !== heroWidget.id) : visibles),
    [visibles, heroWidget],
  );

  const { placed, gaps } = useMemo(
    () => packGrid2D(bentoVisibles, layout.sizes, containerWidth),
    [bentoVisibles, layout.sizes, containerWidth],
  );

  // Selección de tanques para la tarjeta Combustible (defecto: tanques 1 y 3)
  const tanquesDisp = useMemo(() => snap.combustible?.tanques ?? [], [snap.combustible]);
  const defaultTanqueIds = useMemo(() => {
    if (!tanquesDisp.length) return [] as string[];
    const porNombre = tanquesDisp.filter((t) => /(?:^|\D)(?:0?1|0?3)(?:\D|$)/.test(t.nombre)).map((t) => t.id);
    if (porNombre.length >= 2) return porNombre.slice(0, 2);
    const idxs = [0, 2].filter((i) => i < tanquesDisp.length);
    return idxs.map((i) => tanquesDisp[i].id);
  }, [tanquesDisp]);
  const activeTanqueIds = useMemo(() => {
    const validos = new Set(tanquesDisp.map((t) => t.id));
    const saved = layout.combustibleTanquesIds?.filter((id) => validos.has(id)) ?? [];
    return saved.length > 0 ? saved : defaultTanqueIds;
  }, [tanquesDisp, layout.combustibleTanquesIds, defaultTanqueIds]);
  const combustibleSel = useMemo(() => {
    const set = new Set(activeTanqueIds);
    const elegidos = tanquesDisp.filter((t) => set.has(t.id));
    const lista = elegidos.length > 0 ? elegidos : tanquesDisp;
    const totalLitros = lista.reduce((s, t) => s + t.saldoLitros, 0);
    const bajos = lista.filter((t) => t.capacidadLitros > 0 && t.saldoLitros / t.capacidadLitros < 0.2).length;
    return { lista, totalLitros, bajos, tanquesCount: lista.length };
  }, [tanquesDisp, activeTanqueIds]);

  const toggleTanqueComb = (id: string) => {
    setLayout((prev) => {
      const base = activeTanqueIds;
      const exists = base.includes(id);
      if (exists && base.length <= 1) return prev; // mantener al menos 1 tanque seleccionado
      const next = exists ? base.filter((x) => x !== id) : [...base, id];
      return { ...prev, combustibleTanquesIds: next };
    });
  };

  // Cola de tareas unificada construida solo con módulos permitidos
  const tareas = useMemo<TareaItem[]>(() => {
    const out: TareaItem[] = [];
    if (snap.combustible && combustibleSel.bajos > 0) {
      out.push({
        id: 'comb-bajo',
        modulo: 'combustible',
        titulo: `${num(combustibleSel.bajos)} tanque(s) bajo 20% de capacidad`,
        detalle: `Saldo (${combustibleSel.lista.map((t) => t.nombre).join(' + ')}): ${num(combustibleSel.totalLitros)} L`,
        color: 'var(--danger)',
        ruta: '/app/combustible?accion=mov',
        ctaEscritura: 'Registrar',
        ctaLectura: 'Ver',
      });
    }
    if (snap.tesoreria && snap.tesoreria.porPagar > 0) {
      out.push({
        id: 'tes-pagar',
        modulo: 'tesoreria',
        titulo: `${num(snap.tesoreria.porPagar)} obligación(es) por pagar en Tesorería`,
        detalle: `${num(snap.tesoreria.creditos)} crédito(s) · ${num(snap.tesoreria.nominaPend)} renglón(es) de nómina`,
        color: '#38bdf8',
        ruta: '/app/tesoreria?ver=porpagar',
        ctaEscritura: 'Gestionar',
        ctaLectura: 'Ver',
      });
    }
    if (snap.retenciones && snap.retenciones.porRetener > 0) {
      out.push({
        id: 'ret-pend',
        modulo: 'retenciones',
        titulo: `${num(snap.retenciones.porRetener)} factura(s) / orden(es) por retener`,
        detalle: `${num(snap.retenciones.sinDeclarar)} comprobante(s) sin declarar · ${num(snap.retenciones.emitidasMes)} este mes`,
        color: '#a78bfa',
        ruta: '/app/retenciones',
        ctaEscritura: 'Retener',
        ctaLectura: 'Ver',
      });
    }
    if (snap.administracion && (snap.administracion.docsVencidos > 0 || snap.administracion.docsPorVencer > 0)) {
      out.push({
        id: 'adm-docs',
        modulo: 'administracion',
        titulo: `${num(snap.administracion.docsVencidos + snap.administracion.docsPorVencer)} documento(s) / permiso(s) por atender`,
        detalle: `${num(snap.administracion.docsVencidos)} vencido(s) · ${num(snap.administracion.docsPorVencer)} por vencer (≤30d)`,
        color: '#818cf8',
        ruta: '/app/administracion',
        ctaEscritura: 'Revisar',
        ctaLectura: 'Ver',
      });
    }
    if (snap.compras && snap.compras.porAprobar > 0) {
      out.push({
        id: 'comp-aprob',
        modulo: 'pedidos',
        titulo: `${num(snap.compras.porAprobar)} OC esperando aprobación`,
        detalle: `${num(snap.compras.pendientes)} solicitudes/cotizaciones activas`,
        color: 'var(--warning)',
        ruta: '/app/pedidos?tab=oc_lote',
        ctaEscritura: nivelEfectivo(can, 'pedidos') === 'full' ? 'Aprobar' : 'Revisar',
        ctaLectura: 'Ver',
      });
    }
    if (snap.inventario && snap.inventario.criticos.length > 0) {
      out.push({
        id: 'inv-crit',
        modulo: 'inventario',
        titulo: `${num(snap.inventario.criticos.length)} productos bajo stock mínimo`,
        detalle: snap.inventario.criticos.slice(0, 2).map((p) => p.nombre).join(', '),
        color: 'var(--danger)',
        ruta: '/app/inventario',
        ctaEscritura: 'Reponer',
        ctaLectura: 'Ver',
      });
    }
    if (snap.administracion && snap.administracion.pendientesPago > 0) {
      out.push({
        id: 'adm-pend',
        modulo: 'administracion',
        titulo: `${num(snap.administracion.pendientesPago)} servicio(s) administrativo(s) por pagar`,
        detalle: `${num(snap.administracion.activos)} registrados en total`,
        color: '#818cf8',
        ruta: '/app/administracion',
        ctaEscritura: 'Gestionar',
        ctaLectura: 'Ver',
      });
    }
    if (snap.acopio && (snap.acopio.abiertas > 0 || snap.acopio.gastosPorAceptar > 0)) {
      out.push({
        id: 'aco-pend',
        modulo: 'acopio',
        titulo: `${num(snap.acopio.abiertas)} recepción(es) abierta(s) en Casiterita`,
        detalle: `${num(snap.acopio.gastosPorAceptar)} gasto(s) por aceptar`,
        color: '#14b8a6',
        ruta: '/app/acopio',
        ctaEscritura: 'Atender',
        ctaLectura: 'Ver',
      });
    }
    if (snap.maquinaria && snap.maquinaria.enTaller > 0) {
      out.push({
        id: 'maq-taller',
        modulo: 'maquinaria',
        titulo: `${num(snap.maquinaria.enTaller)} equipo(s) en taller o mantenimiento`,
        detalle: `Flota total: ${num(snap.maquinaria.total)} unidades`,
        color: '#eab308',
        ruta: '/app/maquinaria',
        ctaEscritura: 'Seguimiento',
        ctaLectura: 'Ver',
      });
    }
    if (snap.delivery && snap.delivery.activos > 0) {
      out.push({
        id: 'del-act',
        modulo: 'delivery',
        titulo: `${num(snap.delivery.activos)} pedido(s) Delivery en curso`,
        detalle: 'Pendientes de entrega o ruta',
        color: '#0ea5e9',
        ruta: '/app/delivery',
        ctaEscritura: 'Despachar',
        ctaLectura: 'Ver',
      });
    }
    return out;
  }, [snap, can, combustibleSel.bajos, combustibleSel.lista, combustibleSel.totalLitros]);

  // Registros resumidos para móvil (sin tablas CRUD)
  const registrosMovil = useMemo<RegistroMovil[]>(() => {
    const out: RegistroMovil[] = [];
    for (const r of snap.compras?.recientes.slice(0, 3) ?? []) {
      out.push({
        id: `c-${r.id}`,
        modulo: 'pedidos',
        codigo: r.codigo,
        titulo: r.proveedor,
        estado: formatEstadoOrden(r.estado),
        badgeCls: `badge${r.estado === 'oc_creada' ? ' warning' : ''}`,
        meta: 'Compras',
        ruta: '/app/pedidos',
      });
    }
    for (const p of snap.inventario?.criticos.slice(0, 3) ?? []) {
      out.push({
        id: `i-${p.id}`,
        modulo: 'inventario',
        codigo: p.sku,
        titulo: p.nombre,
        estado: 'Bajo mínimo',
        badgeCls: 'badge danger',
        meta: `Stock: ${num(p.stock ?? 0)} / Mín.: ${num(p.stock_min ?? 0)}`,
        ruta: `/app/inventario?detalle=${encodeURIComponent(p.id)}`,
      });
    }
    for (const r of snap.retenciones?.recientes.slice(0, 2) ?? []) {
      out.push({
        id: `r-${r.id}`,
        modulo: 'retenciones',
        codigo: r.comprobante,
        titulo: r.proveedor,
        estado: r.tipo,
        badgeCls: 'badge',
        meta: r.estado,
        ruta: '/app/retenciones',
      });
    }
    for (const r of snap.recepciones?.recientes.slice(0, 2) ?? []) {
      out.push({
        id: `lab-${r.id}`,
        modulo: 'recepciones',
        codigo: 'LAB',
        titulo: r.procedencia,
        estado: r.fecha || 'Reciente',
        badgeCls: 'badge success',
        meta: 'Laboratorio',
        ruta: '/app/recepciones',
      });
    }
    return out;
  }, [snap]);

  // Acciones de personalización
  const applyPreset = (kind: Exclude<LayoutPresetId, 'custom'>) => {
    runWithFlip((prev) => ({
      ...makePreset(kind, DASHBOARD_WIDGETS, allowedIds, prev.density, prev.mobile),
      ...(prev.combustibleTanquesIds ? { combustibleTanquesIds: prev.combustibleTanquesIds } : {}),
    }));
    const names: Record<Exclude<LayoutPresetId, 'custom'>, string> = {
      bento: 'Panel ideal',
      tres: '3 por fila',
      dos: '2 por fila',
      procesos: 'Enfoque procesos',
      accesos: 'Accesos rápidos',
    };
    toast(`Vista "${names[kind]}" ajustada a tus permisos`, 'info');
  };

  const setDensity = (density: DashboardDensity) => {
    runWithFlip((prev) => ({ ...prev, density }));
  };

  const updateMobilePrefs = (patch: Partial<DashboardLayout['mobile']>) => {
    runWithFlip((prev) => ({ ...prev, mobile: { ...prev.mobile, ...patch } }));
  };

  const setTileSize = (id: string, w: TileWidth | null, h: TileHeight | null) => {
    runWithFlip((prev) => {
      const cur = sanitizeSize(prev.sizes[id], { w: 4, h: 1, align: 'left' });
      return {
        ...prev,
        presetId: 'custom',
        sizes: {
          ...prev.sizes,
          [id]: { w: w ?? cur.w, h: h ?? cur.h, align: cur.align },
        },
      };
    });
  };

  const setTileAlign = (id: string, align: TileAlign) => {
    runWithFlip((prev) => {
      const cur = sanitizeSize(prev.sizes[id], { w: 6, h: 1, align: 'left' });
      return { ...prev, presetId: 'custom', sizes: { ...prev.sizes, [id]: { ...cur, align } } };
    });
  };

  const moveTile = (id: string, dir: -1 | 1) => {
    const idx = bentoVisibles.findIndex((w) => w.id === id);
    const swap = bentoVisibles[idx + dir];
    if (!swap) return;
    runWithFlip((prev) => {
      const arr = [...prev.orden];
      const a = arr.indexOf(id);
      const b = arr.indexOf(swap.id);
      if (a < 0 || b < 0) return prev;
      [arr[a], arr[b]] = [arr[b], arr[a]];
      return { ...prev, presetId: 'custom', orden: arr };
    });
  };

  const setPrincipal = (id: string) => {
    runWithFlip((prev) => {
      const cur = sanitizeSize(prev.sizes[id], { w: 6, h: 1, align: 'left' });
      const orden = [id, ...prev.orden.filter((x) => x !== id)];
      return {
        ...prev,
        presetId: 'custom',
        principalId: id,
        orden,
        sizes: { ...prev.sizes, [id]: { ...cur, w: cur.w < 6 ? 6 : cur.w, align: 'left' } },
      };
    });
  };

  const hideTile = (id: string) => {
    runWithFlip((prev) => ({
      ...prev,
      presetId: 'custom',
      ocultos: prev.ocultos.includes(id) ? prev.ocultos : [...prev.ocultos, id],
    }));
  };

  const toggleTileVis = (id: string) => {
    runWithFlip((prev) => ({
      ...prev,
      presetId: 'custom',
      ocultos: prev.ocultos.includes(id) ? prev.ocultos.filter((x) => x !== id) : [...prev.ocultos, id],
    }));
  };

  const dropOnTile = (targetId: string) => {
    if (!draggedId || draggedId === targetId) return;
    const moving = draggedId;
    setDraggedId(null);
    runWithFlip((prev) => {
      const arr = [...prev.orden];
      const from = arr.indexOf(moving);
      const to = arr.indexOf(targetId);
      if (from < 0 || to < 0) return prev;
      const [item] = arr.splice(from, 1);
      arr.splice(to, 0, item);
      return { ...prev, presetId: 'custom', orden: arr };
    });
  };

  const dropInGap = (refId: string | null, side: 'left' | 'right') => {
    if (!draggedId) return;
    const moving = draggedId;
    setDraggedId(null);
    runWithFlip((prev) => {
      const arr = prev.orden.filter((x) => x !== moving);
      if (!refId) return { ...prev, presetId: 'custom', orden: [...arr, moving] };
      const idx = arr.indexOf(refId);
      if (idx < 0) return { ...prev, presetId: 'custom', orden: [...arr, moving] };
      arr.splice(side === 'left' ? idx : idx + 1, 0, moving);
      return { ...prev, presetId: 'custom', orden: arr };
    });
  };

  const BUTTON_WIDTHS: readonly TileWidth[] = [3, 4, 6, 8, 12];

  const expandHorizontal = (tileId: string, span: number) => {
    runWithFlip((prev) => {
      const cur = sanitizeSize(prev.sizes[tileId], { w: 6, h: 1, align: 'left' });
      const sum = cur.w + span;
      if (!BUTTON_WIDTHS.includes(sum as TileWidth)) return prev;
      return { ...prev, presetId: 'custom', sizes: { ...prev.sizes, [tileId]: { ...cur, w: sum as TileWidth, align: 'left' } } };
    });
  };

  const growVertical = (tileId: string) => {
    runWithFlip((prev) => {
      const cur = sanitizeSize(prev.sizes[tileId], { w: 4, h: 1, align: 'left' });
      const nextH = Math.min(3, cur.h + 1) as TileHeight;
      return { ...prev, presetId: 'custom', sizes: { ...prev.sizes, [tileId]: { ...cur, h: nextH } } };
    });
  };

  // Botón de acción rápida principal en cabecera (derivado del módulo principal si tiene Escritura+)
  const primaryAction = useMemo(() => {
    const principalMod = principalWidget && principalWidget.modulo !== 'ANY_TASK' && principalWidget.modulo !== 'ANY_OPS'
      ? principalWidget.modulo
      : null;
    if (principalMod === 'pedidos' || principalMod === 'solicitud_pedido') {
      if (can('solicitud_pedido', 'escritura') || can('pedidos', 'escritura')) {
        return { label: '+ Nueva SP', ruta: '/app/pedidos?accion=nueva_sp' };
      }
      return null;
    }
    if (principalWidget && principalMod && can(principalMod, 'escritura') && principalWidget.accionLabel) {
      const lbl = principalWidget.accionLabel;
      const prefix = /^(nueva|nuevo|registrar|emitir|crear)/i.test(lbl) ? '+ ' : '';
      return { label: `${prefix}${lbl}`, ruta: principalWidget.accionRuta ?? principalWidget.ruta };
    }
    const writable = allowedModsMeta.find((m) => can(m.key, 'escritura') && m.accionRuta);
    if (writable?.accionRuta) {
      const lbl = writable.accionLabel;
      const prefix = /^(nueva|nuevo|registrar|emitir|crear)/i.test(lbl) ? '+ ' : '';
      return { label: `${prefix}${lbl}`, ruta: writable.accionRuta };
    }
    return null;
  }, [principalWidget, allowedModsMeta, can]);

  const nivelWidget = (w: DashboardWidgetDef): PermTier =>
    w.modulo === 'ANY_TASK' || w.modulo === 'ANY_OPS' ? 'lectura' : nivelEfectivo(can, w.modulo);

  const errorBox = (msg: string) => (
    <div className="dash-err-box">
      <strong style={{ color: 'var(--danger)' }}>No se pudo cargar este bloque</strong>
      <span className="muted">{msg}</span>
      <button type="button" className="btn btn-xs btn-ghost" onClick={() => void reload()}>↻ Reintentar</button>
    </div>
  );

  // Franja Hero dedicada para el bloque Principal (muestra contexto y registros accionables sin estirar vecinos)
  const renderHeroBand = (w: DashboardWidgetDef): ReactNode => {
    const lvl = nivelWidget(w);
    const canWrite = TIER_RANK[lvl] >= 2;
    const isFull = lvl === 'full';
    const modKey = w.modulo === 'ANY_TASK' || w.modulo === 'ANY_OPS' ? null : w.modulo;
    const modErr = modKey ? snap.errors[modKey] : undefined;

    let kpiVal = '—';
    let badgeText = '';
    let badgeCls = 'badge';
    let subText = w.descripcion;
    let chips: Array<{ l: string; v: string }> = [];
    let primaryBtn: { label: string; ruta: string } = { label: `Abrir ${w.labelModulo} →`, ruta: w.ruta };
    let secondaryBtn: { label: string; ruta: string } | null = null;
    let rightTitle = 'Contexto operativo';
    let rightContent: ReactNode = null;

    if (modErr) {
      rightContent = errorBox(modErr);
    } else if (w.id === 'kpi.compras' && snap.compras) {
      const d = snap.compras;
      kpiVal = num(d.pendientes);
      badgeText = d.porAprobar > 0 ? `${num(d.porAprobar)} por firmar` : d.pendientes > 0 ? 'En curso' : 'Sin pendientes';
      badgeCls = `badge ${d.porAprobar > 0 ? 'warning' : d.pendientes > 0 ? 'info' : 'success'}`;
      subText = 'Solicitudes y órdenes en gestión';
      chips = [
        { l: 'En gestión', v: num(d.pendientes) },
        { l: 'Por firmar', v: num(d.porAprobar) },
      ];
      primaryBtn = {
        label: isFull ? 'Revisar y firmar OC →' : canWrite ? 'Revisar OC →' : 'Consultar órdenes →',
        ruta: '/app/pedidos?tab=oc',
      };
      if (can('solicitud_pedido', 'escritura') || can('pedidos', 'escritura')) {
        secondaryBtn = { label: '+ Nueva SP', ruta: '/app/pedidos?accion=nueva_sp' };
      }
      const visiblesHero = d.recientes.slice(0, 4);
      rightTitle = `Pendientes recientes (${visiblesHero.length})`;
      rightContent = visiblesHero.length === 0 ? (
        <div className="dash-empty-calm"><span className="dash-empty-check">✓</span><div><strong>Sin órdenes pendientes</strong></div></div>
      ) : (
        <div className="dash-task-list">
          {visiblesHero.map((r) => (
            <div
              key={r.id}
              className="dash-task-item"
              style={{ gridTemplateColumns: 'minmax(0,1fr) auto', cursor: 'pointer' }}
              onClick={() => navigate(`/app/pedidos?detalle=${encodeURIComponent(r.id)}`)}
            >
              <div style={{ minWidth: 0 }}>
                <div className="dash-task-title mono">{r.codigo}</div>
                <div className="dash-task-sub">{r.proveedor}</div>
              </div>
              <span className={`badge${r.estado === 'oc_creada' ? ' warning' : ''}`}>{formatEstadoOrden(r.estado)}</span>
            </div>
          ))}
        </div>
      );
    } else if (w.id === 'kpi.inventario' && snap.inventario) {
      const d = snap.inventario;
      kpiVal = num(d.criticos.length);
      badgeText = d.criticos.length > 0 ? 'Bajo mínimo' : 'Stock OK';
      badgeCls = `badge ${d.criticos.length > 0 ? 'danger' : 'success'}`;
      subText = isFull && d.valorInventario != null ? `Valorización: ${money(d.valorInventario)}` : `${num(d.totalActivos)} SKUs activos`;
      chips = [
        { l: 'SKUs activos', v: num(d.totalActivos) },
        { l: 'Bajo mínimo', v: num(d.criticos.length) },
        ...(isFull && d.valorInventario != null ? [{ l: 'Valor total', v: money(d.valorInventario) }] : []),
      ];
      primaryBtn = { label: canWrite ? '+ Nuevo producto' : 'Consultar Inventario →', ruta: canWrite ? '/app/inventario?accion=crear' : '/app/inventario' };
      secondaryBtn = canWrite ? { label: 'Abrir Inventario →', ruta: '/app/inventario' } : null;
      rightTitle = `Alertas de stock (${d.criticos.length})`;
      rightContent = d.criticos.length === 0 ? (
        <div className="dash-empty-calm"><span className="dash-empty-check">✓</span><div><strong>Sin productos bajo stock mínimo</strong></div></div>
      ) : (
        <div className="dash-task-list">
          {d.criticos.slice(0, 4).map((p) => (
            <div
              key={p.id}
              className="dash-task-item"
              style={{ gridTemplateColumns: 'minmax(0,1fr) auto', cursor: 'pointer' }}
              onClick={() => navigate(`/app/inventario?detalle=${encodeURIComponent(p.id)}`)}
            >
              <div style={{ minWidth: 0 }}>
                <div className="dash-task-title">{p.nombre}</div>
                <div className="dash-task-sub mono">{p.sku} · {num(p.stock ?? 0)} / Mín. {num(p.stock_min ?? 0)}</div>
              </div>
              <span className="badge danger">Crítico</span>
            </div>
          ))}
        </div>
      );
    } else if (w.id === 'kpi.combustible' && snap.combustible) {
      const d = combustibleSel;
      kpiVal = `${num(d.totalLitros)} L`;
      badgeText = d.bajos > 0 ? `${d.bajos} bajo 20%` : 'Nivel normal';
      badgeCls = `badge ${d.bajos > 0 ? 'danger' : 'success'}`;
      subText = d.lista.map((t) => t.nombre).join(' · ') || 'Sin tanques activos';
      chips = [
        { l: 'Mostrando', v: `${num(d.tanquesCount)} de ${num(snap.combustible.tanquesCount)}` },
        { l: 'En alerta', v: num(d.bajos) },
      ];
      primaryBtn = { label: canWrite ? '+ Registrar despacho' : 'Ver tanques →', ruta: canWrite ? '/app/combustible?accion=mov' : '/app/combustible' };
      secondaryBtn = canWrite ? { label: 'Abrir Combustible →', ruta: '/app/combustible' } : null;
      rightTitle = `Tanques seleccionados (${d.tanquesCount})`;
      rightContent = (
        <div className="dash-task-list">
          {d.lista.map((t) => {
            const pct = t.capacidadLitros > 0 ? Math.min(100, Math.round((t.saldoLitros / t.capacidadLitros) * 100)) : null;
            const bajo = pct != null && pct < 20;
            return (
              <div key={t.id} className="dash-task-item" style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }}>
                <div style={{ minWidth: 0 }}>
                  <div className="dash-task-title">{t.nombre}</div>
                  <div className="dash-task-sub mono">
                    {num(t.saldoLitros)} L{t.capacidadLitros > 0 ? ` / ${num(t.capacidadLitros)} L` : ''}
                  </div>
                </div>
                <span className={`badge mono ${bajo ? 'danger' : 'success'}`}>
                  {pct != null ? `${pct}%` : 'Activo'}
                </span>
              </div>
            );
          })}
        </div>
      );
    } else if (w.id === 'kpi.tesoreria' && snap.tesoreria) {
      const d = snap.tesoreria;
      const spread = d.usdBcv && d.usdtVes && d.usdBcv > 0 ? ((d.usdtVes / d.usdBcv) - 1) * 100 : null;
      kpiVal = num(d.porPagar);
      badgeText = d.porPagar > 0 ? 'Por pagar' : 'Sin pendientes';
      badgeCls = `badge ${d.porPagar > 0 ? 'warning' : 'success'}`;
      subText = d.fechaValor ? `Órdenes y obligaciones pendientes · Tasa valor ${d.fechaValor}` : 'Órdenes, créditos, cuentas por cobrar y nómina';
      chips = [
        { l: 'Créditos / CxP', v: num(d.creditos) },
        { l: 'Por cobrar', v: num(d.porCobrar) },
        { l: 'Nómina pend.', v: num(d.nominaPend) },
      ];
      primaryBtn = { label: canWrite ? 'Abrir Por pagar →' : 'Abrir Tesorería →', ruta: canWrite ? '/app/tesoreria?ver=porpagar' : '/app/tesoreria' };
      secondaryBtn = { label: 'Tasas del día', ruta: '/app/tesoreria?ver=tasas' };
      rightTitle = 'Obligaciones y referencia cambiaria';
      rightContent = (
        <div className="dash-subgrid" style={{ marginTop: 0, paddingTop: 0, borderTop: 'none', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
          <div className="dash-subbox" style={{ cursor: 'pointer' }} onClick={() => navigate('/app/tesoreria?ver=creditos')}>
            <div className="sl">Créditos / CxP</div>
            <div className="sv" style={{ color: d.creditos > 0 ? 'var(--warning)' : 'var(--success)' }}>{num(d.creditos)}</div>
          </div>
          <div className="dash-subbox" style={{ cursor: 'pointer' }} onClick={() => navigate('/app/tesoreria?ver=cobrar')}>
            <div className="sl">Por cobrar (CxC)</div>
            <div className="sv">{num(d.porCobrar)}</div>
          </div>
          <div className="dash-subbox" style={{ cursor: 'pointer' }} onClick={() => navigate('/app/tesoreria?ver=tasas')}>
            <div className="sl">USD · BCV</div>
            <div className="sv" style={{ color: 'var(--primary-2)' }}>{formatBs(d.usdBcv)}</div>
          </div>
          <div className="dash-subbox" style={{ cursor: 'pointer' }} onClick={() => navigate('/app/tesoreria?ver=tasas')}>
            <div className="sl">USDT · Binance {spread != null ? `(${spread >= 0 ? '+' : ''}${spread.toFixed(1)}%)` : ''}</div>
            <div className="sv" style={{ color: '#fbbf24' }}>{formatBs(d.usdtVes)}</div>
          </div>
        </div>
      );
    } else if (w.id === 'kpi.retenciones' && snap.retenciones) {
      const d = snap.retenciones;
      kpiVal = num(d.porRetener);
      badgeText = d.porRetener > 0 ? 'Por retener' : 'Sin pendientes';
      badgeCls = `badge ${d.porRetener > 0 ? 'warning' : 'success'}`;
      subText = `${num(d.emitidasMes)} emitida(s) este mes · ${num(d.sinDeclarar)} sin declarar`;
      chips = [
        { l: 'Por retener', v: num(d.porRetener) },
        { l: 'Emitidas mes', v: num(d.emitidasMes) },
        { l: 'Sin declarar', v: num(d.sinDeclarar) },
      ];
      primaryBtn = { label: 'Abrir Retenciones →', ruta: '/app/retenciones' };
      rightTitle = `Últimos comprobantes (${d.recientes.length})`;
      rightContent = d.recientes.length === 0 ? (
        <div className="dash-empty-calm"><span className="dash-empty-check">✓</span><div><strong>Sin comprobantes recientes</strong></div></div>
      ) : (
        <div className="dash-task-list">
          {d.recientes.slice(0, 4).map((r) => (
            <div key={r.id} className="dash-task-item" style={{ gridTemplateColumns: 'minmax(0,1fr) auto', cursor: 'pointer' }} onClick={() => navigate('/app/retenciones')}>
              <div style={{ minWidth: 0 }}>
                <div className="dash-task-title mono">{r.comprobante}</div>
                <div className="dash-task-sub">{r.tipo} · {r.proveedor}</div>
              </div>
              <span className="badge">{r.estado}</span>
            </div>
          ))}
        </div>
      );
    } else if (w.id === 'kpi.sp' && snap.solicitud_pedido) {
      const d = snap.solicitud_pedido;
      kpiVal = num(d.enCurso);
      badgeText = d.enCurso > 0 ? 'En curso' : 'Sin pendientes';
      badgeCls = `badge ${d.enCurso > 0 ? 'info' : 'success'}`;
      subText = 'Solicitudes de pedido en trámite antes de OC';
      primaryBtn = { label: canWrite ? '+ Nueva SP' : 'Ver solicitudes →', ruta: canWrite ? '/app/pedidos?accion=nueva_sp' : '/app/pedidos' };
      secondaryBtn = canWrite ? { label: 'Abrir bandeja →', ruta: '/app/pedidos' } : null;
      rightTitle = `SP recientes (${d.recientes.length})`;
      rightContent = d.recientes.length === 0 ? (
        <div className="dash-empty-calm"><span className="dash-empty-check">✓</span><div><strong>Sin solicitudes en curso</strong></div></div>
      ) : (
        <div className="dash-task-list">
          {d.recientes.slice(0, 4).map((r) => (
            <div key={r.id} className="dash-task-item" style={{ gridTemplateColumns: 'minmax(0,1fr) auto', cursor: 'pointer' }} onClick={() => navigate(`/app/pedidos?detalle=${encodeURIComponent(r.id)}`)}>
              <div className="dash-task-title mono">{r.codigo}</div>
              <span className="badge">{formatEstadoOrden(r.estado)}</span>
            </div>
          ))}
        </div>
      );
    } else if (w.id === 'kpi.recepciones' && snap.recepciones) {
      const d = snap.recepciones;
      kpiVal = num(d.totalMes);
      badgeText = 'Este mes';
      badgeCls = 'badge info';
      subText = 'Recepciones de laboratorio registradas';
      primaryBtn = { label: 'Ir a Recepciones →', ruta: '/app/recepciones' };
      rightTitle = `Últimas muestras (${d.recientes.length})`;
      rightContent = d.recientes.length === 0 ? (
        <div className="dash-empty-calm"><span className="dash-empty-check">✓</span><div><strong>Sin muestras este mes</strong></div></div>
      ) : (
        <div className="dash-task-list">
          {d.recientes.slice(0, 4).map((r) => (
            <div key={r.id} className="dash-task-item" style={{ gridTemplateColumns: 'minmax(0,1fr) auto', cursor: 'pointer' }} onClick={() => navigate('/app/recepciones')}>
              <div style={{ minWidth: 0 }}>
                <div className="dash-task-title">{r.procedencia}</div>
                <div className="dash-task-sub mono">{r.fecha ? date(r.fecha) : '—'}</div>
              </div>
              <span className="badge mono">{num(r.pesoKg)} kg</span>
            </div>
          ))}
        </div>
      );
    } else if (w.id === 'kpi.acopio' && snap.acopio) {
      const d = snap.acopio;
      kpiVal = num(d.abiertas);
      badgeText = d.gastosPorAceptar > 0 ? `${d.gastosPorAceptar} gasto(s)` : 'Al día';
      badgeCls = `badge ${d.gastosPorAceptar > 0 ? 'warning' : 'success'}`;
      subText = 'Recepciones abiertas en PERAMANAL';
      primaryBtn = { label: canWrite ? '+ Nueva recepción' : 'Ver Acopio →', ruta: canWrite ? '/app/acopio?accion=nueva' : '/app/acopio' };
      rightContent = <div className="dash-empty-calm"><span className="dash-empty-check">🪨</span><div><strong>Centro de Costo · Casiterita</strong><div className="muted" style={{ fontSize: '.74rem' }}>{num(d.abiertas)} abierta(s) · {num(d.gastosPorAceptar)} gasto(s) por aceptar</div></div></div>;
    } else if (w.id === 'kpi.administracion' && snap.administracion) {
      const d = snap.administracion;
      const docsAlert = d.docsVencidos + d.docsPorVencer;
      kpiVal = num(docsAlert);
      badgeText = d.docsVencidos > 0 ? `${d.docsVencidos} vencido(s)` : d.docsPorVencer > 0 ? `${d.docsPorVencer} por vencer` : 'Docs OK';
      badgeCls = `badge ${d.docsVencidos > 0 ? 'danger' : d.docsPorVencer > 0 ? 'warning' : 'success'}`;
      subText = `Documentos y permisos legales · ${num(d.pendientesPago)} servicio(s) por pagar`;
      chips = [
        { l: 'Vencidos', v: num(d.docsVencidos) },
        { l: 'Por vencer (≤30d)', v: num(d.docsPorVencer) },
        { l: 'Serv. por pagar', v: num(d.pendientesPago) },
      ];
      primaryBtn = { label: 'Abrir Administración →', ruta: '/app/administracion' };
      rightContent = <div className="dash-empty-calm"><span className="dash-empty-check">{d.docsVencidos > 0 ? '!' : '✓'}</span><div><strong>Vigencia legal y servicios</strong><div className="muted" style={{ fontSize: '.74rem' }}>{num(d.docsVencidos)} vencido(s), {num(d.docsPorVencer)} por vencer y {num(d.pendientesPago)} servicio(s) pendiente(s) de pago.</div></div></div>;
    } else if (w.id === 'kpi.produccion' && snap.produccion) {
      const d = snap.produccion;
      kpiVal = num(d.activos);
      badgeText = `${num(d.total)} históricos`;
      badgeCls = 'badge info';
      subText = 'Lotes actualmente en producción';
      primaryBtn = { label: 'Abrir Producción →', ruta: '/app/produccion' };
      rightContent = <div className="dash-empty-calm"><span className="dash-empty-check">🔥</span><div><strong>Seguimiento de planta</strong><div className="muted" style={{ fontSize: '.74rem' }}>{num(d.activos)} lote(s) activo(s)</div></div></div>;
    } else {
      rightContent = <div className="muted" style={{ fontSize: '.78rem' }}>{loading ? <CargaEnLinea etiqueta={"Cargando datos…"} /> : 'Haz clic en Abrir para gestionar este módulo.'}</div>;
    }

    return (
      <section className="dash-hero-band" style={{ '--tile-accent': w.accent } as CSSProperties}>
        <span className="dash-p-watermark" aria-hidden="true">{w.icon}</span>
        <div className="dash-hero-left">
          <div className="dash-t-meta">
            <span className="dash-p-pill">★ Principal</span>
            <span className="dash-mod-tag">{w.icon} {w.labelModulo}</span>
          </div>
          <h2 className="dash-hero-title">{w.titulo}</h2>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '.6rem', flexWrap: 'wrap' }}>
            <span className="dash-hero-kpi">{kpiVal}</span>
            {badgeText && <span className={badgeCls}>{badgeText}</span>}
          </div>
          <div className="muted" style={{ fontSize: '.78rem' }}>{subText}</div>
          {chips.length > 0 && (
            <div className="dash-inline-stats">
              {chips.map((c) => (
                <span key={c.l} className="dash-inline-chip">{c.l}: <b>{c.v}</b></span>
              ))}
            </div>
          )}
          <div className="dash-hero-actions">
            <button type="button" className="dash-hero-cta" onClick={() => navigate(primaryBtn.ruta)}>
              {primaryBtn.label}
            </button>
            {secondaryBtn && (
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => navigate(secondaryBtn.ruta)}>
                {secondaryBtn.label}
              </button>
            )}
            {editMode && (
              <button type="button" className="btn btn-xs btn-ghost" onClick={() => hideTile(w.id)} style={{ marginLeft: 'auto' }}>
                ✕ Ocultar tarjeta
              </button>
            )}
          </div>
        </div>
        <div className="dash-hero-right">
          <div className="dash-hero-rhead">
            <span>{rightTitle}</span>
            <span className="muted" style={{ fontSize: '.62rem', textTransform: 'none', letterSpacing: 0 }}>Cambia con ☆ Destacar</span>
          </div>
          {rightContent}
        </div>
      </section>
    );
  };

  // Renderizado del cuerpo de cada widget respetando permisos (L / E / F)
  // Y escalando la información ESTRICTAMENTE según el tamaño real (effectiveW × h):
  // en 1/4 o 1/3 nunca se muestran listas truncadas ni subgrids apilados.
  const renderWidgetBody = (w: DashboardWidgetDef, effectiveW: TileWidth, h: TileHeight, _isP: boolean): ReactNode => {
    const lvl = nivelWidget(w);
    const canWrite = TIER_RANK[lvl] >= 2;
    const isFull = lvl === 'full';
    const isWide = effectiveW >= 6;
    const isTall = h >= 2;
    const isLarge = (effectiveW >= 8 && isTall) || h >= 3;
    const showSubgrid = isTall;
    const showInlineStats = isWide && !isTall;
    // Las listas de filas solo aparecen en 2x/3x para mantener los bloques 1x compactos y alineados.
    // En 2x/3x estrechos (1/4, 1/3) también se muestran con formato apilado para aprovechar el alto vertical.
    const listCap = !isTall ? 0 : isWide ? (isLarge ? 6 : 4) : h >= 3 ? 5 : 3;

    const modKey = w.modulo === 'ANY_TASK' || w.modulo === 'ANY_OPS' ? null : w.modulo;
    const modErr = modKey ? snap.errors[modKey] : undefined;
    if (modErr) return errorBox(modErr);

    if (loading && !Object.keys(snap).some((k) => k !== 'errors')) {
      return (
        <>
          <div className="compras-skel" style={{ height: 34, width: '48%' }} />
          <div className="compras-skel" style={{ height: 12, width: '75%' }} />
        </>
      );
    }

    switch (w.id) {
      case 'kpi.compras': {
        const d = snap.compras;
        const pend = d?.pendientes ?? 0;
        const aprob = d?.porAprobar ?? 0;
        const badgeText = aprob > 0
          ? `${num(aprob)} por firmar`
          : pend > 0
            ? 'En curso'
            : 'Sin pendientes';
        const badgeCls = aprob > 0 ? 'warning' : pend > 0 ? 'info' : 'success';
        return (
          <>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '.5rem', flexWrap: 'wrap' }}>
              <div className="dash-kpi-num" style={{ color: aprob > 0 ? 'var(--warning)' : pend > 0 ? 'var(--info)' : 'var(--success)' }}>
                {num(pend)}
              </div>
              <span className={`badge ${badgeCls}`}>{badgeText}</span>
            </div>
            <div className="muted" style={{ fontSize: '.74rem' }}>Solicitudes y órdenes en gestión</div>
            {showInlineStats && d && (
              <div className="dash-inline-stats">
                <span className="dash-inline-chip">Activas: <b>{num(d.pendientes)}</b></span>
                <span className="dash-inline-chip">Por firmar: <b>{num(d.porAprobar)}</b></span>
              </div>
            )}
            {showSubgrid && d && (
              <div className="dash-subgrid" style={{ gridTemplateColumns: isWide ? undefined : 'repeat(2, minmax(0, 1fr))' }}>
                <div className="dash-subbox"><div className="sl">Activas</div><div className="sv">{num(d.pendientes)}</div></div>
                <div className="dash-subbox"><div className="sl">Por firmar</div><div className="sv">{num(d.porAprobar)}</div></div>
              </div>
            )}
            {listCap > 0 && d && d.recientes.length > 0 && (
              <div className="dash-task-list" style={{ marginTop: '.25rem' }}>
                {d.recientes.slice(0, listCap).map((r) => (
                  <div
                    key={r.id}
                    className={`dash-task-item${isWide ? '' : ' is-narrow'}`}
                    style={{ gridTemplateColumns: isWide ? 'minmax(0,1fr) auto' : undefined, cursor: 'pointer' }}
                    onClick={() => navigate('/app/pedidos')}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div className="dash-task-title mono">{r.codigo}{isWide ? ` · ${r.proveedor}` : ''}</div>
                      {!isWide && <div className="dash-task-sub">{r.proveedor}</div>}
                    </div>
                    <span className="badge" style={{ justifySelf: isWide ? undefined : 'start' }}>{formatEstadoOrden(r.estado)}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="dash-t-foot">
              <button type="button" className={`btn btn-xs ${canWrite ? 'btn-primary' : 'btn-ghost'}`} style={{ marginLeft: 'auto' }} onClick={() => navigate(w.ruta)}>
                {isFull ? 'Gestionar / Firmar →' : canWrite ? 'Revisar OC →' : 'Consultar →'}
              </button>
            </div>
          </>
        );
      }
      case 'kpi.inventario': {
        const d = snap.inventario;
        return (
          <>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '.45rem', flexWrap: 'wrap' }}>
              <div className="dash-kpi-num" style={{ color: (d?.criticos.length ?? 0) > 0 ? 'var(--danger)' : 'var(--success)' }}>
                {num(d?.criticos.length ?? 0)}
              </div>
              <span className={`badge ${(d?.criticos.length ?? 0) > 0 ? 'danger' : 'success'}`}>
                {(d?.criticos.length ?? 0) > 0 ? 'Bajo mínimo' : 'Stock OK'}
              </span>
            </div>
            <div className="muted" style={{ fontSize: '.73rem' }}>
              {isFull && d?.valorInventario != null
                ? `Valorización: ${money(d.valorInventario)}`
                : `${num(d?.totalActivos ?? 0)} SKUs activos`}
            </div>
            {showInlineStats && d && (
              <div className="dash-inline-stats">
                <span className="dash-inline-chip">SKUs: <b>{num(d.totalActivos)}</b></span>
                <span className="dash-inline-chip">Críticos: <b>{num(d.criticos.length)}</b></span>
                {isFull && d.valorInventario != null && (
                  <span className="dash-inline-chip">Total: <b>{money(d.valorInventario)}</b></span>
                )}
              </div>
            )}
            {showSubgrid && d && (
              <div className="dash-subgrid" style={{ gridTemplateColumns: isWide ? undefined : 'repeat(2, minmax(0, 1fr))' }}>
                <div className="dash-subbox"><div className="sl">SKUs activos</div><div className="sv">{num(d.totalActivos)}</div></div>
                <div className="dash-subbox"><div className="sl">Críticos</div><div className="sv">{num(d.criticos.length)}</div></div>
                {isFull && d.valorInventario != null && (
                  <div className="dash-subbox"><div className="sl">Valor total</div><div className="sv">{money(d.valorInventario)}</div></div>
                )}
              </div>
            )}
            {listCap > 0 && d && d.criticos.length > 0 && (
              <div className="dash-task-list" style={{ marginTop: '.25rem' }}>
                {d.criticos.slice(0, listCap).map((p) => (
                  <div
                    key={p.id}
                    className={`dash-task-item${isWide ? '' : ' is-narrow'}`}
                    style={{ gridTemplateColumns: isWide ? 'minmax(0,1fr) auto' : undefined, cursor: 'pointer' }}
                    onClick={() => navigate(`/app/inventario?detalle=${encodeURIComponent(p.id)}`)}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div className="dash-task-title">{p.nombre}</div>
                      <div className="dash-task-sub mono">{p.sku} · Stock {num(p.stock ?? 0)} / Mín. {num(p.stock_min ?? 0)}</div>
                    </div>
                    <span className="badge danger" style={{ justifySelf: isWide ? undefined : 'start' }}>Crítico</span>
                  </div>
                ))}
              </div>
            )}
            <div className="dash-t-foot">
              <button type="button" className="btn btn-xs btn-ghost" style={{ marginLeft: 'auto' }} onClick={() => navigate(w.ruta)}>
                {canWrite ? 'Ir a Inventario →' : 'Consultar →'}
              </button>
            </div>
          </>
        );
      }
      case 'kpi.combustible': {
        const d = combustibleSel;
        return (
          <>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '.45rem', flexWrap: 'wrap' }}>
              <div className="dash-kpi-num" style={{ color: d.bajos > 0 ? 'var(--danger)' : 'var(--success)' }}>
                {num(d.totalLitros)} L
              </div>
              <span className={`badge ${d.bajos > 0 ? 'danger' : 'success'}`}>
                {d.bajos > 0 ? `${d.bajos} bajo 20%` : 'Normal'}
              </span>
            </div>
            <div className="muted" style={{ fontSize: '.73rem' }}>
              {d.lista.map((t) => t.nombre).join(' · ') || 'Sin tanques'}
            </div>
            {(showInlineStats || showSubgrid) && d.lista.length > 0 && (
              <div className="dash-inline-stats">
                {d.lista.map((t) => (
                  <span key={t.id} className="dash-inline-chip">{t.nombre}: <b>{num(t.saldoLitros)} L</b></span>
                ))}
              </div>
            )}
            <div className="dash-t-foot">
              <button type="button" className="btn btn-xs btn-ghost" style={{ marginLeft: 'auto' }} onClick={() => navigate(w.ruta)}>
                {canWrite ? 'Despacho / Ver →' : 'Ver →'}
              </button>
            </div>
          </>
        );
      }
      case 'kpi.tesoreria': {
        const d = snap.tesoreria;
        const porPagar = d?.porPagar ?? 0;
        const spread = d?.usdBcv && d?.usdtVes && d.usdBcv > 0
          ? ((d.usdtVes / d.usdBcv) - 1) * 100
          : null;
        return (
          <>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '.45rem', flexWrap: 'wrap' }}>
              <div className="dash-kpi-num" style={{ color: porPagar > 0 ? 'var(--warning)' : 'var(--success)' }}>
                {num(porPagar)}
              </div>
              <span className={`badge ${porPagar > 0 ? 'warning' : 'success'}`}>
                {porPagar > 0 ? 'Por pagar' : 'Sin pendientes'}
              </span>
            </div>
            <div className="muted" style={{ fontSize: '.73rem' }}>
              Créditos: <b className="mono">{num(d?.creditos ?? 0)}</b> · CxC: <b className="mono">{num(d?.porCobrar ?? 0)}</b> · Nómina: <b className="mono">{num(d?.nominaPend ?? 0)}</b>
            </div>
            {showInlineStats && (
              <div className="dash-inline-stats">
                <span className="dash-inline-chip">BCV: <b>{formatBs(d?.usdBcv)}</b></span>
                <span className="dash-inline-chip">USDT: <b>{formatBs(d?.usdtVes)}</b></span>
                {spread != null && <span className="dash-inline-chip">Brecha: <b>{spread >= 0 ? '+' : ''}{spread.toFixed(1)}%</b></span>}
              </div>
            )}
            {showSubgrid && (
              <div className="dash-subgrid" style={{ gridTemplateColumns: isWide ? 'repeat(auto-fit, minmax(130px, 1fr))' : 'repeat(2, minmax(0, 1fr))' }}>
                <div className="dash-subbox"><div className="sl">Créditos / CxP</div><div className="sv">{num(d?.creditos ?? 0)}</div></div>
                <div className="dash-subbox"><div className="sl">Por cobrar (CxC)</div><div className="sv">{num(d?.porCobrar ?? 0)}</div></div>
                <div className="dash-subbox"><div className="sl">Nómina pend.</div><div className="sv">{num(d?.nominaPend ?? 0)}</div></div>
                <div className="dash-subbox"><div className="sl">USD · BCV</div><div className="sv" style={{ color: 'var(--primary-2)' }}>{formatBs(d?.usdBcv)}</div></div>
                <div className="dash-subbox"><div className="sl">USDT · Binance</div><div className="sv" style={{ color: '#fbbf24' }}>{formatBs(d?.usdtVes)}</div></div>
                <div className="dash-subbox"><div className="sl">EUR · BCV</div><div className="sv">{formatBs(d?.eurBcv)}</div></div>
              </div>
            )}
            <div className="dash-t-foot">
              <span className="muted mono" style={{ fontSize: '.68rem' }}>
                BCV {formatBs(d?.usdBcv)}
              </span>
              <div style={{ display: 'flex', gap: '.3rem' }}>
                <button type="button" className="btn btn-xs btn-ghost" onClick={() => navigate('/app/tesoreria?ver=tasas')}>
                  Tasas
                </button>
                <button type="button" className="btn btn-xs btn-ghost" onClick={() => navigate(canWrite ? '/app/tesoreria?ver=porpagar' : w.ruta)}>
                  {canWrite ? 'Por pagar →' : 'Abrir →'}
                </button>
              </div>
            </div>
          </>
        );
      }
      case 'kpi.retenciones': {
        const d = snap.retenciones;
        const porRet = d?.porRetener ?? 0;
        return (
          <>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '.45rem', flexWrap: 'wrap' }}>
              <div className="dash-kpi-num" style={{ color: porRet > 0 ? 'var(--warning)' : 'var(--success)' }}>
                {num(porRet)}
              </div>
              <span className={`badge ${porRet > 0 ? 'warning' : 'success'}`}>
                {porRet > 0 ? 'Por retener' : 'Sin pendientes'}
              </span>
            </div>
            <div className="muted" style={{ fontSize: '.73rem' }}>
              Mes: <b className="mono">{num(d?.emitidasMes ?? 0)}</b> · Sin declarar: <b className="mono">{num(d?.sinDeclarar ?? 0)}</b>
            </div>
            {listCap > 0 && d && d.recientes.length > 0 && (
              <div className="dash-task-list" style={{ marginTop: '.25rem' }}>
                {d.recientes.slice(0, listCap).map((r) => (
                  <div
                    key={r.id}
                    className={`dash-task-item${isWide ? '' : ' is-narrow'}`}
                    style={{ gridTemplateColumns: isWide ? 'minmax(0,1fr) auto' : undefined, cursor: 'pointer' }}
                    onClick={() => navigate('/app/retenciones')}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div className="dash-task-title mono">{r.comprobante}</div>
                      <div className="dash-task-sub">{r.tipo} · {r.proveedor}</div>
                    </div>
                    <span className="badge" style={{ justifySelf: isWide ? undefined : 'start' }}>{r.estado}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="dash-t-foot">
              <button type="button" className="btn btn-xs btn-ghost" style={{ marginLeft: 'auto' }} onClick={() => navigate(w.ruta)}>
                {canWrite ? 'Gestionar →' : 'Reportes →'}
              </button>
            </div>
          </>
        );
      }
      case 'kpi.administracion': {
        const d = snap.administracion;
        const venc = d?.docsVencidos ?? 0;
        const pv = d?.docsPorVencer ?? 0;
        const docsAlert = venc + pv;
        return (
          <>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '.45rem', flexWrap: 'wrap' }}>
              <div className="dash-kpi-num" style={{ color: venc > 0 ? 'var(--danger)' : pv > 0 ? 'var(--warning)' : 'var(--success)' }}>
                {num(docsAlert)}
              </div>
              <span className={`badge ${venc > 0 ? 'danger' : pv > 0 ? 'warning' : 'success'}`}>
                {venc > 0 ? `${venc} vencido(s)` : pv > 0 ? `${pv} por vencer` : 'Docs OK'}
              </span>
            </div>
            <div className="muted" style={{ fontSize: '.73rem' }}>
              Documentos legales · <b className="mono">{num(d?.pendientesPago ?? 0)}</b> serv. por pagar
            </div>
            <div className="dash-t-foot">
              <button type="button" className="btn btn-xs btn-ghost" style={{ marginLeft: 'auto' }} onClick={() => navigate(w.ruta)}>
                {canWrite ? 'Gestionar →' : 'Consultar →'}
              </button>
            </div>
          </>
        );
      }
      case 'kpi.acopio': {
        const d = snap.acopio;
        return (
          <>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '.45rem', flexWrap: 'wrap' }}>
              <div className="dash-kpi-num" style={{ color: '#14b8a6' }}>{num(d?.abiertas ?? 0)}</div>
              {(d?.gastosPorAceptar ?? 0) > 0 && <span className="badge warning">{d?.gastosPorAceptar} gasto(s)</span>}
            </div>
            <div className="muted" style={{ fontSize: '.73rem' }}>Recepciones abiertas en PERAMANAL</div>
            <div className="dash-t-foot">
              <button type="button" className="btn btn-xs btn-ghost" style={{ marginLeft: 'auto' }} onClick={() => navigate(w.ruta)}>
                {canWrite ? 'Abrir Acopio →' : 'Ver →'}
              </button>
            </div>
          </>
        );
      }
      case 'kpi.recepciones': {
        const d = snap.recepciones;
        return (
          <>
            <div className="dash-kpi-num" style={{ color: '#06b6d4' }}>{num(d?.totalMes ?? 0)}</div>
            <div className="muted" style={{ fontSize: '.73rem' }}>
              Recepciones este mes · <b className="mono">{num(d?.pesoMesKg ?? 0)} kg</b>
            </div>
            {listCap > 0 && d && d.recientes.length > 0 && (
              <div className="dash-task-list" style={{ marginTop: '.25rem' }}>
                {d.recientes.slice(0, listCap).map((r) => (
                  <div
                    key={r.id}
                    className={`dash-task-item${isWide ? '' : ' is-narrow'}`}
                    style={{ gridTemplateColumns: isWide ? 'minmax(0,1fr) auto' : undefined, cursor: 'pointer' }}
                    onClick={() => navigate('/app/recepciones')}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div className="dash-task-title">{r.procedencia}</div>
                      <div className="dash-task-sub mono">{r.fecha ? date(r.fecha) : '—'}</div>
                    </div>
                    <span className="badge mono" style={{ justifySelf: isWide ? undefined : 'start' }}>{num(r.pesoKg)} kg</span>
                  </div>
                ))}
              </div>
            )}
            <div className="dash-t-foot">
              <button type="button" className="btn btn-xs btn-ghost" style={{ marginLeft: 'auto' }} onClick={() => navigate(w.ruta)}>
                {canWrite ? 'Nueva / Ver →' : 'Ver →'}
              </button>
            </div>
          </>
        );
      }
      case 'kpi.sp': {
        const d = snap.solicitud_pedido;
        return (
          <>
            <div className="dash-kpi-num" style={{ color: 'var(--info)' }}>{num(d?.enCurso ?? 0)}</div>
            <div className="muted" style={{ fontSize: '.73rem' }}>Solicitudes de pedido en curso</div>
            {listCap > 0 && d && d.recientes.length > 0 && (
              <div className="dash-task-list" style={{ marginTop: '.25rem' }}>
                {d.recientes.slice(0, listCap).map((r) => (
                  <div
                    key={r.id}
                    className={`dash-task-item${isWide ? '' : ' is-narrow'}`}
                    style={{ gridTemplateColumns: isWide ? 'minmax(0,1fr) auto' : undefined, cursor: 'pointer' }}
                    onClick={() => navigate('/app/pedidos')}
                  >
                    <div className="dash-task-title mono">{r.codigo}</div>
                    <span className="badge" style={{ justifySelf: isWide ? undefined : 'start' }}>{formatEstadoOrden(r.estado)}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="dash-t-foot">
              <button type="button" className={`btn btn-xs ${canWrite ? 'btn-primary' : 'btn-ghost'}`} style={{ marginLeft: 'auto' }} onClick={() => navigate(w.ruta)}>
                {canWrite ? '+ Nueva SP' : 'Seguimiento →'}
              </button>
            </div>
          </>
        );
      }
      case 'kpi.produccion': {
        const d = snap.produccion;
        return (
          <>
            <div className="dash-kpi-num" style={{ color: '#fb923c' }}>{num(d?.activos ?? 0)}</div>
            <div className="muted" style={{ fontSize: '.73rem' }}>Lotes activos · {num(d?.total ?? 0)} históricos</div>
            <div className="dash-t-foot">
              <button type="button" className="btn btn-xs btn-ghost" style={{ marginLeft: 'auto' }} onClick={() => navigate(w.ruta)}>Abrir →</button>
            </div>
          </>
        );
      }
      case 'kpi.maquinaria': {
        const d = snap.maquinaria;
        return (
          <>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '.45rem', flexWrap: 'wrap' }}>
              <div className="dash-kpi-num" style={{ color: (d?.enTaller ?? 0) > 0 ? 'var(--warning)' : 'var(--success)' }}>
                {num(d?.operativas ?? 0)}
              </div>
              {(d?.enTaller ?? 0) > 0 && <span className="badge warning">{d?.enTaller} en taller</span>}
            </div>
            <div className="muted" style={{ fontSize: '.73rem' }}>Operativos de {num(d?.total ?? 0)} equipos registrados</div>
            <div className="dash-t-foot">
              <button type="button" className="btn btn-xs btn-ghost" style={{ marginLeft: 'auto' }} onClick={() => navigate(w.ruta)}>Ver flota →</button>
            </div>
          </>
        );
      }
      case 'kpi.delivery': {
        const d = snap.delivery;
        return (
          <>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '.45rem', flexWrap: 'wrap' }}>
              <div className="dash-kpi-num" style={{ color: '#38bdf8' }}>{num(d?.activos ?? 0)}</div>
              {(d?.enRuta ?? 0) > 0 && <span className="badge info">{d?.enRuta} en ruta</span>}
            </div>
            <div className="muted" style={{ fontSize: '.73rem' }}>{num(d?.pendientes ?? 0)} por despachar · {num(d?.enRuta ?? 0)} en ruta</div>
            <div className="dash-t-foot">
              <button type="button" className="btn btn-xs btn-ghost" onClick={() => navigate(w.ruta)}>Abrir Delivery →</button>
            </div>
          </>
        );
      }
      case 'kpi.cocina': {
        const d = snap.cocina;
        return (
          <>
            <div className="dash-kpi-num" style={{ color: '#34d399' }}>{num(d?.platosHoy ?? 0)}</div>
            <div className="muted" style={{ fontSize: '.73rem' }}>Platos servidos hoy ({num(d?.movimientosHoy ?? 0)} comida(s))</div>
            <div className="dash-t-foot">
              <button type="button" className="btn btn-xs btn-ghost" onClick={() => navigate(w.ruta)}>Abrir Cocina →</button>
            </div>
          </>
        );
      }
      case 'act.cola': {
        if (!tareas.length) {
          return (
            <div className="dash-empty-calm">
              <span className="dash-empty-check">✓</span>
              <div>
                <strong style={{ fontSize: '.88rem' }}>Todo al día en tus módulos</strong>
                <div className="muted" style={{ fontSize: '.74rem' }}>No hay alertas críticas ni tareas pendientes en este momento.</div>
              </div>
            </div>
          );
        }
        const max = h >= 3 ? 8 : h === 2 ? 5 : 3;
        return (
          <div className="dash-task-list">
            {tareas.slice(0, max).map((t) => {
              const wr = can(t.modulo, 'escritura');
              return (
                <div key={t.id} className="dash-task-item">
                  <div className="dash-task-bar" style={{ background: t.color }} />
                  <div style={{ minWidth: 0 }}>
                    <div className="dash-task-title">{t.titulo}</div>
                    <div className="dash-task-sub">{t.detalle}</div>
                  </div>
                  <button type="button" className={`btn btn-xs ${wr ? 'btn-primary' : 'btn-ghost'}`} onClick={() => navigate(t.ruta)}>
                    {wr ? t.ctaEscritura : t.ctaLectura}
                  </button>
                </div>
              );
            })}
            {tareas.length > max && (
              <div className="muted" style={{ fontSize: '.7rem' }}>
                +{tareas.length - max} pendientes más · usa <b>{h === 1 ? '2x' : '3x'}</b> alto para verlas todas.
              </div>
            )}
          </div>
        );
      }
      case 'chart.inventario':
        return (
          <Suspense fallback={<div className="compras-skel" style={{ height: 140, width: '100%' }} />}>
            <DashboardCharts mode="inventario" embedded />
          </Suspense>
        );
      case 'chart.produccion':
        return (
          <Suspense fallback={<div className="compras-skel" style={{ height: 140, width: '100%' }} />}>
            <DashboardCharts mode="produccion" embedded />
          </Suspense>
        );
      case 'ops.tabla': {
        const tabs: Array<{ id: string; label: string }> = [];
        if (snap.inventario) tabs.push({ id: 'inventario', label: `Stock crítico (${snap.inventario.criticos.length})` });
        if (snap.compras) tabs.push({ id: 'compras', label: `Compras (${snap.compras.recientes.length})` });
        if (snap.retenciones) tabs.push({ id: 'retenciones', label: `Retenciones (${snap.retenciones.recientes.length})` });
        if (snap.recepciones) tabs.push({ id: 'recepciones', label: `Laboratorio (${snap.recepciones.recientes.length})` });

        if (!tabs.length) {
          return (
            <div className="dash-empty-calm">
              <span className="dash-empty-check">✓</span>
              <div><strong>Sin tablas disponibles</strong><div className="muted" style={{ fontSize: '.74rem' }}>Todos tus módulos están resumidos en las tarjetas superiores.</div></div>
            </div>
          );
        }
        const activeId = tabs.some((t) => t.id === opsTab) ? opsTab : tabs[0].id;
        return (
          <>
            <div style={{ display: 'flex', gap: '.35rem', flexWrap: 'wrap', marginBottom: '.4rem' }}>
              {tabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`dash-preset-pill${activeId === t.id ? ' active' : ''}`}
                  onClick={() => setOpsTab(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>
            {activeId === 'inventario' && snap.inventario && (
              snap.inventario.criticos.length === 0 ? (
                <div className="dash-empty-calm"><span className="dash-empty-check">✓</span><div><strong>Sin productos bajo stock mínimo</strong></div></div>
              ) : (
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>SKU</th><th>Producto</th><th style={{ textAlign: 'right' }}>Stock</th><th style={{ textAlign: 'right' }}>Mínimo</th></tr></thead>
                    <tbody>
                      {snap.inventario.criticos.slice(0, 6).map((p) => (
                        <tr key={p.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/app/inventario?detalle=${encodeURIComponent(p.id)}`)}>
                          <td className="mono">{p.sku}</td>
                          <td>{p.nombre}</td>
                          <td className="mono" style={{ textAlign: 'right' }}>{num(p.stock ?? 0)} {p.unidad}</td>
                          <td className="mono muted" style={{ textAlign: 'right' }}>{num(p.stock_min ?? 0)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}
            {activeId === 'compras' && snap.compras && (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Código</th><th>Proveedor</th><th>Estado</th></tr></thead>
                  <tbody>
                    {snap.compras.recientes.map((r) => (
                      <tr key={r.id} style={{ cursor: 'pointer' }} onClick={() => navigate('/app/pedidos')}>
                        <td className="mono">{r.codigo}</td>
                        <td>{r.proveedor}</td>
                        <td><span className="badge">{formatEstadoOrden(r.estado)}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {activeId === 'retenciones' && snap.retenciones && (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Comprobante</th><th>Proveedor</th><th>Tipo</th><th>Estado</th></tr></thead>
                  <tbody>
                    {snap.retenciones.recientes.map((r) => (
                      <tr key={r.id} style={{ cursor: 'pointer' }} onClick={() => navigate('/app/retenciones')}>
                        <td className="mono">{r.comprobante}</td>
                        <td>{r.proveedor}</td>
                        <td>{r.tipo}</td>
                        <td><span className="badge">{r.estado}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {activeId === 'recepciones' && snap.recepciones && (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Procedencia</th><th>Fecha</th></tr></thead>
                  <tbody>
                    {snap.recepciones.recientes.map((r) => (
                      <tr key={r.id} style={{ cursor: 'pointer' }} onClick={() => navigate('/app/recepciones')}>
                        <td>{r.procedencia}</td>
                        <td className="mono">{r.fecha ? date(r.fecha) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        );
      }
      default:
        return null;
    }
  };

  // Valores compactos para la app móvil nativa
  const mobileKpiChips = useMemo(() => {
    const out: Array<{ id: string; modulo: ModuleKey; icon: string; accent: string; label: string; value: string; ruta: string }> = [];
    if (snap.compras) out.push({ id: 'kpi.compras', modulo: 'pedidos', icon: '🛒', accent: '#f59e0b', label: 'OC en gestión', value: num(snap.compras.pendientes), ruta: '/app/pedidos?tab=oc' });
    if (snap.inventario) out.push({ id: 'kpi.inventario', modulo: 'inventario', icon: '📦', accent: '#10b981', label: 'Bajo mínimo', value: num(snap.inventario.criticos.length), ruta: '/app/inventario' });
    if (snap.combustible) out.push({ id: 'kpi.combustible', modulo: 'combustible', icon: '⛽', accent: '#f43f5e', label: 'Combustible', value: `${num(combustibleSel.totalLitros)} L`, ruta: '/app/combustible' });
    if (snap.tesoreria) out.push({ id: 'kpi.tesoreria', modulo: 'tesoreria', icon: '💱', accent: '#38bdf8', label: 'Por pagar', value: num(snap.tesoreria.porPagar), ruta: '/app/tesoreria' });
    if (snap.administracion) out.push({ id: 'kpi.administracion', modulo: 'administracion', icon: '🏢', accent: '#818cf8', label: 'Docs alerta', value: num(snap.administracion.docsVencidos + snap.administracion.docsPorVencer), ruta: '/app/administracion' });
    if (snap.acopio) out.push({ id: 'kpi.acopio', modulo: 'acopio', icon: '🪨', accent: '#14b8a6', label: 'Casiterita', value: num(snap.acopio.abiertas), ruta: '/app/acopio' });
    if (snap.recepciones) out.push({ id: 'kpi.recepciones', modulo: 'recepciones', icon: '🧪', accent: '#06b6d4', label: 'Lab (mes)', value: `${num(snap.recepciones.pesoMesKg)} kg`, ruta: '/app/recepciones' });
    if (snap.retenciones) out.push({ id: 'kpi.retenciones', modulo: 'retenciones', icon: '🧾', accent: '#a78bfa', label: 'Por retener', value: num(snap.retenciones.porRetener), ruta: '/app/retenciones' });
    if (snap.solicitud_pedido) out.push({ id: 'kpi.sp', modulo: 'solicitud_pedido', icon: '📝', accent: '#60a5fa', label: 'SP activas', value: num(snap.solicitud_pedido.enCurso), ruta: '/app/pedidos' });
    if (snap.produccion) out.push({ id: 'kpi.produccion', modulo: 'produccion', icon: '🔥', accent: '#fb923c', label: 'Lotes activos', value: num(snap.produccion.activos), ruta: '/app/produccion' });
    if (snap.maquinaria) out.push({ id: 'kpi.maquinaria', modulo: 'maquinaria', icon: '🚜', accent: '#eab308', label: 'Equipos oper.', value: num(snap.maquinaria.operativas), ruta: '/app/maquinaria' });
    if (snap.delivery) out.push({ id: 'kpi.delivery', modulo: 'delivery', icon: '🛵', accent: '#38bdf8', label: 'Delivery', value: num(snap.delivery.activos), ruta: '/app/delivery' });
    if (snap.cocina) out.push({ id: 'kpi.cocina', modulo: 'cocina', icon: '🍽️', accent: '#34d399', label: 'Platos hoy', value: num(snap.cocina.platosHoy), ruta: '/app/cocina' });
    return out;
  }, [snap, combustibleSel.totalLitros]);

  const userInitial = (appUser?.nombre || appUser?.email || 'G').trim().charAt(0).toUpperCase();
  const userName = (appUser?.nombre || '').split(' ')[0] || 'Hola';

  // Agrupación del catálogo por módulo
  const catalogByMod = useMemo(() => {
    const map = new Map<string, DashboardWidgetDef[]>();
    for (const w of allowedWidgets) {
      const list = map.get(w.labelModulo) ?? [];
      list.push(w);
      map.set(w.labelModulo, list);
    }
    return Array.from(map.entries());
  }, [allowedWidgets]);

  return (
    <div ref={rootRef} className={`dash-root${layout.density === 'compact' ? ' density-compact' : ''}`}>
      {/* ══════════════ VISTA PC · BENTO GRID 2D ══════════════ */}
      <div className="dash-pc" style={{ display: 'flex', flexDirection: 'column', gap: layout.density === 'compact' ? '.65rem' : '1rem' }}>
        <header className="dash-head">
          <div>
            <div className="dash-eyebrow">
              {date(new Date().toISOString())} · {allowedModsMeta.length} módulos con acceso
            </div>
            <h1>Tu espacio de trabajo</h1>
          </div>
          <div className="dash-head-actions">
            {editMode && (
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setCatalogOpen(true)}>
                + Bloques
              </button>
            )}
            <button
              type="button"
              className={`btn btn-sm${editMode ? ' btn-primary' : ''}`}
              onClick={() => setEditMode((v) => !v)}
            >
              {editMode ? '✓ Listo' : 'Personalizar'}
            </button>
            {primaryAction && !heroWidget && (
              <button type="button" className="btn btn-primary" onClick={() => navigate(primaryAction.ruta)}>
                {primaryAction.label}
              </button>
            )}
          </div>
        </header>

        {editMode && (
          <div className="dash-toolbar">
            <div className="dash-toolbar-group">
              <span className="muted" style={{ fontSize: '.69rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.04em', marginRight: '.2rem' }}>
                Vistas:
              </span>
              {([
                ['bento', 'Panel ideal'],
                ['tres', '3 por fila'],
                ['dos', '2 por fila'],
                ['procesos', 'Enfoque procesos'],
                ['accesos', 'Accesos rápidos'],
              ] as Array<[Exclude<LayoutPresetId, 'custom'>, string]>).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  className={`dash-preset-pill${layout.presetId === id ? ' active' : ''}`}
                  onClick={() => applyPreset(id)}
                >
                  {lbl}
                </button>
              ))}
              {layout.presetId === 'custom' && <span className="badge">Personalizado</span>}
            </div>

            <div className="dash-toolbar-group">
              <div className="dash-seg" title="Densidad visual del panel">
                <button type="button" className={layout.density === 'comfy' ? 'active' : ''} onClick={() => setDensity('comfy')}>Cómodo</button>
                <button type="button" className={layout.density === 'compact' ? 'active' : ''} onClick={() => setDensity('compact')}>Compacto</button>
              </div>
              <span className="dash-save-pill">{saveLabel === 'saving' ? '● Guardando…' : '✓ Guardado'}</span>
              <button type="button" className="btn btn-xs btn-ghost" onClick={() => applyPreset('bento')} title="Volver a la vista recomendada">
                ↺ Restablecer
              </button>
            </div>
          </div>
        )}

        {editMode && (
          <div className="dash-edit-banner">
            <span>
              <strong>Modo edición:</strong> arrastra desde <b>⠿ Mover</b> (incluso a un <b>Espacio libre</b>), cambia ancho (<b>1/4 · 1/3 · 1/2 · 2/3 · Full</b>), alto vertical (<b>1x · 2x · 3x</b>) o usa <b>↔ / ↕</b> en los huecos.
            </span>
            <button type="button" className="btn btn-xs btn-primary" onClick={() => setEditMode(false)}>✓ Guardar y salir</button>
          </div>
        )}

        {/* Si no hay bloques visibles → Hub de accesos rápidos diferenciando Acción vs Ir al módulo */}
        {visibles.length === 0 ? (
          <section className="dash-hub">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem', flexWrap: 'wrap' }}>
              <div>
                <div className="dash-eyebrow" style={{ color: 'var(--primary-2)' }}>Inicio limpio · Accesos rápidos</div>
                <h2 style={{ margin: 0 }}>Listo para operar</h2>
                <p className="muted" style={{ margin: '.25rem 0 0', fontSize: '.82rem' }}>
                  Separa claramente <strong>Acción directa</strong> (ejecuta una tarea según tus permisos) de <strong>Ir al módulo</strong> (navega a la vista completa).
                </p>
              </div>
              <div style={{ display: 'flex', gap: '.45rem', flexWrap: 'wrap' }}>
                {allowedWidgets.length > 0 && (
                  <>
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => setCatalogOpen(true)}>+ Añadir bloques</button>
                    <button type="button" className="btn btn-sm btn-primary" onClick={() => applyPreset('bento')}>Aplicar Panel ideal</button>
                  </>
                )}
              </div>
            </div>

            <div className="dash-hub-grid">
              {allowedModsMeta.map((m) => {
                const canReadMod = can(m.key, 'lectura');
                const wr = can(m.key, 'escritura');
                return (
                  <div key={m.key} className="dash-mod-card" style={{ '--m-accent': m.accent } as CSSProperties}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '.65rem' }}>
                      <span className="dash-mod-icon">{m.icon}</span>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, fontSize: '.9rem' }}>{m.label}</div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '.35rem', marginTop: 'auto' }}>
                      {wr && m.accionRuta && (
                        <button type="button" className="dash-mod-action-btn" onClick={() => navigate(m.accionRuta!)}>
                          <span>⚡ {m.accionLabel}</span>
                          <span style={{ fontSize: '.66rem', opacity: 0.78 }}>Acción</span>
                        </button>
                      )}
                      {canReadMod && (
                        <button type="button" className="dash-mod-open-btn" onClick={() => navigate(m.ruta)}>
                          <span>↗ Ir a {m.label}</span>
                          <span style={{ fontSize: '.66rem' }}>Módulo</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ) : (
          <>
          {heroWidget && renderHeroBand(heroWidget)}
          <main ref={bentoRef} className="dash-bento">
            {placed.map(({ widget: w, size, effectiveW, row, col, canAlign }) => {
              const visIdx = bentoVisibles.findIndex((x) => x.id === w.id);
              const isP = false;
              return (
                <article
                  key={w.id}
                  data-tile-id={w.id}
                  className={`dash-tile${isP ? ' is-principal' : ''}${editMode ? ' is-editing' : ''}`}
                  style={{
                    gridColumn: `${col + 1} / span ${effectiveW}`,
                    gridRow: `${row + 1} / span ${containerWidth < 740 ? 1 : size.h}`,
                    '--tile-accent': w.accent,
                  } as CSSProperties}
                  onDragOver={(e) => { if (editMode && draggedId && draggedId !== w.id) e.preventDefault(); }}
                  onDrop={(e) => { e.preventDefault(); dropOnTile(w.id); }}
                >
                  {editMode && (
                    <div className="dash-tile-edit">
                      <div className="dash-edit-row">
                        <div className="dash-edit-grp">
                          <span
                            className="dash-drag-handle"
                            draggable
                            onDragStart={() => setDraggedId(w.id)}
                            onDragEnd={() => setDraggedId(null)}
                          >
                            ⠿ Mover
                          </span>
                          <button type="button" className="dash-mc" disabled={visIdx <= 0} onClick={() => moveTile(w.id, -1)}>◀</button>
                          <button type="button" className="dash-mc" disabled={visIdx >= bentoVisibles.length - 1} onClick={() => moveTile(w.id, 1)}>▶</button>
                        </div>
                        <div className="dash-edit-grp">
                          {w.canPrincipal && (
                            <button type="button" className={`dash-mc${isP ? ' active' : ''}`} onClick={() => setPrincipal(w.id)} title="Destacar como Principal">★</button>
                          )}
                          <button type="button" className="dash-mc del" onClick={() => hideTile(w.id)} title="Ocultar bloque">✕</button>
                        </div>
                      </div>
                      <div className="dash-edit-row">
                        <div className="dash-edit-grp">
                          <span className="dash-dim-lbl">Ancho:</span>
                          {VALID_WIDTHS.filter((v) => v !== 9).map((vw) => (
                            <button
                              key={vw}
                              type="button"
                              className={`dash-mc${size.w === vw ? ' active' : ''}`}
                              onClick={() => setTileSize(w.id, vw, null)}
                            >
                              {vw === 3 ? '1/4' : vw === 4 ? '1/3' : vw === 6 ? '1/2' : vw === 8 ? '2/3' : 'Full'}
                            </button>
                          ))}
                        </div>
                        <div className="dash-edit-grp">
                          <span className="dash-dim-lbl">Alto:</span>
                          {VALID_HEIGHTS.map((vh) => (
                            <button
                              key={vh}
                              type="button"
                              className={`dash-mc${size.h === vh ? ' active' : ''}`}
                              onClick={() => setTileSize(w.id, null, vh)}
                            >
                              {vh}x
                            </button>
                          ))}
                        </div>
                        {canAlign && (
                          <div className="dash-edit-grp">
                            <span className="dash-dim-lbl">Posición:</span>
                            {(['left', 'center', 'right'] as TileAlign[]).map((a) => (
                              <button key={a} type="button" className={`dash-mc${size.align === a ? ' active' : ''}`} onClick={() => setTileAlign(w.id, a)}>
                                {a === 'left' ? 'Izq' : a === 'center' ? 'Centro' : 'Der'}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {isP && <span className="dash-p-watermark" aria-hidden="true">{w.icon}</span>}

                  <div className="dash-t-head">
                    <div style={{ minWidth: 0 }}>
                      <div className="dash-t-meta">
                        {isP && <span className="dash-p-pill">★ Principal</span>}
                        <span className="dash-mod-tag">{w.icon} {w.labelModulo}</span>
                        <span className="dash-t-kicker">{w.kicker}</span>
                      </div>
                      <div className="dash-t-title">{w.titulo}</div>
                    </div>
                    {w.canPrincipal && !editMode && !isP && (
                      <button type="button" className="dash-pin-btn" onClick={() => setPrincipal(w.id)}>
                        ☆ Destacar
                      </button>
                    )}
                  </div>

                  <div className="dash-t-body">
                    {renderWidgetBody(w, effectiveW, size.h, isP)}
                  </div>
                </article>
              );
            })}

            {editMode && gaps.map((g, i) => {
              const left = g.leftId ? placed.find((p) => p.widget.id === g.leftId) : null;
              const above = g.aboveId ? placed.find((p) => p.widget.id === g.aboveId) : null;
              const isNarrowGap = g.span <= 2;
              const canExpH = Boolean(left && BUTTON_WIDTHS.includes((left.size.w + g.span) as TileWidth));
              const canExpV = Boolean(
                above &&
                above.size.h < 3 &&
                above.col === g.col &&
                above.effectiveW <= g.span &&
                (g.span - above.effectiveW === 0 || g.span - above.effectiveW >= 3),
              );
              return (
                <div
                  key={`gap-${g.row}-${g.col}-${i}`}
                  className={`dash-empty-slot${isNarrowGap ? ' is-narrow' : ''}`}
                  style={{ gridColumn: `${g.col + 1} / span ${g.span}`, gridRow: `${g.row + 1} / span 1` }}
                  title={isNarrowGap ? `Espacio libre (${g.span}/12)` : undefined}
                  onDragOver={(e) => { e.preventDefault(); e.currentTarget.classList.add('drag-over'); }}
                  onDragLeave={(e) => e.currentTarget.classList.remove('drag-over')}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.currentTarget.classList.remove('drag-over');
                    dropInGap(g.leftId, g.leftId ? 'right' : 'left');
                  }}
                >
                  <strong style={{ fontSize: isNarrowGap ? '.66rem' : '.74rem', color: 'var(--text-muted)' }}>
                    {isNarrowGap ? `${g.span}/12` : `Espacio libre (${g.span}/12)`}
                  </strong>
                  <div style={{ display: 'flex', gap: '.3rem', flexWrap: 'wrap', justifyContent: 'center' }}>
                    <button type="button" className="btn btn-xs btn-ghost" onClick={() => setCatalogOpen(true)} title="Añadir bloque">
                      {isNarrowGap ? '+' : '+ Añadir'}
                    </button>
                    {canExpH && left && (
                      <button type="button" className="btn btn-xs btn-primary" onClick={() => expandHorizontal(left.widget.id, g.span)} title="Expandir bloque izquierdo">
                        {isNarrowGap ? '↔' : '↔ Expandir'}
                      </button>
                    )}
                    {canExpV && above && (
                      <button type="button" className="btn btn-xs btn-primary" onClick={() => growVertical(above.widget.id)}>
                        ↕ Crecer arriba
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </main>
          </>
        )}
      </div>

      {/* ══════════════ APP MÓVIL NATIVA CON PERSONALIDAD ══════════════ */}
      <div className="dash-mob">
        <div className="dash-mob-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '.7rem' }}>
            <span className="dash-mob-avatar">{userInitial}</span>
            <div>
              <div className="dash-eyebrow" style={{ marginBottom: 0 }}>{date(new Date().toISOString())}</div>
              <h1 style={{ margin: 0, fontSize: '1.28rem' }}>{userName}</h1>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '.35rem' }}>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setCatalogOpen(true)} style={{ minHeight: 40 }} title="Personalizar bloques y orden">
              ✎
            </button>
          </div>
        </div>

        <div className="dash-mob-seg" role="tablist">
          <button
            type="button"
            role="tab"
            className={`dash-mob-seg-btn${mobTab === 'resumen' ? ' active' : ''}`}
            onClick={() => setMobTab('resumen')}
          >
            <span>Resumen</span>
            {tareas.length > 0 && <span className="dash-mob-pill-cnt">{tareas.length}</span>}
          </button>
          <button
            type="button"
            role="tab"
            className={`dash-mob-seg-btn${mobTab === 'accesos' ? ' active' : ''}`}
            onClick={() => setMobTab('accesos')}
          >
            <span>Accesos ({allowedModsMeta.length})</span>
          </button>
        </div>

        {mobTab === 'resumen' && (
          <>
            {layout.mobile.showHero && (() => {
              const heroChip = mobileKpiChips.find((c) => c.id === principalWidget?.id) ?? mobileKpiChips[0];
              if (!heroChip) return null;
              const wr = can(heroChip.modulo, 'escritura');
              const meta = MODULOS_QUICK_META.find((m) => m.key === heroChip.modulo);
              const tieneAccionDirecta = Boolean(wr && meta?.accionRuta);
              return (
                <section className="dash-mob-hero" style={{ '--m-accent': heroChip.accent } as CSSProperties}>
                  <div className="dash-mob-hero-top">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '.55rem' }}>
                      <span className="dash-mob-app-icon" style={{ '--m-accent': heroChip.accent } as CSSProperties}>{heroChip.icon}</span>
                      <div>
                        <div style={{ fontSize: '.68rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.05em', color: heroChip.accent }}>
                          ★ Principal · {heroChip.label}
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="dash-mob-hero-val">{heroChip.value}</div>
                  <button
                    type="button"
                    className={`dash-mob-hero-cta${tieneAccionDirecta ? '' : ' ghost'}`}
                    onClick={() => navigate(tieneAccionDirecta && meta?.accionRuta ? meta.accionRuta : heroChip.ruta)}
                  >
                    {tieneAccionDirecta && meta ? `⚡ ${meta.accionLabel}` : `Abrir ${meta?.label ?? 'módulo'}`}
                  </button>
                </section>
              );
            })()}

            {mobileKpiChips.length > 0 && (() => {
              const heroChipId = layout.mobile.showHero
                ? (mobileKpiChips.find((c) => c.id === principalWidget?.id) ?? mobileKpiChips[0])?.id
                : null;
              // Coherencia con PC: si el Principal ya está en el Hero superior, no se duplica abajo.
              const ordenados = layout.orden
                .map((id) => mobileKpiChips.find((c) => c.id === id))
                .filter((c): c is NonNullable<typeof c> => Boolean(c && !layout.ocultos.includes(c.id) && c.id !== heroChipId));
              const visiblesMob = layout.mobile.maxKpis > 0 ? ordenados.slice(0, layout.mobile.maxKpis) : ordenados;
              if (visiblesMob.length === 0) return null;
              return (
                <section>
                  <div className="dash-mob-sec-title">
                    <span>Indicadores ({visiblesMob.length}{ordenados.length > visiblesMob.length ? ` de ${ordenados.length}` : ''})</span>
                    <button type="button" className="btn btn-xs btn-ghost" onClick={() => setCatalogOpen(true)}>Editar</button>
                  </div>
                  <div className={`dash-mob-strip${layout.mobile.kpiLayout === 'list' ? ' is-list' : ''}`}>
                    {visiblesMob.map((c) => (
                      <div
                        key={c.id}
                        className={`dash-mob-kpi${principalWidget?.id === c.id ? ' active' : ''}`}
                        style={{ '--m-accent': c.accent } as CSSProperties}
                        onClick={() => setPrincipal(c.id)}
                      >
                        {layout.mobile.kpiLayout === 'list' ? (
                          <>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '.6rem', minWidth: 0 }}>
                              <span className="dash-mob-kpi-icon">{c.icon}</span>
                              <div className="muted" style={{ fontSize: '.82rem', fontWeight: 600 }}>{c.label}</div>
                            </div>
                            <div className="dash-mob-kpi-val" style={{ fontSize: '1.15rem' }}>{c.value}</div>
                          </>
                        ) : (
                          <>
                            <span className="dash-mob-kpi-icon">{c.icon}</span>
                            <div className="dash-mob-kpi-val">{c.value}</div>
                            <div className="muted" style={{ fontSize: '.73rem' }}>{c.label}</div>
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              );
            })()}

            {layout.mobile.showTasks && (
              <section>
                <div className="dash-mob-sec-title"><span>Por hacer ahora</span><span>{tareas.length}</span></div>
                {tareas.length === 0 ? (
                  <div className="dash-mob-card">
                    <div className="dash-empty-calm" style={{ padding: '.3rem 0' }}>
                      <span className="dash-empty-check">✓</span>
                      <div><strong>Todo al día</strong><div className="muted" style={{ fontSize: '.76rem' }}>Sin tareas pendientes en tus módulos.</div></div>
                    </div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '.6rem' }}>
                    {tareas.map((t) => {
                      const wr = can(t.modulo, 'escritura');
                      return (
                        <div key={t.id} className="dash-mob-card" style={{ borderLeft: `4px solid ${t.color}`, '--m-accent': t.color } as CSSProperties}>
                          <div style={{ fontWeight: 700, fontSize: '.88rem' }}>{t.titulo}</div>
                          <div className="muted" style={{ fontSize: '.76rem' }}>{t.detalle}</div>
                          <button type="button" className={`dash-mob-card-btn${wr ? '' : ' read'}`} onClick={() => navigate(t.ruta)}>
                            {wr ? t.ctaEscritura : t.ctaLectura}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {layout.mobile.showRecords && registrosMovil.length > 0 && (
              <section>
                <div className="dash-mob-sec-title"><span>Registros recientes</span><span>{registrosMovil.length}</span></div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '.55rem' }}>
                  {registrosMovil.map((r) => (
                    <div key={r.id} className="dash-mob-card" onClick={() => navigate(r.ruta)} style={{ cursor: 'pointer', padding: '.78rem .88rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.4rem' }}>
                        <span className="mono muted" style={{ fontSize: '.72rem' }}>{r.codigo}</span>
                        <span className={r.badgeCls}>{r.estado}</span>
                      </div>
                      <div style={{ fontWeight: 700, fontSize: '.88rem' }}>{r.titulo}</div>
                      <div className="muted" style={{ fontSize: '.74rem' }}>{r.meta}</div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {(can('inventario', 'lectura') || can('produccion', 'lectura')) && (() => {
              const canInv = can('inventario', 'lectura');
              const canProd = can('produccion', 'lectura');
              const chartMode = canInv && canProd ? 'ambas' : canInv ? 'inventario' : 'produccion';
              return (
                <section>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ width: '100%', minHeight: 44, justifyContent: 'space-between' }}
                    onClick={() => setMobTrendsOpen((v) => !v)}
                  >
                    <span>📈 Tendencias rápidas</span>
                    <span>{mobTrendsOpen ? 'Ocultar ▴' : 'Ver ▾'}</span>
                  </button>
                  {mobTrendsOpen && (
                    <div style={{ marginTop: '.55rem' }}>
                      <Suspense fallback={<div className="compras-skel" style={{ height: 140 }} />}>
                        <DashboardCharts mode={chartMode} />
                      </Suspense>
                    </div>
                  )}
                </section>
              );
            })()}
          </>
        )}

        {mobTab === 'accesos' && (
          <section>
            <div className="dash-mob-sec-title"><span>Accesos por módulo</span><span>{allowedModsMeta.length}</span></div>
            <div className="dash-mob-appgrid">
              {allowedModsMeta.map((m) => {
                const canReadMod = can(m.key, 'lectura');
                const wr = can(m.key, 'escritura');
                return (
                  <div key={m.key} className="dash-mob-app" style={{ '--m-accent': m.accent } as CSSProperties}>
                    <div className="dash-mob-app-head">
                      <span className="dash-mob-app-icon">{m.icon}</span>
                    </div>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '.86rem', lineHeight: 1.2 }}>{m.label}</div>
                    </div>
                    <div className="dash-mob-app-actions">
                      {wr && m.accionRuta && (
                        <button type="button" className="dash-mob-app-btn act" onClick={() => navigate(m.accionRuta!)}>
                          {verboAccionMovil(m.accionLabel)}
                        </button>
                      )}
                      {canReadMod && (
                        <button type="button" className="dash-mob-app-btn" onClick={() => navigate(m.ruta)}>
                          {wr && m.accionRuta ? 'Ver' : 'Abrir módulo'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>

      {/* ══════════════ PANEL DE EDICIÓN (DRAWER EN PC / HOJA INFERIOR SIMPLE EN MÓVIL) ══════════════ */}
      <div className={`dash-drawer-backdrop${catalogOpen ? ' open' : ''}`} onClick={() => setCatalogOpen(false)}>
        <div className="dash-drawer" onClick={(e) => e.stopPropagation()}>
          <div className="dash-sheet-grab" aria-hidden="true" />
          <div className="dash-drawer-head">
            <strong style={{ fontSize: '1.02rem' }}>Ajustar inicio</strong>
            <button type="button" className="btn btn-xs btn-ghost" onClick={() => applyPreset('bento')}>↺ Restablecer</button>
          </div>

          <div className="dash-drawer-scroll">
            <div>
              <div className="dash-pref-label">Qué mostrar</div>
              <div className="dash-pref-card">
                <div className="dash-pref-row">
                  <span>Tarjeta destacada</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={layout.mobile.showHero}
                    className={`dash-switch${layout.mobile.showHero ? ' on' : ''}`}
                    onClick={() => updateMobilePrefs({ showHero: !layout.mobile.showHero })}
                  />
                </div>
                <div className="dash-pref-row">
                  <span>Tareas pendientes</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={layout.mobile.showTasks}
                    className={`dash-switch${layout.mobile.showTasks ? ' on' : ''}`}
                    onClick={() => updateMobilePrefs({ showTasks: !layout.mobile.showTasks })}
                  />
                </div>
                <div className="dash-pref-row">
                  <span>Registros recientes</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={layout.mobile.showRecords}
                    className={`dash-switch${layout.mobile.showRecords ? ' on' : ''}`}
                    onClick={() => updateMobilePrefs({ showRecords: !layout.mobile.showRecords })}
                  />
                </div>
              </div>
            </div>

            <div>
              <div className="dash-pref-label">Vista rápida</div>
              <div className="dash-pref-card">
                <div className="dash-pref-row" style={{ flexWrap: 'wrap' }}>
                  <span>Modo</span>
                  <div className="dash-seg">
                    <button type="button" className={layout.presetId !== 'accesos' ? 'active' : ''} onClick={() => applyPreset('bento')}>Panel ideal</button>
                    <button type="button" className={layout.presetId === 'accesos' ? 'active' : ''} onClick={() => applyPreset('accesos')}>Accesos rápidos</button>
                  </div>
                </div>
              </div>
            </div>

            <div>
              <div className="dash-pref-label">Indicadores en móvil</div>
              <div className="dash-pref-card">
                <div className="dash-pref-row" style={{ flexWrap: 'wrap' }}>
                  <span>Cantidad</span>
                  <div className="dash-seg">
                    {([2, 4, 6, 0] as const).map((n) => (
                      <button key={n} type="button" className={layout.mobile.maxKpis === n ? 'active' : ''} onClick={() => updateMobilePrefs({ maxKpis: n })}>
                        {n === 0 ? 'Todos' : n}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="dash-pref-row" style={{ flexWrap: 'wrap' }}>
                  <span>Vista</span>
                  <div className="dash-seg">
                    <button type="button" className={layout.mobile.kpiLayout === 'grid2' ? 'active' : ''} onClick={() => updateMobilePrefs({ kpiLayout: 'grid2' })}>2 por fila</button>
                    <button type="button" className={layout.mobile.kpiLayout === 'list' ? 'active' : ''} onClick={() => updateMobilePrefs({ kpiLayout: 'list' })}>Lista</button>
                  </div>
                </div>
              </div>
            </div>

            {tanquesDisp.length > 0 && (
              <div>
                <div className="dash-pref-label">Tanques en tarjeta Combustible</div>
                <div className="dash-pref-card">
                  <div className="dash-pref-row" style={{ flexWrap: 'wrap', justifyContent: 'flex-start', gap: '.4rem' }}>
                    {tanquesDisp.map((t) => {
                      const on = activeTanqueIds.includes(t.id);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          className={`dash-preset-pill${on ? ' active' : ''}`}
                          onClick={() => toggleTanqueComb(t.id)}
                        >
                          {on ? '✓ ' : ''}{t.nombre}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {catalogByMod.map(([label, list]) => (
              <div key={label} style={{ display: 'flex', flexDirection: 'column', gap: '.45rem' }}>
                <div className="dash-pref-label" style={{ color: 'var(--primary-2)', marginBottom: 0 }}>
                  {label}
                </div>
                {list.map((w) => {
                  const vis = !layout.ocultos.includes(w.id);
                  const isP = principalWidget?.id === w.id && w.canPrincipal;
                  return (
                    <div key={w.id} className="dash-blk-card" style={{ opacity: vis ? 1 : 0.72 }}>
                      <div className="dash-blk-top">
                        <div className="dash-blk-name">
                          <span>{w.icon}</span>
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{w.titulo}</span>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={vis}
                          aria-label={`${vis ? 'Ocultar' : 'Mostrar'} ${w.titulo}`}
                          className={`dash-switch${vis ? ' on' : ''}`}
                          onClick={() => toggleTileVis(w.id)}
                        />
                      </div>
                      {vis && (
                        <div className="dash-blk-actions">
                          {w.canPrincipal ? (
                            <button
                              type="button"
                              className={`btn btn-xs${isP ? ' btn-primary' : ' btn-ghost'}`}
                              onClick={() => setPrincipal(w.id)}
                            >
                              {isP ? '★ Principal' : '☆ Destacar'}
                            </button>
                          ) : (
                            <span className="muted" style={{ fontSize: '.72rem', alignSelf: 'center' }}>Orden</span>
                          )}
                          <button type="button" className="btn btn-xs btn-ghost" onClick={() => moveTile(w.id, -1)} aria-label="Subir">↑ Subir</button>
                          <button type="button" className="btn btn-xs btn-ghost" onClick={() => moveTile(w.id, 1)} aria-label="Bajar">↓ Bajar</button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>

          <div className="dash-drawer-foot">
            <button type="button" className="btn btn-primary" style={{ width: '100%', minHeight: 44, fontSize: '.9rem' }} onClick={() => setCatalogOpen(false)}>
              ✓ Listo
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
