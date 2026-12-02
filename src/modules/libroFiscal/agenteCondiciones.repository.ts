/* ============================================================
   Golden Touch · Retenciones · Régimen de la empresa por impuesto (R1)

   Si la empresa es agente de retención o de percepción de un impuesto, y si
   es contribuyente especial (de la empresa, sin impuesto), con vigencia desde
   una fecha. El Régimen escribe SOLO aquí: mientras conviva con el JSON de
   Parámetros, la base copia el valor vigente hoy a ese JSON. El trigger del
   régimen lee la condición a la fecha de cada retención.
   Depende del paquete R1; no se monta en pantalla hasta que BD lo confirme.
   ============================================================ */
import { supabase } from '@/shared/lib/supabase';
import type { ClaveImpuesto } from './entes.repository';
import { errorRetencion } from './erroresRetencion';
import { faltaEnFechaRango } from './parametrosNumeros';
import * as disp from './disponibilidad';
import { esEmpresaPrincipal, ID_EMPRESA_PRINCIPAL } from '../retenciones/empresaActual';

const tablaDisponible = (t: string) =>
  Object.keys(disp).includes('tablaDisponible') ? disp.tablaDisponible(t) : Promise.resolve(false);
const regimenPorEmpresaDisponible = () =>
  Object.keys(disp).includes('regimenPorEmpresaDisponible') ? disp.regimenPorEmpresaDisponible() : Promise.resolve(false);

const T_CONDICIONES = 'retencion_agente_condiciones';

export type CondicionAgente = 'agente_retencion' | 'agente_percepcion' | 'contribuyente_especial';

export const CONDICIONES: { key: CondicionAgente; label: string; porImpuesto: boolean }[] = [
  { key: 'agente_retencion', label: 'Agente de retención', porImpuesto: true },
  { key: 'agente_percepcion', label: 'Agente de percepción', porImpuesto: true },
  { key: 'contribuyente_especial', label: 'Contribuyente especial', porImpuesto: false },
];

export interface CondicionRegistrada {
  id: string;
  /** Multi-empresa (D2): la empresa de esta condición. null si la base aún no trae la columna. */
  empresaId: string | null;
  impuestoClave: ClaveImpuesto | null;
  condicion: CondicionAgente;
  valor: boolean;
  desde: string;
  hasta: string | null;
  motivo: string;
  fuente: string | null;
  actualizadoEn: string | null;
  actualizadoPor: string | null;
}

const texto = (v: unknown) => (v == null || String(v).trim() === '' ? null : String(v));
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

export function aCondicion(r: Record<string, unknown>): CondicionRegistrada {
  return {
    id: String(r.id), empresaId: texto(r.empresa_id), impuestoClave: texto(r.impuesto_clave) as ClaveImpuesto | null,
    condicion: r.condicion as CondicionAgente, valor: r.valor === true,
    desde: String(r.desde ?? ''), hasta: texto(r.hasta), motivo: String(r.motivo ?? ''), fuente: texto(r.fuente),
    actualizadoEn: texto(r.actualizado_en), actualizadoPor: texto(r.actualizado_por),
  };
}

/** El valor vigente en una fecha, de una lista (igual que retencion_agente_condicion, sin la vuelta al JSON). */
export function condicionVigente(xs: CondicionRegistrada[], impuesto: ClaveImpuesto | null, condicion: CondicionAgente, fecha: string): CondicionRegistrada | null {
  return xs.filter((c) => c.impuestoClave === impuesto && c.condicion === condicion
    && c.desde <= fecha && (!c.hasta || c.hasta >= fecha))
    .sort((a, b) => b.desde.localeCompare(a.desde))[0] ?? null;
}

/**
 * El historial completo, el más nuevo primero. D2: con el régimen por empresa en la base
 * y una empresa dada, solo las de ESA empresa; si no (o sin empresa), todas (GT como hoy).
 */
export async function listCondiciones(empresaId?: string | null): Promise<CondicionRegistrada[]> {
  if (Object.keys(disp).includes('columnaDisponible') && !(await tablaDisponible(T_CONDICIONES))) return [];
  let q = supabase.from(T_CONDICIONES).select('*').order('desde', { ascending: false });
  if (empresaId && (await regimenPorEmpresaDisponible())) q = q.eq('empresa_id', empresaId);
  const { data, error } = await q;
  if (error) throw errorRetencion(error, 'No se pudo leer el régimen de la empresa.');
  return (data ?? []).map((r) => aCondicion(r as Record<string, unknown>));
}

