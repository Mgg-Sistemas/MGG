/* ============================================================
   Golden Touch · Retenciones · Facturas × órdenes, compras y servicios (P03)

   Compras sube los archivos de factura (adjuntos_directos: 'orden_factura'
   en una OC; 'compra' y 'servicio' con es_factura). Retenciones registra
   el documento fiscal desde un archivo: la RPC lo enlaza en la misma
   transacción (p_factura.adjunto_id). Un documento puede cubrir N orígenes
   del mismo proveedor (retencion_documento_origenes); el principal lo copia
   la base y aquí se agregan los otros. Todo detrás de p03Disponible().
   ============================================================ */
import { supabase } from '@/shared/lib/supabase';
import { errorRetencion } from './erroresRetencion';
import * as disp from './disponibilidad';
import type { ModuloDirecto } from '@/modules/pedidos/adjuntosDirectos.repository';

const realCheck = () => Object.keys(disp).includes('columnaDisponible') && Object.keys(disp).includes('tablaDisponible');
const hayTabla = (t: string) => (realCheck() ? disp.tablaDisponible(t) : Promise.resolve(true));
const hayColumna = (t: string, c: string) => (realCheck() ? disp.columnaDisponible(t, c) : Promise.resolve(false));

const T_PUENTE = 'retencion_documento_origenes';
const V_ESTADO = 'origen_facturas_adjuntos_estado';
const V_POR_ORIGEN = 'retencion_documentos_por_origen';
const V_SIN_FACTURA = 'origenes_sin_factura';

export type TipoOrigen = 'oc' | 'compra_directa' | 'servicio_directo';
export interface Origen { tipo: TipoOrigen; id: string }

export const COLUMNA_ORIGEN: Record<TipoOrigen, 'orden_id' | 'compra_directa_id' | 'servicio_directo_id'> = {
  oc: 'orden_id', compra_directa: 'compra_directa_id', servicio_directo: 'servicio_directo_id',
};
export const NOMBRE_ORIGEN: Record<TipoOrigen, string> = { oc: 'Orden de compra', compra_directa: 'Compra directa', servicio_directo: 'Servicio directo' };

const texto = (v: unknown) => (v == null || String(v).trim() === '' ? null : String(v));

/* ───────── Archivos de factura de Compras ───────── */

export interface FacturaDeOrigen {
  adjuntoId: string;
  modulo: ModuloDirecto;
  origen: Origen;
  bucket: string;
  path: string;
  nombre: string;
  contentType: string | null;
  subidoPor: string | null;
  subidoEn: string;
  /** Ya es (o está en) un documento fiscal registrado. */
  registrado: boolean;
  documentos: string[];
  /** true: Compras la marcó como factura; null: archivo anterior, sin clasificar (puede ser un pago u otro papel). */
  esFactura?: boolean | null;
}

export function aFacturaDeOrigen(r: Record<string, unknown>): FacturaDeOrigen {
  return {
    adjuntoId: String(r.adjunto_id), modulo: (r.modulo as ModuloDirecto) ?? 'orden_factura',
    origen: { tipo: (r.origen_tipo as TipoOrigen) ?? 'oc', id: String(r.origen_id ?? '') },
    bucket: String(r.bucket ?? ''), path: String(r.path ?? ''), nombre: String(r.nombre ?? '') || 'factura',
    contentType: texto(r.content_type), subidoPor: texto(r.subido_por), subidoEn: String(r.subido_en ?? ''),
    registrado: r.registrado === true, documentos: Array.isArray(r.documentos) ? (r.documentos as string[]) : [],
    esFactura: r.modulo === 'orden_factura' ? true : (typeof r.es_factura === 'boolean' ? r.es_factura : null),
  };
}

/** Construye la semilla para abrir el modal de registro de factura desde un archivo de compras. */
export function semillaDeFacturaOrigen(
  f: FacturaDeOrigen,
  datosOrigen?: {
    contraparteId?: string | null;
    contraparteNombre?: string | null;
    contraparteRif?: string | null;
    moneda?: 'Bs' | 'USD';
    facturaTotal?: number | null;
    baseImponible?: number | null;
    iva?: number | null;
  },
) {
  return {
    direccion: 'practicada' as const,
    docKind: f.origen.tipo,
    docId: f.origen.id,
    adjuntoId: f.adjuntoId,
    adjunto: { nombre: f.nombre, bucket: f.bucket, path: f.path },
    ...(datosOrigen ?? {}),
  };
}

