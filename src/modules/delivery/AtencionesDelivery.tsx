import './atenciones.css';
import { useState } from 'react';
import { toast } from '@/shared/ui/Toast';
import { fechaHoraVE } from './delivery';
import type { AtencionDelivery } from './atenciones';
import { responderAtencion } from './atenciones.repository';

export function AtencionesDelivery({ atenciones, email, analista = false, onCambio, onEnfocar }: {
  atenciones: AtencionDelivery[]; email?: string; analista?: boolean;
  onCambio: () => void; onEnfocar?: (a: AtencionDelivery) => void;
}) {
  const [ocupado, setOcupado] = useState<string | null>(null);
  async function responder(a: AtencionDelivery) {
    setOcupado(a.id);
    try { await responderAtencion(a, analista ? 'retirada' : 'vista'); onCambio(); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo guardar.', 'error'); }
    finally { setOcupado(null); }
  }
  if (!atenciones.length) return null;
  return <section className="dlv-atenciones" aria-label="Indicaciones del analista" aria-live="polite">
    {atenciones.map(a => <article key={a.id} className="dlv-atencion">
      <strong>⚠ Atención · {a.autor}</strong><p>{a.nota}</p>
      <small>Vigente hasta {fechaHoraVE(a.vence)}</small>
      {a.vistos.length > 0 && <small>✓ Visto por {a.vistos.map(v => v.nombre).join(', ')}</small>}
      <div>{onEnfocar && <button type="button" className="btn btn-ghost btn-sm" onClick={() => onEnfocar(a)}>Ver punto</button>}
        {(analista || (email && !a.vistos.some(v => v.email === email))) && <button type="button" className="btn btn-ghost btn-sm" disabled={ocupado !== null} onClick={() => void responder(a)}>
          {ocupado === a.id ? 'Guardando…' : analista ? 'Retirar indicación' : '✓ Visto'}
        </button>}</div>
    </article>)}
  </section>;
}
