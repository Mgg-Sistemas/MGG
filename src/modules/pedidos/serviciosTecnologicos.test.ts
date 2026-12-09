import { describe, expect, it } from 'vitest';
import { validarPagoTecnologico } from './serviciosTecnologicos';

describe('validarPagoTecnologico', () => {
  const digitalOcean = {
    proveedor_nombre: 'PROVEEDOR DE SERVICIO - SERVIDORES (DIGITAL OCEANS)',
    descripcion: 'SERVIDOR DIGITAL OCEANS',
  };
  const supabaseServ = {
    proveedor_nombre: 'PROVEEDOR DE SERVICIO - BASE DE DATOS (SUPABASE)',
    descripcion: 'BASE DE DATOS SUPABASE',
  };

  it('permite pagar servicios tecnológicos (DigitalOcean y Supabase) en USD y USDT', () => {
    expect(() => validarPagoTecnologico(digitalOcean, ['USD'])).not.toThrow();
    expect(() => validarPagoTecnologico(digitalOcean, ['USDT'])).not.toThrow();
    expect(() => validarPagoTecnologico(supabaseServ, ['USDT'])).not.toThrow();
    expect(() => validarPagoTecnologico(supabaseServ, ['USD', 'USDT'])).not.toThrow();
  });

  it('rechaza pagos en Bs o EUR para servicios tecnológicos', () => {
    expect(() => validarPagoTecnologico(digitalOcean, ['Bs'])).toThrow(/USD o USDT/);
    expect(() => validarPagoTecnologico(supabaseServ, ['EUR'])).toThrow(/USD o USDT/);
  });
});