/** Carga los datos del origen (OC, compra directa o servicio directo) para prellenar la semilla de factura. */
export async function cargarSemillaDeFacturaOrigen(f: FacturaDeOrigen) {
  const base = semillaDeFacturaOrigen(f);
  if (!f.origen.id) return base;
  try {
    if (f.origen.tipo === 'oc') {
      const { data: o } = await supabase
        .from('ordenes')
        .select('proveedor_id, total_moneda, total, iva_monto, igtf_monto')
        .eq('id', f.origen.id)
        .maybeSingle();
      if (!o) return base;
      const provId = texto(o.proveedor_id);
      let nombre: string | null = null;
      let rif: string | null = null;
      if (provId) {
        const { data: p } = await supabase.from('proveedores').select('razon_social, rif').eq('id', provId).maybeSingle();
        nombre = texto(p?.razon_social);
        rif = texto(p?.rif);
      }
      const total = Number(o.total) || 0;
      const iva = Number(o.iva_monto) || 0;
      const igtf = Number(o.igtf_monto) || 0;
      return semillaDeFacturaOrigen(f, {
        contraparteId: provId,
        contraparteNombre: nombre,
        contraparteRif: rif,
        moneda: o.total_moneda === 'Bs' ? 'Bs' : 'USD',
        facturaTotal: total,
        baseImponible: Math.max(0, total - iva - igtf),
        iva,
      });
    }
    const tabla = f.origen.tipo === 'compra_directa' ? 'compras_directas' : 'servicios_directos';
    const { data: d } = await supabase
      .from(tabla)
      .select('proveedor_id, proveedor_nombre, moneda, gasto')
      .eq('id', f.origen.id)
      .maybeSingle();
    if (!d) return base;
    const provId = texto(d.proveedor_id);
    let nombre = texto(d.proveedor_nombre);
    let rif: string | null = null;
    if (provId) {
      const { data: p } = await supabase.from('proveedores').select('razon_social, rif').eq('id', provId).maybeSingle();
      nombre = nombre ?? texto(p?.razon_social);
      rif = texto(p?.rif);
    }
    const total = Number(d.gasto) || 0;
    return semillaDeFacturaOrigen(f, {
      contraparteId: provId,
      contraparteNombre: nombre,
      contraparteRif: rif,
      moneda: d.moneda === 'Bs' ? 'Bs' : 'USD',
      facturaTotal: total > 0 ? total : null,
      baseImponible: total > 0 ? total : null,
    });
  } catch {
    return base;
  }
}


const MODULO_A_ORIGEN: Record<string, { tipo: TipoOrigen; bucket: string }> = {
  orden_factura: { tipo: 'oc', bucket: 'compras-oc' },
  compra: { tipo: 'compra_directa', bucket: 'compras-directas' },
  servicio: { tipo: 'servicio_directo', bucket: 'servicios-directos' },
};

/**
 * Los archivos de factura que todavía no son un documento fiscal (Retenciones · Por realizar).
 * Con `origenIds`, solo los de esos orígenes (OC, compras o servicios).
 * Si la vista P03 `origen_facturas_adjuntos_estado` aún no existe en BD (MGG híbrido),
 * cae de forma segura a `adjuntos_directos` filtrando facturas reales.
 */
