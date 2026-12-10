import { describe, expect, it } from 'vitest';
import { validarOrigenFactura } from './origenFacturaValidacion';

const base = {
  direccion: 'practicada' as const,
  tieneDocumentoPrevio: false,
  modoOrigen: 'oc' as const,
  tieneOrigenSeleccionado: false,
  tieneBuzonSeleccionado: false,
  confirmoFueraSistema: false,
  nota: '',
};

describe('validarOrigenFactura (enlace obligatorio o fuera del sistema explícito)', () => {
  it('bloquea registrar con modo "oc" sin haber enlazado una orden/servicio', () => {
    expect(validarOrigenFactura(base)).toContain('Compras, Servicios y OC');
    expect(validarOrigenFactura({ ...base, nota: 'Algo en nota' })).toContain('debes seleccionar y enlazar');
  });

  it('permite cuando modo "oc" tiene orden enlazada', () => {
    expect(validarOrigenFactura({ ...base, tieneOrigenSeleccionado: true })).toBeNull();
  });

  it('bloquea modo "buzon" si no se seleccionó factura del buzón', () => {
    expect(validarOrigenFactura({ ...base, modoOrigen: 'buzon' })).toContain('Buzón Móvil');
    expect(validarOrigenFactura({ ...base, modoOrigen: 'buzon', tieneBuzonSeleccionado: true })).toBeNull();
  });

  it('exige confirmación explícita y nota en modo "manual" (fuera del sistema)', () => {
    expect(validarOrigenFactura({ ...base, modoOrigen: 'manual', nota: 'Caja chica' })).toContain('Confirma en la casilla');
    expect(validarOrigenFactura({ ...base, modoOrigen: 'manual', nota: 'Caja chica', buzonActivo: false })).not.toContain('Buzón Móvil');
    expect(validarOrigenFactura({ ...base, modoOrigen: 'manual', confirmoFueraSistema: true, nota: '  ' })).toContain('indica en la nota');
    expect(validarOrigenFactura({ ...base, modoOrigen: 'manual', confirmoFueraSistema: true, nota: 'Gasto menor por caja chica' })).toBeNull();
  });

  it('no bloquea retenciones recibidas ni facturas ya vinculadas previamente', () => {
    expect(validarOrigenFactura({ ...base, direccion: 'recibida' })).toBeNull();
    expect(validarOrigenFactura({ ...base, tieneDocumentoPrevio: true })).toBeNull();
  });
});
