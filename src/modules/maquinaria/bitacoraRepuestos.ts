/* ============================================================
   Software Product Line (GT + MGG) · Maquinaria · Bitácora
   Múltiples repuestos con cantidades variables en una misma factura.

   Para mantenimientos de cambio de aceite (y similares) el registro
   conserva su formato simple. Cuando el tipo es «Repuestos» o
   «Cambio de pieza», permite cargar varios repuestos con su cantidad,
   unidad y precio unitario (opcional) bajo la misma factura y pago.

   Persistencia compatible sin exigir migración previa:
   - Lee `repuestos_items` (columna jsonb si existe) y también decodifica
     el marcador compacto `[REPUESTOS_FACTURA:...]` en `observacion`.
   - Al guardar, limpia cualquier marcador viejo de `observacion` y
     adjunta el nuevo solo si hay ítems, dejando `observacion` limpia
     al leerse en pantalla y reportes.
   ============================================================ */

export interface RepuestoBitacoraItem {
  descripcion: string;
  cantidad: number;
  unidad: string;
  precio_unitario: number | null;
  subtotal: number | null;
  marca?: string | null;
}

export const UNIDADES_REPUESTO_BITACORA = [
  'UND', 'JGO', 'PAR', 'KIT', 'LT', 'GL', 'KG', 'MT', 'CAJA', 'PZA',
] as const;

export const TIPOS_CON_REPUESTOS_FACTURA = new Set(['repuestos', 'cambio_pieza']);

export interface ManoObraBitacora {
  costo: number | null;
  moneda?: string | null;
  descripcion?: string | null;
}

export const MARCA_REPUESTOS_OBS = '[REPUESTOS_FACTURA:';
export const MARCA_MANO_OBRA_OBS = '[MANO_OBRA:';

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Indica si el tipo de mantenimiento corresponde a repuestos (múltiples ítems en misma factura). */
export function esTipoRepuestosBitacora(tipo?: string | null, tipos?: string[] | null): boolean {
  if (tipo && TIPOS_CON_REPUESTOS_FACTURA.has(tipo)) return true;
  if (Array.isArray(tipos)) return tipos.some((t) => TIPOS_CON_REPUESTOS_FACTURA.has(t));
  return false;
}

/** Limpia y normaliza la lista de repuestos de la factura, calculando subtotales. */
export function normalizarRepuestosBitacora(
  items: readonly Partial<RepuestoBitacoraItem>[] | null | undefined,
): RepuestoBitacoraItem[] {
  if (!Array.isArray(items)) return [];
  const out: RepuestoBitacoraItem[] = [];
  for (const raw of items) {
    const descripcion = String(raw?.descripcion ?? '').trim();
    if (!descripcion) continue;
    const cantRaw = Number(raw?.cantidad);
    const cantidad = Number.isFinite(cantRaw) && cantRaw > 0 ? round2(cantRaw) : 1;
    const unidad = String(raw?.unidad ?? '').trim().toUpperCase() || 'UND';
    const puRaw = raw?.precio_unitario == null || raw?.precio_unitario === ('' as unknown)
      ? null
      : Number(raw.precio_unitario);
    const precio_unitario = puRaw != null && Number.isFinite(puRaw) && puRaw >= 0 ? round2(puRaw) : null;
    const subRaw = raw?.subtotal == null || raw?.subtotal === ('' as unknown) ? null : Number(raw.subtotal);
    const subtotal = precio_unitario != null
      ? round2(cantidad * precio_unitario)
      : (subRaw != null && Number.isFinite(subRaw) && subRaw >= 0 ? round2(subRaw) : null);
    const marca = String(raw?.marca ?? '').trim() || null;
    out.push({
      descripcion,
      cantidad,
      unidad,
      precio_unitario,
      subtotal,
      ...(marca ? { marca } : {}),
    });
  }
  return out;
}

/** Total calculado de los repuestos de la factura (null si ningún ítem tiene precio/subtotal). */
export function totalRepuestosBitacora(items: readonly RepuestoBitacoraItem[]): number | null {
  let suma = 0;
  let conPrecio = false;
  for (const it of items) {
    const val = it.subtotal ?? (it.precio_unitario != null ? round2(it.cantidad * it.precio_unitario) : null);
    if (val != null && Number.isFinite(val)) {
      suma += val;
      conPrecio = true;
    }
  }
  return conPrecio ? round2(suma) : null;
}

