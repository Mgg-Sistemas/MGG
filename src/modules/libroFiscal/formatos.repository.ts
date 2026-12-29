/* ============================================================
   Golden Touch · Retenciones · Formatos de impresión (R8)

   retencion_formatos: versiones con fecha por impuesto y documento. Versión
   nueva = INSERT con un «desde» posterior al de la abierta (la base cierra la
   anterior); corregir la vigente = UPDATE con motivo; «volver a fábrica» =
   INSERT con de_fabrica (la base vacía el contenido). Sin DELETE. La vigente
   en una fecha la da retencion_formato_vigente; nada = de fábrica.
   Todo detrás de r8Disponible(): sin la tabla, la sección no se muestra.
   ============================================================ */
import { supabase } from '@/shared/lib/supabase';
import { errorRetencion } from './erroresRetencion';
import * as disp from './disponibilidad';
import { faltaEnFormato, type ColumnaFormato, type FormatoParaAplicar, type Orientacion } from './formatoComprobante';

const T_FORMATOS = 'retencion_formatos';
const tablaDisponible = disp.tablaDisponible;
const columnaDisponible = (t: string, c: string) =>
  Object.keys(disp).includes('columnaDisponible') ? disp.columnaDisponible(t, c) : Promise.resolve(true);

export const r8Disponible = () => tablaDisponible(T_FORMATOS);

/** El único documento que hoy imprime con formato: el comprobante de retención. */
export const DOCUMENTO_COMPROBANTE = 'comprobante';

export interface FormatoGuardado extends FormatoParaAplicar {
  id: string;
  impuestoClave: string | null;
  documento: string;
  desde: string;
  hasta: string | null;
  orientacion: Orientacion;
  textos: Record<string, string> | null;
  rotulos: Record<string, string> | null;
  columnas: ColumnaFormato[] | null;
  deFabrica: boolean;
  motivo: string;
  fuente: string | null;
  activo?: boolean;
  usadoEn?: string | null;
  actualizadoEn: string | null;
  actualizadoPor: string | null;
}

const texto = (v: unknown) => (v == null || String(v).trim() === '' ? null : String(v));
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Lista oficial de campos imprimibles según `public.retencion_formato_campos()` en MGG. */
const CAMPOS_IMPRIMIBLES_MGG: readonly string[] = [
  'renglon', 'operacion_numero', 'numero_comprobante', 'fecha_emision', 'periodo_anio', 'periodo_mes',
  'factura_fecha', 'factura_numero', 'factura_control', 'nota_debito_numero', 'nota_credito_numero',
  'documento_tipo', 'documento_afectado', 'clase_operacion',
  'monto_total_documento', 'monto_exento', 'monto_iva_documento', 'base_iva_documento',
  'base_imponible', 'alicuota', 'impuesto', 'porcentaje', 'sustraendo', 'monto_retenido', 'moneda',
  'concepto_nombre', 'concepto_literal', 'concepto_codigo_seniat',
  'contraparte_codigo', 'contraparte_nombre', 'contraparte_rif', 'contraparte_direccion',
  'contraparte_licencia', 'contraparte_numero_id', 'contraparte_actividad_codigo',
];

/** Mapeo 1-a-1 de campo canónico de UI (`formatoComprobante`) -> nombres válidos en `retencion_formato_campos()`. */
const ALIAS_CAMPO_MGG: Record<string, string[]> = {
  factura: ['factura', 'factura_numero', 'nro_factura', 'numero_factura'],
  fecha: ['fecha', 'factura_fecha', 'fecha_factura', 'fecha_documento'],
  control: ['control', 'factura_control', 'nro_control', 'numero_control'],
  concepto_codigo: ['concepto_codigo', 'concepto_codigo_seniat'],
  concepto: ['concepto', 'concepto_nombre', 'concepto_literal'],
  total_factura: ['total_factura', 'monto_total_documento', 'factura_total', 'monto_total'],
  base: ['base', 'base_imponible'],
  causado: ['causado', 'impuesto', 'impuesto_causado'],
  iva: ['iva', 'monto_iva_documento', 'impuesto'],
  sustraendo: ['sustraendo'],
  pct: ['pct', 'porcentaje', 'alicuota'],
  alicuota: ['alicuota', 'porcentaje', 'pct'],
  monto: ['monto', 'monto_retenido'],
  exento: ['exento', 'monto_exento'],
  sin_derecho: ['sin_derecho', 'monto_exento', 'base_iva_documento'],
  operacion: ['operacion', 'operacion_numero', 'renglon'],
  nd: ['nd', 'nota_debito_numero'],
  nc: ['nc', 'nota_credito_numero'],
  clase: ['clase', 'clase_operacion'],
  afectada: ['afectada', 'documento_afectado'],
  actividad_codigo: ['actividad_codigo', 'contraparte_actividad_codigo'],
};

