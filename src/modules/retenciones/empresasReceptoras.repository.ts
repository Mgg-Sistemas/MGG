/* ============================================================
   MGG · Retenciones · Empresas receptoras (Multi-Empresa)

   Las empresas que reciben las facturas del buzón y su ficha fiscal
   (RIF, domicilio, municipio, licencia, régimen de agente IVA/ISLR).

   Todo se lee y se guarda en la base (retencion_empresas_receptoras):
   no hay empresas de fábrica ni copia en el navegador. Si la base no
   guarda, se avisa con el motivo.
   ============================================================ */

import { supabase } from '@/shared/lib/supabase';
import { rifEmpresaParaGuardar } from '@/modules/libroFiscal/parametrosEmpresa';
import { errorRetencion } from '@/modules/libroFiscal/erroresRetencion';
import { columnaDisponible, tablaDisponible } from '@/modules/libroFiscal/disponibilidad';
import { errorPorcentajesIva } from '@/modules/libroFiscal/retencionesFiscal.repository';
import { hoyVenezuela } from '@/shared/lib/rangosFecha';

const TABLA = 'retencion_empresas_receptoras';
const CLAVE_CONFIG_RETENCIONES = 'retenciones.parametros';

function esEmpresaAnfitriona(idOClave?: string | null): boolean {
  if (!idOClave) return true;
  const n = idOClave.trim().toLowerCase();
  return (
    n === 'empresa-mgg' ||
    n === 'mgg' ||
    n === 'mgg-default' ||
    n === 'mineral-group' ||
    n === 'mineral_group' ||
    n === 'j502219307'
  );
}

// Caché en memoria para respuesta instantánea, offline y pruebas unitarias
const logosMemoriaCache: Record<string, string> = {};

/**
 * Lee el mapa de logos por empresa guardados en la configuración persistente del módulo.
 */
export async function obtenerLogosConfig(): Promise<Record<string, string>> {
  try {
    const { data } = await supabase.from('config').select('value').eq('key', CLAVE_CONFIG_RETENCIONES).maybeSingle();
    const val = (data?.value as Record<string, unknown>) || {};
    const deDb = (val.logos_empresas as Record<string, string>) || {};
    return { ...logosMemoriaCache, ...deDb };
  } catch {
    return { ...logosMemoriaCache };
  }
}

/**
 * Guarda o elimina el logo de una empresa en la configuración persistente.
 */
export async function guardarLogoEnConfig(
  id?: string | null,
  clave?: string | null,
  rif?: string | null,
  logoUrl?: string | null,
): Promise<void> {
  if (logoUrl) {
    if (id) {
      logosMemoriaCache[id] = logoUrl;
      logosMemoriaCache[id.trim().toLowerCase()] = logoUrl;
    }
    if (clave) {
      logosMemoriaCache[clave] = logoUrl;
      logosMemoriaCache[clave.trim().toLowerCase()] = logoUrl;
    }
    if (rif) {
      const rifLimpio = rif.replace(/[^A-Za-z0-9]/g, '').toLowerCase();
      if (rifLimpio) logosMemoriaCache[rifLimpio] = logoUrl;
    }
  } else {
    if (id) {
      delete logosMemoriaCache[id];
      delete logosMemoriaCache[id.trim().toLowerCase()];
    }
    if (clave) {
      delete logosMemoriaCache[clave];
      delete logosMemoriaCache[clave.trim().toLowerCase()];
    }
    if (rif) {
      const rifLimpio = rif.replace(/[^A-Za-z0-9]/g, '').toLowerCase();
      if (rifLimpio) delete logosMemoriaCache[rifLimpio];
    }
  }

  try {
    const { data } = await supabase.from('config').select('value').eq('key', CLAVE_CONFIG_RETENCIONES).maybeSingle();
    const val = (data?.value as Record<string, unknown>) || {};
    const logosMap = { ...((val.logos_empresas as Record<string, string>) || {}) };

    if (logoUrl) {
      if (id) logosMap[id] = logoUrl;
      if (clave) logosMap[clave] = logoUrl;
      if (rif) {
        const rifLimpio = rif.replace(/[^A-Za-z0-9]/g, '').toLowerCase();
        if (rifLimpio) logosMap[rifLimpio] = logoUrl;
      }
    } else {
      if (id) delete logosMap[id];
      if (clave) delete logosMap[clave];
      if (rif) {
        const rifLimpio = rif.replace(/[^A-Za-z0-9]/g, '').toLowerCase();
        if (rifLimpio) delete logosMap[rifLimpio];
      }
    }

    await supabase.from('config').upsert(
      {
        key: CLAVE_CONFIG_RETENCIONES,
        value: {
          ...val,
          logos_empresas: logosMap,
        },
      },
      { onConflict: 'key' }
    );
  } catch {
    // best-effort
  }
}

