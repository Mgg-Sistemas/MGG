/* ============================================================
   Mineral Group Guayana · Retenciones · Ficha «No aplica» (D48)

   Para un impuesto de una compra al que no le corresponde retención: el
   motivo (de Parámetros › Motivos, o escrito si la lista está vacía) y un
   detalle. No gasta número de comprobante ni pide N° de factura.
   ============================================================ */
import { CargaEnLinea } from '@/shared/ui/CargaModulo';
import { useEffect, useState } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { toast } from '@/shared/ui/Toast';
import { hoyVE } from '@/modules/tesoreria/tasas.repository';
import { motivosVigentes, type MotivoNoAplica } from './motivosSupuestos.repository';
import { marcarNoAplica } from './noAplica.repository';
import type { FacturaBuzon } from '@/modules/retenciones/facturasBuzon.repository';

/** Sentinel del motivo «Otro (escribirlo)»: no puede ser '' porque choca con el placeholder del select. */
const MOTIVO_OTRO = '__otro__';

export interface ObjetivoNoAplica {
  ordenId: string;
  origenTipo?: 'oc' | 'compra_directa' | 'servicio_directo';
  codigo: string;
  proveedorId: string | null;
  proveedorNombre: string | null;
  moneda: string;
  total: number | null;
  impuestoClave: string;
  /** Cómo se llama el impuesto para el usuario (IVA, ISLR, ISAE…). */
  impuestoNombre: string;
  impuestos?: { clave: string; nombre: string }[];
  buzon?: FacturaBuzon;
  empresaId?: string;
  /** Fecha del documento u orden para consultar motivos vigentes en esa fecha. */
  fechaDocumento?: string | null;
}

