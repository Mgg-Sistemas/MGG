/* ============================================================
   Motor Bento Grid 2D (puro, sin React ni Supabase)
   · Presets conscientes de permisos efectivos (sin filas huérfanas)
   · Empaquetado 2D real (columnas 1..12 + alto vertical 1x/2x/3x)
   · Detección de huecos libres para expandir ↔ / ↕ o soltar bloques
   · Adaptación al ancho real del contenedor (sidebar abierta/cerrada)
   ============================================================ */
import type { ModuleKey } from '@/modules/usuarios/permisos.repository';
import type { PermLevel } from '@/modules/auth/PermissionsContext';
import {
  DEFAULT_MOBILE_PREFS,
  TIER_RANK,
  VALID_ALIGNS,
  VALID_HEIGHTS,
  VALID_WIDTHS,
  type DashboardDensity,
  type DashboardLayout,
  type DashboardWidgetDef,
  type GridGap,
  type LayoutPresetId,
  type MobileDashboardPrefs,
  type PermTier,
  type PlacedTile,
  type TileAlign,
  type TileHeight,
  type TileSize,
  type TileWidth,
} from './dashboard.types';

export type CanFn = (module: ModuleKey, level?: PermLevel) => boolean;

/** Calcula el nivel efectivo (full > escritura > lectura > none) sin consultar nombres de rol. */
export function nivelEfectivo(can: CanFn, module: ModuleKey): PermTier {
  if (can(module, 'full')) return 'full';
  if (can(module, 'escritura')) return 'escritura';
  if (can(module, 'lectura')) return 'lectura';
  return 'none';
}

export function widgetPermitido(
  w: DashboardWidgetDef,
  can: CanFn,
  allModuleKeys: readonly ModuleKey[],
): boolean {
  if (w.modulo === 'ANY_TASK' || w.modulo === 'ANY_OPS') {
    return allModuleKeys.some((k) => can(k, 'lectura'));
  }
  // Los bloques de datos/KPI requieren permiso de LECTURA real para no mostrar tarjetas vacías
  // a usuarios que solo tienen permiso de escritura sin lectura (p. ej. captura ciega).
  if (w.minNivel === 'lectura') {
    return can(w.modulo, 'lectura');
  }
  return TIER_RANK[nivelEfectivo(can, w.modulo)] >= TIER_RANK[w.minNivel];
}

export function sanitizeSize(raw: Partial<TileSize> | undefined, fallback: TileSize): TileSize {
  const w = VALID_WIDTHS.includes(Number(raw?.w) as TileWidth) ? (Number(raw?.w) as TileWidth) : fallback.w;
  const h = VALID_HEIGHTS.includes(Number(raw?.h) as TileHeight) ? (Number(raw?.h) as TileHeight) : fallback.h;
  const align = VALID_ALIGNS.includes(raw?.align as TileAlign) ? (raw?.align as TileAlign) : fallback.align;
  return { w, h, align };
}

