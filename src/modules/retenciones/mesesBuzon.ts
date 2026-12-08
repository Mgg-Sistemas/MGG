import { diaVE } from '@/modules/tesoreria/tasas.repository';

export type CampoFechaBuzon = 'carga' | 'factura';

export interface OpcionesFechaBuzon {
  mes?: string;
  desde?: string;
  hasta?: string;
  campoFecha?: CampoFechaBuzon;
}

/** Mes de carga en Venezuela; la fecha de factura puede corresponder a otro mes. */
export function mesCargaBuzon(fecha: string): string {
  return (diaVE(fecha) || '').slice(0, 7);
}

/** Fecha YYYY-MM-DD de una carga del buzón según el criterio elegido: fecha de carga (VE) o fecha de factura. */
export function diaSegunCampoBuzon(
  f: { createdAt: string; facturaFecha?: string | null },
  campo: CampoFechaBuzon = 'carga',
): string {
  if (campo === 'factura') {
    const raw = (f.facturaFecha ?? '').trim();
    return /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : '';
  }
  return diaVE(f.createdAt) || '';
}

export function mesSegunCampoBuzon(
  f: { createdAt: string; facturaFecha?: string | null },
  campo: CampoFechaBuzon = 'carga',
): string {
  return diaSegunCampoBuzon(f, campo).slice(0, 7);
}

/** Filtra por mes o rango de fechas (desde/hasta) según fecha de carga o de factura, y ordena más recientes primero. */
export function filtrarPorFechaBuzon<T extends { id: string; createdAt: string; facturaFecha?: string | null }>(
  filas: readonly T[],
  { mes = '', desde = '', hasta = '', campoFecha = 'carga' }: OpcionesFechaBuzon = {},
): T[] {
  const tieneRango = Boolean(desde || hasta);
  return filas
    .filter((f) => {
      const dia = diaSegunCampoBuzon(f, campoFecha);
      if (tieneRango) {
        if (!dia) return false;
        if (desde && dia < desde) return false;
        if (hasta && dia > hasta) return false;
        return true;
      }
      return !mes || dia.slice(0, 7) === mes;
    })
    .sort((a, b) => {
      if (campoFecha === 'factura') {
        const da = diaSegunCampoBuzon(a, 'factura');
        const db = diaSegunCampoBuzon(b, 'factura');
        if (da !== db) return db.localeCompare(da);
      }
      return b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id);
    });
}

export function ordenarCargasBuzon<T extends { id: string; createdAt: string }>(filas: readonly T[], mes = ''): T[] {
  return filtrarPorFechaBuzon(filas, { mes, campoFecha: 'carga' });
}

export function nombreMesCarga(mes: string): string {
  if (!/^\d{4}-\d{2}$/.test(mes)) return 'Sin fecha';
  return new Intl.DateTimeFormat('es-VE', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${mes}-01T12:00:00Z`));
}
