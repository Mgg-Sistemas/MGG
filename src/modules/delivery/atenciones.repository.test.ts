import { beforeEach, describe, expect, it, vi } from 'vitest';
const db = vi.hoisted(() => ({ getUser: vi.fn(), insert: vi.fn(), single: vi.fn() }));
vi.mock('@/shared/lib/supabase', () => ({ supabase: { auth: { getUser: db.getUser }, from: () => ({ insert: db.insert }) } }));
vi.mock('@/shared/lib/useRealtime', () => ({ useRealtime: vi.fn() }));
import { crearAtencion, responderAtencion } from './atenciones.repository';
const a = { id: 'm1', ordenId: 'oc1', punto: { lat: 8.28, lng: -62.74 }, nota: 'Puerta lateral', vence: '', autor: 'Analista', vistos: [] };
beforeEach(() => {
  vi.clearAllMocks();
  db.getUser.mockResolvedValue({ data: { user: { email: 'analista@demo.test', user_metadata: { nombre: 'Analista' } } }, error: null });
  db.single.mockResolvedValue({ data: { id: 'm1' }, error: null });
  db.insert.mockReturnValue({ select: () => ({ single: db.single }) });
});
describe('persistencia de Atención en el chat del pedido', () => {
  it('guarda el autor autenticado y coordenadas sin modificar el pedido', async () => {
    await crearAtencion('oc1', a.punto, ' Puerta lateral ', 60);
    expect(db.insert).toHaveBeenCalledWith(expect.objectContaining({ orden_id: 'oc1', tipo: 'evento', evento: 'delivery_atencion', autor_email: 'analista@demo.test', meta: expect.objectContaining({ nota: 'Puerta lateral', lat: 8.28, lng: -62.74 }) }));
  });
  it('rechaza entradas inválidas antes de escribir', async () => {
    await expect(crearAtencion('oc1', a.punto, '', 60)).rejects.toThrow();
    await expect(crearAtencion('oc1', a.punto, 'nota', 5)).rejects.toThrow();
    expect(db.insert).not.toHaveBeenCalled();
  });
  it('no muestra éxito cuando falla la escritura o la sesión', async () => {
    db.single.mockResolvedValue({ error: { message: 'denegado' } });
    await expect(crearAtencion('oc1', a.punto, 'nota', 60)).rejects.toThrow('denegado');
    db.getUser.mockResolvedValue({ data: { user: null }, error: null });
    await expect(crearAtencion('oc1', a.punto, 'nota', 60)).rejects.toThrow('sesión');
    expect(db.insert).toHaveBeenCalledTimes(1);
  });
  it('Visto y Retirar agregan eventos referenciados al mismo pedido', async () => {
    await responderAtencion(a, 'vista'); await responderAtencion(a, 'retirada');
    expect(db.insert).toHaveBeenNthCalledWith(1, expect.objectContaining({ orden_id: 'oc1', evento: 'delivery_atencion_vista', meta: { version: 1, atencion_id: 'm1' } }));
    expect(db.insert).toHaveBeenNthCalledWith(2, expect.objectContaining({ orden_id: 'oc1', evento: 'delivery_atencion_retirada' }));
  });
});