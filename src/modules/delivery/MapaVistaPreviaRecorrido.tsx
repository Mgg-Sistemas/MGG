import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { PUERTO_ORDAZ } from './delivery';
import { escaparHtml } from './deliveryPanel';
import { etiquetaPedidoRecorrido, type ParadaRecorrido } from './recorridoDelivery';
import type { RutaCalculada } from './deliveryRutas';

/** Solo dibuja la selección: no toma pedidos, no inicia navegación ni escribe en la base. */
export function MapaVistaPreviaRecorrido({ paradas, ruta }: { paradas: ParadaRecorrido[]; ruta: RutaCalculada | null }) {
  const contenedor = useRef<HTMLDivElement>(null), mapa = useRef<L.Map | null>(null), capa = useRef<L.LayerGroup | null>(null);
  useEffect(() => {
    if (!contenedor.current) return;
    const m = L.map(contenedor.current, { center: PUERTO_ORDAZ, zoom: 12 });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom:19, attribution:'&copy; OpenStreetMap' }).addTo(m);
    mapa.current=m; capa.current=L.layerGroup().addTo(m);
    const resize=new ResizeObserver(()=>m.invalidateSize()); resize.observe(contenedor.current);
    return ()=>{ resize.disconnect(); m.remove(); mapa.current=null; capa.current=null; };
  },[]);
  useEffect(()=>{
    const m=mapa.current, g=capa.current;
    if (!m || !g) return;
    g.clearLayers(); let numero=0;
    for (const p of paradas) {
      const esYo=p.tipo==='yo', esEntrega=p.tipo==='entrega';
      const texto=esYo?'Tú':String(++numero), color=esYo?'#0284c7':esEntrega?'#059669':'#b45309';
      L.marker([p.punto.lat,p.punto.lng],{icon:L.divIcon({className:'dlv-preview-pin',html:`<span style="background:${color}">${texto}</span>`,iconSize:[32,32],iconAnchor:[16,16]})})
        .bindTooltip(escaparHtml(p.nombre),{direction:'top'})
        .bindPopup(`<strong>${esYo?'Ubicación actual':esEntrega?'Entregar':'Recoger'} · ${escaparHtml(p.nombre)}</strong><br>${p.pedidos.map(etiquetaPedidoRecorrido).map(escaparHtml).join(', ')}`).addTo(g);
    }
    if(ruta?.linea.length) L.polyline(ruta.linea,{color:ruta.fuente==='osrm'?'#0284c7':'#64748b',weight:5,dashArray:ruta.fuente==='osrm'?undefined:'8 8'}).addTo(g);
    const puntos:L.LatLngExpression[]=paradas.map(p=>[p.punto.lat,p.punto.lng]);
    if(ruta) puntos.push(...ruta.linea);
    if(puntos.length) m.fitBounds(L.latLngBounds(puntos),{padding:[35,35],maxZoom:16});
  },[paradas,ruta]);
  return <div ref={contenedor} className="dlv-preview-mapa" role="region" aria-label="Vista previa del recorrido seleccionado"/>;
}
