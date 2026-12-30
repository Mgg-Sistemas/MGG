// Importa la muestra publicada por Golden Touch. La clave solo permite lectura.
import { CORS, json, identificarLlamador, fetchT } from '../_shared/tasas.ts';

const mercadoUrl = 'https://rroohciwhpfonklxuoev.supabase.co';
const mercadoKey = 'sb_publishable_fPK7st9cMkvneXLU1e-e9Q_S4fy09z0';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const llamador = await identificarLlamador(req);
  if (llamador instanceof Response) return llamador;
  const db = llamador.db;

  try {
    const response = await fetchT(
      mercadoUrl + '/rest/v1/binance_turno_v2?select=fecha,hora,at,tasa,buy,sell&order=fecha.asc,hora.asc',
      { headers: { apikey: mercadoKey } },
    );
    if (!response.ok) return json({ error: 'No se pudo leer la tasa compartida' }, 502);
    const turnos = await response.json() as Array<{
      fecha: string; hora: number; at: string; tasa: number; buy: number | null; sell: number | null;
    }>;
    const ultimo = turnos.at(-1);
    if (!ultimo) return json({ error: 'Aún no hay una tasa compartida' }, 503);
    for (const turno of turnos) {
      const { error } = await db.rpc('guardar_binance_turno_v2', {
        p_fecha: turno.fecha, p_hora: turno.hora, p_at: turno.at,
        p_tasa: turno.tasa, p_buy: turno.buy, p_sell: turno.sell,
      });
      if (error) {
        console.error('guardar_binance_turno_v2', error.code);
        return json({ error: 'No se pudo guardar la tasa compartida' }, 500);
      }
    }
    return json({
      ok: true, promedio: ultimo.tasa, usdt_ves: ultimo.tasa,
      buy: ultimo.buy, sell: ultimo.sell, at: ultimo.at, fecha: ultimo.fecha,
    });
  } catch {
    return json({ error: 'No se pudo consultar la tasa compartida' }, 502);
  }
});
