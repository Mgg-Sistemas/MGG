import { describe, expect, it } from 'vitest';
import {
  MIN_CARACTERES_MOTIVO_ELECCION,
  normalizarMotivoEleccionOferta,
  validarMotivoEleccionOferta,
} from './motivoEleccionOferta';

describe('motivoEleccionOferta (motivo obligatorio al aceptar cotización)', () => {
  it('rechaza motivo vacío o solo espacios', () => {
    expect(validarMotivoEleccionOferta('')).not.toBeNull();
    expect(validarMotivoEleccionOferta('   \n\t  ')).not.toBeNull();
    expect(validarMotivoEleccionOferta(null)).not.toBeNull();
    expect(validarMotivoEleccionOferta(undefined)).not.toBeNull();
  });

  it('rechaza motivos demasiado cortos', () => {
    expect(MIN_CARACTERES_MOTIVO_ELECCION).toBe(5);
    expect(validarMotivoEleccionOferta('ok')).not.toBeNull();
    expect(validarMotivoEleccionOferta('...')).not.toBeNull();
    expect(validarMotivoEleccionOferta('a   b')).not.toBeNull();
  });

  it('acepta motivos claros y normaliza espacios repetidos', () => {
    expect(validarMotivoEleccionOferta('Mejor precio y entrega inmediata')).toBeNull();
    expect(validarMotivoEleccionOferta('Stock')).toBeNull();
    expect(normalizarMotivoEleccionOferta('  Mejor   precio\n  inmediato  ')).toBe('Mejor precio inmediato');
  });
});
