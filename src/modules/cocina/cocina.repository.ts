/* ============================================================
   MGG · Control de Alimentación (Cocina)
   Registra el consumo de VÍVERES por comida (desayuno/almuerzo/cena).
   Cada movimiento toma los precios del inventario, descuenta el stock
   de los víveres consumidos (salida en el kardex) y guarda el detalle.
   ============================================================ */
import { supabase } from '@/shared/lib/supabase';
import { PARAMETROS_EOQ_DEFECTO, type ParametrosEoq } from './distribucionEoq';
import type { CocinaComida, ItemCocina, TipoComida, Producto, Existencia, Cocina, Almacen, TipoCocina } from '@/shared/lib/types';
import { listProductos } from '@/modules/inventario/inventario.repository';
import { listExistencias, listAlmacenes } from '@/modules/inventario/almacenes.repository';
import { registrarMovimiento } from '@/modules/inventario/movimientos.repository';
import { MODULO_ADJUNTO_COMIDA, eliminarFotosDe } from '@/modules/combustible/adjuntosCombustible.repository';
import { todasLasFilas } from '@/shared/lib/todasLasFilas';
import { movimientoDeViveres, type FichaViver, type FilaViver, type MovimientoViver } from './movimientoViveres';
import { precioDelCentro } from './precioViver';
import {
  devolucionesDe, devueltoPorProducto, excesosDeConsumo, mensajeExcesos, netoDeComida,
  type Devolucion, type MovimientoEfectivo, type ViverParaConsumo,
} from './stockConsumo';
import { hoyISO, num } from '@/shared/lib/format';
import { bustCache } from '@/shared/lib/queryCache';

const TABLE = 'cocina_comidas';
/** Categoría del inventario que surte la cocina. */
export const CATEGORIA_VIVERES = 'VIVERES';
// La lista de categorías vive en `categoriasCocina.ts` (la comparte Salidas);
// acá se re-exporta para no mover a quien ya la importaba de este archivo.
import { asegurarCategoriasCocina, esCategoriaCocina } from './categoriasCocina';
import { cicloCerradoDe, fechaComidaEnCiclo, inicioExactoDe, notaConFechaOriginal } from './mercadoComparar';
export { CATEGORIAS_COCINA, esCategoriaCocina } from './categoriasCocina';

/* ───────── Cocinas (cada una vinculada a un almacén/subalmacén) ───────── */

/** Una cocina con el nombre de su almacén vinculado y un resumen de su stock de víveres. */
export interface CocinaConInfo {
  cocina: Cocina;
  almacenNombre: string | null;   // nombre actual del almacén vinculado
  sede: string | null;            // sede (centro) de ese almacén
  viveres: number;                // nº de víveres con stock en el centro
  valorStock: number;             // Σ stock × precio de esos víveres
  /**
   * El ciclo abierto, si hay uno. Es lo primero que se quiere saber de una
   * cocina y hasta ahora había que entrar para averiguarlo.
   */
  mercado: { numero: number; dia: number } | null;
}

/** Lista las cocinas activas con su almacén vinculado y un resumen de stock. */
export async function listCocinas(): Promise<CocinaConInfo[]> {
  const [{ data, error }, almacenes, viveres, abiertos] = await Promise.all([
    supabase.from('cocinas').select('*').eq('activa', true).order('nombre', { ascending: true }),
    listAlmacenes(),
    listViveresConStock(),
    // Una sola consulta para todas las cocinas, en vez de una por tarjeta.
    supabase.from('mercados_cocina')
      .select('cocina_id, numero, fecha_inicio')
      .eq('estado', 'abierto'),
  ]);
  if (error) throw error;
  const almById = new Map(almacenes.map((a) => [a.id, a] as const));
  // Hoy en Venezuela (no UTC), igual que el panel del mercado.
  const hoy = new Date(`${hoyISO()}T00:00:00`);
  // Sin plazo (cierre manual desde el 27/10/2026): solo «día N desde el inicio».
  const mercadoPorCocina = new Map<string, { numero: number; dia: number }>();
  for (const raw of (abiertos.data ?? []) as Array<{ cocina_id: string; numero: number; fecha_inicio: string }>) {
    const ini = new Date(`${raw.fecha_inicio}T00:00:00`);
    const dia = Math.max(1, Math.floor((hoy.getTime() - ini.getTime()) / 86400000) + 1);
    mercadoPorCocina.set(raw.cocina_id, { numero: raw.numero, dia });
  }
  return (data ?? []).map((row) => {
    const c = row as Cocina;
    const alm = c.almacen_id ? almById.get(c.almacen_id) ?? null : null;
    const nombre = alm?.nombre ?? null;
    // Lo que tiene el CENTRO (todos los almacenes de su sede), igual que el mercado.
    // Con solo el almacén vinculado, el resguardo de Matanzas decía 0 víveres
    // teniendo 56 en «General» (30-09-2026).
    const sede = alm?.sede ?? null;
    const delCentro = new Set(sede ? almacenes.filter((a) => (a.sede ?? null) === sede).map((a) => a.nombre) : nombre ? [nombre] : []);
    const delAlmacen = viveres.filter((v) => delCentro.has(v.almacen));
    return {
      cocina: c,
      almacenNombre: nombre,
      sede,
      viveres: new Set(delAlmacen.map((v) => v.producto_id)).size,
      valorStock: Math.round(delAlmacen.reduce((a, v) => a + v.stock * v.precio, 0) * 100) / 100,
      mercado: mercadoPorCocina.get(c.id) ?? null,
    };
  });
}

/**
 * Las cocinas para la vista de teléfono: solo las que SIRVEN comida (el resguardo
 * no) con el nombre de su almacén. Liviana a propósito: sin el resumen de stock
 * de `listCocinas`, que en el teléfono con mala señal era esperar de más.
 */
export async function listCocinasQueSirven(): Promise<{ cocina: Cocina; almacenNombre: string | null }[]> {
  const [{ data, error }, almacenes] = await Promise.all([
    supabase.from('cocinas').select('*').eq('activa', true).order('nombre', { ascending: true }),
    listAlmacenes(),
  ]);
  if (error) throw error;
  const almById = new Map(almacenes.map((a) => [a.id, a] as const));
  return ((data ?? []) as Cocina[])
    .map((c) => ({ cocina: c, almacenNombre: c.almacen_id ? almById.get(c.almacen_id)?.nombre ?? null : null }));
}

