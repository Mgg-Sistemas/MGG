import { CompartirWhatsapp } from '@/shared/ui/CompartirWhatsapp';
import { Modal } from '@/shared/ui/Modal';

interface CobroReintegro {
  empresa: string;
  proveedor: string;
  codigoOc?: string | null;
  numeroComprobante?: string | null;
  facturas: readonly string[];
  monto: string;
  diasEspera: number;
}

export function mensajeCobroReintegro(cobro: CobroReintegro): string {
  const { empresa, proveedor, codigoOc, numeroComprobante, facturas, monto, diasEspera } = cobro;
  return [
    '*🔔 AVISO DE REINTEGRO PENDIENTE · ' + empresa + '*',
    [
      'Estimado proveedor *' + proveedor + '*,',
      'Le solicitamos el reintegro de la retención pendiente.',
      codigoOc ? '*Orden:* ' + codigoOc : '',
      facturas.length ? '*Factura(s):* ' + facturas.join(', ') : '',
      numeroComprobante ? '*Comprobante de retención:* N° ' + numeroComprobante : '',
      '*Monto por reintegrar:* ' + monto,
      '*Días transcurridos:* ' + diasEspera,
    ].filter(Boolean).join('\n'),
    'Por favor, realice el reintegro a nuestras cuentas autorizadas y remita el soporte correspondiente.',
  ].join('\n\n');
}

export function MensajeCobroReintegroModal({ cobro, onClose }: { cobro: CobroReintegro; onClose: () => void }) {
  const referencia = cobro.codigoOc || cobro.numeroComprobante || cobro.facturas.join(', ') || cobro.proveedor;
  return (
    <Modal
      title={'💬 Cobro de reintegro · ' + referencia}
      onClose={onClose}
      footer={<button type="button" className="btn btn-ghost" onClick={onClose}>Cerrar</button>}
    >
      <CompartirWhatsapp texto={mensajeCobroReintegro(cobro)} />
    </Modal>
  );
}
