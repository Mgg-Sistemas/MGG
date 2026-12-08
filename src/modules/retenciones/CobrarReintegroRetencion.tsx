import { useEffect, useState } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { toast } from '@/shared/ui/Toast';
import { dateTime } from '@/shared/lib/format';
import { supabase } from '@/shared/lib/supabase';
import type { Caja } from '@/shared/lib/types';
import { listCajasActivas } from '@/modules/salidas/cajas.repository';
import { numeroATexto } from '@/modules/libroFiscal/validarCarga';
import { hoyVE } from '@/modules/tesoreria/tasas.repository';
import { montoReintegro, type ReintegroRetencion } from './reintegrosRetenciones';
import {
  confirmarIngresoRetencion,
  ingresosParaVincular,
  vincularIngresoRetencion,
  revisarReintegroHistorico,
  originalesReintegro,
  type IngresoParaVincular,
} from './reintegrosRetenciones.repository';

export function CobrarReintegroRetencion({
  item,
  onClose,
  onSaved,
}: {
  item: ReintegroRetencion;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const historico = item.estado === 'por_verificar';
  const [cajas, setCajas] = useState<Caja[]>([]);
  const [caja, setCaja] = useState('');
  const [cuentas, setCuentas] = useState<string[]>([]);
  const [cuenta, setCuenta] = useState('');
  const [referencia, setReferencia] = useState('');
  const esperado = item.moneda === 'USD' ? item.montoUsd ?? 0 : item.montoBs;
  const [monto, setMonto] = useState(numeroATexto(esperado));
  const [fecha, setFecha] = useState(hoyVE());
  const [archivo, setArchivo] = useState<File | null>(null);
  const [ingresos, setIngresos] = useState<IngresoParaVincular[]>([]);
  const [ingreso, setIngreso] = useState('');
  const [sinIngreso, setSinIngreso] = useState(false);
  const [motivoRevision, setMotivoRevision] = useState('');
  const [originales, setOriginales] = useState<Record<string, unknown>[]>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let vivo = true;
    if (historico) {
      void Promise.all([ingresosParaVincular(item), originalesReintegro(item.id)])
        .then(([ing, orig]) => {
          if (vivo) {
            setIngresos(ing);
            setOriginales(orig);
          }
        })
        .catch((e) => {
          if (vivo) setError(e instanceof Error ? e.message : 'No se pudieron consultar los ingresos.');
        });
    } else {
      listCajasActivas()
        .then((r) => {
          if (vivo) setCajas(r.filter((c) => !c.externo && c.moneda === item.moneda));
        })
        .catch(() => {
          if (vivo) setError('No se pudieron leer las cajas de Tesorería.');
        });
    }
    return () => { vivo = false; };
  }, [historico, item]);

  useEffect(() => {
    let vivo = true;
    setCuentas([]);
    setCuenta('');
    if (caja) {
      void Promise.resolve(supabase.from('caja_saldos').select('cuenta').eq('caja_id', caja).eq('moneda', item.moneda))
        .then(({ data, error: e }) => {
          if (!vivo) return;
          if (e) {
            setError('No se pudieron leer las cuentas de la caja.');
            return;
          }
          const xs = data?.length ? data.map((r) => String(r.cuenta)) : ['general'];
          setCuentas(xs);
          setCuenta(xs[0]);
        })
        .catch(() => {
          if (vivo) setError('No se pudieron leer las cuentas de la caja.');
        });
    }
    return () => { vivo = false; };
  }, [caja, item.moneda]);

  async function guardar() {
    setError('');
    setSaving(true);
    try {
      if (historico) {
        if (sinIngreso) {
          if (motivoRevision.trim().length < 10) throw new Error('Explica la revisión realizada antes de devolver el histórico a pendientes.');
          await revisarReintegroHistorico(item.id, montoReintegro(monto), motivoRevision.trim());
        } else {
          if (!ingreso) throw new Error('Selecciona el ingreso existente que corresponde a este reintegro.');
          await vincularIngresoRetencion(item.id, ingreso);
        }
      } else {
        const valor = montoReintegro(monto);
        if (Math.abs(valor - esperado) > 0.001) throw new Error('El monto debe coincidir con la deuda pendiente. Actualiza la lista si el importe cambió.');
        if (!caja || !cuenta || !referencia.trim() || !archivo) throw new Error('Selecciona caja y cuenta, e indica referencia y comprobante.');
        if (!fecha || fecha > hoyVE()) throw new Error('Indica una fecha válida que no sea futura.');
        if (archivo.type !== 'application/pdf' && !archivo.type.startsWith('image/')) throw new Error('El comprobante debe ser una imagen o un PDF.');
        const prefijo = item.ordenId || 'retenciones';
        const safeName = archivo.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const path = `${prefijo}/reintegro-retencion-${crypto.randomUUID()}-${safeName}`;
        const { error: errorArchivo } = await supabase.storage
          .from('compras-oc')
          .upload(path, archivo, { upsert: false, contentType: archivo.type || undefined });
        if (errorArchivo) throw new Error(`No se pudo subir el comprobante: ${errorArchivo.message}`);
        await confirmarIngresoRetencion(item.id, {
          cajaId: caja,
          cuenta,
          referencia: referencia.trim(),
          comprobantePath: path,
          monto: valor,
          moneda: item.moneda,
          fecha,
        });
      }
      toast(
        historico
          ? sinIngreso
            ? 'Revisión guardada. El reintegro vuelve a pendientes; el saldo no cambió.'
            : 'Ingreso vinculado. El saldo no se acreditó otra vez.'
          : 'Ingreso registrado en Tesorería.',
        'success',
      );
      await onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo confirmar el ingreso.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title={historico ? 'Cotejar reintegro histórico' : 'Registrar ingreso por retención'} onClose={() => { if (!saving) onClose(); }}>
      <p>{item.proveedor} · {esperado.toLocaleString('es-VE', { minimumFractionDigits: 2 })} {item.moneda}</p>
      {error && <p role="alert" style={{ color: 'var(--danger)' }}>{error}</p>}
      <form onSubmit={(e) => { e.preventDefault(); void guardar(); }}>
        <fieldset disabled={saving} style={{ border: 0, padding: 0, display: 'grid', gap: '.7rem' }}>
          {historico ? (
            <>
              <p>Este registro ya decía «reintegrado» en un navegador o tiene importes distintos entre sus respaldos. Selecciona un ingreso existente de Tesorería para cotejarlo. Esta acción no aumenta el saldo.</p>
              <details>
                <summary>Registros originales conservados ({originales.length})</summary>
                {originales.map((o, n) => (
                  <div key={n} className="card" style={{ padding: '.6rem', marginTop: '.5rem' }}>
                    <p>{String(o.proveedor || item.proveedor)} · {String(o.montoBs ?? '—')} Bs {o.montoUsd != null && `· ${String(o.montoUsd)} USD`}</p>
                    <p>Estado original: {String(o.estado || 'Marcado como reintegrado')} · Fecha: {String(o.fechaReintegro || o.fechaEmision || '—')}</p>
                    <p>Referencia: {String(o.referencia || '—')} · Cuenta: {String(o.cuentaBanco || '—')}</p>
                    {o.nota != null && <p>{String(o.nota)}</p>}
                  </div>
                ))}
              </details>
              {!sinIngreso && (
                <label>
                  Ingreso existente
                  <select className="select" value={ingreso} onChange={(e) => setIngreso(e.target.value)} required>
                    <option value="">Seleccionar ingreso</option>
                    {ingresos.map((i) => (
                      <option key={i.id} value={i.id}>{dateTime(i.at)} · {i.motivo} · {i.monto} {i.moneda}</option>
                    ))}
                  </select>
                </label>
              )}
              {!ingresos.length && <p>No se encontraron ingresos coincidentes. El histórico permanece conservado y pendiente de revisión.</p>}
              <label>
                <input type="checkbox" checked={sinIngreso} onChange={(e) => setSinIngreso(e.target.checked)} />
                {' '}Revisé los movimientos y confirmé que este dinero aún no ingresó.
              </label>
              {sinIngreso && (
                <>
                  <label>
                    Importe verificado ({item.moneda})
                    <input className="input" inputMode="decimal" required value={monto} onChange={(e) => setMonto(e.target.value)} />
                  </label>
                  <label>
                    Resultado de la revisión
                    <textarea className="input" required minLength={10} value={motivoRevision} onChange={(e) => setMotivoRevision(e.target.value)} />
                  </label>
                  <p>Se conservará el histórico original. Esta revisión devuelve la deuda a pendientes y todavía no acredita dinero.</p>
                </>
              )}
            </>
          ) : (
            <>
              <label>
                Caja receptora
                <select className="select" required value={caja} onChange={(e) => setCaja(e.target.value)}>
                  <option value="">Seleccionar caja</option>
                  {cajas.map((c) => <option key={c.id} value={c.id}>{c.nombre} · {c.moneda}</option>)}
                </select>
              </label>
              <label>
                Cuenta
                <select className="select" required value={cuenta} onChange={(e) => setCuenta(e.target.value)}>
                  <option value="">Seleccionar cuenta</option>
                  {cuentas.map((c) => <option key={c}>{c}</option>)}
                </select>
              </label>
              <label>
                Monto recibido ({item.moneda})
                <input className="input" inputMode="decimal" required value={monto} onChange={(e) => setMonto(e.target.value)} />
              </label>
              <label>
                Fecha del ingreso
                <input className="input" type="date" required max={hoyVE()} value={fecha} onChange={(e) => setFecha(e.target.value)} />
              </label>
              <label>
                Referencia bancaria o recibo
                <input className="input" required value={referencia} onChange={(e) => setReferencia(e.target.value)} />
              </label>
              <label>
                Comprobante del ingreso
                <input className="input" type="file" required accept="image/*,application/pdf" onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} />
              </label>
            </>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.5rem', justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
            <button type="submit" className="btn btn-primary">
              {saving
                ? 'Confirmando…'
                : historico
                  ? (sinIngreso ? 'Guardar revisión y dejar pendiente' : 'Vincular ingreso existente')
                  : 'Confirmar ingreso en Tesorería'}
            </button>
          </div>
        </fieldset>
      </form>
    </Modal>
  );
}