export async function crearCocina(input: { nombre: string; almacenId: string | null; tipo?: TipoCocina; actor?: string | null }): Promise<Cocina> {
  const nombre = input.nombre.trim();
  if (!nombre) throw new Error(input.tipo === 'resguardo' ? 'Indicá el nombre del resguardo.' : 'Indicá el nombre de la cocina.');
  const { data, error } = await supabase.from('cocinas')
    .insert({ nombre, almacen_id: input.almacenId, tipo: input.tipo ?? 'cocina', created_by: input.actor ?? null })
    .select('*').single();
  if (error) throw error;
  return data as Cocina;
}

export async function actualizarCocina(id: string, patch: { nombre?: string; almacenId?: string | null; tipo?: TipoCocina }): Promise<void> {
  const payload: Record<string, unknown> = {};
  if (patch.nombre !== undefined) { const n = patch.nombre.trim(); if (!n) throw new Error('El nombre no puede quedar vacío.'); payload.nombre = n; }
  if (patch.almacenId !== undefined) payload.almacen_id = patch.almacenId;
  if (patch.tipo !== undefined) payload.tipo = patch.tipo;
  const { error } = await supabase.from('cocinas').update(payload).eq('id', id);
  if (error) throw error;
}

/* ───────── Parámetros del control de distribución (EOQ) ─────────
   S (costo de emitir una orden), H (costo de almacenar una unidad al año) y L
   (días de entrega) son de la COCINA: dependen de quién compra y de dónde queda
   el centro, no del víver. Con ellos se calcula el lote óptimo de cada uno. */

export async function parametrosEoqDeCocina(cocinaId: string): Promise<ParametrosEoq> {
  const { data, error } = await supabase.from('cocinas')
    .select('eoq_costo_orden, eoq_costo_almacenar, eoq_lead_time_dias').eq('id', cocinaId).maybeSingle();
  if (error) throw error;
  const r = (data ?? {}) as { eoq_costo_orden?: number; eoq_costo_almacenar?: number; eoq_lead_time_dias?: number };
  return {
    costoOrden: Number(r.eoq_costo_orden ?? PARAMETROS_EOQ_DEFECTO.costoOrden),
    costoAlmacenar: Number(r.eoq_costo_almacenar ?? PARAMETROS_EOQ_DEFECTO.costoAlmacenar),
    leadTimeDias: Number(r.eoq_lead_time_dias ?? PARAMETROS_EOQ_DEFECTO.leadTimeDias),
  };
}

export async function guardarParametrosEoq(cocinaId: string, p: ParametrosEoq): Promise<void> {
  if (p.costoOrden <= 0 || p.costoAlmacenar <= 0) throw new Error('El costo de ordenar y el de almacenar tienen que ser mayores que 0.');
  if (p.leadTimeDias < 0) throw new Error('El tiempo de entrega no puede ser negativo.');
  const { error } = await supabase.from('cocinas').update({
    eoq_costo_orden: p.costoOrden, eoq_costo_almacenar: p.costoAlmacenar, eoq_lead_time_dias: Math.round(p.leadTimeDias),
  }).eq('id', cocinaId);
  if (error) throw error;
}

/** Inhabilita la cocina (soft delete). Sus comidas quedan en el histórico. */
export async function eliminarCocina(id: string): Promise<void> {
  const { error } = await supabase.from('cocinas').update({ activa: false }).eq('id', id);
  if (error) throw error;
}

/** Almacenes elegibles para vincular a una cocina (todos, principal y subalmacenes). */
export async function listAlmacenesParaCocina(): Promise<Almacen[]> {
  return listAlmacenes();
}

/** ¿Es un resguardo (almacena y distribuye, no sirve comidas)? */
export function esResguardo(c: Pick<Cocina, 'tipo'> | null | undefined): boolean {
  return c?.tipo === 'resguardo';
}

/** Los resguardos viven en Matanzas: solo se ofrecen los almacenes de esa sede. */
export function esSedeResguardo(sede: string | null | undefined): boolean {
  return /matanza/i.test(sede ?? '');
}

export const TIPOS_COMIDA: { value: TipoComida; label: string; icon: string }[] = [
  { value: 'desayuno', label: 'Desayuno', icon: '🍳' },
  { value: 'almuerzo', label: 'Almuerzo', icon: '🍽' },
  { value: 'cena',     label: 'Cena',     icon: '🌙' },
];

export function labelTipoComida(t: TipoComida): string {
  return TIPOS_COMIDA.find((x) => x.value === t)?.label ?? t;
}

/**
 * Orden del día: desayuno → almuerzo → cena.
 *
 * La fecha de una comida se guarda al MEDIODÍA (`fecha + T12:00:00`), así que las
 * tres comidas de un mismo día tienen el MISMO `at` hasta el minuto. Ordenar solo
 * por `at` las deja empatadas y el desempate lo decide el orden en que se cargaron:
 * un día registrado empezando por la cena se lee «cena, desayuno, almuerzo».
 * Este índice es el desempate.
 */
export function ordenTipoComida(t: TipoComida | null | undefined): number {
  const i = TIPOS_COMIDA.findIndex((x) => x.value === t);
  return i < 0 ? TIPOS_COMIDA.length : i;   // un tipo desconocido va al final
}

/** El día de una comida (YYYY-MM-DD), que es lo que de verdad la ubica en el ciclo. */
export const diaDeComida = (at: string | null | undefined): string => String(at ?? '').slice(0, 10);

/**
 * Comparador del listado de comidas: día más NUEVO primero —lo de hoy queda a la
 * vista sin scrollear los 21 días del ciclo— y, dentro de cada día, las comidas
 * en el orden en que se sirven.
 */