export async function facturasPorRegistrar(origenIds?: string[]): Promise<FacturaDeOrigen[]> {
  if (origenIds && !origenIds.length) return [];
  if (await hayTabla(V_ESTADO)) {
    let q = supabase.from(V_ESTADO).select('*').eq('registrado', false);
    if (origenIds) q = q.in('origen_id', origenIds);
    const { data, error } = await q.order('subido_en');
    if (error) throw errorRetencion(error, 'No se pudieron leer las facturas por registrar.');
    return (data ?? []).map((r) => aFacturaDeOrigen(r as Record<string, unknown>));
  }

  if (!(await hayTabla('adjuntos_directos'))) return [];
  const conEsFactura = await hayColumna('adjuntos_directos', 'es_factura').catch(() => false);
  const cols = conEsFactura
    ? 'id, modulo, ref_id, path, nombre, content_type, created_by, created_at, es_factura'
    : 'id, modulo, ref_id, path, nombre, content_type, created_by, created_at';
  let q = supabase
    .from('adjuntos_directos')
    .select(cols)
    .in('modulo', ['orden_factura', 'compra', 'servicio']);
  if (origenIds) q = q.in('ref_id', origenIds);
  const { data, error } = await q.order('created_at', { ascending: false });
  if (error) return [];
  const rows = ((data ?? []) as unknown as Array<Record<string, unknown>>).filter((r) => {
    const mod = String(r.modulo ?? '');
    if (!(mod in MODULO_A_ORIGEN)) return false;
    if (mod === 'orden_factura') return true;
    return r.es_factura !== false;
  });
  return rows.map((r) => {
    const mod = String(r.modulo ?? 'orden_factura') as ModuloDirecto;
    const meta = MODULO_A_ORIGEN[mod] ?? MODULO_A_ORIGEN.orden_factura;
    return {
      adjuntoId: String(r.id),
      modulo: mod,
      origen: { tipo: meta.tipo, id: String(r.ref_id ?? '') },
      bucket: meta.bucket,
      path: String(r.path ?? ''),
      nombre: String(r.nombre ?? '') || 'factura',
      contentType: texto(r.content_type),
      subidoPor: texto(r.created_by),
      subidoEn: String(r.created_at ?? ''),
      registrado: false,
      documentos: [],
      esFactura: mod === 'orden_factura' ? true : (typeof r.es_factura === 'boolean' ? r.es_factura : null),
    };
  });
}

/** Agrupa por origen: id del origen → sus archivos. */
export function porOrigen(fs: FacturaDeOrigen[]): Map<string, FacturaDeOrigen[]> {
  const m = new Map<string, FacturaDeOrigen[]>();
  for (const f of fs) m.set(f.origen.id, [...(m.get(f.origen.id) ?? []), f]);
  return m;
}

export async function urlFacturaDeOrigen(f: Pick<FacturaDeOrigen, 'bucket' | 'path'>): Promise<string> {
  const { data, error } = await supabase.storage.from(f.bucket).createSignedUrl(f.path, 60 * 10);
  if (!error && data?.signedUrl) return data.signedUrl;
  if (f.bucket === 'compras-oc' && error && /not found/i.test(error.message ?? '')) {
    for (const altBucket of ['delivery-fotos', 'op-imagenes']) {
      const alt = await supabase.storage.from(altBucket).createSignedUrl(f.path, 60 * 10);
      if (!alt.error && alt.data?.signedUrl) return alt.data.signedUrl;
    }
  }
  throw new Error(`No se pudo abrir el archivo: ${error?.message ?? 'no disponible'}`);
}

/* ───────── Recibidas sin factura ───────── */

import { fechaDesdeAgenteRetencion } from './agenteCondiciones.repository';

export const FECHA_PERMISO_RETENCION = '2026-10-01';

export interface OrigenSinFactura { origen: Origen; codigo: string | null; desde: string | null }

/** OC recibidas, compras recepcionadas y servicios finalizados sin ningún archivo que cuente como factura.
 *  Respecto a las órdenes de compra (y recepciones), solo considera las que corresponden al período
 *  en que la empresa es agente de retención. */
function esTablaFaltante(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = String(err.code ?? '');
  const msg = String(err.message ?? '').toLowerCase();
  return code === '42P01' || code === 'PGRST205' || msg.includes('schema cache');
}