/** Lo que dice la base para un impuesto, una condición y una fecha (con la vuelta al JSON mientras convivan). */
export async function consultarCondicion(impuesto: ClaveImpuesto | null, condicion: CondicionAgente, fecha: string): Promise<boolean> {
  if (Object.keys(disp).includes('columnaDisponible') && !(await tablaDisponible(T_CONDICIONES))) return false;
  const { data, error } = await supabase.rpc('retencion_agente_condicion', { p_impuesto: impuesto, p_condicion: condicion, p_fecha: fecha });
  if (error) throw errorRetencion(error, 'No se pudo consultar el régimen de la empresa.');
  return data === true;
}

export interface CondicionNueva {
  /** null solo para «contribuyente especial», que es de la empresa. */
  impuestoClave: ClaveImpuesto | null;
  condicion: CondicionAgente;
  valor: boolean;
  desde: string;
  hasta?: string | null;
  motivo: string;
  /** Providencia o acto que designa. */
  fuente?: string | null;
}

export function faltaEnCondicion(c: CondicionNueva): string | null {
  if (!CONDICIONES.some((x) => x.key === c.condicion)) return 'La condición es agente de retención, agente de percepción o contribuyente especial.';
  const porImpuesto = c.condicion !== 'contribuyente_especial';
  if (porImpuesto && !c.impuestoClave) return 'Indica el impuesto de esa condición.';
  if (!porImpuesto && c.impuestoClave) return 'Contribuyente especial es de la empresa, no de un impuesto.';
  if (!FECHA.test(c.desde)) return 'Indica desde qué fecha vale.';
  const faltaDesde = faltaEnFechaRango(c.desde, 'la fecha «desde»');
  if (faltaDesde) return faltaDesde;
  if (c.hasta) {
    if (!FECHA.test(c.hasta)) return 'La fecha «hasta» no es válida.';
    const faltaHasta = faltaEnFechaRango(c.hasta, 'la fecha «hasta»');
    if (faltaHasta) return faltaHasta;
    if (c.hasta < c.desde) return 'La fecha «hasta» no puede ser anterior a «desde».';
  }
  if (!c.motivo.trim()) return 'Indica el motivo: queda en el historial del régimen.';
  return null;
}

/**
 * Registra un cambio del régimen desde una fecha. No se edita lo anterior: queda en el
 * historial. D2: con el régimen por empresa en la base, la condición se marca para ESA
 * empresa (empresa_id en el payload; la RLS no lo mira, solo puede('retenciones')/admin);
 * sin la columna (D2 sin aplicar) cae al default GT de la base.
 */
export async function registrarCondicion(c: CondicionNueva, empresaId?: string | null): Promise<string> {
  const falta = faltaEnCondicion(c);
  if (falta) throw new Error(falta);
  const fila: Record<string, unknown> = {
    impuesto_clave: c.condicion === 'contribuyente_especial' ? null : c.impuestoClave,
    condicion: c.condicion, valor: c.valor, desde: c.desde, hasta: c.hasta || null,
    motivo: c.motivo.trim(), fuente: c.fuente?.trim() || null,
  };
  if (empresaId && (await regimenPorEmpresaDisponible())) fila.empresa_id = empresaId;
  const { data, error } = await supabase.from(T_CONDICIONES).insert(fila).select('id');
  if (error) {
    throw errorRetencion(error, 'No se pudo guardar el régimen.', {
      unico: 'Ya hay un cambio de esa condición que empieza en esa fecha: elige otra fecha.',
      regla: 'Revisa el régimen: «especial» va sin impuesto; agente de retención o de percepción, con su impuesto.',
    });
  }
  const id = (data as { id: string }[] | null)?.[0]?.id;
  if (!id) throw new Error('No se guardó el régimen: sin permiso de escritura en Retenciones.');
  const esPrincipal = !empresaId || esEmpresaPrincipal({ id: empresaId });
  if (esPrincipal) {
    try {
      const { data: cfgRow } = await supabase.from('config').select('value').eq('key', 'retenciones.parametros').maybeSingle();
      if (cfgRow?.value) {
        const v = { ...(cfgRow.value as Record<string, unknown>) };
        if (c.condicion === 'agente_retencion' && c.impuestoClave === 'IVA') v.agente_retencion_iva = c.valor;
        if (c.condicion === 'contribuyente_especial') v.contribuyente_especial = c.valor;
        if (c.condicion === 'agente_retencion' && c.impuestoClave === 'MUNICIPAL') v.retiene_municipal = c.valor;
        if (c.condicion === 'agente_retencion' && c.impuestoClave === 'ESTADAL') v.retiene_estadal = c.valor;
        if (c.condicion === 'agente_retencion' && c.impuestoClave === 'ISLR') v.retiene_islr = c.valor;
        await supabase.from('config').update({ value: v }).eq('key', 'retenciones.parametros');
      }
    } catch {
      /* sincronización accesoria */
    }
  }
  return id;
}

