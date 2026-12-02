import { afterEach, describe, expect, it } from 'vitest';
import { configurarPushSesion, normalizarPushRol, rolPermitePush } from './pushRol';

afterEach(() => configurarPushSesion(null));

describe('notificaciones push por rol', () => {
  it('conserva el comportamiento de los roles sin preferencias guardadas', () => {
    configurarPushSesion(normalizarPushRol(null), () => true);
    expect(rolPermitePush(['inventario'])).toBe(true);
    expect(rolPermitePush()).toBe(true);
  });

  it('respeta el interruptor global y el silencio de cada categoría', () => {
    configurarPushSesion(normalizarPushRol({ habilitado: false }), () => true);
    expect(rolPermitePush(['inventario'])).toBe(false);
    configurarPushSesion(normalizarPushRol({ modulos: { inventario: false, general: false } }), () => true);
    expect(rolPermitePush(['inventario'])).toBe(false);
    expect(rolPermitePush(['tesoreria'])).toBe(true);
    expect(rolPermitePush()).toBe(false);
  });

  it('requiere lectura del módulo y suprime push si no hay sesión con permisos cargados', () => {
    expect(rolPermitePush(['retenciones'])).toBe(false);
    configurarPushSesion(normalizarPushRol(null), (modulo) => modulo === 'retenciones');
    expect(rolPermitePush(['inventario'])).toBe(false);
    expect(rolPermitePush(['inventario', 'retenciones'])).toBe(true);
    configurarPushSesion(null);
    expect(rolPermitePush()).toBe(false);
  });
});
