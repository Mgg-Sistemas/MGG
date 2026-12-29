import type { AvisoReintegroProveedor } from './AvisoReintegroProveedor';
import type { SoporteReintegro } from './reintegrosRetenciones';
import { supabase } from '@/shared/lib/supabase';
import { todasLasFilas } from '@/shared/lib/todasLasFilas';
import { cargarOrdenesEsperandoReintegro } from '@/modules/conciliacion/conciliacionEntradas';
import { listRetenciones } from '@/modules/libroFiscal/retencionesFiscal.repository';
import { ID_EMPRESA_PRINCIPAL } from './empresaActual';
import { leerReintegrosLocales, leerReintegrosManuales, registrarReintegroManual, type ReintegroManual } from './reintegrosLocales';
import { claveReintegro, empresaReintegro, ordenDeReintegro, respaldoLocales, type ReintegroRetencion } from './reintegrosRetenciones';

export const TABLA_REINTEGROS_RETENCIONES = 'retencion_reintegros';

type Fila = {
  id: string;
  empresa_id: string;
  clave_origen: string;
  orden_id: string | null;
  documento_id: string | null;
  datos: ReintegroRetencion;
  estado: string;
  monto: number;
  moneda: string;
  monto_bs: number;
  monto_usd: number | null;
  movimiento_id: string | null;
  caja_id: string | null;
  cuenta: string | null;
  referencia: string | null;
  comprobante_path: string | null; soportes?: SoporteReintegro[];
  aviso_compras?: AvisoReintegroProveedor | null; fecha_reintegro: string | null;
};

function esObjetoBdFaltante(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  const code = e?.code ?? '';
  const msg = String(e?.message ?? err ?? '');
  return (
    code === '42P01'
    || code === 'PGRST205'
    || code === '42883'
    || code === 'PGRST202'
    || /Could not find the (table|function)/i.test(msg)
    || /relation .* does not exist/i.test(msg)
    || /function .* does not exist/i.test(msg)
  );
}

function desdeFila(r: Fila): ReintegroRetencion {
  return {
    ...r.datos,
    id: r.id,
    empresaId: r.empresa_id,
    clave: r.clave_origen,
    ordenId: r.orden_id,
    documentoId: r.documento_id,
    estado: r.estado === 'recibido' ? 'reintegrado' : r.estado === 'historico_por_verificar' ? 'por_verificar' : 'esperando_reintegro',
    montoBs: Number(r.monto_bs),
    montoUsd: r.monto_usd == null ? null : Number(r.monto_usd),
    moneda: r.moneda,
    movimientoId: r.movimiento_id,
    cajaId: r.caja_id,
    cuenta: r.cuenta,
    referencia: r.referencia ?? r.datos.referencia,
    comprobantePath: r.comprobante_path, soportes: r.soportes ?? [], avisoCompras: r.aviso_compras,
    fechaReintegro: r.fecha_reintegro ?? r.datos.fechaReintegro,
  };
}

/** Fallback local/conciliación si la tabla `retencion_reintegros` aún no se ha aplicado en MGG. */
async function fallbackLocalYConciliacion(empresaId?: string | null): Promise<ReintegroRetencion[]> {
  const [ordenes, manuales] = await Promise.all([
    cargarOrdenesEsperandoReintegro().catch(() => []),
    Promise.resolve((() => {
      try { return leerReintegrosManuales(); } catch { return []; }
    })()),
  ]);
  const lista: ReintegroRetencion[] = [
    ...ordenes.map((o) => ({
      id: o.id,
      empresaId: o.empresaId || ID_EMPRESA_PRINCIPAL,
      ordenId: o.ordenId,
      codigoOc: o.codigoOc,
      proveedor: o.proveedor,
      facturas: o.facturas,
      fechaEmision: o.fechaReintegro || '',
      fechaReintegro: o.fechaReintegro,
      moneda: (o.montoRetenidoBs ?? o.montoBs) > 0 ? 'Bs' : 'USD',
      montoBs: o.montoRetenidoBs ?? o.montoBs,
      montoUsd: o.montoRetenidoUsd ?? o.montoUsd,
      tipoRetencion: o.tipoRetencion,
      estado: o.estado as 'esperando_reintegro' | 'reintegrado',
      referencia: o.referencia,
      cuentaBanco: o.cuentaBanco,
      registradoEn: o.fechaReintegro || '',
    })),
    ...manuales.map((m) => ({
      ...m,
      empresaId: empresaReintegro(m.empresaId),
      estado: m.estado as 'esperando_reintegro' | 'reintegrado',
    })),
  ];
  return empresaId ? lista.filter((r) => empresaReintegro(r.empresaId) === empresaReintegro(empresaId)) : lista;
}

