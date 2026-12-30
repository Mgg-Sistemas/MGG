// MGG · Helper compartido de autenticación para Edge Functions.
//
// La clave `anon` viaja en el bundle del frontend, así que `verify_jwt` del
// gateway por sí solo NO demuestra que exista un usuario autenticado.
// Toda función privilegiada llamada desde la app debe validar el usuario real
// con `exigirSesion(req)` (JWT válido + fila en `usuarios` con estado 'activo').

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.45.4';

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

export type Sesion = {
  userId: string;
  email: string | null;
  role: string | null;
  estado: string | null;
  admin: SupabaseClient;
};

/**
 * Verifica que el pedido venga de un usuario con sesión válida y cuenta activa.
 * Devuelve `Response` (401/403/500) cuando hay que cortar, o `Sesion` si pasa.
 */
export async function exigirSesion(req: Request): Promise<Sesion | Response> {
  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!url || !serviceKey || !anonKey) return json({ error: 'Supabase env vars faltantes' }, 500);

  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader) return json({ error: 'No autenticado' }, 401);

  const comoLlamante = createClient(url, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: caller } = await comoLlamante.auth.getUser();
  if (!caller?.user) return json({ error: 'No autenticado' }, 401);

  const admin = createClient(url, serviceKey);
  const { data: fila } = await admin
    .from('usuarios')
    .select('email, role, estado')
    .eq('id', caller.user.id)
    .maybeSingle();

  if (!fila) return json({ error: 'Usuario no registrado en el sistema' }, 403);
  if (fila.estado && fila.estado !== 'activo') return json({ error: 'Cuenta inhabilitada' }, 403);

  return {
    userId: caller.user.id,
    email: fila.email ?? caller.user.email ?? null,
    role: fila.role ?? null,
    estado: fila.estado ?? null,
    admin,
  };
}

/** True si la sesión corresponde a un administrador con cuenta activa. */
export function esAdminPleno(s: Sesion): boolean {
  return s.role === 'admin' && (!s.estado || s.estado === 'activo');
}
