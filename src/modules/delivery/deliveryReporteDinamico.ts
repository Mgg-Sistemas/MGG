/* ============================================================
   MGG · Delivery / Carga Pesada · Reporte Dinámico
   Consulta órdenes y retiros (abiertos y cerrados) con filtros
   por fecha, repartidor, vehículo, estado, proveedor y sede.
   ============================================================ */

import {
  fechaDiaVE,
  fechaDisplayVE,
  type ConfigReporteDinamico,
  type FilaDinamica,
} from '@/shared/lib/reporteDinamicoGenerico';
import type { CanalDelivery } from './delivery';
import { listPedidosDelivery } from './delivery.repository';

export function crearConfigReporteDelivery(canal: CanalDelivery): ConfigReporteDinamico {
  const esPesada = canal === 'carga_pesada';
  return {
    titulo: `📊 Reporte dinámico · ${esPesada ? 'Carga Pesada' : 'Delivery'}`,
    subtitulo: 'Pedidos, retiros, repartidores, vehículos, destinos y estados',
    nombreArchivo: esPesada ? 'carga-pesada-dinamico' : 'delivery-dinamico',
    conRangoFechas: true,
    tituloGrupo: esPesada ? 'Conductor' : 'Motorizado',
    columnas: [
      { key: 'fecha', label: 'Fecha', defecto: true },
      { key: 'codigo', label: 'Orden / Código', defecto: true },
      { key: 'origen', label: 'Origen', defecto: true },
      { key: 'proveedor', label: 'Proveedor / Unidad', defecto: true },
      { key: 'destino', label: 'Destino / Almacén', defecto: true },
      { key: 'repartidor', label: esPesada ? 'Conductor' : 'Motorizado', defecto: true },
      { key: 'vehiculo', label: 'Vehículo / Placa', defecto: true },
      { key: 'items', label: 'Ítems', defecto: false },
      { key: 'estado', label: 'Estado', defecto: true },
    ],
    filtros: [
      { key: 'repartidor', label: esPesada ? 'Conductor' : 'Motorizado', placeholder: 'Todos…' },
      { key: 'estado', label: 'Estado', placeholder: 'Todos los estados…' },
      { key: 'destino', label: 'Destino / Almacén', placeholder: 'Todos los destinos…' },
      { key: 'origen', label: 'Tipo de origen', placeholder: 'Todos…' },
    ],
    cargarFilas: async (): Promise<FilaDinamica[]> => {
      const pedidos = await listPedidosDelivery(true, canal);
      return pedidos.map((p) => {
        const fechaRaw = p.entregado_en || p.en_ruta_en || p.aceptado_en || p.pagada_en || p.revisada_en || '';
        const repartidor = (p.repartidor_nombre || 'Sin asignar').trim();
        const vehiculo = p.vehiculo_etiqueta
          ? `${p.vehiculo_etiqueta}${p.vehiculo_placa ? ` · ${p.vehiculo_placa}` : ''}`
          : (p.vehiculo_placa || '—');
        const destino = (p.almacen_entrega || p.almacen_destino || p.sede_entrega || 'Sin destino').trim();
        const origen = p.origen === 'almacen' ? 'Retiro almacén' : 'Compra';
        const proveedor = (p.proveedor_nombre || p.unidad_solicitante || '—').trim();
        const itemsTxt = Array.isArray(p.items) && p.items.length
          ? p.items.map((it) => `${it.nombre} (${it.cantidad})`).join(', ')
          : '—';

        return {
          id: p.orden_id || p.codigo,
          fechaDia: fechaDiaVE(fechaRaw),
          grupo: repartidor,
          valores: {
            fecha: fechaDisplayVE(fechaRaw),
            codigo: p.oc_codigo || p.codigo || '—',
            origen,
            proveedor,
            destino,
            repartidor,
            vehiculo,
            items: itemsTxt,
            estado: p.estado,
          },
          filtros: {
            repartidor,
            estado: p.estado,
            destino,
            origen,
          },
          textoBusqueda: `${p.notas ?? ''} ${p.motivo ?? ''} ${itemsTxt} ${p.codigo ?? ''}`,
        };
      });
    },
    resumirKpis: (filas) => {
      const entregados = filas.filter((f) => f.filtros?.estado === 'entregado').length;
      const enCurso = filas.filter((f) => f.filtros?.estado === 'en_ruta' || f.filtros?.estado === 'aceptado').length;
      const repartidores = new Set(filas.map((f) => f.filtros?.repartidor).filter((x) => x && x !== 'Sin asignar')).size;
      return [
        { label: 'Pedidos', value: String(filas.length) },
        { label: 'Entregados', value: String(entregados) },
        { label: 'En curso', value: String(enCurso) },
        { label: esPesada ? 'Conductores' : 'Motorizados', value: String(repartidores) },
      ];
    },
  };
}