/**
 * Guarda o actualiza una condición en la base de datos sin fallar por duplicados de la misma fecha «desde».
 */
export async function guardarOActualizarCondicion(c: CondicionNueva, empresaId?: string | null): Promise<string> {
  const falta = faltaEnCondicion(c);
  if (falta) throw new Error(falta);

  let q = supabase.from(T_CONDICIONES).select('id').eq('condicion', c.condicion).eq('desde', c.desde);
  if (c.condicion === 'contribuyente_especial') {
    q = q.is('impuesto_clave', null);
  } else {
    q = q.eq('impuesto_clave', c.impuestoClave);
  }
  if (empresaId && (await regimenPorEmpresaDisponible())) {
    q = q.eq('empresa_id', empresaId);
  }
  const { data: existente } = await q.maybeSingle();

  if (existente?.id) {
    await actualizarCondicion(existente.id, c);
    return existente.id;
  }
  return registrarCondicion(c, empresaId);
}

/**
 * Aplica el régimen maestro (Contribuyente Ordinario o Contribuyente Especial)
 * actualizando en bloque las condiciones pertinentes y sincronizando la configuración general.
 */
export async function aplicarRegimenMaestro({
  empresaId,
  esEspecial,
  desde,
  motivo,
  fuente,
}: {
  empresaId?: string | null;
  esEspecial: boolean;
  desde: string;
  motivo: string;
  fuente?: string | null;
}): Promise<void> {
  const realCheck = Object.keys(disp).includes('columnaDisponible');
  const hayTablaCond = realCheck ? await tablaDisponible(T_CONDICIONES) : true;
  if (hayTablaCond) {
    const condiciones: CondicionNueva[] = [
      {
        impuestoClave: 'IVA',
        condicion: 'agente_retencion',
        valor: esEspecial,
        desde,
        motivo,
        fuente: fuente || null,
      },
      {
        impuestoClave: null,
        condicion: 'contribuyente_especial',
        valor: esEspecial,
        desde,
        motivo,
        fuente: fuente || null,
      },
      {
        impuestoClave: 'IGTF',
        condicion: 'agente_percepcion',
        valor: esEspecial,
        desde,
        motivo,
        fuente: fuente || null,
      },
      {
        impuestoClave: 'ISLR',
        condicion: 'agente_retencion',
        valor: true,
        desde,
        motivo,
        fuente: null,
      },
      {
        impuestoClave: 'MUNICIPAL',
        condicion: 'agente_retencion',
        valor: true,
        desde,
        motivo,
        fuente: null,
      },
    ];

    for (const cond of condiciones) {
      await guardarOActualizarCondicion(cond, empresaId);
    }
  }

  const esPrincipal = !empresaId || esEmpresaPrincipal({ id: empresaId });

  // Sincronización en retencion_empresas_receptoras (para multi-empresa)
  try {
    if (empresaId) {
      await supabase
        .from('retencion_empresas_receptoras')
        .update({ es_contribuyente_especial: esEspecial })
        .or(`id.eq.${empresaId},clave.eq.${empresaId}`);
    }
    if (esPrincipal) {
      await supabase
        .from('retencion_empresas_receptoras')
        .update({ es_contribuyente_especial: esEspecial })
        .or(`id.eq.${ID_EMPRESA_PRINCIPAL},clave.eq.mgg,rif.ilike.%50221930%`);
    }
  } catch {
    /* sincronización accesoria */
  }

  // Sincronización en tabla config y retencion_config (exclusivamente para la empresa anfitriona MGG)
  if (esPrincipal) {
    try {
      const { data: cfgRow } = await supabase.from('config').select('value').eq('key', 'retenciones.parametros').maybeSingle();
      const previo = (cfgRow?.value as Record<string, unknown> | undefined) ?? {};
      const v = {
        ...previo,
        agente_retencion_iva: esEspecial,
        contribuyente_especial: esEspecial,
      };
      await supabase.from('config').upsert({ key: 'retenciones.parametros', value: v }, { onConflict: 'key' });
    } catch {
      /* sincronización accesoria */
    }
    try {
      if (!Object.keys(disp).includes('columnaDisponible') || (await tablaDisponible('retencion_config'))) {
        await supabase.from('retencion_config').update({ es_contribuyente_especial: esEspecial }).eq('id', true);
      }
    } catch {
      /* sincronización accesoria */
    }
  }
}

/**
 * Fecha más antigua desde la cual la empresa fue designada como agente de retención (IVA o especial).
 * Si no hay registros en retencion_agente_condiciones, devuelve el fallback '2026-10-01'.
 */
