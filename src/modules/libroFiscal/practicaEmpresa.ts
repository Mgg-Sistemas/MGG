/* ============================================================
   MGG · Retenciones · ¿La empresa practica el impuesto? (D2b)

   Una sola fuente para «quién retiene qué», tanto en el libro como en el
   registro: la RPC retencion_empresa_practica (L6) para TODAS las empresas
   (incluida MGG y empresas secundarias).

   - Consulta la RPC `retencion_empresa_practica` por empresa y fecha.
   - Reconcilia con `retencion_agente_condiciones` y la ficha de la empresa
     en `retencion_empresas_receptoras` cuando no hay condiciones explícitas.
   - Sincroniza flags efectivos de `ConfigRetencion` para que las funciones
     puras evalúen el régimen de la empresa activa y no el de la anfitriona.
   ============================================================ */
import { useCallback, useEffect, useState } from 'react';
import { hoyVenezuela } from '@/shared/lib/rangosFecha';
import { useRealtime } from '@/shared/lib/useRealtime';
import { impuestosQuePractica } from './noAplica.repository';
import { puedePracticar, TIPOS_IMPUESTO, type ConfigRetencion, type TipoImpuesto } from './retencionesCalculo';
import { getConfigRetencion, tipoAGt, tipoDeGt } from './retencionesFiscal.repository';
import { condicionVigente, listCondiciones, type CondicionRegistrada } from './agenteCondiciones.repository';
import { listImpuestos } from './impuestos.repository';
import { esEmpresaPrincipal, ID_EMPRESA_PRINCIPAL } from '../retenciones/empresaActual';

/**
 * Reconcilia los impuestos practicados por una empresa secundaria a una fecha:
 * - Parte de la RPC `retencion_empresa_practica`.
 * - Respeta cualquier condición explícita (`valor = true | false`) en `retencion_agente_condiciones`.
 * - Garantiza coherencia fiscal venezolana cuando aún no existen filas explícitas para la empresa:
 *   · ISLR (Decreto 1.808) aplica salvo desactivación explícita (`valor = false`).
 *   · Un Contribuyente Especial practica IVA, IGTF, ISLR e ISAE Municipal salvo desactivación explícita.
 */
export function reconciliarPracticaEmpresa({
  rpcClaves,
  condiciones,
  esEspecialFicha = false,
  fecha,
}: {
  rpcClaves: Set<string> | null;
  condiciones: CondicionRegistrada[] | null;
  esEspecialFicha?: boolean;
  fecha: string;
}): Set<string> | null {
  if (!rpcClaves && !condiciones) return null;
  const out = new Set<string>(rpcClaves ?? []);
  const conds = condiciones ?? [];
  const f = (fecha || hoyVenezuela()).slice(0, 10);

  const explEsp = condiciones ? condicionVigente(conds, null, 'contribuyente_especial', f) : null;
  const esEspecial = explEsp ? explEsp.valor === true : esEspecialFicha;

  const explIva = condiciones ? condicionVigente(conds, 'IVA', 'agente_retencion', f) : null;
  const explIgtf = condiciones ? condicionVigente(conds, 'IGTF', 'agente_percepcion', f) : null;
  const explIslr = condiciones ? condicionVigente(conds, 'ISLR', 'agente_retencion', f) : null;
  const explMun = condiciones ? condicionVigente(conds, 'MUNICIPAL', 'agente_retencion', f) : null;
  const explEst = condiciones ? condicionVigente(conds, 'ESTADAL', 'agente_retencion', f) : null;

  if (explIslr) {
    if (explIslr.valor) out.add('ISLR'); else out.delete('ISLR');
  } else {
    out.add('ISLR');
  }

  if (explIva) {
    if (explIva.valor) out.add('IVA'); else out.delete('IVA');
  } else if (esEspecial) {
    out.add('IVA');
  }

  if (explIgtf) {
    if (explIgtf.valor) out.add('IGTF'); else out.delete('IGTF');
  } else if (esEspecial) {
    out.add('IGTF');
  }

  if (explMun) {
    if (explMun.valor) out.add('MUNICIPAL'); else out.delete('MUNICIPAL');
  } else if (esEspecial) {
    out.add('MUNICIPAL');
  }

  if (explEst) {
    if (explEst.valor) out.add('ESTADAL'); else out.delete('ESTADAL');
  }

  if (!esEspecial && !(explIva?.valor === true)) {
    out.delete('IVA');
  }
  if (!esEspecial && !(explIgtf?.valor === true)) {
    out.delete('IGTF');
  }

  return out;
}

