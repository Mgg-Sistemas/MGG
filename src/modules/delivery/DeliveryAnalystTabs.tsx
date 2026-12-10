import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { usePermissions } from '@/modules/auth/PermissionsContext';
import { Modal } from '@/shared/ui/Modal';
import { toast } from '@/shared/ui/Toast';
import { previewGaleria } from '@/shared/lib/reportePreview';
import { etiquetaEstado, fechaHoraVE, type FotoDelivery } from './delivery';
import { minutosTxt, minutosPromedio, repartidoresDe, type FilaHistorialDelivery } from './deliveryPanel';
import { ESTADOS_FILTRO, ORIGENES_FILTRO, filtrarHistorial, textoReporteGeneral, type FiltroEstadoDelivery, type FiltroOrigenDelivery } from './deliveryReporte';
import { buscarHistorialDelivery, conductoresHistorial, tiempoPedidoHistorial } from './deliveryAnalista';
import { pdfHistorialDelivery, pdfPorDelivery } from './deliveryPdf';
import { urlFotoDelivery } from './delivery.repository';
import { WhatsappDeliveryModal } from './WhatsappDeliveryModal';
import './deliveryAnalista.css';

type Fila = FilaHistorialDelivery;
export function CabeceraAnalista({ titulo, descripcion, children }: { titulo: string; descripcion: string; children?: ReactNode }) {
  return <header className="dlva-cabecera"><div><span className="dlva-ceja">DELIVERY · GESTIÓN Y CONTROL</span><h2>{titulo}</h2><p>{descripcion}</p></div><div className="dlva-acciones">{children}</div></header>;
}
export function IndicadoresAnalista({ items }: { items: { titulo: string; valor: ReactNode; tono?: string; detalle?: string }[] }) {
  return <div className="dlva-indicadores">{items.map(i => <div key={i.titulo} className={`dlva-indicador ${i.tono ?? ''}`}><span>{i.titulo}</span><strong>{i.valor}</strong>{i.detalle && <small>{i.detalle}</small>}</div>)}</div>;
}
function SinResultados({ texto = 'Prueba otro período o ajusta los filtros.', limpiar }: { texto?: string; limpiar?: () => void }) {
  return <div className="dlva-vacio"><span aria-hidden="true">⌕</span><h3>No hay resultados para mostrar</h3><p>{texto}</p>{limpiar && <button className="btn btn-ghost" onClick={limpiar}>Limpiar filtros</button>}</div>;
}
function Estado({ f }: { f: Fila }) { return <span className={`dlv-pill est-${f.estado}`}>{etiquetaEstado(f.estado, f.origen, f.motivo_cancel)}</span>; }
function useAhora() { const [ahora, setAhora] = useState(Date.now()); useEffect(() => { const t = setInterval(() => setAhora(Date.now()), 30000); return () => clearInterval(t); }, []); return ahora; }
function CronologiaPedido({ f }: { f: Fila }) {
  const ahora = useAhora();
  const pasos = [{ nombre: 'Pedido tomado', fecha: f.fecha, hecho: true },
    { nombre: 'En camino', fecha: f.en_ruta_en, hecho: !!f.en_ruta_en },
    { nombre: f.estado === 'cancelado' ? etiquetaEstado(f.estado, f.origen, f.motivo_cancel) : 'Entrega en destino', fecha: f.cancelado_en || f.entregado_en, hecho: ['cancelado','entregado'].includes(f.estado) }];
  return <><ol className="dlva-cronologia">{pasos.map((p, i) => <li key={i} className={p.hecho ? 'hecho' : ''}><span className="dlva-hito" aria-hidden="true">{p.hecho ? '✓' : i + 1}</span><div><strong>{p.nombre}</strong><time>{p.fecha ? fechaHoraVE(p.fecha) : p.hecho ? 'Hora no registrada' : 'Pendiente'}</time></div></li>)}</ol>
    <div className="dlva-tiempo"><span>{['aceptado','en_ruta'].includes(f.estado) ? 'Tiempo del pedido en curso' : 'Duración del pedido'}</span><strong>{minutosTxt(tiempoPedidoHistorial(f, ahora))}</strong><small>Desde la toma de este pedido. No es el tiempo estimado de la ruta.</small></div></>;
}
function DetallePedido({ f }: { f: Fila }) {
  const { can, isAdmin } = usePermissions();
  const [cargando, setCargando] = useState(false);
  async function verFotos(fotos: FotoDelivery[]) {
    setCargando(true);
    try { const items = await Promise.all(fotos.map(async foto => ({ url: await urlFotoDelivery(foto.path), filename: foto.filename, etiqueta: f.oc }))); previewGaleria(items); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudieron abrir las evidencias.', 'error'); }
    finally { setCargando(false); }
  }
  return <div className="dlva-detalle"><div className="dlva-detalle-head"><div><small>{f.origen === 'almacen' ? 'Retiro de almacén' : 'Orden de compra'}</small><h3>{f.oc}</h3></div><Estado f={f} /></div>
    <dl className="dlva-ficha"><div><dt>Conductor</dt><dd>{f.repartidor}</dd></div><div><dt>Recogida</dt><dd>{f.proveedor}</dd></div><div><dt>Destino registrado</dt><dd>{f.almacen_entrega || 'Sin registro de entrega'}</dd></div></dl>
    <CronologiaPedido f={f} />
    {f.productos && <p><strong>Ítems de la orden</strong><br />{f.productos}</p>}
    {(f.motivo_cancel || f.nota_entrega) && <div className="dlva-nota"><strong>{f.estado === 'cancelado' ? 'Motivo del cierre' : 'Nota de entrega'}</strong><p>{f.motivo_cancel || f.nota_entrega}</p></div>}
    <div className="dlva-evidencias"><strong>Evidencias</strong>{(['recibo','factura','entrega'] as const).map(tipo => {
      const fotos = f.evidencias?.[tipo] ?? [];
      return <button key={tipo} type="button" className="btn btn-ghost" disabled={!fotos.length || cargando} onClick={() => void verFotos(fotos)}>{({recibo:'Recogida',factura:'Factura',entrega:'Entrega'})[tipo]} <b>{fotos.length}</b></button>;
    })}</div>
    {(isAdmin || can('pedidos','lectura')) && <Link className="btn btn-ghost" to={`/app/pedidos?detalle=${encodeURIComponent(f.orden_id)}`}>Abrir orden ↗</Link>}
  </div>;
}
function TablaPedidos({ filas, onAbrir }: { filas: Fila[]; onAbrir: (f: Fila) => void }) {
  const ahora = useAhora();
  const [pagina, setPagina] = useState(1);
  const clave = filas.map(f => f.id).join(',');
  useEffect(() => setPagina(1), [clave]);
  const paginas = Math.max(1, Math.ceil(filas.length / 20)), actual = Math.min(pagina, paginas);
  return <><div className="table-wrap dlva-tabla"><table className="table"><thead><tr><th>Pedido / recogida</th><th>Conductor</th><th>Estado</th><th>Tomado / duración</th><th>Detalle</th></tr></thead><tbody>
    {filas.slice((actual - 1) * 20, actual * 20).map(f => <tr key={f.id}><td><button className="dlva-enlace" onClick={() => onAbrir(f)}>{f.oc}</button><small>{f.proveedor}</small></td><td>{f.repartidor}</td><td><Estado f={f} /></td><td><span>{fechaHoraVE(f.fecha)}</span><small>{minutosTxt(tiempoPedidoHistorial(f, ahora))}{['aceptado','en_ruta'].includes(f.estado) ? ' · en curso' : ''}</small></td><td><button type="button" className="btn btn-ghost btn-sm" onClick={() => onAbrir(f)}>Ver detalle <span aria-hidden="true">↗</span></button><small>{f.fotos} evidencias</small></td></tr>)}
  </tbody></table></div>{paginas > 1 && <div className="dlva-paginacion"><button className="btn btn-ghost" disabled={actual === 1} onClick={() => setPagina(actual - 1)}>Anterior</button><span>{actual} de {paginas} · {filas.length} pedidos</span><button className="btn btn-ghost" disabled={actual === paginas} onClick={() => setPagina(actual + 1)}>Siguiente</button></div>}</>;
}
function useFiltros(filas: Fila[]) {
  const [texto,setTexto] = useState(''), [repartidor,setRepartidor] = useState('');
  const [estado,setEstado] = useState<FiltroEstadoDelivery>(''), [origen,setOrigen] = useState<FiltroOrigenDelivery>('');
  const visibles = useMemo(() => buscarHistorialDelivery(filtrarHistorial(filas,{estado,repartidor,origen}),texto).sort((a,b) => b.fecha.localeCompare(a.fecha)), [filas,estado,repartidor,origen,texto]);
  const limpiar = () => { setTexto(''); setRepartidor(''); setEstado(''); setOrigen(''); };
  const controles = <div className="dlva-filtros"><label className="dlva-busqueda">Buscar<input className="input" placeholder="Orden, proveedor, conductor o ítem…" value={texto} onChange={e => setTexto(e.target.value)} /></label>
    <label>Estado<select className="select" value={estado} onChange={e => setEstado(e.target.value as FiltroEstadoDelivery)}>{ESTADOS_FILTRO.map(x => <option key={x.valor} value={x.valor}>{x.label}</option>)}</select></label>
    <label>Conductor<select className="select" value={repartidor} onChange={e => setRepartidor(e.target.value)}><option value="">Todos</option>{repartidoresDe(filas).map(r => <option key={r}>{r}</option>)}</select></label>
    <label>Origen<select className="select" value={origen} onChange={e => setOrigen(e.target.value as FiltroOrigenDelivery)}>{ORIGENES_FILTRO.map(x => <option key={x.valor} value={x.valor}>{x.label}</option>)}</select></label>
    {(texto || estado || repartidor || origen) && <button className="btn btn-ghost" onClick={limpiar}>Limpiar</button>}</div>;
  return {visibles, controles, limpiar, estado, repartidor, origen};
}
export function HistoricoTab({ filas, desde, hasta }: { filas: Fila[]; desde: string; hasta: string }) {
  const f = useFiltros(filas), [detalle,setDetalle] = useState<Fila | null>(null), [generando,setGenerando] = useState(false), [whatsapp,setWhatsapp] = useState<string | null>(null);
  const opciones = { desde,hasta,estado:f.estado || null,repartidor:f.repartidor || null,origen:f.origen || null,filas:f.visibles };
  return <section className="dlva-seccion"><CabeceraAnalista titulo="Histórico de pedidos" descripcion="Consulta cada toma, sus evidencias y el resultado de la entrega.">
    <button className="btn btn-ghost" disabled={generando || !f.visibles.length} onClick={() => {setGenerando(true); void pdfHistorialDelivery(opciones).catch(e=>toast(e.message,'error')).finally(()=>setGenerando(false));}}>{generando?'Generando…':'Exportar PDF'}</button>
    <button className="btn btn-ghost" disabled={!f.visibles.length} onClick={() => setWhatsapp(textoReporteGeneral(opciones))}>Compartir reporte</button>
  </CabeceraAnalista><IndicadoresAnalista items={[{titulo:'Pedidos encontrados',valor:f.visibles.length},{titulo:'Entregados',valor:f.visibles.filter(p=>p.estado==='entregado').length,tono:'verde'},{titulo:'En curso',valor:f.visibles.filter(p=>['aceptado','en_ruta'].includes(p.estado)).length,tono:'azul'},{titulo:'Promedio de entrega',valor:minutosTxt(minutosPromedio(f.visibles)),detalle:'Desde la toma hasta la entrega'}]} />
    <div className="dlva-panel">{f.controles}{f.visibles.length ? <TablaPedidos filas={f.visibles} onAbrir={setDetalle} /> : <SinResultados limpiar={f.limpiar} />}</div>
    {detalle && <Modal className="dlva-modal" minimizable={false} title={`Detalle · ${detalle.oc}`} onClose={()=>setDetalle(null)}><DetallePedido f={filas.find(p=>p.id===detalle.id) ?? detalle} /></Modal>}
    {whatsapp && <WhatsappDeliveryModal titulo="Reporte de Delivery" texto={whatsapp} onClose={()=>setWhatsapp(null)} />}
  </section>;
}
export function TrazabilidadTab({ filas }: { filas: Fila[]; cargando?: boolean }) {
  const f = useFiltros(filas), [id,setId] = useState<string | null>(null), [limite,setLimite] = useState(30);
  const actual = f.visibles.find(p=>p.id===id) ?? f.visibles[0];
  return <section className="dlva-seccion"><CabeceraAnalista titulo="Trazabilidad y horarios" descripcion="Sigue la secuencia de cada pedido. Las horas y evidencias se mantienen separadas por orden." />
    <div className="dlva-panel">{f.controles}</div>
    {!actual ? <SinResultados limpiar={f.limpiar} /> : <div className="dlva-master-detail"><aside className="dlva-listado" aria-label="Pedidos de trazabilidad"><div className="dlva-listado-title">{f.visibles.length} pedidos · más recientes primero</div>
      {f.visibles.slice(0,limite).map(p => <button key={p.id} className={`dlva-seleccion ${actual.id === p.id?'seleccionado':''}`} aria-pressed={actual.id===p.id} onClick={()=>setId(p.id)}><strong>{p.oc}</strong><span>{p.proveedor}</span><small>{p.repartidor} · {fechaHoraVE(p.fecha)}</small><Estado f={p}/></button>)}
      {limite < f.visibles.length && <button className="btn btn-ghost" onClick={()=>setLimite(n=>n+30)}>Mostrar más pedidos</button>}
    </aside><div className="dlva-panel dlva-detalle-panel"><DetallePedido key={actual.id} f={actual} /></div></div>}
  </section>;
}
export function PorDeliveryTab({ filas, desde, hasta }: { filas: Fila[]; desde: string; hasta: string }) {
  const [texto,setTexto] = useState(''), [orden,setOrden] = useState('entregados'), [id,setId] = useState<string | null>(null), [detalle,setDetalle] = useState<Fila | null>(null), [generando,setGenerando] = useState(false);
  const conductores = useMemo(()=>conductoresHistorial(filas).filter(r=>buscarHistorialDelivery(r.pedidos,texto).length).sort((a,b)=>orden==='nombre'?a.nombre.localeCompare(b.nombre):orden==='enCurso'?b.enCurso-a.enCurso:b.entregados-a.entregados),[filas,texto,orden]);
  const actual = conductores.find(r=>r.id===id) ?? conductores[0];
  return <section className="dlva-seccion"><CabeceraAnalista titulo="Actividad por conductor" descripcion="Carga de trabajo y resultados del período. Selecciona un conductor para revisar sus pedidos."><button className="btn btn-ghost" disabled={generando || !conductores.length} onClick={()=>{setGenerando(true); void pdfPorDelivery({desde,hasta,resumen:conductores.map(r=>({repartidor:r.nombre,entregados:r.entregados,cancelados:r.cancelados,enCurso:r.enCurso,minutosPromedio:r.promedio}))}).catch(e=>toast(e.message,'error')).finally(()=>setGenerando(false));}}>{generando?'Generando…':'Exportar PDF'}</button></CabeceraAnalista>
    <IndicadoresAnalista items={[{titulo:'Conductores en el período',valor:conductores.length},{titulo:'Entregados',valor:conductores.reduce((n,r)=>n+r.entregados,0),tono:'verde'},{titulo:'Pedidos en curso',valor:conductores.reduce((n,r)=>n+r.enCurso,0),tono:'azul'},{titulo:'Promedio de entrega',valor:minutosTxt(minutosPromedio(conductores.flatMap(r=>r.pedidos))),detalle:'Solo entregas con tiempo registrado'}]} />
    <div className="dlva-panel dlva-filtros"><label className="dlva-busqueda">Buscar conductor o pedido<input className="input" placeholder="Nombre, orden o proveedor…" value={texto} onChange={e=>setTexto(e.target.value)} /></label><label>Ordenar<select className="select" value={orden} onChange={e=>setOrden(e.target.value)}><option value="entregados">Más entregas</option><option value="enCurso">Más pedidos en curso</option><option value="nombre">Nombre</option></select></label></div>
    {!actual ? <SinResultados limpiar={()=>setTexto('')} /> : <div className="dlva-master-detail"><aside className="dlva-listado" aria-label="Conductores del período">{conductores.map(r=><button key={r.id} className={`dlva-seleccion ${r.id===actual.id?'seleccionado':''}`} aria-pressed={r.id===actual.id} onClick={()=>setId(r.id)}><div className="dlva-conductor-title"><span className="dlva-iniciales" aria-hidden="true">{r.nombre.split(' ').slice(0,2).map(n=>n[0]).join('')}</span><strong>{r.nombre}</strong></div><div className="dlva-cifras"><span><b>{r.entregados}</b>Entregados</span><span><b>{r.enCurso}</b>En curso</span><span><b>{r.cancelados}</b>Cancelados</span></div><small>{r.pedidos.length} pedidos · promedio {minutosTxt(r.promedio)}</small></button>)}</aside>
      <div className="dlva-panel"><div className="dlva-listado-title"><strong>{actual.nombre}</strong><span>{actual.pedidos.length} pedidos del período</span></div><TablaPedidos filas={actual.pedidos} onAbrir={setDetalle}/><p className="dlva-aclaracion">Cada toma conserva su registro, aunque después otro conductor retome la orden. El promedio mide desde la toma hasta la entrega; no mide velocidad ni tráfico.</p></div></div>}
    {detalle && <Modal className="dlva-modal" minimizable={false} title={`Detalle · ${detalle.oc}`} onClose={()=>setDetalle(null)}><DetallePedido f={filas.find(p=>p.id===detalle.id) ?? detalle}/></Modal>}
  </section>;
}


