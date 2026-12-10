import './atenciones.css';
import { useState } from 'react';
import { toast } from '@/shared/ui/Toast';
import { fechaHoraVE } from './delivery';
import { DURACIONES_ATENCION, type AtencionDelivery } from './atenciones';
import { editarAtencion, responderAtencion } from './atenciones.repository';
import { Modal } from '@/shared/ui/Modal';

export function AtencionesDelivery({ atenciones, email, analista = false, onCambio, onEnfocar }: {
  atenciones: AtencionDelivery[]; email?: string; analista?: boolean;
  onCambio: () => void; onEnfocar?: (a: AtencionDelivery) => void;
}) {
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [editando, setEditando] = useState<AtencionDelivery | null>(null);
  const [nota, setNota] = useState('');
  const [segundos, setSegundos] = useState(15);
  async function guardar() {
    if (!editando) return;
    setOcupado(editando.id);
    try { await editarAtencion(editando, nota, segundos); setEditando(null); onCambio(); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo guardar.', 'error'); }
    finally { setOcupado(null); }
  }
  async function responder(a: AtencionDelivery) {
    setOcupado(a.id);
    try { await responderAtencion(a, analista ? 'retirada' : 'vista'); onCambio(); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo guardar.', 'error'); }
    finally { setOcupado(null); }
  }
  if (!atenciones.length && !editando) return null;
  return <><section className="dlv-atenciones" aria-label="Indicaciones del analista" aria-live="polite">
    {atenciones.map(a => <article key={a.id} className="dlv-atencion">
      <strong>⚠ Atención · {a.autor}</strong>{a.nota && <p>{a.nota}</p>}
      <small>Vigente hasta {fechaHoraVE(a.vence)}</small>
      {a.vistos.length > 0 && <small>✓ Visto por {a.vistos.map(v => v.nombre).join(', ')}</small>}
      <div>{onEnfocar && <button type="button" className="btn btn-ghost btn-sm" onClick={() => onEnfocar(a)}>Ver punto</button>}
        {analista && <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setEditando(a); setNota(a.nota); setSegundos(15); }}>Editar</button>}
        {(analista || (email && !a.vistos.some(v => v.email === email))) && <button type="button" className="btn btn-ghost btn-sm" disabled={ocupado !== null} onClick={() => void responder(a)}>
          {ocupado === a.id ? 'Guardando…' : analista ? 'Quitar' : '✓ Visto'}
        </button>}</div>
    </article>)}
  </section>{editando && <Modal title="Editar Atención" compact onClose={() => { if (!ocupado) setEditando(null); }}>
    <form onSubmit={e => { e.preventDefault(); void guardar(); }} style={{ display: 'grid', gap: 12 }}>
      <label>Descripción (opcional)<textarea className="input" maxLength={300} rows={2} value={nota} onChange={e => setNota(e.target.value)} /></label>
      <label>Duración desde ahora<select className="select" value={segundos} onChange={e => setSegundos(Number(e.target.value))}>
        {DURACIONES_ATENCION.map(d => <option key={d.segundos} value={d.segundos}>{d.texto}</option>)}
      </select></label>
      <button type="submit" className="btn btn-primary" disabled={!!ocupado}>{ocupado ? 'Guardando…' : 'Guardar'}</button>
    </form>
  </Modal>}</>;
}