export function compararComidas(
  a: { at?: string | null; tipo_comida?: TipoComida | null },
  b: { at?: string | null; tipo_comida?: TipoComida | null },
): number {
  const dia = diaDeComida(b.at).localeCompare(diaDeComida(a.at));
  if (dia !== 0) return dia;
  const tipo = ordenTipoComida(a.tipo_comida) - ordenTipoComida(b.tipo_comida);
  if (tipo !== 0) return tipo;
  // Mismo día y misma comida (se corrigió y se volvió a cargar): la más reciente arriba.
  return String(b.at ?? '').localeCompare(String(a.at ?? ''));
}

/** Un víver disponible para la cocina: producto de categoría VÍVERES + su stock total. */
export interface ViverDisponible {
  producto: Producto;
  stock: number;          // suma de existencias en todos los almacenes
  precio: number;         // precio del inventario
  almacenMasStock: string | null; // almacén con más stock (de donde se descuenta)
  /**
   * Stock del almacén del que SE DESCUENTA (`almacenMasStock`). Casi siempre es
   * igual a `stock` —los víveres viven solo en el principal de la sede—, pero es
   * el número contra el que la base de datos compara al descontar (09-10-2026).
   */
  stockDescuento: number;
}

/**
 * Trae los artículos disponibles para la cocina con su stock. Con `almacen` (el
 * vinculado a la cocina) la cocina refleja EXACTAMENTE el inventario de ese almacén:
 * todos los productos activos que existan ahí (sin filtrar por categoría), y el
 * descuento sale de ese almacén. Sin `almacen` (legado) usa solo la categoría VÍVERES
 * agregando todos los almacenes.
 */
export async function listViveres(almacen?: string | null): Promise<ViverDisponible[]> {
  await asegurarCategoriasCocina(); // la lista gestionable (tabla categorias_cocina)
  const [productos, existencias] = await Promise.all([listProductos(), listExistencias()]);
  const porProducto = new Map<string, Existencia[]>();
  for (const e of existencias) {
    const arr = porProducto.get(e.producto_id) ?? [];
    arr.push(e); porProducto.set(e.producto_id, arr);
  }
  const out: ViverDisponible[] = [];
  for (const p of productos) {
    if (p.estado !== 'activo') continue;
    const exs = porProducto.get(p.id) ?? [];
    if (almacen) {
      // Cocina vinculada a un almacén: se sincroniza con la lista de ESE almacén
      // (cualquier producto que exista ahí, sin importar la categoría).
      const row = exs.find((e) => e.almacen === almacen);
      if (!row) continue;
      const stock = Math.round((Number(row.stock) || 0) * 100) / 100;
      out.push({ producto: p, stock, precio: precioDelCentro([row], p.precio), almacenMasStock: almacen, stockDescuento: stock });
    } else {
      // Legado (sin almacén vinculado): solo Víveres y Proteína, agregando todos los almacenes.
      if (!esCategoriaCocina(p.categoria)) continue;
      const stock = exs.reduce((a, e) => a + (Number(e.stock) || 0), 0);
      const mejor = exs.filter((e) => Number(e.stock) > 0).sort((a, b) => Number(b.stock) - Number(a.stock))[0];
      out.push({
        producto: p, stock: Math.round(stock * 100) / 100, precio: precioDelCentro(exs, p.precio),
        almacenMasStock: mejor?.almacen ?? p.almacen ?? null,
        stockDescuento: Math.round((Number(mejor?.stock) || 0) * 100) / 100,
      });
    }
  }
  return out.sort((a, b) => a.producto.nombre.localeCompare(b.producto.nombre, 'es'));
}

/**
 * Víveres disponibles para la cocina, ACOTADOS A SU CENTRO (sede). Se toma la sede del
 * almacén vinculado (`preferAlmacen`) y se consideran SOLO los almacenes de esa sede:
 * así la cocina de La Esperanza ve únicamente lo de La Esperanza, y la de Los Pinos lo
 * de Los Pinos. El stock es la suma dentro del centro; el descuento sale del almacén
 * vinculado si ahí hay existencia, o del que más tenga dentro del centro.
 * Sin almacén vinculado (legado) cae al comportamiento global (todos los almacenes).
 */
export async function listViveresGlobal(preferAlmacen?: string | null): Promise<ViverDisponible[]> {
  await asegurarCategoriasCocina(); // la lista gestionable (tabla categorias_cocina)
  const [productos, existencias, almacenes] = await Promise.all([listProductos(), listExistencias(), listAlmacenes()]);

  // Alcance por CENTRO: nombres de almacén que pertenecen a la misma sede que el vinculado.
  const sedeDe = new Map(almacenes.map((a) => [a.nombre, a.sede ?? null] as const));
  const sedeObjetivo = preferAlmacen ? sedeDe.get(preferAlmacen) ?? null : null;
  const almacenesScope: Set<string> | null = preferAlmacen
    ? new Set(
        sedeObjetivo
          ? almacenes.filter((a) => (a.sede ?? null) === sedeObjetivo).map((a) => a.nombre)
          : [preferAlmacen], // almacén sin sede: se acota al propio almacén
      )
    : null; // sin almacén vinculado (legado): global

  const porProducto = new Map<string, Existencia[]>();
  for (const e of existencias) {
    if (almacenesScope && !almacenesScope.has(e.almacen)) continue; // fuera del centro
    const arr = porProducto.get(e.producto_id) ?? [];
    arr.push(e); porProducto.set(e.producto_id, arr);
  }
  // Los víveres NO viven en subalmacenes (los únicos subalmacenes son casiterita y
  // estaño). La cocina surte del almacén PRINCIPAL de su sede: el raíz que NO es de
  // casiterita ni estaño (ej. "La Esperanza", "Los Pinos"). Si ahí no hay stock del
  // víver, cae al almacén vinculado y, por último, al de más stock del centro.
  const esSegmentado = (n: string) => /casiterita|esta[nñ]o|sno|refinad|bruto/i.test(n);
  const principalSede = sedeObjetivo
    ? (almacenes.find((a) => (a.sede ?? null) === sedeObjetivo && !a.parent_id && !esSegmentado(a.nombre))?.nombre ?? null)
    : null;

  const out: ViverDisponible[] = [];
  for (const p of productos) {
    if (p.estado !== 'activo') continue;
    if (!esCategoriaCocina(p.categoria)) continue;
    const exs = porProducto.get(p.id) ?? [];
    // Acotado al centro: si el producto no existe en este centro, no se muestra.
    if (almacenesScope && exs.length === 0) continue;
    const stock = exs.reduce((a, e) => a + (Number(e.stock) || 0), 0);
    const conStock = exs.filter((e) => Number(e.stock) > 0).sort((a, b) => Number(b.stock) - Number(a.stock));
    // Descuento: el PRINCIPAL de la sede; si no, el almacén vinculado a la cocina; y
    // como último recurso el que más stock tenga dentro del centro.
    const preferido = (principalSede ? conStock.find((e) => e.almacen === principalSede) : undefined)
      ?? (preferAlmacen ? conStock.find((e) => e.almacen === preferAlmacen) : undefined);
    const mejor = preferido ?? conStock[0];
    // Sin stock en ningún almacén del centro, el descuento igual apunta al PRINCIPAL
    // de la sede (no a `p.almacen`, que puede ser «General» de otra sede: el 06/10/2026
    // una comida de Los Pinos descontó queso duro en el depósito de Matanzas).
    out.push({
      producto: p, stock: Math.round(stock * 100) / 100, precio: precioDelCentro(exs, p.precio),
      almacenMasStock: mejor?.almacen ?? principalSede ?? preferAlmacen ?? p.almacen ?? null,
      stockDescuento: Math.round((Number(mejor?.stock) || 0) * 100) / 100,
    });
  }
  return out.sort((a, b) => a.producto.nombre.localeCompare(b.producto.nombre, 'es'));
}

