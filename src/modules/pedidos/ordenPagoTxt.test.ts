import { describe, it, expect } from 'vitest';
import { ciRifTxt, textoOrdenPago, montoTxt, bancoTxt, detalleTxt, saldoPendiente, esCuentaCredito, enlaceWhatsapp, textoOrdenAprobacion, textoOrdenTesoreria } from './ordenPagoTxt';
import type { Orden } from '@/shared/lib/types';

/** La orden del ejemplo que dio el usuario: calzado para el motorizado. */
const base = {
  id: 'o1', codigo: 'SP-2026-0126', oc_codigo: 'OC-2026-0130',
  solicitante_persona: 'ENDER MEJIAS', solicitante: 'FUNDICION',
  proveedor_id: 'p1', estado: 'oc_aprobada', total: 79, moneda: 'USD',
  motivo: 'Dotación de calzado para motorizado (delivery).',
  finalidad: 'Para: Héctor Alagal.',
  items: [{ sku: 'VIV-01', nombre: 'BOTAS', cantidad: 1, precio: 79, unidad: 'PAR' }],
  metodo_pago: [{
    metodo: 'pago_movil', moneda: '$', monto: 79,
    datos: { banco: '0102', ci_rif: 'P1131881', telefono: '04249692172' },
  }],
} as unknown as Orden;

const txt = (o: Partial<Orden> = {}) => textoOrdenPago({ ...base, ...o } as Orden, 'MAXI SHOES');

describe('textoOrdenPago · retenciones por tipo (03-11-2026)', () => {
  const retenciones = [{ tipo: 'IVA', modo: 'pct', valor: 75, monto: 12 }, { tipo: 'ISLR', modo: 'monto', valor: 3, monto: 3 }];
  it('antes de pagar: cada descuento y el neto', () => {
    const l = textoOrdenPago({ ...base, total: 100, retenciones, retencion_momento: 'antes' } as unknown as Orden, 'X').split('\n');
    expect(l).toContain('🧾 *Retención IVA:* −$12,00');
    expect(l).toContain('🧾 *Retención ISLR:* −$3,00');
    expect(l).toContain('✅ *Neto a pagar:* $85,00');
  });
  it('después de pagar: avisa que se paga completo', () => {
    const t = textoOrdenPago({ ...base, total: 100, retenciones, retencion_momento: 'despues' } as unknown as Orden, 'X');
    expect(t).toContain('Se paga completo y luego se retiene');
  });
  it('sin retenciones no agrega nada', () => {
    expect(textoOrdenPago({ ...base, total: 100 } as Orden, 'X')).not.toContain('Retención');
  });
  it('las retenciones salen en el mensaje aunque el impuesto se pague en Bs, y con tasa muestran $ y Bs (13-11-2026)', () => {
    const rets = [{ tipo: 'IVA', modo: 'pct', valor: 75, monto: 12, moneda_pago: 'Bs' }, { tipo: 'ISLR', modo: 'monto', valor: 3, monto: 3 }];
    const l = textoOrdenPago({ ...base, total: 100, retenciones: rets, retencion_momento: 'antes' } as unknown as Orden, 'X', undefined, { tasaBs: 40 }).split('\n');
    expect(l).toContain('💵 *Total:* $100,00');
    expect(l).toContain('🧾 *Retención IVA:* −$12,00 · Bs 480,00');
    expect(l).toContain('🧾 *Retención ISLR:* −$3,00 · Bs 120,00');
    expect(l).toContain('✅ *Neto a pagar:* $85,00 · Bs 3.400,00');
  });

  it('ejemplo real OC-2026-0215: total, retención antes de pagar y neto en $ y Bs a la tasa BCV', () => {
    const oc = {
      ...base,
      oc_codigo: 'OC-2026-0215',
      total: 168.78,
      moneda: 'USD',
      retenciones: [{ tipo: 'ISLR', modo: 'pct', valor: 2, monto: 2.91 }],
      retencion_momento: 'antes',
    } as unknown as Orden;
    const txt = textoOrdenPago(oc, 'PROVEIND, C.A.', undefined, { tasaBs: 904.45 });
    expect(txt).toContain('💵 *Total:* $168,78');
    expect(txt).toContain('🧾 *Retención ISLR:* −$2,91 · Bs 2.631,95');
    expect(txt).toContain('✅ *Neto a pagar:* $165,87 · Bs 150.021,12');
    expect(txt).toContain('💱 *En Bs:* Bs 150.021,12 (tasa 904,45)');
  });
});

describe('textoOrdenPago · fecha de aprobación (03-11-2026)', () => {
  it('sale cuando el Gerente ya la aprobó, y no antes', () => {
    const con = textoOrdenPago({ ...base, oc_aprobada_en: '2026-11-03T14:30:00Z' } as Orden, 'X');
    const linea = con.split('\n').find((l) => l.startsWith('📅 *Fecha de aprobación:* '));
    expect(linea).toMatch(/03 nov.* 2026/);
    expect(textoOrdenPago({ ...base, oc_aprobada_en: null } as Orden, 'X')).not.toContain('Fecha de aprobación');
  });
});

