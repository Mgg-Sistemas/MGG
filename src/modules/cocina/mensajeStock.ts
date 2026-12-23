/* ============================================================
   MGG · Cocina · Mensajes de stock para WhatsApp

   Sigue exactamente el mismo formato que `mensajeComida.ts`:
   - Emojis con presentación de color por defecto (SIN selector U+FE0F).
   - Título en mayúsculas en negrita, líneas clave/valor, lista con `🔸`.
   - Pie con el nombre de la empresa (`MINERAL GROUP GUAYANA, C.A.`).
   ============================================================ */
import { num } from '@/shared/lib/format';
import type { Producto } from '@/shared/lib/types';

const EMPRESA = 'MINERAL GROUP GUAYANA, C.A.';

function fechaCaracas(ahora: Date = new Date()): string {
  const iso = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Caracas',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(ahora);
  return iso.length === 10 ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso;
}

function pie(reportadoPor?: string | null): string {
  const quien = reportadoPor?.trim();
  return `🏢 ${EMPRESA}${quien ? ` · Reportado por ${quien}` : ''}`;
}

export function esStockBajo(p: Pick<Producto, 'stock' | 'stock_min'>): boolean {
  const min = Number(p.stock_min) || 0;
  return min > 0 && (Number(p.stock) || 0) <= min * 0.2;
}

/** Reporte de WhatsApp para un solo artículo de Cocina. */
export function mensajeStockItem(
  p: Producto,
  opciones: { cocina?: string | null; reportadoPor?: string | null; ahora?: Date } | Date = {},
): string {
  const opts = opciones instanceof Date ? { ahora: opciones } : opciones;
  const stock = Number(p.stock) || 0;
  const min = Number(p.stock_min) || 0;
  const und = p.unidad ? ` ${p.unidad.trim()}` : '';
  const lineas: string[] = [
    '📦 *EXISTENCIA DE COCINA*',
    '',
  ];
  if (opts.cocina?.trim()) lineas.push(`🍽 *Cocina:* ${opts.cocina.trim()}`);
  lineas.push(`🧾 *Artículo:* ${p.nombre}`);
  if (p.sku) lineas.push(`🔢 *Código:* ${p.sku}`);
  lineas.push(`📊 *Stock actual:* ${num(stock)}${und}`);
  if (min > 0) lineas.push(`📉 *Mínimo:* ${num(min)}${und}`);
  if (stock <= 0) lineas.push('🚨 *Estado:* Sin existencia');
  else if (esStockBajo(p)) lineas.push('🚨 *Estado:* Bajo mínimo');
  lineas.push(`📅 *Fecha:* ${fechaCaracas(opts.ahora)}`);
  lineas.push('', pie(opts.reportadoPor));
  return lineas.join('\n');
}

/** Reporte de WhatsApp para todo el stock listado de Cocina. */
export function mensajeStockTotal(
  productos: Producto[],
  opciones: { titulo?: string; cocina?: string | null; reportadoPor?: string | null; ahora?: Date } = {},
): string {
  const titulo = (opciones.titulo?.trim() || 'STOCK ACTUAL DE COCINA').toUpperCase();
  const fecha = fechaCaracas(opciones.ahora);
  const cocina = opciones.cocina?.trim();
  if (!productos.length) {
    const vacio = [`📦 *${titulo}*`, ''];
    if (cocina) vacio.push(`🍽 *Cocina:* ${cocina}`);
    vacio.push(`📅 *Fecha:* ${fecha}`, 'Sin artículos para mostrar.', '', pie(opciones.reportadoPor));
    return vacio.join('\n');
  }

  const bajos = productos.filter((p) => (Number(p.stock) || 0) <= 0 || esStockBajo(p)).length;
  const lineas: string[] = [
    `📦 *${titulo}*`,
    '',
  ];
  if (cocina) lineas.push(`🍽 *Cocina:* ${cocina}`);
  lineas.push(
    `📅 *Fecha:* ${fecha}`,
    `📊 *Artículos:* ${num(productos.length)}${bajos > 0 ? ` · ${num(bajos)} en nivel crítico` : ''}`,
    '',
    '🥘 *Existencias:*',
  );

  for (const p of productos) {
    const stock = Number(p.stock) || 0;
    const und = p.unidad ? ` ${p.unidad.trim()}` : '';
    const estado = stock <= 0 ? ' · Sin existencia' : esStockBajo(p) ? ' · Bajo mínimo' : '';
    lineas.push(`🔸 ${num(stock)}${und} · ${p.nombre}${estado}`);
  }

  lineas.push('', pie(opciones.reportadoPor));
  return lineas.join('\n');
}

/** Reporte de WhatsApp cuando el stock real no coincide con el sistema. */
export function mensajeStockDiferencia(
  p: Producto,
  opciones: { cocina?: string | null; cantidadReal?: number | null; nota?: string | null; reportadoPor?: string | null; ahora?: Date } = {},
): string {
  const stock = Number(p.stock) || 0;
  const und = p.unidad ? ` ${p.unidad.trim()}` : '';
  const real = opciones.cantidadReal != null && !Number.isNaN(Number(opciones.cantidadReal))
    ? Number(opciones.cantidadReal)
    : null;
  const lineas: string[] = [
    '🚨 *DIFERENCIA DE STOCK EN COCINA*',
    '',
  ];
  if (opciones.cocina?.trim()) lineas.push(`🍽 *Cocina:* ${opciones.cocina.trim()}`);
  lineas.push(`🧾 *Artículo:* ${p.nombre}`);
  if (p.sku) lineas.push(`🔢 *Código:* ${p.sku}`);
  lineas.push(`📊 *Stock en sistema:* ${num(stock)}${und}`);
  lineas.push(real != null ? `🔎 *Existencia real:* ${num(real)}${und}` : '🔎 *Existencia real:* No coincide con el sistema');
  lineas.push(`📅 *Fecha:* ${fechaCaracas(opciones.ahora)}`);
  if (opciones.nota?.trim()) lineas.push('', `📝 *Observación:* ${opciones.nota.trim()}`);
  lineas.push('', pie(opciones.reportadoPor));
  return lineas.join('\n');
}
