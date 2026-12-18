/* ============================================================
   MGG · Combustible · Reporte Dinámico
   Consulta movimientos de tanques (entradas, despachos, traslados)
   con filtros por tanque, tipo, combustible, equipo, destino y fechas.
   ============================================================ */

import {
  fechaDiaVE,
  fechaDisplayVE,
  type ConfigReporteDinamico,
  type FilaDinamica,
} from '@/shared/lib/reporteDinamicoGenerico';
import { listCombustibles, listTanqueMovimientos, listTanques } from './combustible.repository';

function fmtL(n: number): string {
  return `${Number(n || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} L`;
}

export const CONFIG_REPORTE_COMBUSTIBLE: ConfigReporteDinamico = {
  titulo: '📊 Reporte dinámico · Combustible',
  subtitulo: 'Movimientos de tanques, despachos a equipos, entradas y traslados',
  nombreArchivo: 'combustible-dinamico',
  conRangoFechas: true,
  tituloGrupo: 'Tanque',
  columnas: [
    { key: 'fecha', label: 'Fecha', defecto: true },
    { key: 'tipo', label: 'Tipo', defecto: true },
    { key: 'tanque', label: 'Tanque', defecto: true },
    { key: 'combustible', label: 'Combustible', defecto: true },
    { key: 'litros', label: 'Litros', defecto: true, align: 'right' },
    { key: 'equipo', label: 'Equipo / Vehículo', defecto: true },
    { key: 'destino', label: 'Destino', defecto: true },
    { key: 'autorizado', label: 'Autorizó', defecto: false },
    { key: 'despachado', label: 'Despachado por', defecto: false },
    { key: 'observacion', label: 'Observación', defecto: false },
  ],
  filtros: [
    { key: 'tanque', label: 'Tanque', placeholder: 'Todos los tanques…' },
    { key: 'tipo', label: 'Tipo de movimiento', placeholder: 'Todos los tipos…' },
    { key: 'combustible', label: 'Combustible', placeholder: 'Todos…' },
    { key: 'equipo', label: 'Equipo / Vehículo', placeholder: 'Todos los equipos…' },
    { key: 'destino', label: 'Destino', placeholder: 'Todos los destinos…' },
  ],
  cargarFilas: async (): Promise<FilaDinamica[]> => {
    const [movs, tanques, combustibles] = await Promise.all([
      listTanqueMovimientos().catch(() => []),
      listTanques().catch(() => []),
      listCombustibles().catch(() => []),
    ]);
    const tMap = new Map(tanques.map((t) => [t.id, t.nombre]));
    const cMap = new Map(combustibles.map((c) => [c.id, c.nombre]));

    return movs.map((m) => {
      const fechaRaw = m.fecha || '';
      const tanque = (m.tanque_nombre || (m.tanque_id ? tMap.get(m.tanque_id) : '') || 'Tanque').trim();
      const comb = (m.combustible_id ? cMap.get(m.combustible_id) : '') || 'Combustible';
      const tipo = String(m.tipo || 'movimiento').toUpperCase();
      const equipo = (m.equipo || '—').trim();
      const destino = (m.destino || '—').trim();
      const litrosNum = Number(m.litros) || 0;

      return {
        id: m.id,
        fechaDia: fechaDiaVE(fechaRaw),
        grupo: tanque,
        valores: {
          fecha: fechaDisplayVE(fechaRaw),
          tipo,
          tanque,
          combustible: comb,
          litros: fmtL(litrosNum),
          equipo,
          destino,
          autorizado: m.autorizado_por || '—',
          despachado: m.despachado_por || '—',
          observacion: m.observacion || '—',
        },
        filtros: {
          tanque,
          tipo,
          combustible: comb,
          equipo,
          destino,
        },
        textoBusqueda: `${m.observacion ?? ''} ${equipo} ${destino} ${m.autorizado_por ?? ''} ${litrosNum}`,
      };
    });
  },
  resumirKpis: (filas) => {
    const entradas = filas.filter((f) => String(f.filtros?.tipo).includes('ENTRADA')).length;
    const salidas = filas.filter((f) => String(f.filtros?.tipo).includes('SALIDA') || String(f.filtros?.tipo).includes('DESPACHO')).length;
    const equipos = new Set(filas.map((f) => f.filtros?.equipo).filter((e) => e && e !== '—')).size;
    return [
      { label: 'Movimientos', value: String(filas.length) },
      { label: 'Entradas', value: String(entradas) },
      { label: 'Salidas / Despachos', value: String(salidas) },
      { label: 'Equipos abastecidos', value: String(equipos) },
    ];
  },
};
