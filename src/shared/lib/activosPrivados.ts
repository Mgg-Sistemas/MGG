import { supabase } from './supabase';

export const BUCKET_ACTIVOS_PRIVADOS = 'activos-privados';
const cacheBlob = new Map<string, Promise<Blob | null>>();

/**
 * Descarga un activo interno (firma, sello, manual) desde el bucket privado
 * `activos-privados` usando la sesión autenticada.
 * Durante la transición, si aún no existe en Storage, usa el archivo homónimo
 * en `/public` como respaldo temporal para no interrumpir PDFs, carnets ni manuales.
 */
export async function descargarActivoPrivado(
  rutas: string | string[],
  respaldoPublico?: string[],
): Promise<Blob | null> {
  const lista = Array.isArray(rutas) ? rutas : [rutas];
  const clave = lista.join('|');
  if (!cacheBlob.has(clave)) {
    const promesa = (async (): Promise<Blob | null> => {
      for (const ruta of lista) {
        try {
          const { data, error } = await supabase.storage
            .from(BUCKET_ACTIVOS_PRIVADOS)
            .download(ruta);
          if (!error && data && data.size > 0) return data;
        } catch {
          /* intentar siguiente candidato */
        }
      }
      for (const pub of respaldoPublico ?? lista) {
        try {
          const url = `${import.meta.env.BASE_URL}${pub.split('/').map(encodeURIComponent).join('/')}`;
          const resp = await fetch(url, { cache: 'reload' });
          if (!resp.ok) continue;
          const ct = resp.headers.get('content-type') ?? '';
          const esHtml = pub.toLowerCase().endsWith('.html');
          if (!esHtml && ct.includes('text/html')) continue;
          const blob = await resp.blob();
          if (blob.size > 0) return blob;
        } catch {
          /* intentar siguiente respaldo */
        }
      }
      return null;
    })();
    cacheBlob.set(clave, promesa);
    promesa.then((b) => { if (!b) cacheBlob.delete(clave); });
  }
  return cacheBlob.get(clave)!;
}
