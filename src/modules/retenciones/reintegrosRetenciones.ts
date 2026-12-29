import type { AvisoReintegroProveedor } from './AvisoReintegroProveedor';
import { CLAVE_LOCAL_REINTEGROS, CLAVE_REINTEGROS_MANUALES, type ReintegroManual, type ReintegroPersistido } from './reintegrosLocales';
import { ID_EMPRESA_PRINCIPAL } from './empresaActual';
import { leerMonto } from '@/modules/libroFiscal/validarCarga';

export type EstadoReintegro = 'esperando_reintegro' | 'reintegrado' | 'por_verificar';
export interface ReintegroRetencion extends Omit<ReintegroManual, 'estado'> {
  avisoCompras?: AvisoReintegroProveedor | null;
  documentoId?: string | null;
  estado: EstadoReintegro;
  clave?: string;
  movimientoId?: string | null;
  comprobantePath?: string | null;
  soportes?: SoporteReintegro[];
  cajaId?: string | null;
  cuenta?: string | null;
  originalLocal?: ReintegroManual | ReintegroPersistido;
}

export const empresaReintegro = (id?: string | null) =>
  !id || ['mgg', 'mgg-default', 'empresa-mgg', 'golden_touch', 'gt-default', 'gt'].includes(id)
    ? ID_EMPRESA_PRINCIPAL
    : id;

const normal = (s?: string | null) => (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
const uuid = (s?: string | null) => !!s && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(s);
export const ordenDeReintegro = (r: ReintegroRetencion): string | null => uuid(r.ordenId)
  ? r.ordenId!.toLowerCase() : r.id.startsWith('espera-') && uuid(r.id.slice(7)) ? r.id.slice(7).toLowerCase() : null;

/** Una OC conserva una única deuda fiscal; una factura sin OC se identifica por su documento. */
export function claveReintegro(r: ReintegroRetencion): string {
  const ordenId = ordenDeReintegro(r);
  if (ordenId) return `oc:${ordenId}`;
  if (r.codigoOc?.trim()) return `codigo:${normal(r.codigoOc)}`;
  if (r.documentoId) return `documento:${r.documentoId}`;
  if (r.numeroComprobante?.trim()) return `comprobante:${normal(r.numeroComprobante)}`;
  if (r.facturas.length && r.proveedorRif) return `factura:${normal(r.proveedorRif)}:${r.facturas.map(normal).sort().join('-')}`;
  // Sin identificadores fiscales no se mezclan deudas diferentes solo por tener igual importe.
  return `local:${r.id}`;
}

export function montoReintegro(texto: string): number {
  const monto = leerMonto(texto);
  if (monto == null || monto <= 0) throw new Error('Escribe un importe positivo, con punto o coma decimal.');
  const redondeado = Math.round(monto * 100) / 100;
  if (redondeado <= 0) throw new Error('El importe mínimo es 0,01.');
  return redondeado;
}

export function respaldoLocales(): void {
  const claves = [CLAVE_LOCAL_REINTEGROS, CLAVE_REINTEGROS_MANUALES];
  const snapshot = Object.fromEntries(claves.map((k) => [k, localStorage.getItem(k)]));
  if (Object.values(snapshot).every((s) => !s)) return;
  // Se conservan también los originales. Ningún recibo ni cola local se borra al migrar.
  const key = 'mgg.retenciones.reintegros.respaldos.v1';
  const previos: unknown[] = JSON.parse(localStorage.getItem(key) || '[]');
  if (!previos.some((p) => JSON.stringify(p) === JSON.stringify(snapshot))) {
    localStorage.setItem(key, JSON.stringify([...previos, snapshot]));
  }
  for (const raw of Object.values(snapshot)) {
    if (raw && !Array.isArray(JSON.parse(raw))) {
      throw new Error('Un registro local no tiene el formato esperado. Se conservó su respaldo; requiere revisión antes de importar.');
    }
  }
}

export interface SoporteReintegro { path: string; nombre: string; tipo: string }

export function esReintegroPendienteConSaldo(reintegro: Pick<ReintegroRetencion, 'estado' | 'montoBs'>): boolean {
  return reintegro.estado === 'esperando_reintegro' && reintegro.montoBs > 0;
}
