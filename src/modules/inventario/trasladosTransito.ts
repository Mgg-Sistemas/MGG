import { supabase } from '@/shared/lib/supabase';
import { nombreAlmacenVisible } from './sectorizacion';
import { fechaHoraVE } from './inventarioTelefono';
import { lineasRecepcionTraslado, type ConteoTraslado, type MaterialTraslado } from './recepcionDetalleTraslado';

export interface TrasladoTransito {
  id: string;
  codigo: string;
  origen: string;
  destino: string;
  items: MaterialTraslado[];
  nota: string | null;
  estado: 'en_transito' | 'recibido' | 'anulado';
  resultado: ConteoTraslado[] | null;
  enviado_por_nombre: string | null;
  recibido_por_nombre: string | null;
  created_at: string;
  recibido_en: string | null;
  nota_recepcion: string | null;
}

export async function enviarTrasladoTransito(input: {
  origen: string; destino: string; items: { producto_id: string; cantidad: number }[]; nota: string; actor_name: string | null;
}): Promise<TrasladoTransito> {
  const { data, error } = await supabase.rpc('traslado_transito_enviar', { p: input });
  if (error) throw new Error(error.message);
  return data as TrasladoTransito;
}

export async function recibirTrasladoTransito(id: string, conteos: ConteoTraslado[], nota: string, actorName: string | null): Promise<TrasladoTransito> {
  const { data, error } = await supabase.rpc('traslado_transito_recibir_detalle', {
    p_id: id, p: { conteos, nota, actor_name: actorName },
  });
  if (error) throw new Error(error.message);
  return data as TrasladoTransito;
}

export async function anularTrasladoTransito(id: string, motivo: string, actorName: string | null): Promise<void> {
  const { error } = await supabase.rpc('traslado_transito_anular', { p_id: id, p_motivo: motivo, p_actor_name: actorName });
  if (error) throw new Error(error.message);
}

export async function trasladosPendientes(almacen: string, modo: 'origen' | 'destino'): Promise<TrasladoTransito[]> {
  const { data, error } = await supabase.from('traslados_transito').select('*')
    .eq(modo, almacen).eq('estado', 'en_transito').order('created_at');
  if (error) throw new Error(error.message);
  return (data ?? []) as TrasladoTransito[];
}

export function mensajeTrasladoEnCamino(t: TrasladoTransito): string {
  return [
    '🚚 *TRASLADO EN CAMINO*',
    `🔖 *N°:* ${t.codigo}`,
    `📤 *Sale de:* ${nombreAlmacenVisible(t.origen)}`,
    `📥 *Va a:* ${nombreAlmacenVisible(t.destino)} (pendiente por recibir)`,
    '',
    ...t.items.map((m, i) => `${i + 1}. ${m.nombre} · ${m.cantidad} ${m.unidad}`),
    '',
    ...(t.nota ? [`📝 ${t.nota}`] : []),
    `👤 *Envió:* ${t.enviado_por_nombre || '—'} · ${fechaHoraVE(t.created_at)}`,
  ].join('\n');
}

export function mensajeTrasladoRecibido(t: TrasladoTransito): string {
  return [
    '✅ *TRASLADO RECIBIDO*',
    `🔖 *N°:* ${t.codigo}`,
    `📤 *Salió de:* ${nombreAlmacenVisible(t.origen)}`,
    `📥 *Recibido en:* ${nombreAlmacenVisible(t.destino)}`,
    '',
    ...lineasRecepcionTraslado(t.items, t.resultado),
    '',
    ...(t.nota ? [`📝 *Nota del envío:* ${t.nota}`] : []),
    ...(t.nota_recepcion ? [`📝 *Nota de la recepción:* ${t.nota_recepcion}`] : []),
    `👤 *Recibió:* ${t.recibido_por_nombre || '—'} · ${fechaHoraVE(t.recibido_en)}`,
  ].join('\n');
}
