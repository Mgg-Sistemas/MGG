import { describe, it, expect } from 'vitest';
import type { MensajeOrden } from '../pedidos/ordenChat.repository';
import { atencionesVigentes } from './atenciones';
const ahora = Date.parse('2026-12-10T12:00:00Z');
const base: MensajeOrden = { id: 'm1', orden_id: 'oc1', autor_email: 'analista@demo.test', autor_nombre: 'Analista', mensaje: 'Atención', created_at: '2026-12-10T11:50:00Z', evento: 'delivery_atencion', meta: { version: 1, lat: 8.28, lng: -62.74, nota: 'Usar puerta lateral', vence: '2026-12-10T12:50:00Z' } };
const respuesta = (evento: string, extra: Partial<MensajeOrden> = {}): MensajeOrden => ({ ...base, id: 'm2', autor_email: 'conductor@demo.test', autor_nombre: 'Conductor', created_at: '2026-12-10T11:55:00Z', evento, meta: { atencion_id: 'm1' }, ...extra });
describe('Indicaciones compartidas de Delivery', () => {
  it('admite avisos sin texto y puntos repetidos que caducan a los 15 segundos', () => {
    const corto = { ...base, created_at: new Date(ahora).toISOString(), meta: { ...base.meta, nota: '', vence: new Date(ahora + 15000).toISOString() } };
    expect(atencionesVigentes([corto, { ...corto, id: 'otro' }], ahora + 14999)).toHaveLength(2);
    expect(atencionesVigentes([corto], ahora + 15000)).toEqual([]);
  });
  it('aplica edición antes de caducar y no resucita un marcador retirado', () => {
    const corto = { ...base, meta: { ...base.meta, vence: '2026-12-10T11:50:15Z' } };
    const edicion = respuesta('delivery_atencion_editada', { meta: { version: 1, atencion_id: 'm1', nota: '', vence: '2026-12-10T12:50:00Z' } });
    expect(atencionesVigentes([corto, edicion], ahora)).toMatchObject([{ nota: '', vence: '2026-12-10T12:50:00Z' }]);
    expect(atencionesVigentes([corto, respuesta('delivery_atencion_retirada', { created_at: '2026-12-10T11:51:00Z' }), edicion], ahora)).toEqual([]);
    expect(atencionesVigentes([corto, { ...edicion, orden_id: 'ajena' }], ahora)).toEqual([]);
  });
  it('conserva punto, nota, autor y caducidad de una indicación vigente', () => {
    const [a] = atencionesVigentes([base], ahora);
    expect(a.punto).toEqual({ lat: 8.28, lng: -62.74 });
    expect(a.nota).toBe('Usar puerta lateral');
    expect(a.autor).toBe('Analista');
  });
  it('oculta al caducar sin modificar mensajes originales', () => {
    expect(atencionesVigentes([base], Date.parse('2026-12-10T12:50:00Z'))).toEqual([]);
    expect(base.meta?.nota).toBe('Usar puerta lateral');
  });
  it('muestra confirmaciones individuales sin duplicados', () => {
    const visto = respuesta('delivery_atencion_vista');
    const [a] = atencionesVigentes([visto, base, { ...visto, id: 'm3' }], ahora);
    expect(a.vistos).toEqual([{ email: 'conductor@demo.test', nombre: 'Conductor' }]);
  });
  it('retirar deja de mostrar el marcador aunque luego llegue una confirmación', () => {
    expect(atencionesVigentes([base, respuesta('delivery_atencion_retirada'), respuesta('delivery_atencion_vista', { id: 'm3' })], ahora)).toEqual([]);
  });
  it('una respuesta de otra orden no retira ni confirma el marcador', () => {
    const [a] = atencionesVigentes([base, respuesta('delivery_atencion_retirada', { orden_id: 'oc2' }), respuesta('delivery_atencion_vista', { orden_id: 'oc2' })], ahora);
    expect(a.vistos).toEqual([]);
  });
  it('descarta coordenadas inválidas y caducidades excesivas', () => {
    expect(atencionesVigentes([{ ...base, meta: { ...base.meta, lat: 100 } }], ahora)).toEqual([]);
    expect(atencionesVigentes([{ ...base, meta: { ...base.meta, vence: '2026-12-15T12:50:00Z' } }], ahora)).toEqual([]);
  });
  it('no interpreta mensajes comunes ni versiones desconocidas como marcadores', () => {
    expect(atencionesVigentes([{ ...base, evento: null }, { ...base, meta: { ...base.meta, version: 2 } }], ahora)).toEqual([]);
  });
});
