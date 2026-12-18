/* ============================================================
   MGG · Motor Genérico de Reportes Dinámicos
   Tipos puros, filtrado, agrupación y exportación CSV para
   reportes moldeables con columnas, filtros, rango de fechas
   y vistas (tarjetas por grupo, tabla o ambos).
   ============================================================ */

import { norm } from '@/shared/lib/texto';

export interface ColumnaDinamica {
  key: string;
  label: string;
  /** Si es true (o undefined), viene marcada por defecto. */
  defecto?: boolean;
  align?: 'left' | 'right' | 'center';
}

export interface FiltroSelectDinamico {
  key: string;
  label: string;
  placeholder: string;
}

export interface FilaDinamica {
  id: string;
  /** Fecha YYYY-MM-DD (America/Caracas) para filtrar por rango de fechas. */
  fechaDia?: string;
  /** Etiqueta de agrupación para vista en tarjetas (ej. conductor, almacén, usuario). */
  grupo?: string;
  /** Valores visibles por clave de columna. */
  valores: Record<string, string>;
  /** Valores por clave de FiltroSelectDinamico (para SearchMultiSelect). */
  filtros?: Record<string, string>;
  /** Texto adicional indexado para búsqueda libre. */
  textoBusqueda?: string;
}

export interface ConfigReporteDinamico {
  titulo: string;
  subtitulo?: string;
  nombreArchivo: string;
  conRangoFechas?: boolean;
  tituloGrupo?: string;
  columnas: ColumnaDinamica[];
  filtros: FiltroSelectDinamico[];
  cargarFilas: () => Promise<FilaDinamica[]>;
  resumirKpis?: (filas: FilaDinamica[]) => Array<{ label: string; value: string }>;
}

export interface EstadoFiltroDinamico {
  desde?: string;
  hasta?: string;
  seleccion?: Record<string, string[]>;
  texto?: string;
}

export function fechaDiaVE(iso: string | null | undefined): string {
  if (!iso) return '';
  const s = String(iso).trim();
  const dt = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T12:00:00-04:00`) : new Date(s);
  if (Number.isNaN(dt.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(dt);
}

export function fechaDisplayVE(iso: string | null | undefined): string {
  if (!iso) return '—';
  const s = String(iso).trim();
  const dt = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T12:00:00-04:00`) : new Date(s);
  if (Number.isNaN(dt.getTime())) return s;
  return new Intl.DateTimeFormat('es-VE', {
    timeZone: 'America/Caracas',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(dt);
}

export function filtrarFilasDinamicas(
  filas: FilaDinamica[],
  estado: EstadoFiltroDinamico,
): FilaDinamica[] {
  const selEntries = Object.entries(estado.seleccion ?? {}).filter(([, vals]) => vals.length > 0);
  const q = norm(estado.texto ?? '');

  return filas.filter((f) => {
    if (estado.desde && f.fechaDia && f.fechaDia < estado.desde) return false;
    if (estado.hasta && f.fechaDia && f.fechaDia > estado.hasta) return false;
    if ((estado.desde || estado.hasta) && !f.fechaDia) return false;

    for (const [k, vals] of selEntries) {
      const v = f.filtros?.[k] ?? '';
      if (!vals.includes(v)) return false;
    }

    if (q) {
      const hay = norm(
        `${f.grupo ?? ''} ${Object.values(f.valores).join(' ')} ${f.textoBusqueda ?? ''}`,
      );
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export interface GrupoDinamico {
  grupo: string;
  items: FilaDinamica[];
}

export function agruparFilasDinamicas(filas: FilaDinamica[]): GrupoDinamico[] {
  const map = new Map<string, FilaDinamica[]>();
  for (const f of filas) {
    const g = (f.grupo ?? '').trim() || 'General';
    const arr = map.get(g);
    if (arr) arr.push(f);
    else map.set(g, [f]);
  }
  return Array.from(map.entries())
    .map(([grupo, items]) => ({ grupo, items }))
    .sort((a, b) => a.grupo.localeCompare(b.grupo, 'es'));
}

export function exportarFilasDinamicasCsv(
  filas: FilaDinamica[],
  columnas: ColumnaDinamica[],
): string {
  const esc = (v: string) => {
    const s = String(v ?? '');
    return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = columnas.map((c) => esc(c.label)).join(';');
  const lines = [header];
  for (const f of filas) {
    lines.push(columnas.map((c) => esc(f.valores[c.key] ?? '—')).join(';'));
  }
  return '\uFEFF' + lines.join('\r\n');
}
