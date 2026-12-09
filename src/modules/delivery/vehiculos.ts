/* ============================================================
   MGG · Delivery · catálogo propio de vehículos (09-12-2026)

   Delivery deja de depender de Choferes. Acá viven los tipos, grupos y
   vehículos que usa el módulo, más las reglas puras que deciden qué se
   puede mostrar y elegir. La base aplica las mismas reglas en
   supabase/sql/delivery/delivery-vehiculos-2026-12-09.sql.
   ============================================================ */
import type { CanalDelivery } from './delivery';

export type EstadoVehiculo = 'disponible' | 'en_ruta' | 'taller' | 'inactivo';
export type OrigenVehiculo = 'delivery' | 'maquinaria';

export interface TipoVehiculo {
  id: string;
  nombre: string;
  icono: string;
  orden: number;
  activo: boolean;
}

export interface GrupoVehiculo {
  id: string;
  nombre: string;
  color: string;
  descripcion: string | null;
}

export interface VehiculoDelivery {
  id: string;
  flota: CanalDelivery;
  tipo_id: string | null;
  tipo_nombre: string | null;
  tipo_icono: string | null;
  grupo_id: string | null;
  grupo_nombre: string | null;
  grupo_color: string | null;
  placa: string | null;
  marca: string | null;
  modelo: string | null;
  capacidad: string | null;
  icono: string | null;
  color: string | null;
  etiqueta_mapa: string | null;
  conductor_habitual_email: string | null;
  estado: EstadoVehiculo;
  notas: string | null;
  origen: OrigenVehiculo;
  maquinaria_equipo_id: string | null;
  activo: boolean;
  /** La base lo calcula: tiene un pedido en curso. */
  en_viaje: boolean;
}

export interface VehiculoDePedido {
  pedido_id: string;
  vehiculo_id: string | null;
  vehiculo_etiqueta: string | null;
  vehiculo_placa: string | null;
  vehiculo_icono: string | null;
  vehiculo_color: string | null;
  tipo_vehiculo_nombre: string | null;
  tipo_requerido_id: string | null;
  tipo_requerido_nombre: string | null;
}

export interface RegistroVehiculo {
  id: string;
  vehiculo_id: string;
  pedido_id: string | null;
  odometro: number | null;
  litros: number | null;
  monto: number | null;
  moneda: string;
  nota: string | null;
  registrado_por_email: string | null;
  created_at: string;
}

export const ESTADOS_VEHICULO: Record<EstadoVehiculo, { label: string; tono: string; icono: string }> = {
  disponible: { label: 'Disponible', tono: 'success', icono: '●' },
  en_ruta: { label: 'En viaje', tono: 'info', icono: '🚚' },
  taller: { label: 'En taller', tono: 'warning', icono: '🔧' },
  inactivo: { label: 'Inactivo', tono: 'danger', icono: '⏸' },
};

/** Catálogo fijo de iconos para el mapa y los listados (no se suben imágenes). */
export const ICONOS_VEHICULO: Array<{ icono: string; label: string }> = [
  { icono: '🏍', label: 'Moto' },
  { icono: '🛵', label: 'Scooter' },
  { icono: '🛻', label: 'Camioneta' },
  { icono: '🚚', label: 'Camión' },
  { icono: '🚐', label: 'Furgón' },
  { icono: '🚗', label: 'Auto' },
  { icono: '🚜', label: 'Maquinaria' },
  { icono: '📦', label: 'Carga' },
];

/** Paleta para diferenciar vehículos en el mapa. */
export const COLORES_VEHICULO: Array<{ color: string; label: string }> = [
  { color: '#ff8a00', label: 'Naranja MGG' },
  { color: '#38bdf8', label: 'Azul' },
  { color: '#10b981', label: 'Verde' },
  { color: '#8b5cf6', label: 'Violeta' },
  { color: '#f59e0b', label: 'Ámbar' },
  { color: '#ef4444', label: 'Rojo' },
  { color: '#ec4899', label: 'Rosa' },
  { color: '#94a3b8', label: 'Gris' },
];

export const ESTADOS_VEHICULO_LISTA: EstadoVehiculo[] = ['disponible', 'en_ruta', 'taller', 'inactivo'];

