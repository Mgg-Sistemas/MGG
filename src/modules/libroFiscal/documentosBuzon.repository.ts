import { supabase } from '@/shared/lib/supabase';
import { tablaDisponible } from './disponibilidad';
import { errorRetencion } from './erroresRetencion';
import { aFacturaResumen, type FacturaResumen } from './facturasResumen.repository';

/** Enlace usado también por el registro del buzón; no depende del N° de factura, que es opcional. */
export const referenciaBuzon = (id: string) => `Procedente de Buzón Móvil (ID: ${id})`;

export async function documentosDeBuzon(ids: string[]): Promise<Map<string, FacturaResumen>> {
  const out = new Map<string, FacturaResumen>();
  if (!ids.length) return out;
  for (let i = 0; i < ids.length; i += 40) {
    const grupo = ids.slice(i, i + 40);
    if (grupo.some((id) => !/^[a-zA-Z0-9-]+$/.test(id))) {
      throw new Error('La referencia de la factura del buzón no es válida.');
    }
    if (await tablaDisponible('retencion_documentos')) {
      const { data: docs, error } = await supabase
        .from('retencion_documentos')
        .select('id, nota')
        .eq('rol', 'practicada')
        .or(grupo.map((id) => `nota.like."*${referenciaBuzon(id)}*"`).join(','));
      if (error) throw errorRetencion(error, 'No se pudieron leer los documentos del buzón.');
      if (!docs?.length) continue;
      const { data, error: err } = await supabase
        .from('retencion_facturas_resumen')
        .select('*')
        .in('documento_id', docs.map((d) => d.id));
      if (err) throw errorRetencion(err, 'No se pudieron leer las decisiones de las facturas del buzón.');
      for (const d of docs) {
        const id = grupo.find((gid) => String(d.nota ?? '').includes(referenciaBuzon(gid)));
        const resumen = data?.find((r) => r.documento_id === d.id);
        if (id && resumen) out.set(id, aFacturaResumen(resumen));
      }
      continue;
    }

    // Compatibilidad esquema nativo MGG (cuando retencion_documentos no está en BD)
    const { data: rets, error: errRet } = await supabase
      .from('retenciones')
      .select('id, tipo, monto_retenido, observacion, empresa_id, moneda, base_imponible, factura_numero, factura_control, factura_fecha, contraparte_nombre, contraparte_rif, tasa, created_at')
      .eq('direccion', 'practicada')
      .eq('anulada', false)
      .or(grupo.map((gid) => `observacion.like."*${referenciaBuzon(gid)}*"`).join(','));
    if (errRet) throw errorRetencion(errRet, 'No se pudieron leer las retenciones del buzón.');
    for (const r of (rets ?? []) as Record<string, unknown>[]) {
      const gid = grupo.find((id) => String(r.observacion ?? '').includes(referenciaBuzon(id)));
      if (!gid) continue;
      const clave = String(r.tipo ?? '').toUpperCase();
      const prev = out.get(gid);
      if (prev) {
        prev.decisiones[clave] = 'retenida';
        const actual = prev.retenido[clave] ?? { lineas: 0, monto: 0, montoBs: null, estados: [] };
        prev.retenido[clave] = {
          ...actual,
          lineas: actual.lineas + 1,
          monto: actual.monto + Number(r.monto_retenido ?? 0),
          estados: [...new Set([...actual.estados, 'emitida'])],
        };
        continue;
      }
      out.set(
        gid,
        aFacturaResumen({
          documento_id: String(r.id),
          empresa_id: r.empresa_id ?? null,
          rol: 'practicada',
          moneda: r.moneda ?? 'Bs',
          factura_nro: r.factura_numero ?? null,
          factura_control: r.factura_control ?? null,
          factura_fecha: r.factura_fecha ?? null,
          razon_social: r.contraparte_nombre ?? null,
          rif: r.contraparte_rif ?? null,
          tasa: r.tasa ?? null,
          factura_total: r.base_imponible ?? null,
          decisiones: { [clave]: 'retenida' },
          retenido: { [clave]: { lineas: 1, monto: Number(r.monto_retenido ?? 0), monto_bs: null, estados: ['emitida'] } },
          created_at: r.created_at ?? null,
        }),
      );
    }
  }
  return out;
}
