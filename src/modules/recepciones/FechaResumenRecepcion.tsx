import { useState } from 'react';
import { toast } from '@/shared/ui/Toast';
import { actualizarFechaResumen } from './recepciones.repository';
import { fechaRecepcionInput, fechaRecepcionIso, type FechaResumenOrigen } from './fechaRecepcion';

export function FechaResumenRecepcion({ origen, canWrite, onSaved }: {
  origen: FechaResumenOrigen; canWrite: boolean; onSaved: () => Promise<void>;
}) {
  const inicial = fechaRecepcionInput(origen.fecha);
  const [fecha, setFecha] = useState(inicial);
  const [guardando, setGuardando] = useState(false);
  const fuente = { conciliacion: 'Conciliación', totales: 'Totales', recepcion: 'Recepción' }[origen.tipo];

  async function guardar() {
    setGuardando(true);
    try {
      await actualizarFechaResumen(origen, fechaRecepcionIso(fecha));
      await onSaved();
      toast('Fecha y hora actualizadas', 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : 'No se pudo guardar la fecha', 'error');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div style={{ display: 'flex', alignItems: 'end', flexWrap: 'wrap', gap: '.5rem', marginBottom: '1rem' }}>
      <label className="form-row" style={{ margin: 0 }}>
        <span>Fecha y hora del resumen · {fuente}</span>
        <input className="input" type="datetime-local" value={fecha} onChange={(e) => setFecha(e.target.value)} disabled={!canWrite || guardando} />
      </label>
      {canWrite && <button className="btn btn-primary" disabled={!fecha || fecha === inicial || guardando} onClick={() => void guardar()}>
        {guardando ? 'Guardando…' : 'Guardar fecha y hora'}
      </button>}
    </div>
  );
}
