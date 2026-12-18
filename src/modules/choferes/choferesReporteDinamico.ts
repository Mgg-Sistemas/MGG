/* ============================================================
   MGG · Choferes / Transporte · Reporte Dinámico
   Unifica viajes, guías/rutas y viáticos por conductor,
   vehículo/placa, estado y rango de fechas.
   ============================================================ */

import {
  fechaDiaVE,
  fechaDisplayVE,
  type ConfigReporteDinamico,
  type FilaDinamica,
} from '@/shared/lib/reporteDinamicoGenerico';
import {
  listConductores,
  listFlota,
  listViaticos,
  listViajes,
  type Conductor,
  type VehiculoFlota,
} from './choferes.repository';
import { nombreDeConductor } from './choferes';

function fmtUsd(n: number): string {
  return `$ ${Number(n || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export const CONFIG_REPORTE_CHOFERES: ConfigReporteDinamico = {
  titulo: '📊 Reporte dinámico · Choferes / Transporte',
  subtitulo: 'Viajes, rutas y viáticos por conductor y vehículo',
  nombreArchivo: 'choferes-transporte-dinamico',
  conRangoFechas: true,
  tituloGrupo: 'Conductor',
  columnas: [
    { key: 'fecha', label: 'Fecha', defecto: true },
    { key: 'tipo', label: 'Tipo', defecto: true },
    { key: 'numero', label: 'N° Orden / Ref.', defecto: true },
    { key: 'conductor', label: 'Conductor', defecto: true },
    { key: 'vehiculo', label: 'Vehículo / Placa', defecto: true },
    { key: 'detalle', label: 'Ruta / Concepto', defecto: true },
    { key: 'categoria', label: 'Categoría', defecto: false },
    { key: 'viajes', label: 'Viajes', defecto: true, align: 'right' },
    { key: 'monto', label: 'Monto (USD)', defecto: true, align: 'right' },
    { key: 'estado', label: 'Estado', defecto: true },
  ],
  filtros: [
    { key: 'conductor', label: 'Conductor', placeholder: 'Todos los conductores…' },
    { key: 'tipo', label: 'Tipo de registro', placeholder: 'Todos los tipos…' },
    { key: 'estado', label: 'Estado', placeholder: 'Todos los estados…' },
    { key: 'vehiculo', label: 'Vehículo', placeholder: 'Todos los vehículos…' },
  ],
  cargarFilas: async (): Promise<FilaDinamica[]> => {
    const [conductores, flota, viajes, viaticos] = await Promise.all([
      listConductores().catch(() => [] as Conductor[]),
      listFlota().catch(() => [] as VehiculoFlota[]),
      listViajes().catch(() => []),
      listViaticos().catch(() => []),
    ]);

    const cMap = new Map(conductores.map((c) => [c.id, nombreDeConductor(c)]));
    const fMap = new Map(
      flota.map((v) => [
        v.id,
        `${[v.marca, v.modelo].filter(Boolean).join(' ') || 'Vehículo'} · ${v.placa}`,
      ]),
    );

    const rows: FilaDinamica[] = [];

    for (const v of viajes) {
      const conductor = cMap.get(v.chofer_id) || 'Sin conductor';
      const vehiculo = (v.vehiculo_id ? fMap.get(v.vehiculo_id) : null) || 'Sin vehículo';
      const cantViajes = Number(v.viajes) || 1;
      const totalUsd = Number(v.tarifa_usd || 0) * cantViajes;
      const ruta = `${v.origen || '—'} → ${v.destino || '—'}${v.carga ? ` (${v.carga})` : ''}`;
      const fechaRaw = v.fecha_salida || v.created_at;
      rows.push({
        id: `viaje-${v.id}`,
        fechaDia: fechaDiaVE(fechaRaw),
        grupo: conductor,
        valores: {
          fecha: fechaDisplayVE(fechaRaw),
          tipo: v.tipo_viaje === 'volqueta' ? 'Viaje (Volqueta)' : 'Viaje (Camión)',
          numero: v.numero || '—',
          conductor,
          vehiculo,
          detalle: ruta,
          categoria: v.categoria_viaje || '—',
          viajes: String(cantViajes),
          monto: fmtUsd(totalUsd),
          estado: v.estado,
        },
        filtros: {
          conductor,
          tipo: 'Viaje',
          estado: v.estado,
          vehiculo,
        },
        textoBusqueda: `${v.nota ?? ''} ${v.carga ?? ''}`,
      });
    }

    for (const vt of viaticos) {
      const conductor = cMap.get(vt.chofer_id) || 'Sin conductor';
      const fechaRaw = vt.fecha || vt.created_at;
      const monto = Number(vt.monto_usd ?? 0);
      rows.push({
        id: `viatico-${vt.id}`,
        fechaDia: fechaDiaVE(fechaRaw),
        grupo: conductor,
        valores: {
          fecha: fechaDisplayVE(fechaRaw),
          tipo: `Viático (${vt.tipo})`,
          numero: vt.comprobante || '—',
          conductor,
          vehiculo: '—',
          detalle: vt.concepto || vt.nota || 'Viático',
          categoria: vt.tipo,
          viajes: '—',
          monto: fmtUsd(monto),
          estado: vt.tipo,
        },
        filtros: {
          conductor,
          tipo: 'Viático',
          estado: vt.tipo,
          vehiculo: '—',
        },
        textoBusqueda: `${vt.concepto ?? ''} ${vt.nota ?? ''} ${vt.comprobante ?? ''}`,
      });
    }

    rows.sort((a, b) => (b.fechaDia || '').localeCompare(a.fechaDia || ''));
    return rows;
  },
  resumirKpis: (filas) => {
    const viajesCount = filas.filter((f) => f.filtros?.tipo === 'Viaje').length;
    const viaticosCount = filas.filter((f) => f.filtros?.tipo === 'Viático').length;
    const conductores = new Set(filas.map((f) => f.filtros?.conductor).filter(Boolean)).size;
    return [
      { label: 'Registros', value: String(filas.length) },
      { label: 'Viajes', value: String(viajesCount) },
      { label: 'Viáticos', value: String(viaticosCount) },
      { label: 'Conductores', value: String(conductores) },
    ];
  },
};
