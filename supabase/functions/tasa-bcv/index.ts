// MGG · Edge Function: tasa-bcv
// Trae la tasa oficial del BCV (USD y EUR) desde una API pública y la guarda
// en `tasa_cambio` (historial) + `config` (snapshot del día). Cache diario:
// si ya existe la del día y no se fuerza, la devuelve sin volver a consultar.
//
// Body opcional: { force?: boolean }
// Respuesta: { ok: true, usd: number, eur: number|null, fecha: 'YYYY-MM-DD', cached: boolean }
//
// Env:
//   SUPABASE_URL · SUPABASE_SERVICE_ROLE_KEY (estándar)
//   BCV_API_URL (opcional; default pydolarve BCV)

import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { fechaEfectivaBcv } from '../_shared/calendarioBancario.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

/** Fecha de hoy (YYYY-MM-DD) en horario de Venezuela. */
function fechaHoyVE(): string {
  // en-CA da formato YYYY-MM-DD directamente.
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(new Date());
}

function round2(n: number): number { return Math.round(n * 100) / 100; }

/** Convierte formato numérico venezolano (ej. "1.011,44722928" o "947,4028") a número. */
function parseBcvNumber(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const clean = raw.trim().replace(/\./g, '').replace(',', '.');
  const n = Number(clean);
  return Number.isFinite(n) && n > 0 ? n : null;
}

interface CandidatoBcv {
  usd: number;
  eur: number | null;
  fechaValor: string | null;
  origen: string;
}