const MGG_A_CANONICO: Record<string, string> = {
  factura_numero: 'factura',
  nro_factura: 'factura',
  numero_factura: 'factura',
  factura_fecha: 'fecha',
  fecha_factura: 'fecha',
  fecha_documento: 'fecha',
  factura_control: 'control',
  nro_control: 'control',
  numero_control: 'control',
  concepto_codigo_seniat: 'concepto_codigo',
  concepto_nombre: 'concepto',
  concepto_literal: 'concepto',
  monto_total_documento: 'total_factura',
  factura_total: 'total_factura',
  base_imponible: 'base',
  impuesto: 'causado',
  impuesto_causado: 'causado',
  monto_iva_documento: 'iva',
  porcentaje: 'pct',
  monto_retenido: 'monto',
  monto_exento: 'exento',
  base_iva_documento: 'sin_derecho',
  operacion_numero: 'operacion',
  renglon: 'operacion',
  nota_debito_numero: 'nd',
  nota_credito_numero: 'nc',
  clase_operacion: 'clase',
  documento_afectado: 'afectada',
  contraparte_actividad_codigo: 'actividad_codigo',
};

function normalizarCampoDesdeBd(campo: string, impuestoNorm: string | null, tieneSinDerecho = false, rotulo?: string): string {
  if (campo === 'monto_exento' && impuestoNorm === 'IVA') {
    const rot = (rotulo ?? '').toUpperCase();
    if (rot.includes('SIN DERECHO')) return 'sin_derecho';
    if (rot.includes('EXENTO') || tieneSinDerecho) return 'exento';
    return 'exento';
  }
  if (campo === 'impuesto' && impuestoNorm === 'IVA') return 'iva';
  return MGG_A_CANONICO[campo] ?? campo;
}

function normalizarTextosDesdeBd(raw: unknown): Record<string, string> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (Array.isArray(v)) {
      const joined = v.map((p) => String(p ?? '').trim()).filter(Boolean).join('\n');
      if (joined) out[k] = joined;
    } else if (typeof v === 'string' && v.trim()) {
      out[k] = v;
    }
  }
  return Object.keys(out).length ? out : null;
}

export function aFormato(r: Record<string, unknown>): FormatoGuardado {
  const def = (r.definicion as Record<string, unknown> | undefined) ?? {};
  const desde = String(r.desde ?? r.vigente_desde ?? '');
  const hasta = texto(r.hasta ?? r.vigente_hasta);
  const impuestoClave = texto(r.impuesto_clave ?? r.impuesto);
  const impNorm = impuestoClave ? (impuestoClave.toLowerCase() === 'estadal' || impuestoClave.toLowerCase() === 'regional' ? 'ESTADAL' : impuestoClave.toUpperCase()) : null;
  const orientacion = (r.orientacion ?? def.orientacion) === 'vertical' ? 'vertical' : 'horizontal';
  const textos = normalizarTextosDesdeBd(r.textos ?? def.textos);
  const rotulos = ((r.rotulos ?? def.rotulos) as Record<string, string> | null) ?? null;
  const rawCols = Array.isArray(r.columnas) ? (r.columnas as ColumnaFormato[]) : Array.isArray(def.columnas) ? (def.columnas as ColumnaFormato[]) : null;
  const tieneSinDerecho = !!rawCols?.some((c) => {
    const k = String(c.campo ?? '');
    return k === 'sin_derecho' || k === 'base_iva_documento';
  });
  const columnas = rawCols
    ? rawCols.map((c) => ({ ...c, campo: normalizarCampoDesdeBd(String(c.campo ?? ''), impNorm, tieneSinDerecho, c.rotulo) }))
    : null;
  return {
    id: String(r.id ?? r.formato_id ?? ''), impuestoClave: impNorm, documento: String(r.documento ?? DOCUMENTO_COMPROBANTE),
    desde, hasta, orientacion, textos, rotulos, columnas,
    deFabrica: r.de_fabrica === true, motivo: String(r.motivo ?? ''), fuente: texto(r.fuente ?? def.fuente),
    activo: r.activo !== false,
    usadoEn: texto(r.usado_en),
    actualizadoEn: texto(r.actualizado_en), actualizadoPor: texto(r.actualizado_por),
  };
}

