/* ============================================================
   MGG · Salidas / Traslados · Reporte Dinámico
   Unifica solicitudes de salida/traslado y movimientos ejecutados
   de material con filtros por fecha, tipo, estado, unidad y actor.
   ============================================================ */

import {
  fechaDiaVE,
  fechaDisplayVE,
  type ConfigReporteDinamico,
  type FilaDinamica,
} from '@/shared/lib/reporteDinamicoGenerico';
import {
  listSalidasMaterial,
  listSolicitudesSalida,
  listTrasladosMaterial,
} from './salidas.repository';

export const CONFIG_REPORTE_SALIDAS: ConfigReporteDinamico = {
  titulo: '📊 Reporte dinámico · Salidas y Traslados',
  subtitulo: 'Solicitudes y movimientos de material por unidad, almacén y estado',
  nombreArchivo: 'salidas-traslados-dinamico',
  conRangoFechas: true,
  tituloGrupo: 'Unidad / Destino',
  columnas: [
    { key: 'fecha', label: 'Fecha', defecto: true },
    { key: 'tipo', label: 'Tipo', defecto: true },
    { key: 'codigo', label: 'Código', defecto: true },
    { key: 'material', label: 'Material / Detalle', defecto: true },
    { key: 'cantidad', label: 'Cantidad', defecto: true, align: 'right' },
    { key: 'unidad', label: 'Unidad / Destino', defecto: true },
    { key: 'almacen', label: 'Almacén', defecto: false },
    { key: 'solicitante', label: 'Solicitante / Actor', defecto: true },
    { key: 'estado', label: 'Estado', defecto: true },
  ],
  filtros: [
    { key: 'tipo', label: 'Tipo de operación', placeholder: 'Todos los tipos…' },
    { key: 'estado', label: 'Estado', placeholder: 'Todos los estados…' },
    { key: 'unidad', label: 'Unidad / Destino', placeholder: 'Todas las unidades…' },
    { key: 'solicitante', label: 'Solicitante / Actor', placeholder: 'Todos los usuarios…' },
  ],
  cargarFilas: async (): Promise<FilaDinamica[]> => {
    const [solicitudes, salidasMat, trasladosMat] = await Promise.all([
      listSolicitudesSalida().catch(() => []),
      listSalidasMaterial().catch(() => []),
      listTrasladosMaterial().catch(() => []),
    ]);

    const rows: FilaDinamica[] = [];

    for (const s of solicitudes) {
      const fechaRaw = s.created_at;
      const unidad = (s.destino || s.sede_destino || 'Sin unidad').trim();
      const tipo = s.scope === 'traslado' ? 'Solicitud Traslado' : 'Solicitud Salida';
      const solicitante = (s.actor_name || s.solicitante || 'Usuario').trim();
      const itemsTxt = Array.isArray(s.items) && s.items.length
        ? s.items.map((it) => `${it.producto_nombre || 'Ítem'} (${it.cantidad})`).join(', ')
        : (s.producto_nombre || s.nota_entrega || '—');
      const totalCant = Array.isArray(s.items) && s.items.length
        ? s.items.reduce((acc, it) => acc + (Number(it.cantidad) || 0), 0)
        : (Number(s.cantidad) || 0);

      rows.push({
        id: `sol-${s.id}`,
        fechaDia: fechaDiaVE(fechaRaw),
        grupo: unidad,
        valores: {
          fecha: fechaDisplayVE(fechaRaw),
          tipo,
          codigo: s.codigo || '—',
          material: itemsTxt,
          cantidad: totalCant ? totalCant.toLocaleString('es-VE', { maximumFractionDigits: 2 }) : '—',
          unidad,
          almacen: s.almacen_origen || s.almacen_destino || '—',
          solicitante,
          estado: s.estado || '—',
        },
        filtros: {
          tipo,
          estado: s.estado || '—',
          unidad,
          solicitante,
        },
        textoBusqueda: `${s.nota_entrega ?? ''} ${s.codigo ?? ''} ${itemsTxt}`,
      });
    }

    for (const m of [...salidasMat, ...trasladosMat]) {
      const esTraslado = m.ref_tipo === 'traslado_modulo';
      const tipo = esTraslado ? 'Traslado Material' : 'Salida Material';
      const unidad = (m.almacen || 'Almacén').trim();
      const solicitante = (m.actor_name || m.actor || 'Usuario').trim();
      const prodNombre = m.producto
        ? `${m.producto.nombre}${m.producto.sku ? ` (${m.producto.sku})` : ''}`
        : 'Producto';
      const cant = Math.abs(Number(m.delta) || 0);

      rows.push({
        id: `mov-${m.id}`,
        fechaDia: fechaDiaVE(m.at),
        grupo: unidad,
        valores: {
          fecha: fechaDisplayVE(m.at),
          tipo,
          codigo: m.ref_codigo || '—',
          material: prodNombre,
          cantidad: `${cant.toLocaleString('es-VE', { maximumFractionDigits: 2 })}${m.producto?.unidad ? ` ${m.producto.unidad}` : ''}`,
          unidad,
          almacen: m.almacen || '—',
          solicitante,
          estado: 'ejecutado',
        },
        filtros: {
          tipo,
          estado: 'ejecutado',
          unidad,
          solicitante,
        },
        textoBusqueda: `${m.detalle ?? ''} ${m.nota_entrega ?? ''} ${prodNombre}`,
      });
    }

    rows.sort((a, b) => (b.fechaDia || '').localeCompare(a.fechaDia || ''));
    return rows;
  },
  resumirKpis: (filas) => {
    const sols = filas.filter((f) => (f.filtros?.tipo ?? '').startsWith('Solicitud')).length;
    const movs = filas.length - sols;
    const unidades = new Set(filas.map((f) => f.filtros?.unidad).filter(Boolean)).size;
    return [
      { label: 'Total registros', value: String(filas.length) },
      { label: 'Solicitudes', value: String(sols) },
      { label: 'Movimientos directos', value: String(movs) },
      { label: 'Unidades / Almacenes', value: String(unidades) },
    ];
  },
};