export async function listarReintegrosFiscalesDesdeCompras(): Promise<ReintegroRetencion[]> {
  const filas = await todasLasFilas<{ registro: Fila }>((inicio, fin) =>
    supabase.rpc('listar_reintegros_fiscales_desde_compras')
      .order('created_at', { ascending: false }).order('id').range(inicio, fin));
  return filas.map(({ registro }) => desdeFila(registro));
}

export async function listarReintegrosRetenciones(empresaId?: string | null): Promise<ReintegroRetencion[]> {
  try {
    const filas = await todasLasFilas<Fila>((a, b) => {
      let q = supabase.from(TABLA_REINTEGROS_RETENCIONES).select('*');
      if (empresaId) q = q.eq('empresa_id', empresaReintegro(empresaId));
      return q.order('created_at', { ascending: false }).order('id').range(a, b);
    });
    return filas.map(desdeFila);
  } catch (err) {
    if (esObjetoBdFaltante(err)) {
      return fallbackLocalYConciliacion(empresaId);
    }
    throw err;
  }
}

export async function guardarReintegroRetencion(r: ReintegroRetencion, original?: unknown): Promise<ReintegroRetencion> {
  const { data, error } = await supabase.rpc('retencion_reintegro_guardar', {
    p_datos: {
      empresa_id: empresaReintegro(r.empresaId),
      clave_origen: claveReintegro(r),
      orden_id: ordenDeReintegro(r),
      documento_id: r.documentoId || null,
      monto: r.moneda === 'USD' ? r.montoUsd : r.montoBs,
      moneda: r.moneda,
      monto_bs: r.montoBs,
      monto_usd: r.montoUsd ?? null,
      datos: r,
    },
    p_original: original ?? null,
  });
  if (error) throw new Error(`No se guardó el reintegro en la base: ${error.message}`);
  if (!data?.id) throw new Error('La base no confirmó el reintegro. No cierres la ventana; el respaldo local se conserva.');
  return desdeFila(data as Fila);
}

/** Primero conserva una cola local; un fallo de red tras emitir la retención nunca pierde su deuda. */
export async function registrarReintegroPendiente(
  n: Omit<ReintegroManual, 'id' | 'registradoEn' | 'estado'> & { documentoId?: string },
): Promise<void> {
  let local: ReintegroManual;
  try {
    local = registrarReintegroManual(n);
    respaldoLocales();
  } catch {
    // Si este equipo no admite almacenamiento, intentar la base antes de dar por perdido el guardado.
    await guardarReintegroRetencion({
      ...n,
      id: `reint-${crypto.randomUUID()}`,
      registradoEn: new Date().toISOString(),
      estado: 'esperando_reintegro',
    });
    return;
  }
  try {
    await guardarReintegroRetencion(local, local);
  } catch (err) {
    if (esObjetoBdFaltante(err)) return;
    throw err;
  }
}