export function sanitizeLayout(
  raw: unknown,
  widgets: readonly DashboardWidgetDef[],
  fallback: DashboardLayout,
): DashboardLayout {
  if (!raw || typeof raw !== 'object') return fallback;
  const r = raw as Partial<DashboardLayout>;
  const ids = widgets.map((w) => w.id);
  const idSet = new Set(ids);

  const ordenGuardado = Array.isArray(r.orden) ? r.orden.filter((id): id is string => typeof id === 'string' && idSet.has(id)) : [];
  const orden = Array.from(new Set([...ordenGuardado, ...ids]));

  const ocultos = Array.isArray(r.ocultos)
    ? Array.from(new Set(r.ocultos.filter((id): id is string => typeof id === 'string' && idSet.has(id))))
    : fallback.ocultos;

  const sizes: Record<string, TileSize> = {};
  for (const w of widgets) {
    const def: TileSize = fallback.sizes[w.id] ?? { w: w.defW, h: w.defH, align: 'left' };
    sizes[w.id] = sanitizeSize(r.sizes?.[w.id], def);
  }

  const validPresets: readonly LayoutPresetId[] = ['bento', 'tres', 'dos', 'procesos', 'accesos', 'custom'];
  const presetId: LayoutPresetId = r.presetId && validPresets.includes(r.presetId) ? r.presetId : 'custom';
  const density: DashboardDensity = r.density === 'compact' ? 'compact' : 'comfy';
  const principalId = typeof r.principalId === 'string' && idSet.has(r.principalId) ? r.principalId : fallback.principalId;

  const rawM = r.mobile as Partial<MobileDashboardPrefs> | undefined;
  const validMax: readonly number[] = [2, 4, 6, 0];
  const mobile: MobileDashboardPrefs = {
    maxKpis: rawM?.maxKpis != null && validMax.includes(rawM.maxKpis) ? (rawM.maxKpis as 2 | 4 | 6 | 0) : fallback.mobile.maxKpis,
    kpiLayout: rawM?.kpiLayout === 'list' ? 'list' : 'grid2',
    showHero: typeof rawM?.showHero === 'boolean' ? rawM.showHero : fallback.mobile.showHero,
    showTasks: typeof rawM?.showTasks === 'boolean' ? rawM.showTasks : fallback.mobile.showTasks,
    showRecords: typeof rawM?.showRecords === 'boolean' ? rawM.showRecords : fallback.mobile.showRecords,
  };

  const combustibleTanquesIds = Array.isArray(r.combustibleTanquesIds)
    ? Array.from(new Set(r.combustibleTanquesIds.filter((x): x is string => typeof x === 'string' && x.length > 0)))
    : fallback.combustibleTanquesIds;

  return { presetId, orden, ocultos, sizes, principalId, density, mobile, ...(combustibleTanquesIds ? { combustibleTanquesIds } : {}) };
}

function distribuirFilaExacta(
  items: readonly DashboardWidgetDef[],
  sizes: Record<string, TileSize>,
  targetPerRow: 2 | 3 | 4,
): void {
  for (let i = 0; i < items.length; i += targetPerRow) {
    const chunk = items.slice(i, i + targetPerRow);
    const n = chunk.length;
    const w: TileWidth = n === 1 ? 12 : n === 2 ? 6 : n === 3 ? 4 : 3;
    for (const item of chunk) {
      sizes[item.id] = { w, h: 1, align: 'left' };
    }
  }
}

/**
 * Construye una vista predefinida BALANCEADA considerando exclusivamente los bloques
 * que el usuario tiene permitidos (evita filas huérfanas y huecos vacíos).
 */
