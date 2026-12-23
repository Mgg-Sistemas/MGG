/* ============================================================
   MGG · Cocina · Reportes de diferencia de stock (Teléfono → PC)
   Permite que el cocinero marque desde el teléfono un artículo cuyo
   stock en sistema no coincide con la existencia real, notificando
   de inmediato a los analistas de Cocina.
   ============================================================ */
import { supabase } from '@/shared/lib/supabase';
import { push } from '@/modules/notificaciones/notif.repository';
import { num } from '@/shared/lib/format';
import type { Producto } from '@/shared/lib/types';

const TABLE = 'cocina_reportes_stock';

export interface ReporteStockDiferencia {
  id: string;
  producto_id: string;
  sku: string;
  nombre: string;
  unidad?: string | null;
  stock_sistema: number;
  cantidad_real?: number | null;
  nota?: string | null;
  estado: 'pendiente' | 'atendido' | 'retirado';
  resolucion?: 'ajustado' | 'atendido' | 'retirado' | null;
  reportado_por?: string | null;
  reportado_por_nombre?: string | null;
  reportado_en: string;
  atendido_por?: string | null;
  atendido_en?: string | null;
}

export async function reportarDiferenciaStock(input: {
  producto: Producto;
  cantidadReal?: number | null;
  nota?: string | null;
  actor: string;
  actorName?: string | null;
}): Promise<{ guardadoEnTabla: boolean; reporte: ReporteStockDiferencia | null }> {
  const p = input.producto;
  const stockSistema = Number(p.stock) || 0;
  const real = input.cantidadReal != null && !Number.isNaN(Number(input.cantidadReal))
    ? Number(input.cantidadReal)
    : null;
  const nota = input.nota?.trim() || null;
  const und = p.unidad ? ` ${p.unidad}` : '';

  let guardadoEnTabla = false;
  let reporte: ReporteStockDiferencia | null = null;
  try {
    const { data, error } = await supabase
      .from(TABLE)
      .insert({
        producto_id: p.id,
        sku: p.sku,
        nombre: p.nombre,
        unidad: p.unidad ?? null,
        stock_sistema: stockSistema,
        cantidad_real: real,
        nota,
        reportado_por: input.actor,
        reportado_por_nombre: input.actorName ?? null,
      })
      .select('*')
      .single();
    if (!error && data) {
      guardadoEnTabla = true;
      reporte = data as ReporteStockDiferencia;
    }
  } catch {
    /* Si la tabla aún no existe, el aviso push/campana igual se envía */
  }

  const detalleReal = real != null ? ` · real: ${num(real)}${und}` : '';
  const detalleNota = nota ? ` · ${nota}` : '';
  const quien = input.actorName?.trim() || input.actor;

  await push({
    destino: 'all',
    kind: 'warning',
    title: `⚠ Stock de Cocina no coincide · ${p.nombre}`,
    message: `${quien} reportó diferencia en ${p.nombre} (${p.sku}): sistema ${num(stockSistema)}${und}${detalleReal}${detalleNota}.`,
    link: '#/app/cocina',
    dedup_key: `cocina-stock-dif-${p.id}`,
  });

  return { guardadoEnTabla, reporte };
}

export async function listReportesStockPendientes(): Promise<ReporteStockDiferencia[]> {
  const { data, error } = await supabase
    .from(TABLE)
    .select('*')
    .eq('estado', 'pendiente')
    .order('reportado_en', { ascending: false });
  if (error) throw error;
  return (data ?? []) as ReporteStockDiferencia[];
}

export async function marcarReporteStockAtendido(
  id: string,
  actor: string,
  resolucion: 'atendido' | 'ajustado' = 'atendido',
): Promise<void> {
  const { error } = await supabase
    .from(TABLE)
    .update({
      estado: 'atendido',
      resolucion,
      atendido_por: actor,
      atendido_en: new Date().toISOString(),
    })
    .eq('id', id);
  if (error) throw error;
}

export async function retirarReporteStock(id: string, actor: string): Promise<void> {
  const { error } = await supabase
    .from(TABLE)
    .update({
      estado: 'retirado',
      resolucion: 'retirado',
      atendido_por: actor,
      atendido_en: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('estado', 'pendiente');
  if (error) throw error;
}
