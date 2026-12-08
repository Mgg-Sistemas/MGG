/* ============================================================
   Mineral Group Guayana · Retenciones · «No aplica» por impuesto (D48)

   Marcar que a un impuesto de una compra no le corresponde retención NO es
   una retención en 0: no gasta número de comprobante ni pide N° de factura.
   Es una decisión «no_aplica» (R7) sobre el documento fiscal de la compra;
   si la compra aún no tiene documento, se registra solo el documento (R10,
   solo_documento) y sobre él la decisión.
   ============================================================ */
import { supabase } from '@/shared/lib/supabase';
import { tablaDisponible, regimenPorEmpresaDisponible } from './disponibilidad';
import { errorRetencion } from './erroresRetencion';
import { pFacturaDe } from './retencionFacturas.repository';
import { tipoDeGt } from './retencionesFiscal.repository';
import type { TipoImpuesto } from './retencionesCalculo';
import type { FacturaBuzon } from '@/modules/retenciones/facturasBuzon.repository';
import { documentosDeBuzon, referenciaBuzon } from './documentosBuzon.repository';

const V_POR_ORIGEN = 'retencion_documentos_por_origen';

/** R10 aplicado: factura sola y buscador (la vista de resumen solo existe desde R10). */
export const noAplicaDisponible = () => tablaDisponible('retencion_facturas_resumen');

/** Los impuestos marcados «no aplica», por id de la orden o compra: se suman a lo ya cargado en «Por realizar». */
export async function noAplicaPorOrden(
  ordenIds: string[],
  origenTipo?: 'oc' | 'compra_directa' | 'servicio_directo',
): Promise<Map<string, Set<TipoImpuesto>>> {
  const out = new Map<string, Set<TipoImpuesto>>();
  if (!ordenIds.length || !(await noAplicaDisponible())) return out;
  let q = supabase.from(V_POR_ORIGEN).select('origen_id, decisiones').in('origen_id', ordenIds);
  if (origenTipo) q = q.eq('origen_tipo', origenTipo);
  const { data, error } = await q;
  if (error) throw errorRetencion(error, 'No se pudieron leer las decisiones de «no aplica».');
  for (const r of (data ?? []) as { origen_id: string; decisiones: Record<string, string> | null }[]) {
    for (const [clave, decision] of Object.entries(r.decisiones ?? {})) {
      if (decision !== 'no_aplica') continue;
      const s = out.get(r.origen_id) ?? new Set<TipoImpuesto>();
      s.add(tipoDeGt(clave));
      out.set(r.origen_id, s);
    }
  }
  return out;
}

/**
 * Los impuestos que la empresa practica a esa fecha, según su Régimen (L6), leídos de
 * la RPC retencion_empresa_practica. Sin R10 devuelve null: la pantalla usa la ficha/config local.
 */
export async function impuestosQuePractica(claves: string[], fecha: string, empresaId?: string | null): Promise<Set<string> | null> {
  if (!(await noAplicaDisponible())) return null;
  const porEmpresa = !!empresaId && (await regimenPorEmpresaDisponible());
  const res = await Promise.all(
    claves.map(async (c) => {
      const args = porEmpresa ? { p_empresa: empresaId, p_impuesto: c, p_fecha: fecha } : { p_impuesto: c, p_fecha: fecha };
      const { data, error } = await supabase.rpc('retencion_empresa_practica', args);
      if (error) throw errorRetencion(error, 'No se pudo leer el régimen de la empresa.');
      return data === true ? c : null;
    }),
  );
  return new Set(res.filter((c): c is string => !!c));
}

export interface NoAplicaNuevo {
  ordenId: string;
  origenTipo?: 'oc' | 'compra_directa' | 'servicio_directo';
  proveedorId: string | null;
  proveedorNombre: string | null;
  moneda: string;
  total: number | null;
  /** Clave del impuesto en la base: IVA, ISLR, MUNICIPAL… */
  impuestoClave: string;
  impuestoClaves?: string[];
  buzon?: FacturaBuzon;
  empresaId?: string;
  fechaDocumento?: string | null;
  /** Un motivo de la lista (Parámetros › Motivos) o, si no hay, el texto escrito. */
  motivoId: string | null;
  motivoTexto: string | null;
  detalle: string | null;
  actor: string;
  actorName?: string | null;
}