export function makePreset(
  kind: Exclude<LayoutPresetId, 'custom'>,
  allWidgets: readonly DashboardWidgetDef[],
  allowedIds: ReadonlySet<string>,
  density: DashboardDensity = 'comfy',
  mobile: MobileDashboardPrefs = DEFAULT_MOBILE_PREFS,
): DashboardLayout {
  const sizes: Record<string, TileSize> = {};
  for (const w of allWidgets) {
    sizes[w.id] = { w: w.defW, h: 1, align: 'left' };
  }

  const baseOrder =
    kind === 'procesos'
      ? [
          ...allWidgets.filter((w) => w.id === 'act.cola' || w.id === 'ops.tabla'),
          ...allWidgets.filter((w) => w.tier === 1),
          ...allWidgets.filter((w) => w.tier === 2 && w.id !== 'act.cola'),
          ...allWidgets.filter((w) => w.tier === 3),
        ]
      : [
          ...allWidgets.filter((w) => w.tier === 1),
          ...allWidgets.filter((w) => w.tier === 2),
          ...allWidgets.filter((w) => w.tier === 3),
          ...allWidgets.filter((w) => w.tier === 4),
        ];

  const orden = baseOrder.map((w) => w.id);
  let ocultos: string[] = [];

  if (kind === 'accesos') {
    return {
      presetId: 'accesos',
      orden,
      ocultos: allWidgets.map((w) => w.id),
      sizes,
      principalId: '',
      density,
      mobile,
    };
  }

  if (kind === 'procesos') {
    ocultos = allWidgets.filter((w) => w.tier === 3).map((w) => w.id);
  } else if (kind === 'bento') {
    // Mantiene las gráficas principales limpias por defecto; el usuario puede activar extras en "+ Bloques".
    const extras = allWidgets.filter((w) => w.id === 'chart.produccion');
    if (allowedIds.has('chart.inventario') && allowedIds.has('chart.produccion')) {
      ocultos = [];
    } else if (extras.length > 0 && !allowedIds.has('chart.produccion')) {
      ocultos = [];
    }
  }

  const activos = baseOrder.filter((w) => allowedIds.has(w.id) && !ocultos.includes(w.id));
  if (activos.length === 0) {
    const firstAllowed = baseOrder.find((w) => allowedIds.has(w.id));
    if (firstAllowed) {
      ocultos = ocultos.filter((id) => id !== firstAllowed.id);
      activos.push(firstAllowed);
    }
  }

  const principal =
    activos.find((w) => w.canPrincipal) ??
    baseOrder.find((w) => allowedIds.has(w.id) && w.canPrincipal);
  const principalId = principal?.id ?? '';

  if (kind === 'tres') {
    const tabla = activos.filter((w) => w.id === 'ops.tabla');
    const cola = activos.filter((w) => w.id === 'act.cola');
    const resto = activos.filter((w) => w.id !== 'ops.tabla' && w.id !== 'act.cola');
    distribuirFilaExacta(resto, sizes, 3);
    cola.forEach((w) => { sizes[w.id] = { w: 12, h: 1, align: 'left' }; });
    tabla.forEach((w) => { sizes[w.id] = { w: 12, h: 1, align: 'left' }; });
  } else if (kind === 'dos') {
    const tabla = activos.filter((w) => w.id === 'ops.tabla');
    const resto = activos.filter((w) => w.id !== 'ops.tabla');
    distribuirFilaExacta(resto, sizes, 2);
    tabla.forEach((w) => { sizes[w.id] = { w: 12, h: 1, align: 'left' }; });
  } else if (kind === 'procesos') {
    const top = activos.filter((w) => w.id === 'act.cola' || w.id === 'ops.tabla');
    const resto = activos.filter((w) => w.id !== 'act.cola' && w.id !== 'ops.tabla');
    top.forEach((w) => { sizes[w.id] = { w: 12, h: w.id === 'act.cola' ? 2 : 1, align: 'left' }; });
    distribuirFilaExacta(resto, sizes, 3);
  } else {
    // 'bento': jerarquía visual en 4 niveles con crecimiento vertical real 2D
    const kpis = activos.filter((w) => w.tier === 1);
    const accion = activos.filter((w) => w.tier === 2);
    const charts = activos.filter((w) => w.tier === 3);
    const tablas = activos.filter((w) => w.tier === 4);

    if (kpis.length === 1) {
      sizes[kpis[0].id] = { w: 12, h: 1, align: 'left' };
    } else if (kpis.length === 2) {
      sizes[kpis[0].id] = { w: 8, h: 1, align: 'left' };
      sizes[kpis[1].id] = { w: 4, h: 1, align: 'left' };
    } else if (kpis.length === 3) {
      sizes[kpis[0].id] = { w: 6, h: 1, align: 'left' };
      sizes[kpis[1].id] = { w: 3, h: 1, align: 'left' };
      sizes[kpis[2].id] = { w: 3, h: 1, align: 'left' };
    } else if (kpis.length >= 4) {
      sizes[kpis[0].id] = { w: 6, h: 1, align: 'left' };
      sizes[kpis[1].id] = { w: 3, h: 1, align: 'left' };
      sizes[kpis[2].id] = { w: 3, h: 1, align: 'left' };
      distribuirFilaExacta(kpis.slice(3), sizes, 3);
    }

    const cola = accion.find((w) => w.id === 'act.cola');
    const otrosAcc = accion.filter((w) => w.id !== 'act.cola');
    if (cola) {
      if (otrosAcc.length === 0) {
        sizes[cola.id] = { w: 12, h: 1, align: 'left' };
      } else if (otrosAcc.length === 1) {
        sizes[cola.id] = { w: 8, h: 1, align: 'left' };
        sizes[otrosAcc[0].id] = { w: 4, h: 1, align: 'left' };
      } else {
        sizes[cola.id] = { w: 6, h: 2, align: 'left' };
        otrosAcc.slice(0, 2).forEach((w) => { sizes[w.id] = { w: 6, h: 1, align: 'left' }; });
        if (otrosAcc.length > 2) distribuirFilaExacta(otrosAcc.slice(2), sizes, 3);
      }
    } else {
      distribuirFilaExacta(otrosAcc, sizes, 3);
    }

    distribuirFilaExacta(charts, sizes, 2);
    tablas.forEach((w) => { sizes[w.id] = { w: 12, h: 1, align: 'left' }; });
  }

  return { presetId: kind, orden, ocultos, sizes, principalId, density, mobile };
}

