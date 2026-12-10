import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/shared/lib/supabase';
import { useRealtime } from '@/shared/lib/useRealtime';
import type { MensajeOrden } from '../pedidos/ordenChat.repository';
import { ATENCION_EVENTOS, atencionesVigentes, type AtencionDelivery } from './atenciones';
import { puntoValido, type PuntoMapa } from './deliveryRutas';

async function evento(ordenId: string, nombre: string, mensaje: string, meta: Record<string, unknown>) {
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user?.email) throw new Error('La sesión no está disponible. Vuelve a ingresar.');
  const { error } = await supabase.from('orden_mensajes').insert({
    orden_id: ordenId, tipo: 'evento', evento: nombre, mensaje, meta,
    autor_email: auth.user.email, autor_nombre: auth.user.user_metadata?.nombre || auth.user.email,
  }).select('id').single();
  if (error) throw new Error(`No se guardó la indicación: ${error.message}`);
}

function validarContenido(nota: string, segundos: number) {
  const texto = nota.trim();
  if (texto.length > 300 || !Number.isInteger(segundos) || segundos < 5 || segundos > 86400) throw new Error('Usa una descripción de hasta 300 caracteres y una duración entre 5 segundos y 1 día.');
  return { texto, vence: new Date(Date.now() + segundos * 1000).toISOString() };
}
export async function crearAtencion(ordenId: string, punto: PuntoMapa, nota = '', segundos = 15) {
  const { texto, vence } = validarContenido(nota, segundos);
  if (!ordenId || !puntoValido(punto.lat, punto.lng)) throw new Error('Indica un punto válido.');
  await evento(ordenId, 'delivery_atencion', `⚠ Atención en el mapa${texto ? `: ${texto}` : ''}\nPunto: ${punto.lat.toFixed(6)}, ${punto.lng.toFixed(6)} · Vigencia: ${segundos < 60 ? `${segundos} s` : `${segundos / 60} min`}.`,
    { version: 1, lat: punto.lat, lng: punto.lng, nota: texto, vence });
}

export async function editarAtencion(a: AtencionDelivery, nota: string, segundos: number) {
  const { texto, vence } = validarContenido(nota, segundos);
  await evento(a.ordenId, 'delivery_atencion_editada', `⚠ Atención actualizada${texto ? `: ${texto}` : ''}`,
    { version: 1, atencion_id: a.id, nota: texto, vence });
}

export async function responderAtencion(a: AtencionDelivery, accion: 'vista' | 'retirada') {
  await evento(a.ordenId, `delivery_atencion_${accion}`, `${accion === 'vista' ? '✓ Indicación vista' : 'Indicación retirada'}: ${a.nota}`,
    { version: 1, atencion_id: a.id });
}

/** Realtime del chat y refresco al volver a la app; la expiración es local, sin borrar datos. */
export function useAtencionesDelivery(ordenIds: string[]) {
  const clave = [...new Set(ordenIds)].sort().join(',');
  const [mensajes, setMensajes] = useState<MensajeOrden[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [ahora, setAhora] = useState(Date.now);
  const solicitud = useRef(0);
  const recargar = useCallback(async () => {
    const n = ++solicitud.current;
    if (!clave) { setMensajes([]); setError(null); return; }
    const { data, error: e } = await supabase.from('orden_mensajes').select('*')
      .in('orden_id', clave.split(',')).in('evento', ATENCION_EVENTOS)
      .order('created_at', { ascending: true });
    if (n !== solicitud.current) return;
    if (e) { setError('No se pudieron actualizar las indicaciones del mapa.'); return; }
    setMensajes((data || []) as MensajeOrden[]); setError(null); setAhora(Date.now());
  }, [clave]);
  useEffect(() => { setMensajes([]); void recargar(); return () => { solicitud.current++; }; }, [recargar]);
  useRealtime(['orden_mensajes'], () => { void recargar(); });
  useEffect(() => {
    const volver = () => { if (document.visibilityState === 'visible') void recargar(); };
    document.addEventListener('visibilitychange', volver);
    return () => { document.removeEventListener('visibilitychange', volver); };
  }, [recargar]);
  const atenciones = useMemo(() => atencionesVigentes(mensajes, ahora).filter(a => clave.split(',').includes(a.ordenId)), [mensajes, ahora, clave]);
  useEffect(() => {
    if (!atenciones.length) return;
    const vence = Math.min(...atenciones.map(a => Date.parse(a.vence)));
    const tick = setTimeout(() => setAhora(Date.now()), Math.max(0, vence - Date.now()) + 10);
    return () => clearTimeout(tick);
  }, [atenciones]);
  return { atenciones, error, recargar };
}