/** Todas las versiones de los formatos (para la vigente y el historial), las más nuevas primero. */
export async function listFormatos(documento = DOCUMENTO_COMPROBANTE): Promise<FormatoGuardado[]> {
  if (!(await r8Disponible())) return [];
  const { data, error } = await supabase.from(T_FORMATOS).select('*').eq('documento', documento).order('desde', { ascending: false });
  if (!error) return (data ?? []).map((r) => aFormato(r as Record<string, unknown>)).filter((f) => f.activo !== false);
  if (error.code === '42703' || /column .* does not exist/i.test(error.message ?? '')) {
    const resMgg = await supabase.from(T_FORMATOS).select('*').eq('documento', documento).order('vigente_desde', { ascending: false });
    if (resMgg.error) throw errorRetencion(resMgg.error, 'No se pudieron leer los formatos de impresión.');
    return (resMgg.data ?? []).map((r) => aFormato(r as Record<string, unknown>)).filter((f) => f.activo !== false);
  }
  throw errorRetencion(error, 'No se pudieron leer los formatos de impresión.');
}

/** La versión vigente en una fecha, o null (= de fábrica). */
export async function formatoVigente(impuestoClave: string | null, documento: string, fecha: string): Promise<FormatoGuardado | null> {
  const { data, error } = await supabase.rpc('retencion_formato_vigente', { p_impuesto: impuestoClave ?? '', p_documento: documento, p_fecha: fecha });
  if (!error) {
    const fila = Array.isArray(data) ? data[0] : data;
    if (fila) return aFormato(fila as Record<string, unknown>);
  }
  // En MGG v2 `impuesto` va en minúsculas (`iva`, `islr`, `municipal`, `regional`, `igtf`) o puede faltar la RPC.
  if (impuestoClave) {
    const impMgg = impuestoClave.toUpperCase() === 'ESTADAL' ? 'regional' : impuestoClave.toLowerCase();
    const res2 = await supabase.rpc('retencion_formato_vigente', { p_impuesto: impMgg, p_documento: documento, p_fecha: fecha });
    if (!res2.error) {
      const fila2 = Array.isArray(res2.data) ? res2.data[0] : res2.data;
      if (fila2) return aFormato(fila2 as Record<string, unknown>);
    }
    const claveNorm = impuestoClave.toUpperCase() === 'REGIONAL' ? 'ESTADAL' : impuestoClave.toUpperCase();
    const todos = await listFormatos(documento).catch(() => [] as FormatoGuardado[]);
    return todos.find((f) => f.impuestoClave === claveNorm && f.desde <= fecha && (!f.hasta || f.hasta >= fecha)) ?? null;
  }
  return null;
}

/**
 * El formato con que se imprime un comprobante: el vigente a la fecha del
 * comprobante; si para esa fecha no hay, el de hoy; sin R8 o sin versión, null (de fábrica).
 * Si la lectura falla, se imprime de fábrica: el comprobante no se frena por el formato.
 */
