/* ============================================================
   Cargador de datos del Dashboard por permiso efectivo
   · NUNCA consulta tablas de módulos sin permiso de lectura.
   · Cada módulo se consulta aislado (Promise.allSettled): si uno
     falla (red / RLS), solo ese bloque muestra error + reintento.
   · Los montos monetarios sensibles (valorInventario) solo se
     calculan/exponen cuando el usuario tiene nivel 'full'.
   ============================================================ */
import { supabase } from '@/shared/lib/supabase';
import type { ModuleKey } from '@/modules/usuarios/permisos.repository';
import { getTasaHoy, getBinance3 } from '@/modules/tesoreria/tasas.repository';
import {
  calcularValorInventario,
  detectarCriticos,
  getMovimientosRecientes,
  getProductosActivos,
  type MovimientoConProducto,
} from './dashboard.repository';
import type { DashboardLayout, PermTier, TileSize } from './dashboard.types';
import { sanitizeLayout, type CanFn, nivelEfectivo } from './bentoEngine';
import { DASHBOARD_WIDGETS } from './dashboard.widgets';
import type { Producto } from '@/shared/lib/types';

export interface ModuloErrorMap {
  [key: string]: string | undefined;
}

export interface DashboardSnapshot {
  inventario?: {
    totalActivos: number;
    criticos: Producto[];
    valorInventario: number | null; // null cuando nivel < full
    movimientos: MovimientoConProducto[];
  };
  compras?: {
    pendientes: number;
    porAprobar: number;
    recientes: Array<{ id: string; codigo: string; proveedor: string; estado: string }>;
  };
  solicitud_pedido?: {
    enCurso: number;
    recientes: Array<{ id: string; codigo: string; estado: string }>;
  };
  tesoreria?: {
    usdBcv: number | null;
    eurBcv: number | null;
    usdtVes: number | null;
    usdtBuy: number | null;
    usdtSell: number | null;
    fechaValor: string | null;
  };
  retenciones?: {
    totalRegistradas: number;
    recientes: Array<{ id: string; comprobante: string; tipo: string; proveedor: string; estado: string }>;
  };
  combustible?: {
    totalLitros: number;
    tanquesCount: number;
    bajos: number;
  };
  administracion?: {
    activos: number;
    pendientesPago: number;
  };
  acopio?: {
    abiertas: number;
    gastosPorAceptar: number;
  };
  recepciones?: {
    totalMes: number;
    recientes: Array<{ id: string; procedencia: string; fecha: string; pesoKg: number }>;
  };
  produccion?: {
    activos: number;
    total: number;
  };
  maquinaria?: {
    total: number;
    enTaller: number;
  };
  delivery?: {
    activos: number;
  };
  cocina?: {
    movimientosHoy: number;
  };
  errors: ModuloErrorMap;
}

function errMsg(reason: unknown): string {
  if (reason && typeof reason === 'object' && 'message' in reason) {
    const m = String((reason as { message: unknown }).message);
    if (/permission denied|row-level security|42501/i.test(m)) {
      return 'Sin autorización para leer este módulo en la base de datos.';
    }
    if (/failed to fetch|network|timeout/i.test(m)) {
      return 'Sin conexión al consultar este bloque. Intenta de nuevo.';
    }
    return m;
  }
  return 'No se pudo cargar este bloque.';
}