export async function origenesSinFactura(): Promise<OrigenSinFactura[]> {
  const [desdeAgente, { data, error }] = await Promise.all([
    fechaDesdeAgenteRetencion(),
    supabase.from(V_SIN_FACTURA).select('*').order('desde', { ascending: true, nullsFirst: false }),
  ]);
  if (error) {
    if (esTablaFaltante(error)) return [];
    throw errorRetencion(error, 'No se pudo leer qué recepciones están sin factura.');
  }
  return (data ?? [])
    .map((r) => {
      const x = r as Record<string, unknown>;
      return { origen: { tipo: x.origen_tipo as TipoOrigen, id: String(x.origen_id) }, codigo: texto(x.codigo), desde: texto(x.desde) };
    })
    .filter((o) => {
      const d = (o.desde ?? '').slice(0, 10);
      return !d || d >= desdeAgente;
    });
}

/* ───────── Documentos por origen ───────── */

export interface DocumentoDeOrigen {
  enlaceId: string;
  origen: Origen;
  adjuntoId: string | null;
  documentoId: string;
  facturaNro: string | null;
  facturaControl: string | null;
  facturaFecha: string | null;
  proveedorId: string | null;
  razonSocial: string | null;
  /** Sin retenciones (ni anuladas), sin decisiones y sin notas que la afecten. */
  libre: boolean;
}

export function aDocumentoDeOrigen(r: Record<string, unknown>): DocumentoDeOrigen {
  return {
    enlaceId: String(r.enlace_id), origen: { tipo: (r.origen_tipo as TipoOrigen) ?? 'oc', id: String(r.origen_id ?? '') },
    adjuntoId: texto(r.adjunto_id), documentoId: String(r.documento_id),
    facturaNro: texto(r.factura_nro), facturaControl: texto(r.factura_control), facturaFecha: texto(r.factura_fecha),
    proveedorId: texto(r.proveedor_id), razonSocial: texto(r.razon_social), libre: r.libre === true,
  };
}

/** Los orígenes que cubre una factura. */
export async function origenesDeDocumento(documentoId: string): Promise<DocumentoDeOrigen[]> {
  if (!(await hayTabla(V_POR_ORIGEN))) return [];
  const { data, error } = await supabase.from(V_POR_ORIGEN).select('*').eq('documento_id', documentoId);
  if (error) throw errorRetencion(error, 'No se pudo leer qué órdenes cubre la factura.');
  return (data ?? []).map((r) => aDocumentoDeOrigen(r as Record<string, unknown>));
}

export interface OrigenDelProveedor { origen: Origen; codigo: string | null; fecha: string | null }

/** Las órdenes, compras y servicios del mismo proveedor (para que una factura cubra varias). */
export async function origenesDelProveedor(proveedorId: string, limite = 60): Promise<OrigenDelProveedor[]> {
  const [desdeAgente, oc, cd, sd] = await Promise.all([
    fechaDesdeAgenteRetencion(),
    supabase.from('ordenes').select('id, oc_codigo, codigo, created_at')
      .eq('proveedor_id', proveedorId)
      .gte('created_at', '2026-09-25T00:00:00Z')
      .order('created_at', { ascending: false }).limit(limite),
    supabase.from('compras_directas').select('id, codigo, created_at').eq('proveedor_id', proveedorId).order('created_at', { ascending: false }).limit(limite),
    supabase.from('servicios_directos').select('id, codigo, created_at').eq('proveedor_id', proveedorId).order('created_at', { ascending: false }).limit(limite),
  ]);
  const error = oc.error ?? cd.error ?? sd.error;
  if (error) throw errorRetencion(error, 'No se pudieron leer las órdenes del proveedor.');
  const fila = (tipo: TipoOrigen) => (r: Record<string, unknown>): OrigenDelProveedor => ({
    origen: { tipo, id: String(r.id) }, codigo: texto(r.oc_codigo ?? r.codigo), fecha: texto(r.created_at),
  });
  return [
    ...((oc.data ?? []) as Record<string, unknown>[]).filter((r) => String(r.created_at ?? '').slice(0, 10) >= desdeAgente).map(fila('oc')),
    ...((cd.data ?? []) as Record<string, unknown>[]).map(fila('compra_directa')),
    ...((sd.data ?? []) as Record<string, unknown>[]).map(fila('servicio_directo')),
  ].sort((a, b) => String(b.fecha ?? '').localeCompare(String(a.fecha ?? '')));
}