describe('textoOrdenPago · cotizaciones como en el de aprobar (04-11-2026)', () => {
  it('lleva cada cotizacion y cual escogio el analista, antes del total', () => {
    const cotizaciones = [
      { proveedor: 'HOUS', monto: 100, elegida: true, elegidaPor: 'NAZARET SALAZAR' },
      { proveedor: 'OTRO', monto: 120, elegida: false },
    ];
    const l = textoOrdenPago({ ...base, total: 100 } as Orden, 'HOUS', undefined, { cotizaciones }).split('\n');
    expect(l).toContain('📊 *COTIZACIONES (2):*');
    expect(l).toContain('✅ *El analista NAZARET SALAZAR escogió la Cotización 1* (HOUS)');
    expect(l.findIndex((x) => x.startsWith('📊'))).toBeLessThan(l.findIndex((x) => x.startsWith('💵 *Total:*')));
  });
  it('sin cotizaciones sale como antes', () => {
    expect(textoOrdenPago({ ...base, total: 100 } as Orden, 'X')).not.toContain('COTIZACIONES');
  });
});

describe('textoOrdenPago · formato corto para WhatsApp', () => {
  it('sale exactamente con la forma pedida', () => {
    expect(txt().split('\n')).toEqual([
      '📄 *Solicitud:* SP-2026-0126',
      '🔹 *ORDEN:* OC-2026-0130',
      '🟢 *Requerimiento:* Normal',
      '🏭 *Proveedor:* MAXI SHOES',
      '📝 *Detalle:* Dotación de calzado para motorizado (delivery). Para: Héctor Alagal.',
      '💵 *Total:* $79,00',
      '',
      '💳 *Pago móvil:*',
      '* *Banco: Banco de Venezuela (0102)*',
      '* *Pasaporte: P-1131881*',
      '* *Tlf: 04249692172*',
      '🏢 *MINERAL GROUP GUAYANA C.A.*',
    ]);
  });

  it('ya no lleva encabezado antiguo ni renglones de materiales, pero sí el pie de empresa al final', () => {
    const t = txt();
    expect(t.endsWith('🏢 *MINERAL GROUP GUAYANA C.A.*')).toBe(true);
    expect(t).not.toContain('BOTAS');       // el listado de materiales se fue
    expect(t).not.toContain('Generado');
    expect(t).not.toContain('----');
  });

  it('la nota va en su renglón, y en una sola línea', () => {
    const t = txt({ notas: 'Se paga\ncontra entrega' });
    expect(t).toContain('📌 *Nota:* Se paga contra entrega');
  });

  it('sin detalle ni nota no deja renglones huérfanos', () => {
    const t = txt({ motivo: null, finalidad: null, notas: null } as Partial<Orden>);
    expect(t).not.toContain('*Detalle:*');
    expect(t).not.toContain('*Nota:*');
    expect(t.split('\n')[0]).toBe('📄 *Solicitud:* SP-2026-0126');
    expect(t.split('\n')[1]).toBe('🔹 *ORDEN:* OC-2026-0130');
  });

  it('el monto de la pata no se repite si ya lo dijo el total', () => {
    expect(txt()).toContain('💳 *Pago móvil:*\n');
  });

  it('pero sí se muestra cuando el pago va en otra moneda que el total', () => {
    const t = txt({ metodo_pago: [{ metodo: 'transferencia', moneda: 'Bs', monto: 4500,
      datos: { nombre: 'JUAN PEREZ', ci: 'V-12345678', banco: '0134', cuenta: '01340123012301230123' } }] } as Partial<Orden>);
    expect(t).toContain('💳 *Transferencia:* Bs 4.500,00');
    expect(t).toContain('* *Titular: JUAN PEREZ*');
    expect(t).toContain('* *Cuenta: 01340123012301230123*');
    expect(t).toContain('* *Banco: Banesco (0134)*');
  });

  it('multipago: conserva los bolívares guardados y aclara su equivalente BCV', () => {
    const orden = { ...base, total: 7652.31, metodo_pago: [
      { metodo: 'binance_usdt', moneda: 'USDT', monto: 6596.82 },
      { metodo: 'transferencia', moneda: 'Bs', monto: 980075.24 },
    ] };
    const mensaje = textoOrdenPago(orden, 'Proveedor', undefined, { tasaBs: 928.55 });
    expect(mensaje).toContain('💳 *Transferencia:* Bs 980.075,24 (USD 1.055,49 a tasa BCV 928,55)');
    expect(mensaje).not.toContain('💱 *En Bs:*');
  });

  it('multipago: cada pata con su método, su monto y sus datos', () => {
    const t = txt({ metodo_pago: [
      { metodo: 'zelle', moneda: '$', monto: 40, datos: { nombre: 'ANA', email: 'ana@x.com' } },
      { metodo: 'binance_usdt', moneda: '$', monto: 39, datos: { email_o_id: '12345678' } },
    ] } as Partial<Orden>);
    expect(t).toContain('💳 *Zelle:* $40,00');
    expect(t).toContain('* *Correo: ana@x.com*');
    expect(t).toContain('💳 *Binance (USDT):* $39,00');
    expect(t).toContain('ID: 12345678');
  });

  it('un monto en cero no sale: Tesorería todavía no definió cuánto se paga', () => {
    // Caso real de OC-2026-0127: salía «💳 *Pago móvil:* Bs 0,00», que se lee
    // como si el pago fuera por nada.
    const t = txt({ metodo_pago: [{ metodo: 'pago_movil', moneda: 'Bs', monto: 0,
      datos: { banco: '0134', ci_rif: 'J-30646306-2', telefono: '04249692172' } }] } as Partial<Orden>);
    expect(t).toContain('💳 *Pago móvil:*\n');
    expect(t).not.toContain('Bs 0,00');
    expect(t).not.toContain('$0,00');
  });

  it('sin método indicado lo dice, no deja el hueco en blanco', () => {
    expect(txt({ metodo_pago: [] } as Partial<Orden>)).toContain('💳 *Pago:* (todavía sin método de pago indicado)');
  });

  it('el efectivo no inventa datos de beneficiario', () => {
    const t = txt({ metodo_pago: [{ metodo: 'divisas_efectivo', moneda: '$', monto: 79, datos: {} }] } as Partial<Orden>);
    expect(t).toContain('💳 *Divisas en efectivo:*');
    expect(t.split('\n').filter((l) => l.startsWith('* '))).toEqual([]);
  });

  it('si no hay OC todavía, sale el código de la solicitud', () => {
    expect(txt({ oc_codigo: null } as Partial<Orden>)).toContain('🔹 *ORDEN:* SP-2026-0126');
  });

  it('usa saltos de línea simples: WhatsApp los respeta y no se cuela un retorno de carro', () => {
    expect(txt()).toContain('\n');
    expect(txt()).not.toContain('\r');
    expect(txt().split('\n').length).toBeGreaterThan(5);
  });
});