/** Productos CON stock desglosados por almacén (para el resumen de cada tarjeta de
 *  cocina): refleja el inventario real del almacén vinculado, no una sola categoría. */
interface ViverEnAlmacen { producto_id: string; almacen: string; stock: number; precio: number }
/**
 * Víveres con stock, por almacén.
 *
 * FILTRA POR CATEGORÍA DE COCINA, que es lo que faltaba. Sin ese filtro contaba
 * TODO lo que tuviera stock en el almacén: la tarjeta de Los Pinos decía «225
 * víveres · $234.241,62» cuando la comida real eran 61 ítems y $5.276,18. Los
 * $157.772 más grandes eran CASITERITA — mineral de estaño contado como víver.
 *
 * Y lo peor no era el número feo: el panel del mercado SÍ filtra por categoría,
 * así que las dos pantallas mostraban verdades distintas sobre la misma cocina.
 */
async function listViveresConStock(): Promise<ViverEnAlmacen[]> {
  await asegurarCategoriasCocina(); // la lista gestionable (tabla categorias_cocina)
  const [productos, existencias] = await Promise.all([listProductos(), listExistencias()]);
  const precioProd = new Map<string, number>();
  for (const p of productos) {
    if (p.estado === 'activo' && esCategoriaCocina(p.categoria)) precioProd.set(p.id, Number(p.precio) || 0);
  }
  return existencias
    .filter((e) => precioProd.has(e.producto_id) && Number(e.stock) > 0)
    // El costo de ESTE almacén, no el promedio global del producto (29-09-2026).
    // La tarjeta dice «Valor del stock» de una cocina: tiene que valer lo que esa
    // cocina pagó. Con el global, la salsa de tomate de Los Pinos —costeada en
    // 13,29— se mostraba a 16,83, que es el promedio con los galones de los otros
    // centros: dólares que nadie puso ahí.
    .map((e) => ({
      producto_id: e.producto_id, almacen: e.almacen, stock: Number(e.stock) || 0,
      precio: precioDelCentro([e], precioProd.get(e.producto_id) ?? 0),
    }));
}

/* ───────── Listado / filtros ───────── */

export interface FiltrosCocina {
  desde?: string | null;   // ISO
  hasta?: string | null;   // ISO
  tipo?: TipoComida | null;
  cocinaId?: string | null;   // filtra las comidas de una cocina
  /** Solo las N más recientes (el teléfono muestra 10 y bajaba las 300). */
  limite?: number;
}

export async function listComidas(filtros?: FiltrosCocina): Promise<CocinaComida[]> {
  let q = supabase.from(TABLE).select('*').order('at', { ascending: false });
  if (filtros?.tipo) q = q.eq('tipo_comida', filtros.tipo);
  if (filtros?.cocinaId) q = q.eq('cocina_id', filtros.cocinaId);
  if (filtros?.desde) q = q.gte('at', filtros.desde);
  if (filtros?.hasta) q = q.lte('at', filtros.hasta);
  // Con margen: el orden fino (día y servicio) se hace abajo y no debe cortar un día por la mitad.
  if (filtros?.limite) q = q.limit(filtros.limite + 20);
  const { data, error } = await q;
  if (error) throw error;
  // El `order('at')` de arriba no alcanza: las tres comidas de un día comparten `at`.
  const ordenadas = ((data ?? []) as CocinaComida[]).sort(compararComidas);
  return filtros?.limite ? ordenadas.slice(0, filtros.limite) : ordenadas;
}

/** Próximo correlativo COC-AAAA-NNNN por el MÁXIMO sufijo (no por conteo). */
async function nextCodigoCocina(year = new Date().getFullYear()): Promise<string> {
  const { data, error } = await supabase
    .from(TABLE).select('codigo').like('codigo', `COC-${year}-%`);
  if (error) throw error;
  const max = (data ?? []).reduce((m, r) => {
    const n = Number(String((r as { codigo: string }).codigo).match(/-(\d+)$/)?.[1] ?? 0);
    return n > m ? n : m;
  }, 0);
  return `COC-${year}-${String(max + 1).padStart(4, '0')}`;
}

/* ───────── Stock: el consumo no pasa de lo que hay ───────── */

/** Los víveres en la forma que entiende `excesosDeConsumo`. */
function paraConsumo(viveres: ViverDisponible[]): Map<string, ViverParaConsumo> {
  return new Map(viveres.map((v) => [v.producto.id, {
    producto_id: v.producto.id, nombre: v.producto.nombre, unidad: v.producto.unidad ?? '',
    stock: v.stockDescuento, almacen: v.almacenMasStock,
  }]));
}

