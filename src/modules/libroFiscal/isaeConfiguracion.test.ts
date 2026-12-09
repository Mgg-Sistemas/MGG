import { beforeEach, describe, expect, it, vi } from 'vitest';

const respuestas: { data: unknown; error: unknown }[] = [];
vi.mock('./disponibilidad', () => ({
  tablaDisponible: async (t: string) =>
    t === 'retencion_empresas_receptoras' || t === 'retencion_config',
  hayColumna: async () => false,
  regimenPorEmpresaDisponible: async () => false,
}));
vi.mock('@/shared/lib/supabase', () => ({
  supabase: {
    from: (tabla: string) => {
      const respuesta = respuestas.find((r) => (r as { tabla?: string }).tabla === tabla) ?? respuestas.shift();
      const consulta: object = new Proxy(
        {},
        {
          get: (_obj, key) =>
            key === 'then'
              ? (resolve: (r: unknown) => unknown) => Promise.resolve(respuesta ?? { data: null, error: null }).then(resolve)
              : () => consulta,
        },
      );
      return consulta;
    },
  },
}));

import { conceptosLocales, getConfigRetencion } from './retencionesFiscal.repository';
import { calcularRetencionLocal, conceptoConAlicuotaEmpresa, configDesdeFicha } from './retencionesCalculo';
import {
  conceptoIdParaActividadProveedor,
  fusionarConceptosConOrdenanza,
  type ConceptoOrdenanza,
} from './clasificaciones.repository';
import { reglaUsaClasificacion } from './probarRegla';

beforeEach(() => {
  respuestas.length = 0;
});