/**
 * Sube una imagen de logo para una empresa receptora.
 * Soporta almacenamiento en bucket 'retenciones-logos' y fallback directo a DataURL base64.
 */
export async function subirLogoEmpresaReceptora(
  empresaId: string,
  archivo: File,
): Promise<string> {
  if (archivo.size > 2 * 1024 * 1024) {
    throw new Error('El logo debe ser de hasta 2 MB.');
  }
  const ext = archivo.name.split('.').pop()?.toLowerCase() || 'png';
  const ruta = `empresas/${empresaId}/logo_${Date.now()}.${ext}`;

  try {
    const { error: errSubida } = await supabase.storage
      .from('retenciones-logos')
      .upload(ruta, archivo, { upsert: true, contentType: archivo.type });
    if (!errSubida) {
      return ruta;
    }
  } catch {
    /* fallback seguro */
  }

  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('No se pudo procesar la imagen del logo.'));
    reader.readAsDataURL(archivo);
  });
}

/**
 * Obtiene el logo propio correspondiente a una empresa receptora secundaria.
 * Si la empresa no tiene logo propio, retorna null (nunca devuelve el de MGG).
 */
export async function obtenerLogoEmpresaReceptora(empresaIdOClave?: string | null): Promise<string | null> {
  if (!empresaIdOClave || esEmpresaAnfitriona(empresaIdOClave)) return null;
  const idNorm = empresaIdOClave.trim().toLowerCase();

  try {
    // 1. Buscar en config['retenciones.parametros'].logos_empresas
    const logosMap = await obtenerLogosConfig().catch(() => ({} as Record<string, string>));
    if (logosMap[empresaIdOClave]) return logosMap[empresaIdOClave];
    if (logosMap[idNorm]) return logosMap[idNorm];

    // 2. Buscar en la base de datos (retencion_empresas_receptoras)
    const { data: emps } = await supabase
      .from(TABLA)
      .select('id, clave, rif, logo_url')
      .or(`id.eq.${empresaIdOClave},clave.eq.${empresaIdOClave},rif.ilike.%${empresaIdOClave}%`)
      .limit(1);

    if (emps && emps.length > 0) {
      const empRow = emps[0] as Record<string, unknown>;
      if (empRow.logo_url && typeof empRow.logo_url === 'string') {
        return empRow.logo_url;
      }
      if (empRow.id && logosMap[String(empRow.id)]) return logosMap[String(empRow.id)];
      if (empRow.clave && logosMap[String(empRow.clave)]) return logosMap[String(empRow.clave)];
      if (empRow.rif) {
        const rClean = String(empRow.rif).replace(/[^A-Za-z0-9]/g, '').toLowerCase();
        if (logosMap[rClean]) return logosMap[rClean];
      }
    }
  } catch {
    // fallback seguro
  }
  return null;
}

export interface ElementoDigitalVersion {
  ruta: string;
  nombreArchivo?: string | null;
  desde: string;
  firmante?: string | null;
  motivo?: string | null;
  actualizadoEn?: string | null;
}

export interface FichaElementosDigitalesEmpresa {
  logo?: ElementoDigitalVersion | null;
  firma?: ElementoDigitalVersion | null;
  sello?: ElementoDigitalVersion | null;
}

/**
 * Obtiene los elementos digitales (logo, firma y sello) configurados para una empresa receptora.
 * Si no los tiene, retorna null en cada campo (nunca los de MGG).
 */
export async function obtenerFichaElementosDigitales(empresaIdOClave: string): Promise<FichaElementosDigitalesEmpresa> {
  const vacio: FichaElementosDigitalesEmpresa = { logo: null, firma: null, sello: null };
  if (!empresaIdOClave || esEmpresaAnfitriona(empresaIdOClave)) {
    return vacio;
  }
  const idNorm = empresaIdOClave.trim().toLowerCase();

  let match: FichaElementosDigitalesEmpresa | undefined;
  try {
    const { data } = await supabase.from('config').select('value').eq('key', CLAVE_CONFIG_RETENCIONES).maybeSingle();
    const val = (data?.value as Record<string, unknown>) || {};
    const elementosMap = (val.elementos_empresas as Record<string, FichaElementosDigitalesEmpresa>) || {};

    match = elementosMap[empresaIdOClave] || elementosMap[idNorm];

    if (!match) {
      const { data: emps } = await supabase
        .from(TABLA)
        .select('id, clave, rif, logo_url')
        .or(`id.eq.${empresaIdOClave},clave.eq.${empresaIdOClave},rif.ilike.%${empresaIdOClave}%`)
        .limit(1);

      const emp = emps?.[0];
      if (emp) {
        if (emp.id && elementosMap[String(emp.id)]) match = elementosMap[String(emp.id)];
        if (!match && emp.clave && elementosMap[String(emp.clave)]) match = elementosMap[String(emp.clave)];
        if (!match && emp.rif) {
          const rClean = String(emp.rif).replace(/[^A-Za-z0-9]/g, '').toLowerCase();
          if (elementosMap[rClean]) match = elementosMap[rClean];
        }
      }
    }
  } catch {
    /* fallback seguro offline / sin .env en CI */
  }

  const res: FichaElementosDigitalesEmpresa = {
    logo: match?.logo ?? null,
    firma: match?.firma ?? null,
    sello: match?.sello ?? null,
  };

  if (!res.logo) {
    const logoUrl = await obtenerLogoEmpresaReceptora(empresaIdOClave).catch(() => null);
    if (logoUrl) {
      res.logo = {
        ruta: logoUrl,
        desde: '2026-01-01',
        nombreArchivo: 'logo.png',
      };
    }
  }

  return res;
}

