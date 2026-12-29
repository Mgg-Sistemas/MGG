/* ============================================================
   MGG · Retenciones · Resolución del analista a cargo del origen
   Muestra SIEMPRE Nombre y Apellido (nunca correo electrónico ni
   etiqueta genérica como «Analista de Compras»).
   ============================================================ */
import { analistaDeOrden } from '@/modules/pedidos/quienSolicita';
import { nombrePersonaCompras } from '@/modules/pedidos/personasCompras';
import { personaDe, type PersonasMap } from '@/shared/lib/personas';
import type { OrigenSeleccionableRegistro } from './colaPorHacer';

type ItemAnalista = Pick<
  OrigenSeleccionableRegistro,
  'docKind' | 'ordenItem' | 'facturaOrigen' | 'analistaRaw' | 'analistaFecha'
> & { fecha?: string | null };

const invalido = (v: string | null | undefined): boolean => {
  const s = (v ?? '').trim();
  return !s || s === '—' || s === '-' || s.includes('@');
};

/**
 * Resuelve el Nombre y Apellido del analista a cargo de una OC, Compra directa
 * o Servicio directo para mostrarlo en el selector y resumen de Retenciones.
 */
export function resolverAnalistaOrigen(item: ItemAnalista, personasMap?: PersonasMap): string {
  const resolverTexto = (raw?: string | null, fecha?: string | null): string => {
    const limpio = (raw ?? '').trim();
    if (!limpio || limpio === '—' || limpio === '-') return '';

    if (!limpio.includes('@')) {
      const resuelto = nombrePersonaCompras(limpio, personasMap).trim();
      return invalido(resuelto) ? '' : resuelto;
    }

    if (personasMap) {
      const porHistorial = personaDe(limpio, personasMap, null, fecha).trim();
      if (!invalido(porHistorial)) return porHistorial;
    }

    const porCatalogo = nombrePersonaCompras(limpio, personasMap).trim();
    return invalido(porCatalogo) ? '' : porCatalogo;
  };

  const fechaRef = item.analistaFecha ?? item.fecha ?? null;

  if (item.docKind === 'oc' && item.ordenItem?.orden) {
    const o = item.ordenItem.orden;
    const analistaOc = analistaDeOrden(o, (email, fecha) => resolverTexto(email, fecha) || null).trim();
    if (!invalido(analistaOc) && analistaOc !== 'Analista de Compras') {
      return analistaOc;
    }
    const respaldoOc = resolverTexto(
      o.metodo_pago_por || o.oc_emitida_por || item.facturaOrigen?.subidoPor || item.analistaRaw,
      fechaRef,
    );
    return invalido(respaldoOc) ? '' : respaldoOc;
  }

  return resolverTexto(item.analistaRaw || item.facturaOrigen?.subidoPor, fechaRef);
}
