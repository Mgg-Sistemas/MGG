import { beforeEach, describe, expect, it, vi } from 'vitest';

const tablasFaltantes = new Set<string>([
  'retenciones_conceptos',
  'retencion_contraparte_perfiles',
  'retencion_contraparte_actividades',
  'retencion_clasificacion_codigos',
  'retencion_documentos',
  'retencion_agente_condiciones',
  'retencion_impuesto_versiones',
  'retencion_parametros',
  'retencion_documento_origenes',
  'retencion_documentos_por_origen',
]);

const columnasFaltantes = new Set<string>([
  'retenciones.rol',
  'retenciones.comprobante_periodo',
  'retenciones.empresa_id',
  'retenciones.declarada_at',
  'retenciones.valor_ut',
  'retenciones.updated_at',
  'retencion_config.retiene_municipal',
  'retencion_config.retiene_estadal',
  'retencion_config.alicuota_municipal',
  'retencion_impuestos.ente_id',
  'retencion_perfil_proveedor.licencia_estado',
  'retencion_perfil_proveedor.licencia_tipo',
  'retencion_perfil_proveedor.licencia_vence',
  'retencion_perfil_proveedor.licencia_ente',
  'retencion_perfil_proveedor.observacion',
  'retencion_perfil_proveedor.actividad_ordenanza',
  'retencion_perfil_proveedor.actividad_ente',
  'retencion_perfil_proveedor.actividad_descripcion',
]);

type Resp = { data: unknown; error: unknown };
const colasPorTabla = new Map<string, Resp[]>();
const llamadas: { tabla: string; metodos: unknown[][] }[] = [];

function encolar(tabla: string, resp: Resp) {
  const arr = colasPorTabla.get(tabla) ?? [];
  arr.push(resp);
  colasPorTabla.set(tabla, arr);
}

