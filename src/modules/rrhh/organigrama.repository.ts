/* ============================================================
   RRHH · Organigrama · Repositorio (Supabase `config` + caché local)
   Guarda la estructura del organigrama por empresa y el historial
   de quién realizó cada modificación y en qué fecha.
   ============================================================ */
import { supabase } from '@/shared/lib/supabase';
import type { OrganigramaData, RegistroCambioOrganigrama } from './organigrama';

const keyPara = (empresa: string) => `rrhh_organigrama_${empresa.trim().toUpperCase() || 'GT'}`;
const localKeyPara = (empresa: string) => `gt.rrhh.organigrama.${empresa.trim().toUpperCase() || 'GT'}`;

function leerLocal(empresa: string): OrganigramaData | null {
  try {
    const raw = localStorage.getItem(localKeyPara(empresa));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OrganigramaData;
    return parsed && Array.isArray(parsed.nodos) ? parsed : null;
  } catch {
    return null;
  }
}

function guardarLocal(empresa: string, data: OrganigramaData): void {
  try {
    localStorage.setItem(localKeyPara(empresa), JSON.stringify(data));
  } catch {
    /* modo privado o cuota llena */
  }
}

export async function cargarOrganigrama(empresa: string): Promise<OrganigramaData | null> {
  const key = keyPara(empresa);
  try {
    const { data, error } = await supabase
      .from('config')
      .select('value, updated_by, updated_at')
      .eq('key', key)
      .maybeSingle();

    if (!error && data?.value && typeof data.value === 'object') {
      const val = data.value as OrganigramaData;
      if (Array.isArray(val.nodos) && val.nodos.length > 0) {
        const normalizado: OrganigramaData = {
          ...val,
          empresa,
          historial: Array.isArray(val.historial) ? val.historial : [],
          updatedAt: val.updatedAt ?? (data as { updated_at?: string | null }).updated_at ?? null,
          updatedBy: val.updatedBy ?? (data as { updated_by?: string | null }).updated_by ?? null,
          updatedByName: val.updatedByName ?? null,
        };
        guardarLocal(empresa, normalizado);
        return normalizado;
      }
    }
  } catch {
    /* fallback a caché local */
  }
  return leerLocal(empresa);
}

export async function guardarOrganigrama(
  empresa: string,
  actual: OrganigramaData,
  actorEmail: string,
  actorName: string | null,
  resumenCambio: string,
): Promise<{ data: OrganigramaData; remotoOk: boolean }> {
  const ahora = new Date().toISOString();
  const usuarioMostrado = (actorName ?? '').trim() || actorEmail || 'sistema';

  const nuevoRegistro: RegistroCambioOrganigrama = {
    id: `chg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    fecha: ahora,
    usuario: usuarioMostrado,
    correo: actorEmail || null,
    resumen: resumenCambio,
  };

  const payload: OrganigramaData = {
    ...actual,
    version: 1,
    empresa,
    historial: [nuevoRegistro, ...(actual.historial ?? [])].slice(0, 100),
    updatedAt: ahora,
    updatedBy: actorEmail || null,
    updatedByName: usuarioMostrado,
  };

  guardarLocal(empresa, payload);

  const key = keyPara(empresa);
  let remotoOk = false;
  try {
    const { error: upsertErr } = await supabase.from('config').upsert(
      {
        key,
        value: payload,
        updated_by: actorEmail || 'sistema',
        updated_at: ahora,
      },
      { onConflict: 'key' },
    );

    if (!upsertErr) {
      remotoOk = true;
    } else {
      const { error: updErr } = await supabase
        .from('config')
        .update({
          value: payload,
          updated_by: actorEmail || 'sistema',
          updated_at: ahora,
        })
        .eq('key', key);
      if (!updErr) remotoOk = true;
    }
  } catch {
    remotoOk = false;
  }

  return { data: payload, remotoOk };
}