/** Consulta directa a la página oficial del BCV (incluye tasa del lunes los fines de semana). */
async function consultarBcvOficial(): Promise<CandidatoBcv | null> {
  try {
    const resp = await fetch('https://www.bcv.org.ve/', {
      headers: {
        'user-agent': 'Mozilla/5.0 (compatible; MGG-TasaBCV/1.0)',
        accept: 'text/html,application/xhtml+xml',
      },
      signal: AbortSignal.timeout(6500),
    });
    if (!resp.ok) return null;
    const html = await resp.text();
    const usdMatch = html.match(/id="dolar"[\s\S]*?<strong[^>]*>\s*([0-9.,]+)\s*<\/strong>/i);
    const usd = parseBcvNumber(usdMatch?.[1]);
    if (usd == null) return null;

    const eurMatch = html.match(/id="euro"[\s\S]*?<strong[^>]*>\s*([0-9.,]+)\s*<\/strong>/i);
    const eur = parseBcvNumber(eurMatch?.[1]);

    const fechaMatch = html.match(/Fecha Valor:[\s\S]{0,200}?content="(\d{4}-\d{2}-\d{2})/i);
    const fechaValor = fechaMatch?.[1] ?? null;

    return { usd, eur, fechaValor, origen: 'bcv.org.ve' };
  } catch {
    return null;
  }
}

/** Selecciona el candidato más reciente por fechaValor; a igual fecha, el de mayor valor. */
function elegirMejorCandidato(cands: CandidatoBcv[]): CandidatoBcv | null {
  if (!cands.length) return null;
  return cands.slice().sort((a, b) => {
    const fa = a.fechaValor ?? '';
    const fb = b.fechaValor ?? '';
    if (fa !== fb) return fb.localeCompare(fa);
    return b.usd - a.usd;
  })[0];
}

/** Extrae un precio numérico de varias formas posibles del payload. */
function precio(monitor: unknown): number | null {
  if (monitor == null) return null;
  if (typeof monitor === 'number') return Number.isFinite(monitor) ? monitor : null;
  if (typeof monitor === 'object') {
    const m = monitor as Record<string, unknown>;
    const cand = m.price ?? m.promedio ?? m.value ?? m.tasa;
    const n = Number(cand);
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  const n = Number(monitor);
  return Number.isFinite(n) && n > 0 ? n : null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  let payload: { force?: boolean } = {};
  try { payload = req.body ? await req.json() : {}; } catch { payload = {}; }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) return json({ error: 'Supabase env vars faltantes' }, 500);
  const supabase = createClient(supabaseUrl, serviceKey);

  const fechaHoy = fechaHoyVE();
  const infoBancario = fechaEfectivaBcv(fechaHoy);
  // Cuando sea feriado bancario o fin de semana, la tasa rige para el próximo día hábil (ej: martes)
  const fecha = infoBancario.fecha;

  // 1) Cache: si ya tenemos la de la fecha efectiva (ej. lunes en fin de semana) y no se fuerza, devolvemos lo guardado.
  if (!payload.force) {
    const { data: cfg } = await supabase.from('config').select('value').eq('key', 'tesoreria.tasa_hoy').maybeSingle();
    const v = cfg?.value as { usd?: number; eur?: number; fecha?: string } | undefined;
    if (v && v.fecha === fecha && typeof v.usd === 'number') {
      return json({
        ok: true,
        usd: v.usd,
        eur: v.eur ?? null,
        fecha: v.fecha,
        esBancario: infoBancario.esBancario,
        proximoDiaHabil: infoBancario.fecha,
        motivoBancario: infoBancario.motivo,
        cached: true,
      });
    }
  }

  // 2) Consultar BCV oficial (primario: ya trae la tasa del lunes los fines de semana)
  //    y ve.dolarapi.com en paralelo; gana la más reciente por fecha valor o mayor valor.
  const usdUrl = Deno.env.get('BCV_USD_URL') ?? 'https://ve.dolarapi.com/v1/dolares/oficial';
  const eurUrl = Deno.env.get('BCV_EUR_URL') ?? 'https://ve.dolarapi.com/v1/euros/oficial';
  const singleUrl = Deno.env.get('BCV_API_URL'); // opcional: un endpoint con ambas
  let usd: number | null = null;
  let eur: number | null = null;
  let fechaValorFuente: string | null = null;
  try {
    if (singleUrl) {
      const resp = await fetch(singleUrl, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(6500) });
      if (!resp.ok) return json({ error: `API BCV respondió HTTP ${resp.status}` }, 502);
      const data = await resp.json() as Record<string, unknown>;
      const monitors = (data.monitors ?? data) as Record<string, unknown>;
      usd = precio(monitors.usd) ?? precio(data.usd);
      eur = precio(monitors.eur) ?? precio(data.eur);
    } else {
      const [bcvOficial, ru, re] = await Promise.all([
        consultarBcvOficial(),
        fetch(usdUrl, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(6500) }).catch(() => null),
        fetch(eurUrl, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(6500) }).catch(() => null),
      ]);

      const candidatos: CandidatoBcv[] = [];
      if (bcvOficial) candidatos.push(bcvOficial);

      if (ru && ru.ok) {
        const uJson = await ru.json().catch(() => null) as Record<string, unknown> | null;
        const uApi = precio(uJson);
        if (uApi != null) {
          let eApi: number | null = null;
          if (re && re.ok) {
            const eJson = await re.json().catch(() => null);
            eApi = precio(eJson);
          }
          const fApi = typeof uJson?.fechaActualizacion === 'string'
            ? uJson.fechaActualizacion.slice(0, 10)
            : null;
          candidatos.push({ usd: uApi, eur: eApi, fechaValor: fApi, origen: 'dolarapi' });
        }
      }

      const mejor = elegirMejorCandidato(candidatos);
      if (!mejor) return json({ error: 'No se pudo obtener la tasa oficial del BCV' }, 502);
      usd = mejor.usd;
      eur = mejor.eur ?? candidatos.find((c) => c.eur != null)?.eur ?? null;
      fechaValorFuente = mejor.fechaValor;
    }
  } catch (e) {
    return json({ error: 'No se pudo contactar la API del BCV', detail: String(e) }, 502);
  }
  if (usd == null) return json({ error: 'La API no devolvió la tasa USD del BCV' }, 502);
  usd = round2(usd);
  eur = eur != null ? round2(eur) : null;
  const fechaGuardar = fechaValorFuente && fechaValorFuente > fecha ? fechaValorFuente : fecha;

  // 3) Guardar en historial (upsert por fecha+moneda+fuente).
  const fechasAGuardar = new Set<string>([fechaGuardar]);
  if (infoBancario.esBancario) {
    fechasAGuardar.add(fechaHoy);
  }

  const filas: Array<{ fecha: string; moneda: string; tasa: number; fuente: string }> = [];
  for (const f of fechasAGuardar) {
    filas.push({ fecha: f, moneda: 'USD', tasa: usd, fuente: 'bcv' });
    if (eur != null) filas.push({ fecha: f, moneda: 'EUR', tasa: eur, fuente: 'bcv' });
  }

  const { error: upErr } = await supabase.from('tasa_cambio').upsert(filas, { onConflict: 'fecha,moneda,fuente' });
  if (upErr) return json({ error: 'No se pudo guardar el historial', detail: upErr.message }, 500);

  // 4) Snapshot del día en config (con fecha efectiva y metadata bancaria).
  const configValue = {
    usd,
    eur,
    fecha: fechaGuardar,
    esBancario: infoBancario.esBancario,
    proximoDiaHabil: fechaGuardar,
    motivoBancario: infoBancario.motivo,
    fechaCalendario: fechaHoy,
  };

  await supabase.from('config').upsert(
    { key: 'tesoreria.tasa_hoy', value: configValue, updated_at: new Date().toISOString() },
    { onConflict: 'key' },
  );

  return json({
    ok: true,
    usd,
    eur,
    fecha: fechaGuardar,
    esBancario: infoBancario.esBancario,
    proximoDiaHabil: fechaGuardar,
    motivoBancario: infoBancario.motivo,
    cached: false,
  });
});
