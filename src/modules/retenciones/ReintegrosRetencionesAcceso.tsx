import { useState } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { ReintegrosPendientesView } from './ReintegrosPendientesView';

export function ReintegrosRetencionesAcceso({ canWrite = false, conciliacion = false }: { canWrite?: boolean; conciliacion?: boolean }) {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <button className="btn btn-ghost" onClick={() => setAbierto(true)}>↩ Reintegros de Retenciones</button>
      {abierto && (
        <Modal title="Reintegros de Retenciones" size="xl" onClose={() => setAbierto(false)}>
          <ReintegrosPendientesView
            canWrite={canWrite}
            tesoreria={!conciliacion}
            todasEmpresas
            estadoInicial={conciliacion ? 'reintegrado' : 'esperando_reintegro'}
          />
        </Modal>
      )}
    </>
  );
}
