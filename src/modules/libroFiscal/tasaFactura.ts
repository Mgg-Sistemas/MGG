import { getTasaUsdDeFecha } from '@/modules/tesoreria/tasas.repository';
import { fechaTasaBcv } from './retencionesCalculo';
import { fechaCorta } from './parametrosR1';

/** Sin fecha de factura ofrece la de hoy; una fecha elegida siempre consulta su propia tasa. */
export async function consultarTasaFactura(fechaFactura: string, hoy: string): Promise<{ tasa: number | null; nota: string }> {
  const inicial = !fechaFactura;
  const fecha = inicial ? hoy : fechaTasaBcv(fechaFactura);
  if (!fecha) return { tasa: null, nota: 'Indica una fecha válida para consultar la tasa BCV.' };
  const valor = await getTasaUsdDeFecha(fecha);
  const tasa = valor != null && Number.isFinite(valor) && valor > 0 ? valor : null;
  const cuando = fechaCorta(fecha) + (!inicial && fecha !== fechaFactura ? ', el lunes siguiente' : '');
  if (tasa == null) return { tasa: null, nota: `No hay tasa BCV disponible del ${cuando}. Puedes escribirla manualmente.` };
  return {
    tasa,
    nota: inicial
      ? `Tasa BCV de hoy (${cuando}), como valor inicial. Al indicar la fecha de factura se consulta la correspondiente.`
      : `Tasa BCV del ${cuando}, por la fecha de la factura.`,
  };
}
