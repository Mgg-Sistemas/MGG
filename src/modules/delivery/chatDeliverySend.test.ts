import { beforeEach, describe, expect, it, vi } from 'vitest';
const m = vi.hoisted(() => ({
  insert: vi.fn(), single: vi.fn(), push: vi.fn(), participantes: vi.fn(), refs: vi.fn(), emisor: vi.fn(),
  listUsuarios: vi.fn(), extraer: vi.fn(), resolver: vi.fn(), notificar: vi.fn(),
}));
vi.mock('@/shared/lib/supabase', () => ({ supabase: {
  from: () => ({ insert: m.insert }),
} }));
vi.mock('@/modules/notificaciones/notif.repository', () => ({ push: m.push }));
vi.mock('@/modules/usuarios/usuarios.repository', () => ({ listUsuarios: m.listUsuarios }));
vi.mock('@/modules/pedidos/chatMenciones', async importOriginal => ({
  ...await importOriginal<typeof import('@/modules/pedidos/chatMenciones')>(),
  extraerMenciones: m.extraer, resolverDestinatariosMenciones: m.resolver, notificarMenciones: m.notificar,
}));
vi.mock('./chatDeliveryScope.repository', () => ({
  cargarParticipantesCompras: m.participantes, cargarReferenciasDelivery: m.refs, verificarEmisorDelivery: m.emisor,
}));
import { enviarMensaje } from '@/modules/pedidos/ordenChat.repository';
const ana = { usuario: { email: 'ana@demo.test', nombre: 'Ana', apellido: 'López' }, link: '#/app/pedidos?detalle=orden1' };
const luis = { usuario: { email: 'luis@demo.test', nombre: 'Luis', apellido: 'Pérez' }, link: ana.link };
const input = { ordenId: 'orden1', ordenLabel: 'OC-2026-001', mensaje: 'Voy al proveedor', contextoModulo: 'delivery' as const, autorEmail: 'suplantado@demo.test' };
beforeEach(() => {
  vi.resetAllMocks();
  m.insert.mockReturnValue({ select: () => ({ single: m.single }) });
  m.single.mockResolvedValue({ data: { id: 'mensaje1', orden_id: 'orden1' }, error: null });
  m.participantes.mockResolvedValue([ana, luis]);
  m.refs.mockResolvedValue([{ codigo: 'OC-2026-001' }]);
  m.emisor.mockResolvedValue('conductor@demo.test');
  m.extraer.mockReturnValue([]);
});
describe('envío desde Delivery sin afectar otros módulos', () => {
  it('conserva el hilo, autentica al autor y avisa solo a Compras con enlace accesible', async () => {
    await enviarMensaje(input);
    expect(m.insert).toHaveBeenCalledWith(expect.objectContaining({ orden_id: 'orden1', autor_email: 'conductor@demo.test' }));
    expect(m.push).toHaveBeenCalledTimes(2);
    expect(m.push.mock.calls.map(([n]) => n.destino)).toEqual(['ana@demo.test', 'luis@demo.test']);
    for (const [n] of m.push.mock.calls) expect(n.link).toBe(ana.link);
    expect(m.extraer).not.toHaveBeenCalled();
    expect(m.listUsuarios).not.toHaveBeenCalled();
  });
  it('una mención limita el aviso al destinatario verificado, sin aviso general', async () => {
    await enviarMensaje({ ...input, mensaje: '@ana@demo.test revisar #OC-2026-001' });
    expect(m.push).toHaveBeenCalledTimes(1);
    expect(m.push).toHaveBeenCalledWith(expect.objectContaining({ destino: 'ana@demo.test' }));
  });
  it('rechaza menciones y referencias ajenas antes de escribir o notificar', async () => {
    for (const mensaje of ['@tesoreria@demo.test hola', 'ver #OC-2026-999']) {
      await expect(enviarMensaje({ ...input, mensaje })).rejects.toThrow();
    }
    expect(m.insert).not.toHaveBeenCalled();
    expect(m.push).not.toHaveBeenCalled();
  });
  it('falla sin destinatarios, sin permisos o sin poder verificarlos', async () => {
    m.participantes.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('sin conexión'));
    await expect(enviarMensaje(input)).rejects.toThrow();
    await expect(enviarMensaje(input)).rejects.toThrow();
    m.emisor.mockRejectedValueOnce(new Error('sin permiso'));
    await expect(enviarMensaje(input)).rejects.toThrow();
    expect(m.insert).not.toHaveBeenCalled();
    expect(m.push).not.toHaveBeenCalled();
  });
  it('no envía al propio autor ni duplica el mensaje si falla la notificación', async () => {
    m.emisor.mockResolvedValue(ana.usuario.email);
    m.push.mockRejectedValue(new Error('push no disponible'));
    await expect(enviarMensaje(input)).resolves.toMatchObject({ id: 'mensaje1' });
    expect(m.push).toHaveBeenCalledTimes(1);
    expect(m.push).toHaveBeenCalledWith(expect.objectContaining({ destino: luis.usuario.email }));
    expect(m.insert).toHaveBeenCalledTimes(1);
  });
  it('conserva el envío y las menciones generales de los otros módulos', async () => {
    m.extraer.mockReturnValue(['Tesorería']);
    m.listUsuarios.mockResolvedValue([]);
    m.resolver.mockReturnValue(['tesoreria@demo.test']);
    await enviarMensaje({ ...input, contextoModulo: undefined, mensaje: '@Tesorería revisar #GF-2026-001', link: '#/app/tesoreria' });
    expect(m.participantes).not.toHaveBeenCalled();
    expect(m.refs).not.toHaveBeenCalled();
    expect(m.emisor).not.toHaveBeenCalled();
    expect(m.push).toHaveBeenCalledWith(expect.objectContaining({ link: '#/app/tesoreria', dedup_key: 'chat:orden1' }));
    expect(m.notificar).toHaveBeenCalled();
  });
});