describe('ISAE usa la tarifa que se ve en la ficha fiscal (MGG)', () => {
  it('MGG lee alicuota_municipal y municipio de su ficha aunque el catálogo general tenga cero', async () => {
    respuestas.push(
      { data: null, error: null }, // retencion_config
      { data: { value: { municipal_alicuota: 0 } }, error: null }, // parametros
      { data: { alicuota_municipal: 1.5, municipio: 'Caroní' }, error: null }, // retencion_empresas_receptoras
    );
    const config = await getConfigRetencion();
    const concepto = conceptoConAlicuotaEmpresa(conceptosLocales({ municipal_alicuota: 0 })[0], config);
    expect(concepto).toMatchObject({ porcentaje: 1.5, nombre: 'ISAE · Caroní' });
    expect(calcularRetencionLocal({ montoPago: 1000, concepto }, 'municipal').montoRetenido).toBe(15);
    // Otra empresa conserva su tarifa local, sin heredar la de MGG.
    const otra = configDesdeFicha(config, {
      rif: 'J000000000',
      nombre: 'Otra empresa',
      alicuotaMunicipal: 2,
      municipio: 'Otro municipio',
    });
    expect(conceptoConAlicuotaEmpresa(concepto, otra)).toMatchObject({ porcentaje: 2, nombre: 'ISAE · Otro municipio' });
  });

  it('MGG en Caroní resuelve 2 % por defecto si municipal_alicuota aún está en 0 y la ficha no fijó otra tasa', async () => {
    respuestas.push(
      { data: null, error: null }, // retencion_config
      { data: { value: { municipal_alicuota: 0, municipio: 'Caroní', retiene_municipal: true } }, error: null }, // config
      { data: { alicuota_municipal: null, municipio: 'Caroní' }, error: null }, // retencion_empresas_receptoras
    );
    const config = await getConfigRetencion();
    const concepto = conceptoConAlicuotaEmpresa(conceptosLocales({ municipal_alicuota: 0, municipio: 'Caroní' })[0], config);
    expect(config.alicuotaMunicipal).toBe(2);
    expect(concepto).toMatchObject({ porcentaje: 2, nombre: 'ISAE · Caroní' });
    expect(calcularRetencionLocal({ montoPago: 1000, concepto }, 'municipal').montoRetenido).toBe(20);
  });

  it('conceptoConAlicuotaEmpresa no pisa un concepto municipal activo (2 %) con un 0 residual', () => {
    const catalogoActivo = { tipo: 'municipal', nombre: 'ISAE', porcentaje: 2 };
    expect(conceptoConAlicuotaEmpresa(catalogoActivo, { alicuotaMunicipal: 0, municipio: 'Caroní' }))
      .toMatchObject({ porcentaje: 2, nombre: 'ISAE · Caroní' });
  });

  it('respeta la alícuota real de una actividad de ordenanza (0.25% - 5%) sin pisarla con el 2% global', () => {
    const licores: ConceptoOrdenanza = {
      id: 'ordenanza:licores',
      tipo: 'municipal',
      codigo: '3.2.03.01',
      nombre: 'Detal de bebidas alcohólicas',
      sujeto: 'todos',
      porcentaje: 5,
      basePct: 100,
      aplicaSustraendo: false,
      baseMinimaUt: 0,
      fundamento: 'Gaceta Municipal Caroní',
      activo: true,
      orden: 1,
      esActividadOrdenanza: true,
    };
    const ajustado = conceptoConAlicuotaEmpresa(licores, { alicuotaMunicipal: 2, municipio: 'Caroní' });
    expect(ajustado?.porcentaje).toBe(5);
    expect(calcularRetencionLocal({ montoPago: 1000, concepto: ajustado }, 'municipal')).toMatchObject({
      porcentaje: 5,
      montoRetenido: 50,
    });
  });

  it('preselecciona el concepto de ordenanza según la actividad económica del proveedor', () => {
    const generico = {
      id: 'gen-isae',
      tipo: 'municipal' as const,
      codigo: 'ISAE',
      nombre: 'ISAE · Impuesto sobre Actividades Económicas',
      sujeto: 'todos' as const,
      porcentaje: 2,
      basePct: 100,
      aplicaSustraendo: false,
      baseMinimaUt: 0,
      fundamento: 'Ordenanza',
      activo: true,
      orden: 1,
    };
    const ordenanza: ConceptoOrdenanza[] = [
      {
        id: 'ordenanza:construccion',
        tipo: 'municipal',
        codigo: '3.2.09.01',
        nombre: 'Detal de materiales y productos para la construcción',
        sujeto: 'todos',
        porcentaje: 2,
        basePct: 100,
        aplicaSustraendo: false,
        baseMinimaUt: 0,
        fundamento: 'Ordenanza Caroní',
        activo: true,
        orden: 1,
        esActividadOrdenanza: true,
      },
      {
        id: 'ordenanza:alimentos',
        tipo: 'municipal',
        codigo: '3.3.01',
        nombre: 'Servicio de alimentos y bebidas preparados',
        sujeto: 'todos',
        porcentaje: 3.5,
        basePct: 100,
        aplicaSustraendo: false,
        baseMinimaUt: 0,
        fundamento: 'Ordenanza Caroní',
        activo: true,
        orden: 2,
        esActividadOrdenanza: true,
      },
    ];
    const fusion = fusionarConceptosConOrdenanza([generico], ordenanza);
    expect(fusion).toHaveLength(3);
    const idSel = conceptoIdParaActividadProveedor(fusion, 'municipal', [
      {
        id: 'act-1',
        proveedorId: 'prov-1',
        ciiuCodigo: null,
        enteId: 'alcaldia_caroni',
        ordenanzaCodigo: '3.3.01',
        descripcion: 'Servicio de alimentos y bebidas preparados',
        principal: true,
        desde: '2024-02-02',
        hasta: null,
        activa: true,
        nota: null,
      },
    ]);
    expect(idSel).toBe('ordenanza:alimentos');
    expect(conceptoIdParaActividadProveedor(fusion, 'municipal', [])).toBeNull();
  });

  it('reglaUsaClasificacion distingue reglas con clasificador vs reglas planas', () => {
    expect(reglaUsaClasificacion({
      pasos: [{ paso: 4, operacion: 'clasificacion', valores: { clasificacion: 'isae_caroni' } }],
      condiciones: [],
    })).toBe(true);
    expect(reglaUsaClasificacion({
      pasos: [{ paso: 4, operacion: 'porcentaje', valores: { porcentaje: 2 } }],
      condiciones: [],
    })).toBe(false);
  });
});
