/* ============================================================
   Control de Maquinaria · Repositorio del Reporte Dinámico de Bitácora
   Carga en paralelo equipos, bitácora, órdenes de servicio, compras
   (ordenes + servicios_directos), entregas de almacén, movimientos de
   Tesorería, proveedores, lecturas vigentes, históricos cargados y
   anclas de correlativos (SRV-XXX / COD-XXX) sincronizadas.
   ============================================================ */

import { supabase } from '@/shared/lib/supabase';
import { resolverQuien } from '@/shared/lib/directorioUsuarios';
import { listEquipos, type MaquinariaEquipo } from './maquinariaEquipos.repository';
import type { MantenimientoMaquinaria } from './maquinariaMant.repository';
import { lecturasVigentesPorEquipo, listOrdenesServicio, type LecturaVigente, type OrdenServicio } from './flota.repository';
import {
  recolectarRegistrosSincronizados,
  type AnclaCorrelativoCruda,
  type ContextoEnsamblajeBitacora,
  type EntregaAlmacenCruda,
  type FacturaAdjunto,
  type HistoricoBitacoraCrudo,
  type HistoricoBitacoraItemCrudo,
  type MovimientoCajaCrudo,
  type OrdenCrudaBitacora,
  type ServicioDirectoCrudo,
  type TipoReporteBitacora,
} from './reporteDinamicoBitacora';

const BUCKET_FACTURAS_HISTORICO = 'maquinaria-bitacora-facturas';

/**
 * Carga todo el contexto cruzado (Maquinaria + Compras + Tesorería + Históricos + Correlativos).
 * Siempre carga el universo completo para que los correlativos globales SRV-001… / COD-001…
 * sean 100% consistentes entre la vista 1 a 1 y la vista de Todos los equipos.
 */
