import { lineasBinanceWhatsapp, pagoSoloDivisaOBinance } from '@/shared/lib/binanceWhatsapp';
import { lineasAnticipoWhatsapp } from './formatoAnticipo';
/* ============================================================
   MGG · Compras · Mensaje de WhatsApp de una orden para pagar
   Antes era un .txt que se bajaba y se pegaba a mano; desde el 20-10-2026
   sale directo por WhatsApp, como los movimientos de Combustible (el botón
   «💬 WhatsApp para pagar» del detalle). Formato corto: los `*` de los
   rótulos son las negritas de WhatsApp. Lleva lo justo para emitir
   el pago —qué orden, a quién, por qué, cuánto y cómo— sin el
   listado de renglones: quien paga no lo necesita.

   ⚠ TODOS los emojis son de COLOR POR SÍ MISMOS, sin el selector U+FE0F:
   WhatsApp normaliza el texto del enlace y se lleva ese selector puesto, y
   del otro lado llega un cuadrito (ver combustible/mensajeMovimiento.ts).
   Por eso la nota lleva 📌 y no 🗒️. La prueba lo verifica.
   Solo por botón: nunca se envía solo.
   ============================================================ */
import type { OfertaProveedor, Orden, PagoMetodo } from '@/shared/lib/types';
import { labelMetodoPago } from './pedidos.repository';
import { BANCOS_VE } from '@/shared/lib/bancos';
import { dateTime } from '@/shared/lib/format';
import { retencionesDe, totalRetenciones } from './retencionesOc';
import { labelCondicionPago } from './ofertas.repository';
import { OPCIONES_ENTREGA } from './entregaModalidad';
import { resolverInfoCredito } from './creditoVencimiento';
import { resumenTasaGuardada, type MetadataTasaCotizacion } from './tasaCotizacion';

const etiquetaEntregaTxt = (m: string) => OPCIONES_ENTREGA.find((x) => x.value === m)?.label ?? m;
// El enlace y el «compartir» son los MISMOS de Combustible/Alimentación: una sola implementación
// del «no wa.me» y de la hoja de compartir del teléfono.
export { enlaceWhatsapp, puedeCompartir, compartirMovimiento } from '@/modules/combustible/mensajeMovimiento';