describe('WhatsApp: emojis y enlace', () => {
  // Una orden con TODO lo que puede llevar: detalle, nota, abonos y varios métodos.
  const completa = () => txt({
    notas: 'Se paga contra entrega', abonado_total: 20,
    metodo_pago: [
      { metodo: 'pago_movil', moneda: 'Bs', monto: 4500, datos: { banco: '0102', ci_rif: 'P1131881', telefono: '04249692172' } },
      { metodo: 'transferencia', moneda: '$', monto: 40, datos: { nombre: 'JUAN', ci: 'V-1', banco: '0134', cuenta: '01340123012301230123' } },
      { metodo: 'zelle', moneda: '$', monto: 10, datos: { nombre: 'ANA', email: 'ana@x.com' } },
    ],
  } as Partial<Orden>);

  it('ningún emoji lleva el selector U+FE0F ni unión invisible: si no, WhatsApp muestra un cuadrito', () => {
    expect(/️|‍/.test(completa())).toBe(false);
    expect(/️|‍/.test(txt())).toBe(false);
  });

  it('la nota usa 📌 (el 🗒️ viaja con selector y se rompe)', () => {
    expect(completa()).toContain('📌 *Nota:* Se paga contra entrega');
    expect(completa()).not.toContain('🗒');
  });

  it('el enlace va derecho a api.whatsapp.com (nunca wa.me) y el texto vuelve exacto', () => {
    const t = completa();
    const url = enlaceWhatsapp(t);
    expect(url.startsWith('https://api.whatsapp.com/send?text=')).toBe(true);
    expect(url).not.toContain('wa.me');
    expect(decodeURIComponent(url.split('text=')[1])).toBe(t);
  });
});

describe('piezas sueltas', () => {
  it('montoTxt pega el símbolo del dólar y separa el Bs', () => {
    expect(montoTxt(79, '$')).toBe('$79,00');
    expect(montoTxt(4500, 'Bs')).toBe('Bs 4.500,00');
    expect(montoTxt(null, '$')).toBe('$0,00');
  });

  it('bancoTxt pone el nombre adelante, que es lo que se busca en la app del banco', () => {
    expect(bancoTxt('0102')).toBe('Banco de Venezuela (0102)');
    expect(bancoTxt('9999')).toBe('9999');   // un código que no conocemos se muestra igual
    expect(bancoTxt(null)).toBe('');
  });

  it('detalleTxt junta motivo y finalidad, y no los repite si dicen lo mismo', () => {
    expect(detalleTxt({ motivo: 'REPUESTO', finalidad: 'PARA LA PLANTA' })).toBe('REPUESTO PARA LA PLANTA');
    expect(detalleTxt({ motivo: 'REPUESTO', finalidad: 'REPUESTO' })).toBe('REPUESTO');
    expect(detalleTxt({ motivo: null, finalidad: null })).toBe('');
  });
});

