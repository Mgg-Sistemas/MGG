type RenglonIslr = { es_servicio?: boolean; categoria_servicio?: string | null; comprar?: boolean; cantidad?: number; precio?: number | null; descuento?: number | null };
type OrdenIslr = { tipo?: string | null; clase?: string | null; items?: readonly RenglonIslr[] | null };

function renglonesIslr(orden: OrdenIslr) {
  const incluidos = (orden.items ?? []).filter((i) => i.comprar !== false);
  const esOrdenServicio = orden.tipo === 'servicio' || orden.clase === 'servicio';
  const marcado = incluidos.some((i) => i.es_servicio === true || Boolean(i.categoria_servicio));
  const esServicio = (i: RenglonIslr) => i.es_servicio === true || Boolean(i.categoria_servicio) ||
    (!marcado && esOrdenServicio && i.es_servicio !== false);
  return { incluidos, esOrdenServicio, servicios: incluidos.filter(esServicio) };
}

export function tieneServiciosIslr(orden: OrdenIslr): boolean {
  const { incluidos, servicios, esOrdenServicio } = renglonesIslr(orden);
  return servicios.length > 0 || (!incluidos.length && esOrdenServicio);
}

/** Distribuye el subtotal neto de la factura por los importes de sus renglones comprados. */
export function baseIslrDeServicios(orden: OrdenIslr, subtotalNeto: number): number {
  const base = Math.max(0, Number(subtotalNeto) || 0);
  const { incluidos, servicios, esOrdenServicio } = renglonesIslr(orden);
  if (!servicios.length) return !incluidos.length && esOrdenServicio ? base : 0;
  if (servicios.length === incluidos.length) return base;
  const importe = (i: RenglonIslr) => Math.max(0, (Number(i.cantidad) || 0) * (Number(i.precio) || 0) - (Number(i.descuento) || 0));
  const total = incluidos.reduce((n, i) => n + importe(i), 0);
  const servicio = servicios.reduce((n, i) => n + importe(i), 0);
  return total > 0 ? Math.round(base * servicio / total * 100) / 100 : 0;
}

/** Validación del envío a Tesorería de una orden con servicios. */
export function errorIslrObligatorio(
  orden: OrdenIslr,
  soporte: { factura: boolean; momento?: string | null; montoIslr?: number | null },
): string | null {
  if (!tieneServiciosIslr(orden)) return null;
  if (!soporte.factura) return 'Selecciona Factura para registrar el ISLR obligatorio del servicio.';
  if (!soporte.momento) return 'Indica si el ISLR del servicio se retiene antes o después de pagar.';
  if (!(Number(soporte.montoIslr) > 0)) return 'Indica el porcentaje o monto de ISLR del servicio según su categoría fiscal.';
  return null;
}