/**
 * Lo que una comida le hizo al inventario hasta ahora, leído de SU kardex
 * (`ref_tipo = 'cocina'`, `ref_id` = la comida). Ver `netoDeComida`.
 */
async function netoEnKardexDe(comidaId: string): Promise<Map<string, number>> {
  const { data, error } = await supabase.from('movimientos')
    .select('producto_id, almacen, stock_antes, stock_despues, delta')
    .eq('ref_tipo', 'cocina').eq('ref_id', comidaId);
  if (error) throw error;
  return netoDeComida((data ?? []) as MovimientoEfectivo[]);
}

/** Lanza, con los números, si alguna línea pide más de lo que hay. */
function exigirStock(lineas: { producto_id: string; cantidad: number }[], viveres: ViverDisponible[], devueltos?: Map<string, number>): void {
  const excesos = excesosDeConsumo(lineas, paraConsumo(viveres), devueltos);
  if (excesos.length) throw new Error(mensajeExcesos(excesos, num));
}

/* ───────── Crear movimiento de comida ───────── */

export interface CrearComidaInput {
  tipoComida: TipoComida;
  platos: number;
  items: { producto_id: string; cantidad: number }[];
  nota?: string | null;
  /** Cocina donde se preparó (marca la comida y su almacén surte/descuenta los víveres). */
  cocinaId?: string | null;
  /** Almacén vinculado a la cocina (de ahí salen los precios y el descuento de stock). */
  almacen?: string | null;
  /** Fecha de la comida (YYYY-MM-DD). Por defecto hoy; permite cargar un día desfasado. */
  fecha?: string | null;
  actor: string;
  actorName?: string | null;
}

/**
 * Registra una comida: arma el detalle con los precios del inventario, descuenta
 * el stock de cada víver (salida en el kardex) y guarda la comida con su correlativo.
 * Si la comida es de una cocina, los víveres y el descuento salen de SU almacén.
 */
export async function crearComida(input: CrearComidaInput): Promise<CocinaComida> {
  const lineas = (input.items ?? []).filter((it) => it.producto_id && (Number(it.cantidad) || 0) > 0);
  if (!lineas.length) throw new Error('Agregá al menos un víver con cantidad.');
  const platos = Number(input.platos) > 0 ? Number(input.platos) : 1;

  // Se resuelven contra TODOS los víveres del inventario (sin importar el almacén);
  // el descuento sale del almacén de la cocina si ahí hay stock, o del que más tenga.
  // Fresco: la lista puede venir de la caché de hace segundos y acá se decide si alcanza.
  bustCache(['existencias']);
  const viveres = await listViveresGlobal(input.almacen ?? null);
  const mapV = new Map(viveres.map((v) => [v.producto.id, v]));

  const items: ItemCocina[] = [];
  for (const l of lineas) {
    const v = mapV.get(l.producto_id);
    if (!v) throw new Error('Un producto seleccionado ya no está en VÍVERES.');
    const cantidad = Number(l.cantidad) || 0;
    const precio = Number(v.precio) || 0;
    items.push({
      producto_id: v.producto.id, sku: v.producto.sku, nombre: v.producto.nombre,
      unidad: v.producto.unidad, cantidad, precio, subtotal: Math.round(cantidad * precio * 100) / 100,
      almacen: v.almacenMasStock,
    });
  }
  // ANTES de escribir nada: si un renglón pide más de lo que hay, la comida no se
  // registra. Hasta el 09/10/2026 `registrarMovimiento` topeaba en cero y la comida
  // quedaba con 700 pimentones anotados sobre un almacén que tenía 4,5.
  exigirStock(lineas, viveres);
  const valorTotal = Math.round(items.reduce((a, it) => a + it.subtotal, 0) * 100) / 100;

  // Fecha de la comida: si se indicó una distinta de HOY (día desfasado), se registra ese
  // día a mediodía local (evita que la zona horaria corra la fecha). Si es hoy (o no se
  // indicó), se deja el timestamp actual (default de la BD) para conservar el orden real.
  const hoyStr = new Date().toISOString().slice(0, 10);
  const fecha = input.fecha && /^\d{4}-\d{2}-\d{2}$/.test(input.fecha) ? input.fecha : null;
  let atOverride = fecha && fecha !== hoyStr ? new Date(`${fecha}T12:00:00`).toISOString() : null;
  let notaFinal = input.nota?.trim() || null;
  // Si hay un mercado abierto y la fecha elegida cae ANTES de su inicio (ya sea del
  // mismo día antes de la apertura o de un día anterior a un cierre ya congelado),
  // se ubica dentro del ciclo abierto (+1s): el inventario se descuenta HOY y dejarla
  // fuera descuadraba el libro (01-12-2026: Los Pinos −95,76 y Resguardo −6).
  if (atOverride && input.cocinaId) {
    const { data: abierto } = await supabase.from('mercados_cocina').select('historial, fecha_inicio')
      .eq('cocina_id', input.cocinaId).eq('estado', 'abierto').maybeSingle();
    const row = abierto as { historial?: Parameters<typeof inicioExactoDe>[0]; fecha_inicio?: string | null } | null;
    const hist = Array.isArray(row?.historial) ? row.historial : [];
    const inicioCiclo = inicioExactoDe(hist)
      ?? (row?.fecha_inicio ? new Date(`${row.fecha_inicio}T00:00:00`).toISOString() : null);
    const ajustado = fechaComidaEnCiclo(atOverride, inicioCiclo, { forzarEnCiclo: true });
    if (ajustado !== atOverride && fecha && inicioCiclo) {
      const i = new Date(inicioCiclo);
      const inicioDia = `${i.getFullYear()}-${String(i.getMonth() + 1).padStart(2, '0')}-${String(i.getDate()).padStart(2, '0')}`;
      if (fecha < inicioDia) {
        notaFinal = notaConFechaOriginal(notaFinal, fecha, cicloCerradoDe(hist));
      }
    }
    atOverride = ajustado;
  }
  const codigo = await nextCodigoCocina(fecha ? Number(fecha.slice(0, 4)) : undefined);

  const { data, error } = await supabase.from(TABLE).insert({
    codigo,
    tipo_comida: input.tipoComida,
    platos,
    items,
    valor_total: valorTotal,
    nota: notaFinal,
    cocina_id: input.cocinaId ?? null,
    ...(atOverride ? { at: atOverride } : {}),
    actor: input.actor,
    actor_name: input.actorName ?? null,
  }).select('*').single();
  if (error) throw error;
  const comida = data as CocinaComida;

  /* Descuenta el stock consumido (salida en el kardex). Ya se comprobó que alcanza;
     la base de datos lo vuelve a comprobar al insertar (trigger).

     El movimiento se fecha CON LA COMIDA (`comida.at`), no con el reloj (29-09-2026).
     Antes la comida podía decir «almuerzo del 12» y su salida de inventario quedaba
     fechada el 17, que es cuando alguien la cargó. El libro del mercado cuenta los
     consumos por la fecha de la COMIDA y el inventario por la del MOVIMIENTO: cuando
     las dos fechas caen en ciclos distintos, el ciclo viejo carga un consumo que su
     almacén nunca perdió y el nuevo pierde stock que su libro no explica. Así se
     abrió el descuadre de Los Pinos: 67 salidas del 17/09 pertenecían a comidas de
     antes de que el ciclo empezara. Con la misma fecha en los dos lados, el libro y
     el almacén no pueden separarse. */
  const at = comida.at ?? undefined;
  const sinDescontar: string[] = [];
  for (const it of items) {
    try {
      await registrarMovimiento({
        producto_id: it.producto_id, tipo: 'salida', delta: -it.cantidad,
        almacen: it.almacen ?? undefined, actor: input.actor, actor_name: input.actorName ?? null,
        ref_tipo: 'cocina', ref_id: comida.id, ref_codigo: codigo,
        detalle: `Cocina · ${labelTipoComida(input.tipoComida)} · ${codigo}`,
        precio_unitario: it.precio, at,
      });
    } catch (e) {
      sinDescontar.push(`${it.nombre} (${e instanceof Error ? e.message : 'error'})`);
    }
  }
  /* Antes esto era un catch mudo: «no bloquea, la comida queda registrada igual».
     El 06/10/2026, con la señal lenta, COC-2026-0443 guardó cinco renglones y el
     inventario descontó dos; nadie se enteró hasta que el libro del mercado no
     cuadró. La comida queda guardada —ya tiene correlativo—, pero lo que no bajó
     se dice con nombre, para corregirlo en el acto. */
  if (sinDescontar.length) {
    throw new Error(`${codigo} se guardó, pero el inventario NO descontó: ${sinDescontar.join('; ')}. Revisá la señal y editá la comida para que descuente.`);
  }
  return comida;
}