/** `$79,00` · `Bs 4.500,00`. El símbolo va pegado; «Bs» necesita el espacio. */
export function montoTxt(n: number | null | undefined, moneda = '$'): string {
  const m = (moneda || '$').trim();
  const v = (Number(n) || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return m === '$' ? `$${v}` : `${m} ${v}`;
}

/** `Banco de Venezuela (0102)`: el nombre adelante, que es lo que se busca en la app del banco. */
export function bancoTxt(codigo: string | null | undefined): string {
  const c = (codigo ?? '').trim();
  if (!c) return '';
  const b = BANCOS_VE.find((x) => x.codigo === c);
  return b ? `${b.nombre} (${b.codigo})` : c;
}

/** El porqué de la compra: motivo y finalidad son campos distintos de la OP y
 *  no siempre están los dos; si dicen lo mismo no se repite. Todo en un renglón. */
export function detalleTxt(orden: Pick<Orden, 'motivo' | 'finalidad'>): string {
  const motivo = (orden.motivo ?? '').trim();
  const finalidad = (orden.finalidad ?? '').trim();
  return [motivo, finalidad === motivo ? '' : finalidad]
    .filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
}

/**
 * Cédula o RIF con su letra (04-11-2026, pedido de la administradora): «CI: V-12345678»
 * y «RIF: J-50046044-9». Si se guardó con letra, manda esa letra; si solo son números,
 * hasta 8 dígitos es una cédula (V) y 9 dígitos un RIF de empresa (J).
 */
export function ciRifTxt(v: string | null | undefined): { etiqueta: 'CI' | 'RIF' | 'Pasaporte' | 'CI/RIF'; valor: string } | null {
  const t = String(v ?? '').toUpperCase().replace(/[\s.]/g, '');
  if (!t) return null;
  const m = /^([VEJGPC])?-?(\d+)-?(\d)?$/.exec(t);
  if (!m) return { etiqueta: 'CI/RIF', valor: String(v).trim() };
  const digitos = m[2] + (m[3] ?? '');
  const letra = m[1] ?? (digitos.length <= 8 ? 'V' : 'J');
  if (digitos.length === 9) return { etiqueta: 'RIF', valor: `${letra}-${digitos.slice(0, 8)}-${digitos.slice(8)}` };
  if (letra === 'V' || letra === 'E') return { etiqueta: 'CI', valor: `${letra}-${digitos}` };
  if (letra === 'P') return { etiqueta: 'Pasaporte', valor: `P-${digitos}` };
  return { etiqueta: 'RIF', valor: `${letra}-${digitos}` };
}

/** Los datos del beneficiario, uno por renglón, en negrita: el archivo se lee para TIPEAR el pago. */
function datosPago(metodo: string, d: Record<string, string> = {}): string[] {
  const out: string[] = [];
  const add = (k: string, v?: string | null) => { if (v && String(v).trim()) out.push(`* *${k}: ${String(v).trim()}*`); };
  const addCi = (v?: string | null) => { const c = ciRifTxt(v); if (c) out.push(`* *${c.etiqueta}: ${c.valor}*`); };
  if (metodo === 'pago_movil') {
    add('Banco', bancoTxt(d.banco)); addCi(d.ci_rif); add('Tlf', d.telefono);
  } else if (metodo === 'transferencia') {
    add('Titular', d.nombre); addCi(d.ci); add('Banco', bancoTxt(d.banco)); add('Cuenta', d.cuenta);
  } else if (metodo === 'zelle') {
    add('Titular', d.nombre); add('Correo', d.email);
  } else if (metodo === 'binance_usdt') {
    return lineasBinanceWhatsapp(d);
  }
  return out;
}

function bloquePago(
  patas: PagoMetodo[] | null | undefined,
  total: number,
  monedaOrden: string,
  tasaBs?: number | null,
  etiquetaTasa?: string,
): string[] {
  const list = patas ?? [];
  if (!list.length) return ['💳 *Pago:* (todavía sin método de pago indicado)'];
  const out: string[] = [];
  list.forEach((m) => {
    const moneda = (m.moneda || '$').trim();
    const importeNum = Number(m.monto) || 0;
    // El monto de la pata se muestra solo cuando aporta algo. No se muestra si:
    //  · está en CERO, porque el monto lo define Tesorería recién al pagar y un
    //    «Bs 0,00» en el papel se lee como si el pago fuera por nada;
    //  · o si es la única pata y repite el total, que ya se leyó arriba.
    const repiteElTotal = list.length === 1 && moneda === monedaOrden && importeNum === (Number(total) || 0);
    const importe = importeNum === 0 || repiteElTotal ? '' : ` ${montoTxt(m.monto, moneda)}`;
    const tasa = Number(tasaBs);
    const etq = etiquetaTasa || 'tasa BCV';
    const equivalente = importe && list.length > 1 && moneda === 'Bs' && monedaOrden !== 'Bs'
      && Number.isFinite(tasa) && tasa > 0
      ? ` (${montoTxt(importeNum / tasa, 'USD')} a ${etq} ${tasaTxt(tasa)})`
      : '';
    out.push(`💳 *${m.metodo === 'binance_usdt' ? 'Binance (USDT)' : labelMetodoPago(m.metodo)}:*${importe}${equivalente}`);
    out.push(...datosPago(m.metodo, (m.datos ?? {}) as Record<string, string>));
  });
  return out;
}

/**
 * Lo que resta pagar de una orden a crédito: total menos abonos, nunca negativo
 * (un abono de más es un tema de Tesorería, no algo que este papel deba mostrar
 * como un número en rojo).
 */
export function saldoPendiente(orden: Pick<Orden, 'total' | 'abonado_total'>): number {
  const resto = (Number(orden.total) || 0) - (Number(orden.abonado_total) || 0);
  return resto > 0 ? Math.round(resto * 100) / 100 : 0;
}

/**
 * Determina si la orden corresponde a una cuenta a crédito (abonos abiertos).
 * En estas órdenes no se muestra método de pago: se pagan mediante abonos en Tesorería.
 */
export function esCuentaCredito(orden: Partial<Pick<Orden, 'condiciones_pago' | 'estado' | 'abonado_total'>>): boolean {
  const cond = String(orden.condiciones_pago ?? '').toLowerCase().trim();
  const esCreditoCond = cond === 'credito' || cond === 'crédito' || cond.includes('credito') || cond.includes('crédito');
  return esCreditoCond
    || orden.estado === 'cuenta_abierta'
    || (Number(orden.abonado_total) || 0) > 0;
}

/**
 * Las personas de la orden, ya con su nombre (la página los saca del mapa de usuarios).
 * Quien paga —y quien aprueba— quiere saber a quién preguntarle: quién pidió, quién la
 * autorizó (el Gerente General o la Jefa de Administración) y qué analista de compras la llevó.
 * Lo que falte no sale: no se escribe un «—» donde no hay nadie.
 */
export interface PersonasOrden {
  solicita?: string | null;
  autorizo?: string | null;
  analista?: string | null;
}

/** Los renglones de las personas, en el orden de lectura: quién pide, quién lo lleva, quién autorizó. */
function lineasPersonas(p: PersonasOrden | undefined): string[] {
  const limpio = (v: string | null | undefined) => (v ?? '').trim();
  const L: string[] = [];
  if (limpio(p?.solicita)) L.push(`🙋 *Solicita:* ${limpio(p?.solicita)}`);
  if (limpio(p?.analista)) L.push(`🛒 *Analista de compras:* ${limpio(p?.analista)}`);
  if (limpio(p?.autorizo)) L.push(`👔 *Autorizó:* ${limpio(p?.autorizo)}`);
  return L;
}

/** El tipo de requerimiento (29-10-2026): urgente o normal, para que quien paga priorice. */
export function lineaRequerimiento(orden: Pick<Orden, 'urgente'>): string {
  return orden.urgente ? '🚨 *Requerimiento:* URGENTE' : '🟢 *Requerimiento:* Normal';
}

/** La tasa como se lee en Venezuela: 36,50 · 36,5012 (hasta 4 decimales). */
function tasaTxt(t: number): string {
  return t.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
}

/**
 * Resuelve la tasa efectiva y su etiqueta para el mensaje de pago / aprobación / PDF:
 * 1) `tasa_oc` explícita en la oferta aceptada u orden.
 * 2) Tasa de cotización guardada en la oferta aceptada (ej. USDT / Binance o Acordada).
 * 3) Tasa BCV del día (`tasaUsdBcv`).
 */
export function resolverTasaOrdenPago(
  orden: Orden,
  ofertas?: OfertaProveedor[],
  tasaUsdBcv?: number | null,
): { tasa: number | null; etiqueta: boolean | string } {
  const aceptada = ofertas?.find((of) => of.estado === 'aceptada');
  const fichaAceptada = (aceptada as unknown as { ficha?: { tasa_oc?: number | null; tasa_cotizacion?: MetadataTasaCotizacion | null } } | undefined)?.ficha;
  const ofertaDetalle = orden.oferta_detalle as unknown as { tasa_oc?: number | null; tasa_cotizacion?: MetadataTasaCotizacion | null } | undefined;
  const tasaOc = Number(fichaAceptada?.tasa_oc ?? ofertaDetalle?.tasa_oc);
  if (Number.isFinite(tasaOc) && tasaOc > 0) {
    return { tasa: tasaOc, etiqueta: true };
  }
  const resumen = aceptada
    ? resumenTasaGuardada({
        metadata: fichaAceptada?.tasa_cotizacion ?? null,
        monedaLegado: (aceptada as unknown as { moneda_cotizacion?: string | null }).moneda_cotizacion,
        tasaUsdBcv: (aceptada as unknown as { tasa_usd_bcv?: number | null }).tasa_usd_bcv ?? tasaUsdBcv ?? null,
        tasaEurBcv: (aceptada as unknown as { tasa_eur_bcv?: number | null }).tasa_eur_bcv ?? null,
      })
    : ofertaDetalle?.tasa_cotizacion
      ? resumenTasaGuardada({
          metadata: ofertaDetalle.tasa_cotizacion,
          tasaUsdBcv: tasaUsdBcv ?? null,
        })
      : null;
  if (resumen && resumen.tasaAplicada > 0 && resumen.tipo !== 'usd_bcv') {
    const etiqueta = resumen.tipo === 'usdt'
      ? 'tasa USDT'
      : resumen.tipo === 'acordada'
        ? 'tasa Acordada'
        : 'tasa EUR BCV';
    return { tasa: resumen.tasaAplicada, etiqueta };
  }
  return { tasa: tasaUsdBcv ?? null, etiqueta: false };
}

/**
 * Lo que se paga, en bolívares a la tasa del día (29-10-2026): «Bs 2.883,50 (tasa 36,50)».
 * Solo en órdenes en dólares y con tasa válida; en una cuenta abierta se convierte el SALDO.
 */
export function lineaMontoBs(orden: Orden, tasaBs?: number | null, esTasaOc: boolean | string = false): string | null {
  const mon = (orden.moneda ?? 'USD').toUpperCase() === 'BS' ? 'Bs' : '$';
  const t = Number(tasaBs) || 0;
  if (mon !== '$' || t <= 0) return null;
  const abonado = Number(orden.abonado_total) || 0;
  let usd = Number(orden.total) || 0;
  if (abonado > 0) {
    usd = saldoPendiente(orden);
  } else if (orden.retencion_momento === 'antes') {
    const rets = retencionesDe(orden);
    usd = Math.max(0, usd - (Number(orden.descuento_pago) || 0) - totalRetenciones(rets));
  }
  const etiqueta = typeof esTasaOc === 'string' && esTasaOc
    ? esTasaOc
    : esTasaOc ? 'tasa' : 'tasa';
  return `💱 *En Bs:* ${montoTxt(usd * t, 'Bs')} (${etiqueta} ${tasaTxt(t)})`;
}

/**
 * Línea de vigencia / vencimiento de crédito en negrita para el mensaje de WhatsApp.
 * Ejemplo: `📅 *Vigencia del crédito:* *25 nov. 2026* (*Vence en 3 días*) · Plazo: *15 días*`
 */
export function lineaVigenciaCredito(orden: Orden): string | null {
  const info = resolverInfoCredito(orden);
  if (!info.esCredito && !info.fechaVencimiento && !info.dias) return null;
  if (info.fechaVencimientoFmt) {
    let estado = '';
    if (info.diasRestantes !== null) {
      if (info.diasRestantes < 0) {
        const abs = Math.abs(info.diasRestantes);
        estado = ` (*Vencido hace ${abs} ${abs === 1 ? 'día' : 'días'}*)`;
      } else if (info.diasRestantes === 0) {
        estado = ' (*Vence HOY*)';
      } else if (info.diasRestantes <= 2) {
        estado = ` (*Vence en ${info.diasRestantes} ${info.diasRestantes === 1 ? 'día' : 'días'}*)`;
      } else {
        estado = ` (faltan ${info.diasRestantes} días)`;
      }
    }
    const plazo = info.dias ? ` · Plazo: *${info.dias} días*` : '';
    return `📅 *Vigencia del crédito:* *${info.fechaVencimientoFmt}*${estado}${plazo}`;
  }
  if (info.dias) {
    return `📅 *Vigencia del crédito:* *${info.dias} días*`;
  }
  return null;
}

export type VersionWhatsappPago = 'larga' | 'corta';

/** El texto completo (o corto). Se exporta aparte para poder probarlo sin tocar el navegador. */
export function textoOrdenPago(
  orden: Orden, proveedorNombre: string, personas?: PersonasOrden,
  opts?: { tasaBs?: number | null; cotizaciones?: CotizacionMensaje[]; ofertas?: OfertaProveedor[]; version?: VersionWhatsappPago; solicitudCodigo?: string | null; islrFiscalBs?: number },
): string {
  const version: VersionWhatsappPago = opts?.version ?? 'larga';
  const esCorta = version === 'corta';
  const soloDivisa = pagoSoloDivisaOBinance(orden.metodo_pago);
  const mon = (orden.moneda ?? 'USD').toUpperCase() === 'BS' ? 'Bs' : '$';
  const detalle = detalleTxt(orden);
  const nota = (orden.notas ?? '').trim();
  const ordenCodigo = String(orden.oc_codigo ?? orden.codigo ?? '—').trim();
  const solCodigo = String(opts?.solicitudCodigo ?? orden.codigo ?? '').trim();

  const L: string[] = [];
  if (esCorta) {
    L.push(esCuentaCredito(orden) ? '🧾 *COMPRA A CRÉDITO*' : '💸 *ORDEN PARA PAGAR*', '');
  }
  // Indicar SP/SS con su respectiva OC/CS cuando ambos códigos están presentes y difieren.
  if (solCodigo && orden.oc_codigo && solCodigo !== ordenCodigo) {
    L.push(`📄 *Solicitud:* ${solCodigo}`);
  }
  L.push(`🔹 *ORDEN:* ${ordenCodigo}`);
  if (esCorta) {
    const sol = (personas?.solicita ?? '').trim();
    const aut = (personas?.autorizo ?? '').trim();
    if (sol) L.push(`👤 *Solicitado por:* ${sol}`);
    if (aut) L.push(`✅ *Autorizado por:* ${aut}`);
  }
  L.push(lineaRequerimiento(orden));
  if (!esCorta) L.push(`🏭 *Proveedor:* ${proveedorNombre || '—'}`);
  if (detalle && (!esCorta || !nota)) L.push(`📝 *Detalle:* ${detalle}`);
  if (nota) L.push(`📌 *Nota:* ${nota.replace(/\s*\r?\n\s*/g, ' ')}`);
  if (!esCorta) {
    L.push(...lineasPersonas(personas));
    // Cuándo la aprobó el Gerente (03-11-2026, solo en versión larga).
    if (orden.oc_aprobada_en) L.push(`📅 *Fecha de aprobación:* ${dateTime(orden.oc_aprobada_en)}`);
  }
  const vigencia = lineaVigenciaCredito(orden);
  if (vigencia) L.push(vigencia);
  const tasaResuelta = resolverTasaOrdenPago(orden, opts?.ofertas, opts?.tasaBs);
  const tNum = Number(tasaResuelta.tasa) || 0;
  const etiquetaCot = typeof tasaResuelta.etiqueta === 'string' && tasaResuelta.etiqueta
    ? tasaResuelta.etiqueta.replace(/^tasa\s+/i, 'Tasa ')
    : tasaResuelta.etiqueta === true
      ? 'Tasa'
      : 'Tasa BCV';
  const etiquetaBsInline = typeof tasaResuelta.etiqueta === 'string' && tasaResuelta.etiqueta
    ? tasaResuelta.etiqueta
    : tasaResuelta.etiqueta === true
      ? 'tasa'
      : 'tasa BCV';
  // Las cotizaciones y cuál escogió el analista (solo en versión larga).
  if (!esCorta) L.push(...lineasCotizaciones(opts?.cotizaciones ?? [], orden.moneda, tasaResuelta.tasa, etiquetaCot, soloDivisa));
  else L.push('');

  const conBs = (valUsd: number) => {
    if (!soloDivisa && tNum > 0 && mon !== 'Bs') {
      return ` · ${montoTxt((Number(valUsd) || 0) * tNum, 'Bs')}`;
    }
    return '';
  };

  L.push(`💵 *Total:* ${montoTxt(orden.total, mon)}`);
  // En una cuenta abierta lo que se va a pagar hoy NO es el total: es el saldo.
  // Mandar solo el total invita a pagar de más, así que el abonado y lo que
  // resta van en su propio renglón. En una orden sin abonos no aparecen.
  const abonado = Number(orden.abonado_total) || 0;
  if (abonado > 0) {
    L.push(`✅ *Abonado:* ${montoTxt(abonado, mon)}${conBs(abonado)}`);
    L.push(`🔺 *Saldo pendiente:* ${montoTxt(saldoPendiente(orden), mon)}${conBs(saldoPendiente(orden))}`);
  }
  // Retenciones por tipo (03-11-2026): cada descuento y lo que queda.
  // 13-11-2026: se indican en $ y Bs si hay tasa, e incluyen todos los impuestos retenidos.
  const rets = retencionesDe(orden);
  if (rets.length) {
    for (const r of rets) {
      const fiscalBs = r.tipo === 'ISLR' ? opts?.islrFiscalBs : undefined;
      const porcentaje = fiscalBs != null ? ' (' + r.valor.toLocaleString('es-VE') + '%)' : '';
      const bsFiscal = fiscalBs != null && !soloDivisa && mon !== 'Bs' ? ' · ' + montoTxt(fiscalBs, 'Bs') : conBs(r.monto);
      L.push(`🧾 *Retención ${r.tipo}${porcentaje}:* −${montoTxt(r.monto, mon)}${bsFiscal}`);
    }
    const neto = Math.max(0, (Number(orden.total) || 0) - (Number(orden.descuento_pago) || 0) - totalRetenciones(rets));
    L.push(orden.retencion_momento === 'antes'
      ? `✅ *Neto a pagar:* ${montoTxt(neto, mon)}${conBs(neto)}`
      : `📌 *Se paga completo y luego se retiene* (neto tras retenciones: ${montoTxt(neto, mon)}${conBs(neto)})`);
  }
  const enBsRaw = lineaMontoBs(orden, tasaResuelta.tasa, tasaResuelta.etiqueta);
  const enBs = esCorta && enBsRaw
    ? (typeof tasaResuelta.etiqueta === 'string' && tasaResuelta.etiqueta
      ? enBsRaw.replace('💱 *En Bs:*', '💱 *Monto en Bs:*')
      : tasaResuelta.etiqueta === true
        ? enBsRaw.replace('💱 *En Bs:*', '💱 *Monto en Bs:*')
        : enBsRaw.replace('💱 *En Bs:*', '💱 *Monto en Bs:*').replace('(tasa ', '(tasa BCV '))
    : enBsRaw;
  if (!soloDivisa && enBs && (esCuentaCredito(orden) || (orden.metodo_pago?.length ?? 0) <= 1)) L.push(enBs);
  // Quién entrega (04-11-2026): solo en versión larga.
  if (!esCorta && orden.entrega_modalidad) L.push(`🚚 *Entrega:* ${etiquetaEntregaTxt(orden.entrega_modalidad)}`);
  // En cuentas a crédito el método es opcional (se paga por abonos en Tesorería): sale solo
  // si Compras lo indicó (09-11-2026), sin «todavía sin método de pago indicado».
  if (!esCuentaCredito(orden)) {
    L.push('');
    L.push(...bloquePago(orden.metodo_pago, Number(orden.total) || 0, mon, tasaResuelta.tasa, etiquetaBsInline));
  } else if ((orden.metodo_pago ?? []).length) {
    L.push('');
    L.push(...bloquePago(orden.metodo_pago, saldoPendiente(orden), mon, tasaResuelta.tasa, etiquetaBsInline));
  }
  L.push(...lineasAnticipoWhatsapp(orden.anticipo_por_pagar, abonado, saldoPendiente(orden)));
  if (esCorta) L.push('', '🏢 MINERAL GROUP GUAYANA C.A.');
  else L.push('🏢 *MINERAL GROUP GUAYANA C.A.*');
  return L.join('\n'); // saltos simples: WhatsApp los respeta
}

/**
 * El mensaje para pedirle la aprobación al Gerente General (20-10-2026): la OC está en
 * «Pendiente por aprobación» y él decide viendo lo esencial —qué es, quién la pide y la lleva,
 * cuántos productos, qué condición y cuánto—. No lleva método de pago (todavía no se indica) ni
 * «Autorizó» (todavía no hay quien). Mismas reglas de emojis que el de pagar: sin selector U+FE0F.
 */
/** Una cotización de la orden, para el mensaje «para aprobar» (02-11-2026). */
export interface CotizacionMensaje {
  proveedor: string;
  /** Monto final a pagar de la cotización, en la moneda de la orden. */
  monto: number;
  elegida: boolean;
  /** Nombre y apellido de quien la escogió (solo la elegida). */
  elegidaPor?: string | null;
}

/**
 * «Cotización 1: PROVEEDOR · $ · Bs», una por cotización, y qué analista escogió cuál
 * (02-11-2026, pedido de la administradora). El monto sale en $ y en Bs con la tasa BCV
 * del día; sin tasa, solo en la moneda de la orden.
 */
export function lineasCotizaciones(
  cotizaciones: CotizacionMensaje[],
  monedaOrden: string | null | undefined,
  tasaBs?: number | null,
  tasaEtiqueta?: string,
  soloDivisa = false,
): string[] {
  if (!cotizaciones.length) return [];
  const enBs = (monedaOrden ?? 'USD').toUpperCase() === 'BS';
  const tasa = Number(tasaBs) > 0 ? Number(tasaBs) : null;
  const montos = (n: number) => {
    const usd = enBs ? (tasa ? n / tasa : null) : n;
    const bs = enBs ? n : (tasa ? n * tasa : null);
    return [usd != null ? montoTxt(usd, '$') : null, bs != null && (!soloDivisa || usd == null) ? montoTxt(bs, 'Bs') : null].filter(Boolean).join(' · ');
  };
  const L: string[] = ['', `📊 *COTIZACIONES (${cotizaciones.length}):*`];
  cotizaciones.forEach((c, i) => {
    L.push(`• *Cotización ${i + 1}:* ${c.proveedor || '—'} · ${montos(c.monto)}${c.elegida ? ' ✅' : ''}`);
  });
  if (!soloDivisa && tasa && tasaEtiqueta) {
    L.push(`💱 *${tasaEtiqueta}:* ${tasaTxt(tasa)}`);
  }
  const i = cotizaciones.findIndex((c) => c.elegida);
  if (i >= 0) {
    const quien = (cotizaciones[i].elegidaPor ?? '').trim();
    L.push(`✅ *${quien ? `El analista ${quien} escogió` : 'Se escogió'} la Cotización ${i + 1}* (${cotizaciones[i].proveedor || '—'})`);
  }
  L.push('');
  return L;
}

export function textoOrdenAprobacion(
  orden: Orden, proveedorNombre: string, personas?: PersonasOrden,
  extra?: { cotizaciones?: CotizacionMensaje[]; ofertas?: OfertaProveedor[]; tasaBs?: number | null; version?: VersionWhatsappPago },
): string {
  const mon = (orden.moneda ?? 'USD').toUpperCase() === 'BS' ? 'Bs' : '$';
  const detalle = detalleTxt(orden);
  const nota = (orden.notas ?? '').trim();
  const productos = (orden.items ?? []).filter((i) => i.comprar !== false);
  const tasaResuelta = resolverTasaOrdenPago(orden, extra?.ofertas, extra?.tasaBs);
  const etiquetaCot = typeof tasaResuelta.etiqueta === 'string' && tasaResuelta.etiqueta
    ? tasaResuelta.etiqueta.replace(/^tasa\s+/i, 'Tasa ')
    : tasaResuelta.etiqueta === true
      ? 'Tasa'
      : undefined;

  const L: string[] = [];
  L.push(`🔹 *ORDEN:* ${orden.oc_codigo ?? orden.codigo}`);
  L.push('⏳ *Pendiente por aprobar*');
  if (orden.urgente) L.push('🚨 *URGENTE*');
  L.push(`🏭 *Proveedor:* ${proveedorNombre || '—'}`);
  if (detalle) L.push(`📝 *Detalle:* ${detalle}`);
  if (nota) L.push(`📌 *Nota:* ${nota.replace(/\s*\r?\n\s*/g, ' ')}`);
  L.push(...lineasPersonas({ solicita: personas?.solicita, analista: personas?.analista }));
  // Solo CUÁNTOS productos son (pedido del 20-10-2026): el detalle de cada uno se ve en la OC.
  if (productos.length) L.push(`📦 *Productos:* ${productos.length}`);
  if (orden.condiciones_pago) L.push(`📋 *Condición:* ${labelCondicionPago(orden.condiciones_pago)}`);
  const vigencia = lineaVigenciaCredito(orden);
  if (vigencia) L.push(vigencia);
  if (extra?.version !== 'corta') {
    L.push(...lineasCotizaciones(extra?.cotizaciones ?? [], orden.moneda, tasaResuelta.tasa, etiquetaCot, pagoSoloDivisaOBinance(orden.metodo_pago)));
  }
  L.push(`💵 *Total:* ${montoTxt(orden.total, mon)}`);
  L.push('🏢 *MINERAL GROUP GUAYANA C.A.*');
  return L.join('\n');
}

export interface DatosMensajeTesoreria {
  orden: Orden;
  proveedorNombre?: string | null;
  personas?: PersonasOrden;
  montoUsd?: number | null;
  montoBs?: number | null;
  tasaBs?: number | null;
  estado: string;
}

/**
 * Mensaje de WhatsApp emitido desde Tesorería al pagar o al indicar motivo de no pago (30-10-2026).
 * Incluye: código de la OC, proveedor, nota del analista, analista, solicitante, monto en $ y en Bs al cambio,
 * y estado (PAGADA POR TESORERIA o motivo de no pago).
 * Emojis sin selector U+FE0F según las reglas de WhatsApp del sistema.
 */
export function textoOrdenTesoreria(d: DatosMensajeTesoreria): string {
  const o = d.orden;
  const codigo = o.oc_codigo ?? o.codigo;
  const prov = (d.proveedorNombre ?? '').trim();
  const nota = (o.notas ?? '').trim();
  const analista = (d.personas?.analista ?? '').trim();
  const solicita = (d.personas?.solicita ?? '').trim();

  const totalUsd = d.montoUsd != null ? d.montoUsd : (Number(o.total) || 0);

  const L: string[] = [];
  L.push(`🔹 *ORDEN:* ${codigo}`);
  if (prov) L.push(`🏭 *Proveedor:* ${prov}`);
  if (nota) L.push(`📌 *Nota del analista:* ${nota.replace(/\s*\r?\n\s*/g, ' ')}`);
  if (analista) L.push(`🛒 *Analista encargado:* ${analista}`);
  if (solicita) L.push(`🙋 *Solicita:* ${solicita}`);
  // 03-11-2026 (pedido de la administradora): solo el monto en $, ya no el de Bs, y el
  // estado en negrita.
  L.push(`💵 *Monto en $:* ${montoTxt(totalUsd, '$')}`);
  L.push(`📊 *Estado:* *${d.estado.trim()}*`);
  L.push('🏢 *MINERAL GROUP GUAYANA C.A.*');

  return L.join('\n');
}