/** El documento fiscal practicado de la orden o compra, si ya existe. */
async function documentoDeOrden(
  ordenId: string,
  origenTipo: 'oc' | 'compra_directa' | 'servicio_directo' = 'oc',
): Promise<string | null> {
  const { data, error } = await supabase
    .from(V_POR_ORIGEN)
    .select('documento_id')
    .eq('origen_tipo', origenTipo)
    .eq('origen_id', ordenId)
    .eq('rol', 'practicada')
    .limit(1);
  if (error) throw errorRetencion(error, 'No se pudo leer el documento de la compra.');
  return (data?.[0] as { documento_id?: string } | undefined)?.documento_id ?? null;
}

/** Marca «no aplica» un impuesto de una orden o compra. Devuelve el id del documento. */
export async function marcarNoAplica(n: NoAplicaNuevo): Promise<string> {
  if (!n.motivoId && !n.motivoTexto?.trim()) throw new Error('Indica el motivo: por qué no corresponde retener.');
  const claves = [...new Set(n.impuestoClaves ?? [n.impuestoClave])];
  if (!claves.length) throw new Error('Elige al menos un impuesto pendiente.');
  const origenTipo = n.origenTipo ?? 'oc';
  let documentoId = n.buzon
    ? (await documentosDeBuzon([n.buzon.id])).get(n.buzon.id)?.documentoId ?? null
    : await documentoDeOrden(n.ordenId, origenTipo);
  if (!documentoId) {
    // Sin factura registrada: se registra solo el documento (sin número de comprobante ni N° de factura).
    const { data, error } = await supabase.rpc('retencion_factura_registrar', {
      p_factura: {
        ...pFacturaDe({
          direccion: 'practicada',
          docKind: n.buzon ? 'manual' : origenTipo,
          docId: n.ordenId,
          contraparteId: n.proveedorId,
          contraparteNombre: n.proveedorNombre,
          moneda: n.moneda,
          facturaTotal: n.total,
          actor: n.actor,
          actorName: n.actorName,
          empresaId: n.buzon?.empresaId ?? n.empresaId,
          facturaFecha: n.fechaDocumento?.slice(0, 10) || undefined,
          ...(n.buzon
            ? {
                contraparteRif: n.buzon.proveedorRif,
                facturaNro: n.buzon.facturaNumero,
                facturaControl: n.buzon.facturaControl,
                facturaFecha: n.buzon.facturaFecha,
                tasa: n.buzon.tasa,
                nota: referenciaBuzon(n.buzon.id),
              }
            : {}),
        }),
        solo_documento: true,
      },
      p_lineas: [],
    });
    if (error) throw errorRetencion(error, 'No se pudo registrar el documento de la compra.');
    documentoId = String((data as { factura?: { id?: string } } | null)?.factura?.id ?? '') || null;
    if (!documentoId) throw new Error('La base no devolvió el documento registrado.');
  }
  const decisiones = claves.map((clave) => ({
    documento_id: documentoId,
    impuesto_clave: clave,
    decision: 'no_aplica',
    motivo_id: n.motivoId,
    motivo_texto: n.motivoId ? null : n.motivoTexto?.trim() || null,
    detalle: n.detalle?.trim() || null,
    actualizado_por: n.actor,
  }));
  const { data: guardadas, error } = await supabase
    .from('retencion_decisiones')
    .insert(decisiones.length === 1 ? decisiones[0] : decisiones)
    .select('id');
  if (error) {
    if (error.code === '23505') throw new Error('Ese impuesto ya tiene una decisión en esta compra.');
    throw errorRetencion(error, 'No se pudo guardar el «no aplica».');
  }
  if (guardadas?.length !== claves.length) {
    throw new Error('No se confirmó el guardado de «no aplica». Revisa tus permisos y vuelve a consultar la factura.');
  }
  return documentoId;
}