describe('una orden a crédito manda el saldo, no el total', () => {
  const CREDITO = {
    codigo: 'SP-2026-0129', oc_codigo: 'OC-2026-0140', moneda: 'USD',
    condiciones_pago: 'credito', estado: 'cuenta_abierta',
    total: 1391.25, abonado_total: 400, motivo: 'ALIMENTACION', finalidad: null,
    notas: null, metodo_pago: null,
  } as unknown as Orden;

  it('lo que resta = total − abonos', () => {
    expect(saldoPendiente(CREDITO)).toBe(991.25);
  });

  it('un abono de más no deja el saldo en negativo', () => {
    expect(saldoPendiente({ total: 100, abonado_total: 130 } as Orden)).toBe(0);
  });

  it('sin abonos, el saldo es el total', () => {
    expect(saldoPendiente({ total: 756.44, abonado_total: 0 } as Orden)).toBe(756.44);
  });

  it('el texto muestra abonado y saldo pendiente', () => {
    const t = textoOrdenPago(CREDITO, 'DISTRIBUIDORA EL TORETE J&M, C.A');
    expect(t).toContain('*Total:* $1.391,25');
    expect(t).toContain('*Abonado:* $400,00');
    expect(t).toContain('*Saldo pendiente:* $991,25');
  });

  it('una orden sin abonos no ensucia el papel con esas dos líneas', () => {
    const t = textoOrdenPago({ ...CREDITO, abonado_total: 0 } as Orden, 'AGROCHICKEN C.A');
    expect(t).not.toContain('Abonado');
    expect(t).not.toContain('Saldo pendiente');
  });

  it('en cuentas a crédito sin método indicado no sale «Pago»', () => {
    const t = textoOrdenPago(CREDITO, 'DISTRIBUIDORA EL TORETE J&M, C.A');
    expect(t).not.toContain('💳');
    expect(t).not.toContain('Pago');

    // Mismo caso del reporte del usuario: orden a crédito sin abonos aún (OC-2026-0188)
    const tSinAbonos = textoOrdenPago({
      codigo: 'SP-2026-0180', oc_codigo: 'OC-2026-0188', moneda: 'USD',
      condiciones_pago: 'credito', estado: 'cuenta_abierta', total: 1204.88,
      abonado_total: 0, metodo_pago: null,
    } as unknown as Orden, 'DISTRIBUIDORA EL TORETE J&M, C.A');
    expect(tSinAbonos).not.toContain('💳');
    expect(tSinAbonos).not.toContain('(todavía sin método de pago indicado)');

  });

  it('09-11-2026: en cuentas a crédito con método indicado, el método y sus datos SÍ salen', () => {
    const tConMetodo = textoOrdenPago({
      ...base,
      condiciones_pago: 'credito',
      estado: 'cuenta_abierta',
    } as unknown as Orden, 'MAXI SHOES');
    expect(tConMetodo).toContain('💳');
    expect(tConMetodo).not.toContain('(todavía sin método de pago indicado)');
  });

  it('muestra la vigencia del crédito en negrita cuando está configurada', () => {
    const ordenCredito = {
      ...CREDITO,
      detalle: {
        credito: {
          modalidad: 'dias',
          dias: 15,
          fecha_inicio: '2026-11-10',
          fecha_vencimiento: '2026-11-25',
        },
      },
    } as unknown as Orden;
    const t = textoOrdenPago(ordenCredito, 'DISTRIBUIDORA EL TORETE J&M, C.A');
    expect(t).toContain('📅 *Vigencia del crédito:*');
    expect(t).toContain('*25/11/2026*');
    expect(t).toContain('Plazo: *15 días*');
  });

  it('esCuentaCredito detecta créditos por condición, estado o abonos previos', () => {
    expect(esCuentaCredito({ condiciones_pago: 'credito' })).toBe(true);
    expect(esCuentaCredito({ estado: 'cuenta_abierta' })).toBe(true);
    expect(esCuentaCredito({ abonado_total: 100 })).toBe(true);
    expect(esCuentaCredito({ condiciones_pago: 'contado', estado: 'oc_aprobada', abonado_total: 0 })).toBe(false);
  });
});

