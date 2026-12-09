/* ============================================================
   MGG · Delivery · vehículos (09-12-2026)
   Acceso al catálogo propio de Delivery (tipos, grupos y vehículos) y a
   sus registros de kilometraje/combustible. La base aplica los permisos
   y las reglas de disponibilidad; acá solo leemos/escribimos por RPC.
   ============================================================ */
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/shared/lib/supabase';
import { useRealtime } from '@/shared/lib/useRealtime';
import type { CanalDelivery } from './delivery';
import type {
  GrupoVehiculo,
  RegistroVehiculo,
  TipoVehiculo,
  VehiculoDePedido,
  VehiculoDelivery,
} from './vehiculos';

const err = (e: unknown, def: string) => new Error(e instanceof Error ? e.message : (e as { message?: string })?.message || def);

function n(v: unknown): number | null {
  if (v == null || v === '') return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
}

function normalizarVehiculo(r: Record<string, unknown>): VehiculoDelivery {
  return {
    id: String(r.id),
    flota: (r.flota === 'carga_pesada' ? 'carga_pesada' : 'delivery') as CanalDelivery,
    tipo_id: (r.tipo_id as string | null) ?? null,
    tipo_nombre: (r.tipo_nombre as string | null) ?? null,
    tipo_icono: (r.tipo_icono as string | null) ?? null,
    grupo_id: (r.grupo_id as string | null) ?? null,
    grupo_nombre: (r.grupo_nombre as string | null) ?? null,
    grupo_color: (r.grupo_color as string | null) ?? null,
    placa: (r.placa as string | null) ?? null,
    marca: (r.marca as string | null) ?? null,
    modelo: (r.modelo as string | null) ?? null,
    capacidad: (r.capacidad as string | null) ?? null,
    icono: (r.icono as string | null) ?? null,
    color: (r.color as string | null) ?? null,
    etiqueta_mapa: (r.etiqueta_mapa as string | null) ?? null,
    conductor_habitual_email: (r.conductor_habitual_email as string | null) ?? null,
    estado: ((r.estado as VehiculoDelivery['estado']) || 'disponible') as VehiculoDelivery['estado'],
    notas: (r.notas as string | null) ?? null,
    origen: (r.origen === 'maquinaria' ? 'maquinaria' : 'delivery') as VehiculoDelivery['origen'],
    maquinaria_equipo_id: (r.maquinaria_equipo_id as string | null) ?? null,
    activo: r.activo !== false,
    en_viaje: r.en_viaje === true,
  };
}

export async function listTiposVehiculo(): Promise<TipoVehiculo[]> {
  const { data, error } = await supabase
    .from('delivery_tipos_vehiculo')
    .select('id, nombre, icono, orden, activo')
    .order('orden', { ascending: true })
    .order('nombre', { ascending: true });
  if (error) throw err(error, 'No se pudieron leer los tipos de vehículo.');
  return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    id: String(r.id),
    nombre: String(r.nombre ?? ''),
    icono: String(r.icono ?? '🚚'),
    orden: Number(r.orden ?? 0),
    activo: r.activo !== false,
  }));
}

export async function listGruposVehiculo(): Promise<GrupoVehiculo[]> {
  const { data, error } = await supabase
    .from('delivery_grupos')
    .select('id, nombre, color, descripcion')
    .order('nombre', { ascending: true });
  if (error) throw err(error, 'No se pudieron leer los grupos.');
  return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    id: String(r.id),
    nombre: String(r.nombre ?? ''),
    color: String(r.color ?? '#38bdf8'),
    descripcion: (r.descripcion as string | null) ?? null,
  }));
}

export async function listVehiculos(flota?: CanalDelivery): Promise<VehiculoDelivery[]> {
  const { data, error } = await supabase.rpc('delivery_vehiculos_listado', { p_flota: flota ?? null });
  if (error) throw err(error, 'No se pudieron leer los vehículos.');
  return ((data ?? []) as Array<Record<string, unknown>>).map(normalizarVehiculo);
}