export async function formatoParaImprimir(impuestoClave: string, fechaComprobante: string | null, hoy: string): Promise<FormatoGuardado | null> {
  try {
    if (!(await r8Disponible())) return null;
    const fecha = fechaComprobante && FECHA.test(fechaComprobante.slice(0, 10)) ? fechaComprobante.slice(0, 10) : hoy;
    return (await formatoVigente(impuestoClave, DOCUMENTO_COMPROBANTE, fecha)) ?? (fecha !== hoy ? await formatoVigente(impuestoClave, DOCUMENTO_COMPROBANTE, hoy) : null);
  } catch {
    return null;
  }
}

export interface ContenidoFormato {
  orientacion: Orientacion;
  textos: Record<string, string>;
  rotulos: Record<string, string>;
  columnas: ColumnaFormato[];
  fuente?: string | null;
}

/** El contenido como lo guarda la base: textos y rótulos sin vacíos (vacío = de fábrica), columnas como lista. */
export function filaContenido(c: ContenidoFormato): Record<string, unknown> {
  const sinVacios = (o: Record<string, string>) => {
    const x = Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));
    return Object.keys(x).length ? x : null;
  };
  return {
    orientacion: c.orientacion,
    textos: sinVacios(c.textos),
    rotulos: sinVacios(c.rotulos),
    columnas: c.columnas.length ? c.columnas.map((x) => ({ campo: x.campo, rotulo: x.rotulo.trim(), visible: x.visible, orden: x.orden, ancho: x.ancho ?? null })) : null,
    fuente: c.fuente?.trim() || null,
  };
}

const exigir = (data: unknown, que: string) => {
  const id = (data as { id: string }[] | null)?.[0]?.id;
  if (!id) throw new Error(`No se guardó ${que}: sin permiso de escritura en Retenciones.`);
  return id;
};

const claveMggDeImpuesto = (impuestoClave: string | null): string | null => {
  if (!impuestoClave) return null;
  const up = impuestoClave.toUpperCase();
  if (up === 'ESTADAL' || up === 'REGIONAL') return 'regional';
  return impuestoClave.toLowerCase();
};

const diaAnterior = (iso: string): string => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

async function esquemaFormatos() {
  const [tieneImpuestoClave, tieneDesde, tieneColumnas, tieneDefinicion, tieneOrientacion, tieneDeFabrica, tieneMotivo, tieneHasta, tieneVigenteHasta, tieneFuente, tieneActivo, tieneOculto] =
    await Promise.all([
      columnaDisponible(T_FORMATOS, 'impuesto_clave'),
      columnaDisponible(T_FORMATOS, 'desde'),
      columnaDisponible(T_FORMATOS, 'columnas'),
      columnaDisponible(T_FORMATOS, 'definicion'),
      columnaDisponible(T_FORMATOS, 'orientacion'),
      columnaDisponible(T_FORMATOS, 'de_fabrica'),
      columnaDisponible(T_FORMATOS, 'motivo'),
      columnaDisponible(T_FORMATOS, 'hasta'),
      columnaDisponible(T_FORMATOS, 'vigente_hasta'),
      columnaDisponible(T_FORMATOS, 'fuente'),
      columnaDisponible(T_FORMATOS, 'activo'),
      columnaDisponible(T_FORMATOS, 'oculto'),
    ]);
  return {
    tieneImpuestoClave, tieneDesde, tieneColumnas, tieneDefinicion,
    tieneOrientacion, tieneDeFabrica, tieneMotivo, tieneHasta, tieneVigenteHasta,
    tieneFuente, tieneActivo, tieneOculto,
  };
}

