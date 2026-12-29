type RenglonIslr = { es_servicio?: boolean; categoria_servicio?: string | null; comprar?: boolean; cantidad?: number; precio?: number | null; descuento?: number | null };
type OrdenIslr = { tipo?: string | null; items?: readonly RenglonIslr[] | null };

function renglonesIslr(orden: OrdenIslr) {
  const incluidos = (orden.items ?? []).filter((i) => i.comprar !== false);
  const marcado = incluidos.some((i) => i.es_servicio === true || Boolean(i.categoria_servicio));
  const esServicio = (i: RenglonIslr) => i.es_servicio === true || Boolean(i.categoria_servicio) ||
    (!marcado && orden.tipo === 'servicio' && i.es_servicio !== false);
  return { incluidos, servicios: incluidos.filter(esServicio) };
}

export function tieneServiciosIslr(orden: OrdenIslr): boolean {
  const { incluidos, servicios } = renglonesIslr(orden);
  return servicios.length > 0 || (!incluidos.length && orden.tipo === 'servicio');
}

/** Distribuye el subtotal neto de la factura por los importes de sus renglones comprados. */
export function baseIslrDeServicios(orden: OrdenIslr, subtotalNeto: number): number {
  const base = Math.max(0, Number(subtotalNeto) || 0);
  const { incluidos, servicios } = renglonesIslr(orden);
  if (!servicios.length) return !incluidos.length && orden.tipo === 'servicio' ? base : 0;
  if (servicios.length === incluidos.length) return base;
  const importe = (i: RenglonIslr) => Math.max(0, (Number(i.cantidad) || 0) * (Number(i.precio) || 0) - (Number(i.descuento) || 0));
  const total = incluidos.reduce((n, i) => n + importe(i), 0);
  const servicio = servicios.reduce((n, i) => n + importe(i), 0);
  return total > 0 ? Math.round(base * servicio / total * 100) / 100 : 0;
}