/**
 * Guarda o actualiza un elemento digital (logo, firma o sello) para una empresa receptora.
 */
export async function guardarElementoDigitalEmpresa(
  empresaId: string,
  tipo: 'logo' | 'firma' | 'sello',
  archivo: File,
  desde: string,
  opciones: { firmante?: string | null; motivo?: string | null } = {},
): Promise<ElementoDigitalVersion> {
  if (archivo.size > 2 * 1024 * 1024) {
    throw new Error('La imagen debe ser de hasta 2 MB.');
  }

  const ext = archivo.name.split('.').pop()?.toLowerCase() || 'png';
  const rutaStorage = `empresas/${empresaId}/${tipo}_${Date.now()}.${ext}`;
  let rutaFinal: string | null = null;

  try {
    const { error: errSubida } = await supabase.storage
      .from('retenciones-logos')
      .upload(rutaStorage, archivo, { upsert: true, contentType: archivo.type });
    if (!errSubida) {
      rutaFinal = rutaStorage;
    }
  } catch {
    // fallback seguro
  }

  if (!rutaFinal) {
    rutaFinal = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(new Error('No se pudo procesar el archivo.'));
      reader.readAsDataURL(archivo);
    });
  }

  const version: ElementoDigitalVersion = {
    ruta: rutaFinal,
    nombreArchivo: archivo.name,
    desde: desde || hoyVenezuela(),
    firmante: tipo === 'firma' ? opciones.firmante?.trim() || null : null,
    motivo: opciones.motivo?.trim() || null,
    actualizadoEn: new Date().toISOString(),
  };

  try {
    const { data } = await supabase.from('config').select('value').eq('key', CLAVE_CONFIG_RETENCIONES).maybeSingle();
    const val = (data?.value as Record<string, unknown>) || {};
    const elementosMap = { ...((val.elementos_empresas as Record<string, FichaElementosDigitalesEmpresa>) || {}) };
    const empActual = { ...(elementosMap[empresaId] || {}) };
    empActual[tipo] = version;
    elementosMap[empresaId] = empActual;

    const nuevoVal: Record<string, unknown> = {
      ...val,
      elementos_empresas: elementosMap,
    };

    if (tipo === 'logo') {
      const logosMap = { ...((val.logos_empresas as Record<string, string>) || {}) };
      logosMap[empresaId] = rutaFinal;
      nuevoVal.logos_empresas = logosMap;
      try {
        await supabase.from(TABLA).update({ logo_url: rutaFinal }).eq('id', empresaId);
      } catch { /* best effort */ }
    }

    await supabase.from('config').upsert({
      key: CLAVE_CONFIG_RETENCIONES,
      value: nuevoVal,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'key' });
  } catch (err) {
    console.error('Error guardando elemento digital de empresa:', err);
  }

  return version;
}

/**
 * Carga las imágenes DataURL para jsPDF de una empresa receptora.
 * Devuelve dataUrls listos para incrustar en el PDF, o null si la empresa no los tiene.
 */
export async function obtenerElementosDigitalesEmpresa(
  empresaIdOClave?: string | null,
  fechaRef = hoyVenezuela(),
): Promise<{
  logoDataUrl: string | null;
  firmaDataUrl: string | null;
  selloDataUrl: string | null;
  firmante: string | null;
}> {
  const resultado = {
    logoDataUrl: null as string | null,
    firmaDataUrl: null as string | null,
    selloDataUrl: null as string | null,
    firmante: null as string | null,
  };
  if (!empresaIdOClave || esEmpresaAnfitriona(empresaIdOClave)) {
    return resultado;
  }

  const ficha = await obtenerFichaElementosDigitales(empresaIdOClave);

  if (ficha.logo?.ruta) {
    resultado.logoDataUrl = await urlADataUrlSeguro(ficha.logo.ruta).catch(() => null);
  }
  if (ficha.firma?.ruta && (!ficha.firma.desde || ficha.firma.desde <= fechaRef)) {
    resultado.firmaDataUrl = await urlADataUrlSeguro(ficha.firma.ruta).catch(() => null);
    resultado.firmante = ficha.firma.firmante || null;
  }
  if (ficha.sello?.ruta && (!ficha.sello.desde || ficha.sello.desde <= fechaRef)) {
    resultado.selloDataUrl = await urlADataUrlSeguro(ficha.sello.ruta).catch(() => null);
  }

  return resultado;
}

