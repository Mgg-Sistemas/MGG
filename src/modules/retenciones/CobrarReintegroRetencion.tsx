import { VerAvisoReintegroProveedor } from './AvisoReintegroProveedor';
import { SoportesReintegro } from './SoportesReintegro';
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
  const [referencia, setReferencia] = useState(item.avisoCompras?.referencia ?? '');
  const moneda = historico ? item.moneda : 'Bs';
  const esperado = historico && moneda === 'USD' ? item.montoUsd ?? 0 : item.montoBs;
  const [monto, setMonto] = useState(numeroATexto(esperado));
  const [fecha, setFecha] = useState(item.avisoCompras?.fecha ?? hoyVE());
  const [archivos, setArchivos] = useState<File[]>([]);
  const [usarSoportesCompras, setUsarSoportesCompras] = useState(false);
  const soportesCompras = item.avisoCompras?.soportes ?? [];
  const [subidos] = useState(() => new Map<File | string, string>());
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
          if (vivo) setCajas(r.filter((c) => !c.externo && c.moneda === 'Bs' && c.tipo !== 'centro_acopio'));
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
      void Promise.resolve(supabase.from('caja_saldos').select('cuenta').eq('caja_id', caja).eq('moneda', moneda))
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
  }, [caja, moneda]);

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
        if (!(esperado > 0)) throw new Error('Verifica el importe retenido en Bs antes de registrar el reintegro.');
        const valor = montoReintegro(monto);
        if (Math.abs(valor - esperado) > 0.001) throw new Error('El monto debe coincidir con la deuda pendiente. Actualiza la lista si el importe cambió.');
        const fuentes = usarSoportesCompras
          ? soportesCompras.map((soporte) => ({ clave: soporte.path, nombre: soporte.nombre, tipo: soporte.tipo }))
          : archivos.map((archivo) => ({ clave: archivo, nombre: archivo.name, tipo: archivo.type }));
        if (!caja || !cuenta || !referencia.trim() || !fuentes.length) {
          throw new Error('Selecciona caja y cuenta, e indica referencia y comprobante.');
        }
        if (!fecha || fecha > hoyVE()) throw new Error('Indica una fecha válida que no sea futura.');
        const soportes = [];
        for (const fuente of fuentes) {
          let path = subidos.get(fuente.clave);
          if (!path) {
            let contenido: Blob;
            if (typeof fuente.clave === 'string') {
              const { data, error } = await supabase.storage.from('avisos-reintegro-proveedor').download(fuente.clave);
              if (error || !data) {
                throw new Error('No se pudo recuperar el soporte de Compras. Vuelve a intentarlo o adjunta el comprobante.');
              }
              contenido = data;
            } else {
              contenido = fuente.clave;
            }
            const nombreSeguro = fuente.nombre.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-80);
            path = (item.ordenId || 'retenciones') + '/reintegro-retencion-' + crypto.randomUUID() + '-' + nombreSeguro;
            const { error } = await supabase.storage.from('compras-oc').upload(path, contenido, { contentType: fuente.tipo });
            if (error) throw new Error(error.message);
            subidos.set(fuente.clave, path);
          }
          soportes.push({ path, nombre: fuente.nombre.slice(0, 255), tipo: fuente.tipo });
        }
        await confirmarIngresoRetencion(item.id, {
          cajaId: caja,
          cuenta,
          referencia: referencia.trim(),
          comprobantePath: soportes[0].path, soportes,
          monto: valor,
          moneda,
          fecha,
        });
      }
      toast(
        historico
          ? sinIngreso
            ? 'Revisión guardada. El reintegro vuelve a pendientes; el saldo no cambió.'
            : 'Ingreso vinculado. El saldo no se acreditó otra vez.'
          : 'REINTEGRO POR PROVEEDOR registrado en Tesorería.',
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
    <Modal title={historico ? 'Cotejar reintegro histórico' : 'Reintegro por proveedor'} onClose={() => { if (!saving) onClose(); }}>
      {item.avisoCompras && <VerAvisoReintegroProveedor aviso={item.avisoCompras} />}
      <p>{item.proveedor} · {esperado.toLocaleString('es-VE', { minimumFractionDigits: 2 })} {moneda}</p>
      {!historico && !(esperado > 0) && <p role="alert">Monto retenido en Bs por verificar. Revisa la retención de origen antes de acreditar el ingreso.</p>}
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
                    Importe verificado ({moneda})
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
                Monto recibido ({moneda})
                <input className="input" inputMode="decimal" required value={monto} onChange={(e) => setMonto(e.target.value)} />
              </label>
              <label>
                Fecha del reintegro
                <input className="input" type="date" required max={hoyVE()} value={fecha} onChange={(e) => setFecha(e.target.value)} />
              </label>
              <label>
                Referencia bancaria o recibo
                <input className="input" required value={referencia} onChange={(e) => setReferencia(e.target.value)} />
              </label>
              {soportesCompras.length > 0 && <label>
                <input type="checkbox" checked={usarSoportesCompras} onChange={(e) => setUsarSoportesCompras(e.target.checked)} />
                {' '}Usar como comprobantes los soportes revisados de Compras ({soportesCompras.length})
              </label>}
              {!usarSoportesCompras && <SoportesReintegro archivos={archivos} onChange={setArchivos} />}
            </>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.5rem', justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
            <button type="submit" className="btn btn-primary" disabled={!historico && !(esperado > 0)}>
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
