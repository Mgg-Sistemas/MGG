import { describe, it, expect, beforeEach, vi } from 'vitest';
import { configurarPushSesion } from './pushRol';
import {
  soportaPush,
  isPushHabilitado,
  isPushPreferenciaActiva,
  togglePushHabilitado,
  probarNotificacionPush,
  MODULOS_NOTIFICACION,
  modulosNotifDisponibles,
  getModulosNotifActivos,
  isModuloNotifActivo,
  setModuloNotifActivo,
  setTodosModulosNotif,
  emitirWebPush,
  normalizarUrlNotificacion,
  marcarNotifLocalReciente,
  fueNotifLocalReciente,
} from './webpush';

describe('webpush · Notificaciones Push y del Dispositivo (MGG)', () => {
  beforeEach(async () => {
    await togglePushHabilitado(true);
    setTodosModulosNotif(true);
  });

  it('aplica el permiso del rol antes de mostrar un aviso en el dispositivo', async () => {
    const showNotification = vi.fn().mockResolvedValue(undefined);
    const getRegistration = vi.fn().mockResolvedValue({ showNotification, active: {} });
    const notification = { permission: 'granted' };
    vi.stubGlobal('window', { Notification: notification, PushManager: true });
    vi.stubGlobal('Notification', notification);
    vi.stubGlobal('navigator', { serviceWorker: { getRegistration } });
    vi.stubGlobal('localStorage', { getItem: () => null });
    try {
      const aviso = { titulo: 'Stock bajo', cuerpo: 'Revisar saldo', url: '/app/inventario' };
      configurarPushSesion({ habilitado: true, modulos: { inventario: false } }, () => true);
      expect(await emitirWebPush(aviso)).toBe(false);
      expect(showNotification).not.toHaveBeenCalled();
      configurarPushSesion({ habilitado: true, modulos: {} }, (m) => m === 'inventario');
      expect(await emitirWebPush(aviso)).toBe(true);
      expect(showNotification).toHaveBeenCalledOnce();
    } finally {
      configurarPushSesion(null);
      vi.unstubAllGlobals();
    }
  });

  it('solo ofrece avisos de módulos permitidos y habilitados para el rol', () => {
    const modulos = modulosNotifDisponibles(
      (m) => m === 'pedidos' || m === 'inventario' || m === 'carga_pesada',
      { habilitado: true, modulos: { inventario: false } },
    );
    expect(modulos.map((m) => m.key).sort()).toEqual(['compras', 'delivery']);
    expect(modulosNotifDisponibles(() => true, { habilitado: false, modulos: {} })).toEqual([]);
  });

  it('la selección masiva conserva las preferencias de módulos fuera de alcance', () => {
    setModuloNotifActivo('inventario', false);
    const avisos = setTodosModulosNotif(true, ['tesoreria']);
    expect(avisos.tesoreria).toBe(true);
    expect(avisos.inventario).toBe(false);
  });

  it('detecta soporte de push según las APIs del navegador', () => {
    const soporta = soportaPush();
    expect(typeof soporta).toBe('boolean');
  });

  it('devuelve falso en isPushHabilitado si no hay soporte en el entorno', () => {
    if (!soportaPush()) {
      expect(isPushHabilitado()).toBe(false);
    }
  });

  it('permite alternar el estado con togglePushHabilitado', async () => {
    await togglePushHabilitado(false);
    await togglePushHabilitado(true);
  });

  it('informa correctamente si no soporta push al intentar probarlo en entorno sin SW', async () => {
    if (!soportaPush()) {
      const res = await probarNotificacionPush();
      expect(res.ok).toBe(false);
      expect(res.motivo).toMatch(/no soporta/i);
    }
  });

  it('contiene la lista completa de módulos con notificaciones configurables', () => {
    expect(MODULOS_NOTIFICACION.length).toBeGreaterThanOrEqual(8);
    const keys = MODULOS_NOTIFICACION.map((m) => m.key);
    expect(keys).toContain('administracion');
    expect(keys).toContain('delivery');
    expect(keys).toContain('inventario');
    expect(keys).toContain('maquinaria');
    expect(keys).toContain('combustible');
    expect(keys).toContain('tesoreria');
    expect(keys).toContain('cocina');
    expect(keys).toContain('compras');
  });

  it('permite consultar y alternar el estado de cada módulo individualmente', () => {
    expect(isModuloNotifActivo('delivery')).toBe(true);
    setModuloNotifActivo('delivery', false);
    expect(isModuloNotifActivo('delivery')).toBe(false);
    expect(isModuloNotifActivo('administracion')).toBe(true);
    setModuloNotifActivo('delivery', true);
    expect(isModuloNotifActivo('delivery')).toBe(true);
  });

  it('permite activar o desactivar todos los módulos de forma masiva', () => {
    setTodosModulosNotif(false);
    const inactivos = getModulosNotifActivos();
    expect(inactivos.delivery).toBe(false);
    expect(inactivos.administracion).toBe(false);
    expect(inactivos.maquinaria).toBe(false);

    setTodosModulosNotif(true);
    const activos = getModulosNotifActivos();
    expect(activos.delivery).toBe(true);
    expect(activos.administracion).toBe(true);
    expect(activos.maquinaria).toBe(true);
  });

  it('bloquea la emisión si el módulo especificado está desactivado', async () => {
    setModuloNotifActivo('delivery', false);
    const emitido = await emitirWebPush({
      modulo: 'delivery',
      titulo: 'Test Delivery',
      cuerpo: 'Probando bloqueo de módulo silenciado',
    });
    expect(emitido).toBe(false);
  });

  it('respeta la preferencia global apagada al alternar togglePushHabilitado(false)', async () => {
    await togglePushHabilitado(false);
    expect(isPushPreferenciaActiva()).toBe(false);
    await togglePushHabilitado(true);
    expect(isPushPreferenciaActiva()).toBe(true);
  });

  it('normaliza rutas de notificación al HashRouter (#/app/...)', () => {
    expect(normalizarUrlNotificacion('/')).toBe('#/');
    expect(normalizarUrlNotificacion('/administracion')).toBe('#/app/administracion');
    expect(normalizarUrlNotificacion('/retenciones')).toBe('#/app/retenciones');
    expect(normalizarUrlNotificacion('/app/ajustes')).toBe('#/app/ajustes');
    expect(normalizarUrlNotificacion('#/app/retenciones')).toBe('#/app/retenciones');
  });

  it('evita duplicar notificaciones locales recientes dentro de la ventana de gracia', () => {
    marcarNotifLocalReciente('🔔 Prueba local', 1_000);
    expect(fueNotifLocalReciente('🔔 Prueba local', 5_000)).toBe(true);
    expect(fueNotifLocalReciente('🔔 Prueba local', 20_000)).toBe(false);
  });
});
