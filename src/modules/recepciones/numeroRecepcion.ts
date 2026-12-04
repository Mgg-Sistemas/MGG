type Documento = { numero: number; created_at?: string | null; updated_at?: string | null };

export function numeroRecepcionActual(conciliaciones: Documento[], totales: Documento[]) {
  return [...conciliaciones, ...totales].reduce<Documento | null>((actual, d) => {
    if (d.numero <= 0) return actual;
    const fecha = d.updated_at || d.created_at || '';
    const fechaActual = actual?.updated_at || actual?.created_at || '';
    return !actual || fecha > fechaActual ? d : actual;
  }, null)?.numero ?? null;
}

export function numeroDocumentoRecepcion(actual: number | null, propios: Documento[], alternativo = 1) {
  if (actual && !propios.some((d) => d.numero === actual)) return actual;
  return Math.max(alternativo, ...propios.map((d) => d.numero + 1));
}