/**
 * Edita una comida ya registrada: reversa el consumo anterior (devuelve el stock de
 * los víveres de la comida previa), recalcula el detalle con los precios actuales y
 * aplica el nuevo consumo. Conserva el correlativo. Permite cambiar tipo, platos,
 * fecha, nota y los víveres (cantidades incluidas) — editar todo.
 */
export async function editarComida(comidaId: string, input: CrearComidaInput): Promise<CocinaComida> {
  const { data: prev, error: e0 } = await supabase.from(TABLE).select('*').eq('id', comidaId).single();
  if (e0) throw e0;
  const comidaPrev = prev as CocinaComida;

  const lineas = (input.items ?? []).filter((it) => it.producto_id && (Number(it.cantidad) || 0) > 0);
  if (!lineas.length) throw new Error('Agregá al menos un víver con cantidad.');
  const platos = Number(input.platos) > 0 ? Number(input.platos) : 1;

  /* 0) Lo que la comida anterior le hizo DE VERDAD al inventario (su kardex), y
     qué va a devolver. Con eso se comprueba que lo nuevo alcanza ANTES de mover
     nada: stock de ahora + lo que vuelve ≥ lo que se pide. */
  const devoluciones = devolucionesDe(comidaPrev.items ?? [], await netoEnKardexDe(comidaId));
  const devueltos = devueltoPorProducto(devoluciones);
  bustCache(['existencias']);
  const viveresAntes = await listViveresGlobal(input.almacen ?? null);
  exigirStock(lineas, viveresAntes, devueltos);

  /* 1) Reversa el consumo anterior: devuelve al inventario lo que cada víver bajó
     (no la cantidad escrita: una salida topeada en cero devolvía stock que nunca
     existió, ver `stockConsumo.ts`). Se fecha con el `at` de la comida ANTERIOR:
     el reverso tiene que caer en el mismo ciclo donde cayó el consumo que anula,
     o uno queda cargado en un corte y su devolución en otro. */
  const atPrev = comidaPrev.at ?? undefined;
  for (const { item: it, cantidad } of devoluciones) {
    try {
      await registrarMovimiento({
        producto_id: it.producto_id, tipo: 'entrada', delta: cantidad,
        almacen: it.almacen ?? undefined, actor: input.actor, actor_name: input.actorName ?? null,
        ref_tipo: 'cocina', ref_id: comidaId, ref_codigo: comidaPrev.codigo,
        detalle: `Reverso por edición · ${comidaPrev.codigo}`, precio_unitario: it.precio,
        at: atPrev,
      });
    } catch (e) {
      // Igual que al eliminar (02-10-2026): si el saldo no se puede sincronizar, la
      // edición no sigue. Antes esto era mudo y la comida cambiaba sin devolver nada.
      throw new Error(`No se editó ${comidaPrev.codigo}: no se pudo devolver «${it.nombre}» al inventario (${e instanceof Error ? e.message : 'error'}). Revisá la señal y volvé a intentar.`);
    }
  }

  // 2) Resolver los nuevos ítems contra los víveres del centro (precios actuales,
  //    stock ya con lo devuelto: de ahí sale el almacén del que se descuenta).
  const viveres = devoluciones.length ? await listViveresGlobal(input.almacen ?? null) : viveresAntes;
  const mapV = new Map(viveres.map((v) => [v.producto.id, v]));
  const items: ItemCocina[] = [];
  for (const l of lineas) {
    const v = mapV.get(l.producto_id);
    if (!v) throw new Error('Un producto seleccionado ya no está disponible en este centro.');
    const cantidad = Number(l.cantidad) || 0;
    const precio = Number(v.precio) || 0;
    items.push({
      producto_id: v.producto.id, sku: v.producto.sku, nombre: v.producto.nombre,
      unidad: v.producto.unidad, cantidad, precio, subtotal: Math.round(cantidad * precio * 100) / 100,
      almacen: v.almacenMasStock,
    });
  }
  const valorTotal = Math.round(items.reduce((a, it) => a + it.subtotal, 0) * 100) / 100;

  // 3) Actualizar la comida. La fecha solo mueve el timestamp si cambió de día.
  const fecha = input.fecha && /^\d{4}-\d{2}-\d{2}$/.test(input.fecha) ? input.fecha : null;
  const fechaPrev = (comidaPrev.at ?? '').slice(0, 10);
  const patch: Record<string, unknown> = {
    tipo_comida: input.tipoComida, platos, items, valor_total: valorTotal,
    nota: input.nota?.trim() || null,
  };
  if (fecha && fecha !== fechaPrev) {
    let at = new Date(`${fecha}T12:00:00`).toISOString();
    if (comidaPrev.cocina_id) {
      const { data: abierto } = await supabase.from('mercados_cocina').select('historial, fecha_inicio')
        .eq('cocina_id', comidaPrev.cocina_id).eq('estado', 'abierto').maybeSingle();
      const row = abierto as { historial?: Parameters<typeof inicioExactoDe>[0]; fecha_inicio?: string | null } | null;
      const hist = Array.isArray(row?.historial) ? row.historial : [];
      const inicioCiclo = inicioExactoDe(hist)
        ?? (row?.fecha_inicio ? new Date(`${row.fecha_inicio}T00:00:00`).toISOString() : null);
      // Solo forzamos dentro del ciclo abierto si la comida previa YA pertenecía al ciclo abierto.
      const prevEnCiclo = !inicioCiclo || !comidaPrev.at || Date.parse(comidaPrev.at) >= Date.parse(inicioCiclo);
      const ajustado = fechaComidaEnCiclo(at, inicioCiclo, { forzarEnCiclo: prevEnCiclo });
      if (ajustado !== at && inicioCiclo && prevEnCiclo) {
        const i = new Date(inicioCiclo);
        const inicioDia = `${i.getFullYear()}-${String(i.getMonth() + 1).padStart(2, '0')}-${String(i.getDate()).padStart(2, '0')}`;
        if (fecha < inicioDia) {
          patch.nota = notaConFechaOriginal(patch.nota as string | null, fecha, cicloCerradoDe(hist));
        }
      }
      at = ajustado;
    }
    patch.at = at;
  }
  const { data, error } = await supabase.from(TABLE).update(patch).eq('id', comidaId).select('*').single();
  if (error) throw error;
  const comida = data as CocinaComida;

  // 4) Aplicar el nuevo consumo (salidas en el kardex), con la fecha que quedó
  //    en la comida: si la edición le cambió el día, el stock se mueve con ella.
  const atNuevo = comida.at ?? undefined;
  const sinDescontar: string[] = [];
  for (const it of items) {
    try {
      await registrarMovimiento({
        producto_id: it.producto_id, tipo: 'salida', delta: -it.cantidad,
        almacen: it.almacen ?? undefined, actor: input.actor, actor_name: input.actorName ?? null,
        ref_tipo: 'cocina', ref_id: comidaId, ref_codigo: comida.codigo,
        detalle: `Cocina (editado) · ${labelTipoComida(input.tipoComida)} · ${comida.codigo}`,
        precio_unitario: it.precio, at: atNuevo,
      });
    } catch (e) {
      sinDescontar.push(`${it.nombre} (${e instanceof Error ? e.message : 'error'})`);
    }
  }
  // La comida ya quedó guardada con los renglones nuevos; lo que no se pudo
  // descontar se dice con nombre y apellido para corregirlo, no se calla.
  if (sinDescontar.length) {
    throw new Error(`${comida.codigo} se guardó, pero el inventario NO descontó: ${sinDescontar.join('; ')}. Revisá el stock de esos víveres.`);
  }
  return comida;
}

