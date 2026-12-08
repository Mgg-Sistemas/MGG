/* ============================================================
   Línea de producto · Inventario · Paginación de 15 en 15
   ============================================================ */

export const ITEMS_POR_PAGINA_INVENTARIO = 15;

export interface ResultadoPaginacion<T> {
  items: T[];
  pagina: number;
  totalPaginas: number;
  totalItems: number;
  desde: number;
  hasta: number;
  hayAnterior: boolean;
  haySiguiente: boolean;
}

export function paginarLista<T>(
  lista: readonly T[],
  paginaSolicitada: number,
  porPagina = ITEMS_POR_PAGINA_INVENTARIO,
): ResultadoPaginacion<T> {
  const tam = Math.max(1, Math.floor(porPagina) || ITEMS_POR_PAGINA_INVENTARIO);
  const totalItems = lista.length;
  const totalPaginas = Math.max(1, Math.ceil(totalItems / tam));
  const pagina = Math.min(Math.max(1, Math.floor(paginaSolicitada) || 1), totalPaginas);
  if (totalItems === 0) {
    return {
      items: [],
      pagina: 1,
      totalPaginas: 1,
      totalItems: 0,
      desde: 0,
      hasta: 0,
      hayAnterior: false,
      haySiguiente: false,
    };
  }
  const start = (pagina - 1) * tam;
  const end = Math.min(totalItems, start + tam);
  return {
    items: lista.slice(start, end),
    pagina,
    totalPaginas,
    totalItems,
    desde: start + 1,
    hasta: end,
    hayAnterior: pagina > 1,
    haySiguiente: pagina < totalPaginas,
  };
}
