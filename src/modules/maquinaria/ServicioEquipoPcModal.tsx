import { useState } from 'react';
import type { ComponentProps } from 'react';
import { OrdenServicioModal } from './OrdenServicioModal';
import { BitacoraModal } from './BitacoraModal';

export function ServicioEquipoPcModal(props: Omit<ComponentProps<typeof OrdenServicioModal>, 'orden' | 'selectorServicio'>) {
  const [registrar, setRegistrar] = useState(false);
  const selector = (
    <div className="flo-svc-grid" role="group" aria-label="Acción de servicio" style={{ marginBottom: '.75rem' }}>
      <button type="button" className="flo-svc" aria-pressed={!registrar} onClick={() => setRegistrar(false)}>
        <span>🛒</span><strong>Solicitar Servicio</strong><small>Enviar a Compras</small>
      </button>
      <button type="button" className="flo-svc" aria-pressed={registrar} onClick={() => setRegistrar(true)}>
        <span>📒</span><strong>Registrar Servicio</strong><small>Solo Bitácora</small>
      </button>
    </div>
  );
  return registrar
    ? <BitacoraModal equipo={props.equipo} canWrite actor={props.actor.email} actorName={props.actor.nombre}
        onClose={props.onClose} registroInicial selectorServicio={selector} onRegistrado={() => { props.onCreated(); props.onClose(); }} />
    : <OrdenServicioModal {...props} selectorServicio={selector} />;
}