/** Elimina una comida y devuelve al inventario el stock que había consumido. */
export async function eliminarComida(comidaId: string, actor: string, actorName?: string | null): Promise<void> {
  const { data: prev, error: e0 } = await supabase.from(TABLE).select('*').eq('id', comidaId).single();
  if (e0) throw e0;
  const comida = prev as CocinaComida;
  // El reverso vuelve al día de la comida, no al de hoy: así el ciclo que cargó
  // el consumo es el mismo que recibe la devolución.
  const at = comida.at ?? undefined;
  /* EL SALDO SE SINCRONIZA O NO SE BORRA (02-10-2026). Antes cada reverso iba en
     un try/catch mudo: si uno fallaba, la comida desaparecía igual y el
     inventario quedaba con el consumo descontado de una comida que ya no
     existía. Ahora: se devuelve todo; si un renglón no se puede devolver, se
     vuelven a descontar los que ya se devolvieron y la comida se queda. Y si la
     comida no se puede borrar después de devolver, también se vuelve a
     descontar. El saldo y el libro siempre dicen lo mismo. */
  /* Se devuelve lo que la comida bajó DE VERDAD (su kardex), renglón por renglón
     (09-10-2026). Devolver la cantidad escrita inventaba stock cuando la salida
     había quedado topeada en cero o nunca se había escrito. */
  const devoluciones = devolucionesDe(comida.items ?? [], await netoEnKardexDe(comidaId));
  const devueltos: Devolucion[] = [];
  const volverADescontar = async (motivo: string) => {
    for (const { item: it, cantidad } of devueltos) {
      try {
        await registrarMovimiento({
          producto_id: it.producto_id, tipo: 'salida', delta: -cantidad,
          almacen: it.almacen ?? undefined, actor, actor_name: actorName ?? null,
          ref_tipo: 'cocina', ref_id: comidaId, ref_codigo: comida.codigo,
          detalle: `Reverso anulado (${motivo}) · ${comida.codigo}`, precio_unitario: it.precio, at,
        });
      } catch { /* ya se avisa abajo que hay que revisar */ }
    }
  };
  for (const dev of devoluciones) {
    const it = dev.item;
    try {
      await registrarMovimiento({
        producto_id: it.producto_id, tipo: 'entrada', delta: dev.cantidad,
        almacen: it.almacen ?? undefined, actor, actor_name: actorName ?? null,
        ref_tipo: 'cocina', ref_id: comidaId, ref_codigo: comida.codigo,
        detalle: `Reverso por eliminación · ${comida.codigo}`, precio_unitario: it.precio,
        at,
      });
      devueltos.push(dev);
    } catch (e) {
      await volverADescontar('no se pudo devolver todo');
      throw new Error(`No se eliminó ${comida.codigo}: no se pudo devolver «${it.nombre}» al inventario (${e instanceof Error ? e.message : 'error'}). Revisá la señal y volvé a intentar.`);
    }
  }
  const { error } = await supabase.from(TABLE).delete().eq('id', comidaId);
  if (error) {
    await volverADescontar('la comida no se pudo borrar');
    throw error;
  }
  // Sus fotos (vista de teléfono) se van con ella: si no, quedan colgando de nada.
  await eliminarFotosDe(comidaId, MODULO_ADJUNTO_COMIDA).catch(() => {});
}

