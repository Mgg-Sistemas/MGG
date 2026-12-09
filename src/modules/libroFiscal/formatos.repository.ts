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
  actualizadoEn: string | null;
  actualizadoPor: string | null;
}

const texto = (v: unknown) => (v == null || String(v).trim() === '' ? null : String(v));
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Posibles nombres de columna en `retencion_formato_campos` (MGG) para cada campo canónico del comprobante. */
const ALIAS_CAMPO_MGG: Record<string, string[]> = {
  factura: ['factura', 'factura_numero', 'nro_factura', 'numero_factura', 'documento'],
  fecha: ['fecha', 'factura_fecha', 'fecha_factura', 'fecha_documento'],
  control: ['control', 'factura_control', 'nro_control', 'numero_control'],
  concepto: ['concepto', 'concepto_nombre', 'descripcion'],
  total_factura: ['total_factura', 'factura_total', 'monto_total', 'total'],
  base: ['base', 'base_imponible'],
  causado: ['causado', 'impuesto_causado', 'impuesto'],
  iva: ['iva', 'impuesto_causado', 'impuesto'],
  sustraendo: ['sustraendo'],
  pct: ['pct', 'porcentaje', 'alicuota'],
  alicuota: ['alicuota', 'porcentaje', 'pct'],
  monto: ['monto', 'monto_retenido', 'retenido'],
  exento: ['exento', 'monto_exento'],
  sin_derecho: ['sin_derecho', 'sin_derecho_credito_iva'],
  operacion: ['operacion', 'nro_operacion'],
  nd: ['nd', 'nota_debito'],
  nc: ['nc', 'nota_credito'],
  clase: ['clase', 'clase_operacion'],
  afectada: ['afectada', 'factura_afectada_nro', 'factura_afectada'],
};

function normalizarCampoDesdeBd(campo: string): string {
  for (const [canonico, aliases] of Object.entries(ALIAS_CAMPO_MGG)) {
    if (aliases.includes(campo)) return canonico;
  }
  return campo;
}

export function aFormato(r: Record<string, unknown>): FormatoGuardado {
  const def = (r.definicion as Record<string, unknown> | undefined) ?? {};
  const desde = String(r.desde ?? r.vigente_desde ?? '');
  const hasta = texto(r.hasta ?? r.vigente_hasta);
  const impuestoClave = texto(r.impuesto_clave ?? r.impuesto);
  const impNorm = impuestoClave ? (impuestoClave.toLowerCase() === 'estadal' || impuestoClave.toLowerCase() === 'regional' ? 'ESTADAL' : impuestoClave.toUpperCase()) : null;
  const orientacion = (r.orientacion ?? def.orientacion) === 'vertical' ? 'vertical' : 'horizontal';
  const textos = ((r.textos ?? def.textos) as Record<string, string> | null) ?? null;
  const rotulos = ((r.rotulos ?? def.rotulos) as Record<string, string> | null) ?? null;
  const rawCols = Array.isArray(r.columnas) ? (r.columnas as ColumnaFormato[]) : Array.isArray(def.columnas) ? (def.columnas as ColumnaFormato[]) : null;
  const columnas = rawCols
    ? rawCols.map((c) => ({ ...c, campo: normalizarCampoDesdeBd(String(c.campo ?? '')) }))
    : null;
  return {
    id: String(r.id), impuestoClave: impNorm, documento: String(r.documento ?? DOCUMENTO_COMPROBANTE),
    desde, hasta, orientacion, textos, rotulos, columnas,
    deFabrica: r.de_fabrica === true, motivo: String(r.motivo ?? ''), fuente: texto(r.fuente ?? def.fuente),
    actualizadoEn: texto(r.actualizado_en), actualizadoPor: texto(r.actualizado_por),
  };
}

/** Todas las versiones de los formatos (para la vigente y el historial), las más nuevas primero. */
export async function listFormatos(documento = DOCUMENTO_COMPROBANTE): Promise<FormatoGuardado[]> {
  if (!(await r8Disponible())) return [];
  const { data, error } = await supabase.from(T_FORMATOS).select('*').eq('documento', documento).order('desde', { ascending: false });
  if (!error) return (data ?? []).map((r) => aFormato(r as Record<string, unknown>));
  if (error.code === '42703' || /column .* does not exist/i.test(error.message ?? '')) {
    const resMgg = await supabase.from(T_FORMATOS).select('*').eq('documento', documento).order('vigente_desde', { ascending: false });
    if (resMgg.error) throw errorRetencion(resMgg.error, 'No se pudieron leer los formatos de impresión.');
    return (resMgg.data ?? []).map((r) => aFormato(r as Record<string, unknown>));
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
  const [tieneImpuestoClave, tieneDesde, tieneColumnas, tieneDefinicion, tieneOrientacion, tieneDeFabrica, tieneMotivo, tieneHasta, tieneVigenteHasta] =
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
    ]);
  return {
    tieneImpuestoClave, tieneDesde, tieneColumnas, tieneDefinicion,
    tieneOrientacion, tieneDeFabrica, tieneMotivo, tieneHasta, tieneVigenteHasta,
  };
}