export function NoAplicaModal({
  objetivo: o,
  actor,
  actorName,
  onClose,
  onHecho,
}: {
  objetivo: ObjetivoNoAplica;
  actor: string;
  actorName: string | null;
  onClose: () => void;
  onHecho: () => void;
}) {
  const [motivos, setMotivos] = useState<MotivoNoAplica[] | null>(null);
  const [motivoId, setMotivoId] = useState('');
  const [motivoTexto, setMotivoTexto] = useState('');
  const [detalle, setDetalle] = useState('');
  const [causa, setCausa] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [alcance, setAlcance] = useState(o.impuestos ? 'factura' : o.impuestoClave);
  const impuestos = o.impuestos ?? [{ clave: o.impuestoClave, nombre: o.impuestoNombre }];

  const fechaConsulta = (o.fechaDocumento || hoyVE()).slice(0, 10);
  useEffect(() => {
    let vivo = true;
    setMotivos(null);
    setMotivoId('');
    setMotivoTexto('');
    if (alcance === 'factura') {
      setMotivos([]);
      return;
    }
    motivosVigentes(alcance, fechaConsulta)
      .then((m) => {
        if (vivo) setMotivos(m);
      })
      .catch(() => {
        if (vivo) setMotivos([]);
      });
    return () => {
      vivo = false;
    };
  }, [alcance, fechaConsulta]);

  // «Otro (escribirlo)» necesita un value propio: con value="" chocaba con el placeholder
  // y no se podía seleccionar. Con el sentinel se distingue y se escribe el motivo a mano.
  const esOtro = motivoId === MOTIVO_OTRO;
  const usaTexto = esOtro || !motivoId;
  const elegido = esOtro ? null : (motivos?.find((m) => m.id === motivoId) ?? null);

  async function guardar() {
    setError(null);
    if (usaTexto && !motivoTexto.trim()) {
      setError('Indica el motivo: por qué no corresponde retener.');
      return;
    }
    if (causa && !detalle.trim()) {
      setError('Detalla la naturaleza de la compra o el período histórico y el fundamento de la decisión.');
      return;
    }
    if (elegido?.requiereTexto && !detalle.trim()) {
      setError(`El motivo «${elegido.texto}» pide un detalle.`);
      return;
    }
    setGuardando(true);
    try {
      await marcarNoAplica({
        ordenId: o.ordenId,
        origenTipo: o.origenTipo,
        proveedorId: o.proveedorId,
        proveedorNombre: o.proveedorNombre,
        moneda: o.moneda,
        total: o.total,
        impuestoClave: alcance,
        impuestoClaves: alcance === 'factura' ? impuestos.map((i) => i.clave) : [alcance],
        buzon: o.buzon,
        empresaId: o.empresaId,
        fechaDocumento: o.fechaDocumento,
        motivoId: usaTexto ? null : motivoId,
        motivoTexto: usaTexto ? motivoTexto : null,
        detalle,
        actor,
        actorName,
      });
      toast(`${alcance === 'factura' ? 'Factura' : impuestos.find((i) => i.clave === alcance)?.nombre} de ${o.codigo}: marcado «no aplica».`, 'success');
      onHecho();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar.');
      setGuardando(false);
    }
  }

  return (
    <Modal
      title={`No aplica · ${o.codigo}`}
      onClose={() => {
        if (!guardando) onClose();
      }}
      footer={
        <>
          {error && <small style={{ color: 'var(--danger)', marginRight: 'auto', maxWidth: '60%' }}>No se guardó: {error}</small>}
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={guardando}>
            Cancelar
          </button>
          <button type="button" className="btn btn-primary" onClick={() => void guardar()} disabled={guardando}>
            {guardando ? 'Guardando…' : 'Marcar «no aplica»'}
          </button>
        </>
      }
    >
      <p className="muted" style={{ marginTop: 0, fontSize: '.85rem' }}>
        Indica si la factura no es retenible o si no corresponde un impuesto específico. Se guarda el motivo sin emitir comprobantes ni consumir números. Las retenciones ya realizadas se conservan.
      </p>
      {o.impuestos && (
        <div className="form-row">
          <label>¿Qué no aplica?</label>
          <select
            className="select"
            value={alcance}
            onChange={(e) => {
              setAlcance(e.target.value);
              setCausa('');
            }}
            disabled={guardando}
          >
            <option value="factura">La factura no es retenible (todos los impuestos pendientes)</option>
            {impuestos.map((i) => (
              <option key={i.clave} value={i.clave}>
                Solo {i.nombre}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="form-row">
        <label>Casos frecuentes (elige y completa el motivo)</label>
        <select
          className="select"
          value={causa}
          disabled={guardando}
          onChange={(e) => {
            const value = e.target.value;
            setCausa(value);
            setMotivoId(MOTIVO_OTRO);
            setMotivoTexto(
              value === 'naturaleza'
                ? 'No corresponde retención por la naturaleza de la compra o servicio.'
                : value === 'historica'
                  ? 'Registro histórico anterior al inicio de las retenciones mediante este sistema.'
                  : '',
            );
          }}
        >
          <option value="">Seleccionar o escribir otro motivo</option>
          <option value="naturaleza">Naturaleza de la compra o servicio</option>
          <option value="historica">OC histórica anterior al uso del sistema</option>
        </select>
        <small className="muted">
          La antigüedad no implica una exención automática. Confirma los impuestos afectados y deja el fundamento; las retenciones existentes se conservan.
        </small>
      </div>
      <div className="form-row">
        <label>Motivo</label>
        {motivos === null && <CargaEnLinea etiqueta={"Leyendo los motivos…"} />}
        {motivos && motivos.length > 0 && (
          <select
            className="select"
            value={motivoId}
            onChange={(e) => {
              setMotivoId(e.target.value);
              if (e.target.value !== MOTIVO_OTRO) setCausa('');
            }}
          >
            <option value="">— Elige el motivo —</option>
            {motivos.map((m) => (
              <option key={m.id} value={m.id}>
                {m.texto}
              </option>
            ))}
            <option value={MOTIVO_OTRO}>Otro (escribirlo)</option>
          </select>
        )}
        {motivos && (motivos.length === 0 || usaTexto) && (
          <input
            className="input"
            value={motivoTexto}
            onChange={(e) => setMotivoTexto(e.target.value)}
            placeholder="Ej.: no es documento fiscal (nota de entrega), proveedor exento…"
            style={{ marginTop: '.3rem' }}
          />
        )}
        {motivos && motivos.length === 0 && alcance !== 'factura' && (
          <small className="hint muted">
            No hay motivos cargados para este impuesto. Se pueden cargar en Parámetros › Motivos de «No aplica».
          </small>
        )}
      </div>
      <div className="form-row">
        <label>Detalle {elegido?.requiereTexto || causa ? '(obligatorio)' : '(opcional)'}</label>
        <textarea className="input" rows={2} value={detalle} onChange={(e) => setDetalle(e.target.value)} />
      </div>
    </Modal>
  );
}