/** Resumen legible en una línea para la tabla de bitácora y consumibles. */
export function resumenTextoRepuestosBitacora(items: readonly RepuestoBitacoraItem[]): string {
  return items
    .map((it) => {
      const cant = Number.isInteger(it.cantidad)
        ? String(it.cantidad)
        : it.cantidad.toLocaleString('es-VE', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
      return `${cant} ${it.unidad} ${it.descripcion}${it.marca ? ` (${it.marca})` : ''}`;
    })
    .join(' · ');
}

/** Extrae el bloque `[REPUESTOS_FACTURA:...]` de `observacion` sin perder el texto libre del usuario. */
export function extraerRepuestosDeObservacion(
  observacion?: string | null,
  colItems?: unknown,
): { observacionLimpia: string | null; items: RepuestoBitacoraItem[] } {
  let obs = observacion ?? null;
  let items = normalizarRepuestosBitacora(Array.isArray(colItems) ? (colItems as Partial<RepuestoBitacoraItem>[]) : null);

  if (obs && obs.includes(MARCA_REPUESTOS_OBS)) {
    const idx = obs.indexOf(MARCA_REPUESTOS_OBS);
    // El payload es un arreglo JSON `[...]`: ubicamos el cierre del marcador `]]` o el último `]` tras el JSON.
    const inicioJson = idx + MARCA_REPUESTOS_OBS.length;
    let finMarcador = -1;
    let profundidad = 0;
    let enCadena = false;
    let escapado = false;
    for (let i = inicioJson; i < obs.length; i++) {
      const ch = obs[i];
      if (enCadena) {
        if (escapado) escapado = false;
        else if (ch === '\\') escapado = true;
        else if (ch === '"') enCadena = false;
        continue;
      }
      if (ch === '"') { enCadena = true; continue; }
      if (ch === '[') profundidad++;
      else if (ch === ']') {
        if (profundidad === 0) {
          finMarcador = i;
          break;
        }
        profundidad--;
      }
    }
    if (finMarcador > inicioJson) {
      const raw = obs.slice(inicioJson, finMarcador);
      try {
        const parsed = JSON.parse(raw);
        if (!items.length && Array.isArray(parsed)) {
          items = normalizarRepuestosBitacora(parsed as Partial<RepuestoBitacoraItem>[]);
        }
      } catch { /* ignorar marcador malformado */ }
      obs = (obs.slice(0, idx) + obs.slice(finMarcador + 1)).trim() || null;
    }
  }

  return { observacionLimpia: obs, items };
}

/** Adjunta los repuestos serializados a `observacion` de forma reversible e idempotente. */
export function adjuntarRepuestosAObservacion(
  observacion: string | null | undefined,
  items: readonly RepuestoBitacoraItem[],
): string | null {
  const { observacionLimpia } = extraerRepuestosDeObservacion(observacion, null);
  const limpios = normalizarRepuestosBitacora(items);
  if (!limpios.length) return observacionLimpia;
  const bloque = `${MARCA_REPUESTOS_OBS}${JSON.stringify(limpios)}]`;
  return observacionLimpia ? `${observacionLimpia}\n${bloque}` : bloque;
}

/** Extrae el bloque `[MANO_OBRA:{...}]` de `observacion`/`notas` sin alterar el texto libre. */
export function extraerManoObraDeTexto(
  texto?: string | null,
  colCosto?: unknown,
  colDesc?: string | null,
): { textoLimpio: string | null; manoObra: ManoObraBitacora | null } {
  let txt = texto ?? null;
  const costoCol = colCosto == null || colCosto === '' ? null : Number(colCosto);
  let manoObra: ManoObraBitacora | null =
    costoCol != null && Number.isFinite(costoCol) && costoCol >= 0
      ? { costo: round2(costoCol), descripcion: String(colDesc ?? '').trim() || null }
      : null;

  if (txt && txt.includes(MARCA_MANO_OBRA_OBS)) {
    const idx = txt.indexOf(MARCA_MANO_OBRA_OBS);
    const inicioJson = idx + MARCA_MANO_OBRA_OBS.length;
    let finMarcador = -1;
    let profundidad = 0;
    let enCadena = false;
    let escapado = false;
    for (let i = inicioJson; i < txt.length; i++) {
      const ch = txt[i];
      if (enCadena) {
        if (escapado) escapado = false;
        else if (ch === '\\') escapado = true;
        else if (ch === '"') enCadena = false;
        continue;
      }
      if (ch === '"') { enCadena = true; continue; }
      if (ch === '{' || ch === '[') profundidad++;
      else if (ch === '}') profundidad = Math.max(0, profundidad - 1);
      else if (ch === ']') {
        if (profundidad === 0) {
          finMarcador = i;
          break;
        }
        profundidad--;
      }
    }
    if (finMarcador > inicioJson) {
      const raw = txt.slice(inicioJson, finMarcador);
      try {
        const parsed = JSON.parse(raw) as Partial<ManoObraBitacora>;
        const c = parsed?.costo == null ? null : Number(parsed.costo);
        const desc = String(parsed?.descripcion ?? '').trim() || null;
        if (!manoObra && ((c != null && Number.isFinite(c) && c >= 0) || desc)) {
          manoObra = {
            costo: c != null && Number.isFinite(c) && c >= 0 ? round2(c) : null,
            moneda: parsed?.moneda ? String(parsed.moneda).trim() : null,
            descripcion: desc,
          };
        }
      } catch { /* ignorar marcador malformado */ }
      txt = (txt.slice(0, idx) + txt.slice(finMarcador + 1)).trim() || null;
    }
  }

  return { textoLimpio: txt, manoObra };
}

/** Adjunta el costo/detalle de mano de obra al texto de forma reversible e idempotente. */
export function adjuntarManoObraATexto(
  texto: string | null | undefined,
  manoObra: ManoObraBitacora | null | undefined,
): string | null {
  const { textoLimpio } = extraerManoObraDeTexto(texto, null, null);
  const c = manoObra?.costo == null ? null : Number(manoObra.costo);
  const costoVal = c != null && Number.isFinite(c) && c > 0 ? round2(c) : null;
  const desc = String(manoObra?.descripcion ?? '').trim() || null;
  if (costoVal == null && !desc) return textoLimpio;
  const payload: ManoObraBitacora = {
    costo: costoVal,
    ...(manoObra?.moneda ? { moneda: manoObra.moneda } : {}),
    ...(desc ? { descripcion: desc } : {}),
  };
  const bloque = `${MARCA_MANO_OBRA_OBS}${JSON.stringify(payload)}]`;
  return textoLimpio ? `${textoLimpio}\n${bloque}` : bloque;
}

const MARCA_DOCS_HIST = '[[DOCS_HIST:';

export type TipoDocumentoHistorico = 'factura' | 'comprobante' | 'solicitud' | 'otro';

export interface DocumentoHistorico {
  tipo: TipoDocumentoHistorico;
  bucket: string;
  path: string;
  nombre: string;
}

/** Extrae documentos adjuntos adicionales (`[[DOCS_HIST:...]]`) del texto de notas. */
export function extraerDocumentosDeTexto(
  texto: string | null | undefined,
): { textoLimpio: string | null; documentos: DocumentoHistorico[] } {
  let txt = String(texto ?? '').trim() || null;
  const documentos: DocumentoHistorico[] = [];
  if (txt) {
    while (txt) {
      const idx = txt.indexOf(MARCA_DOCS_HIST);
      if (idx < 0) break;
      const fin = txt.indexOf(']]', idx + MARCA_DOCS_HIST.length);
      if (fin < 0) break;
      const jsonStr = txt.slice(idx + MARCA_DOCS_HIST.length, fin);
      try {
        const parsed = JSON.parse(jsonStr) as Array<Partial<DocumentoHistorico>>;
        if (Array.isArray(parsed)) {
          for (const d of parsed) {
            const p = String(d?.path ?? '').trim();
            if (!p || documentos.some((x) => x.path === p)) continue;
            const tipoRaw = String(d?.tipo ?? 'factura').trim();
            const tipo: TipoDocumentoHistorico =
              tipoRaw === 'comprobante' || tipoRaw === 'solicitud' || tipoRaw === 'otro' ? tipoRaw : 'factura';
            documentos.push({
              tipo,
              bucket: String(d?.bucket ?? '').trim() || 'maquinaria-bitacora-facturas',
              path: p,
              nombre: String(d?.nombre ?? '').trim() || p.split('/').pop() || 'Documento',
            });
          }
        }
      } catch { /* ignorar marcador malformado */ }
      txt = (txt.slice(0, idx) + txt.slice(fin + 2)).trim() || null;
    }
  }
  return { textoLimpio: txt, documentos };
}

/** Adjunta documentos adicionales al texto de notas de forma reversible e idempotente. */
export function adjuntarDocumentosATexto(
  texto: string | null | undefined,
  documentos: DocumentoHistorico[] | null | undefined,
): string | null {
  const { textoLimpio } = extraerDocumentosDeTexto(texto);
  const limpios = (documentos ?? []).filter((d) => String(d?.path ?? '').trim().length > 0);
  if (!limpios.length) return textoLimpio;
  const bloque = `${MARCA_DOCS_HIST}${JSON.stringify(limpios)}]]`;
  return textoLimpio ? `${textoLimpio}\n${bloque}` : bloque;
}