/**
 * Consulta la RPC `retencion_empresa_practica` y reconcilia con `retencion_agente_condiciones`
 * y la naturaleza fiscal de la empresa (aplica tanto a MGG como a empresas secundarias para
 * que todas respondan a la misma fuente y configuración per-impuesto). En MGG nativo, si aún no
 * existen R1/L6, combina `retencion_impuestos` y `getConfigRetencion`.
 */
export async function resolverImpuestosPracticaEmpresa(
  claves: string[],
  fecha: string,
  empresaId?: string | null,
  esEspecialEmpresa?: boolean,
): Promise<Set<string> | null> {
  const f = (fecha || hoyVenezuela()).slice(0, 10);
  const esPrincipal = !empresaId || esEmpresaPrincipal({ id: empresaId });
  const targetCondId = esPrincipal ? null : empresaId;
  const [rpcClaves, condicionesRaw] = await Promise.all([
    impuestosQuePractica(claves, f, empresaId ?? ID_EMPRESA_PRINCIPAL).catch(() => null),
    listCondiciones(targetCondId).catch(() => null),
  ]);
  const condiciones = condicionesRaw && esPrincipal
    ? condicionesRaw.filter((c) => !c.empresaId || c.empresaId === empresaId || esEmpresaPrincipal({ id: c.empresaId }))
    : condicionesRaw;

  // Fallback nativo de MGG cuando aún no están desplegadas `retencion_facturas_resumen` ni `retencion_agente_condiciones`
  if (rpcClaves === null && (!condiciones || condiciones.length === 0)) {
    if (esPrincipal) {
      const [imps, cfg] = await Promise.all([
        listImpuestos().catch(() => []),
        getConfigRetencion().catch(() => null),
      ]);
      if (imps.length > 0 || cfg) {
        const mapaImp = new Map(imps.map((i) => [tipoAGt(tipoDeGt(i.clave)), i.activo]));
        const esp = esEspecialEmpresa ?? Boolean(cfg?.esContribuyenteEspecial);
        const out = new Set<string>();
        const islrActivo = mapaImp.has('ISLR') ? mapaImp.get('ISLR') === true : (cfg?.retieneIslr !== false);
        if (islrActivo) out.add('ISLR');
        // Si Parámetros → Impuestos tiene ISAE (MUNICIPAL) activo, o si es Especial sin desactivación explícita, ISAE está habilitado.
        const munActivo = mapaImp.has('MUNICIPAL')
          ? mapaImp.get('MUNICIPAL') === true
          : (cfg?.retieneMunicipal ?? esp);
        if (munActivo) out.add('MUNICIPAL');
        const ivaActivo = (esp || cfg?.esAgenteRetencionIva === true) && (mapaImp.has('IVA') ? mapaImp.get('IVA') === true : true);
        if (ivaActivo) out.add('IVA');
        const igtfActivo = esp && (mapaImp.has('IGTF') ? mapaImp.get('IGTF') === true : true);
        if (igtfActivo) out.add('IGTF');
        const estActivo = mapaImp.has('ESTADAL') ? mapaImp.get('ESTADAL') === true : Boolean(cfg?.retieneEstadal);
        if (estActivo) out.add('ESTADAL');
        return out;
      }
    }
    if (!condiciones) return null;
  }

  return reconciliarPracticaEmpresa({
    rpcClaves,
    condiciones,
    esEspecialFicha: Boolean(esEspecialEmpresa),
    fecha: f,
  });
}