describe('quién solicita, quién autorizó y el analista de compras', () => {
  const personas = { solicita: 'JAIME CAMPO', analista: 'NAZARET SALAZAR', autorizo: 'LEYDIS RENGEL' };

  it('el mensaje de pago los trae, entre la nota y el total', () => {
    const l = textoOrdenPago(base, 'MAXI SHOES', personas).split('\n');
    const i = l.indexOf('🙋 *Solicita:* JAIME CAMPO');
    expect(i).toBeGreaterThan(-1);
    expect(l[i + 1]).toBe('🛒 *Analista de compras:* NAZARET SALAZAR');
    expect(l[i + 2]).toBe('👔 *Autorizó:* LEYDIS RENGEL');
    expect(l[i + 3]).toBe('💵 *Total:* $79,00');
  });

  it('lo que falta no sale ni deja un guion', () => {
    const l = textoOrdenPago(base, 'MAXI SHOES', { solicita: 'JAIME CAMPO', analista: null, autorizo: '  ' });
    expect(l).toContain('🙋 *Solicita:* JAIME CAMPO');
    expect(l).not.toContain('Analista de compras');
    expect(l).not.toContain('Autorizó');
    expect(textoOrdenPago(base, 'MAXI SHOES')).not.toContain('🙋');
  });

  it('también en una cuenta a crédito', () => {
    const t = textoOrdenPago({ ...base, abonado_total: 20 } as Orden, 'MAXI SHOES', personas);
    expect(t).toContain('👔 *Autorizó:* LEYDIS RENGEL');
    expect(t).toContain('🔺 *Saldo pendiente:* $59,00');
  });

  it('sin selector U+FE0F ni unión invisible', () => {
    expect(/\uFE0F|\u200D/.test(textoOrdenPago(base, 'MAXI SHOES', personas))).toBe(false);
  });

  it('versión corta sale limpia (SP, OC, Requerimiento, Nota, Total, En Bs, espacio y datos de pago en negrita)', () => {
    const cots = [
      { proveedor: 'MAXI SHOES', monto: 79, elegida: true, elegidaPor: 'NAZARET SALAZAR' },
      { proveedor: 'OTRO', monto: 90, elegida: false },
    ];
    const larga = textoOrdenPago(
      { ...base, oc_aprobada_en: '2026-12-07T13:12:00Z', entrega_modalidad: 'delivery', notas: 'Nota D9R' } as Orden,
      'MAXI SHOES', personas, { tasaBs: 936.35, cotizaciones: cots, version: 'larga' },
    );
    const corta = textoOrdenPago(
      { ...base, oc_aprobada_en: '2026-12-07T13:12:00Z', entrega_modalidad: 'delivery', notas: 'Nota D9R' } as Orden,
      'MAXI SHOES', personas, { tasaBs: 936.35, cotizaciones: cots, version: 'corta' },
    );
    expect(larga).toContain('📄 *Solicitud:* SP-2026-0126\n🔹 *ORDEN:* OC-2026-0130');
    expect(larga).toContain('👔 *Autorizó:* LEYDIS RENGEL');
    expect(larga).toContain('📊 *COTIZACIONES (2):*');
    expect(corta).toBe([
      '💸 *ORDEN PARA PAGAR*',
      '',
      '📄 *Solicitud:* SP-2026-0126',
      '🔹 *ORDEN:* OC-2026-0130',
      '👤 *Solicitado por:* JAIME CAMPO',
      '✅ *Autorizado por:* LEYDIS RENGEL',
      '🟢 *Requerimiento:* Normal',
      '📌 *Nota:* Nota D9R',
      '',
      '💵 *Total:* $79,00',
      '💱 *Monto en Bs:* Bs 73.971,65 (tasa BCV 936,35)',
      '',
      '💳 *Pago móvil:*',
      '* *Banco: Banco de Venezuela (0102)*',
      '* *Pasaporte: P-1131881*',
      '* *Tlf: 04249692172*',
      '',
      '🏢 MINERAL GROUP GUAYANA C.A.',
    ].join('\n'));
    expect(corta).not.toContain('Proveedor:');
    expect(corta).not.toContain('Analista de compras');
    expect(corta).not.toContain('Fecha de aprobación');
    expect(corta).not.toContain('COTIZACIONES');
    expect(corta).not.toContain('Entrega:');
    expect(/\uFE0F|\u200D/.test(corta)).toBe(false);
  });
});

describe('textoOrdenAprobacion · cotizaciones y quién escogió (02-11-2026)', () => {
  const pend = { ...base, estado: 'oc_creada', metodo_pago: null, condiciones_pago: 'contado', urgente: false } as unknown as Orden;
  const cotizaciones = [
    { proveedor: 'FERREMAX', monto: 100, elegida: false },
    { proveedor: 'ACEROMASTER', monto: 82.36, elegida: true, elegidaPor: 'NAZARET SALAZAR' },
    { proveedor: 'GOMOR', monto: 120, elegida: false },
  ];
  it('una por cotización con $ y Bs, y quién escogió cuál', () => {
    const l = textoOrdenAprobacion(pend, 'ACEROMASTER', undefined, { cotizaciones, tasaBs: 100 }).split('\n');
    expect(l).toContain('📊 *COTIZACIONES (3):*');
    expect(l).toContain('• *Cotización 1:* FERREMAX · $100,00 · Bs 10.000,00');
    expect(l).toContain('• *Cotización 2:* ACEROMASTER · $82,36 · Bs 8.236,00 ✅');
    expect(l).toContain('• *Cotización 3:* GOMOR · $120,00 · Bs 12.000,00');
    expect(l).toContain('✅ *El analista NAZARET SALAZAR escogió la Cotización 2* (ACEROMASTER)');
  });
  it('orden en Bs: el $ sale con la tasa; sin tasa, solo la moneda de la orden', () => {
    const enBs = { ...pend, moneda: 'Bs' } as Orden;
    expect(textoOrdenAprobacion(enBs, 'X', undefined, { cotizaciones: [{ proveedor: 'A', monto: 1000, elegida: true }], tasaBs: 100 }))
      .toContain('• *Cotización 1:* A · $10,00 · Bs 1.000,00 ✅');
    expect(textoOrdenAprobacion(pend, 'X', undefined, { cotizaciones: [{ proveedor: 'A', monto: 5, elegida: false }] }))
      .toContain('• *Cotización 1:* A · $5,00');
  });
  it('sin cotizaciones el mensaje queda como antes', () => {
    expect(textoOrdenAprobacion(pend, 'X')).not.toContain('COTIZACIONES');
  });
});

