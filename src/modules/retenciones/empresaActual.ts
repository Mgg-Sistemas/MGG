/* ============================================================
   MGG · Retenciones · Empresa actual (Multi-Empresa · andamiaje)

   MGG es multi-empresa: cada empresa tiene su propio libro, régimen y %, y no
   se mezclan. Este andamiaje provee la «empresa actual» elegida arriba del
   módulo para filtrar libro, registro y reportes a ELLA.

   Degradación segura: mientras la base no traiga la empresa en las retenciones
   (detector multiEmpresaDisponible = columna empresa_id en retencion_documentos),
   el módulo se comporta single-empresa como hasta hoy: `multiempresa` queda en
   false y nadie filtra por empresa.
   ============================================================ */
import { useCallback, useEffect, useState } from 'react';
import { listEmpresasReceptoras, type EmpresaReceptora } from './empresasReceptoras.repository';
import { multiEmpresaDisponible } from '@/modules/libroFiscal/disponibilidad';
import { useRealtime } from '@/shared/lib/useRealtime';

/** Dónde recuerda el navegador la empresa elegida (comodidad por usuario, no es dato fiscal). */
export const CLAVE_EMPRESA_ACTUAL = 'mgg.retenciones.empresaActual';

/**
 * El ID estable de la empresa anfitriona (Mineral Group Guayana, C.A.)
 * usado en BD (retencion_empresas_receptoras, FK y filtros de R13).
 */
export const ID_EMPRESA_PRINCIPAL = 'empresa-mgg';

/** ¿Es la empresa anfitriona (Mineral Group Guayana)? */
export function esEmpresaPrincipal(
  empresa: { id?: string; clave?: string; rif?: string; nombre?: string } | null | undefined,
): boolean {
  if (!empresa) return false;
  const id = String(empresa.id ?? '').trim().toLowerCase();
  if (
    id === ID_EMPRESA_PRINCIPAL ||
    id === 'mgg-default' ||
    id === 'mgg' ||
    id === 'mineral-group' ||
    id === 'mineral_group'
  ) {
    return true;
  }
  const clave = String(empresa.clave ?? '').trim().toLowerCase();
  if (clave === 'mgg' || clave === 'mineral-group' || clave === 'mineral_group') return true;
  const rif = String(empresa.rif ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (rif === 'J502219307' || rif.includes('50221930')) return true;
  const nombre = String(empresa.nombre ?? '').trim().toLowerCase();
  if (
    nombre.includes('mineral group') &&
    !id.startsWith('empresa-mto') &&
    !id.startsWith('empresa-golden')
  ) {
    return true;
  }
  return false;
}

/** Alias de compatibilidad para módulos nivelados desde GT: en MGG apunta a Mineral Group Guayana. */
export const esEmpresaGt = esEmpresaPrincipal;

/** ¿Un ID o clave representa a la empresa anfitriona (MGG)? */
export function esIdEmpresaPrincipal(idOClave?: string | null): boolean {
  if (!idOClave) return true;
  const norm = idOClave.trim().toLowerCase();
  return (
    norm === ID_EMPRESA_PRINCIPAL ||
    norm === 'mgg' ||
    norm === 'mgg-default' ||
    norm === 'mineral-group' ||
    norm === 'mineral_group' ||
    norm === 'j502219307'
  );
}

/**
 * Qué empresa debe quedar seleccionada, dada la lista y lo que recordaba el
 * navegador. Pura y testeable:
 *  - la guardada, si sigue existiendo y está activa;
 *  - si no, MGG (Mineral Group Guayana) si está;
 *  - si no, la primera activa (ya vienen ordenadas por `orden`);
 *  - si no hay ninguna, null.
 */
export function empresaPorDefecto(empresas: EmpresaReceptora[], guardadaId: string | null): string | null {
  if (!empresas.length) return null;
  const activas = empresas.filter((e) => e.activo);
  const elegibles = activas.length ? activas : empresas;
  if (guardadaId && elegibles.some((e) => e.id === guardadaId)) return guardadaId;
  const principal = elegibles.find((e) => esEmpresaPrincipal(e));
  if (principal) return principal.id;
  return elegibles[0].id;
}

function leerGuardada(): string | null {
  try {
    return localStorage.getItem(CLAVE_EMPRESA_ACTUAL);
  } catch {
    return null;
  }
}
function guardar(id: string | null): void {
  try {
    if (id) localStorage.setItem(CLAVE_EMPRESA_ACTUAL, id);
  } catch {
    /* sin localStorage, no pasa nada */
  }
}

export interface EmpresaActual {
  /** La base trae la empresa en las retenciones (F-ME1 aplicado). */
  multiempresa: boolean;
  /** Las empresas receptoras (vacío mientras no sea multiempresa). */
  empresas: EmpresaReceptora[];
  /** La empresa seleccionada, o null en single-empresa / sin empresas. */
  empresaId: string | null;
  /** La ficha de la empresa seleccionada, o null. */
  empresaActual: EmpresaReceptora | null;
  setEmpresaId: (id: string) => void;
  refrescar: () => Promise<void>;
  cargando: boolean;
}

/**
 * Resuelve la empresa actual del módulo. En single-empresa (detector apagado o
 * parámetro multiempresaActivo=false) devuelve multiempresa=false y empresaId=null:
 * nadie filtra, todo como hoy (anclado a Empresa Base MGG).
 */
export function useEmpresaActual(multiempresaHabilitado: boolean = true): EmpresaActual {
  const [multiempresa, setMultiempresa] = useState(false);
  const [empresas, setEmpresas] = useState<EmpresaReceptora[]>([]);
  const [empresaId, setEmpresaIdState] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);

  const refrescar = useCallback(async () => {
    if (!multiempresaHabilitado) {
      setMultiempresa(false);
      setEmpresas([]);
      setEmpresaIdState(null);
      setCargando(false);
      return;
    }
    const hay = await multiEmpresaDisponible().catch(() => false);
    if (!hay) {
      setMultiempresa(false);
      setEmpresas([]);
      setEmpresaIdState(null);
      setCargando(false);
      return;
    }
    const lista = await listEmpresasReceptoras().catch(() => [] as EmpresaReceptora[]);
    setMultiempresa(true);
    setEmpresas(lista);
    setEmpresaIdState((actual) => actual || empresaPorDefecto(lista, leerGuardada()));
    setCargando(false);
  }, [multiempresaHabilitado]);

  useEffect(() => {
    void refrescar();
  }, [refrescar]);

  useRealtime(['retencion_empresas_receptoras', 'retencion_agente_condiciones'], () => {
    void refrescar();
  });

  const setEmpresaId = useCallback((id: string) => {
    setEmpresaIdState(id);
    guardar(id);
  }, []);

  const empresaActual = empresaId ? empresas.find((e) => e.id === empresaId) ?? null : null;
  return { multiempresa, empresas, empresaId, empresaActual, setEmpresaId, refrescar, cargando };
}
