import { beforeEach, describe, expect, it, vi } from 'vitest';
const db = vi.hoisted(() => ({ getUser: vi.fn(), insert: vi.fn(), single: vi.fn() }));
vi.mock('@/shared/lib/supabase', () => ({ supabase: { auth: { getUser: db.getUser }, from: () => ({ insert: db.insert }) } }));
vi.mock('@/shared/lib/useRealtime', () => ({ useRealtime: vi.fn() }));
import { crearAtencion, editarAtencion, responderAtencion } from './atenciones.repository';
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
    await expect(crearAtencion('oc1', a.punto, 'a'.repeat(301), 60)).rejects.toThrow();
    await expect(crearAtencion('oc1', a.punto, 'nota', 0)).rejects.toThrow();
    await expect(crearAtencion('oc1', a.punto, 'nota', 86401)).rejects.toThrow();
    expect(db.insert).not.toHaveBeenCalled();
  });
  it('crea varios avisos sin nota, incluso en el mismo punto, con 15 segundos por defecto', async () => {
    const inicio = Date.now();
    await Promise.all([crearAtencion('oc1', a.punto), crearAtencion('oc1', a.punto)]);
    expect(db.insert).toHaveBeenCalledTimes(2);
    for (const [evento] of db.insert.mock.calls) {
      expect(evento.meta.nota).toBe('');
      expect(Date.parse(evento.meta.vence) - inicio).toBeGreaterThanOrEqual(15000);
      expect(Date.parse(evento.meta.vence) - inicio).toBeLessThan(16000);
    }
  });
  it('editar prolonga el aviso desde ahora sin reemplazar el historial', async () => {
    const inicio = Date.now();
    await editarAtencion(a, '', 300);
    const evento = db.insert.mock.calls[0][0];
    expect(evento).toMatchObject({ orden_id: 'oc1', evento: 'delivery_atencion_editada', meta: { atencion_id: 'm1', nota: '' } });
    expect(Date.parse(evento.meta.vence) - inicio).toBeGreaterThanOrEqual(300000);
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