export async function listVehiculosDePedidos(pedidoIds: (string | null | undefined)[]): Promise<Map<string, VehiculoDePedido>> {
  const ids = [...new Set(pedidoIds.filter((x): x is string => !!x))];
  const out = new Map<string, VehiculoDePedido>();
  if (!ids.length) return out;
  const { data, error } = await supabase.rpc('delivery_vehiculo_de_pedidos', { p_pedido_ids: ids });
  if (error) return out;
  for (const r of (data ?? []) as Array<Record<string, unknown>>) {
    const row: VehiculoDePedido = {
      pedido_id: String(r.pedido_id),
      vehiculo_id: (r.vehiculo_id as string | null) ?? null,
      vehiculo_etiqueta: (r.vehiculo_etiqueta as string | null) ?? null,
      vehiculo_placa: (r.vehiculo_placa as string | null) ?? null,
      vehiculo_icono: (r.vehiculo_icono as string | null) ?? null,
      vehiculo_color: (r.vehiculo_color as string | null) ?? null,
      tipo_vehiculo_nombre: (r.tipo_vehiculo_nombre as string | null) ?? null,
      tipo_requerido_id: (r.tipo_requerido_id as string | null) ?? null,
      tipo_requerido_nombre: (r.tipo_requerido_nombre as string | null) ?? null,
    };
    out.set(row.pedido_id, row);
  }
  return out;
}

export async function cambiarVehiculoPedido(pedidoId: string, vehiculoId: string): Promise<void> {
  const { error } = await supabase.rpc('delivery_cambiar_vehiculo', { p_pedido_id: pedidoId, p_vehiculo_id: vehiculoId });
  if (error) throw err(error, 'No se pudo cambiar el vehículo.');
}

export async function setTipoVehiculoPedido(pedidoId: string, tipoId: string | null): Promise<void> {
  const { error } = await supabase.rpc('delivery_pedido_tipo_vehiculo', { p_pedido_id: pedidoId, p_tipo_id: tipoId });
  if (error) throw err(error, 'No se pudo actualizar el tipo de vehículo.');
}

export async function registrarEventoChatDelivery(
  ordenId: string,
  evento: string,
  texto: string,
  meta: Record<string, unknown> = {},
): Promise<void> {
  const { error } = await supabase.rpc('delivery_evento_chat', {
    p_orden_id: ordenId,
    p_evento: evento,
    p_texto: texto,
    p_meta: meta,
  });
  if (error) throw err(error, 'No se pudo registrar el evento en el chat.');
}

export async function guardarTipoVehiculo(input: Partial<TipoVehiculo> & { nombre: string }): Promise<string> {
  const { data, error } = await supabase.rpc('delivery_tipo_guardar', {
    p_id: input.id ?? null,
    p_nombre: input.nombre,
    p_icono: input.icono ?? '🚚',
    p_orden: input.orden ?? 0,
    p_activo: input.activo ?? true,
  });
  if (error) throw err(error, 'No se pudo guardar el tipo.');
  return String(data);
}

export async function eliminarTipoVehiculo(id: string): Promise<void> {
  const { error } = await supabase.rpc('delivery_tipo_eliminar', { p_id: id });
  if (error) throw err(error, 'No se pudo eliminar el tipo.');
}

export async function guardarGrupoVehiculo(input: Partial<GrupoVehiculo> & { nombre: string }): Promise<string> {
  const { data, error } = await supabase.rpc('delivery_grupo_guardar', {
    p_id: input.id ?? null,
    p_nombre: input.nombre,
    p_color: input.color ?? '#38bdf8',
    p_descripcion: input.descripcion ?? null,
  });
  if (error) throw err(error, 'No se pudo guardar el grupo.');
  return String(data);
}

export async function eliminarGrupoVehiculo(id: string): Promise<void> {
  const { error } = await supabase.rpc('delivery_grupo_eliminar', { p_id: id });
  if (error) throw err(error, 'No se pudo eliminar el grupo.');
}