/* ───────── Resumen / consumo ───────── */

export interface ResumenDia { dia: string; platos: number; valor: number }
export interface TopViver { nombre: string; sku: string; cantidad: number; unidad: string; valor: number }
export interface ResumenCocina {
  platos: number;
  valor: number;
  promedioPorPlato: number;
  porDia: ResumenDia[];
  porTipo: { tipo: TipoComida; platos: number; valor: number }[];
  topViveres: TopViver[];
}

/** Agrega un set de comidas en métricas para el panel de consumo. */
export function resumirComidas(comidas: CocinaComida[]): ResumenCocina {
  const platos = comidas.reduce((a, c) => a + (Number(c.platos) || 0), 0);
  const valor = Math.round(comidas.reduce((a, c) => a + (Number(c.valor_total) || 0), 0) * 100) / 100;
  const dias = new Map<string, ResumenDia>();
  const tipos = new Map<TipoComida, { tipo: TipoComida; platos: number; valor: number }>();
  const viv = new Map<string, TopViver>();
  for (const c of comidas) {
    const dia = (c.at ?? '').slice(0, 10);
    const d = dias.get(dia) ?? { dia, platos: 0, valor: 0 };
    d.platos += Number(c.platos) || 0; d.valor += Number(c.valor_total) || 0;
    dias.set(dia, d);
    const t = tipos.get(c.tipo_comida) ?? { tipo: c.tipo_comida, platos: 0, valor: 0 };
    t.platos += Number(c.platos) || 0; t.valor += Number(c.valor_total) || 0;
    tipos.set(c.tipo_comida, t);
    for (const it of c.items ?? []) {
      const v = viv.get(it.producto_id) ?? { nombre: it.nombre, sku: it.sku, cantidad: 0, unidad: it.unidad, valor: 0 };
      v.cantidad += Number(it.cantidad) || 0; v.valor += Number(it.subtotal) || 0;
      viv.set(it.producto_id, v);
    }
  }
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return {
    platos,
    valor,
    promedioPorPlato: platos > 0 ? r2(valor / platos) : 0,
    porDia: Array.from(dias.values()).map((d) => ({ ...d, valor: r2(d.valor) })).sort((a, b) => b.dia.localeCompare(a.dia)),
    porTipo: Array.from(tipos.values()).map((t) => ({ ...t, valor: r2(t.valor) })),
    topViveres: Array.from(viv.values()).map((v) => ({ ...v, cantidad: r2(v.cantidad), valor: r2(v.valor) })).sort((a, b) => b.valor - a.valor),
  };
}

/* ───────── Qué pasó con cada víver en un período ───────── */

/**
 * Los datos del reporte «lo que había → lo que se comió → lo que queda».
 *
 * Se lee TODO el kardex desde `desde` en adelante —incluido lo posterior a
 * `hasta`—: los movimientos de después son los que permiten retroceder el stock
 * de hoy hasta el cierre del período. Sin ellos, un reporte de un mes viejo
 * mostraría el stock de hoy como remanente de entonces.
 *
 * Alcance por CENTRO, igual que la lista de víveres: si la cocina está vinculada
 * a un almacén, se consideran todos los de su sede. Así lo que se lee acá es lo
 * mismo que la cocina ve en pantalla.
 */
export async function movimientoViveresDelPeriodo(
  almacen: string | null, desde: string, hasta: string,
): Promise<FilaViver[]> {
  const [viveres, almacenes] = await Promise.all([listViveresGlobal(almacen), listAlmacenes()]);
  const fichas: FichaViver[] = viveres.map((v) => ({
    id: v.producto.id, sku: v.producto.sku, nombre: v.producto.nombre,
    unidad: v.producto.unidad, precio: v.precio,
  }));
  const stockHoy = new Map(viveres.map((v) => [v.producto.id, v.stock] as const));

  const sede = almacen ? almacenes.find((a) => a.nombre === almacen)?.sede ?? null : null;
  const scope: string[] | null = almacen
    ? (sede ? almacenes.filter((a) => (a.sede ?? null) === sede).map((a) => a.nombre) : [almacen])
    : null;

  // Por páginas: Supabase corta en 1.000 filas sin avisar y un mes de un centro
  // las pasa de largo. Sin esto el reporte mostraría un consumo incompleto — y
  // peor, un «había» reconstruido sobre movimientos que faltan.
  const movs = await todasLasFilas<MovimientoViver>((d, h) => {
    let q = supabase.from('movimientos')
      .select('producto_id, at, delta, stock_antes, stock_despues, tipo, ref_tipo, detalle, actor_name, almacen, precio_unitario, costo_promedio')
      .gte('at', desde);
    if (scope) q = q.in('almacen', scope);
    return q.order('at', { ascending: true }).order('producto_id').range(d, h);
  });

  return movimientoDeViveres(fichas, stockHoy, movs, desde, hasta);
}