describe('textoOrdenAprobacion · para pedirle la aprobación al Gerente', () => {
  const pend = { ...base, estado: 'oc_creada', metodo_pago: null, condiciones_pago: 'contado', urgente: false } as unknown as Orden;
  const personas = { solicita: 'JAIME CAMPO', analista: 'NAZARET SALAZAR', autorizo: 'NO DEBE SALIR' };

  it('lleva orden, estado, proveedor, detalle, personas, productos, condición y total', () => {
    const l = textoOrdenAprobacion(pend, 'MAXI SHOES', personas).split('\n');
    expect(l[0]).toBe('🔹 *ORDEN:* OC-2026-0130');
    expect(l[1]).toBe('⏳ *Pendiente por aprobar*');
    expect(l).toContain('🏭 *Proveedor:* MAXI SHOES');
    expect(l).toContain('🙋 *Solicita:* JAIME CAMPO');
    expect(l).toContain('🛒 *Analista de compras:* NAZARET SALAZAR');
    expect(l).toContain('📦 *Productos:* 1');
    expect(l).toContain('📋 *Condición:* Pago de Contado');
    expect(l).toContain('💵 *Total:* $79,00');
    expect(l[l.length - 1]).toBe('🏢 *MINERAL GROUP GUAYANA C.A.*');
  });

  it('todavía nadie autorizó ni hay método de pago: no los menciona', () => {
    const t = textoOrdenAprobacion(pend, 'MAXI SHOES', personas);
    expect(t).not.toContain('Autorizó');
    expect(t).not.toContain('NO DEBE SALIR');
    expect(t).not.toContain('Pago móvil');
    expect(t).not.toContain('método de pago');
  });

  it('una urgente lo dice', () => {
    expect(textoOrdenAprobacion({ ...pend, urgente: true } as Orden, 'X')).toContain('🚨 *URGENTE*');
    expect(textoOrdenAprobacion(pend, 'X')).not.toContain('URGENTE');
  });

  it('de los productos dice SOLO cuántos son: no los lista ni pone sus montos', () => {
    const items = Array.from({ length: 6 }, (_, i) => ({ sku: `S${i}`, nombre: `PROD ${i}`, cantidad: 3, precio: 1.5, unidad: 'KG' }));
    const t = textoOrdenAprobacion({ ...pend, items } as unknown as Orden, 'X');
    expect(t).toContain('📦 *Productos:* 6');
    expect(t).not.toContain('PROD 0');
    expect(t).not.toContain('1. ');
    expect(t).not.toContain('$4,50');
  });

  it('cuenta solo lo que se compra, y sin productos no pone el renglón', () => {
    const items = [
      { sku: 'A', nombre: 'UNO', cantidad: 1, precio: 1 },
      { sku: 'B', nombre: 'NO SE COMPRA', cantidad: 1, precio: 5, comprar: false },
    ];
    expect(textoOrdenAprobacion({ ...pend, items } as unknown as Orden, 'X')).toContain('📦 *Productos:* 1');
    expect(textoOrdenAprobacion({ ...pend, items: [] } as unknown as Orden, 'X')).not.toContain('Productos');
  });

  it('sin selector ni unión invisible: llega bien a WhatsApp', () => {
    expect(/\uFE0F|\u200D/.test(textoOrdenAprobacion({ ...pend, urgente: true, notas: 'x' } as Orden, 'X', personas))).toBe(false);
  });
});

describe('tipo de requerimiento y monto en Bs a la tasa del día (29-10-2026)', () => {
  it('dice si es urgente o normal, debajo de la orden', () => {
    expect(txt({ urgente: true }).split('\n')[2]).toBe('🚨 *Requerimiento:* URGENTE');
    expect(txt().split('\n')[2]).toBe('🟢 *Requerimiento:* Normal');
  });

  it('con tasa, el total en dólares sale también en Bs con la tasa entre paréntesis', () => {
    const l = textoOrdenPago(base, 'MAXI SHOES', undefined, { tasaBs: 36.5 }).split('\n');
    const i = l.findIndex((x) => x.startsWith('💵 *Total:*'));
    expect(l[i]).toBe('💵 *Total:* $79,00');
    expect(l[i + 1]).toBe('💱 *En Bs:* Bs 2.883,50 (tasa 36,50)');
  });

  it('en una cuenta abierta convierte el saldo, no el total', () => {
    const t = textoOrdenPago({ ...base, total: 100, abonado_total: 40 } as Orden, 'X', undefined, { tasaBs: 10 });
    expect(t).toContain('💱 *En Bs:* Bs 600,00 (tasa 10,00)');
  });

  it('sin tasa, o si la orden ya es en Bs, no agrega la línea', () => {
    expect(txt()).not.toContain('En Bs');
    expect(textoOrdenPago({ ...base, moneda: 'Bs' } as Orden, 'X', undefined, { tasaBs: 36.5 })).not.toContain('En Bs');
  });

  it('sin selector U+FE0F en los emojis nuevos', () => {
    expect(textoOrdenPago({ ...base, urgente: true } as Orden, 'X', undefined, { tasaBs: 36.5 })).not.toContain('️');
  });
});

