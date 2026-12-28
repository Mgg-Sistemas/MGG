import { supabase } from '@/shared/lib/supabase';

export async function resolverSolicitudVacacional(
  id: string,
  estado: 'aprobada' | 'rechazada',
  nota: string | null | undefined,
  responsable: string,
): Promise<void> {
  const registro = (estado === 'aprobada' ? 'Aprobada' : 'Rechazada') + ' por ' + responsable + ' · ' + new Date().toISOString();
  const { data, error } = await supabase.from('rrhh_eventos')
    .update({ estado, descripcion: [nota?.trim(), registro].filter(Boolean).join('\n') })
    .eq('id', id).eq('tipo', 'vacacion').eq('estado', 'solicitada').eq('procesada', false)
    .select('id').maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('La solicitud ya fue revisada o no tienes permiso para modificarla.');
}

export async function editarSolicitudVacacional(
  id: string,
  cambios: { fecha_desde: string; fecha_hasta: string; dias: number; descripcion: string | null },
): Promise<void> {
  const { data, error } = await supabase.from('rrhh_eventos')
    .update(cambios).eq('id', id).eq('tipo', 'vacacion').eq('estado', 'solicitada').eq('procesada', false)
    .select('id').maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('La solicitud ya fue revisada o no tienes permiso para modificarla.');
}
