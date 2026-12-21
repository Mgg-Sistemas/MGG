/* ============================================================
   Contrato portable del Dashboard Modular (Task-Oriented Bento)
   Replicable entre Golden Touch, MGG y sistemas hermanos:
   el motor NO conoce nombres de roles; solo niveles efectivos.
   ============================================================ */
import type { ModuleKey } from '@/modules/usuarios/permisos.repository';

export type PermTier = 'none' | 'lectura' | 'escritura' | 'full';

export type TileWidth = 3 | 4 | 6 | 8 | 9 | 12;
export type TileHeight = 1 | 2 | 3;
export type TileAlign = 'left' | 'center' | 'right';
export type DashboardDensity = 'comfy' | 'compact';
export type LayoutPresetId = 'bento' | 'tres' | 'dos' | 'procesos' | 'accesos' | 'custom';

export const VALID_WIDTHS: readonly TileWidth[] = [3, 4, 6, 8, 9, 12];
export const VALID_HEIGHTS: readonly TileHeight[] = [1, 2, 3];
export const VALID_ALIGNS: readonly TileAlign[] = ['left', 'center', 'right'];

export const TIER_RANK: Record<PermTier, number> = {
  none: 0,
  lectura: 1,
  escritura: 2,
  full: 3,
};

export const TIER_LABEL: Record<PermTier, string> = {
  none: 'Sin acceso',
  lectura: 'Solo consulta',
  escritura: 'Puede registrar',
  full: 'Acceso total',
};

export const TIER_SHORT: Record<PermTier, string> = {
  none: '—',
  lectura: 'Consulta',
  escritura: 'Registrar',
  full: 'Total',
};

export interface TileSize {
  w: TileWidth;
  h: TileHeight;
  align: TileAlign;
}

export interface MobileDashboardPrefs {
  /** Cantidad máxima de indicadores en Inicio (0 = todos). Prioriza pares (2, 4, 6). */
  maxKpis: 2 | 4 | 6 | 0;
  kpiLayout: 'grid2' | 'list';
  showHero: boolean;
  showTasks: boolean;
  showRecords: boolean;
}

export const DEFAULT_MOBILE_PREFS: MobileDashboardPrefs = {
  maxKpis: 4,
  kpiLayout: 'grid2',
  showHero: true,
  showTasks: true,
  showRecords: true,
};

export interface DashboardLayout {
  presetId: LayoutPresetId;
  orden: string[];
  ocultos: string[];
  sizes: Record<string, TileSize>;
  principalId: string;
  density: DashboardDensity;
  mobile: MobileDashboardPrefs;
  /** IDs de tanques seleccionados para la tarjeta de Combustible (omitido = defecto tanques 1 y 3). */
  combustibleTanquesIds?: string[];
}

export type WidgetModuloRef = ModuleKey | 'ANY_TASK' | 'ANY_OPS';

export interface DashboardWidgetDef {
  id: string;
  modulo: WidgetModuloRef;
  labelModulo: string;
  icon: string;
  /** Color semántico propio del módulo (evita que todas las tarjetas se vean iguales). */
  accent: string;
  tier: 1 | 2 | 3 | 4;
  kicker: string;
  titulo: string;
  descripcion: string;
  minNivel: Exclude<PermTier, 'none'>;
  canPrincipal: boolean;
  defW: TileWidth;
  defH: TileHeight;
  ruta: string;
  accionLabel?: string;
  accionRuta?: string;
}

export interface ModuloQuickMeta {
  key: ModuleKey;
  label: string;
  icon: string;
  accent: string;
  ruta: string;
  accionLabel: string;
  accionRuta?: string;
}

export interface PlacedTile {
  widget: DashboardWidgetDef;
  size: TileSize;
  /** Ancho efectivo tras adaptación por ancho real de contenedor (sidebar abierta/cerrada). */
  effectiveW: TileWidth;
  row: number;
  col: number;
  canAlign: boolean;
}

export interface GridGap {
  row: number;
  col: number;
  span: number;
  leftId: string | null;
  aboveId: string | null;
}