function consulta(tabla: string) {
  const reg = { tabla, metodos: [] as unknown[][] };
  llamadas.push(reg);
  let selectCols = '';

  const q: Record<string, unknown> = new Proxy({}, {
    get(_t, prop) {
      if (prop === 'then') {
        let resp: Resp;
        if (tablasFaltantes.has(tabla)) {
          resp = { data: null, error: { code: 'PGRST205', message: `Could not find the table 'public.${tabla}' in the schema cache` } };
        } else {
          const colKey = selectCols && selectCols !== '*' && !selectCols.includes(',') && !selectCols.includes('(')
            ? `${tabla}.${selectCols.trim()}`
            : '';
          if (colKey && columnasFaltantes.has(colKey)) {
            resp = { data: null, error: { code: '42703', message: `column ${colKey} does not exist` } };
          } else if (reg.metodos.some((m) => m[0] === 'limit' && m[1] === 0)) {
            resp = { data: [], error: null };
          } else {
            const arr = colasPorTabla.get(tabla);
            resp = arr?.shift() ?? { data: [], error: null };
          }
        }
        return (ok: (v: Resp) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(resp).then(ok, ko);
      }
      return (...args: unknown[]) => {
        if (prop === 'select' && typeof args[0] === 'string') selectCols = args[0];
        reg.metodos.push([prop, ...args]);
        return q;
      };
    },
  });
  return q;
}

const rpcMock = vi.fn();

vi.mock('@/shared/lib/supabase', () => ({
  supabase: {
    from: (tabla: string) => consulta(tabla),
    rpc: (...args: unknown[]) => rpcMock(...args),
    storage: { from: () => ({ upload: async () => ({ error: null }), createSignedUrl: async () => ({ data: { signedUrl: 'x' }, error: null }) }) },
  },
}));

import { multiEmpresaDisponible, olvidarDisponibilidad, r1Disponible } from './disponibilidad';
import { CONFIG_RETENCION_DEFECTO } from './retencionesCalculo';
import { guardarImpuesto } from './impuestos.repository';
import { registrarFactura } from './retencionFacturas.repository';
import { aEnte } from './entes.repository';
import {
  aValorCodigo,
  codigosDeEnte,
  corregirValorCodigo,
  crearCodigo,
  nuevoValorCodigo,
  r4Disponible,
} from './clasificaciones.repository';
import { agregarActividad, guardarPerfil } from './perfilesFiscales.repository';
import {
  aRetencion,
  adjuntarComprobante,
  consultarCorrelativoEstimado,
  corregirBaseRetencion,
  getConfigRetencion,
  guardarConfigRetencion,
  listConceptos,
  listRetenciones,
  registrarRetencion,
} from './retencionesFiscal.repository';

beforeEach(() => {
  colasPorTabla.clear();
  llamadas.length = 0;
  rpcMock.mockReset();
  olvidarDisponibilidad();
});

describe('esquema MGG end-to-end con disponibilidad real', () => {
  it('r1Disponible y multiEmpresaDisponible responden true con tablas nativas MGG', async () => {
    expect(await r1Disponible()).toBe(true);
    expect(await multiEmpresaDisponible()).toBe(true);
  });

  it('listConceptos consulta retencion_conceptos (singular) sin consultar retenciones_conceptos', async () => {
    encolar('retencion_conceptos', {
      data: [
        { id: 'c-1', tipo: 'islr', codigo: '001', nombre: 'Honorarios', sujeto: 'pj_domiciliada', porcentaje: 5, base_pct: 100, activo: true, orden: 1 },
      ],
      error: null,
    });
    encolar('config', { data: { value: { municipal_alicuota: 1, estadal_alicuota: 0.5 } }, error: null });
    const cs = await listConceptos(true);
    const llamadasReales = llamadas.filter((l) => !l.metodos.some((m) => m[0] === 'limit' && m[1] === 0));
    expect(llamadasReales.some((l) => l.tabla === 'retencion_conceptos')).toBe(true);
    expect(llamadasReales.some((l) => l.tabla === 'retenciones_conceptos')).toBe(false);
    expect(cs.some((c) => c.id === 'c-1' && c.porcentaje === 5)).toBe(true);
  });

  it('getConfigRetencion lee retencion_config para poblar régimen especial y datos base', async () => {
    encolar('retencion_config', {
      data: {
        id: true,
        rif: 'J-50221930-7',
        razon_social: 'Mineral Group Guayana C.A.',
        es_contribuyente_especial: true,
        pct_iva_general: 75,
        pct_iva_especial: 100,
        valor_ut: 43,
        pct_igtf: 3,
      },
      error: null,
    });
    encolar('config', { data: { value: {} }, error: null });
    const cfg = await getConfigRetencion();
    expect(cfg.rif).toBe('J-50221930-7');
    expect(cfg.esContribuyenteEspecial).toBe(true);
    expect(cfg.esAgenteRetencionIva).toBe(true);
    expect(cfg.valorUt).toBe(43);
  });

  it('listRetenciones carga filas MGG usando direccion/anulada y omite empresa_id si no existe en DB', async () => {
    encolar('retenciones', {
      data: [
        {
          id: 'ret-1',
          tipo: 'iva',
          direccion: 'practicada',
          estado: 'registrada',
          anulada: false,
          periodo: '202612',
          numero_comprobante: '20261200000001',
          factura_numero: '000456',
          base_imponible: 1000,
          monto_retenido: 120,
          moneda: 'Bs',
          contraparte_nombre: 'Suplidor Prueba',
          contraparte_rif: 'J-00000001-0',
          created_at: '2026-12-01T10:00:00Z',
        },
      ],
      error: null,
    });
    const res = await listRetenciones({ direccion: 'practicada', empresaId: 'empresa-mgg' });
    const queryReal = llamadas.find((l) => l.tabla === 'retenciones' && l.metodos.some((m) => m[0] === 'range'));
    expect(queryReal?.metodos).toContainEqual(['select', '*']);
    expect(queryReal?.metodos).toContainEqual(['eq', 'direccion', 'practicada']);
    expect(queryReal?.metodos).toContainEqual(['eq', 'anulada', false]);
    expect(queryReal?.metodos.some((m) => m[0] === 'eq' && m[1] === 'empresa_id')).toBe(false);
    expect(res).toHaveLength(1);
    expect(res[0]).toMatchObject({ tipo: 'iva', numeroComprobante: '20261200000001', montoRetenido: 120 });
  });

  it('listRetenciones aísla empresas secundarias cuando retenciones aún no tiene empresa_id', async () => {
    expect(await listRetenciones({ direccion: 'practicada', empresaId: 'empresa-golden-touch' })).toEqual([]);
  });

  it('aRetencion no confunde direccion="practicada" con contraparteDireccion', () => {
    const r = aRetencion({ id: 'r', tipo: 'islr', direccion: 'practicada', base_imponible: 100, monto_retenido: 5 });
    expect(r.direccion).toBe('practicada');
    expect(r.contraparteDireccion).toBeNull();
  });

  it('registrarRetencion en MGG omite valor_ut cuando retenciones no tiene esa columna', async () => {
    encolar('retenciones', { data: [], error: null }); // verificación de doble registro
    rpcMock.mockResolvedValueOnce({
      data: {
        id: 'ret-mgg-1',
        tipo: 'iva',
        direccion: 'practicada',
        estado: 'registrada',
        anulada: false,
        periodo: '202612',
        numero_comprobante: '20261200000001',
        factura_numero: '000456',
        base_imponible: 1000,
        monto_retenido: 120,
        moneda: 'Bs',
        contraparte_nombre: 'Suplidor Prueba',
        contraparte_rif: 'J-00000001-0',
      },
      error: null,
    });
    const res = await registrarRetencion(
      {
        tipo: 'iva',
        direccion: 'practicada',
        docKind: 'manual',
        contraparteRif: 'J-50221930-7',
        contraparteNombre: 'Suplidor Prueba',
        facturaNumero: '000456',
        facturaFecha: '2026-12-04',
        periodo: '202612',
        moneda: 'Bs',
        baseImponible: 1000,
        alicuota: 16,
        impuesto: 160,
        porcentaje: 75,
        montoRetenido: 120,
        actor: 'admin@mgg.com',
      },
      { ...CONFIG_RETENCION_DEFECTO, esAgenteRetencionIva: true, valorUt: 43 },
    );
    expect(res.id).toBe('ret-mgg-1');
    const [fn, params] = rpcMock.mock.calls[0] as [string, { p_datos: Record<string, unknown> }];
    expect(fn).toBe('retencion_registrar');
    expect('valor_ut' in params.p_datos).toBe(false);
  });

  it('adjuntarComprobante en MGG omite updated_at cuando retenciones no tiene esa columna', async () => {
    encolar('retenciones', { data: [{ id: 'ret-1' }], error: null });
    const file = new File(['%PDF-1.4'], 'factura.pdf', { type: 'application/pdf' });
    await adjuntarComprobante('ret-1', file, 'Factura');
    const up = llamadas.find((l) => l.tabla === 'retenciones' && l.metodos.some((m) => m[0] === 'update'));
    const patch = up?.metodos.find((m) => m[0] === 'update')?.[1] as Record<string, unknown>;
    expect(patch.comprobante_nombre).toBe('Factura · factura.pdf');
    expect('updated_at' in patch).toBe(false);
  });

  it('corregirBaseRetencion en MGG actualiza base_imponible y monto_retenido sin columnas de GT', async () => {
    encolar('retenciones', { data: [{ id: 'ret-1' }], error: null });
    await corregirBaseRetencion('ret-1', { base: 500, monto: 10, ivaMonto: 80, ivaAlicuota: 16, impuestoCausado: 10 });
    const up = llamadas.find((l) => l.tabla === 'retenciones' && l.metodos.some((m) => m[0] === 'update'));
    const patch = up?.metodos.find((m) => m[0] === 'update')?.[1] as Record<string, unknown>;
    expect(patch).toEqual({ base_imponible: 500, monto_retenido: 10, impuesto: 80, monto_iva_documento: 80, impuesto_causado: 10, alicuota: 16 });
  });

  it('guardarConfigRetencion omite retiene_municipal y retiene_estadal en retencion_config cuando faltan', async () => {
    encolar('config', { data: { value: {} }, error: null });
    encolar('config', { data: [{ key: 'retenciones.parametros' }], error: null });
    encolar('retencion_config', { data: [{ id: true }], error: null });
    encolar('retencion_empresas_receptoras', { data: [{ id: 'empresa-mgg' }], error: null });
    await guardarConfigRetencion({
      ...CONFIG_RETENCION_DEFECTO,
      municipio: 'Caroní',
      retieneMunicipal: true,
      alicuotaMunicipal: 2,
    });
    const upMgg = llamadas.find((l) => l.tabla === 'retencion_config' && l.metodos.some((m) => m[0] === 'upsert'));
    const filaMgg = upMgg?.metodos.find((m) => m[0] === 'upsert')?.[1] as Record<string, unknown>;
    expect(filaMgg.municipio).toBe('Caroní');
    expect('retiene_municipal' in filaMgg).toBe(false);
    expect('retiene_estadal' in filaMgg).toBe(false);
    expect('alicuota_municipal' in filaMgg).toBe(false);
  });

  it('guardarImpuesto en MGG persiste serieInicial, serieUltimoOtroSistema y formato AAAAMM8', async () => {
    encolar('retencion_impuestos', { data: [{ clave: 'iva' }], error: null });
    await guardarImpuesto(
      'IVA',
      { serieFormato: 'AAAAMM8', serieInicial: 315, serieUltimoOtroSistema: 314 },
      'Continuidad IVA desde 315',
    );
    const up = llamadas.find((l) => l.tabla === 'retencion_impuestos' && l.metodos.some((m) => m[0] === 'update'));
    const patch = up?.metodos.find((m) => m[0] === 'update')?.[1] as Record<string, unknown>;
    expect(patch).toMatchObject({
      serie_formato: 'AAAAMM8',
      serie_prefijo: 'AAAAMM',
      serie_largo: 8,
      serie_inicial: 315,
      serie_ultimo_otro_sistema: 314,
    });
  });

  it('consultarCorrelativoEstimado respeta serie_inicial y serie_ultimo_otro_sistema en MGG sin comprobantes previos', async () => {
    encolar('retencion_impuestos', {
      data: { clave: 'iva', serie_formato: 'AAAAMM8', serie_prefijo: 'AAAAMM', serie_inicial: 315, serie_ultimo_otro_sistema: 314 },
      error: null,
    });
    encolar('retenciones', { data: [], error: null });
    const iva = await consultarCorrelativoEstimado('iva', '202612');
    expect(iva).toMatchObject({ numero: 315, comprobante: '20261200000315', formato: 'AAAAMM8' });

    encolar('retencion_impuestos', {
      data: { clave: 'islr', serie_formato: 'AAAAMM8', serie_prefijo: 'AAAAMM', serie_inicial: 217, serie_ultimo_otro_sistema: 216 },
      error: null,
    });
    encolar('retenciones', { data: [], error: null });
    const islr = await consultarCorrelativoEstimado('islr', '202612');
    expect(islr).toMatchObject({ numero: 217, comprobante: '20261200000217', formato: 'AAAAMM8' });

    encolar('retencion_impuestos', {
      data: { clave: 'municipal', serie_formato: 'AAAAMM8', serie_prefijo: 'AAAAMM', serie_inicial: 169, serie_ultimo_otro_sistema: 168 },
      error: null,
    });
    encolar('retenciones', { data: [], error: null });
    const isae = await consultarCorrelativoEstimado('municipal', '202612');
    expect(isae).toMatchObject({ numero: 169, comprobante: '20261200000169', formato: 'AAAAMM8' });
  });

  it('registrarFactura en MGG conserva configFiscal (contribuyente especial / agente IVA) para ISLR + IVA', async () => {
    encolar('retenciones', { data: [], error: null }); // doble registro ISLR
    rpcMock.mockResolvedValueOnce({
      data: {
        id: 'ret-islr',
        tipo: 'islr',
        direccion: 'practicada',
        estado: 'registrada',
        anulada: false,
        periodo: '202612',
        numero_comprobante: '20261200000217',
        factura_numero: '020542',
        base_imponible: 1000,
        monto_retenido: 20,
        moneda: 'Bs',
        contraparte_nombre: 'IMEXPORT SOLUTIONS, C.A',
        contraparte_rif: 'J-41250321-9',
      },
      error: null,
    });
    encolar('retenciones', { data: [], error: null }); // doble registro IVA
    rpcMock.mockResolvedValueOnce({
      data: {
        id: 'ret-iva',
        tipo: 'iva',
        direccion: 'practicada',
        estado: 'registrada',
        anulada: false,
        periodo: '202612',
        numero_comprobante: '20261200000315',
        factura_numero: '020542',
        base_imponible: 1000,
        monto_retenido: 120,
        moneda: 'Bs',
        contraparte_nombre: 'IMEXPORT SOLUTIONS, C.A',
        contraparte_rif: 'J-41250321-9',
      },
      error: null,
    });

    const res = await registrarFactura(
      {
        direccion: 'practicada',
        docKind: 'manual',
        contraparteRif: 'J-41250321-9',
        contraparteNombre: 'IMEXPORT SOLUTIONS, C.A',
        facturaNro: '020542',
        facturaFecha: '2026-12-04',
        periodo: '202612',
        moneda: 'Bs',
        configFiscal: { ...CONFIG_RETENCION_DEFECTO, esContribuyenteEspecial: true, esAgenteRetencionIva: true },
        actor: 'admin@mgg.com',
      },
      [
        { tipo: 'islr', base: 1000, porcentaje: 2, monto: 20, ivaAlicuota: 16, ivaMonto: 160 },
        { tipo: 'iva', base: 1000, porcentaje: 75, monto: 120, ivaAlicuota: 16, ivaMonto: 160 },
      ],
    );
    expect(res.lineas.map((l) => l.numeroComprobante)).toEqual(['20261200000217', '20261200000315']);
    const [, islrRpcArgs] = rpcMock.mock.calls[0] as [string, { p_datos: Record<string, unknown> }];
    expect(islrRpcArgs.p_datos).toMatchObject({ alicuota: 16, impuesto: 160 });
  });

  it('aEnte infiere municipal/estadal/nacional y municipio Caroní en retencion_entes de MGG', () => {
    const caroni = aEnte({ ente: 'alcaldia_caroni', nombre: 'Alcaldía del Municipio Caroní', activo: true });
    expect(caroni).toMatchObject({ id: 'alcaldia_caroni', tipo: 'municipal', municipio: 'Caroní', estado: 'Bolívar', activo: true });
    const gob = aEnte({ ente: 'gobernacion_bolivar', nombre: 'Gobernación del Estado Bolívar', activo: true });
    expect(gob).toMatchObject({ id: 'gobernacion_bolivar', tipo: 'estadal', estado: 'Bolívar' });
    const seniat = aEnte({ ente: 'seniat', nombre: 'SENIAT', activo: true });
    expect(seniat).toMatchObject({ id: 'seniat', tipo: 'nacional' });
  });

  it('r4Disponible y codigosDeEnte funcionan con retencion_clasificaciones + retencion_clasificacion_filas de MGG', async () => {
    expect(await r4Disponible()).toBe(true);
    encolar('retencion_clasificaciones', { data: [{ id: 'cl-caroni' }], error: null });
    encolar('retencion_clasificacion_filas', {
      data: [{
        id: 'fl-1',
        clasificacion_id: 'cl-caroni',
        codigo: '3.3.21',
        descripcion: 'Comercio de repuestos',
        sujeto: null,
        pct: 3,
        base_pct: 100,
        vigente_desde: '2026-01-01',
        activo: true,
        oculto: false,
      }],
      error: null,
    });
    const codigos = await codigosDeEnte('alcaldia_caroni');
    expect(codigos).toHaveLength(1);
    expect(codigos[0]).toMatchObject({ codigo: '3.3.21', descripcion: 'Comercio de repuestos' });
    expect(codigos[0].valores[0]).toMatchObject({ pct: 3, basePct: 100, desde: '2026-01-01' });
  });

  it('guardarPerfil y agregarActividad persisten en retencion_perfil_proveedor omitiendo columnas opcionales ausentes', async () => {
    encolar('retencion_perfil_proveedor', { data: null, error: null });
    encolar('retencion_perfil_proveedor', { data: null, error: null });
    await guardarPerfil('prov-1', {
      tipoPersona: 'juridica',
      residente: true,
      tipoContribuyente: 'ordinario',
      esAgenteRetencion: true,
      licenciaEstado: 'vigente',
      licenciaNumero: '030033600',
      licenciaTipo: 'Permanente',
      numeroId: 'ID-77',
    }, '2026-12-09', 'Alta');
    const insPerfil = llamadas.find((l) => l.tabla === 'retencion_perfil_proveedor' && l.metodos.some((m) => m[0] === 'insert'))?.metodos.find((m) => m[0] === 'insert')?.[1] as Record<string, unknown>;
    expect(insPerfil).toMatchObject({
      proveedor_id: 'prov-1',
      persona: 'pj_domiciliada',
      sujeto_100_portal: true,
      licencia_actividad: '030033600',
      numero_id: 'ID-77',
    });
    expect('licencia_tipo' in insPerfil).toBe(false);

    encolar('retencion_perfil_proveedor', { data: { proveedor_id: 'prov-1' }, error: null });
    encolar('retencion_perfil_proveedor', { data: null, error: null });
    await agregarActividad('prov-1', { ciiuCodigo: '5110', enteId: 'alcaldia_caroni', ordenanzaCodigo: '3.3.21', principal: true });
    const updAct = llamadas.find((l) => l.tabla === 'retencion_perfil_proveedor' && l.metodos.some((m) => m[0] === 'update'))?.metodos.find((m) => m[0] === 'update')?.[1] as Record<string, unknown>;
    expect(updAct).toMatchObject({ actividad_codigo: '5110' });
    expect('actividad_ordenanza' in updAct).toBe(false);
  });

  it('clasificaciones MGG cumple CHECKs de minimo_unidad minúsculas, XOR pct/tarifa_id y traduce sujeto', async () => {
    const val = aValorCodigo({
      id: 'v-1',
      clasificacion_id: 'cl-1',
      sujeto: 'pj_domiciliada',
      pct: 2,
      base_pct: 100,
      minimo: 12,
      minimo_unidad: 'mmv',
      vigente_desde: '2026-01-01',
    });
    expect(val).toMatchObject({ sujeto: 'PJD', pct: 2, minimo: 12, minimoUnidad: 'MMV' });

    encolar('retencion_clasificacion_filas', { data: [{ id: 'f-new' }], error: null });
    const nuevoId = await crearCodigo('cl-1', { codigo: '2.1.01', descripcion: 'Industria de la carne' });
    expect(nuevoId).toBe('f-new');
    const insCod = llamadas.find((l) => l.tabla === 'retencion_clasificacion_filas' && l.metodos.some((m) => m[0] === 'insert'))?.metodos.find((m) => m[0] === 'insert')?.[1] as Record<string, unknown>;
    expect(insCod).toMatchObject({ clasificacion_id: 'cl-1', codigo: '2.1.01', pct: 0, tarifa_id: null, base_pct: 100 });

    llamadas.length = 0;
    encolar('retencion_clasificacion_filas', {
      data: { id: 'f-new', clasificacion_id: 'cl-1', codigo: '2.1.01', descripcion: 'Industria de la carne', sujeto: null, pct: 0, minimo: null, tarifa_id: null },
      error: null,
    });
    encolar('retencion_clasificacion_filas', { data: [{ id: 'f-new' }], error: null });
    await nuevoValorCodigo(
      'f-new',
      { sujeto: 'PJD', pct: 1, basePct: 100, minimo: 12, minimoUnidad: 'MMV', sustraendoFactor: null, tarifaId: null, fuente: 'Gaceta 018/2024', nota: null },
      '2024-02-02',
      'Carga inicial',
    );
    const updVal = llamadas.find((l) => l.tabla === 'retencion_clasificacion_filas' && l.metodos.some((m) => m[0] === 'update'))?.metodos.find((m) => m[0] === 'update')?.[1] as Record<string, unknown>;
    expect(updVal).toMatchObject({ sujeto: 'pj_domiciliada', pct: 1, tarifa_id: null, minimo: 12, minimo_unidad: 'mmv' });

    llamadas.length = 0;
    encolar('retencion_clasificacion_filas', { data: [{ id: 'f-new' }], error: null });
    await corregirValorCodigo(
      'f-new',
      { sujeto: 'PJD', pct: null, basePct: 100, minimo: 5, minimoUnidad: 'UT', sustraendoFactor: null, tarifaId: 'tar-1', fuente: 'Gaceta', nota: null },
      'Ajuste tarifa',
    );
    const corrVal = llamadas.find((l) => l.tabla === 'retencion_clasificacion_filas' && l.metodos.some((m) => m[0] === 'update'))?.metodos.find((m) => m[0] === 'update')?.[1] as Record<string, unknown>;
    expect(corrVal).toMatchObject({ pct: null, tarifa_id: 'tar-1', minimo: 5, minimo_unidad: 'ut' });
  });
});
