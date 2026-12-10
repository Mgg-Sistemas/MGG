import type { MensajeOrden } from '../pedidos/ordenChat.repository';
import { puntoValido, type PuntoMapa } from './deliveryRutas';

export const ATENCION_EVENTOS = ['delivery_atencion', 'delivery_atencion_vista', 'delivery_atencion_retirada'];
export interface AtencionDelivery {
  id: string;
  ordenId: string;
  punto: PuntoMapa;
  nota: string;
  vence: string;
  autor: string;
  vistos: Array<{ email: string; nombre: string }>;
}

/** Proyección de los eventos del chat. Nunca modifica ni borra el historial. */
export function atencionesVigentes(mensajes: MensajeOrden[], ahora = Date.now()): AtencionDelivery[] {
  const lista = new Map<string, AtencionDelivery>();
  const ordenados = [...mensajes].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
  for (const m of ordenados) {
    const meta = m.meta;
    if (m.evento !== 'delivery_atencion' || !meta || meta.version !== 1) continue;
    const punto = puntoValido(meta.lat, meta.lng);
    const vence = typeof meta.vence === 'string' ? Date.parse(meta.vence) : NaN;
    const inicio = Date.parse(m.created_at);
    const nota = typeof meta.nota === 'string' ? meta.nota.trim() : '';
    if (!punto || !nota || nota.length > 300 || !Number.isFinite(inicio)
      || !Number.isFinite(vence) || vence <= ahora || vence <= inicio || vence - inicio > 24 * 3600_000 + 60_000) continue;
    lista.set(m.id, { id: m.id, ordenId: m.orden_id, punto, nota, vence: meta.vence as string,
      autor: m.autor_nombre || m.autor_email, vistos: [] });
  }
  for (const m of ordenados) {
    const id = m.meta?.atencion_id;
    if (typeof id !== 'string') continue;
    const a = lista.get(id);
    if (!a || a.ordenId !== m.orden_id) continue;
    if (m.evento === 'delivery_atencion_retirada') lista.delete(id);
    if (m.evento === 'delivery_atencion_vista' && m.autor_email && !a.vistos.some(v => v.email === m.autor_email)) {
      a.vistos.push({ email: m.autor_email, nombre: m.autor_nombre || m.autor_email });
    }
  }
  return [...lista.values()];
}
