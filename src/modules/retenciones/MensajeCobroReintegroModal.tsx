import { useEffect, useState } from 'react';
import { supabase } from '@/shared/lib/supabase';
import { CompartirWhatsapp } from '@/shared/ui/CompartirWhatsapp';
import { Modal } from '@/shared/ui/Modal';

interface DatosBancarios {
  titular: string;
  cuentas: string[];
}

interface CobroReintegro {
  empresa: string;
  empresaIdFiscal?: string | null;
  porProducto?: boolean;
  proveedor: string;
  codigoOc?: string | null;
  numeroComprobante?: string | null;
  facturas: readonly string[];
  monto: string;
  diasEspera: number;
}

export function mensajeCobroReintegro(cobro: CobroReintegro, datos?: DatosBancarios | null): string {
  const { empresa, porProducto, proveedor, codigoOc, numeroComprobante, facturas, monto, diasEspera } = cobro;
  const cuentas = porProducto ? null : datos;
  return [
    '*🔔 AVISO DE REINTEGRO PENDIENTE · ' + (cuentas?.titular ?? empresa) + '*',
    [
      'Estimado proveedor *' + proveedor + '*,',
      porProducto ? 'Le solicitamos el reintegro pendiente por mercancía.' : 'Le solicitamos el reintegro de la retención pendiente.',
      codigoOc ? '*Orden:* ' + codigoOc : '',
      facturas.length ? '*Factura(s):* ' + facturas.join(', ') : '',
      numeroComprobante ? '*Comprobante de retención:* N° ' + numeroComprobante : '',
      '*Monto por reintegrar:* ' + monto,
      '*Días transcurridos:* ' + diasEspera,
    ].filter(Boolean).join('\n'),
    'Por favor, realice el reintegro a nuestras cuentas autorizadas y remita el soporte correspondiente.',
    ...(cuentas ? ['*Datos para el reintegro*\n' + cuentas.titular, ...cuentas.cuentas] : []),
  ].join('\n\n');
}

export function MensajeCobroReintegroModal({ cobro, onClose }: { cobro: CobroReintegro; onClose: () => void }) {
  const id = cobro.porProducto ? null : cobro.empresaIdFiscal;
  const [consulta, setConsulta] = useState<{ id: string; datos: DatosBancarios | null; error: boolean } | null>(null);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    if (!id) return;
    let vigente = true;
    void supabase.from('cuentas_cobro_reintegros_fiscales').select('titular, cuentas').eq('empresa_id', id).maybeSingle<DatosBancarios>()
      .then(({ data, error }) => {
        if (vigente) setConsulta({ id, datos: data, error: Boolean(error) });
      });
    return () => { vigente = false; };
  }, [id, intento]);

  const actual = consulta?.id === id ? consulta : null;
  const referencia = cobro.codigoOc || cobro.numeroComprobante || cobro.facturas.join(', ') || cobro.proveedor;
  return (
    <Modal title={'💬 Cobro de reintegro · ' + referencia} onClose={onClose}
      footer={<button type="button" className="btn btn-ghost" onClick={onClose}>Cerrar</button>}>
      {actual?.error ? (
        <div role="alert">
          No se pudieron consultar las cuentas del reintegro.
          <button type="button" className="btn btn-ghost" onClick={() => { setConsulta(null); setIntento((n) => n + 1); }}>Reintentar</button>
        </div>
      ) : id && !actual ? <p role="status">Consultando las cuentas del reintegro…</p>
        : <CompartirWhatsapp texto={mensajeCobroReintegro(cobro, actual?.datos)} />}
    </Modal>
  );
}
