import type { PosicionGps } from './usePosicionGps';
import { errorUbicacion } from './deliveryMovil';

/** Solo se reutiliza una lectura reciente y suficientemente precisa al recalcular. */
export function gpsReciente(p: { t?: number; precision?: number | null } | null, ahora = Date.now()): boolean {
  return !!p && Number.isFinite(p.t) && ahora - p.t! >= 0 && ahora - p.t! <= 15000
    && p.precision != null && Number.isFinite(p.precision) && p.precision >= 0 && p.precision <= 50;
}

/** El límite propio evita quedar bloqueado si el navegador no responde al timeout nativo. */
export function solicitarGps(geo: Pick<Geolocation, 'getCurrentPosition'> | null | undefined, limiteMs = 12000): Promise<PosicionGps> {
  return new Promise((resolve, reject) => {
    if (!geo) { reject(new Error('GPS no disponible en este navegador.')); return; }
    let terminado = false;
    const fallar = (mensaje: string) => {
      if (terminado) return;
      terminado = true; clearTimeout(timer); reject(new Error(mensaje));
    };
    const timer = setTimeout(() => fallar('El GPS tarda en responder. Reintenta Ubícame en un lugar con señal.'), limiteMs);
    try {
      geo.getCurrentPosition(g => {
        if (terminado) return;
        if (!Number.isFinite(g.coords.latitude) || !Number.isFinite(g.coords.longitude)) { fallar('El GPS devolvió una posición inválida. Reintenta.'); return; }
        terminado = true; clearTimeout(timer);
        resolve({ lat: g.coords.latitude, lng: g.coords.longitude, precision: g.coords.accuracy,
          velocidad: g.coords.speed, rumbo: g.coords.heading, t: g.timestamp || Date.now() });
      }, e => fallar(errorUbicacion(e.code)), { enableHighAccuracy: true, maximumAge: 0, timeout: limiteMs });
    } catch { fallar('No se pudo acceder al GPS. Revisa el permiso de ubicación.'); }
  });
}
