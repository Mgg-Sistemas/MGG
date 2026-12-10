import { useEffect, useMemo, useState } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { toast } from '@/shared/ui/Toast';
import { claveDelivery, type PedidoDelivery } from './delivery';
import { calcularMejorRuta, distanciaTxt, tiempoRutaTxt, type LugarDelivery, type PuntoMapa, type RutaCalculada, type UbicacionesProveedores } from './deliveryRutas';
import { armarRecorrido, etiquetaPedidoRecorrido } from './recorridoDelivery';
import { tomarRecorrido } from './delivery.repository';
import { MapaVistaPreviaRecorrido } from './MapaVistaPreviaRecorrido';
import './planificarRecorrido.css';

export function PlanificarRecorrido({ disponibles, propios, yo, provs, lugares, onClose, onHecho, onUbicar }: {
  disponibles: PedidoDelivery[]; propios: PedidoDelivery[]; yo: PuntoMapa | null;
  provs: UbicacionesProveedores; lugares: LugarDelivery[]; onClose: () => void; onHecho: () => void; onUbicar?: () => Promise<unknown>;
}) {
  const [elegidos, setElegidos] = useState<string[]>([]), [capacidad, setCapacidad] = useState(false), [guardando, setGuardando] = useState(false);
  const [vistaPrevia,setVistaPrevia]=useState(false), [ubicando,setUbicando]=useState(false);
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
  return <Modal title={vistaPrevia ? 'Vista previa del recorrido' : 'Elegir pedidos para el recorrido'} className={vistaPrevia ? 'dlv-preview-modal' : undefined} minimizable={false} onClose={() => { if (!guardando) onClose(); }} compact={!vistaPrevia}>
    <div className="dlv-planificar">
      <p className="dlv-preview-aviso">{vistaPrevia ? 'Solo vista previa · aquí todavía no se toman ni se inician pedidos.' : '1. Elige pedidos → 2. Revisa el mapa → 3. Confirma.'}</p>
      {!vistaPrevia && <>
      {propios.length > 0 && <p>Ya a tu cargo: {propios.map(etiquetaPedidoRecorrido).join(', ')}. Se mantienen en el recorrido.</p>}
      {disponibles.map(p => <label className="dlv-plan-opcion" key={claveDelivery(p)}>
        <input type="checkbox" disabled={guardando} checked={elegidos.includes(claveDelivery(p))} onChange={e => setElegidos(ids => e.target.checked ? [...ids, claveDelivery(p)] : ids.filter(id => id !== claveDelivery(p)))} />
        <span><strong>{etiquetaPedidoRecorrido(p)}{p.urgente ? ' · Urgente' : ''}</strong><br />{p.proveedor_nombre || 'Almacén'} → {p.almacen_destino || 'Destino pendiente'}
        <small>{p.items.map(i => `${i.cantidad} ${i.unidad || ''} ${i.nombre}`).join(' · ')}</small></span>
      </label>)}
      <button type="button" className="btn btn-primary" disabled={!seleccion.length} onClick={()=>setVistaPrevia(true)}>Ver ruta en el mapa · {seleccion.length} {seleccion.length === 1 ? 'pedido' : 'pedidos'}</button>
      <small>Revisar el mapa no acepta ni inicia pedidos.</small>
      </>}
      {vistaPrevia && <>
      <div className="dlv-preview-toolbar"><button type="button" className="btn btn-ghost" disabled={guardando} onClick={()=>{setVistaPrevia(false);setCapacidad(false);}}>← Cambiar selección</button>
        {onUbicar && <button type="button" className="btn btn-ghost" disabled={ubicando} onClick={()=>{setUbicando(true);void onUbicar().catch(e=>toast(e instanceof Error?e.message:'No se pudo obtener tu ubicación.','error')).finally(()=>setUbicando(false));}}>{ubicando?'Buscando GPS…':'📍 Ubícame'}</button>}
      </div>
      <div className="dlv-preview-layout"><MapaVistaPreviaRecorrido paradas={plan.paradas} ruta={ruta}/><div className="dlv-preview-detalle">
      <strong>{plan.sinUbicacion.length || !yo ? 'Recorrido parcial' : 'Recorrido sugerido'} · {seleccion.length} {seleccion.length === 1 ? 'pedido' : 'pedidos'}</strong>
      <ol>{plan.paradas.filter(p => p.tipo !== 'yo').map((p, i) => <li key={`${p.tipo}-${i}`}>
        {p.tipo === 'recogida' ? 'Recoger' : 'Entregar'}: {p.nombre}<small>{p.pedidos.map(etiquetaPedidoRecorrido).join(', ')}</small>
      </li>)}</ol>
      {ruta && <p>{distanciaTxt(ruta.metros)} · {ruta.fuente === 'osrm' ? tiempoRutaTxt(ruta.segundos) : 'Sin ruta vial disponible'}</p>}
      {ruta?.fuente === 'osrm' && <details><summary>Sobre el tiempo estimado</summary><small>*Con tráfico: margen orientativo de 50 % más, no tráfico medido. No es el tiempo transcurrido del pedido.</small></details>}
      {!ruta && plan.paradas.length >= 2 && <p role="status">Calculando ruta…</p>}
      {!yo && <p role="alert">Sin tu ubicación: puedes revisar los puntos registrados. Pulsa Ubícame para añadir el trayecto desde donde estás.</p>}
      {plan.sinUbicacion.length > 0 && <p role="alert">Faltan ubicaciones de recogida o entrega: {plan.sinUbicacion.map(etiquetaPedidoRecorrido).join(', ')}. El mapa solo muestra los puntos registrados.</p>}
      {!plan.paradas.length && <p>No hay puntos con ubicación para esta selección.</p>}
      </div></div>
      <div className="dlv-preview-confirmar">
      <label className="dlv-plan-opcion"><input type="checkbox" checked={capacidad} disabled={guardando} onChange={e => setCapacidad(e.target.checked)} />Puedo transportar los pedidos seleccionados.</label>
      <button type="button" className="btn btn-primary" disabled={guardando || !capacidad || !seleccion.length || !yo || !!plan.sinUbicacion.length} onClick={() => void confirmar()}>{guardando ? 'Confirmando…' : 'Aceptar pedidos e iniciar recorrido'}</button>
      <small>Este último botón sí pone los pedidos a tu cargo.</small>
      </div></>}
    </div>
  </Modal>;
}
