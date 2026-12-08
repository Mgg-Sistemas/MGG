export interface ReintegroPersistido {
  id: string;
  ordenId?: string | null;
  codigoOc?: string | null;
  fechaReintegro: string;
  referencia: string;
  cuentaBanco: string;
  montoBs: number;
  nota?: string | null;
  registradoEn: string;
}

export interface ReintegroManual {
  id: string;
  empresaId: string | null;
  documentoId?: string | null;
  ordenId?: string | null;
  codigoOc?: string | null;
  numeroComprobante?: string | null;
  proveedor: string;
  proveedorRif?: string | null;
  proveedorTelefono?: string | null;
  facturas: string[];
  fechaEmision: string;
  fechaReintegro?: string | null;
  moneda: string;
  montoBs: number;
  montoUsd?: number | null;
  tipoRetencion: string;
  estado: 'esperando_reintegro' | 'reintegrado';
  referencia?: string | null;
  cuentaBanco?: string | null;
  nota?: string | null;
  registradoEn: string;
  registradoPor?: string | null;
}

export const CLAVE_LOCAL_REINTEGROS = 'mgg.retenciones.reintegros';
export const CLAVE_REINTEGROS_MANUALES = 'mgg.retenciones.pendientes_reintegro';

export function leerReintegrosLocales(): ReintegroPersistido[] {
  try {
    const raw = localStorage.getItem(CLAVE_LOCAL_REINTEGROS) ?? localStorage.getItem('gt.retenciones.reintegros');
    return raw ? JSON.parse(raw) : [];
  } catch {
    throw new Error('No se pudieron leer los reintegros históricos de este equipo. Los originales se conservan; requieren revisión.');
  }
}

export function guardarReintegrosLocales(items: ReintegroPersistido[]) {
  try {
    localStorage.setItem(CLAVE_LOCAL_REINTEGROS, JSON.stringify(items));
  } catch {
    throw new Error('No se pudo conservar el reintegro en este navegador. No cierres la ventana.');
  }
}

export function leerReintegrosManuales(): ReintegroManual[] {
  try {
    const raw = localStorage.getItem(CLAVE_REINTEGROS_MANUALES) ?? localStorage.getItem('gt.retenciones.pendientes_reintegro');
    return raw ? JSON.parse(raw) : [];
  } catch {
    throw new Error('No se pudieron leer los reintegros pendientes de este equipo. Los originales se conservan; requieren revisión.');
  }
}

export function guardarReintegrosManuales(items: ReintegroManual[]): void {
  try {
    localStorage.setItem(CLAVE_REINTEGROS_MANUALES, JSON.stringify(items));
  } catch {
    throw new Error('No se pudo conservar el reintegro en este navegador. No cierres la ventana.');
  }
}

export function registrarReintegroManual(
  item: Omit<ReintegroManual, 'id' | 'registradoEn' | 'estado'> & { id?: string; estado?: 'esperando_reintegro' | 'reintegrado' },
): ReintegroManual {
  const items = leerReintegrosManuales();
  const nuevo: ReintegroManual = {
    ...item,
    id: item.id || `reint-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    estado: item.estado || 'esperando_reintegro',
    registradoEn: new Date().toISOString(),
  };
  items.unshift(nuevo);
  guardarReintegrosManuales(items);
  return nuevo;
}