/** Idempotente en la base: cada original se archiva y cada deuda tiene una sola clave por empresa. */
export async function sincronizarReintegrosRetenciones(): Promise<void> {
  respaldoLocales();
  const [ordenes, retenciones] = await Promise.all([
    cargarOrdenesEsperandoReintegro(),
    listRetenciones({ direccion: 'practicada' }),
  ]);
  const activos = retenciones.filter((r) => !r.anulada);
  const pendientes: ReintegroRetencion[] = ordenes.map((o) => {
    const lineas = activos.filter((r) => r.docKind === 'oc' && r.docId === o.ordenId);
    return {
      id: o.id,
      empresaId: ID_EMPRESA_PRINCIPAL,
      ordenId: o.ordenId,
      codigoOc: o.codigoOc,
      proveedor: o.proveedor,
      proveedorRif: lineas[0]?.contraparteRif,
      facturas: [...new Set(lineas.map((r) => r.facturaNumero).filter((s): s is string => !!s))],
      numeroComprobante: lineas.map((r) => r.numeroComprobante).filter(Boolean).join(', '),
      fechaEmision: lineas[0]?.fecha ?? o.fechaReintegro ?? '',
      moneda: (o.montoRetenidoBs ?? o.montoBs) > 0 ? 'Bs' : 'USD',
      montoBs: o.montoRetenidoBs ?? o.montoBs,
      montoUsd: o.montoRetenidoUsd ?? o.montoUsd,
      tipoRetencion: o.tipoRetencion,
      estado: 'esperando_reintegro',
      registradoEn: new Date().toISOString(),
    };
  });
  for (const m of leerReintegrosManuales()) {
    const coincidencia = activos.find((r) =>
      empresaReintegro(r.empresaId) === empresaReintegro(m.empresaId)
      && (!m.facturas.length || m.facturas.some((n) => n.trim() === r.facturaNumero?.trim()))
      && m.numeroComprobante?.split(',').some((n) => n.trim() === r.numeroComprobante),
    );
    const candidato = {
      ...m,
      documentoId: m.documentoId ?? coincidencia?.documentoId,
      ordenId: m.ordenId ?? (coincidencia?.docKind === 'oc' ? coincidencia.docId : null),
    };
    await guardarReintegroRetencion(candidato, m);
  }
  for (const historico of leerReintegrosLocales()) {
    const previo = pendientes.find((p) =>
      (historico.ordenId && p.ordenId === historico.ordenId)
      || (historico.codigoOc && p.codigoOc === historico.codigoOc)
      || p.id === historico.id,
    );
    await guardarReintegroRetencion({
      ...previo,
      ...historico,
      empresaId: ID_EMPRESA_PRINCIPAL,
      proveedor: previo?.proveedor ?? 'Proveedor del registro local',
      facturas: previo?.facturas ?? [],
      fechaEmision: previo?.fechaEmision ?? historico.fechaReintegro,
      moneda: 'Bs',
      tipoRetencion: previo?.tipoRetencion ?? 'Retención',
      estado: 'por_verificar',
    }, historico);
  }
  for (const p of pendientes) await guardarReintegroRetencion(p);
}

export async function confirmarIngresoRetencion(
  id: string,
  datos: { cajaId: string; cuenta: string; referencia: string; comprobantePath: string; soportes?: SoporteReintegro[]; monto: number; moneda: string; fecha: string },
): Promise<void> {
  const { data, error } = await supabase.rpc(datos.soportes ? 'tesoreria_cobrar_reintegro_con_soportes' : 'tesoreria_cobrar_reintegro_retencion', {
    p_id: id,
    p_caja: datos.cajaId,
    p_cuenta: datos.cuenta,
    p_referencia: datos.referencia,
    p_comprobante: datos.comprobantePath, ...(datos.soportes && { p_soportes: datos.soportes }),
    p_monto: datos.monto,
    p_moneda: datos.moneda,
    p_fecha: datos.fecha,
  });
  if (error) throw new Error(error.message);
  if (!data) throw new Error('No se confirmó el ingreso en Tesorería. Actualiza la lista antes de intentar nuevamente.');
}

export interface IngresoParaVincular {
  id: string;
  at: string;
  monto: number;
  moneda: string;
  motivo: string;
  caja_id: string;
  cuenta: string;
}

export async function ingresosParaVincular(r: ReintegroRetencion): Promise<IngresoParaVincular[]> {
  let q = supabase.from('movimientos_caja')
    .select('id, at, monto, moneda, motivo, caja_id, cuenta')
    .eq('tipo', 'ingreso')
    .eq('moneda', r.moneda)
    .eq('monto', r.moneda === 'USD' ? r.montoUsd : r.montoBs);
  if (r.ordenId) q = q.eq('ref_orden_id', r.ordenId);
  const { data, error } = await q.order('at', { ascending: false }).limit(100);
  if (error) throw new Error('No se pudieron consultar los ingresos de Tesorería.');
  return data as IngresoParaVincular[];
}

export async function vincularIngresoRetencion(id: string, movimientoId: string): Promise<void> {
  const { data, error } = await supabase.rpc('tesoreria_vincular_reintegro_retencion', { p_id: id, p_movimiento: movimientoId });
  if (error) throw new Error(error.message);
  if (!data) throw new Error('No se confirmó la vinculación del ingreso.');
}

export async function revisarReintegroHistorico(id: string, monto: number, motivo: string): Promise<void> {
  const { data, error } = await supabase.rpc('tesoreria_revisar_reintegro_retencion', { p_id: id, p_monto: monto, p_motivo: motivo });
  if (error) throw new Error(error.message);
  if (!data) throw new Error('No se confirmó la revisión del histórico.');
}

export async function originalesReintegro(id: string): Promise<Record<string, unknown>[]> {
  const { data, error } = await supabase.from('retencion_reintegros_importados').select('original').eq('reintegro_id', id).order('created_at');
  if (error) throw new Error('No se pudieron leer los respaldos originales del reintegro.');
  return (data ?? []).map((r) => r.original as Record<string, unknown>);
}
