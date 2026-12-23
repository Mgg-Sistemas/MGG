/* ============================================================
   MGG · Cocina · Recetas compartidas (catálogo digital)

   Una receta agrupa artículos habituales de una comida con 1 imagen de
   portada opcional. Es compartida para todos los usuarios del módulo Cocina.
   Al usarla en un registro de comida, las cantidades arrancan vacías.
   Reutiliza el bucket privado existente `combustible-adjuntos` (carpeta `cocina-recetas/`).
   ============================================================ */
import { supabase } from '@/shared/lib/supabase';
import type { TipoComida } from '@/shared/lib/types';

const TABLE = 'cocina_recetas';
const BUCKET = 'combustible-adjuntos';
const MAX_PORTADA_BYTES = 5 * 1024 * 1024; // 5 MB

export interface RecetaItem {
  producto_id: string;
  sku: string;
  nombre: string;
  unidad?: string | null;
}

export interface CocinaReceta {
  id: string;
  nombre: string;
  tipo_sugerido?: TipoComida | null;
  items: RecetaItem[];
  foto_path?: string | null;
  creada_por?: string | null;
  creada_por_nombre?: string | null;
  created_at: string;
  updated_at: string;
}

export interface GuardarRecetaInput {
  nombre: string;
  tipoSugerido?: TipoComida | null;
  items: RecetaItem[];
  fotoFile?: File | null;
  quitarFoto?: boolean;
  actor: string;
  actorName?: string | null;
}

function validarImagenPortada(file: File): void {
  if (!file.type.startsWith('image/')) {
    throw new Error('La portada debe ser una imagen (JPG, PNG o WebP).');
  }
  if (file.size > MAX_PORTADA_BYTES) {
    throw new Error('La imagen de portada no puede superar 5 MB.');
  }
}

function extensionArchivo(file: File): string {
  const fromName = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (fromName && ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(fromName)) return fromName;
  if (file.type === 'image/png') return 'png';
  if (file.type === 'image/webp') return 'webp';
  return 'jpg';
}

export async function listRecetasCocina(): Promise<CocinaReceta[]> {
  const { data, error } = await supabase
    .from(TABLE)
    .select('*')
    .order('nombre', { ascending: true });
  if (error) throw error;
  return (data ?? []) as CocinaReceta[];
}

/** Obtiene URLs firmadas (1 hora) para las portadas de una lista de recetas. */
export async function firmarPortadasRecetas(recetas: CocinaReceta[]): Promise<Record<string, string>> {
  const paths = recetas.map((r) => r.foto_path).filter((p): p is string => !!p);
  if (!paths.length) return {};
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 3600);
  if (error || !data) return {};
  const out: Record<string, string> = {};
  for (const row of data) {
    if (row.path && row.signedUrl) out[row.path] = row.signedUrl;
  }
  return out;
}

async function subirPortada(recetaId: string, file: File): Promise<string> {
  validarImagenPortada(file);
  const ext = extensionArchivo(file);
  const path = `cocina-recetas/${recetaId}-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
    contentType: file.type || 'image/jpeg',
    upsert: true,
  });
  if (error) throw error;
  return path;
}

async function borrarPortada(path?: string | null): Promise<void> {
  if (!path) return;
  try {
    await supabase.storage.from(BUCKET).remove([path]);
  } catch {
    /* best-effort: no bloquea actualizar ni borrar la receta */
  }
}

export async function crearRecetaCocina(input: GuardarRecetaInput): Promise<CocinaReceta> {
  const nombre = input.nombre.trim();
  if (!nombre) throw new Error('Indica el nombre de la receta.');
  if (!input.items.length) throw new Error('Agrega al menos un artículo a la receta.');

  const { data, error } = await supabase
    .from(TABLE)
    .insert({
      nombre,
      tipo_sugerido: input.tipoSugerido ?? null,
      items: input.items,
      creada_por: input.actor,
      creada_por_nombre: input.actorName ?? null,
    })
    .select('*')
    .single();
  if (error) throw error;
  const creada = data as CocinaReceta;

  if (input.fotoFile) {
    const fotoPath = await subirPortada(creada.id, input.fotoFile);
    const { data: upd, error: updErr } = await supabase
      .from(TABLE)
      .update({ foto_path: fotoPath })
      .eq('id', creada.id)
      .select('*')
      .single();
    if (updErr) {
      await borrarPortada(fotoPath);
      throw updErr;
    }
    return upd as CocinaReceta;
  }

  return creada;
}

export async function actualizarRecetaCocina(
  actual: CocinaReceta,
  input: GuardarRecetaInput,
): Promise<CocinaReceta> {
  const nombre = input.nombre.trim();
  if (!nombre) throw new Error('Indica el nombre de la receta.');
  if (!input.items.length) throw new Error('Agrega al menos un artículo a la receta.');

  let nextFotoPath: string | null | undefined = undefined;
  let nuevaSubida: string | null = null;
  if (input.fotoFile) {
    nuevaSubida = await subirPortada(actual.id, input.fotoFile);
    nextFotoPath = nuevaSubida;
  } else if (input.quitarFoto) {
    nextFotoPath = null;
  }

  const patch: Record<string, unknown> = {
    nombre,
    tipo_sugerido: input.tipoSugerido ?? null,
    items: input.items,
  };
  if (nextFotoPath !== undefined) patch.foto_path = nextFotoPath;

  const { data, error } = await supabase
    .from(TABLE)
    .update(patch)
    .eq('id', actual.id)
    .select('*')
    .single();
  if (error) {
    if (nuevaSubida) await borrarPortada(nuevaSubida);
    throw error;
  }

  if ((input.fotoFile || input.quitarFoto) && actual.foto_path && actual.foto_path !== nextFotoPath) {
    await borrarPortada(actual.foto_path);
  }
  return data as CocinaReceta;
}

export async function eliminarRecetaCocina(receta: CocinaReceta): Promise<void> {
  if (receta.foto_path) await borrarPortada(receta.foto_path);
  const { error } = await supabase.from(TABLE).delete().eq('id', receta.id);
  if (error) throw error;
}
