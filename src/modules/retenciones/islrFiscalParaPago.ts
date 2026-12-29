import { supabase } from '@/shared/lib/supabase';
import { listRetenciones } from '@/modules/libroFiscal/retencionesFiscal.repository';

export interface IslrFiscalParaPago { porcentaje: number; montoBs: number; montoMoneda: number }

/** Resuelve por vínculo directo o por el origen de la factura. Solo una línea fiscal inequívoca. */
export async function leerIslrFiscalParaPago(id: string, moneda: string, tasaPago?: number | null): Promise<IslrFiscalParaPago | null> {
  const [directas, puente] = await Promise.all([
    listRetenciones({ docId: id, tipo: 'islr', direccion: 'practicada' }),
    supabase.from('retencion_documento_origenes').select('documento_id').eq('orden_id', id),
  ]);
  if (puente.error && !['42P01', 'PGRST205'].includes(puente.error.code)) throw puente.error;
  const docs = [...new Set((puente.data ?? []).map((fila) => String(fila.documento_id)).filter(Boolean))];
  const vinculadas = docs.length ? await listRetenciones({ documentoIds: docs, tipo: 'islr', direccion: 'practicada' }) : [];
  const lineas = [...new Map([...directas, ...vinculadas].filter((r) => !r.anulada).map((r) => [r.id, r])).values()];
  if (lineas.length !== 1) return null;
  const [fiscal] = lineas;
  const montoBs = fiscal.moneda === 'Bs' ? fiscal.montoRetenido : fiscal.montoBs;
  const tasa = Number(tasaPago || fiscal.tasa);
  const montoMoneda = moneda === fiscal.moneda ? fiscal.montoRetenido
    : moneda === 'Bs' ? montoBs
      : montoBs != null && tasa > 0 ? Math.round(montoBs / tasa * 100) / 100 : null;
  return montoBs != null && montoMoneda != null && montoMoneda > 0
    ? { porcentaje: fiscal.porcentaje, montoBs, montoMoneda } : null;
}