describe('textoOrdenTesoreria · mensaje de pago y motivos de no pago (30-10-2026)', () => {
  const personas = { solicita: 'JESUS LOZADA', analista: 'NAZARET SALAZAR' };

  it('formatea mensaje de OC pagada por tesorería con todos los campos pedidos', () => {
    const msg = textoOrdenTesoreria({
      orden: { ...base, notas: 'SOLICITUD DE STICKERS' } as Orden,
      proveedorNombre: 'SUBLI MAX',
      personas,
      montoUsd: 55,
      tasaBs: 50,
      estado: 'PAGADA POR TESORERIA',
    });

    expect(msg.split('\n')).toEqual([
      '🔹 *ORDEN:* OC-2026-0130',
      '🏭 *Proveedor:* SUBLI MAX',
      '📌 *Nota del analista:* SOLICITUD DE STICKERS',
      '🛒 *Analista encargado:* NAZARET SALAZAR',
      '🙋 *Solicita:* JESUS LOZADA',
      '💵 *Monto en $:* $55,00',
      '📊 *Estado:* *PAGADA POR TESORERIA*',
      '🏢 *MINERAL GROUP GUAYANA C.A.*',
    ]);
  });

  it('formatea mensaje de motivo de no pago', () => {
    const msg = textoOrdenTesoreria({
      orden: { ...base, notas: 'SOLICITUD DE STICKERS' } as Orden,
      proveedorNombre: 'SUBLI MAX',
      personas,
      montoUsd: 55,
      tasaBs: 50,
      estado: 'NO PAGADA · Sin fondos en estos momentos',
    });

    expect(msg).toContain('📊 *Estado:* *NO PAGADA · Sin fondos en estos momentos*');
  });

  it('formatea mensaje cuando no procede la compra con su justificación', () => {
    const msg = textoOrdenTesoreria({
      orden: { ...base, notas: 'SOLICITUD DE STICKERS' } as Orden,
      proveedorNombre: 'SUBLI MAX',
      personas,
      montoUsd: 55,
      tasaBs: 50,
      estado: 'NO PROCEDE LA COMPRA · Motivo: Precio muy elevado',
    });

    expect(msg).toContain('📊 *Estado:* *NO PROCEDE LA COMPRA · Motivo: Precio muy elevado*');
  });

  it('emojis sin selectores U+FE0F ni uniones invisibles', () => {
    const msg = textoOrdenTesoreria({
      orden: { ...base, notas: 'Nota' } as Orden,
      proveedorNombre: 'SUBLI MAX',
      personas,
      montoUsd: 55,
      tasaBs: 50,
      estado: 'PAGADA POR TESORERIA',
    });
    expect(/\uFE0F|\u200D/.test(msg)).toBe(false);
  });
});


describe('ciRifTxt · cédula y RIF con su letra (04-11-2026)', () => {
  it('pone V a la cédula y J al RIF de 9 dígitos', () => {
    expect(ciRifTxt('12345678')).toEqual({ etiqueta: 'CI', valor: 'V-12345678' });
    expect(ciRifTxt('500460449')).toEqual({ etiqueta: 'RIF', valor: 'J-50046044-9' });
  });
  it('respeta la letra guardada', () => {
    expect(ciRifTxt('j-40123456-7')).toEqual({ etiqueta: 'RIF', valor: 'J-40123456-7' });
    expect(ciRifTxt('G200000001')).toEqual({ etiqueta: 'RIF', valor: 'G-20000000-1' });
    expect(ciRifTxt('E 8.123.456')).toEqual({ etiqueta: 'CI', valor: 'E-8123456' });
  });
  it('lo que no se entiende sale tal cual', () => {
    expect(ciRifTxt('sin dato')).toEqual({ etiqueta: 'CI/RIF', valor: 'sin dato' });
    expect(ciRifTxt('')).toBeNull();
  });
});

