// Importa la muestra publicada por Golden Touch. La clave solo permite lectura.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: CORS });
}

const mercadoUrl = 'https://rroohciwhpfonklxuoev.supabase.co';
const mercadoKey = 'sb_publishable_fPK7st9cMkvneXLU1e-e9Q_S4fy09z0';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return json({ error: 'Supabase no configurado' }, 500);
  const db = createClient(url, key);

  try {
    const response = await fetch(
      mercadoUrl + '/rest/v1/binance_turno_v2?select=fecha,hora,at,tasa,buy,sell&order=fecha.asc,hora.asc',
      { headers: { apikey: mercadoKey }, signal: AbortSignal.timeout(8000) },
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