export async function cargarContextoReporteDinamicoBitacora(): Promise<ContextoEnsamblajeBitacora> {
  const [
    equipos,
    resolverNombre,
    mantenimientos,
    ordenesServicio,
    lecturasPorEquipo,
    entregasAlmacen,
    cajasRes,
    serviciosDirectosRes,
    historicos,
    anclasCorrelativo,
  ] = await Promise.all([
    listEquipos(),
    resolverQuien(),
    (async () => {
      const { data, error } = await supabase
        .from('maquinaria_mantenimientos')
        .select('*')
        .order('fecha', { ascending: false })
        .order('created_at', { ascending: false });
      if (error) return [] as MantenimientoMaquinaria[];
      return (data ?? []) as MantenimientoMaquinaria[];
    })(),
    listOrdenesServicio().catch(() => [] as OrdenServicio[]),
    lecturasVigentesPorEquipo().catch(() => new Map<string, LecturaVigente>()),
    (async () => {
      const { data, error } = await supabase
        .from('maquinaria_entregas_almacen')
        .select('id, codigo, equipo_id, ref_codigo, almacen, items, entregado_por, entregado_por_nombre, created_at')
        .order('created_at', { ascending: false });
      if (error) return [] as EntregaAlmacenCruda[];
      return (data ?? []) as EntregaAlmacenCruda[];
    })(),
    supabase.from('cajas').select('id, nombre').then((r) => (r.data ?? []) as Array<{ id: string; nombre: string }>, () => []),
    (async () => {
      const { data, error } = await supabase
        .from('servicios_directos')
        .select('*')
        .neq('estado', 'anulada')
        .order('created_at', { ascending: false });
      if (error) return [] as ServicioDirectoCrudo[];
      return ((data ?? []) as unknown as ServicioDirectoCrudo[]).filter((sd) => !sd.eliminado_en);
    })(),
    (async () => {
      const { data, error } = await supabase
        .from('maquinaria_bitacora_historicos')
        .select('*')
        .order('fecha', { ascending: true })
        .order('created_at', { ascending: true });
      if (error) return [] as HistoricoBitacoraCrudo[];
      return (data ?? []) as unknown as HistoricoBitacoraCrudo[];
    })(),
    (async () => {
      const { data, error } = await supabase
        .from('maquinaria_bitacora_correlativos')
        .select('registro_key, tipo_reporte, correlativo_num');
      if (error) return [] as AnclaCorrelativoCruda[];
      return (data ?? []) as unknown as AnclaCorrelativoCruda[];
    })(),
  ]);

  const ordenIdsDeOs = [...new Set(ordenesServicio.map((o) => o.orden_compra_id).filter(Boolean))] as string[];
  const ordenesMap = new Map<string, OrdenCrudaBitacora>();

  const promesasOrdenes: Promise<OrdenCrudaBitacora[]>[] = [
    (async () => {
      const { data, error } = await supabase
        .from('ordenes')
        .select('*')
        .not('estado', 'in', '(cancelada,rechazada)')
        .order('created_at', { ascending: false })
        .limit(1200);
      if (error) return [];
      return ((data ?? []) as unknown as OrdenCrudaBitacora[]).filter((o) => {
        if (o.eliminado_en) return false;
        if (ordenIdsDeOs.includes(o.id)) return true;
        const items = Array.isArray(o.items) ? o.items : [];
        return items.some((it) => !!it.equipo_id);
      });
    })(),
  ];

  for (let i = 0; i < ordenIdsDeOs.length; i += 100) {
    const lote = ordenIdsDeOs.slice(i, i + 100);
    promesasOrdenes.push(
      (async () => {
        const { data, error } = await supabase
          .from('ordenes')
          .select('*')
          .in('id', lote);
        if (error) return [];
        return ((data ?? []) as unknown as OrdenCrudaBitacora[]).filter((o) => !o.eliminado_en);
      })(),
    );
  }

  for (const lista of await Promise.all(promesasOrdenes)) {
    for (const o of lista) ordenesMap.set(o.id, o);
  }

  const ordenesCompra = [...ordenesMap.values()];

  const provIds = [...new Set([
    ...ordenesCompra.map((o) => o.proveedor_id),
    ...serviciosDirectosRes.map((sd) => sd.proveedor_id),
  ].filter(Boolean))] as string[];

  const ordenIds = ordenesCompra.map((o) => o.id);
  const cajaMovIds = [...new Set([
    ...ordenesCompra.map((o) => o.caja_mov_id),
    ...serviciosDirectosRes.map((sd) => sd.caja_mov_id),
  ].filter(Boolean))] as string[];

  const [proveedoresPorId, movimientosCaja] = await Promise.all([
    (async () => {
      const m = new Map<string, string>();
      for (let i = 0; i < provIds.length; i += 120) {
        const { data } = await supabase.from('proveedores').select('id, nombre').in('id', provIds.slice(i, i + 120));
        for (const p of (data ?? []) as Array<{ id: string; nombre: string }>) m.set(p.id, p.nombre);
      }
      return m;
    })(),
    (async () => {
      const porId = new Map<string, MovimientoCajaCrudo>();
      const colsMov = 'id, caja_id, tipo, monto, moneda, motivo, cuenta, beneficiario, ref_orden_id, nota_entrega, gasto_correlativo, at';
      for (let i = 0; i < ordenIds.length; i += 100) {
        const { data } = await supabase.from('movimientos_caja').select(colsMov).in('ref_orden_id', ordenIds.slice(i, i + 100));
        for (const mc of (data ?? []) as MovimientoCajaCrudo[]) porId.set(mc.id, mc);
      }
      for (let i = 0; i < cajaMovIds.length; i += 100) {
        const { data } = await supabase.from('movimientos_caja').select(colsMov).in('id', cajaMovIds.slice(i, i + 100));
        for (const mc of (data ?? []) as MovimientoCajaCrudo[]) porId.set(mc.id, mc);
      }
      return [...porId.values()];
    })(),
  ]);

  const cajasPorId = new Map(cajasRes.map((c) => [c.id, c.nombre]));
  const equiposLista: MaquinariaEquipo[] = equipos;

  return {
    equipos: equiposLista,
    mantenimientos,
    ordenesServicio,
    ordenesCompra,
    serviciosDirectos: serviciosDirectosRes,
    entregasAlmacen,
    movimientosCaja,
    historicos,
    anclasCorrelativo,
    cajasPorId,
    proveedoresPorId,
    lecturasPorEquipo,
    resolverNombre,
  };
}

/** Genera una URL firmada temporal (10 min) para abrir la factura o comprobante en vista previa. */
export async function obtenerUrlFacturaBitacora(adj: FacturaAdjunto): Promise<string> {
  const { data, error } = await supabase.storage.from(adj.bucket).createSignedUrl(adj.path, 60 * 10);
  if (error || !data?.signedUrl) {
    throw error ?? new Error('No se pudo obtener la vista previa de la factura.');
  }
  return data.signedUrl;
}