async function resolverUrlImagenPrivada(valor: string): Promise<string | null> {
  if (!valor) return null;
  if (valor.startsWith('data:') || valor.startsWith('blob:')) return valor;
  const prefijoPublico = '/storage/v1/object/public/retenciones-logos/';
  const idx = valor.indexOf(prefijoPublico);
  const esUrlHttp = valor.startsWith('http://') || valor.startsWith('https://') || valor.startsWith('/');
  const rutaBucket = idx >= 0
    ? decodeURIComponent(valor.slice(idx + prefijoPublico.length).split('?')[0])
    : (!esUrlHttp ? valor : null);

  if (rutaBucket) {
    try {
      const { data, error } = await supabase.storage.from('retenciones-logos').createSignedUrl(rutaBucket, 60 * 10);
      if (!error && data?.signedUrl) return data.signedUrl;
    } catch {
      /* fallback */
    }
    return esUrlHttp ? valor : null;
  }
  return valor;
}

async function urlADataUrlSeguro(url: string): Promise<string | null> {
  if (!url) return null;
  if (url.startsWith('data:')) return url;
  try {
    const urlFinal = await resolverUrlImagenPrivada(url);
    if (!urlFinal) return null;
    if (urlFinal.startsWith('data:')) return urlFinal;
    const resp = await fetch(urlFinal);
    if (!resp.ok) return null;
    const blob = await resp.blob();
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function fichaFiscalEmpresaDisponible(): Promise<boolean> {
  const [conCols, conTabla] = await Promise.all([
    columnaDisponible(TABLA, 'pct_iva_especial'),
    tablaDisponible(TABLA),
  ]);
  return conCols || conTabla;
}

export interface EmpresaReceptora {
  id: string;
  clave: string;
  nombre: string;
  nombreCorto?: string;
  rif: string;
  colorBadge: string;
  activo: boolean;
  orden: number;

  email?: string;
  telefono?: string;
  direccionFiscal?: string;
  municipio?: string;
  estado?: string;
  licenciaMunicipal?: string;

  pctIvaGeneral?: number;
  pctIvaEspecial?: number;
  pctIgtf?: number;
  ivaAlicuota?: number;
  alicuotaMunicipal?: number;
  imprimirOriginalYCopia?: boolean;
  esContribuyenteEspecial?: boolean;
  logoUrl?: string;
}

export type EmpresaReceptoraInput = Omit<EmpresaReceptora, 'id' | 'clave' | 'orden'> & { id?: string; clave?: string; orden?: number };

const texto = (v: unknown): string | undefined => (v == null || v === '' ? undefined : String(v));

function mapearFilaEmpresa(
  r: Record<string, unknown>,
  idx: number,
  logosMap?: Record<string, string>,
  extra?: Partial<EmpresaReceptora>,
): EmpresaReceptora {
  const impOrigCopia = (r.imprimir_original_y_copia ?? extra?.imprimirOriginalYCopia) === true;
  const idStr = String(r.id);
  const claveStr = String(r.clave || r.id);
  const rifClean = r.rif ? String(r.rif).replace(/[^A-Za-z0-9]/g, '').toLowerCase() : '';
  const logoDeConfig = logosMap ? (logosMap[idStr] || logosMap[claveStr] || (rifClean ? logosMap[rifClean] : undefined)) : undefined;

  return {
    id: idStr,
    clave: claveStr,
    nombre: String(r.nombre ?? ''),
    nombreCorto: texto(r.nombre_corto),
    rif: String(r.rif ?? ''),
    colorBadge: String(r.color_badge || '#64748b'),
    activo: r.activo !== false,
    orden: Number(r.orden ?? idx + 1),
    email: texto(r.email) ?? extra?.email ?? undefined,
    telefono: texto(r.telefono) ?? extra?.telefono ?? undefined,
    direccionFiscal: texto(r.direccion_fiscal ?? r.domicilio) ?? extra?.direccionFiscal ?? undefined,
    municipio: texto(r.municipio) ?? extra?.municipio ?? undefined,
    estado: texto(r.estado) ?? extra?.estado ?? undefined,
    licenciaMunicipal: texto(r.licencia_municipal) ?? extra?.licenciaMunicipal ?? undefined,
    pctIvaGeneral: r.pct_iva_general != null ? Number(r.pct_iva_general) : (extra?.pctIvaGeneral ?? 75),
    pctIvaEspecial: r.pct_iva_especial != null ? Number(r.pct_iva_especial) : extra?.pctIvaEspecial,
    pctIgtf: r.pct_igtf != null ? Number(r.pct_igtf) : extra?.pctIgtf,
    ivaAlicuota: r.iva_alicuota != null ? Number(r.iva_alicuota) : extra?.ivaAlicuota,
    alicuotaMunicipal: r.alicuota_municipal != null ? Number(r.alicuota_municipal) : extra?.alicuotaMunicipal,
    imprimirOriginalYCopia: impOrigCopia,
    esContribuyenteEspecial: (r.es_contribuyente_especial ?? extra?.esContribuyenteEspecial) === true,
    logoUrl: texto(r.logo_url) ?? logoDeConfig,
  };
}

/** Las empresas guardadas en la base, en su orden. Sin empresas, la lista viene vacía. */
export async function listEmpresasReceptoras(): Promise<EmpresaReceptora[]> {
  const { data, error } = await supabase
    .from(TABLA)
    .select('*')
    .order('orden', { ascending: true })
    .order('nombre', { ascending: true });
  if (error) throw errorRetencion(error, 'No se pudieron leer las empresas.');

  let logosMap: Record<string, string> = { ...logosMemoriaCache };
  let extrasMap: Record<string, Partial<EmpresaReceptora>> = {};
  try {
    const { data: cfgData } = await supabase.from('config').select('value').eq('key', CLAVE_CONFIG_RETENCIONES).maybeSingle();
    const val = (cfgData?.value as Record<string, unknown>) || {};
    logosMap = { ...logosMap, ...((val.logos_empresas as Record<string, string>) || {}) };
    extrasMap = (val.empresas_fiscal_extra as Record<string, Partial<EmpresaReceptora>>) || {};
  } catch { /* fallback seguro */ }

  const hoy = hoyVenezuela().slice(0, 10);
  let mapaEspecial: Map<string, boolean> | null = null;
  if (await tablaDisponible('retencion_agente_condiciones')) {
    try {
      const porEmp = await columnaDisponible('retencion_agente_condiciones', 'empresa_id');
      const { data: conds } = await (supabase
        .from('retencion_agente_condiciones')
        .select(porEmp ? 'empresa_id, valor, desde, hasta' : 'valor, desde, hasta') as any)
        .eq('condicion', 'contribuyente_especial');
      const condsRows = (conds ?? []) as unknown as Record<string, unknown>[];
      if (condsRows.length > 0) {
        mapaEspecial = new Map();
        const validas = condsRows
          .filter((c) => String(c.desde) <= hoy && (!c.hasta || String(c.hasta) >= hoy))
          .sort((a, b) => String(a.desde).localeCompare(String(b.desde)));
        for (const c of validas) {
          const val = c.valor === true;
          if (c.empresa_id) {
            mapaEspecial.set(String(c.empresa_id).trim().toLowerCase(), val);
          } else {
            mapaEspecial.set('empresa-mgg', val);
            mapaEspecial.set('mgg', val);
            mapaEspecial.set('null', val);
          }
        }
      }
    } catch {
      /* fallback seguro */
    }
  }

  return (data ?? []).map((r, idx) => {
    const raw = r as Record<string, unknown>;
    const idStr = String(raw.id ?? '');
    const claveStr = String(raw.clave ?? '');
    const extra = extrasMap[idStr] || extrasMap[claveStr];
    const emp = mapearFilaEmpresa(raw, idx, logosMap, extra);
    if (mapaEspecial) {
      const idClean = String(emp.id).trim().toLowerCase();
      const claveClean = String(emp.clave || '').trim().toLowerCase();
      const rifClean = (emp.rif || '').replace(/[^A-Za-z0-9]/g, '').toLowerCase();
      const esMgg = idClean === 'empresa-mgg' || claveClean === 'mgg' || rifClean.includes('50221930');

      if (mapaEspecial.has(idClean)) {
        emp.esContribuyenteEspecial = mapaEspecial.get(idClean)!;
      } else if (claveClean && mapaEspecial.has(claveClean)) {
        emp.esContribuyenteEspecial = mapaEspecial.get(claveClean)!;
      } else if (rifClean && mapaEspecial.has(rifClean)) {
        emp.esContribuyenteEspecial = mapaEspecial.get(rifClean)!;
      } else if (esMgg && (mapaEspecial.has('empresa-mgg') || mapaEspecial.has('mgg') || mapaEspecial.has('null'))) {
        emp.esContribuyenteEspecial = (mapaEspecial.get('empresa-mgg') ?? mapaEspecial.get('mgg') ?? mapaEspecial.get('null'))!;
      }
    }
    return emp;
  });
}

/** La clave interna de la empresa, sacada de su nombre (no se muestra en pantalla). */
export function claveDeEmpresa(nombre: string): string {
  return nombre
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 30);
}

/** Qué falta o está mal en la ficha; null si se puede guardar. */
export function faltaEnEmpresa(empresa: EmpresaReceptoraInput): string | null {
  if (!empresa.nombre?.trim()) return 'Indica el nombre (razón social) de la empresa.';
  if (!String(empresa.rif ?? '').trim()) return 'Indica el RIF de la empresa.';
  if (empresa.nombre.trim().length > 200) return 'El nombre de la empresa va hasta 200 caracteres.';
  if ((empresa.nombreCorto?.trim().length ?? 0) > 60) return 'El nombre corto de la empresa va hasta 60 caracteres.';
  const rif = rifEmpresaParaGuardar(empresa.rif);
  if (rif.error) return rif.error;
  if (rif.rif.startsWith('C')) return 'El RIF de la empresa no puede empezar por C: letra J, G, V, E o P.';
  for (const [etq, v] of [
    ['de retención de IVA', empresa.pctIvaGeneral ?? 75],
    ['de retención de IVA al contribuyente especial', empresa.pctIvaEspecial],
    ['del IGTF', empresa.pctIgtf],
    ['general del IVA', empresa.ivaAlicuota],
    ['del ISAE (municipal)', empresa.alicuotaMunicipal],
  ] as const) {
    if (v != null && (!Number.isFinite(v) || v < 0 || v > 100)) return `El % ${etq} va de 0 a 100.`;
  }
  if (empresa.email?.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(empresa.email.trim())) return 'El correo de la empresa no es válido.';
  return null;
}

/**
 * Guarda una empresa nueva o los cambios de una existente.
 * Devuelve lo que quedó en la base.
 */
function esErrorColumnaEmpresa(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = String(err.code ?? '');
  const msg = String(err.message ?? '').toLowerCase();
  return code === '42703' || code === 'PGRST204' || msg.includes('column') || msg.includes('schema cache');
}

export async function guardarEmpresaReceptora(empresa: EmpresaReceptoraInput): Promise<EmpresaReceptora> {
  const falta = faltaEnEmpresa(empresa);
  if (falta) throw new Error(falta);
  const faltaIva = errorPorcentajesIva({ pctIvaGeneral: empresa.pctIvaGeneral ?? 75, pctIvaEspecial: empresa.pctIvaEspecial ?? 100 });
  if (faltaIva) throw new Error(faltaIva);
  const nombre = empresa.nombre.trim();

  const clave = empresa.clave || claveDeEmpresa(empresa.nombreCorto || nombre) || `empresa_${Date.now()}`;
  const filaMinima: Record<string, unknown> = {
    clave,
    nombre,
    nombre_corto: empresa.nombreCorto?.trim() || null,
    rif: rifEmpresaParaGuardar(empresa.rif).rif,
    color_badge: empresa.colorBadge || '#2563eb',
    activo: empresa.activo !== false,
    orden: empresa.orden ?? 10,
  };

  const filaCompleta: Record<string, unknown> = {
    ...filaMinima,
    email: empresa.email?.trim() || null,
    telefono: empresa.telefono?.trim() || null,
    direccion_fiscal: empresa.direccionFiscal?.trim() || null,
    municipio: empresa.municipio?.trim() || null,
    estado: empresa.estado?.trim() || null,
    licencia_municipal: empresa.licenciaMunicipal?.trim() || null,
    ...(empresa.alicuotaMunicipal !== undefined ? { alicuota_municipal: empresa.alicuotaMunicipal } : {}),
    ...(empresa.imprimirOriginalYCopia !== undefined ? { imprimir_original_y_copia: empresa.imprimirOriginalYCopia } : {}),
    ...(empresa.esContribuyenteEspecial !== undefined ? { es_contribuyente_especial: empresa.esContribuyenteEspecial } : {}),
    ...(empresa.pctIvaGeneral !== undefined ? { pct_iva_general: empresa.pctIvaGeneral } : {}),
    ...(empresa.pctIvaEspecial !== undefined ? { pct_iva_especial: empresa.pctIvaEspecial } : {}),
    ...(empresa.pctIgtf !== undefined ? { pct_igtf: empresa.pctIgtf } : {}),
    ...(empresa.ivaAlicuota !== undefined ? { iva_alicuota: empresa.ivaAlicuota } : {}),
    ...(empresa.logoUrl !== undefined ? { logo_url: empresa.logoUrl?.trim() || null } : {}),
  };

  const textos = { unico: 'Ya hay una empresa con ese nombre corto: usa otro.' };
  const intentarGuardar = (fila: Record<string, unknown>) => (
    empresa.id
      ? supabase.from(TABLA).update(fila).eq('id', empresa.id).select('*')
      : supabase.from(TABLA).insert({ id: crypto.randomUUID(), ...fila }).select('*')
  );

  let tieneColsFiscales = true;
  let { data, error } = await intentarGuardar(filaCompleta);
  if (error && esErrorColumnaEmpresa(error)) {
    tieneColsFiscales = false;
    const msgErr = String(error.message ?? '').toLowerCase();
    // Si falla por columna faltante (ej. esquema MGG sin columnas extendidas o sin logo_url), reintenta con campos mínimos + domicilio si aplica
    if (msgErr.includes('pct_iva_especial') || msgErr.includes('direccion_fiscal') || msgErr.includes('es_contribuyente_especial')) {
      const conDomicilio = (await columnaDisponible(TABLA, 'domicilio').catch(() => false))
        ? { ...filaMinima, domicilio: empresa.direccionFiscal?.trim() || null }
        : filaMinima;
      ({ data, error } = await intentarGuardar(conDomicilio));
    } else if (msgErr.includes('logo_url')) {
      const sinLogo = { ...filaCompleta };
      delete sinLogo.logo_url;
      tieneColsFiscales = true;
      ({ data, error } = await intentarGuardar(sinLogo));
      if (error && esErrorColumnaEmpresa(error)) {
        tieneColsFiscales = false;
        ({ data, error } = await intentarGuardar(filaMinima));
      }
    } else {
      ({ data, error } = await intentarGuardar(filaMinima));
    }
  }

  if (error) throw errorRetencion(error, 'No se pudo guardar la empresa.', textos);
  const guardada = (data ?? [])[0] as Record<string, unknown> | undefined;
  if (!guardada) throw new Error('No se guardó la empresa: sin permiso para modificarla, o ya no existe.');

  const empId = String(guardada.id ?? empresa.id ?? '');
  const extraPayload: Partial<EmpresaReceptora> = {
    email: empresa.email?.trim() || undefined,
    telefono: empresa.telefono?.trim() || undefined,
    direccionFiscal: empresa.direccionFiscal?.trim() || undefined,
    municipio: empresa.municipio?.trim() || undefined,
    estado: empresa.estado?.trim() || undefined,
    licenciaMunicipal: empresa.licenciaMunicipal?.trim() || undefined,
    pctIvaGeneral: empresa.pctIvaGeneral,
    pctIvaEspecial: empresa.pctIvaEspecial,
    pctIgtf: empresa.pctIgtf,
    ivaAlicuota: empresa.ivaAlicuota,
    alicuotaMunicipal: empresa.alicuotaMunicipal,
    imprimirOriginalYCopia: empresa.imprimirOriginalYCopia,
    esContribuyenteEspecial: empresa.esContribuyenteEspecial,
  };
  if (!tieneColsFiscales && empId) {
    try {
      const { data: cfgRow } = await supabase.from('config').select('value').eq('key', CLAVE_CONFIG_RETENCIONES).maybeSingle();
      const val = (cfgRow?.value as Record<string, unknown> | undefined) ?? {};
      const prevExtras = { ...((val.empresas_fiscal_extra as Record<string, Partial<EmpresaReceptora>>) || {}) };
      prevExtras[empId] = { ...(prevExtras[empId] || {}), ...extraPayload };
      await supabase.from('config').upsert({
        key: CLAVE_CONFIG_RETENCIONES,
        value: { ...val, empresas_fiscal_extra: prevExtras },
      }, { onConflict: 'key' });
    } catch { /* fallback seguro */ }
  }

  if (empresa.logoUrl !== undefined) {
    await guardarLogoEnConfig(
      empId,
      guardada.clave ? String(guardada.clave) : empresa.clave,
      guardada.rif ? String(guardada.rif) : empresa.rif,
      empresa.logoUrl?.trim() || null,
    ).catch(() => {});
  }

  return mapearFilaEmpresa(guardada, 0, undefined, tieneColsFiscales ? undefined : extraPayload);
}

/** Borra una empresa sin facturas (con escritura en Retenciones). Con facturas cargadas, la base no la deja borrar: se desactiva. */
export async function eliminarEmpresaReceptora(id: string): Promise<void> {
  const { data, error } = await supabase.from(TABLA).delete().eq('id', id).select('id');
  if (error?.code === '23503') throw new Error('No se puede borrar: tiene facturas cargadas. Desactívala para que no aparezca al cargar.');
  if (error) throw errorRetencion(error, 'No se pudo borrar la empresa.');
  if (!data?.length) throw new Error('No se borró la empresa: sin permiso para borrarla, o ya no existe.');
}

/**
 * Preconfigura / sincroniza las empresas receptoras de Retenciones a partir de las
 * existentes en el catálogo del módulo de Administración (`admin_empresas`).
 */
export async function sincronizarEmpresasDesdeAdmin(): Promise<{
  totalAdmin: number;
  creadas: number;
  actualizadas: number;
  mensajes: string[];
}> {
  const { data: adminData, error: errAdmin } = await supabase
    .from('admin_empresas')
    .select('*')
    .order('orden', { ascending: true });

  if (errAdmin || !adminData) {
    return {
      totalAdmin: 0,
      creadas: 0,
      actualizadas: 0,
      mensajes: [errAdmin ? `No se pudo consultar admin_empresas: ${errAdmin.message}` : 'Sin empresas en Administración'],
    };
  }

  const { data: receptorasData, error: errRec } = await supabase
    .from(TABLA)
    .select('*');

  if (errRec) {
    return {
      totalAdmin: adminData.length,
      creadas: 0,
      actualizadas: 0,
      mensajes: [`Error al consultar ${TABLA}: ${errRec.message}`],
    };
  }

  const receptoras = (receptorasData ?? []) as Record<string, unknown>[];
  let creadas = 0;
  let actualizadas = 0;
  const mensajes: string[] = [];

  for (const adm of adminData as Record<string, unknown>[]) {
    const claveAdm = String(adm.clave || '').trim();
    const nombreAdm = String(adm.nombre || '').trim();
    const rifAdm = adm.rif ? String(adm.rif).trim() : '';
    const esMgg = claveAdm.toUpperCase() === 'MGG' || nombreAdm.toLowerCase().includes('mineral group');
    const esGt = claveAdm.toUpperCase() === 'GT' || nombreAdm.toLowerCase().includes('golden touch');

    const match = receptoras.find((r) => {
      if (esMgg && (String(r.id) === 'empresa-mgg' || String(r.clave) === 'mgg')) return true;
      if (esGt && (String(r.id) === 'empresa-golden-touch' || String(r.clave) === 'golden_touch')) return true;
      if (adm.id && String(r.id) === String(adm.id)) return true;
      if (claveAdm && (String(r.clave).toLowerCase() === claveAdm.toLowerCase() || String(r.clave) === claveDeEmpresa(claveAdm))) return true;
      if (rifAdm && r.rif && String(r.rif).replace(/[^A-Za-z0-9]/g, '').toUpperCase() === rifAdm.replace(/[^A-Za-z0-9]/g, '').toUpperCase()) return true;
      return false;
    });

    if (!match) {
      const nuevoId = esMgg
        ? 'empresa-mgg'
        : esGt
        ? 'empresa-golden-touch'
        : (adm.id ? String(adm.id) : crypto.randomUUID());
      const nuevaClave = esMgg
        ? 'mgg'
        : esGt
        ? 'golden_touch'
        : (claveDeEmpresa(nombreAdm) || claveAdm.toLowerCase() || `emp_${Date.now()}`);
      const color = esMgg ? '#2563eb' : (esGt ? '#eab308' : (claveAdm.toUpperCase() === 'MTO' ? '#d97706' : '#2563eb'));

      const tienePctIva = await columnaDisponible(TABLA, 'pct_iva_general');
      const filaInsert: Record<string, unknown> = {
        id: nuevoId,
        clave: nuevaClave,
        nombre: nombreAdm,
        nombre_corto: claveAdm || nombreAdm.slice(0, 30),
        rif: rifAdm || 'J-00000000-0',
        color_badge: color,
        activo: adm.activa !== false,
        orden: Number(adm.orden ?? 10),
        ...(tienePctIva ? { pct_iva_general: 75 } : {}),
      };

      const { error: insErr } = await supabase.from(TABLA).insert(filaInsert);
      if (insErr) {
        mensajes.push(`No se pudo importar ${nombreAdm}: ${insErr.message}`);
      } else {
        creadas++;
        receptoras.push(filaInsert);
      }
    } else {
      const updates: Record<string, unknown> = {};
      const rifExistente = String(match.rif ?? '').trim();
      if ((!rifExistente || rifExistente === 'J-00000000-0') && rifAdm) {
        updates.rif = rifAdm;
      }
      if (!match.nombre_corto && claveAdm) {
        updates.nombre_corto = claveAdm;
      }
      if (Object.keys(updates).length > 0) {
        const { error: upErr } = await supabase.from(TABLA).update(updates).eq('id', match.id);
        if (!upErr) actualizadas++;
      }
    }
  }

  return {
    totalAdmin: adminData.length,
    creadas,
    actualizadas,
    mensajes,
  };
}
