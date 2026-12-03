import { useState } from 'react';
import { CompartirWhatsapp } from '@/shared/ui/CompartirWhatsapp';
import { Modal } from '@/shared/ui/Modal';

const decimal = new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const kgWhatsapp = (peso: number) => `${decimal.format(peso)} kg`;
export const porcentajeWhatsapp = (valor: number) => `${decimal.format(valor)} %`;
export const empresaWhatsapp = '🏢 MINERAL GROUP GUAYANA C.A.';

export function ResumenRecepcionWhatsapp({ texto, disabled }: { texto: string; disabled?: boolean }) {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <button className="btn btn-ghost" disabled={disabled} onClick={() => setAbierto(true)}>💬 Resumen por WhatsApp</button>
      {abierto && (
        <Modal title="Resumen por WhatsApp" size="md" onClose={() => setAbierto(false)}>
          <CompartirWhatsapp texto={texto} />
        </Modal>
      )}
    </>
  );
}
