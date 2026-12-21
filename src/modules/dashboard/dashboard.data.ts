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
import { resumenPendientesPorPagar, contarCreditosPendientes } from '@/modules/pedidos/pedidos.repository';
import { listCuentasPorPagar } from '@/modules/tesoreria/cuentasPorPagar.repository';
import { listCuentasPorCobrar } from '@/modules/tesoreria/cuentasPorCobrar.repository';
import { countRenglonesPorPagar } from '@/modules/rrhh/nomina.repository';
import { contarRetencionesPendientes } from '@/modules/retenciones/retenciones.repository';
import { crearRepoSupabase, diasRestantes } from '@/modules/administracion/admin.repository';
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
    porPagar: number;
    creditos: number;
    porCobrar: number;
    nominaPend: number;
    usdBcv: number | null;
    eurBcv: number | null;
    usdtVes: number | null;
    usdtBuy: number | null;
    usdtSell: number | null;
    fechaValor: string | null;
  };
  retenciones?: {
    porRetener: number;
    emitidasMes: number;
    sinDeclarar: number;
    totalRegistradas: number;
    recientes: Array<{ id: string; comprobante: string; tipo: string; proveedor: string; estado: string }>;
  };
  combustible?: {
    totalLitros: number;
    tanquesCount: number;
    bajos: number;
    tanques: Array<{ id: string; nombre: string; saldoLitros: number; capacidadLitros: number }>;
  };
  administracion?: {
    activos: number;
    pendientesPago: number;
    docsVencidos: number;
    docsPorVencer: number;
  };
  acopio?: {
    abiertas: number;
    gastosPorAceptar: number;
  };
  recepciones?: {
    totalMes: number;
    pesoMesKg: number;
    recientes: Array<{ id: string; procedencia: string; fecha: string; pesoKg: number }>;
  };
  produccion?: {
    activos: number;
    total: number;
  };
  maquinaria?: {
    total: number;
    operativas: number;
    enTaller: number;
  };
  delivery?: {
    activos: number;
    enRuta: number;
    pendientes: number;
  };
  cocina?: {
    platosHoy: number;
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
    const estadosEnGestion = ['revision_almacen', 'pendiente', 'aprobada', 'oc_creada', 'confirmada_metodo', 'oc_aprobada', 'por_recibir'];
    run('compras', async () => {
      const [pendRes, aprobRes, recRes] = await Promise.all([
        supabase
          .from('ordenes')
          .select('id', { count: 'exact', head: true })
          .in('estado', estadosEnGestion),
        supabase
          .from('ordenes')
          .select('id', { count: 'exact', head: true })
          .eq('estado', 'oc_creada'),
        supabase
          .from('ordenes')
          .select('id, codigo, oc_codigo, estado, solicitante, proveedor:proveedores(razon_social)')
          .in('estado', estadosEnGestion)
          .order('created_at', { ascending: false })
          .limit(6),
      ]);
      if (pendRes.error) throw pendRes.error;
      if (aprobRes.error) throw aprobRes.error;
      if (recRes.error) throw recRes.error;
      snapshot.compras = {
        pendientes: pendRes.count ?? 0,
        porAprobar: aprobRes.count ?? 0,
        recientes: ((recRes.data ?? []) as Array<{
          id: string;
          codigo?: string | null;
          oc_codigo?: string | null;
          estado?: string | null;
          solicitante?: string | null;
          proveedor?: { razon_social?: string | null } | Array<{ razon_social?: string | null }> | null;
        }>).map((r) => {
          const provObj = Array.isArray(r.proveedor) ? r.proveedor[0] : r.proveedor;
          return {
            id: r.id,
            codigo: r.oc_codigo || r.codigo || '—',
            proveedor: provObj?.razon_social || r.solicitante || 'Sin proveedor',
            estado: r.estado ?? 'pendiente',
          };
        }),
      };
    });
  }

  if (can('solicitud_pedido', 'lectura')) {
    run('solicitud_pedido', async () => {
      const [cntRes, recRes] = await Promise.all([
        supabase.from('ordenes').select('id', { count: 'exact', head: true }).in('estado', ['revision_almacen', 'pendiente', 'aprobada']),
        supabase.from('ordenes').select('id, codigo, estado').order('created_at', { ascending: false }).limit(6),
      ]);
      if (cntRes.error) throw cntRes.error;
      if (recRes.error) throw recRes.error;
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
      const [hoy, bin, pend, credOc, cxp, cxc, nomina] = await Promise.all([
        getTasaHoy().catch(() => null),
        getBinance3().catch(() => null),
        resumenPendientesPorPagar().catch(() => ({ porPagar: 0, credito: 0 })),
        contarCreditosPendientes().catch(() => 0),
        listCuentasPorPagar(true).catch(() => []),
        listCuentasPorCobrar(true).catch(() => []),
        countRenglonesPorPagar().catch(() => 0),
      ]);
      snapshot.tesoreria = {
        porPagar: pend.porPagar ?? 0,
        creditos: (credOc ?? 0) + cxp.length,
        porCobrar: cxc.length,
        nominaPend: nomina ?? 0,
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
      const inicioMes = new Date();
      inicioMes.setDate(1);
      inicioMes.setHours(0, 0, 0, 0);
      const [porRet, cntRes, mesRes, decRes, recRes] = await Promise.all([
        contarRetencionesPendientes().catch(() => 0),
        supabase.from('retenciones').select('id', { count: 'exact', head: true }).neq('estado', 'anulada'),
        supabase.from('retenciones').select('id', { count: 'exact', head: true }).neq('estado', 'anulada').gte('created_at', inicioMes.toISOString()),
        supabase.from('retenciones').select('id', { count: 'exact', head: true }).neq('estado', 'anulada').is('declarada_at', null),
        supabase.from('retenciones').select('*').order('created_at', { ascending: false }).limit(8),
      ]);
      if (cntRes.error) throw cntRes.error;
      if (recRes.error) throw recRes.error;
      snapshot.retenciones = {
        porRetener: porRet,
        emitidasMes: mesRes.error ? 0 : (mesRes.count ?? 0),
        sinDeclarar: decRes.error ? 0 : (decRes.count ?? 0),
        totalRegistradas: cntRes.count ?? 0,
        recientes: ((recRes.data ?? []) as Array<Record<string, unknown>>).map((r) => ({
          id: String(r.id ?? ''),
          comprobante: String(r.comprobante_nro ?? 'En cola'),
          tipo: String(r.tipo ?? '—').toUpperCase(),
          proveedor: String(r.proveedor_nombre ?? r.contraparte_nombre ?? '—'),
          estado: String(r.estado ?? 'registrada'),
        })),
      };
    });
  }

  if (can('combustible', 'lectura')) {
    run('combustible', async () => {
      const { data, error } = await supabase
        .from('combustible_tanques')
        .select('id, nombre, litros, capacidad_litros, estado')
        .order('nombre', { ascending: true });
      if (error) throw error;
      const rows = ((data ?? []) as Array<{ id?: string; nombre?: string | null; litros?: number | null; capacidad_litros?: number | null; estado?: string | null }>)
        .filter((t) => (t.estado ?? 'activo') !== 'inactivo');
      const tanques = rows.map((t, i) => ({
        id: String(t.id ?? `tk-${i}`),
        nombre: String(t.nombre ?? `Tanque ${i + 1}`),
        saldoLitros: Number(t.litros) || 0,
        capacidadLitros: Number(t.capacidad_litros) || 0,
      }));
      const totalLitros = tanques.reduce((s, t) => s + t.saldoLitros, 0);
      const bajos = tanques.filter((t) => t.capacidadLitros > 0 && t.saldoLitros / t.capacidadLitros < 0.2).length;
      snapshot.combustible = { totalLitros, tanquesCount: tanques.length, bajos, tanques };
    });
  }

  if (can('administracion', 'lectura')) {
    run('administracion', async () => {
      const repo = crearRepoSupabase();
      const [totRes, pendRes, docs] = await Promise.all([
        supabase.from('servicios_directos').select('id', { count: 'exact', head: true }),
        supabase.from('servicios_directos').select('id', { count: 'exact', head: true }).is('pagada_at', null),
        repo.listDocumentos().catch(() => []),
      ]);
      if (totRes.error) throw totRes.error;
      let docsVencidos = 0;
      let docsPorVencer = 0;
      for (const d of docs) {
        if (d.statusVencimiento === 'no_vence') continue;
        const dr = diasRestantes(d.fechaVencimiento);
        if (dr == null) continue;
        if (dr < 0 || d.statusVencimiento === 'vencido') docsVencidos += 1;
        else if (dr <= 30 || d.statusVencimiento === 'por_vencer') docsPorVencer += 1;
      }
      snapshot.administracion = {
        activos: totRes.count ?? 0,
        pendientesPago: pendRes.count ?? 0,
        docsVencidos,
        docsPorVencer,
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
      const [mesRes, recRes] = await Promise.all([
        supabase.from('recepciones').select('peso_kg').gte('fecha', inicioYmd),
        supabase.from('recepciones').select('id, procedencia, fecha, peso_kg').order('fecha', { ascending: false }).limit(6),
      ]);
      if (mesRes.error) throw mesRes.error;
      const mesRows = (mesRes.data ?? []) as Array<{ peso_kg?: number | null }>;
      const pesoMesKg = mesRows.reduce((s, r) => s + (Number(r.peso_kg) || 0), 0);
      snapshot.recepciones = {
        totalMes: mesRows.length,
        pesoMesKg,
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
        supabase.from('produccion').select('id', { count: 'exact', head: true }).eq('estado', 'produccion'),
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
      const { data, error } = await supabase.from('maquinaria_equipos').select('id, status');
      if (error) throw error;
      const rows = (data ?? []) as Array<{ status?: string | null }>;
      const enTaller = rows.filter((r) => /taller|mantenimiento|inoperativ/i.test(String(r.status ?? ''))).length;
      snapshot.maquinaria = { total: rows.length, operativas: rows.length - enTaller, enTaller };
    });
  }

  if (can('delivery', 'lectura')) {
    run('delivery', async () => {
      const { data, error } = await supabase
        .from('delivery_pedidos')
        .select('id, estado')
        .not('estado', 'in', '("entregado","cancelado")');
      if (error) throw error;
      const rows = (data ?? []) as Array<{ estado?: string | null }>;
      const enRuta = rows.filter((r) => r.estado === 'en_ruta').length;
      snapshot.delivery = { activos: rows.length, enRuta, pendientes: rows.length - enRuta };
    });
  }

  if (can('cocina', 'lectura')) {
    run('cocina', async () => {
      const hoy = new Date();
      hoy.setHours(0, 0, 0, 0);
      const { data, error } = await supabase
        .from('cocina_comidas')
        .select('id, platos')
        .gte('at', hoy.toISOString());
      if (error) throw error;
      const rows = (data ?? []) as Array<{ platos?: number | null }>;
      const platosHoy = rows.reduce((s, r) => s + (Number(r.platos) || 0), 0);
      snapshot.cocina = { platosHoy, movimientosHoy: rows.length };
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
    retenciones: ['retenciones'],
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