export async function loadDashboardByPermissions(can: CanFn): Promise<DashboardSnapshot> {
  const snapshot: DashboardSnapshot = { errors: {} };
  const tasks: Array<Promise<void>> = [];

  const run = (key: string, fn: () => Promise<void>) => {
    tasks.push(
      fn().catch((e: unknown) => {
        snapshot.errors[key] = errMsg(e);
      }),
    );
  };

  if (can('inventario', 'lectura')) {
    const isFull = nivelEfectivo(can, 'inventario') === 'full';
    run('inventario', async () => {
      const [productos, movimientos] = await Promise.all([
        getProductosActivos(),
        getMovimientosRecientes(6),
      ]);
      const criticos = detectarCriticos(productos);
      snapshot.inventario = {
        totalActivos: productos.length,
        criticos,
        valorInventario: isFull ? calcularValorInventario(productos) : null,
        movimientos,
      };
    });
  }

  if (can('pedidos', 'lectura')) {
    run('compras', async () => {
      const [pendRes, aprobRes, recRes] = await Promise.all([
        supabase.from('ordenes').select('id', { count: 'exact', head: true }).in('estado', ['pendiente', 'cotizando', 'en_revision']),
        supabase.from('ordenes').select('id', { count: 'exact', head: true }).in('estado', ['oc_pendiente', 'por_aprobar']),
        supabase.from('ordenes').select('id, codigo, estado, proveedor_nombre').order('created_at', { ascending: false }).limit(5),
      ]);
      if (pendRes.error) throw pendRes.error;
      snapshot.compras = {
        pendientes: pendRes.count ?? 0,
        porAprobar: aprobRes.count ?? 0,
        recientes: ((recRes.data ?? []) as Array<{ id: string; codigo?: string | null; estado?: string | null; proveedor_nombre?: string | null }>).map((r) => ({
          id: r.id,
          codigo: r.codigo ?? '—',
          proveedor: r.proveedor_nombre ?? 'Sin proveedor',
          estado: r.estado ?? 'pendiente',
        })),
      };
    });
  }

  if (can('solicitud_pedido', 'lectura')) {
    run('solicitud_pedido', async () => {
      const [cntRes, recRes] = await Promise.all([
        supabase.from('ordenes').select('id', { count: 'exact', head: true }).in('estado', ['pendiente', 'en_revision_almacen', 'aprobada']),
        supabase.from('ordenes').select('id, codigo, estado').order('created_at', { ascending: false }).limit(4),
      ]);
      if (cntRes.error) throw cntRes.error;
      snapshot.solicitud_pedido = {
        enCurso: cntRes.count ?? 0,
        recientes: ((recRes.data ?? []) as Array<{ id: string; codigo?: string | null; estado?: string | null }>).map((r) => ({
          id: r.id,
          codigo: r.codigo ?? '—',
          estado: r.estado ?? 'pendiente',
        })),
      };
    });
  }

  if (can('tesoreria', 'lectura')) {
    run('tesoreria', async () => {
      const [hoy, bin] = await Promise.all([
        getTasaHoy().catch(() => null),
        getBinance3().catch(() => null),
      ]);
      snapshot.tesoreria = {
        usdBcv: hoy?.usd ?? null,
        eurBcv: hoy?.eur ?? null,
        usdtVes: bin?.promedio ?? null,
        usdtBuy: bin?.buy ?? null,
        usdtSell: bin?.sell ?? null,
        fechaValor: hoy?.fechaValor ?? hoy?.fecha ?? null,
      };
    });
  }

  if (can('retenciones', 'lectura')) {
    run('retenciones', async () => {
      const [cntRes, recRes] = await Promise.all([
        supabase.from('retencion_documentos').select('id', { count: 'exact', head: true }),
        supabase
          .from('retencion_documentos')
          .select('id, comprobante_nro, tipo, proveedor_nombre, estado')
          .order('created_at', { ascending: false })
          .limit(8),
      ]);
      if (cntRes.error) throw cntRes.error;
      snapshot.retenciones = {
        totalRegistradas: cntRes.count ?? 0,
        recientes: ((recRes.data ?? []) as Array<{ id: string; comprobante_nro?: string | null; tipo?: string | null; proveedor_nombre?: string | null; estado?: string | null }>).map((r) => ({
          id: r.id,
          comprobante: r.comprobante_nro ?? 'En cola',
          tipo: r.tipo ?? '—',
          proveedor: r.proveedor_nombre ?? '—',
          estado: r.estado ?? 'registrada',
        })),
      };
    });
  }

  if (can('combustible', 'lectura')) {
    run('combustible', async () => {
      const { data, error } = await supabase.from('combustible_tanques').select('id, saldo_litros, capacidad_litros, activo');
      if (error) throw error;
      const rows = ((data ?? []) as Array<{ saldo_litros?: number | null; capacidad_litros?: number | null; activo?: boolean | null }>)
        .filter((t) => t.activo !== false);
      const totalLitros = rows.reduce((s, t) => s + (Number(t.saldo_litros) || 0), 0);
      const bajos = rows.filter((t) => {
        const cap = Number(t.capacidad_litros) || 0;
        const sal = Number(t.saldo_litros) || 0;
        return cap > 0 && sal / cap < 0.2;
      }).length;
      snapshot.combustible = { totalLitros, tanquesCount: rows.length, bajos };
    });
  }

  if (can('administracion', 'lectura')) {
    run('administracion', async () => {
      const [totRes, pendRes] = await Promise.all([
        supabase.from('servicios_directos').select('id', { count: 'exact', head: true }),
        supabase.from('servicios_directos').select('id', { count: 'exact', head: true }).is('pagada_at', null),
      ]);
      if (totRes.error) throw totRes.error;
      snapshot.administracion = {
        activos: totRes.count ?? 0,
        pendientesPago: pendRes.count ?? 0,
      };
    });
  }

  if (can('acopio', 'lectura')) {
    run('acopio', async () => {
      const abRes = await supabase
        .from('acopio_recepciones')
        .select('id', { count: 'exact', head: true })
        .eq('estado', 'abierta');
      if (abRes.error) throw abRes.error;
      snapshot.acopio = {
        abiertas: abRes.count ?? 0,
        gastosPorAceptar: 0,
      };
    });
  }

  if (can('recepciones', 'lectura')) {
    run('recepciones', async () => {
      const inicioMes = new Date();
      inicioMes.setDate(1);
      const inicioYmd = inicioMes.toISOString().slice(0, 10);
      const [cntRes, recRes] = await Promise.all([
        supabase.from('recepciones').select('id', { count: 'exact', head: true }).gte('fecha', inicioYmd),
        supabase.from('recepciones').select('id, procedencia, fecha, peso_kg').order('fecha', { ascending: false }).limit(6),
      ]);
      if (cntRes.error) throw cntRes.error;
      snapshot.recepciones = {
        totalMes: cntRes.count ?? 0,
        recientes: ((recRes.data ?? []) as Array<{ id: string; procedencia?: string | null; fecha?: string | null; peso_kg?: number | null }>).map((r) => ({
          id: r.id,
          procedencia: r.procedencia ?? 'Sin procedencia',
          fecha: r.fecha ?? '',
          pesoKg: Number(r.peso_kg) || 0,
        })),
      };
    });
  }

  if (can('produccion', 'lectura')) {
    run('produccion', async () => {
      const [totRes, actRes] = await Promise.all([
        supabase.from('produccion').select('id', { count: 'exact', head: true }),
        supabase.from('produccion').select('id', { count: 'exact', head: true }).in('estado', ['abierta', 'en_proceso', 'activa']),
      ]);
      if (totRes.error) throw totRes.error;
      snapshot.produccion = {
        total: totRes.count ?? 0,
        activos: actRes.error ? 0 : (actRes.count ?? 0),
      };
    });
  }

  if (can('maquinaria', 'lectura')) {
    run('maquinaria', async () => {
      const { data, error } = await supabase.from('maquinaria_equipos').select('id, estado');
      if (error) throw error;
      const rows = (data ?? []) as Array<{ estado?: string | null }>;
      const enTaller = rows.filter((r) => /taller|mantenimiento|inoperativ/i.test(String(r.estado ?? ''))).length;
      snapshot.maquinaria = { total: rows.length, enTaller };
    });
  }

  if (can('delivery', 'lectura')) {
    run('delivery', async () => {
      const { count, error } = await supabase
        .from('delivery_pedidos')
        .select('id', { count: 'exact', head: true })
        .not('estado', 'in', '("entregado","cancelado")');
      if (error) throw error;
      snapshot.delivery = { activos: count ?? 0 };
    });
  }

  if (can('cocina', 'lectura')) {
    run('cocina', async () => {
      const hoy = new Date();
      hoy.setHours(0, 0, 0, 0);
      const { count, error } = await supabase
        .from('cocina_comidas')
        .select('id', { count: 'exact', head: true })
        .gte('at', hoy.toISOString());
      if (error) throw error;
      snapshot.cocina = { movimientosHoy: count ?? 0 };
    });
  }

  await Promise.allSettled(tasks);
  return snapshot;
}