/* ───────────── Carga / edición de históricos + sincronización de correlativos ───────────── */

export interface GuardarHistoricoBitacoraInput {
  id?: string;
  tipo_reporte: TipoReporteBitacora;
  equipo_id: string;
  fecha: string;
  correlativo_num?: number | null;
  correlativo_fijo?: boolean;
  tipo_mantenimiento?: string | null;
  servicio_realizado?: string | null;
  taller_o_mecanico?: string | null;
  proveedor?: string | null;
  solicitado_por?: string | null;
  analista_solicitud?: string | null;
  costo?: number | null;
  costo_bs?: number | null;
  moneda?: string;
  datos_pago?: string | null;
  numero_comprobante?: string | null;
  numero_factura?: string | null;
  kilometraje?: number | null;
  horometro?: number | null;
  fecha_proximo_mantenimiento?: string | null;
  items?: HistoricoBitacoraItemCrudo[];
  factura_bucket?: string | null;
  factura_path?: string | null;
  factura_nombre?: string | null;
  notas?: string | null;
  created_by?: string | null;
  actor_name?: string | null;
}

/** Sube un archivo PDF o imagen de factura para un registro histórico. */
export async function subirFacturaHistoricoBitacora(
  equipoId: string,
  file: File,
): Promise<{ bucket: FacturaAdjunto['bucket']; path: string; nombre: string }> {
  const ext = (file.name.split('.').pop() || 'pdf').toLowerCase().replace(/[^a-z0-9]/g, '');
  const limpio = file.name.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 80);
  const path = `${equipoId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${limpio || `factura.${ext}`}`;
  const { error } = await supabase.storage
    .from(BUCKET_FACTURAS_HISTORICO)
    .upload(path, file, { upsert: false, contentType: file.type || undefined });
  if (error) throw error;
  return { bucket: BUCKET_FACTURAS_HISTORICO, path, nombre: file.name };
}

/**
 * Sincroniza en base de datos los códigos correlativos (`SRV-XXX` / `COD-XXX`) de todos los
 * registros históricos afectados después de insertar, editar o eliminar un registro o modificar
 * cualquier correlativo.
 */
export async function sincronizarCorrelativosHistoricosEnBD(
  ctxActualizado: ContextoEnsamblajeBitacora,
  tipoReporte: TipoReporteBitacora,
): Promise<void> {
  const { mantenimientos, repuestos } = recolectarRegistrosSincronizados(ctxActualizado);
  const lista = tipoReporte === 'mantenimiento_servicio' ? mantenimientos : repuestos;
  const originales = new Map((ctxActualizado.historicos ?? []).map((h) => [h.id, h]));

  const cambios: Array<{ id: string; codigo: string; correlativo_num: number }> = [];
  for (const reg of lista) {
    if (!reg.esHistorico || !reg.historicoId) continue;
    const orig = originales.get(reg.historicoId);
    if (!orig) continue;
    if (orig.codigo !== reg.codigo || orig.correlativo_num !== reg.correlativoNum) {
      cambios.push({ id: reg.historicoId, codigo: reg.codigo, correlativo_num: reg.correlativoNum });
    }
  }

  if (!cambios.length) return;
  await Promise.all(
    cambios.map((c) =>
      supabase
        .from('maquinaria_bitacora_historicos')
        .update({ codigo: c.codigo, correlativo_num: c.correlativo_num, updated_at: new Date().toISOString() })
        .eq('id', c.id),
    ),
  );
}

