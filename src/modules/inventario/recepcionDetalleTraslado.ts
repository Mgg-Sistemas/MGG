export interface MaterialTraslado {
  producto_id: string;
  nombre: string;
  sku: string;
  unidad: string;
  cantidad: number;
}

export interface ConteoTraslado {
  producto_id: string;
  cantidad_recibida: number;
  motivo: string | null;
}

export function validarConteo(item: MaterialTraslado, cantidad: string, motivo: string): ConteoTraslado | null {
  const texto = cantidad.trim().replace(',', '.');
  if (!/^\d+(?:\.\d{1,4})?$/.test(texto)) return null;
  const recibido = Number(texto);
  if (!Number.isFinite(recibido) || recibido > Number(item.cantidad)) return null;
  const causa = recibido < Number(item.cantidad) ? motivo.trim() : null;
  if (causa === '' || (causa && causa.length > 500)) return null;
  return { producto_id: item.producto_id, cantidad_recibida: recibido, motivo: causa };
}

const cantidadConUnidad = (cantidad: number, unidad: string) =>
  `${cantidad.toLocaleString('es-VE', { maximumFractionDigits: 4 })} ${unidad}`.trim();

export function lineasRecepcionTraslado(items: readonly MaterialTraslado[], resultado?: readonly Partial<ConteoTraslado>[] | null): string[] {
  return items.flatMap((item, i) => {
    const enviado = Number(item.cantidad);
    const recibido = Number(resultado?.[i]?.cantidad_recibida ?? enviado);
    const base = `${i + 1}. ${item.nombre} · *Recibido: ${cantidadConUnidad(recibido, item.unidad)}* de ${cantidadConUnidad(enviado, item.unidad)} enviados`;
    if (recibido >= enviado) return [base];
    const faltante = Math.round((enviado - recibido) * 10000) / 10000;
    const razon = resultado?.[i]?.motivo || 'NO LLEGÓ COMPLETO';
    return [base, `   ⚠️ *Faltante: ${cantidadConUnidad(faltante, item.unidad)}* · Motivo: ${razon}`];
  });
}