/** La factura también cubre otra orden, compra o servicio (del mismo proveedor). */
export async function cubrirOrigen(documentoId: string, origen: Origen): Promise<string> {
  if (!(await hayTabla(T_PUENTE))) {
    throw new Error('La función de cubrir múltiples orígenes requiere la tabla retencion_documento_origenes.');
  }
  const { data, error } = await supabase.from(T_PUENTE).insert({ documento_id: documentoId, [COLUMNA_ORIGEN[origen.tipo]]: origen.id }).select('id');
  if (error) throw errorRetencion(error, 'No se pudo enlazar la factura con la orden.');
  const id = (data as { id: string }[] | null)?.[0]?.id;
  if (!id) throw new Error('No se enlazó: sin permiso de Retenciones o Tesorería.');
  return id;
}

/** Quita un enlace agregado a mano (no el del origen principal ni el que salió de un archivo). */
export async function dejarDeCubrir(enlace: Pick<DocumentoDeOrigen, 'enlaceId' | 'adjuntoId'>, principal: Origen | null, origen: Origen): Promise<void> {
  if (!(await hayTabla(T_PUENTE))) return;
  if (enlace.adjuntoId) throw new Error('Ese enlace salió del archivo de factura: no se quita.');
  if (principal && principal.tipo === origen.tipo && principal.id === origen.id) throw new Error('Es la orden principal de la factura: no se quita.');
  const { data, error } = await supabase.from(T_PUENTE).delete().eq('id', enlace.enlaceId).select('id');
  if (error) throw errorRetencion(error, 'No se pudo quitar el enlace.');
  if (!data?.length) throw new Error('No se quitó el enlace: sin permiso de Retenciones o Tesorería, o ya no existe.');
}

export interface DatosDirectoExtra {
  id: string;
  codigo: string;
  proveedorId?: string | null;
  proveedorNombre: string;
  proveedorRif?: string | null;
  moneda: 'Bs' | 'USD';
  total: number;
  actor?: string | null;
  actorNombre?: string | null;
}

/** Carga datos de compras directas y servicios directos referenciados por archivos de factura. */
export async function cargarDatosDirectosPorIds(facturas: FacturaDeOrigen[]): Promise<Map<string, DatosDirectoExtra>> {
  const map = new Map<string, DatosDirectoExtra>();
  const cdIds = Array.from(new Set(facturas.filter((f) => f.origen.tipo === 'compra_directa').map((f) => f.origen.id)));
  const sdIds = Array.from(new Set(facturas.filter((f) => f.origen.tipo === 'servicio_directo').map((f) => f.origen.id)));

  const [cdRes, sdRes] = await Promise.all([
    cdIds.length > 0
      ? supabase.from('compras_directas').select('id, codigo, proveedor_id, proveedor_nombre, moneda, gasto, actor, actor_name').in('id', cdIds)
      : Promise.resolve({ data: [] }),
    sdIds.length > 0
      ? supabase.from('servicios_directos').select('id, codigo, proveedor_id, proveedor_nombre, moneda, gasto, actor, actor_name').in('id', sdIds)
      : Promise.resolve({ data: [] }),
  ]);

  for (const r of (cdRes.data ?? []) as Record<string, unknown>[]) {
    map.set(String(r.id), {
      id: String(r.id),
      codigo: String(r.codigo || 'CD'),
      proveedorId: texto(r.proveedor_id),
      proveedorNombre: texto(r.proveedor_nombre) || 'Proveedor compra directa',
      moneda: r.moneda === 'Bs' ? 'Bs' : 'USD',
      total: Number(r.gasto) || 0,
      actor: texto(r.actor),
      actorNombre: texto(r.actor_name),
    });
  }

  for (const r of (sdRes.data ?? []) as Record<string, unknown>[]) {
    map.set(String(r.id), {
      id: String(r.id),
      codigo: String(r.codigo || 'SD'),
      proveedorId: texto(r.proveedor_id),
      proveedorNombre: texto(r.proveedor_nombre) || 'Proveedor servicio directo',
      moneda: r.moneda === 'Bs' ? 'Bs' : 'USD',
      total: Number(r.gasto) || 0,
      actor: texto(r.actor),
      actorNombre: texto(r.actor_name),
    });
  }

  return map;
}
