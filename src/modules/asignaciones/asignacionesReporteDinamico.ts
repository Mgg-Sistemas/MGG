/* ============================================================
   MGG · Asignaciones · Reporte Dinámico
   Consulta bienes, dotación, líneas y vehículos asignados
   por persona/grupo, categoría/tipo, estado y rango de fechas.
   ============================================================ */

import {
  fechaDiaVE,
  fechaDisplayVE,
  type ConfigReporteDinamico,
  type FilaDinamica,
} from '@/shared/lib/reporteDinamicoGenerico';
import { listPersonal } from '@/modules/rrhh/personal.repository';
import { listAsignaciones } from './asignaciones.repository';
import { TIPOS_ASIGNACION } from './asignaciones';

const TIPO_LABEL = new Map(TIPOS_ASIGNACION.map((t) => [t.key as string, t.label]));

export const CONFIG_REPORTE_ASIGNACIONES: ConfigReporteDinamico = {
  titulo: '📊 Reporte dinámico · Asignaciones',
  subtitulo: 'Bienes, equipos, dotación, líneas y vehículos asignados',
  nombreArchivo: 'asignaciones-dinamico',
  conRangoFechas: true,
  tituloGrupo: 'Asignado a',
  columnas: [
    { key: 'fecha', label: 'Fecha', defecto: true },
    { key: 'asignado', label: 'Asignado a', defecto: true },
    { key: 'categoria', label: 'Categoría / Tipo', defecto: true },
    { key: 'descripcion', label: 'Descripción', defecto: true },
    { key: 'identificador', label: 'Serial / Línea / Operador', defecto: true },
    { key: 'cantidad', label: 'Cant.', defecto: true, align: 'right' },
    { key: 'almacen', label: 'Almacén / Sede', defecto: false },
    { key: 'retornable', label: 'Retornable', defecto: false },
    { key: 'estado', label: 'Estado', defecto: true },
  ],
  filtros: [
    { key: 'asignado', label: 'Asignado a', placeholder: 'Todas las personas/grupos…' },
    { key: 'categoria', label: 'Categoría / Tipo', placeholder: 'Todas las categorías…' },
    { key: 'estado', label: 'Estado', placeholder: 'Todos los estados…' },
  ],
  cargarFilas: async (): Promise<FilaDinamica[]> => {
    const [asigs, personal] = await Promise.all([
      listAsignaciones().catch(() => []),
      listPersonal(false).catch(() => []),
    ]);
    const pMap = new Map(
      personal.map((p) => [p.id, `${p.nombre ?? ''} ${p.apellido ?? ''}`.trim() || p.cedula || p.id]),
    );

    return asigs.map((a) => {
      const asignado = (pMap.get(a.personal_id) || a.destinatario_grupo || 'Sin asignar').trim();
      const cat = a.categoria_personalizada || TIPO_LABEL.get(a.tipo) || a.tipo;
      const ident = [a.serial, a.numero_linea, a.serial_linea, a.operador].filter(Boolean).join(' · ') || '—';
      const cant = Number(a.cantidad) || 1;
      const fechaRaw = a.fecha_asignacion || a.created_at;

      return {
        id: a.id,
        fechaDia: fechaDiaVE(fechaRaw),
        grupo: asignado,
        valores: {
          fecha: fechaDisplayVE(fechaRaw),
          asignado,
          categoria: cat,
          descripcion: a.descripcion || '—',
          identificador: ident,
          cantidad: `${cant}${a.unidad ? ` ${a.unidad}` : ''}`,
          almacen: a.almacen || '—',
          retornable: a.retornable ? 'Sí' : 'No',
          estado: a.estado,
        },
        filtros: {
          asignado,
          categoria: cat,
          estado: a.estado,
        },
        textoBusqueda: `${a.observaciones ?? ''} ${ident} ${a.almacen ?? ''}`,
      };
    });
  },
  resumirKpis: (filas) => {
    const activas = filas.filter((f) => f.filtros?.estado === 'asignado').length;
    const devueltas = filas.filter((f) => f.filtros?.estado === 'devuelto').length;
    const personas = new Set(filas.map((f) => f.filtros?.asignado).filter(Boolean)).size;
    return [
      { label: 'Asignaciones', value: String(filas.length) },
      { label: 'Vigentes', value: String(activas) },
      { label: 'Devueltas', value: String(devueltas) },
      { label: 'Personas / Grupos', value: String(personas) },
    ];
  },
};