function armarDefinicionMgg(c: ContenidoFormato, camposImprimibles: Set<string>): Record<string, unknown> {
  const colsMgg = c.columnas.map((x) => {
    const candidatos = ALIAS_CAMPO_MGG[x.campo] ?? [x.campo];
    const match = candidatos.find((cand) => camposImprimibles.has(cand)) ?? x.campo;
    return {
      campo: match,
      rotulo: x.rotulo.trim() || x.campo,
      visible: x.visible,
      orden: x.orden,
      ancho: x.ancho ?? null,
    };
  });

  const textosDef: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(c.textos)) {
    const t = v.trim();
    if (!t) continue;
    textosDef[k] = k === 'encabezado' || k === 'pie' ? [t] : t;
  }

  const rotulosDef: Record<string, string> = {};
  for (const [k, v] of Object.entries(c.rotulos)) {
    const t = v.trim();
    if (t) rotulosDef[k] = t;
  }

  return {
    orientacion: c.orientacion,
    papel: 'carta',
    columnas: colsMgg,
    ...(Object.keys(textosDef).length ? { textos: textosDef } : {}),
    ...(Object.keys(rotulosDef).length ? { rotulos: rotulosDef } : {}),
  };
}

function armarContenidoPayload(
  c: ContenidoFormato | null,
  esq: Awaited<ReturnType<typeof esquemaFormatos>>,
  camposImprimibles: Set<string>,
  motivo = '',
): Record<string, unknown> {
  if (esq.tieneColumnas) {
    return c ? filaContenido(c) : { de_fabrica: true };
  }
  const res: Record<string, unknown> = {};
  if (esq.tieneDefinicion) {
    res.definicion = c ? armarDefinicionMgg(c, camposImprimibles) : null;
  }
  if (esq.tieneFuente) {
    res.fuente = c?.fuente?.trim() || motivo.trim() || 'Configuración de Parámetros';
  }
  if (esq.tieneOrientacion && c) {
    res.orientacion = c.orientacion;
  }
  return res;
}

async function leerCamposImprimiblesMgg(): Promise<Set<string>> {
  try {
    const { data, error } = await supabase.rpc('retencion_formato_campos');
    if (!error && Array.isArray(data) && data.length > 0) {
      return new Set(data.map((x) => String(x)));
    }
  } catch { /* usar lista oficial verificada */ }
  return new Set(CAMPOS_IMPRIMIBLES_MGG);
}

function errorConGuiaCampos(error: { code?: string; message?: string }, fallback: string): Error {
  return errorRetencion(error, fallback);
}

async function cerrarSolapamientosMgg(
  impuestoClave: string | null,
  documento: string,
  desde: string,
  esq: Awaited<ReturnType<typeof esquemaFormatos>>,
): Promise<void> {
  const colImp = esq.tieneImpuestoClave ? 'impuesto_clave' : 'impuesto';
  const valImp = esq.tieneImpuestoClave ? impuestoClave : claveMggDeImpuesto(impuestoClave);
  const colDesde = esq.tieneDesde ? 'desde' : 'vigente_desde';
  const colHasta = esq.tieneHasta ? 'hasta' : (esq.tieneVigenteHasta ? 'vigente_hasta' : null);
  if (!valImp || !colHasta) return;
  try {
    // 1. Cerrar versiones activas no-fábrica que empezaron antes de `desde`
    let qAnt = supabase.from(T_FORMATOS)
      .update({ [colHasta]: diaAnterior(desde) })
      .eq(colImp, valImp)
      .eq('documento', documento)
      .lt(colDesde, desde);
    if (esq.tieneDeFabrica) qAnt = qAnt.eq('de_fabrica', false);
    if (esq.tieneActivo) qAnt = qAnt.eq('activo', true);
    await qAnt.or(`${colHasta}.is.null,${colHasta}.gte.${desde}`);

    // 2. Desactivar versiones activas no-fábrica desde `desde` en adelante que provocarían RET_FORMATO_SOLAPE
    if (esq.tieneActivo) {
      let qSup = supabase.from(T_FORMATOS)
        .update({ activo: false })
        .eq(colImp, valImp)
        .eq('documento', documento)
        .gte(colDesde, desde)
        .eq('activo', true);
      if (esq.tieneDeFabrica) qSup = qSup.eq('de_fabrica', false);
      await qSup;
    }
  } catch {
    // Si una política restringe el cierre, el trigger valida el solape.
  }
}

