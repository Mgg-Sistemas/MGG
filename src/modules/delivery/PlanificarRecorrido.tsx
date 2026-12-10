import { useEffect, useMemo, useState } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { toast } from '@/shared/ui/Toast';
import { claveDelivery, type PedidoDelivery } from './delivery';
import { calcularMejorRuta, distanciaTxt, tiempoRutaTxt, type LugarDelivery, type PuntoMapa, type RutaCalculada, type UbicacionesProveedores } from './deliveryRutas';
import { armarRecorrido, etiquetaPedidoRecorrido } from './recorridoDelivery';
import { tomarRecorrido } from './delivery.repository';

export function PlanificarRecorrido({ disponibles, propios, yo, provs, lugares, onClose, onHecho }: {
  disponibles: PedidoDelivery[]; propios: PedidoDelivery[]; yo: PuntoMapa | null;
  provs: UbicacionesProveedores; lugares: LugarDelivery[]; onClose: () => void; onHecho: () => void;
}) {
  const [elegidos, setElegidos] = useState<string[]>([]), [capacidad, setCapacidad] = useState(false), [guardando, setGuardando] = useState(false);
  const seleccion = useMemo(() => [...propios, ...disponibles.filter(p => elegidos.includes(claveDelivery(p)))], [propios, disponibles, elegidos]);
  const plan = useMemo(() => armarRecorrido(seleccion, yo, provs, lugares), [seleccion, yo, provs, lugares]);
  const [ruta, setRuta] = useState<RutaCalculada | null>(null);
  const puntos = JSON.stringify(plan.paradas.map(p => p.punto));
  useEffect(() => {
    let vivo = true; setRuta(null);
    const ps = JSON.parse(puntos) as PuntoMapa[];
    if (ps.length >= 2) void calcularMejorRuta(ps).then(r => { if (vivo) setRuta(r); });
    return () => { vivo = false; };
  }, [puntos]);
  useEffect(() => { setCapacidad(false); }, [elegidos]);
  async function confirmar() {
    if (guardando || !capacidad || !seleccion.length || !yo || plan.sinUbicacion.length) return;
    setGuardando(true);
    try { await tomarRecorrido(seleccion); onHecho(); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo confirmar el recorrido.', 'error'); }
    finally { setGuardando(false); }
  }
  return <Modal title="Armar recorrido" onClose={() => { if (!guardando) onClose(); }} compact>
    <div className="dlv-planificar">
      <p>Selecciona los pedidos que puedes transportar. Se toman al confirmar.</p>
      {propios.length > 0 && <p>Ya a tu cargo: {propios.map(etiquetaPedidoRecorrido).join(', ')}. Se mantienen en el recorrido.</p>}
      {disponibles.map(p => <label className="dlv-plan-opcion" key={claveDelivery(p)}>
        <input type="checkbox" disabled={guardando} checked={elegidos.includes(claveDelivery(p))} onChange={e => setElegidos(ids => e.target.checked ? [...ids, claveDelivery(p)] : ids.filter(id => id !== claveDelivery(p)))} />
        <span><strong>{etiquetaPedidoRecorrido(p)}{p.urgente ? ' · Urgente' : ''}</strong><br />{p.proveedor_nombre || 'Almacén'} → {p.almacen_destino || 'Destino pendiente'}
        <small>{p.items.map(i => `${i.cantidad} ${i.unidad || ''} ${i.nombre}`).join(' · ')}</small></span>
      </label>)}
      <strong>Recorrido sugerido · {seleccion.length} pedidos</strong>
      <ol>{plan.paradas.filter(p => p.tipo !== 'yo').map((p, i) => <li key={`${p.tipo}-${i}`}>
        {p.tipo === 'recogida' ? 'Recoger' : 'Entregar'}: {p.nombre}<small>{p.pedidos.map(etiquetaPedidoRecorrido).join(', ')}</small>
      </li>)}</ol>
      {ruta && <p>{distanciaTxt(ruta.metros)} · {ruta.fuente === 'osrm' ? tiempoRutaTxt(ruta.segundos) : 'Sin ruta vial disponible'}</p>}
      {!yo && <p role="alert">Activa la ubicación para preparar el recorrido.</p>}
      {plan.sinUbicacion.length > 0 && <p role="alert">Faltan ubicaciones de recogida o entrega: {plan.sinUbicacion.map(etiquetaPedidoRecorrido).join(', ')}.</p>}
      <label className="dlv-plan-opcion"><input type="checkbox" checked={capacidad} disabled={guardando} onChange={e => setCapacidad(e.target.checked)} />Puedo transportar los pedidos seleccionados.</label>
      <button type="button" className="btn btn-primary" disabled={guardando || !capacidad || !seleccion.length || !yo || !!plan.sinUbicacion.length} onClick={() => void confirmar()}>{guardando ? 'Confirmando…' : 'Confirmar pedidos e iniciar recorrido'}</button>
    </div>
  </Modal>;
}
