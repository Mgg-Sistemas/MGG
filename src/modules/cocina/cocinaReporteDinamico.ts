/* ============================================================
   MGG · Cocina · Reporte Dinámico
   Consulta comidas registradas, platos servidos, cocina,
   insumos consumidos, valor total y responsable.
   ============================================================ */

import {
  fechaDiaVE,
  fechaDisplayVE,
  type ConfigReporteDinamico,
  type FilaDinamica,
} from '@/shared/lib/reporteDinamicoGenerico';
import { listCocinas, listComidas } from './cocina.repository';

function fmtUsd(n: number): string {
  return `$ ${Number(n || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export const CONFIG_REPORTE_COCINA: ConfigReporteDinamico = {
  titulo: '📊 Reporte dinámico · Cocina',
  subtitulo: 'Comidas servidas, insumos consumidos y costos por cocina y tipo',
  nombreArchivo: 'cocina-dinamico',
  conRangoFechas: true,
  tituloGrupo: 'Tipo de comida',
  columnas: [
    { key: 'fecha', label: 'Fecha', defecto: true },
    { key: 'codigo', label: 'Código', defecto: true },
    { key: 'cocina', label: 'Cocina', defecto: true },
    { key: 'tipo', label: 'Tipo de comida', defecto: true },
    { key: 'platos', label: 'Platos', defecto: true, align: 'right' },
    { key: 'items', label: 'Víveres / Ítems', defecto: true },
    { key: 'costo', label: 'Valor Total (USD)', defecto: true, align: 'right' },
    { key: 'responsable', label: 'Registrado por', defecto: true },
    { key: 'nota', label: 'Nota', defecto: false },
  ],
  filtros: [
    { key: 'cocina', label: 'Cocina', placeholder: 'Todas las cocinas…' },
    { key: 'tipo', label: 'Tipo de comida', placeholder: 'Todos los tipos…' },
    { key: 'responsable', label: 'Registrado por', placeholder: 'Todos los usuarios…' },
  ],
  cargarFilas: async (): Promise<FilaDinamica[]> => {
    const [comidas, cocinas] = await Promise.all([
      listComidas().catch(() => []),
      listCocinas().catch(() => []),
    ]);
    const cMap = new Map(cocinas.map((c) => [c.cocina.id, c.cocina.nombre]));

    return comidas.map((m) => {
      const fechaRaw = m.at || m.created_at || '';
      const tipo = String(m.tipo_comida || 'comida').toUpperCase();
      const cocina = m.cocina_id ? (cMap.get(m.cocina_id) ?? 'Cocina') : 'General';
      const responsable = (m.actor_name || m.actor || 'Usuario').trim();
      const itemsTxt = Array.isArray(m.items) && m.items.length
        ? m.items.map((it) => `${it.nombre} (${it.cantidad} ${it.unidad || ''})`.trim()).join(', ')
        : (m.nota || '—');
      const costoNum = Number(m.valor_total) || 0;

      return {
        id: m.id,
        fechaDia: fechaDiaVE(fechaRaw),
        grupo: tipo,
        valores: {
          fecha: fechaDisplayVE(fechaRaw),
          codigo: m.codigo || '—',
          cocina,
          tipo,
          platos: String(Number(m.platos) || 0),
          items: itemsTxt,
          costo: fmtUsd(costoNum),
          responsable,
          nota: m.nota || '—',
        },
        filtros: {
          cocina,
          tipo,
          responsable,
        },
        textoBusqueda: `${m.codigo ?? ''} ${itemsTxt} ${m.nota ?? ''} ${cocina}`,
      };
    });
  },
  resumirKpis: (filas) => {
    const platos = filas.reduce((acc, f) => acc + (Number(f.valores.platos) || 0), 0);
    const cocinas = new Set(filas.map((f) => f.filtros?.cocina).filter(Boolean)).size;
    const tipos = new Set(filas.map((f) => f.filtros?.tipo).filter(Boolean)).size;
    return [
      { label: 'Comidas', value: String(filas.length) },
      { label: 'Total platos', value: String(platos) },
      { label: 'Cocinas', value: String(cocinas) },
      { label: 'Tipos', value: String(tipos) },
    ];
  },
};