describe('versión corta de WhatsApp (07-12-2026)', () => {
  it('incluye SP, OC, Solicitado por, Autorizado por, Requerimiento, Nota, Total sin Bs repetido, Monto en Bs, espacio y datos en negrita', () => {
    const ordenCorta = {
      ...base,
      codigo: 'SP-2026-0755',
      oc_codigo: 'OC-2026-0333',
      urgente: false,
      notas: 'SOLICITUD DE GRASA INDUSTRIAL',
      total: 1421,
      moneda: 'USD',
      metodo_pago: [{
        metodo: 'transferencia',
        datos: {
          nombre: 'AUTO RESPUESTOS Y ACCESORIOS FLORIDA',
          ci: 'J-40778442-0',
          banco: '0134',
          cuenta: '01340348183481087331',
        },
      }],
    } as unknown as Orden;

    const msg = textoOrdenPago(
      ordenCorta,
      'AUTO RESPUESTOS Y ACCESORIOS FLORIDA',
      { solicita: 'KEIMER VALERO', autorizo: 'WENDY LOZADA', analista: 'KELVIN PEÑA' },
      { tasaBs: 936.35, version: 'corta' },
    );

    expect(msg).toContain('💸 *ORDEN PARA PAGAR*');
    expect(msg).toContain('📄 *Solicitud:* SP-2026-0755\n🔹 *ORDEN:* OC-2026-0333');
    expect(msg).toContain('👤 *Solicitado por:* KEIMER VALERO\n✅ *Autorizado por:* WENDY LOZADA');
    expect(msg).toContain('💵 *Total:* $1.421,00\n💱 *Monto en Bs:* Bs 1.330.553,35 (tasa BCV 936,35)\n\n💳 *Transferencia:*');
    expect(msg).toContain('* *Titular: AUTO RESPUESTOS Y ACCESORIOS FLORIDA*');
    expect(msg).toContain('* *RIF: J-40778442-0*');
    expect(msg).toContain('* *Banco: Banesco (0134)*');
    expect(msg).toContain('* *Cuenta: 01340348183481087331*');
    expect(msg).toContain('🏢 MINERAL GROUP GUAYANA C.A.');
  });

  it('usa la tasa USDT/Binance de la oferta aceptada en vez de BCV en versión larga y corta', () => {
    const ofertaUsdt = {
      id: 'of-usdt',
      orden_id: base.id,
      proveedor_id: 'p-1',
      precio_total: 50,
      estado: 'aceptada',
      ficha: {
        tasa_cotizacion: {
          tipo: 'usdt',
          tasa_aplicada: 1062.75,
          tasa_usdt: 1062.75,
          tasa_usd_bcv: 939.76,
        },
      },
    } as unknown as import('@/shared/lib/types').OfertaProveedor;

    const ordenServicio = {
      ...base,
      codigo: 'SS-2026-0105',
      oc_codigo: 'CS-2026-0063',
      total: 50,
      moneda: 'USD',
    } as unknown as Orden;

    const largo = textoOrdenPago(ordenServicio, 'PROVEEDOR X', undefined, {
      tasaBs: 939.76,
      cotizaciones: [{ proveedor: 'PROVEEDOR X', monto: 50, elegida: true }],
      ofertas: [ofertaUsdt],
      version: 'larga',
    });
    expect(largo).toContain('💱 *Tasa USDT:* 1.062,75');
    expect(largo).toContain('💱 *En Bs:* Bs 53.137,50 (tasa USDT 1.062,75)');
    expect(largo).not.toContain('Tasa BCV');

    const corto = textoOrdenPago(ordenServicio, 'PROVEEDOR X', undefined, {
      tasaBs: 939.76,
      ofertas: [ofertaUsdt],
      version: 'corta',
    });
    expect(corto).toContain('💱 *Monto en Bs:* Bs 53.137,50 (tasa USDT 1.062,75)');
    expect(corto).not.toContain('tasa BCV');
  });
});

for (const estado of ['confirmada_pagar', 'cuenta_abierta'] as const) {
  it('muestra solo el campo Binance elegido para un servicio ' + estado, () => {
    const patch = { tipo: 'servicio', estado, metodo_pago: [{ metodo: 'binance_usdt', moneda: 'USDT', monto: 0, datos: { nombre: 'PERSONA DE PRUEBA', correo: 'prueba@example.test', alias: 'ALIAS_PRUEBA', id: '123456', trc20: 'DIRECCION_DE_PRUEBA', binance_whatsapp: 'trc20' } }] } as Partial<Orden>;
    const mensaje = txt(patch);
    expect(mensaje).toContain('Binance (USDT)');
    expect(mensaje).toContain('TRC20: DIRECCION_DE_PRUEBA');
    for (const oculto of ['PERSONA DE PRUEBA', 'prueba@example.test', 'ALIAS_PRUEBA', 'ID: 123456']) {
      expect(mensaje).not.toContain(oculto);
    }
  });
}

it.each(['binance_usdt', 'divisas_efectivo'])('omite el equivalente en bolívares cuando se paga con %s', (metodo) => {
  for (const tipo of ['compra', 'servicio'] as const) {
    for (const estado of ['confirmada_pagar', 'cuenta_abierta'] as const) {
      for (const version of ['corta', 'larga'] as const) {
        const orden = {
          tipo, estado, total: 100, abonado_total: estado === 'cuenta_abierta' ? 25 : 0,
          metodo_pago: [{ metodo, moneda: 'USD', monto: 0, datos: {} }],
        } as Partial<Orden>;
        const mensaje = textoOrdenPago({ ...base, ...orden } as Orden, 'PROVEEDOR', undefined, { tasaBs: 40, version, cotizaciones: [{ proveedor: 'PROVEEDOR', monto: 100, elegida: true }] });
        expect(mensaje).toContain('*Total:* $100,00');
        expect(mensaje).not.toMatch(/Bs 4\.000,00|Bs 3\.000,00|Bs 1\.000,00/);
      }
    }
  }
});

it('permite resumir el aviso de aprobación de compras y servicios a crédito', () => {
  for (const clase of [base.clase, 'servicio'] as const) {
    const credito: Orden = { ...base, clase, condiciones_pago: 'credito', notas: 'NOTA DE PRUEBA', total: 100 };
    const datos = { cotizaciones: [{ proveedor: 'MAXI SHOES', monto: 100, elegida: true }] };
    const larga = textoOrdenAprobacion(credito, 'MAXI SHOES', undefined, datos);
    const corta = textoOrdenAprobacion(credito, 'MAXI SHOES', undefined, { ...datos, version: 'corta' });
    expect(larga).toContain('COTIZACIONES');
    expect(corta).not.toContain('COTIZACIONES');
    expect(corta).toContain('NOTA DE PRUEBA');
    expect(corta).toContain('$100,00');
  }
});
