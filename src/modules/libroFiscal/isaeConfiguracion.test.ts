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
});
