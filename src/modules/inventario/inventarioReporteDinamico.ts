/* ============================================================
   MGG · Inventario General · Reporte Dinámico
   Consulta existencias multi-almacén, alertas de stock bajo mínimo,
   costos unitarios y valorización en USD por categoría y almacén.
   ============================================================ */

import type { ConfigReporteDinamico, FilaDinamica } from '@/shared/lib/reporteDinamicoGenerico';
import { listProductos } from './inventario.repository';
import { listExistencias } from './almacenes.repository';
import type { Existencia } from '@/shared/lib/types';

function fmtUsd(n: number): string {
  return `$ ${Number(n || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export const CONFIG_REPORTE_INVENTARIO: ConfigReporteDinamico = {
  titulo: '📊 Reporte dinámico · Inventario General',
  subtitulo: 'Existencias actuales por almacén, categoría, mínimos y valorización USD',
  nombreArchivo: 'inventario-general-dinamico',
  conRangoFechas: false,
  tituloGrupo: 'Almacén',
  columnas: [
    { key: 'sku', label: 'SKU', defecto: true },
    { key: 'nombre', label: 'Producto', defecto: true },
    { key: 'categoria', label: 'Categoría', defecto: true },
    { key: 'subcategoria', label: 'Subcategoría', defecto: false },
    { key: 'almacen', label: 'Almacén', defecto: true },
    { key: 'unidad', label: 'Unidad', defecto: true },
    { key: 'stock', label: 'Existencia', defecto: true, align: 'right' },
    { key: 'minimo', label: 'Mínimo', defecto: false, align: 'right' },
    { key: 'estado_stock', label: 'Estado', defecto: true },
    { key: 'costo_usd', label: 'Costo Unit. (USD)', defecto: false, align: 'right' },
    { key: 'valor_usd', label: 'Valor Total (USD)', defecto: true, align: 'right' },
  ],
  filtros: [
    { key: 'almacen', label: 'Almacén', placeholder: 'Todos los almacenes…' },
    { key: 'categoria', label: 'Categoría', placeholder: 'Todas las categorías…' },
    { key: 'estado_stock', label: 'Estado de stock', placeholder: 'Todos los estados…' },
  ],
  cargarFilas: async (): Promise<FilaDinamica[]> => {
    const [productos, existencias] = await Promise.all([
      listProductos().catch(() => []),
      listExistencias().catch(() => []),
    ]);
    const exPorProd = new Map<string, Existencia[]>();
    for (const ex of existencias) {
      const arr = exPorProd.get(ex.producto_id) ?? [];
      arr.push(ex);
      exPorProd.set(ex.producto_id, arr);
    }
    const filas: FilaDinamica[] = [];

    for (const p of productos) {
      if (p.estado !== 'activo') continue;
      const cat = p.categoria || 'Sin categoría';
      const sub = p.tipo ? String(p.tipo) : '—';
      const min = Number(p.stock_min) || 0;
      const costoProd = Number(p.precio_promedio ?? p.precio) || 0;
      const exs = exPorProd.get(p.id) ?? [];

      if (!exs.length) {
        filas.push({
          id: `${p.id}-sin-almacen`,
          grupo: 'Sin almacén',
          valores: {
            sku: p.sku || '—',
            nombre: p.nombre || '—',
            categoria: cat,
            subcategoria: sub,
            almacen: 'Sin existencias',
            unidad: p.unidad || 'UND',
            stock: '0',
            minimo: String(min),
            estado_stock: 'Sin stock',
            costo_usd: fmtUsd(costoProd),
            valor_usd: fmtUsd(0),
          },
          filtros: {
            almacen: 'Sin existencias',
            categoria: cat,
            estado_stock: 'Sin stock',
          },
          textoBusqueda: `${p.sku ?? ''} ${p.nombre ?? ''} ${cat} ${sub}`,
        });
        continue;
      }

      for (const e of exs) {
        const cant = Number(e.stock) || 0;
        const alm = e.almacen || 'General';
        const costo = Number(e.costo_promedio) || costoProd;
        const estado = cant <= 0 ? 'Sin stock' : (min > 0 && cant <= min ? 'Bajo mínimo' : 'Normal');
        const valor = cant * costo;
        filas.push({
          id: `${p.id}-${alm}`,
          grupo: alm,
          valores: {
            sku: p.sku || '—',
            nombre: p.nombre || '—',
            categoria: cat,
            subcategoria: sub,
            almacen: alm,
            unidad: p.unidad || 'UND',
            stock: cant.toLocaleString('es-VE', { maximumFractionDigits: 2 }),
            minimo: String(min),
            estado_stock: estado,
            costo_usd: fmtUsd(costoProd),
            valor_usd: fmtUsd(valor),
          },
          filtros: {
            almacen: alm,
            categoria: cat,
            estado_stock: estado,
          },
          textoBusqueda: `${p.sku ?? ''} ${p.nombre ?? ''} ${cat} ${sub} ${alm}`,
        });
      }
    }
    return filas;
  },
  resumirKpis: (filas) => {
    const skus = new Set(filas.map((f) => f.valores.sku)).size;
    const bajo = filas.filter((f) => f.filtros?.estado_stock === 'Bajo mínimo').length;
    const sin = filas.filter((f) => f.filtros?.estado_stock === 'Sin stock').length;
    return [
      { label: 'Registros (SKU × Almacén)', value: String(filas.length) },
      { label: 'Productos únicos', value: String(skus) },
      { label: 'Bajo mínimo', value: String(bajo) },
      { label: 'Sin stock', value: String(sin) },
    ];
  },
};