function armarContenidoPayload(
  c: ContenidoFormato | null,
  esq: Awaited<ReturnType<typeof esquemaFormatos>>,
  camposImprimibles: Set<string> | null,
): Record<string, unknown> {
  if (esq.tieneColumnas) {
    return c ? filaContenido(c) : { de_fabrica: true };
  }
  const res: Record<string, unknown> = {};
  if (esq.tieneDefinicion) {
    if (!c) {
      res.definicion = null;
    } else {
      let colsAdaptadas = c.columnas;
      if (camposImprimibles && camposImprimibles.size > 0 && colsAdaptadas.length > 0) {
        const mapped = colsAdaptadas
          .map((col) => {
            const candidatos = ALIAS_CAMPO_MGG[col.campo] ?? [col.campo];
            const match = candidatos.find((cand) => camposImprimibles.has(cand));
            return match ? { ...col, campo: match } : null;
          })
          .filter((x): x is ColumnaFormato => x !== null);
        // Solo sustituimos si logramos mapear al menos una columna válida de la base;
        // si ninguna coincide, conservamos la lista original para que el error diga exactamente qué campo habilitar.
        if (mapped.length > 0) colsAdaptadas = mapped;
      }
      res.definicion = filaContenido({ ...c, columnas: colsAdaptadas });
    }
  }
  if (esq.tieneOrientacion && c) {
    res.orientacion = c.orientacion;
  }
  return res;
}

async function leerCamposImprimiblesMgg(): Promise<Set<string> | null> {
  try {
    const ok = await tablaDisponible('retencion_formato_campos').catch(() => false);
    if (!ok) return null;
    const { data, error } = await supabase.from('retencion_formato_campos').select('*');
    if (error || !Array.isArray(data) || !data.length) return null;
    const permitidos = new Set<string>();
    for (const row of data as Record<string, unknown>[]) {
      if (row.imprimible === false || row.activo === false) continue;
      const key = texto(row.campo ?? row.clave ?? row.codigo ?? row.nombre);
      if (key) permitidos.add(key);
    }
    return permitidos;
  } catch {
    return null;
  }
}

function errorConGuiaCampos(error: { code?: string; message?: string }, fallback: string): Error {
  const err = errorRetencion(error, fallback);
  if (/retencion_formato_campos|no es imprimible/i.test(err.message)) {
    return new Error(`${err.message} Ejecuta en Supabase el script supabase/sql/retenciones/habilitar-campos-formatos-mgg.sql para habilitar los campos en retencion_formato_campos.`);
  }
  return err;
}

async function cerrarVersionAnteriorMgg(
  nuevoId: string,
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
    await supabase.from(T_FORMATOS)
      .update({ [colHasta]: diaAnterior(desde) })
      .eq(colImp, valImp)
      .eq('documento', documento)
      .neq('id', nuevoId)
      .is(colHasta, null)
      .lt(colDesde, desde);
  } catch {
    // Si hay trigger en la base o no existe permiso de cierre previo, se conserva la más reciente.
  }
}

/** Versión nueva desde una fecha (la base cierra la anterior el día antes). */
export async function nuevaVersionFormato(impuestoClave: string | null, documento: string, desde: string, motivo: string, c: ContenidoFormato): Promise<string> {
  const falta = faltaEnFormato({ desde, motivo, columnas: c.columnas });
  if (falta) throw new Error(falta);
  const esq = await esquemaFormatos();
  const camposImprimibles = esq.tieneColumnas ? null : await leerCamposImprimiblesMgg();
  const payload: Record<string, unknown> = {
    [esq.tieneImpuestoClave ? 'impuesto_clave' : 'impuesto']: esq.tieneImpuestoClave ? impuestoClave : claveMggDeImpuesto(impuestoClave),
    documento,
    [esq.tieneDesde ? 'desde' : 'vigente_desde']: desde,
    ...(esq.tieneMotivo ? { motivo: motivo.trim() } : {}),
    ...armarContenidoPayload(c, esq, camposImprimibles),
  };
  const { data, error } = await supabase.from(T_FORMATOS).insert(payload).select('id');
  if (error) throw errorConGuiaCampos(error, 'No se pudo guardar la versión nueva del formato.');
  const id = exigir(data, 'el formato');
  if (!esq.tieneDesde) await cerrarVersionAnteriorMgg(id, impuestoClave, documento, desde, esq);
  return id;
}

/** Corrige la versión vigente (no crea otra): cambia su contenido, con motivo. */
export async function corregirFormato(id: string, desde: string, motivo: string, c: ContenidoFormato): Promise<void> {
  const falta = faltaEnFormato({ desde, motivo, columnas: c.columnas });
  if (falta) throw new Error(falta);
  const esq = await esquemaFormatos();
  const camposImprimibles = esq.tieneColumnas ? null : await leerCamposImprimiblesMgg();
  const payload: Record<string, unknown> = {
    ...(esq.tieneMotivo ? { motivo: motivo.trim() } : {}),
    ...(esq.tieneDeFabrica ? { de_fabrica: false } : {}),
    ...armarContenidoPayload(c, esq, camposImprimibles),
  };
  const { data, error } = await supabase.from(T_FORMATOS).update(payload).eq('id', id).select('id');
  if (error) throw errorConGuiaCampos(error, 'No se pudo corregir el formato.');
  exigir(data, 'el formato');
}

/** Vuelve al diseño de fábrica desde una fecha (la base vacía el contenido). */
export async function volverAFabrica(impuestoClave: string | null, documento: string, desde: string, motivo: string): Promise<string> {
  const falta = faltaEnFormato({ desde, motivo, columnas: [] });
  if (falta) throw new Error(falta);
  const esq = await esquemaFormatos();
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
  const id = exigir(data, 'el formato');
  if (!esq.tieneDesde) await cerrarVersionAnteriorMgg(id, impuestoClave, documento, desde, esq);
  return id;
}