/** Versión nueva desde una fecha (la base cierra la anterior el día antes). */
export async function nuevaVersionFormato(impuestoClave: string | null, documento: string, desde: string, motivo: string, c: ContenidoFormato): Promise<string> {
  const falta = faltaEnFormato({ desde, motivo, columnas: c.columnas });
  if (falta) throw new Error(falta);
  const esq = await esquemaFormatos();
  const camposImprimibles = esq.tieneColumnas ? new Set<string>() : await leerCamposImprimiblesMgg();
  if (!esq.tieneDesde) await cerrarSolapamientosMgg(impuestoClave, documento, desde, esq);
  const payload: Record<string, unknown> = {
    [esq.tieneImpuestoClave ? 'impuesto_clave' : 'impuesto']: esq.tieneImpuestoClave ? impuestoClave : claveMggDeImpuesto(impuestoClave),
    documento,
    [esq.tieneDesde ? 'desde' : 'vigente_desde']: desde,
    ...(esq.tieneMotivo ? { motivo: motivo.trim() } : {}),
    ...(esq.tieneDeFabrica && !esq.tieneColumnas ? { de_fabrica: false } : {}),
    ...(esq.tieneActivo && !esq.tieneColumnas ? { activo: true } : {}),
    ...(esq.tieneOculto && !esq.tieneColumnas ? { oculto: false } : {}),
    ...armarContenidoPayload(c, esq, camposImprimibles, motivo),
  };
  const { data, error } = await supabase.from(T_FORMATOS).insert(payload).select('id');
  if (error) throw errorConGuiaCampos(error, 'No se pudo guardar la versión nueva del formato.');
  return exigir(data, 'el formato');
}

/** Corrige la versión vigente (no crea otra): cambia su contenido, con motivo. */
export async function corregirFormato(id: string, desde: string, motivo: string, c: ContenidoFormato): Promise<void> {
  const falta = faltaEnFormato({ desde, motivo, columnas: c.columnas });
  if (falta) throw new Error(falta);
  const esq = await esquemaFormatos();
  const camposImprimibles = esq.tieneColumnas ? new Set<string>() : await leerCamposImprimiblesMgg();
  const payload: Record<string, unknown> = {
    ...(esq.tieneMotivo ? { motivo: motivo.trim() } : {}),
    ...(esq.tieneDeFabrica ? { de_fabrica: false } : {}),
    ...armarContenidoPayload(c, esq, camposImprimibles, motivo),
  };
  const { data, error } = await supabase.from(T_FORMATOS).update(payload).eq('id', id).select('id');
  if (error) throw errorConGuiaCampos(error, 'No se pudo corregir el formato.');
  exigir(data, 'el formato');
}

/** Vuelve al diseño de fábrica desde una fecha (en GT inserta de_fabrica; en MGG cierra las versiones propias activas). */
export async function volverAFabrica(impuestoClave: string | null, documento: string, desde: string, motivo: string): Promise<string> {
  const falta = faltaEnFormato({ desde, motivo, columnas: [] });
  if (falta) throw new Error(falta);
  const esq = await esquemaFormatos();
  if (!esq.tieneColumnas && !esq.tieneDesde) {
    await cerrarSolapamientosMgg(impuestoClave, documento, desde, esq);
    return 'fabrica';
  }
  const payload: Record<string, unknown> = {
    [esq.tieneImpuestoClave ? 'impuesto_clave' : 'impuesto']: esq.tieneImpuestoClave ? impuestoClave : claveMggDeImpuesto(impuestoClave),
    documento,
    [esq.tieneDesde ? 'desde' : 'vigente_desde']: desde,
    ...(esq.tieneMotivo ? { motivo: motivo.trim() } : {}),
    ...(esq.tieneDeFabrica ? { de_fabrica: true } : {}),
    ...(esq.tieneDefinicion && !esq.tieneColumnas ? { definicion: null } : {}),
  };
  const { data, error } = await supabase.from(T_FORMATOS).insert(payload).select('id');
  if (error) throw errorConGuiaCampos(error, 'No se pudo volver al formato de fábrica.');
  return exigir(data, 'el formato');
}