/**
 * Ajusta el ancho de columna según el ancho REAL del contenedor `main`
 * (considerando si la barra lateral de 248px está abierta o colapsada).
 */
export function adaptarAnchoContenedor(w: TileWidth, containerWidth: number): TileWidth {
  if (containerWidth <= 0) return w;
  if (containerWidth < 740) return 12;
  if (containerWidth < 1120) {
    // Ej. laptop 1366px con sidebar de 248px abierta: evita tarjetas < 250px
    if (w <= 3) return 6;
    if (w === 4) return 6;
    if (w >= 8 && w < 12) return 12;
  }
  return w;
}

/**
 * Empaquetador 2D real de 12 columnas × N filas con matriz de ocupación.
 * Soporta crecimiento vertical real (1x / 2x / 3x), alineación de bloques
 * solitarios (left / center / right) y detección de huecos interactivos.
 */
export function packGrid2D(
  visibles: readonly DashboardWidgetDef[],
  sizes: Record<string, TileSize>,
  containerWidth = 1400,
): { placed: PlacedTile[]; gaps: GridGap[] } {
  const occ: Array<Array<string | null>> = [];
  const ensureRow = (r: number) => {
    while (occ.length <= r) occ.push(new Array<string | null>(12).fill(null));
  };
  const fits = (r: number, c: number, w: number, h: number): boolean => {
    for (let rr = r; rr < r + h; rr++) {
      ensureRow(rr);
      for (let cc = c; cc < c + w; cc++) {
        if (occ[rr][cc] !== null) return false;
      }
    }
    return true;
  };
  const fill = (r: number, c: number, w: number, h: number, id: string | null) => {
    for (let rr = r; rr < r + h; rr++) {
      ensureRow(rr);
      for (let cc = c; cc < c + w; cc++) occ[rr][cc] = id;
    }
  };

  const placed: PlacedTile[] = [];
  for (const widget of visibles) {
    const size = sizes[widget.id] ?? { w: widget.defW, h: widget.defH, align: 'left' };
    const effectiveW = adaptarAnchoContenedor(size.w, containerWidth);
    const h = containerWidth > 0 && containerWidth < 740 ? 1 : size.h;
    let row = 0;
    let col = 0;
    let found = false;
    while (!found) {
      for (let c = 0; c <= 12 - effectiveW; c++) {
        if (fits(row, c, effectiveW, h)) {
          col = c;
          found = true;
          break;
        }
      }
      if (!found) row++;
    }
    fill(row, col, effectiveW, h, widget.id);
    placed.push({ widget, size, effectiveW, row, col, canAlign: false });
  }

  for (const p of placed) {
    if (p.effectiveW >= 12) continue;
    let solo = true;
    const h = containerWidth > 0 && containerWidth < 740 ? 1 : p.size.h;
    for (let rr = p.row; rr < p.row + h; rr++) {
      if (occ[rr].some((id) => id !== null && id !== p.widget.id)) {
        solo = false;
        break;
      }
    }
    p.canAlign = solo;
    if (solo && p.size.align !== 'left') {
      fill(p.row, p.col, p.effectiveW, h, null);
      const spare = 12 - p.effectiveW;
      p.col = p.size.align === 'center' ? Math.floor(spare / 2) : spare;
      fill(p.row, p.col, p.effectiveW, h, p.widget.id);
    }
  }

  const gaps: GridGap[] = [];
  for (let r = 0; r < occ.length; r++) {
    ensureRow(r);
    let c = 0;
    while (c < 12) {
      if (occ[r][c] === null) {
        const start = c;
        while (c < 12 && occ[r][c] === null) c++;
        gaps.push({
          row: r,
          col: start,
          span: c - start,
          leftId: start > 0 ? occ[r][start - 1] : null,
          aboveId: r > 0 ? occ[r - 1][start] : null,
        });
      } else {
        c++;
      }
    }
  }

  return { placed, gaps };
}