/** ¿Se puede elegir como vehículo actual? Solo activo, disponible y sin pedido en curso. */
export function vehiculoElegible(v: Pick<VehiculoDelivery, 'activo' | 'estado' | 'en_viaje'>): boolean {
  return v.activo && v.estado === 'disponible' && !v.en_viaje;
}

/** Etiqueta corta y estable para listados y mapa. */
export function etiquetaVehiculo(v: Pick<VehiculoDelivery, 'etiqueta_mapa' | 'placa' | 'marca' | 'modelo' | 'tipo_nombre'>): string {
  const propias = [v.etiqueta_mapa, v.placa, [v.marca, v.modelo].filter(Boolean).join(' ')].map((x) => (x ?? '').trim()).filter(Boolean);
  return propias[0] || v.tipo_nombre?.trim() || 'Vehículo';
}

/** Texto secundario: tipo · placa · grupo. */
export function detalleVehiculo(v: Pick<VehiculoDelivery, 'tipo_nombre' | 'placa' | 'grupo_nombre' | 'capacidad'>): string {
  return [v.tipo_nombre, v.placa, v.grupo_nombre, v.capacidad].map((x) => (x ?? '').trim()).filter(Boolean).join(' · ');
}

/** Icono visible: el propio, el del tipo o el genérico. */
export function iconoVehiculo(v: Pick<VehiculoDelivery, 'icono' | 'tipo_icono'>): string {
  return (v.icono || v.tipo_icono || '🚚').trim() || '🚚';
}

/** Color visible: el propio o un neutro. */
export function colorVehiculo(v: Pick<VehiculoDelivery, 'color' | 'grupo_color'>): string {
  return (v.color || v.grupo_color || '#94a3b8').trim() || '#94a3b8';
}

/** Motivo por el que un vehículo no se puede elegir (null = sí se puede). */
export function motivoNoElegible(v: Pick<VehiculoDelivery, 'activo' | 'estado' | 'en_viaje'>): string | null {
  if (!v.activo || v.estado === 'inactivo') return 'Inactivo';
  if (v.estado === 'taller') return 'En taller';
  if (v.en_viaje || v.estado === 'en_ruta') return 'En viaje';
  if (v.estado !== 'disponible') return ESTADOS_VEHICULO[v.estado]?.label ?? 'No disponible';
  return null;
}

/** Aviso de compatibilidad entre el tipo requerido y el vehículo: nunca bloquea. */
export function avisoCompatibilidad(tipoRequerido: string | null | undefined, v: Pick<VehiculoDelivery, 'tipo_nombre'>): string | null {
  const req = (tipoRequerido ?? '').trim();
  const tiene = (v.tipo_nombre ?? '').trim();
  if (!req || !tiene) return null;
  const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (norm(req) === norm(tiene)) return null;
  return `El pedido pide ${req} y este vehículo es ${tiene}. Se puede usar igual.`;
}

/** Agrupa los vehículos para la administración y la leyenda del mapa. */
export function agruparVehiculos(vehiculos: VehiculoDelivery[]): Array<{ grupo: string; color: string; items: VehiculoDelivery[] }> {
  const mapa = new Map<string, { color: string; items: VehiculoDelivery[] }>();
  for (const v of vehiculos) {
    const nombre = v.grupo_nombre?.trim() || 'Sin grupo';
    const actual = mapa.get(nombre) ?? { color: v.grupo_color || '#94a3b8', items: [] };
    actual.items.push(v);
    mapa.set(nombre, actual);
  }
  return [...mapa.entries()]
    .map(([grupo, x]) => ({ grupo, color: x.color, items: x.items.sort((a, b) => etiquetaVehiculo(a).localeCompare(etiquetaVehiculo(b), 'es')) }))
    .sort((a, b) => (a.grupo === 'Sin grupo' ? 1 : b.grupo === 'Sin grupo' ? -1 : a.grupo.localeCompare(b.grupo, 'es')));
}

/** Formato corto de un monto en litros / dinero. */
export function numeroTxt(n: number | null | undefined, decimales = 2): string {
  if (n == null || !Number.isFinite(Number(n))) return '—';
  return Number(n).toLocaleString('es-VE', { maximumFractionDigits: decimales });
}
