import { beforeEach, describe, expect, it, vi } from 'vitest';

const cola: Array<{ data: unknown; error: unknown }> = [];
const llamadas: { tabla: string; metodos: unknown[][] }[] = [];
const rpc = vi.fn();
let conR8 = true;
const faltanCols = new Set<string>();

function consulta(tabla: string) {
  const reg = { tabla, metodos: [] as unknown[][] };
  llamadas.push(reg);
  const resp = cola.shift() ?? { data: [], error: null };
  const q: Record<string, unknown> = new Proxy({}, {
    get(_t, prop) {
      if (prop === 'then') return (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(resp).then(ok, ko);
      return (...args: unknown[]) => { reg.metodos.push([prop, ...args]); return q; };
    },
  });
  return q;
}

vi.mock('@/shared/lib/supabase', () => ({ supabase: { from: (t: string) => consulta(t), rpc: (...a: unknown[]) => rpc(...a) } }));
vi.mock('./disponibilidad', () => ({
  tablaDisponible: async () => conR8,
  columnaDisponible: async (t: string, c: string) => !faltanCols.has(`${t}.${c}`),
}));

import { aplicarFormato, columnasCatalogo, columnasFabrica, faltaEnFormato, ROTULOS_FABRICA, textosFabrica } from './formatoComprobante';
import { aFormato, corregirFormato, filaContenido, formatoParaImprimir, nuevaVersionFormato, volverAFabrica } from './formatos.repository';
import { montoExentoColumna, montoSinDerechoColumna, valoresDeColumnas } from './comprobanteRetencionPdf';
import { retencionDeMuestra } from './formatoMuestra';

beforeEach(() => { cola.length = 0; llamadas.length = 0; rpc.mockReset(); conR8 = true; faltanCols.clear(); });

const contenido = { orientacion: 'vertical' as const, textos: { encabezado: 'TÍTULO PROPIO', nota_legal: '', pie: '' }, rotulos: { total: 'TOTAL' }, columnas: [] };

describe('formato del comprobante (R8): lo que no trae la versión es de fábrica', () => {
  it('sin versión, o «de fábrica», el diseño de siempre (horizontal, columnas del impuesto)', () => {
    const f = aplicarFormato('iva', null);
    expect(f.orientacion).toBe('horizontal');
    expect(f.textos).toEqual(textosFabrica('iva'));
    expect(f.columnas.map((c) => c.campo)).toEqual(columnasFabrica('iva').map((c) => c.campo));
    expect(aplicarFormato('islr', { deFabrica: true, textos: { encabezado: 'x' } }).textos.encabezado).toBe(textosFabrica('islr').encabezado);
  });

  it('textos y rótulos propios; vacío = de fábrica', () => {
    const f = aplicarFormato('iva', { orientacion: 'vertical', textos: { encabezado: 'MI TÍTULO' }, rotulos: { total: 'TOTAL', periodo: '  ' } });
    expect(f.orientacion).toBe('vertical');
    expect(f.textos.encabezado).toBe('MI TÍTULO');
    expect(f.textos.pie).toBe(textosFabrica('iva').pie);
    expect(f.rotulos.total).toBe('TOTAL');
    expect(f.rotulos.periodo).toBe('PERIODO FISCAL');
  });

  it('columnas: rótulo, ocultar, orden y ancho; una columna que no es del impuesto se ignora', () => {
    const f = aplicarFormato('islr', { columnas: [
      { campo: 'concepto', visible: false },
      { campo: 'monto', rotulo: 'RETENIDO', orden: 0, ancho: 90 },
      { campo: 'alicuota', visible: true },
    ] });
    expect(f.columnas.map((c) => c.campo)).toEqual(['monto', 'factura', 'fecha', 'control', 'concepto_codigo', 'total_factura', 'exento', 'base', 'causado', 'sustraendo', 'pct']);
    expect(f.columnas[0]).toMatchObject({ rotulo: 'RETENIDO', ancho: 90 });
  });

  it('la tabla del PDF tiene un valor para cada columna posible', () => {
    const v = valoresDeColumnas(retencionDeMuestra('islr', '2026-10-21'));
    for (const c of [...columnasFabrica('iva'), ...columnasFabrica('islr')]) expect(v[c.campo]).toBeDefined();
  });

  it('G.O. 43.484: impuesto causado en IVA e ISLR, campo manual aparte y leyenda configurable vacía', () => {
    expect(columnasFabrica('iva').map((c) => c.campo)).toEqual([
      'operacion', 'fecha', 'factura', 'control', 'nd', 'nc', 'clase', 'afectada',
      'total_factura', 'exento', 'base', 'alicuota', 'iva', 'monto',
    ]);
    expect(columnasFabrica('iva').map((c) => [c.campo, c.rotulo])).toContainEqual(['total_factura', 'MONTO TOTAL FACTURA']);
    expect(columnasFabrica('iva').map((c) => [c.campo, c.rotulo])).toContainEqual(['iva', 'IMPUESTO IVA']);
    expect(columnasFabrica('iva').map((c) => [c.campo, c.rotulo])).toContainEqual(['monto', 'IMPUESTO RETENIDO']);
    expect(columnasFabrica('iva').map((c) => [c.campo, c.rotulo])).toContainEqual(['exento', 'MONTO EXENTO']);
    expect(columnasCatalogo('iva').find((c) => c.campo === 'sin_derecho')).toMatchObject({ campo: 'sin_derecho', visible: false });
    expect(columnasFabrica('islr').map((c) => [c.campo, c.rotulo])).toContainEqual(['concepto_codigo', 'CODIGO']);
    expect(columnasFabrica('islr').map((c) => [c.campo, c.rotulo])).toContainEqual(['total_factura', 'TOTAL FACTURA']);
    expect(columnasFabrica('islr').map((c) => [c.campo, c.rotulo])).toContainEqual(['causado', 'IMPUESTO IVA']);
    expect(valoresDeColumnas(retencionDeMuestra('islr', '2026-10-21')).concepto_codigo).toBe('055');
    expect(ROTULOS_FABRICA).toMatchObject({ correlativo: 'CORRELATIVO N°', fecha_entrega: 'FECHA DE ENTREGA' });
    expect(textosFabrica('iva').leyenda_art19).toBe('');
    expect(textosFabrica('iva').nota_legal).toContain('43.171');
    const muestra = retencionDeMuestra('islr', '2026-10-21');
    const v = valoresDeColumnas(muestra);
    expect(v.causado).toBe('Bs 0,00');
    expect(valoresDeColumnas({ ...muestra, facturaTotal: 1160, impuesto: 160 }).causado).toBe('Bs 160,00');
    expect(v.total_factura).toBe('Bs 1.000,00');
    expect(valoresDeColumnas({ ...muestra, facturaTotal: null }).total_factura).toBe('—');
    const iva = retencionDeMuestra('iva', '2026-10-21');
    expect(valoresDeColumnas({ ...iva, impuesto: 160, impuestoCausado: 161 }).iva).toBe('Bs 161,00');
  });

  it('IVA: factura, nota de débito y nota de crédito ocupan columnas distintas', () => {
    const factura = retencionDeMuestra('iva', '2026-10-21');
    expect(valoresDeColumnas(factura)).toMatchObject({ factura: '000123', nd: '—', nc: '—', clase: '01-reg' });
    const nd = valoresDeColumnas({ ...factura, facturaNumero: 'ND-0007', tipoDocumento: 'nota_debito', facturaAfectadaNro: 'F-0001' });
    expect(nd).toMatchObject({ factura: '—', nd: 'ND-0007', nc: '—', afectada: 'F-0001', clase: '01-reg' });
    const nc = valoresDeColumnas({ ...factura, facturaNumero: 'NC-0008', tipoDocumento: 'nota_credito', facturaAfectadaNro: 'F-0002' });
    expect(nc).toMatchObject({ factura: '—', nd: '—', nc: 'NC-0008', afectada: 'F-0002', clase: '01-reg' });
    expect(nc.monto).toContain('-');
  });

  it('antes de guardar: fecha entre 2000 y 2100, motivo, al menos una columna visible con rótulo, ancho > 0', () => {
    const cols = columnasFabrica('iva');
    expect(faltaEnFormato({ desde: '2026-10-21', motivo: 'm', columnas: cols })).toBeNull();
    expect(faltaEnFormato({ desde: '1999-12-31', motivo: 'm', columnas: cols })).toMatch(/2000 y 2100/);
    expect(faltaEnFormato({ desde: '2026-10-21', motivo: ' ', columnas: cols })).toMatch(/motivo/);
    expect(faltaEnFormato({ desde: '2026-10-21', motivo: 'm', columnas: cols.map((c) => ({ ...c, visible: false })) })).toMatch(/al menos una columna/);
    expect(faltaEnFormato({ desde: '2026-10-21', motivo: 'm', columnas: [{ ...cols[0], rotulo: ' ' }] })).toMatch(/necesita un rótulo/);
    expect(faltaEnFormato({ desde: '2026-10-21', motivo: 'm', columnas: [{ ...cols[0], ancho: 0 }] })).toMatch(/ancho/);
  });
});

describe('formatos en la base (R8)', () => {
  it('el contenido va sin vacíos: textos y rótulos como objeto o null, columnas como lista o null', () => {
    const f = filaContenido(contenido);
    expect(f.textos).toEqual({ encabezado: 'TÍTULO PROPIO' });
    expect(f.rotulos).toEqual({ total: 'TOTAL' });
    expect(f.columnas).toBeNull();
  });

  it('versión nueva: INSERT con impuesto en mayúsculas, documento, desde y motivo; exige fila', async () => {
    cola.push({ data: [{ id: 'f-2' }], error: null });
    expect(await nuevaVersionFormato('IVA', 'comprobante', '2026-11-01', 'Cambio de providencia', contenido)).toBe('f-2');
    expect(llamadas[0].tabla).toBe('retencion_formatos');
    expect(llamadas[0].metodos.find((m) => m[0] === 'insert')?.[1]).toMatchObject({ impuesto_clave: 'IVA', documento: 'comprobante', desde: '2026-11-01', motivo: 'Cambio de providencia', orientacion: 'vertical' });
    cola.push({ data: [], error: null });
    await expect(nuevaVersionFormato('IVA', 'comprobante', '2026-11-01', 'm', contenido)).rejects.toThrow('sin permiso');
  });

  it('una fecha que no va después de la vigente: el texto de la base, con la fecha', async () => {
    cola.push({ data: null, error: { code: 'P0001', message: 'RET_FORMATO_DESDE: la versión nueva del formato tiene que empezar después del 01/10/2026. Para corregir la vigente, edítela.' } });
    await expect(nuevaVersionFormato('IVA', 'comprobante', '2026-09-01', 'm', contenido)).rejects.toThrow('después del 01/10/2026');
  });

  it('corregir = UPDATE de la vigente con motivo (nunca borra); volver a fábrica = INSERT de_fabrica', async () => {
    cola.push({ data: [{ id: 'f-1' }], error: null });
    await corregirFormato('f-1', '2026-10-01', 'Error de tipeo', contenido);
    expect(llamadas[0].metodos.map((m) => m[0])).toEqual(['update', 'eq', 'select']);
    cola.push({ data: [{ id: 'f-3' }], error: null });
    await volverAFabrica('ISLR', 'comprobante', '2026-12-01', 'Se vuelve al oficial');
    expect(llamadas[1].metodos.find((m) => m[0] === 'insert')?.[1]).toMatchObject({ impuesto_clave: 'ISLR', de_fabrica: true });
  });

  it('columnasFabrica incluye exento en IVA e ISLR y columnasCatalogo ofrece concepto oculto por defecto en IVA', () => {
    expect(columnasFabrica('iva').some((c) => c.campo === 'exento' && c.visible)).toBe(true);
    expect(columnasFabrica('islr').some((c) => c.campo === 'exento' && c.visible)).toBe(true);
    const aplicadoIslr = aplicarFormato('islr', { columnas: [{ campo: 'exento', visible: true, rotulo: 'EXENTO', orden: 5 }] });
    expect(aplicadoIslr.columnas.some((c) => c.campo === 'exento' && c.visible)).toBe(true);
    const catIva = columnasCatalogo('iva').find((c) => c.campo === 'concepto');
    expect(catIva).toMatchObject({ campo: 'concepto', visible: false });
  });

  it('montoExentoColumna y montoSinDerechoColumna unifican exento y sinDerechoCreditoIva sin doble conteo', () => {
    expect(montoExentoColumna({ exento: 50, sinDerechoCreditoIva: 0 })).toBe(50);
    expect(montoExentoColumna({ exento: 0, sinDerechoCreditoIva: 40 })).toBe(40);
    expect(montoSinDerechoColumna({ exento: 50, sinDerechoCreditoIva: 0 })).toBe(50);
    expect(montoSinDerechoColumna({ exento: 50, sinDerechoCreditoIva: 30 })).toBe(30);
    const muestra = retencionDeMuestra('iva', '2026-10-21');
    const v = valoresDeColumnas({ ...muestra, exento: 25, sinDerechoCreditoIva: 0 });
    expect(v.sin_derecho).toBe('Bs 25,00');
    expect(v.exento).toBe('Bs 25,00');
  });

  it('para imprimir: la vigente a la fecha del comprobante; si no hay, la de hoy; sin R8 o con error, de fábrica', async () => {
    rpc.mockResolvedValueOnce({ data: [], error: null });
    rpc.mockResolvedValueOnce({ data: [{ id: 'f-hoy', documento: 'comprobante', desde: '2026-10-21', orientacion: 'vertical', motivo: 'm' }], error: null });
    const f = await formatoParaImprimir('IVA', '2026-01-15', '2026-10-21');
    expect(f?.id).toBe('f-hoy');
    expect(rpc.mock.calls[0]).toEqual(['retencion_formato_vigente', { p_impuesto: 'IVA', p_documento: 'comprobante', p_fecha: '2026-01-15' }]);
    rpc.mockResolvedValueOnce({ data: null, error: { code: 'XX000', message: 'falla' } });
    expect(await formatoParaImprimir('IVA', '2026-10-21', '2026-10-21')).toBeNull();
    conR8 = false;
    expect(await formatoParaImprimir('IVA', '2026-10-21', '2026-10-21')).toBeNull();
  });

  it('MGG v2 (definicion + papel carta + textos array + retencion_formato_campos): guarda y normaliza ida y vuelta', async () => {
    faltanCols.add('retencion_formatos.columnas');
    faltanCols.add('retencion_formatos.desde');
    faltanCols.add('retencion_formatos.impuesto_clave');
    faltanCols.add('retencion_formatos.hasta');
    rpc.mockResolvedValueOnce({
      data: ['factura_numero', 'base_imponible', 'monto_retenido', 'impuesto', 'monto_total_documento'],
      error: null,
    }); // leerCamposImprimiblesMgg
    cola.push({ data: null, error: null }); // cerrarSolapamientosMgg anterior
    cola.push({ data: null, error: null }); // cerrarSolapamientosMgg futuro
    cola.push({ data: [{ id: 'mgg-fmt-1' }], error: null }); // insert
    const contenidoMgg = {
      ...contenido,
      columnas: [
        { campo: 'factura', rotulo: 'DOCUMENTO', visible: true, orden: 1, ancho: null },
        { campo: 'base', rotulo: 'BASE IMPONIBLE', visible: true, orden: 2, ancho: null },
        { campo: 'causado', rotulo: 'IMPUESTO CAUSADO', visible: true, orden: 3, ancho: null },
        { campo: 'total_factura', rotulo: 'TOTAL FACTURA', visible: true, orden: 4, ancho: null },
        { campo: 'monto', rotulo: 'MONTO RETENIDO', visible: true, orden: 5, ancho: null },
      ],
    };
    const id = await nuevaVersionFormato('ISLR', 'comprobante', '2026-12-09', 'Formato corporativo', contenidoMgg);
    expect(id).toBe('mgg-fmt-1');
    const ins = llamadas.find((l) => l.metodos.some((m) => m[0] === 'insert'))?.metodos.find((m) => m[0] === 'insert')?.[1] as Record<string, unknown>;
    expect(ins).toMatchObject({
      impuesto: 'islr',
      documento: 'comprobante',
      vigente_desde: '2026-12-09',
      motivo: 'Formato corporativo',
      fuente: 'Formato corporativo',
      de_fabrica: false,
      activo: true,
    });
    expect(ins.columnas).toBeUndefined();
    expect(ins.impuesto_clave).toBeUndefined();
    expect(ins.definicion).toMatchObject({
      orientacion: 'vertical',
      papel: 'carta',
      textos: { encabezado: ['TÍTULO PROPIO'] },
      rotulos: { total: 'TOTAL' },
      columnas: [
        { campo: 'factura_numero', rotulo: 'DOCUMENTO', visible: true, orden: 1, ancho: null },
        { campo: 'base_imponible', rotulo: 'BASE IMPONIBLE', visible: true, orden: 2, ancho: null },
        { campo: 'impuesto', rotulo: 'IMPUESTO CAUSADO', visible: true, orden: 3, ancho: null },
        { campo: 'monto_total_documento', rotulo: 'TOTAL FACTURA', visible: true, orden: 4, ancho: null },
        { campo: 'monto_retenido', rotulo: 'MONTO RETENIDO', visible: true, orden: 5, ancho: null },
      ],
    });
    const leido = aFormato({ ...ins, id: 'mgg-fmt-1' });
    expect(leido.textos?.encabezado).toBe('TÍTULO PROPIO');
    expect(leido.columnas?.map((c) => c.campo)).toEqual(['factura', 'base', 'causado', 'total_factura', 'monto']);
  });

  it('ISAE municipal incluye las 14 columnas de ordenanza (incluido CODIGO ACTIVIDAD) y mapea contraparte_actividad_codigo en MGG', async () => {
    expect(columnasFabrica('municipal').map((c) => c.campo)).toEqual([
      'operacion', 'fecha', 'factura', 'control', 'nd', 'nc', 'clase', 'afectada',
      'total_factura', 'sin_derecho', 'base', 'pct', 'actividad_codigo', 'monto',
    ]);
    const muestraMun = retencionDeMuestra('municipal', '2026-12-09');
    expect(valoresDeColumnas(muestraMun).actividad_codigo).toBe('3.3.21');

    faltanCols.add('retencion_formatos.columnas');
    faltanCols.add('retencion_formatos.desde');
    faltanCols.add('retencion_formatos.impuesto_clave');
    faltanCols.add('retencion_formatos.hasta');
    rpc.mockResolvedValueOnce({
      data: ['operacion_numero', 'factura_fecha', 'factura_numero', 'base_imponible', 'porcentaje', 'contraparte_actividad_codigo', 'monto_retenido'],
      error: null,
    });
    cola.push({ data: null, error: null });
    cola.push({ data: null, error: null });
    cola.push({ data: [{ id: 'mgg-mun-1' }], error: null });
    const colsMun = [
      { campo: 'operacion', rotulo: 'OPER No.', visible: true, orden: 1, ancho: null },
      { campo: 'actividad_codigo', rotulo: 'CODIGO ACTIVIDAD', visible: true, orden: 2, ancho: null },
      { campo: 'monto', rotulo: 'IMPUESTO MUNICIPAL RETENIDO', visible: true, orden: 3, ancho: null },
    ];
    await nuevaVersionFormato('MUNICIPAL', 'comprobante', '2026-12-09', 'Ordenanza Caroní', { ...contenido, columnas: colsMun });
    const ins = llamadas.find((l) => l.metodos.some((m) => m[0] === 'insert'))?.metodos.find((m) => m[0] === 'insert')?.[1] as Record<string, unknown>;
    expect(ins.impuesto).toBe('municipal');
    expect((ins.definicion as Record<string, unknown>).columnas).toMatchObject([
      { campo: 'operacion_numero', rotulo: 'OPER No.' },
      { campo: 'contraparte_actividad_codigo', rotulo: 'CODIGO ACTIVIDAD' },
      { campo: 'monto_retenido', rotulo: 'IMPUESTO MUNICIPAL RETENIDO' },
    ]);
    const leido = aFormato({ ...ins, id: 'mgg-mun-1' });
    expect(leido.columnas?.map((c) => c.campo)).toEqual(['operacion', 'actividad_codigo', 'monto']);
  });
});
