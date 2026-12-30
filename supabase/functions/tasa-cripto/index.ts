// MGG · Edge Function: tasa-cripto
// Trae los precios de BTC/ETH/SOL/BNB en USD desde CoinGecko (API pública, sin
// key) y guarda un punto en `tasa_snapshot` por cada par (BTC_USD…) para el
// historial. Pensada para el cron 2×/día; el cliente también puede traerlos
// directo (CoinGecko tiene CORS), esto asegura la serie aunque nadie abra la app.
//
// Respuesta: { ok: true, precios: {BTC_USD, ETH_USD, SOL_USD, BNB_USD}, at, cached }
// Env: SUPABASE_URL · SUPABASE_SERVICE_ROLE_KEY · COINGECKO_URL (opcional)
//      TASAS_CRON_SECRET · TASAS_EXIGIR_AUTH (ver _shared/tasas.ts)

import {
  CORS, json, identificarLlamador, forceDeAdmin, fetchT, leerPayload,
  ultimosSnapshots, esReciente, round2, positivo,
} from '../_shared/tasas.ts';

const DEF: Array<{ id: string; par: string }> = [
  { id: 'bitcoin', par: 'BTC_USD' },
  { id: 'ethereum', par: 'ETH_USD' },
  { id: 'solana', par: 'SOL_USD' },
  { id: 'binancecoin', par: 'BNB_USD' },
];

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const llamador = await identificarLlamador(req);
  if (llamador instanceof Response) return llamador;
  const supabase = llamador.db;

  const payload = await leerPayload<{ force?: boolean }>(req);
  const forzar = forceDeAdmin(llamador, payload);
  const pares = DEF.map((d) => d.par);

  if (!forzar) {
    let previos;
    try {
      previos = await ultimosSnapshots(supabase, pares);
    } catch (e) {
      console.error('tasa-cripto: leer snapshot', e);
      return json({ error: 'No se pudo leer la última tasa guardada' }, 500);
    }
    if (pares.every((par) => esReciente(previos.get(par)))) {
      const precios: Record<string, number> = {};
      let at = '';
      for (const par of pares) {
        const s = previos.get(par)!;
        precios[par] = s.tasa;
        if (s.at > at) at = s.at;
      }
      return json({ ok: true, precios, at, cached: true });
    }
  }

  const ids = DEF.map((d) => d.id).join(',');
  const base = Deno.env.get('COINGECKO_URL') ?? 'https://api.coingecko.com/api/v3/simple/price';
  let precios: Record<string, { usd?: number }> = {};
  try {
    const resp = await fetchT(`${base}?ids=${ids}&vs_currencies=usd`, { headers: { accept: 'application/json' } });
    if (!resp.ok) return json({ error: `CoinGecko HTTP ${resp.status}` }, 502);
    precios = await resp.json();
  } catch (e) {
    console.error('tasa-cripto: CoinGecko', e);
    return json({ error: 'No se pudo contactar CoinGecko' }, 502);
  }

  const nowIso = new Date().toISOString();
  const snaps: Array<{ par: string; tasa: number; fuente: string; at: string }> = [];
  const out: Record<string, number> = {};
  for (const d of DEF) {
    const usd = positivo(precios?.[d.id]?.usd);
    if (usd != null) {
      const v = round2(usd);
      snaps.push({ par: d.par, tasa: v, fuente: 'coingecko', at: nowIso });
      out[d.par] = v;
    }
  }
  if (!snaps.length) return json({ error: 'CoinGecko no devolvió precios' }, 502);
  const { error: snapErr } = await supabase.from('tasa_snapshot').insert(snaps);
  if (snapErr) {
    console.error('tasa-cripto: guardar snapshot', snapErr);
    return json({ error: 'No se pudieron guardar los precios' }, 500);
  }

  return json({ ok: true, precios: out, at: nowIso, cached: false });
});