/** Crea o actualiza un registro histórico y sincroniza automáticamente los correlativos siguientes. */
export async function guardarHistoricoBitacora(
  input: GuardarHistoricoBitacoraInput,
): Promise<ContextoEnsamblajeBitacora> {
  const payload = {
    tipo_reporte: input.tipo_reporte,
    equipo_id: input.equipo_id,
    fecha: input.fecha,
    correlativo_num: input.correlativo_fijo && input.correlativo_num ? input.correlativo_num : null,
    correlativo_fijo: Boolean(input.correlativo_fijo && input.correlativo_num),
    tipo_mantenimiento: input.tipo_mantenimiento?.trim() || null,
    servicio_realizado: input.servicio_realizado?.trim() || null,
    taller_o_mecanico: input.taller_o_mecanico?.trim() || null,
    proveedor: input.proveedor?.trim() || null,
    solicitado_por: input.solicitado_por?.trim() || null,
    analista_solicitud: input.analista_solicitud?.trim() || null,
    costo: input.costo != null && Number.isFinite(input.costo) ? input.costo : null,
    costo_bs: input.costo_bs != null && Number.isFinite(input.costo_bs) ? input.costo_bs : null,
    moneda: input.moneda || 'USD',
    datos_pago: input.datos_pago?.trim() || null,
    numero_comprobante: input.numero_comprobante?.trim() || null,
    numero_factura: input.numero_factura?.trim() || null,
    kilometraje: input.kilometraje != null && Number.isFinite(input.kilometraje) ? input.kilometraje : null,
    horometro: input.horometro != null && Number.isFinite(input.horometro) ? input.horometro : null,
    fecha_proximo_mantenimiento: input.fecha_proximo_mantenimiento?.trim() || null,
    items: input.items ?? [],
    factura_bucket: input.factura_bucket ?? null,
    factura_path: input.factura_path ?? null,
    factura_nombre: input.factura_nombre ?? null,
    notas: input.notas?.trim() || null,
    updated_at: new Date().toISOString(),
  };

  if (input.id) {
    const { error } = await supabase
      .from('maquinaria_bitacora_historicos')
      .update(payload)
      .eq('id', input.id);
    if (error) throw error;
    // Si existía un ancla separada para `hist-<id>`, la limpiamos para que prevalezca el registro
    await supabase.from('maquinaria_bitacora_correlativos').delete().eq('registro_key', `hist-${input.id}`);
  } else {
    const { error } = await supabase
      .from('maquinaria_bitacora_historicos')
      .insert({
        ...payload,
        codigo: '',
        created_by: input.created_by ?? null,
        actor_name: input.actor_name ?? null,
      });
    if (error) throw error;
  }

  const ctx = await cargarContextoReporteDinamicoBitacora();
  await sincronizarCorrelativosHistoricosEnBD(ctx, input.tipo_reporte);
  return cargarContextoReporteDinamicoBitacora();
}

/** Elimina un registro histórico y re-sincroniza automáticamente los correlativos siguientes. */
export async function eliminarHistoricoBitacora(
  historicoId: string,
  tipoReporte: TipoReporteBitacora,
): Promise<ContextoEnsamblajeBitacora> {
  const { error } = await supabase.from('maquinaria_bitacora_historicos').delete().eq('id', historicoId);
  if (error) throw error;
  await supabase.from('maquinaria_bitacora_correlativos').delete().eq('registro_key', `hist-${historicoId}`);
  const ctx = await cargarContextoReporteDinamicoBitacora();
  await sincronizarCorrelativosHistoricosEnBD(ctx, tipoReporte);
  return cargarContextoReporteDinamicoBitacora();
}

/**
 * Modifica (o restablece a automático) el número correlativo de CUALQUIER registro
 * (histórico o en vivo) y sincroniza en cascada todos los registros siguientes.
 */
export async function actualizarCorrelativoRegistro(opts: {
  registroKey: string;
  historicoId: string | null;
  tipoReporte: TipoReporteBitacora;
  correlativoNum: number | null;
  updatedBy?: string | null;
}): Promise<ContextoEnsamblajeBitacora> {
  if (opts.historicoId) {
    const { error } = await supabase
      .from('maquinaria_bitacora_historicos')
      .update({
        correlativo_num: opts.correlativoNum,
        correlativo_fijo: opts.correlativoNum != null && opts.correlativoNum > 0,
        updated_at: new Date().toISOString(),
      })
      .eq('id', opts.historicoId);
    if (error) throw error;
    await supabase.from('maquinaria_bitacora_correlativos').delete().eq('registro_key', opts.registroKey);
  } else if (opts.correlativoNum != null && opts.correlativoNum > 0) {
    const { error } = await supabase
      .from('maquinaria_bitacora_correlativos')
      .upsert(
        {
          registro_key: opts.registroKey,
          tipo_reporte: opts.tipoReporte,
          correlativo_num: opts.correlativoNum,
          updated_by: opts.updatedBy ?? null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'registro_key' },
      );
    if (error) throw error;
  } else {
    const { error } = await supabase
      .from('maquinaria_bitacora_correlativos')
      .delete()
      .eq('registro_key', opts.registroKey);
    if (error) throw error;
  }

  const ctx = await cargarContextoReporteDinamicoBitacora();
  await sincronizarCorrelativosHistoricosEnBD(ctx, opts.tipoReporte);
  return cargarContextoReporteDinamicoBitacora();
}