/** Tablas de Supabase a escuchar en realtime, limitadas a los módulos permitidos. */
export function tablasRealtimePermitidas(can: CanFn): string[] {
  const set = new Set<string>();
  const map: Partial<Record<ModuleKey, string[]>> = {
    inventario: ['productos', 'movimientos', 'existencias'],
    pedidos: ['ordenes'],
    solicitud_pedido: ['ordenes'],
    produccion: ['produccion'],
    tesoreria: ['tasa_cambio', 'tasa_snapshot'],
    retenciones: ['retencion_documentos'],
    combustible: ['combustible_tanques'],
    administracion: ['servicios_directos'],
    acopio: ['acopio_recepciones'],
    recepciones: ['recepciones'],
    maquinaria: ['maquinaria_equipos'],
    delivery: ['delivery_pedidos'],
    cocina: ['cocina_comidas'],
  };
  for (const [mod, tables] of Object.entries(map) as Array<[ModuleKey, string[]]>) {
    if (can(mod, 'lectura')) tables.forEach((t) => set.add(t));
  }
  return Array.from(set);
}

/** Persistencia local del layout por usuario (validada contra el registro actual). */
function storageKey(userId: string | null | undefined): string {
  return `mgg.dashboard.layout.v1.${userId || 'anon'}`;
}

export function cargarLayoutUsuario(
  userId: string | null | undefined,
  fallback: DashboardLayout,
): DashboardLayout {
  try {
    const raw = localStorage.getItem(storageKey(userId));
    if (!raw) return fallback;
    return sanitizeLayout(JSON.parse(raw), DASHBOARD_WIDGETS, fallback);
  } catch {
    return fallback;
  }
}

export function guardarLayoutUsuario(
  userId: string | null | undefined,
  layout: DashboardLayout,
): void {
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(layout));
  } catch {
    /* cuota llena o modo privado */
  }
}

export function getTierColor(tier: PermTier): string {
  if (tier === 'full') return 'var(--success)';
  if (tier === 'escritura') return 'var(--warning)';
  if (tier === 'lectura') return 'var(--info)';
  return 'var(--text-dim)';
}

export type { TileSize };
