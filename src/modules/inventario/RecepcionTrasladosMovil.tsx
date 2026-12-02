import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { CompartirWhatsapp } from '@/shared/ui/CompartirWhatsapp';
import { toast } from '@/shared/ui/Toast';
import { useRealtime } from '@/shared/lib/useRealtime';
import { ConteoTrasladoCampos } from './ConteoTrasladoCampos';
import type { ConteoTraslado } from './recepcionDetalleTraslado';
import { nombreAlmacenVisible } from './sectorizacion';
import { anularTrasladoTransito, mensajeTrasladoRecibido, recibirTrasladoTransito, trasladosPendientes, type TrasladoTransito } from './trasladosTransito';

export function RecepcionTrasladosMovil({ almacen, canWrite, actorName, onVolver, onCambio }: {
  almacen: string; canWrite: boolean; actorName: string | null; onVolver: () => void; onCambio: () => void;
}) {
  const [modo, setModo] = useState<'destino' | 'origen'>('destino');
  const [lista, setLista] = useState<TrasladoTransito[]>([]);
  const [elegido, setElegido] = useState<TrasladoTransito | null>(null);
  const [anulando, setAnulando] = useState(false);
  const [error, setError] = useState('');
  const turno = useRef(0);
  const cargar = useCallback(async () => {
    const actual = ++turno.current;
    try {
      const pendientes = await trasladosPendientes(almacen, modo);
      if (actual !== turno.current) return;
      setLista(pendientes);
      setError('');
    } catch (e) {
      if (actual === turno.current) setError(e instanceof Error ? e.message : 'No se pudieron cargar los traslados.');
    }
  }, [almacen, modo]);
  useEffect(() => { void cargar(); return () => { turno.current += 1; }; }, [cargar]);
  useRealtime(['traslados_transito'], () => { void cargar(); });

  function actualizar() {
    setElegido(null);
    void cargar();
    onCambio();
  }

  async function anular(t: TrasladoTransito) {
    const motivo = window.prompt(`¿Por qué se anula ${t.codigo}? El material vuelve al origen.`);
    if (!motivo?.trim()) return;
    setAnulando(true);
    try {
      await anularTrasladoTransito(t.id, motivo.trim(), actorName);
      toast(`${t.codigo} anulado`, 'success');
      actualizar();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo anular el traslado.', 'error');
    } finally { setAnulando(false); }
  }

  if (elegido) return <Contar t={elegido} canWrite={canWrite} actorName={actorName} onCerrar={() => setElegido(null)} onHecho={actualizar} />;
  return (
    <div className="surt-form">
      <div className="surt-form-titulo"><strong>Traslados · {nombreAlmacenVisible(almacen)}</strong></div>
      <div className="view-toggle">
        <button type="button" className={modo === 'destino' ? 'active' : ''} onClick={() => { if (modo !== 'destino') { setLista([]); setModo('destino'); } }}>Por recibir</button>
        <button type="button" className={modo === 'origen' ? 'active' : ''} onClick={() => { if (modo !== 'origen') { setLista([]); setModo('origen'); } }}>En camino</button>
      </div>
      {error && <p role="alert">{error}</p>}
      {!error && !lista.length && <p className="muted">No hay traslados pendientes.</p>}
      {lista.map((t) => (
        <article className="card" key={t.id}>
          <strong>{t.codigo}</strong>
          <p>{nombreAlmacenVisible(t.origen)} → {nombreAlmacenVisible(t.destino)}</p>
          <ul>{t.items.map((x) => <li key={x.producto_id}>{x.nombre} · {x.cantidad} {x.unidad}</li>)}</ul>
          {t.nota && <p>{t.nota}</p>}
          {canWrite && (modo === 'destino'
            ? <button type="button" className="btn btn-primary btn-grande" onClick={() => setElegido(t)}>📥 Recibir</button>
            : <button type="button" className="btn btn-ghost btn-grande" disabled={anulando} onClick={() => void anular(t)}>Anular traslado</button>)}
        </article>
      ))}
      <button type="button" className="btn btn-ghost btn-grande" onClick={onVolver}>← Volver</button>
    </div>
  );
}

function Contar({ t, canWrite, actorName, onCerrar, onHecho }: {
  t: TrasladoTransito; canWrite: boolean; actorName: string | null; onCerrar: () => void; onHecho: () => void;
}) {
  const [conteos, setConteos] = useState<(ConteoTraslado | null)[]>([]);
  const [nota, setNota] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [hecho, setHecho] = useState<TrasladoTransito | null>(null);
  const confirmados = conteos.filter((c): c is ConteoTraslado => c !== null);
  const listo = t.items.length > 0 && confirmados.length === t.items.length;

  async function recibir(e: FormEvent) {
    e.preventDefault();
    if (!listo || !canWrite || guardando) return;
    setGuardando(true);
    try {
      setHecho(await recibirTrasladoTransito(t.id, confirmados, nota, actorName));
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo recibir el traslado.', 'error');
    } finally { setGuardando(false); }
  }
  if (hecho) return (
    <div className="surt-form">
      <div className="surt-form-titulo"><strong>Traslado {hecho.codigo} recibido</strong></div>
      <CompartirWhatsapp texto={mensajeTrasladoRecibido(hecho)} />
      <button type="button" className="btn btn-ghost btn-grande" onClick={onHecho}>← Volver a traslados</button>
    </div>
  );
  return (
    <form className="surt-form" onSubmit={(e) => void recibir(e)}>
      <div className="surt-form-titulo"><strong>Recibir · {t.codigo}</strong></div>
      <ConteoTrasladoCampos items={t.items} disabled={guardando || !canWrite} onChange={setConteos} />
      <label htmlFor="traslado-nota-recepcion">Nota general (opcional)</label>
      <textarea id="traslado-nota-recepcion" className="input" value={nota} onChange={(e) => setNota(e.target.value)} disabled={guardando} />
      <button type="submit" className="btn btn-primary surt-guardar" disabled={guardando || !listo || !canWrite}>
        {guardando ? 'Dando entrada…' : '✅ Recibir y dar entrada'}
      </button>
      <button type="button" className="btn btn-ghost btn-grande" onClick={onCerrar} disabled={guardando}>← Otro traslado</button>
    </form>
  );
}
