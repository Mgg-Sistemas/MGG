/* ============================================================
   Golden Touch · Proveedores · Actividad económica (CIIU · SENIAT) (14/10/2026)

   Catálogo compartido (tabla `actividades_economicas`): las secciones por rango
   (0100-0299 Agricultura…) y las actividades puntuales (5110, 7412…). Se elige
   al registrar la cotización en Compras y queda en la ficha del proveedor. Si
   no está, se agrega desde el mismo selector.
   ============================================================ */

export type TipoActividad = 'seccion' | 'actividad';

export interface ActividadEconomica {
  codigo: string;
  descripcion: string;
  tipo: TipoActividad;
  activa: boolean;
}

/** "0100 - 0299" → "0100-0299"; "5110" → "5110"; "3.2.09.01" → "3.2.09.01".
 *  Null si no es un código numérico de 4 a 8 dígitos, un rango entre dos códigos,
 *  o un código jerárquico con puntos de hasta 8 dígitos (estilo 3.2.09.01). */
export function normalizarCodigoActividad(raw: string): string | null {
  const s = (raw ?? '').replace(/\s+/g, '').replace(/[–—]/g, '-');
  if (/^[0-9]{4,8}(-[0-9]{4,8})?$/.test(s)) return s;
  if (/^[0-9]+(\.[0-9]+){1,5}$/.test(s)) {
    const digitos = s.replace(/\./g, '').length;
    if (digitos >= 2 && digitos <= 8) return s;
  }
  return null;
}

/** Texto para listas y PDF: «5110 · Comercio al por mayor…». */
export function etiquetaActividad(a: Pick<ActividadEconomica, 'codigo' | 'descripcion' | 'tipo'>): string {
  return `${a.tipo === 'seccion' ? 'Sección ' : ''}${a.codigo} · ${a.descripcion}`;
}

/** Etiqueta de un código guardado (si ya no está en el catálogo, el código solo). */
export function textoActividad(codigo: string | null | undefined, lista: ActividadEconomica[]): string {
  if (!codigo) return '—';
  const a = lista.find((x) => x.codigo === codigo);
  return a ? etiquetaActividad(a) : codigo;
}

/** Por código: las secciones (rangos) y las actividades quedan intercaladas en su lugar. */
export function ordenarActividades(lista: ActividadEconomica[]): ActividadEconomica[] {
  return [...lista].sort((a, b) => a.codigo.localeCompare(b.codigo, 'es-VE', { numeric: true }));
}

/** Revisa una actividad nueva antes de guardarla. Devuelve el error o null. */
export function validarActividadNueva(codigoRaw: string, descripcion: string, lista: ActividadEconomica[]): string | null {
  const codigo = normalizarCodigoActividad(codigoRaw);
  if (!codigo) return 'El código debe tener de 4 a 8 dígitos (p. ej. 5110, 12345678 o 3.2.09.01), o un rango como 0100-0299.';
  if (descripcion.trim().length < 3) return 'Escribe la descripción de la actividad.';
  const ya = lista.find((a) => a.codigo === codigo);
  if (ya) return `El código ${codigo} ya existe: ${ya.descripcion}.`;
  return null;
}