/**
 * Sincroniza los flags de régimen de `ConfigRetencion` según lo resuelto por `puede`
 * para que funciones puras (`calcularRetencionIva`, `motivoNoPuedePracticar`, etc.)
 * no evalúen las banderas de la empresa anfitriona cuando se opera sobre otra empresa.
 */
export function configConRegimenEfectivo(
  config: ConfigRetencion,
  puede: (tipo: TipoImpuesto, cfg: ConfigRetencion) => boolean,
  esEspecialEmpresa?: boolean,
): ConfigRetencion {
  const puedeIva = puede('iva', config);
  const puedeIgtf = puede('igtf', config);
  return {
    ...config,
    esContribuyenteEspecial: esEspecialEmpresa ?? puedeIgtf ?? config.esContribuyenteEspecial,
    esAgenteRetencionIva: puedeIva,
    retieneIslr: puede('islr', config),
    retieneMunicipal: puede('municipal', config),
    retieneEstadal: puede('regional', config),
  };
}

/**
 * Devuelve `puede(tipo, config)`: consulta la RPC y reconcilia con `retencion_agente_condiciones`
 * (y con `retencion_impuestos` / `getConfigRetencion` en MGG nativo) para TODAS las empresas.
 * Se actualiza en tiempo real al guardar Parámetros / Régimen / Gestión de empresas.
 */
export function usePuedePracticarEmpresa(
  _empresaFicha: { esContribuyenteEspecial?: boolean } | unknown | null | undefined,
  empresaId: string | null | undefined,
  fecha: string,
  refreshKey?: string | number | boolean,
): (tipo: TipoImpuesto, config: ConfigRetencion) => boolean {
  const [practica, setPractica] = useState<Set<TipoImpuesto> | null>(null);
  const [tickRealtime, setTickRealtime] = useState(0);
  const esPrincipal = !empresaId || esEmpresaPrincipal({ id: empresaId }) || (_empresaFicha ? esEmpresaPrincipal(_empresaFicha as { id?: string; clave?: string; rif?: string; nombre?: string }) : false);
  const esEspecialFicha = Boolean((_empresaFicha as { esContribuyenteEspecial?: boolean } | null | undefined)?.esContribuyenteEspecial);

  useRealtime(['retencion_agente_condiciones', 'retencion_empresas_receptoras', 'retencion_impuestos', 'retencion_config', 'parametros'], () => {
    setTickRealtime((n) => n + 1);
  });

  useEffect(() => {
    let vivo = true;
    const f = (fecha || hoyVenezuela()).slice(0, 10);
    resolverImpuestosPracticaEmpresa(
      TIPOS_IMPUESTO.map((t) => tipoAGt(t.key)),
      f,
      empresaId ?? ID_EMPRESA_PRINCIPAL,
      esEspecialFicha,
    )
      .then((s) => {
        if (vivo) {
          setPractica(s ? new Set([...s].map((c) => tipoDeGt(c))) : null);
        }
      })
      .catch(() => {
        if (vivo) setPractica(null);
      });
    return () => { vivo = false; };
  }, [empresaId, fecha, esPrincipal, esEspecialFicha, refreshKey, tickRealtime]);

  return useCallback(
    (tipo: TipoImpuesto, config: ConfigRetencion) => {
      if (practica) return practica.has(tipo);
      if (esPrincipal) {
        if (tipo === 'iva') return config.esContribuyenteEspecial === true;
        if (tipo === 'municipal') return config.retieneMunicipal !== false || config.esContribuyenteEspecial === true;
        return puedePracticar(tipo, config);
      }
      if (esEspecialFicha && (tipo === 'iva' || tipo === 'igtf' || tipo === 'islr' || tipo === 'municipal')) return true;
      return tipo === 'islr';
    },
    [esPrincipal, esEspecialFicha, practica],
  );
}
