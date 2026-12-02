import type { jsPDF } from 'jspdf';
import type { Empresa } from '@/modules/administracion/admin.repository';
import { supabase } from '@/shared/lib/supabase';

const LOGOS: Record<string, string> = {
  GT: 'Logo Golden Touch.jpg',
  MGG: 'Mineral Group Guayana.jpg',
  MTO: 'Logo MTO.png',
};

export async function cargarLogoActa(clave: string, empresa?: Empresa): Promise<Uint8Array | null> {
  const ruta = empresa?.logoPath?.trim();
  const configurado = ruta && (/^https?:\/\//i.test(ruta) ? ruta
    : supabase.storage.from('rrhh-empresas-logos').getPublicUrl(ruta).data.publicUrl);
  const archivo = LOGOS[clave.trim().toUpperCase()];
  const local = archivo && import.meta.env.BASE_URL + encodeURIComponent(archivo);
  for (const url of [configurado, local]) {
    if (!url) continue;
    try {
      const respuesta = await fetch(url, { credentials: 'omit' });
      if (respuesta.ok) {
        const imagen = new Uint8Array(await respuesta.arrayBuffer());
        // Los logos de actas admiten JPEG, PNG y WebP.
        if (imagen[0] === 0xff && imagen[1] === 0xd8
          || imagen[0] === 0x89 && imagen[1] === 0x50 && imagen[2] === 0x4e && imagen[3] === 0x47
          || new TextDecoder().decode(imagen.subarray(8, 12)) === 'WEBP') return imagen;
      }
    } catch { /* se intenta el archivo incluido para esa misma empresa */ }
  }
  return null;
}

export function dibujarLogoActa(doc: jsPDF, logo: Uint8Array, x: number, y: number, altoMax: number): void {
  try {
    const { width, height, fileType } = doc.getImageProperties(logo);
    const escala = Math.min(altoMax * 3 / width, altoMax / height);
    doc.addImage(logo, fileType, x, y + (altoMax - height * escala) / 2, width * escala, height * escala);
  } catch { /* una imagen dañada no impide generar el acta */ }
}