export async function guardarVehiculo(input: Partial<VehiculoDelivery>): Promise<string> {
  const { data, error } = await supabase.rpc('delivery_vehiculo_guardar', {
    p_id: input.id ?? null,
    p_flota: input.flota ?? 'delivery',
    p_tipo_id: input.tipo_id ?? null,
    p_grupo_id: input.grupo_id ?? null,
    p_placa: input.placa ?? null,
    p_marca: input.marca ?? null,
    p_modelo: input.modelo ?? null,
    p_capacidad: input.capacidad ?? null,
    p_icono: input.icono ?? null,
    p_color: input.color ?? null,
    p_etiqueta_mapa: input.etiqueta_mapa ?? null,
    p_conductor_habitual_email: input.conductor_habitual_email ?? null,
    p_estado: input.estado ?? 'disponible',
    p_notas: input.notas ?? null,
    p_origen: input.origen ?? 'delivery',
    p_maquinaria_equipo_id: input.maquinaria_equipo_id ?? null,
    p_activo: input.activo ?? true,
  });
  if (error) throw err(error, 'No se pudo guardar el vehículo.');
  return String(data);
}

export async function eliminarVehiculo(id: string): Promise<void> {
  const { error } = await supabase.rpc('delivery_vehiculo_eliminar', { p_id: id });
  if (error) throw err(error, 'No se pudo eliminar el vehículo.');
}

export async function registrarVehiculo(input: {
  vehiculoId: string; pedidoId?: string | null; odometro?: number | null; litros?: number | null; monto?: number | null; moneda?: string; nota?: string | null;
}): Promise<string> {
  const { data, error } = await supabase.rpc('delivery_registrar_vehiculo_registro', {
    p_vehiculo_id: input.vehiculoId,
    p_pedido_id: input.pedidoId ?? null,
    p_odometro: input.odometro ?? null,
    p_litros: input.litros ?? null,
    p_monto: input.monto ?? null,
    p_moneda: input.moneda ?? 'USD',
    p_nota: input.nota ?? null,
  });
  if (error) throw err(error, 'No se pudo guardar el registro.');
  return String(data);
}

export async function listRegistrosVehiculo(vehiculoId: string): Promise<RegistroVehiculo[]> {
  const { data, error } = await supabase.rpc('delivery_registros_vehiculo', { p_vehiculo_id: vehiculoId, p_desde: null, p_hasta: null });
  if (error) throw err(error, 'No se pudieron leer los registros.');
  return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    id: String(r.id),
    vehiculo_id: String(r.vehiculo_id),
    pedido_id: (r.pedido_id as string | null) ?? null,
    odometro: n(r.odometro),
    litros: n(r.litros),
    monto: n(r.monto),
    moneda: String(r.moneda ?? 'USD'),
    nota: (r.nota as string | null) ?? null,
    registrado_por_email: (r.registrado_por_email as string | null) ?? null,
    created_at: String(r.created_at),
  }));
}

/** Catálogo completo para el panel y el selector, en vivo. */
export function useVehiculosDelivery(flota?: CanalDelivery) {
  const [vehiculos, setVehiculos] = useState<VehiculoDelivery[]>([]);
  const [tipos, setTipos] = useState<TipoVehiculo[]>([]);
  const [grupos, setGrupos] = useState<GrupoVehiculo[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  const recargar = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    let vivo = true;
    setCargando(true);
    Promise.all([listVehiculos(flota), listTiposVehiculo(), listGruposVehiculo()])
      .then(([v, t, g]) => {
        if (!vivo) return;
        setVehiculos(v);
        setTipos(t);
        setGrupos(g);
        setError(null);
      })
      .catch((e: unknown) => { if (vivo) setError(e instanceof Error ? e.message : 'No se pudo cargar el catálogo.'); })
      .finally(() => { if (vivo) setCargando(false); });
    return () => { vivo = false; };
  }, [flota, tick]);

  useRealtime(['delivery_vehiculos', 'delivery_tipos_vehiculo', 'delivery_grupos', 'delivery_pedidos'], recargar);

  return { vehiculos, tipos, grupos, cargando, error, recargar };
}
