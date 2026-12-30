import { useState } from 'react';
import { supabase } from '@/shared/lib/supabase';
import { mensajeError } from '@/shared/lib/errores';
import { Modal } from '@/shared/ui/Modal';

export interface FaltanteDescartado {
  orden_id: string;
  motivo: string;
  descartado_en: string;
}

export function DescartarFaltanteModal({ ordenId, codigo, onClose, onSaved }: {
  ordenId: string;
  codigo: string;
  onClose: () => void;
  onSaved: (descarte: FaltanteDescartado) => void;
}) {
  const [motivo, setMotivo] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  async function guardar() {
    if (guardando || !motivo.trim()) return;
    setGuardando(true);
    setError('');
    try {
      const { data, error: fallo } = await supabase.rpc('compras_descartar_faltante', {
        p_orden_id: ordenId,
        p_motivo: motivo.trim(),
      });
      if (fallo || !data) throw fallo ?? new Error('No se confirmó el descarte.');
      onSaved(data as FaltanteDescartado);
    } catch (e) {
      setError(mensajeError(e, 'No se pudo descartar el faltante.'));
    } finally {
      setGuardando(false);
    }
  }

  return <Modal title={`Descartar faltante · ${codigo}`} onClose={() => { if (!guardando) onClose(); }}>
    <form onSubmit={(e) => { e.preventDefault(); void guardar(); }}>
      <label className="form-row">Motivo del descarte
        <textarea className="input" rows={3} required maxLength={500} disabled={guardando}
          value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="compras-acciones" style={{ justifyContent: 'flex-end', marginTop: '.75rem' }}>
        <button type="button" className="btn btn-ghost" disabled={guardando} onClick={onClose}>Cancelar</button>
        <button type="submit" className="btn btn-danger" disabled={guardando || !motivo.trim()}>
          {guardando ? 'Guardando…' : 'Descartar faltante'}
        </button>
      </div>
    </form>
  </Modal>;
}
