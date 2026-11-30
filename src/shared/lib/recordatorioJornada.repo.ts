/* ============================================================
   Mineral Group Guayana · Repositorio de Destinatarios del Reporte Diario
   Persiste en `public.config` (key = 'reportes_jornada.destinatarios')
   qué departamentos y roles reciben el aviso por módulo, y sincroniza
   renombrados desde Usuarios para que nunca se rompa al cambiar nombres.
   ============================================================ */
import { supabase } from '@/shared/lib/supabase';
import {
  DESTINATARIOS_DEFECTO_JORNADA,
  normalizarDestinatariosMapa,
  reemplazarDepartamentoEnMapa,
  type ConfigDestinatariosModulo,
  type MapaDestinatariosJornada,
  type ModuloReporteDiario,
} from './recordatorioJornada';

export const CLAVE_CONFIG_DESTINATARIOS_JORNADA = 'reportes_jornada.destinatarios';

export async function cargarDestinatariosJornada(): Promise<MapaDestinatariosJornada> {
  try {
    const { data, error } = await supabase
      .from('config')
      .select('value')
      .eq('key', CLAVE_CONFIG_DESTINATARIOS_JORNADA)
      .maybeSingle();
    if (error || !data) return normalizarDestinatariosMapa(null);
    return normalizarDestinatariosMapa((data as { value?: unknown }).value);
  } catch {
    return normalizarDestinatariosMapa(null);
  }
}

export async function guardarDestinatariosModulo(
  modulo: ModuloReporteDiario,
  cfg: ConfigDestinatariosModulo,
  actorEmail?: string | null,
): Promise<MapaDestinatariosJornada> {
  const actual = await cargarDestinatariosJornada();
  const siguiente: MapaDestinatariosJornada = {
    ...actual,
    [modulo]: {
      departamentos: Array.from(new Set(cfg.departamentos.map((d) => d.trim()).filter(Boolean))),
      incluirAdmins: cfg.incluirAdmins,
    },
  };
  const { error } = await supabase.from('config').upsert(
    {
      key: CLAVE_CONFIG_DESTINATARIOS_JORNADA,
      value: siguiente,
      updated_by: actorEmail ?? null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'key' },
  );
  if (error) throw error;
  return siguiente;
}

/** Cascada: si un departamento cambia de nombre en Usuarios, actualiza aquí también. */
export async function renombrarDepartamentoEnDestinatarios(
  oldNombre: string,
  newNombre: string,
  actorEmail?: string | null,
): Promise<void> {
  const actual = await cargarDestinatariosJornada();
  const { mapa, cambio } = reemplazarDepartamentoEnMapa(actual, oldNombre, newNombre);
  if (!cambio) return;
  await supabase.from('config').upsert(
    {
      key: CLAVE_CONFIG_DESTINATARIOS_JORNADA,
      value: mapa,
      updated_by: actorEmail ?? null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'key' },
  );
}

export { DESTINATARIOS_DEFECTO_JORNADA };