export async function fechaDesdeAgenteRetencion(): Promise<string> {
  try {
    const list = await listCondiciones();
    const agentes = list.filter((c) => c.valor && (
      c.condicion === 'contribuyente_especial' || (c.condicion === 'agente_retencion' && (c.impuestoClave === 'IVA' || !c.impuestoClave))
    ));
    if (agentes.length > 0) {
      agentes.sort((a, b) => a.desde.localeCompare(b.desde));
      return agentes[0].desde;
    }
  } catch {
    // Si no está disponible o falla la red
  }
  return '2026-10-01';
}

/** Comprueba si en una fecha dada la empresa retenía IVA (por ser agente de retención o contribuyente especial). */
export function empresaEsAgenteEnFecha(xs: CondicionRegistrada[], fecha: string, impuesto: ClaveImpuesto = 'IVA'): boolean {
  if (!xs || xs.length === 0) return false;
  const vImp = condicionVigente(xs, impuesto, 'agente_retencion', fecha);
  const vEsp = condicionVigente(xs, null, 'contribuyente_especial', fecha);
  return (vImp?.valor === true) || (vEsp?.valor === true);
}

/** Modifica un registro existente del historial del régimen (por ejemplo, corregir la fecha desde). */
export async function actualizarCondicion(id: string, c: Partial<CondicionNueva>): Promise<void> {
  const updateData: Record<string, unknown> = {};
  if (c.desde !== undefined) {
    if (!FECHA.test(c.desde)) throw new Error('Indica una fecha válida (AAAA-MM-DD).');
    const faltaDesde = faltaEnFechaRango(c.desde, 'la fecha «desde»');
    if (faltaDesde) throw new Error(faltaDesde);
    updateData.desde = c.desde;
  }
  if (c.hasta !== undefined) {
    if (c.hasta) {
      if (!FECHA.test(c.hasta)) throw new Error('La fecha «hasta» no es válida.');
      const faltaHasta = faltaEnFechaRango(c.hasta, 'la fecha «hasta»');
      if (faltaHasta) throw new Error(faltaHasta);
      if (c.desde && c.hasta < c.desde) throw new Error('La fecha «hasta» no puede ser anterior a «desde».');
    }
    updateData.hasta = c.hasta || null;
  }
  if (c.valor !== undefined) updateData.valor = c.valor;
  if (c.motivo !== undefined) {
    if (!c.motivo.trim()) throw new Error('Indica el motivo: queda en el historial del régimen.');
    updateData.motivo = c.motivo.trim();
  }
  if (c.fuente !== undefined) updateData.fuente = c.fuente?.trim() || null;
  if (c.impuestoClave !== undefined) updateData.impuesto_clave = c.impuestoClave;
  if (c.condicion !== undefined) updateData.condicion = c.condicion;

  const { data, error } = await supabase.from(T_CONDICIONES).update(updateData).eq('id', id).select('id');
  if (error) {
    throw errorRetencion(error, 'No se pudo actualizar el registro del régimen.', {
      unico: 'Ya hay un registro con esa misma fecha de inicio.',
    });
  }
  if (!data?.length) throw new Error('No se actualizó el régimen: sin permiso de escritura en Retenciones, o el registro ya no existe.');
  try {
    const { data: row } = await supabase.from(T_CONDICIONES).select('empresa_id, condicion, impuesto_clave, valor').eq('id', id).maybeSingle();
    if (row && (!row.empresa_id || esEmpresaPrincipal({ id: String(row.empresa_id) }))) {
      const { data: cfgRow } = await supabase.from('config').select('value').eq('key', 'retenciones.parametros').maybeSingle();
      if (cfgRow?.value) {
        const v = { ...(cfgRow.value as Record<string, unknown>) };
        if (row.condicion === 'agente_retencion' && row.impuesto_clave === 'IVA') v.agente_retencion_iva = row.valor;
        if (row.condicion === 'contribuyente_especial') v.contribuyente_especial = row.valor;
        if (row.condicion === 'agente_retencion' && row.impuesto_clave === 'MUNICIPAL') v.retiene_municipal = row.valor;
        if (row.condicion === 'agente_retencion' && row.impuesto_clave === 'ESTADAL') v.retiene_estadal = row.valor;
        if (row.condicion === 'agente_retencion' && row.impuesto_clave === 'ISLR') v.retiene_islr = row.valor;
        await supabase.from('config').update({ value: v }).eq('key', 'retenciones.parametros');
      }
    }
  } catch {
    /* sincronización accesoria */
  }
}

/** Elimina un registro del régimen. */
export async function eliminarCondicion(id: string): Promise<void> {
  const { data, error } = await supabase.from(T_CONDICIONES).delete().eq('id', id).select('id');
  if (error) throw errorRetencion(error, 'No se pudo eliminar el registro del régimen.');
  if (!data?.length) throw new Error('No se eliminó el registro del régimen: sin permiso de escritura en Retenciones, o ya no existe.');
}
