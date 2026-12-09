export const CATEGORIA_SERVICIOS_TECNOLOGICOS = 'SERVICIOS TECNOLÓGICOS';
export const OPCIONES_SERVICIOS_TECNOLOGICOS = [
  'BASE DE DATOS SUPABASE',
  'SERVIDOR DIGITAL OCEANS',
  'HERRAMIENTAS DE IA',
].map((nombre) => ({ value: nombre, label: nombre }));

export function esCategoriaTecnologica(categoria: string): boolean {
  return /^SERVICIOS TECNOL[ÓO]GICOS$/i.test(categoria.trim());
}

export function esTipoTecnologico(tipo: string): boolean {
  return OPCIONES_SERVICIOS_TECNOLOGICOS.some(({ value }) => value === tipo.trim().toUpperCase());
}

export const ERROR_TIPO_TECNOLOGICO = 'Selecciona Supabase, DigitalOcean o Herramientas de IA.';

const nombres = /BASE DE DATOS SUPABASE|SERVIDOR DIGITAL OCEANS|HERRAMIENTAS DE IA|PROVEEDOR DE IA|PROVEEDOR DE SERVICIO - (?:BASE DE DATOS|SERVIDORES)/i;
const proveedores = new Set([
  '8e30e2b8-2713-38c4-cd2e-1daa199ad0f5',
  '07459637-e355-2537-a5f3-92bacf30d9d8',
  '0a4e34b1-39b2-b781-f03c-8f5e47ad2f1e',
]);

export function esServicioTecnologico(...textos: unknown[]): boolean {
  return textos.some((texto) => typeof texto === 'string' && nombres.test(texto));
}

export function validarPagoTecnologico(
  fila: { proveedor_id?: string | null; proveedor_nombre?: string | null; descripcion?: string | null; items?: readonly object[] | null },
  monedas: readonly (string | null | undefined)[],
): void {
  const aplica = proveedores.has(fila.proveedor_id ?? '') || esServicioTecnologico(fila.proveedor_nombre, fila.descripcion)
    || fila.items?.some((r) => {
      const item = r as Record<string, unknown>;
      return esServicioTecnologico(item.nombre, item.descripcion, item.servicio_tipo, item.tipo);
    });
  if (aplica && monedas.some((moneda) => moneda && !['USD', '$', 'US$', 'USDT'].includes(moneda.trim().toUpperCase()))) {
    throw new Error('Este servicio tecnológico se paga únicamente en USD o USDT.');
  }
}
