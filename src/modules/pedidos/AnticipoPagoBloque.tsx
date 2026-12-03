import { supabase } from '@/shared/lib/supabase';
import { useEffect, useId, useState } from 'react';
import { toast } from '@/shared/ui/Toast';
import { montoMoneda } from '@/shared/lib/format';
import {
  guardarAnticipoConMetodo, METODOS_ANTICIPO, TIPOS_DESTINO_BINANCE, rotuloAnticipo, rotuloDestinoBinance, saldoTrasAnticipo,
  type AnticipoProgramado, type MetodoAnticipo, type MonedaAnticipo, type TipoDestinoBinance,
} from './anticipoTesoreria';

interface Props {
  id: string;
  total: number;
  abonado: number;
  monedaOrden: MonedaAnticipo;
  pagadoMonto?: number | null;
  pagadoMoneda?: string | null;
  plan?: AnticipoProgramado | null;
  editable: boolean;
  directo?: boolean;
  cuentaId?: string | null;
  onSaved?: () => void;
}

export function AnticipoPagoBloque(p: Props) {
  const nombreRadio = useId();
  const [modo, setModo] = useState<'pagado' | 'tesoreria'>(p.plan ? 'tesoreria' : 'pagado');
  const [moneda, setMoneda] = useState<MonedaAnticipo>(p.plan?.moneda ?? (p.pagadoMoneda === 'Bs' ? 'Bs' : p.monedaOrden));
  const [monto, setMonto] = useState(String(p.plan?.monto ?? p.pagadoMonto ?? ''));
  const [metodo, setMetodo] = useState<MetodoAnticipo | ''>(p.plan?.metodo ?? '');
  const [tipoDestino, setTipoDestino] = useState<TipoDestinoBinance>(() => p.plan?.destino?.tipo ?? 'usuario');
  const [destino, setDestino] = useState(() => p.plan?.destino?.valor ?? '');
  const [guardando, setGuardando] = useState(false);
  const [abierto, setAbierto] = useState(!!p.plan || Number(p.pagadoMonto) > 0);
  const [cuenta, setCuenta] = useState<{ monto: number; abonado: number } | null>(null);
  useEffect(() => {
    if (!p.cuentaId) return;
    let vigente = true;
    void supabase.from('cuentas_por_pagar').select('monto, abonado').eq('id', p.cuentaId).maybeSingle()
      .then(({ data }) => { if (vigente && data) setCuenta({ monto: Number(data.monto), abonado: Number(data.abonado) }); });
    return () => { vigente = false; };
  }, [p.cuentaId]);
  const abonado = cuenta?.abonado ?? p.abonado;
  const pendientes = rotuloAnticipo(p.plan, abonado);
  const saldo = Math.max(0, (cuenta?.monto ?? p.total) - abonado);
  const tienePagos = !!p.plan && abonado > p.plan.abonado_base + .001;
  const puedeEditar = p.editable && !tienePagos && saldo > 0;

  async function guardar(quitar = false) {
    const valor = Number(monto);
    if (!quitar && (!Number.isFinite(valor) || valor <= 0)) { toast('Indica un monto mayor que cero.', 'error'); return; }
    setGuardando(true);
    try {
      await guardarAnticipoConMetodo({ id: p.id, directo: p.directo, monto: quitar ? 0 : valor, moneda,
        monedaOrden: p.monedaOrden, metodo: modo === 'pagado' ? 'ya_pagado' : metodo,
        destino: !quitar && modo === 'tesoreria' && metodo === 'usdt' && destino.trim() ? { tipo: tipoDestino, valor: destino.trim() } : null });
      toast(quitar ? 'Solicitud de anticipo quitada' : modo === 'pagado' ? 'Pago anticipado guardado' : 'Anticipo pendiente enviado a Tesorería', 'success');
      p.onSaved?.();
    } catch (e) { toast(e instanceof Error ? e.message : 'No se pudo guardar el anticipo.', 'error'); }
    finally { setGuardando(false); }
  }

  if (!p.editable && !p.plan && !p.pagadoMonto) return null;
  return (
    <section className="card" style={{ marginTop: '.75rem' }}>
      <h3 className="card-title">💵 Pago anticipado</h3>
      {pendientes && <p className="badge warning">{pendientes}</p>}
      {pendientes && rotuloDestinoBinance(p.plan) && <p className="muted">{rotuloDestinoBinance(p.plan)}</p>}
      {p.plan && !pendientes && <p className="muted">El anticipo programado ya fue cubierto con pagos de Tesorería.</p>}
      {Number(p.pagadoMonto) > 0 && <p className="muted">Anticipo registrado: <strong>{montoMoneda(Number(p.pagadoMonto), p.pagadoMoneda === 'Bs' ? 'Bs' : 'USD')}</strong></p>}
      {pendientes && p.plan && <p className="muted">Saldo restante pendiente después del anticipo: <strong>{montoMoneda(saldoTrasAnticipo(p.plan, abonado, saldo), p.monedaOrden)}</strong></p>}
      <p className="muted">Saldo de la cuenta: <strong>{montoMoneda(saldo, p.monedaOrden)}</strong></p>
      {puedeEditar && <>
        <label><input type="checkbox" checked={abierto} onChange={(e) => setAbierto(e.target.checked)} /> Registrar o editar el anticipo</label>
        {abierto && <fieldset disabled={guardando} style={{ border: 0, margin: '.5rem 0 0', padding: 0 }}>
          <legend>Estado del anticipo</legend>
          <div style={{ display: 'flex', gap: '.75rem', flexWrap: 'wrap', marginBottom: '.5rem' }}>
            <label><input type="radio" name={nombreRadio} checked={modo === 'pagado'} onChange={() => setModo('pagado')} /> Se pagó el abonado</label>
            <label><input type="radio" name={nombreRadio} checked={modo === 'tesoreria'} onChange={() => setModo('tesoreria')} /> Debe pagarlo Tesorería</label>
          </div>
          <div className="form-grid">
            <label className="form-row">Moneda<select className="select" value={moneda}
              onChange={(e) => { setMoneda(e.target.value === 'Bs' ? 'Bs' : 'USD'); setMetodo(''); }}>
              <option value="USD">$ (USD)</option><option value="Bs">Bs</option>
            </select></label>
            <label className="form-row">Monto<input className="input mono" type="number" min=".01" step=".01" value={monto} onChange={(e) => setMonto(e.target.value)} /></label>
            {modo === 'tesoreria' && <label className="form-row">Método de pago del anticipo
              <select className="select" value={metodo} onChange={(e) => setMetodo(e.target.value as MetodoAnticipo | '')}>
                <option value="">Selecciona…</option>
                {Object.entries(METODOS_ANTICIPO).filter(([k]) => (k === 'transferencia_bs') === (moneda === 'Bs'))
                  .map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </select>
            </label>}
          </div>
          {modo === 'tesoreria' && metodo === 'usdt' && <div className="form-grid">
            <label className="form-row">Tipo de destino Binance
              <select className="select" value={tipoDestino}
                onChange={(e) => { setTipoDestino(e.target.value as TipoDestinoBinance); setDestino(''); }}>
                {Object.entries(TIPOS_DESTINO_BINANCE).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </select>
            </label>
            <label className="form-row">Destino
              <input className="input mono" maxLength={120} value={destino} onChange={(e) => setDestino(e.target.value)}
                placeholder={TIPOS_DESTINO_BINANCE[tipoDestino]} spellCheck={false} autoComplete="off" />
            </label>
          </div>}
          <button type="button" className="btn btn-primary" disabled={guardando || (modo === 'tesoreria' && !metodo)} onClick={() => void guardar()}>{guardando ? 'Guardando…' : 'Guardar anticipo'}</button>
          {p.plan && <button type="button" className="btn btn-ghost" disabled={guardando} onClick={() => void guardar(true)}>Quitar solicitud</button>}
          <p className="muted">{modo === 'tesoreria' ? 'Tesorería registra el abono. El saldo se reduce al efectuar el pago.' : 'El anticipo ya pagado se descuenta del saldo y queda en la trazabilidad.'}</p>
        </fieldset>}
      </>}
    </section>
  );
}
