/* ============================================================
   MGG · Delivery Móvil · Estilo Ridery / Yummy Partner
   Lienzo nocturno con mapa como protagonista, navegación giro a giro,
   fases claras con fotos obligatorias y ergonomía a un pulgar.
   ============================================================ */
import { CargaEnLinea, CargaModulo } from '@/shared/ui/CargaModulo';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useSession } from '@/modules/auth/authStore';
import { usePermissions } from '@/modules/auth/PermissionsContext';
import { useRealtime } from '@/shared/lib/useRealtime';
import { CANALES_DELIVERY, type CanalDelivery } from './delivery';
import { toast } from '@/shared/ui/Toast';
import { Modal, ConfirmDialog } from '@/shared/ui/Modal';
import { CompartirWhatsapp } from '@/shared/ui/CompartirWhatsapp';
import { Quien } from '@/shared/ui/Quien';
import { playNotificationSound } from '@/shared/lib/sound';
import { emitirWebPush } from '@/shared/lib/webpush';
import {
  ALMACEN_RETIRO, MOTIVOS_CANCELACION, MOTIVOS_NO_DISPONIBLE, claveDelivery,
  esRetiroAlmacen, esRetornoPendiente, fechaHoraVE, mensajeCancelado, mensajeEntregado,
  mensajeNoDisponible, ocDe, type PedidoDelivery, type RechazoDelivery,
} from './delivery';
import {
  cancelarPedido, compartirUbicacion, listHistorialDelivery, listPedidosDelivery, listRechazosDelivery, marcarEnRuta, marcarEntregado,
  rechazarPedido, tomarPedido, useUbicacionesRuta,
} from './delivery.repository';
import { listProveedores } from '@/modules/pedidos/pedidos.repository';
import { hoyVenezuela } from '@/shared/lib/rangosFecha';
import {
  RANGOS_DELIVERY, armarFilasHistorial, minutosPromedio, minutosTxt, rangoDelivery, rangoDeliveryActivo,
  type FilaHistorialDelivery,
} from './deliveryPanel';
import { ComprobantePagoCuerpo } from './ComprobantePagoDelivery';
import { EditarFotosDeliveryModal } from './EditarFotosDelivery';
import { ChatDeliveryModal, useChatDeliveryNoLeidos } from './ChatDelivery';
import { CambiarVehiculoModal, RegistrosVehiculo } from './VehiculosPanel';
import { avisoCompatibilidad, etiquetaVehiculo } from './vehiculos';
import { registrarEventoChatDelivery, useVehiculosDelivery } from './vehiculos.repository';
import {
  armarFeed, debeEnviarUbicacion, distanciaMetros, fueCanceladoPreviamente, rechazadosPor, telHref,
  type ChipDelivery, type EnvioGps,
} from './deliveryMovil';
import {
  LUGAR_LOS_PINOS, RECALCULAR_RUTA_M, calcularMejorRuta, claveRuta, distanciaTxt, tiempoRutaTxt as duracionTxt, ordenarDisponibles, paradasRuta,
  puntoLugar, puntoRecogida, siguienteParada, urlNavegacionDestino, type PuntoMapa, type RutaCalculada,
} from './deliveryRutas';
import { MapaMotorizado, type DestinoMapa } from './MapaMotorizado';
import { ModoConduccion } from './ModoConduccion';
import { usePosicionGps, type PosicionGps } from './usePosicionGps';
import { useAtencionesDelivery } from './atenciones.repository';
import type { AtencionDelivery } from './atenciones';
import { AtencionesDelivery } from './AtencionesDelivery';
import './deliveryMovil.css';
import { armarRecorrido, etiquetaPedidoRecorrido, tieneEvidenciaDelivery } from './recorridoDelivery';
import { PlanificarRecorrido } from './PlanificarRecorrido';
import { LiberarPedidoAdmin } from './LiberarPedidoAdmin';

const nombreAlmacenVisible = (a: string | null | undefined) => (a ?? '').trim() || '—';
export const RUTA_DELIVERY_TELEFONO = '/app/delivery/telefono';

const GPS_KEY = 'mgg_delivery_gps_activo';
const leerGps = () => { try { return localStorage.getItem(GPS_KEY) !== '0'; } catch { return true; } };
const GPS_VIGENTE_MS = 2 * 60 * 1000;
const errMsg = (err: unknown, defecto: string) => (err instanceof Error ? err.message : defecto);

export function DeliveryMovilView({ canal = 'delivery' }: { canal?: CanalDelivery }) {
  const { user } = useSession();
  const actor = user?.email ?? 'anon';
  const actorName = user?.user_metadata?.nombre as string | undefined;
  const quien = actorName?.trim() || actor;
  const cfgCanal = CANALES_DELIVERY[canal] ?? CANALES_DELIVERY.delivery;
  const { can, isAdmin, soloTelefono } = usePermissions();
  const canWrite = isAdmin || can(cfgCanal.modulo, 'escritura');

  const [activos, setActivos] = useState<PedidoDelivery[]>([]);
  const [cerrados, setCerrados] = useState<PedidoDelivery[]>([]);
  const [rechazos, setRechazos] = useState<RechazoDelivery[]>([]);
  const [loading, setLoading] = useState(true);

  const turno = useRef(0);
  const prevPedidosRef = useRef<Set<string> | null>(null);

  const reload = useCallback(async () => {
    const mio = ++turno.current;
    try {
      const [a, c] = await Promise.all([
        listPedidosDelivery(false, canal),
        listPedidosDelivery(true, canal).catch(() => [] as PedidoDelivery[]),
      ]);
      const r = await listRechazosDelivery(
        a.filter((p) => p.estado === 'por_tomar' || p.estado === 'cancelado').map((p) => p.orden_id),
      ).catch(() => [] as RechazoDelivery[]);
      if (mio !== turno.current) return;

      // Detección de nuevos pedidos en estado 'por_tomar' para alertar al motorizado
      const porTomarActuales = a.filter((p) => p.estado === 'por_tomar');
      if (prevPedidosRef.current !== null) {
        const nuevos = porTomarActuales.filter((p) => !prevPedidosRef.current!.has(claveDelivery(p)));
        if (nuevos.length > 0) {
          const primer = nuevos[0];
          const ordenTxt = primer.codigo || `Orden #${primer.orden_id}`;
          const titulo = canal === 'carga_pesada'
            ? '🚚 Carga Pesada: Nuevo pedido disponible'
            : '🛵 Delivery: Nuevo pedido disponible';
          const cuerpo = nuevos.length === 1
            ? `Hay 1 nuevo pedido por tomar: ${ordenTxt}. Toca para abrir.`
            : `Hay ${nuevos.length} nuevos pedidos disponibles para entrega.`;

          try { playNotificationSound(); } catch { /* ignore */ }
          void emitirWebPush({
            modulo: 'delivery',
            titulo,
            cuerpo,
            url: canal === 'carga_pesada' ? '/app/carga-pesada/telefono' : '/app/delivery/telefono',
            tag: `gt-delivery-${claveDelivery(primer).replace(/[^a-zA-Z0-9_-]/g, '_')}`,
            vibrar: true,
          });
          toast(cuerpo, 'info');
        }
      }
      prevPedidosRef.current = new Set(porTomarActuales.map((p) => claveDelivery(p)));

      setActivos(a);
      setCerrados(c);
      setRechazos(r);
    } catch (e) {
      toast(errMsg(e, 'No se pudieron cargar los pedidos'), 'error');
    } finally {
      if (mio === turno.current) setLoading(false);
    }
  }, [canal]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => { void reload(); }, [reload]);
  useRealtime(['delivery_pedidos', 'delivery_rechazos', 'ordenes', 'solicitudes_revision_almacen'], () => { void reload(); });

  const uid = user?.id ?? null;
  const feedBase = useMemo(() => armarFeed(activos, cerrados, rechazadosPor(rechazos, uid)), [activos, cerrados, rechazos, uid]);

  const gps = usePosicionGps(true);
  const yo = gps.pos;
  const [ubicacionSolicitada, setUbicacionSolicitada] = useState<PosicionGps | null>(null);

  const idsProveedores = useMemo(() => activos.map((p) => p.proveedor_id), [activos]);
  const { provs, lugares } = useUbicacionesRuta(idsProveedores);
  const losPinos = useMemo(() => puntoLugar(lugares, LUGAR_LOS_PINOS), [lugares]);

  const distDe = useCallback((p: PedidoDelivery) => {
    if (!yo) return null;
    const pt = puntoRecogida(p, provs, losPinos);
    return pt ? distanciaMetros(yo, pt) : null;
  }, [yo, provs, losPinos]);

  const feed = useMemo(() => {
    const orden = ordenarDisponibles(feedBase.filter((f) => f.disponible), (f) => distDe(f.p));
    let i = 0;
    return feedBase.map((f) => (f.disponible ? orden[i++] : f));
  }, [feedBase, distDe]);

  const propios = useMemo(() => feed.filter(f => !f.disponible && f.p.es_mio && ['aceptado', 'en_ruta'].includes(f.p.estado)).map(f => f.p), [feed]);
  const [pedidoActivoId, setPedidoActivoId] = useState<string | null>(null);
  const enCurso = propios.find(p => p.pedido_id === pedidoActivoId) ?? propios[0] ?? null;
  const [planificando, setPlanificando] = useState(false);
  const recorrido = useMemo(() => armarRecorrido(propios, yo, provs, lugares), [propios, yo, provs, lugares]);
  const proximaParada = recorrido.paradas.find(p => p.tipo !== 'yo');
  const pedidoNavegacion = proximaParada?.pedidos[0] ?? enCurso;
  useEffect(() => { if (proximaParada?.pedidos[0]?.pedido_id) setPedidoActivoId(proximaParada.pedidos[0].pedido_id); }, [proximaParada?.pedidos[0]?.pedido_id]);

  // Pestañas y estado del Bottom Sheet con Snap Points ('peek' | 'mid' | 'full')
  type SnapState = 'peek' | 'mid' | 'full';
  type TabMovil = 'en_curso' | 'por_tomar' | 'entregados';

  const [tab, setTab] = useState<TabMovil>(enCurso ? 'en_curso' : 'por_tomar');
  const [snap, setSnap] = useState<SnapState>('mid');

  // Si cambia el pedido en curso o se acepta uno, enfocar automáticamente en la carrera
  useEffect(() => {
    if (enCurso) {
      setTab('en_curso');
      setSnap('mid');
    }
  }, [enCurso?.pedido_id]);

  // Gestos táctiles en el tirador (swipe up / swipe down)
  const touchStartY = useRef<number | null>(null);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartY.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartY.current === null) return;
    const endY = e.changedTouches[0].clientY;
    const diff = endY - touchStartY.current;
    touchStartY.current = null;
    if (diff > 45) {
      // Swipe down -> colapsar
      setSnap((curr) => (curr === 'full' ? 'mid' : 'peek'));
    } else if (diff < -45) {
      // Swipe up -> expandir
      setSnap((curr) => (curr === 'peek' ? 'mid' : 'full'));
    }
  };

  const toggleSnap = () => {
    setSnap((curr) => (curr === 'peek' ? 'mid' : curr === 'mid' ? 'full' : 'mid'));
  };

  // Modales
  const [accion, setAccion] = useState<{ tipo: 'cancelar' | 'entregar' | 'no_disponible'; clave: string } | null>(null);
  const [listo, setListo] = useState<{ titulo: string; texto: string } | null>(null);
  const [fotosModalDe, setFotosModalDe] = useState<PedidoDelivery | null>(null);
  const [fotosGrupoInicial, setFotosGrupoInicial] = useState<'factura' | null>(null);
  const abrirFotos = (p: PedidoDelivery, grupo: 'factura' | null = null) => {
    setFotosGrupoInicial(grupo);
    setFotosModalDe(p);
  };
  const cerrarFotos = () => {
    setFotosModalDe(null);
    setFotosGrupoInicial(null);
  };
  const [comprobanteDe, setComprobanteDe] = useState<PedidoDelivery | null>(null);
  const [chatDe, setChatDe] = useState<PedidoDelivery | null>(null);
  const [confirmarToma, setConfirmarToma] = useState<PedidoDelivery | null>(null);
  const tomandoRef = useRef(false);
  const [cambiarVehiculoDe, setCambiarVehiculoDe] = useState<PedidoDelivery | null>(null);
  const [incidenciaDe, setIncidenciaDe] = useState<PedidoDelivery | null>(null);
  const [kmDe, setKmDe] = useState<PedidoDelivery | null>(null);
  const [modoConduccion, setModoConduccion] = useState(false);
  useEffect(() => { if (!enCurso) setModoConduccion(false); }, [enCurso]);
  const [rutaConduccion, setRutaConduccion] = useState<RutaCalculada | null>(null);
  const [modalLlamar, setModalLlamar] = useState(false);

  // Catálogo propio de vehículos (para compatibilidad, habitual y km/combustible)
  const { vehiculos: vehiculosCatalogo } = useVehiculosDelivery(canal);
  const miVehiculoHabitual = useMemo(() => {
    const em = (actor ?? '').trim().toLowerCase();
    return vehiculosCatalogo.find((v) => v.activo && (v.conductor_habitual_email ?? '').trim().toLowerCase() === em) ?? null;
  }, [vehiculosCatalogo, actor]);

  // Historial por fecha y búsqueda por producto en teléfono
  const hoy = useMemo(hoyVenezuela, []);
  const [histDesde, setHistDesde] = useState(() => rangoDelivery('semana', hoy).desde);
  const [histHasta, setHistHasta] = useState(hoy);
  const [histBuscar, setHistBuscar] = useState('');
  const [histFilas, setHistFilas] = useState<FilaHistorialDelivery[]>([]);
  const claveHistorial = JSON.stringify([canal, histDesde, histHasta, actor]);
  const [historialLeido, setHistorialLeido] = useState<string | null>(null);
  const cargandoHist = !!histDesde && !!histHasta && histDesde <= histHasta && historialLeido !== claveHistorial;
  const [provsNombre, setProvsNombre] = useState<Map<string, string>>(new Map());

  useEffect(() => {
    listProveedores()
      .then((ps) => setProvsNombre(new Map(ps.map((p) => [p.id, p.razon_social]))))
      .catch(() => { /* sin nombres */ });
  }, []);
  const [modalGpsInfo, setModalGpsInfo] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);

  const avisos = useAtencionesDelivery(feed.filter(f => !f.disponible && f.p.es_mio && ['aceptado', 'en_ruta'].includes(f.p.estado)).map(f => f.p.orden_id));
  const [atencionEnfocar, setAtencionEnfocar] = useState<AtencionDelivery | null>(null);

  // Ruta seleccionada en el mapa
  const [rutaClave, setRutaClave] = useState<string | null>(null);
  const claveRutaActiva = rutaClave ?? (enCurso ? claveDelivery(enCurso) : null);
  const feedRuta = claveRutaActiva ? feed.find((f) => claveDelivery(f.p) === claveRutaActiva) ?? null : null;
  const pedidoRuta = feedRuta && (feedRuta.disponible || feedRuta.p.estado === 'aceptado' || feedRuta.p.estado === 'en_ruta') ? feedRuta.p : null;

  const [yoRuta, setYoRuta] = useState<PuntoMapa | null>(null);
  useEffect(() => {
    if (!yo) return;
    setYoRuta((prev) => (!prev || distanciaMetros(prev, yo) > RECALCULAR_RUTA_M ? { lat: yo.lat, lng: yo.lng } : prev));
  }, [yo]);

  const paradas = useMemo(() => (propios.length > 1 && (!pedidoRuta || pedidoRuta.es_mio)
    ? armarRecorrido(propios, yoRuta, provs, lugares).paradas
    : pedidoRuta ? paradasRuta(pedidoRuta, yoRuta, provs, losPinos) : []), [propios, pedidoRuta, yoRuta, provs, lugares, losPinos]);
  const claveParadas = claveRuta(paradas.map((x) => x.punto));
  const paradasRef = useRef(paradas);
  useEffect(() => { paradasRef.current = paradas; });

  const [rutaCalc, setRutaCalc] = useState<{ clave: string; ruta: RutaCalculada } | null>(null);
  useEffect(() => {
    const ps = paradasRef.current;
    if (ps.length < 2) return;
    let vivo = true;
    void calcularMejorRuta(ps.map((x) => x.punto)).then((r) => { if (vivo) setRutaCalc({ clave: claveParadas, ruta: r }); });
    return () => { vivo = false; };
  }, [claveParadas]);

  const rutaVigente = rutaCalc && rutaCalc.clave === claveParadas && paradas.length >= 2 ? rutaCalc.ruta : null;
  const rutaMapa = useMemo(() => (pedidoRuta ? { ruta: rutaVigente, paradas } : null), [pedidoRuta, rutaVigente, paradas]);

  // Destinos para el mapa nocturno
  const destinosMapa = useMemo<DestinoMapa[]>(() => {
    const out: DestinoMapa[] = [];
    for (const f of feed) {
      if (!f.disponible) continue;
      const pt = puntoRecogida(f.p, provs, losPinos);
      if (!pt) continue;
      const m = yo ? distanciaMetros(yo, pt) : null;
      out.push({
        clave: claveDelivery(f.p),
        nombre: esRetiroAlmacen(f.p) ? ALMACEN_RETIRO : (f.p.proveedor_nombre ?? 'Proveedor'),
        punto: pt,
        metros: m,
        cercano: false,
      });
    }
    return out;
  }, [feed, provs, losPinos, yo]);

  const cuenta = useMemo<Record<ChipDelivery, number>>(() => ({
    todos: feed.length,
    por_tomar: feed.filter((f) => f.disponible).length,
    en_ruta: feed.filter((f) => !f.disponible && f.p.es_mio && (f.p.estado === 'aceptado' || f.p.estado === 'en_ruta')).length,
    entregados: feed.filter((f) => f.p.estado === 'entregado').length,
    cancelados: feed.filter((f) => f.p.estado === 'cancelado').length,
  }), [feed]);

  const pedidosDisponibles = useMemo(() => feed.filter((f) => f.disponible), [feed]);
  const tomadosPorOtro = useMemo(
    () => feed.filter((f) => !f.disponible && !f.p.es_mio && (f.p.estado === 'aceptado' || f.p.estado === 'en_ruta')).length,
    [feed],
  );

  useEffect(() => {
    if (tab !== 'entregados' || !histDesde || !histHasta || histDesde > histHasta) return;
    let vivo = true;
    listHistorialDelivery(histDesde, histHasta, canal)
      .then((rows) => {
        if (!vivo) return;
        const em = (actor ?? '').trim().toLowerCase();
        const nom = (actorName ?? '').trim().toLowerCase();
        const filas = armarFilasHistorial(rows, provsNombre).filter((f) => {
          const r = (f.repartidor ?? '').trim().toLowerCase();
          return !em || r === em || (nom && r === nom) || r.includes(em);
        });
        setHistFilas(filas);
      })
      .catch(() => { if (vivo) setHistFilas([]); })
      .finally(() => { if (vivo) setHistorialLeido(claveHistorial); });
    return () => { vivo = false; };
  }, [tab, histDesde, histHasta, canal, provsNombre, actor, actorName, claveHistorial]);

  const histFiltrado = useMemo(() => {
    const q = histBuscar.trim().toLowerCase();
    if (!q) return histFilas;
    return histFilas.filter((f) => [
      f.oc, f.proveedor, f.almacen_entrega, f.productos,
    ].some((x) => (x ?? '').toLowerCase().includes(q)));
  }, [histFilas, histBuscar]);

  const vehiculoKmActual = useMemo(() => {
    if (!kmDe) return null;
    if (kmDe.vehiculo_id) {
      return vehiculosCatalogo.find((v) => v.id === kmDe.vehiculo_id) ?? null;
    }
    return miVehiculoHabitual ?? vehiculosCatalogo.find((v) => v.activo) ?? null;
  }, [kmDe, vehiculosCatalogo, miVehiculoHabitual]);

  // Chat interno: contador de mensajes sin leer de las órdenes visibles.
  const ordenIdsChat = useMemo(() => Array.from(new Set(feed.map((f) => f.p.orden_id))), [feed]);
  const noLeidosChat = useChatDeliveryNoLeidos(ordenIdsChat);

  // Acciones operativas
  async function tomar(p: PedidoDelivery) {
    if (tomandoRef.current) return;
    tomandoRef.current = true;
    setOcupado(claveDelivery(p));
    try {
      await tomarPedido(p.orden_id, p.origen ?? 'compra');
      toast(`Aceptaste ${esRetiroAlmacen(p) ? `el retiro ${p.codigo}` : `la orden ${ocDe(p)}`}: va en camino.`, 'success');
      setRutaClave(claveDelivery(p));
      void reload();
    } catch (e) {
      toast(errMsg(e, 'No se pudo aceptar el pedido'), 'error');
      void reload();
    } finally {
      tomandoRef.current = false;
      setOcupado(null);
    }
  }

  async function enRuta(p: PedidoDelivery) {
    if (!p.pedido_id) return;
    if ((p.fotos_recibo?.length ?? 0) === 0) {
      toast('📸 Es obligatorio subir al menos 1 foto al recibir (remisión/paquetes) antes de iniciar retorno.', 'error');
      abrirFotos(p);
      return;
    }
    setOcupado(claveDelivery(p));
    try {
      await marcarEnRuta(p.pedido_id);
      toast('Iniciado retorno a la sede.', 'success');
      void reload();
    } catch (e) {
      toast(errMsg(e, 'No se pudo iniciar retorno'), 'error');
    } finally {
      setOcupado(null);
    }
  }

  function volver() { setAccion(null); setListo(null); }
  function hecho(titulo: string, texto: string) { setAccion(null); setListo({ titulo, texto }); void reload(); }

  // Parada siguiente del pedido en curso para Google Maps / Waze
  const siguiente = proximaParada ?? (enCurso ? siguienteParada(enCurso, provs, losPinos) : null);

  const handleNavegar = () => {
    if (siguiente?.punto) {
      const url = urlNavegacionDestino(siguiente.punto, yo);
      // La orden de voz no tiene gesto de clic: evita el bloqueo de ventanas emergentes.
      if (url) window.location.assign(url);
    } else if (enCurso) {
      toast('Falta la ubicación de la próxima parada para abrir Google Maps.', 'warning');
      setRutaClave(claveDelivery(enCurso));
    }
  };

  const pedidoAccion = accion ? feed.find((f) => claveDelivery(f.p) === accion.clave)?.p ?? null : null;

  return (
    <div className={`dlv-app-viewport ${snap === 'peek' ? 'solo-mapa' : ''} ${modoConduccion && enCurso ? 'conduciendo' : ''}`}>
      {/* ── CAPA 0: ESCENARIO DEL MAPA NOCTURNO A SANGRE TOTAL ── */}
      <div className="dlv-map-stage">
        <MapaMotorizado
          yo={yo}
          atenciones={avisos.atenciones}
          atencionEnfocar={atencionEnfocar}
          ubicacionSolicitada={ubicacionSolicitada}
          destinos={destinosMapa}
          lugares={lugares}
          losPinos={losPinos}
          ruta={modoConduccion && enCurso && rutaConduccion && rutaMapa ? { ...rutaMapa, ruta: rutaConduccion } : rutaMapa}
          iconoVehiculo={enCurso?.vehiculo_icono || cfgCanal.icono}
          onElegir={(clave) => setRutaClave(clave)}
        />
      </div>

      {/* ── CAPA 1: CABECERA FLOTANTE DE VIDRIO (TOP BAR) ── */}
      <header className="dlv-topbar-glass">
        <div className="dlv-conductor-mini">
          <div className="dlv-avatar-mini" aria-hidden>{cfgCanal.icono}</div>
          <div className="dlv-conductor-textos">
            <span className="dlv-conductor-nombre"><Quien nombre={null} correo={actor} vacio={actorName ?? actor} /></span>
            <span className="dlv-conductor-flota">{canal === 'carga_pesada' ? 'Chofer Carga Pesada' : 'Motorizado Delivery'}</span>
          </div>
        </div>

        <div className="dlv-topbar-pills">
          {yo ? (
            <div className="dlv-pill-status">
              <span className="dlv-dot-live"></span>
              <span>En línea</span>
            </div>
          ) : (
            <button type="button" className="dlv-pill-gps-warn" onClick={() => setModalGpsInfo(true)} title="Ver ayuda de GPS">
              <span>⚠️ Sin GPS</span>
            </button>
          )}

          {canWrite && <CompartirUbicacion pedido={enCurso} gps={gps} />}
          {!soloTelefono && (
            <Link to={cfgCanal.ruta} className="dlv-btn-icon-top" title="Abrir módulo completo en PC">
              🖥
            </Link>
          )}
          {enCurso && <button type="button" className={`dlv-btn-icon-top ${modoConduccion ? 'dlv-nav-toggle-activo' : ''}`}
            aria-label={modoConduccion ? 'Salir de navegación' : 'Entrar en navegación'} title={modoConduccion ? 'Salir de navegación' : 'Entrar en navegación'}
            aria-pressed={modoConduccion} onClick={() => setModoConduccion(v => !v)}>🧭</button>}
          <button type="button" className="dlv-btn-icon-top" onClick={() => void reload()} title="Recargar pedidos">
            🔄
          </button>
        </div>
      </header>

      {/* ── CAPA 1.5: HUD DE NAVEGACIÓN ACTIVA EN RUTA (UBER / RIDERY / YUMMY) ── */}
      {!modoConduccion && enCurso && siguiente && (
        <div className="dlv-nav-hud-top">
          <div className="dlv-nav-hud-icono">
            {siguiente.tipo === 'entrega' ? '🏬' : '📦'}
          </div>
          <div className="dlv-nav-hud-info">
            <div className="dlv-nav-hud-paso">
              {siguiente.tipo === 'entrega' ? 'Retorno a Almacén' : 'Recogida en Proveedor'}
            </div>
            <div className="dlv-nav-hud-destino">{siguiente.nombre}</div>
            {rutaMapa?.ruta && (
              <div className="dlv-nav-hud-meta">
                🧭 {distanciaTxt(rutaMapa.ruta.metros)} {rutaMapa.ruta.segundos != null ? `· ${duracionTxt(rutaMapa.ruta.segundos)}` : ''}
              </div>
            )}
          </div>
          <button
            type="button"
            className="dlv-nav-hud-btn-gmaps"
            style={{ background: 'var(--primary)', color: '#1a0e00', borderColor: 'transparent', fontWeight: 800 }}
            onClick={() => setModoConduccion(true)}
            title="Iniciar navegación giro a giro con voz en la app"
          >
            🧭 Navegar
          </button>
          <button type="button" className="dlv-nav-hud-btn-gmaps" onClick={handleNavegar} title="Abrir navegación en Google Maps">
            🗺 Maps
          </button>
        </div>
      )}

      {modoConduccion && enCurso && (
        <ModoConduccion
          pedido={pedidoNavegacion ?? enCurso}
          destinoRecorrido={proximaParada}
          yo={yo}
          provs={provs}
          losPinos={losPinos}
          onRuta={setRutaConduccion}
          onSalir={() => { setModoConduccion(false); setRutaConduccion(null); }}
          onActualizarGps={async () => { const pos = await gps.actualizar(); setUbicacionSolicitada(pos); return pos; }}
          onAbrirGoogleMaps={handleNavegar}
        />
      )}

      {(avisos.atenciones.length > 0 || avisos.error) && <details key={avisos.atenciones.map(a => a.id).join(',')} open className="dlv-conductor-atenciones">
        <summary>⚠ {avisos.atenciones.length} indicación(es) del analista</summary>
        {avisos.error && <p role="alert">{avisos.error}<button className="btn btn-ghost btn-sm" onClick={() => void avisos.recargar()}>Reintentar</button></p>}
        <AtencionesDelivery atenciones={avisos.atenciones} email={canWrite ? user?.email : undefined}
          onCambio={() => void avisos.recargar()} onEnfocar={a => setAtencionEnfocar({ ...a })} />
      </details>}
      {/* ── CAPA 2: HOJA INFERIOR DESLIZANTE CON GESTOS TÁCTILES Y SNAP POINTS ── */}
      <div className={`dlv-bottom-sheet snap-${snap}`} style={modoConduccion && enCurso ? { display: 'none' } : undefined}>
        <div
          className="dlv-sheet-handle-wrap"
          role="button" tabIndex={0} aria-label="Expandir o reducir panel de pedidos"
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleSnap(); } }}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          onClick={toggleSnap}
        >
          <div className="dlv-sheet-handle-bar" />
          {snap === 'peek' && (
            <div className="dlv-sheet-peek-bar">
              <div className="dlv-sheet-peek-info">
                {enCurso ? (
                  <>
                    <span className="dlv-dot-live"></span>
                    <span>
                      {enCurso.fotos_recibo.length === 0 ? 'Recogida pendiente' : 'Entrega pendiente'}: {esRetiroAlmacen(enCurso) ? enCurso.codigo : ocDe(enCurso)} · Almacén {nombreAlmacenVisible(enCurso.almacen_entrega ?? enCurso.almacen_destino)}
                    </span>
                  </>
                ) : (
                  <span>📦 {loading ? <CargaEnLinea etiqueta="Cargando cantidad de pedidos…" /> : `${cuenta.por_tomar} pedido(s) disponible(s)`}</span>
                )}
              </div>
              <span className="dlv-sheet-peek-hint">▲ Ver pedidos</span>
            </div>
          )}
        </div>

        {snap !== 'peek' && (
          <div className="dlv-sheet-body">
            {/* Pestañas de Navegación y Atajo al Mapa */}
            <div className="dlv-sheet-subbar">
              <div className="dlv-tabs-ridery">
                {enCurso && (
                  <button
                    type="button"
                    className={`dlv-tab-btn ${tab === 'en_curso' ? 'activo' : ''}`}
                    onClick={() => { setTab('en_curso'); setSnap('mid'); }}
                  >
                    <span className="dlv-dot-live" />
                    <span>En Ruta</span>
                  </button>
                )}

                <button
                  type="button"
                  className={`dlv-tab-btn ${tab === 'por_tomar' ? 'activo' : ''}`}
                  onClick={() => { setTab('por_tomar'); }}
                >
                  <span>📦 Disponibles</span>
                  <span className="dlv-tab-badge">{loading ? <CargaEnLinea etiqueta="Cargando cantidad de pedidos disponibles…" /> : cuenta.por_tomar}</span>
                </button>

                <button
                  type="button"
                  className={`dlv-tab-btn ${tab === 'entregados' ? 'activo' : ''}`}
                  onClick={() => { setTab('entregados'); }}
                >
                  <span>✅ Entregas</span>
                  <span className="dlv-tab-badge">{loading ? <CargaEnLinea etiqueta="Cargando cantidad de entregas…" /> : cuenta.entregados}</span>
                </button>
              </div>

              <button
                type="button"
                className="dlv-btn-mapa-shortcut"
                onClick={() => setSnap(enCurso ? 'mid' : 'peek')}
                title="Minimizar panel para ver mapa completo"
              >
                🗺 Mapa
              </button>
            </div>

            {/* CASO A: Formulario de Acción en Curso */}
            {accion?.tipo === 'cancelar' && pedidoAccion && (
              <FormCancelar p={pedidoAccion} quien={quien} onCancel={volver} onHecho={hecho} />
            )}
            {accion?.tipo === 'entregar' && pedidoAccion && (
              <FormEntregar p={pedidoAccion} quien={quien} onCancel={volver} onHecho={hecho} />
            )}
            {accion?.tipo === 'no_disponible' && pedidoAccion && (
              <NoDisponibleModal p={pedidoAccion} quien={quien} onCancel={volver} onHecho={hecho} />
            )}

            {/* CASO B: Mensaje de Entrega Realizada (WhatsApp) */}
            {listo && !accion && (
              <div className="dlv-cockpit">
                <div className="dlv-cockpit-bar" style={{ background: 'rgba(16, 185, 129, 0.15)', borderColor: '#10b981' }}>
                  <span className="dlv-cockpit-tag" style={{ color: '#34d399' }}>✅ {listo.titulo}</span>
                </div>
                <CompartirWhatsapp texto={listo.texto} />
                <button type="button" className="btn btn-primary dlv-btn-hero dlv-btn-hero-green" onClick={volver}>
                  ← Volver a la Ruta
                </button>
              </div>
            )}

            {/* CONTENIDO SEGÚN LA PESTAÑA SELECCIONADA */}
            {!accion && !listo && (
              <>
                {canWrite && tab !== 'entregados' && <button type="button" className="btn btn-primary dlv-plan-abrir" onClick={() => setPlanificando(true)}>🧭 Armar recorrido · {propios.length} a mi cargo</button>}
                {tab === 'en_curso' && propios.length > 1 && <label className="dlv-plan-selector">Pedido a gestionar
                  <select className="input" value={enCurso?.pedido_id ?? ''} onChange={e => setPedidoActivoId(e.target.value)}>{propios.map(p => <option key={p.pedido_id} value={p.pedido_id!}>{etiquetaPedidoRecorrido(p)}</option>)}</select>
                  <small>Próxima parada: {proximaParada?.nombre ?? 'Ubicación pendiente'}</small>
                </label>}
                {/* PESTAÑA 1: COCKPIT DE PEDIDO EN CURSO */}
                {tab === 'en_curso' && enCurso && (
                  <div className="dlv-cockpit">
                    <div className="dlv-cockpit-bar">
                      <span className="dlv-cockpit-tag">
                        {enCurso.fotos_recibo.length === 0
                          ? esRetornoPendiente(enCurso)
                            ? '📸 FOTO CARGADA · RETORNO PRELIMINAR'
                            : '🚀 FASE 1: RETIRO EN CURSO'
                          : '🚚 FASE 2: RETORNO A SEDE'}
                      </span>
                      <span className="dlv-cockpit-eta">
                        {distDe(enCurso) != null ? distanciaTxt(distDe(enCurso)) : ''} {duracionTxt(rutaVigente?.segundos)}
                      </span>
                    </div>

                    {/* Vehículo actual del viaje: se cambia solo a uno disponible. */}
                    <div className="dlv-vehiculo-actual">
                      <span
                        className="dlv-vehiculo-ico"
                        style={{
                          background: `${enCurso.vehiculo_color ?? '#94a3b8'}22`,
                          borderColor: `${enCurso.vehiculo_color ?? '#94a3b8'}66`,
                        }}
                        aria-hidden="true"
                      >
                        {enCurso.vehiculo_icono || cfgCanal.icono}
                      </span>
                      <div className="dlv-vehiculo-tx">
                        <b>{enCurso.vehiculo_etiqueta || 'Sin vehículo asignado'}</b>
                        <span>
                          {[enCurso.tipo_vehiculo_nombre, enCurso.vehiculo_placa].filter(Boolean).join(' · ')
                            || 'Toca para elegir un vehículo disponible'}
                        </span>
                      </div>
                      {canWrite && (
                        <button
                          type="button"
                          className="dlv-btn-subtle"
                          style={{ color: '#38bdf8', flex: '0 0 auto', padding: '0 .25rem' }}
                          onClick={() => setCambiarVehiculoDe(enCurso)}
                        >
                          🔁 Cambiar
                        </button>
                      )}
                    </div>

                    {/* Sugerencia de mejor ruta origen → destino */}
                    {rutaVigente && (
                      <div style={{
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '.6rem',
                        padding: '.55rem .7rem', borderRadius: 12,
                        background: 'color-mix(in srgb, var(--primary) 12%, transparent)',
                        border: '1px solid color-mix(in srgb, var(--primary) 40%, transparent)',
                      }}>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontSize: '.74rem', fontWeight: 800, color: 'var(--primary-2)' }}>
                            {rutaVigente.fuente === 'osrm' ? '🧭 Recorrido sugerido' : '⚠ Línea aproximada · sin ruta vial'}
                            {rutaVigente.alternativasEvaluadas ? ` (${rutaVigente.alternativasEvaluadas} opciones)` : ''}
                          </div>
                          <div style={{ fontSize: '.76rem', color: 'var(--text)', whiteSpace: 'normal' }}>
                            {distanciaTxt(rutaVigente.metros)} {duracionTxt(rutaVigente.segundos)}
                            {rutaVigente.resumenVia ? ` · Vía ${rutaVigente.resumenVia}` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          style={{ flexShrink: 0 }}
                          onClick={() => setModoConduccion(true)}
                        >
                          🧭 Seguir ruta
                        </button>
                      </div>
                    )}

                    {rutaVigente?.segundos != null && <details style={{ fontSize: '.8rem', padding: '.4rem .7rem' }}><summary>ⓘ Tiempo estimado</summary><p>*Con tráfico: escenario orientativo de 50 % más de tiempo, no congestión medida. No es el tiempo transcurrido del pedido.</p></details>}
                    {/* Trazado y paradas de la carrera */}
                    <div className="dlv-trip-card" style={{ cursor: 'default' }}>
                      <div className="dlv-trip-header">
                        <span className="dlv-trip-codigo">{esRetiroAlmacen(enCurso) ? enCurso.codigo : ocDe(enCurso)}</span>
                        <span className="dlv-trip-dist">{esRetiroAlmacen(enCurso) ? 'Retiro de Almacén' : 'Compra con Proveedor'}</span>
                      </div>

                      <div className="dlv-route-timeline">
                        <div className="dlv-route-point">
                          <span className="dlv-route-dot origen">1</span>
                          <span className="dlv-route-label">Recogida / Retiro</span>
                          <div className="dlv-route-name">{esRetiroAlmacen(enCurso) ? ALMACEN_RETIRO : (enCurso.proveedor_nombre ?? 'Proveedor')}</div>
                          {enCurso.proveedor_direccion && <small style={{ color: '#94a3b8' }}>{enCurso.proveedor_direccion}</small>}
                        </div>

                        <div className="dlv-route-point">
                          <span className="dlv-route-dot destino">2</span>
                          <span className="dlv-route-label">Entrega en Destino</span>
                          <div className="dlv-route-name">Almacén {nombreAlmacenVisible(enCurso.almacen_entrega ?? enCurso.almacen_destino)}</div>
                        </div>
                      </div>
                    </div>

                    {/* Fila de Navegación y Llamada (Google Maps intencional bajo demanda) */}
                    <div className="dlv-quick-nav-row" style={{ gridTemplateColumns: '1.4fr 1fr' }}>
                      <button type="button" className="dlv-btn-nav-gmaps" onClick={handleNavegar} title="Abrir ruta en Google Maps">
                        <span>🧭 Abrir en Google Maps</span>
                      </button>
                      <button type="button" className="dlv-btn-call" onClick={() => setModalLlamar(true)} title="Llamar al analista">
                        <span>📞 Llamar</span>
                      </button>
                    </div>

                    {/* Acceso dedicado para tomar o revisar fotos (SOLO con pedido activo) */}
                    <div
                      className="dlv-cockpit-photo-chip"
                      onClick={() => abrirFotos(enCurso)}
                      title="Administrar fotos de esta orden"
                    >
                      <span>
                        📸 Evidencias ({enCurso.fotos_recibo.length} recibo{!esRetiroAlmacen(enCurso) && ` · ${enCurso.fotos_factura?.length ?? 0} factura`} · {enCurso.fotos_entrega.length} entrega)
                      </span>
                      <span className="dlv-chip-cta">Tomar / Ver →</span>
                    </div>

                    {/* Chat interno con Compras: la conversación queda en la orden */}
                    <button
                      type="button"
                      className="dlv-btn-subtle"
                      style={{ color: '#38bdf8', alignSelf: 'center' }}
                      onClick={() => setChatDe(enCurso)}
                    >
                      💬 Chat con Compras
                      {(noLeidosChat.get(enCurso.orden_id) ?? 0) > 0 && (
                        <span style={{ marginLeft: 6, background: '#ef4444', color: '#fff', borderRadius: 10, padding: '0 7px', fontWeight: 700, fontSize: '.72rem' }}>
                          {noLeidosChat.get(enCurso.orden_id)}
                        </span>
                      )}
                    </button>

                    {/* 26/11/2026: acceso directo a la factura del proveedor, sin esperar a entregar */}
                    {!esRetiroAlmacen(enCurso) && (
                      <button
                        type="button"
                        className="dlv-btn-subtle"
                        style={{ color: '#fbbf24', alignSelf: 'center' }}
                        onClick={() => abrirFotos(enCurso, 'factura')}
                      >
                        🧾 {(enCurso.fotos_factura?.length ?? 0) > 0
                          ? `Ver / Agregar factura (${enCurso.fotos_factura.length})`
                          : 'Tomar foto de la factura'}
                      </button>
                    )}

                    {/* BOTONES PROTAGONISTAS SEGÚN LA FASE ACTIVA */}
                    {(enCurso.estado === 'aceptado' || enCurso.fotos_recibo.length === 0) && (
                      <>
                        {(enCurso.fotos_recibo?.length ?? 0) === 0 ? (
                          <>
                            <button
                              type="button"
                              className="dlv-btn-hero dlv-btn-hero-amber"
                              onClick={() => abrirFotos(enCurso)}
                            >
                              📸 Tomar Foto al Recibir (0/6) · Obligatoria
                            </button>
                            <div className="dlv-hero-subtext">
                              Sube foto de la remisión o los paquetes para habilitar el retorno. La factura se carga aparte.
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="dlv-phase-badge-ok" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center' }}>
                                <span>✓ Foto recibida ({enCurso.fotos_recibo.length} foto/s cargada/s)</span>
                                <button type="button" className="dlv-btn-link" onClick={() => abrirFotos(enCurso)}>
                                  Ver / Agregar
                                </button>
                              </div>
                              <span style={{ fontSize: '.72rem', color: '#93c5fd', fontWeight: 500 }}>
                                ℹ️ Retorno preliminar: confirma cuando inicies el viaje o registra entrega si ya estás en almacén.
                              </span>
                            </div>
                            <button
                              type="button"
                              className="dlv-btn-hero dlv-btn-hero-blue"
                              disabled={!!ocupado}
                              onClick={() => void enRuta(enCurso)}
                            >
                              {ocupado ? 'Iniciando…' : '🚚 Iniciar Retorno a Sede'}
                            </button>
                            <button
                              type="button"
                              className="dlv-btn-subtle"
                              style={{ color: '#34d399', alignSelf: 'center', marginTop: -4 }}
                              onClick={() => setAccion({ tipo: 'entregar', clave: claveDelivery(enCurso) })}
                            >
                              📦 ¿Ya llegaste a Almacén? Registrar Entrega Directa
                            </button>
                          </>
                        )}
                      </>
                    )}

                    {enCurso.estado === 'en_ruta' && enCurso.fotos_recibo.length > 0 && (
                      <>
                        <div className="dlv-phase-badge-ok">
                          <span>✓ Recogida registrada · Entrega pendiente</span>
                        </div>
                        <button
                          type="button"
                          className="dlv-btn-hero dlv-btn-hero-green"
                          disabled={!!ocupado}
                          onClick={() => setAccion({ tipo: 'entregar', clave: claveDelivery(enCurso) })}
                        >
                          📦 Registrar Entrega Final
                        </button>
                      </>
                    )}

                    {/* Acciones Secundarias Limpias */}
                    <div className="dlv-secondary-actions">
                      <button
                        type="button"
                        className="dlv-btn-subtle"
                        style={{ color: 'var(--primary)', fontWeight: 700 }}
                        onClick={() => setModoConduccion(true)}
                      >
                        🧭 Modo Conducción
                      </button>

                      {canWrite && (
                        <button
                          type="button"
                          className="dlv-btn-subtle"
                          style={{ color: 'var(--warning)' }}
                          onClick={() => setIncidenciaDe(enCurso)}
                        >
                          ⚠️ Incidencia
                        </button>
                      )}

                      {canWrite && (
                        <button
                          type="button"
                          className="dlv-btn-subtle"
                          style={{ color: 'var(--success)' }}
                          onClick={() => setKmDe(enCurso)}
                        >
                          ⛽ Km / Combustible
                        </button>
                      )}

                      {!tieneEvidenciaDelivery(enCurso) && <button
                        type="button"
                        className="dlv-btn-subtle dlv-btn-subtle-danger"
                        onClick={() => setAccion({ tipo: 'cancelar', clave: claveDelivery(enCurso) })}
                      >
                        ✕ Desasignar / Cancelar
                      </button>}
                      {tieneEvidenciaDelivery(enCurso) && <small>Pedido con evidencias registradas.</small>}
                      <LiberarPedidoAdmin pedido={enCurso} onHecho={() => void reload()} />

                      {!esRetiroAlmacen(enCurso) && (
                        <button
                          type="button"
                          className="dlv-btn-subtle"
                          onClick={() => setComprobanteDe(enCurso)}
                        >
                          🧾 Ver Comprobante
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* PESTAÑA 2: BANDEJA DE PEDIDOS DISPONIBLES */}
                {tab === 'por_tomar' && (
                  <>
                    {loading && <CargaModulo tipo="telefono" etiqueta={"Actualizando mapa y pedidos…"} />}

                    {!loading && pedidosDisponibles.length === 0 && (
                      <div className="dlv-radar-empty">
                        <div className="dlv-radar-icon">📡</div>
                        <h3>Esperando pedidos</h3>
                        <p>En cuanto Compras o Almacén asigne una orden, aparecerá aquí automáticamente en tiempo real.</p>
                      </div>
                    )}

                    {tomadosPorOtro > 0 && (
                      <div style={{
                        padding: '.5rem .75rem', borderRadius: 10, marginBottom: '.6rem',
                        background: 'color-mix(in srgb, var(--info) 12%, transparent)',
                        border: '1px solid color-mix(in srgb, var(--info) 35%, transparent)',
                        fontSize: '.78rem', color: 'var(--text)',
                      }}>
                        ℹ️ Hay {tomadosPorOtro} pedido(s) en curso tomado(s) por otro conductor.
                      </div>
                    )}

                    {!loading && pedidosDisponibles.map((f) => {
                      const p = f.p;
                      const k = claveDelivery(p);
                      const sel = claveRutaActiva === k;
                      const m = distDe(p);
                      const retiro = esRetiroAlmacen(p);
                      const canceladoPrev = fueCanceladoPreviamente(p);
                      const avisoComp = miVehiculoHabitual ? avisoCompatibilidad(p.tipo_requerido_nombre, miVehiculoHabitual) : null;

                      return (
                        <div
                          key={k}
                          className={`dlv-trip-card ${sel ? 'sel' : ''}`}
                          onClick={() => { setRutaClave(k); }}
                        >
                          {sel && <div className="dlv-oferta-ruta" role="status">
                            {rutaVigente ? (rutaVigente.fuente === 'osrm'
                              ? `🧭 ${distanciaTxt(rutaVigente.metros)} · ${duracionTxt(rutaVigente.segundos)} · ruta más rápida disponible`
                              : '⚠ Sin ruta vial disponible · distancia aproximada')
                              : paradas.length >= 2 ? 'Calculando ruta…' : 'Faltan coordenadas para calcular la ruta.'}
                          </div>}
                          <div className="dlv-trip-header">
                            <span className="dlv-trip-codigo">{retiro ? p.codigo : ocDe(p)}</span>
                            {p.tipo_requerido_nombre && (
                              <span style={{ fontSize: '.7rem', padding: '2px 7px', borderRadius: 999, background: 'color-mix(in srgb, var(--info) 15%, transparent)', color: 'var(--info)', fontWeight: 700 }}>
                                🚚 {p.tipo_requerido_nombre}
                              </span>
                            )}
                            {p.urgente ? (
                              <span className="dlv-trip-urgente">🚨 Urgente</span>
                            ) : (
                              <span className="dlv-trip-dist">{distanciaTxt(m)}</span>
                            )}
                          </div>

                          {avisoComp && (
                            <div style={{ fontSize: '.72rem', color: 'var(--warning)', marginBottom: 4 }}>
                              ⚠️ {avisoComp} ({etiquetaVehiculo(miVehiculoHabitual!)})
                            </div>
                          )}

                          {/* ALERTA DE REASIGNACIÓN SI FUE CANCELADO PREVIAMENTE */}
                          {canceladoPrev && (
                            <div className="dlv-trip-cancel-alert">
                              <div className="dlv-trip-cancel-tag">
                                ⚠️ Liberado tras cancelación
                              </div>
                              <div className="dlv-trip-cancel-body">
                                <div className="dlv-trip-cancel-row">
                                  <strong>Motivo:</strong> {p.motivo_cancel || 'Desasignado / Liberado'}
                                </div>
                                {p.detalle_cancel && (
                                  <div className="dlv-trip-cancel-det">{p.detalle_cancel}</div>
                                )}
                                <div className="dlv-trip-cancel-meta">
                                  Motorizado previo: {p.repartidor_nombre || 'No registrado'}
                                  {p.cancelado_en && <span> · {fechaHoraVE(p.cancelado_en)}</span>}
                                </div>
                              </div>
                            </div>
                          )}

                          <button
                            type="button"
                            className="dlv-chat-oferta"
                            onClick={(e) => { e.stopPropagation(); setChatDe(p); }}
                          >
                            💬 Chat con Compras
                            {(noLeidosChat.get(p.orden_id) ?? 0) > 0 && (
                              <span style={{ marginLeft: 6, background: '#ef4444', color: '#fff', borderRadius: 10, padding: '0 7px', fontWeight: 700, fontSize: '.72rem' }}>
                                {noLeidosChat.get(p.orden_id)}
                              </span>
                            )}
                          </button>

                          <div className="dlv-route-timeline">
                            <div className="dlv-route-point">
                              <span className="dlv-route-dot origen">●</span>
                              <span className="dlv-route-label">Recoger en</span>
                              <div className="dlv-route-name">{retiro ? ALMACEN_RETIRO : (p.proveedor_nombre ?? 'Proveedor')}</div>
                            </div>

                            <div className="dlv-route-point">
                              <span className="dlv-route-dot destino">●</span>
                              <span className="dlv-route-label">Entregar en</span>
                              <div className="dlv-route-name">Almacén {nombreAlmacenVisible(p.almacen_entrega ?? p.almacen_destino)}</div>
                            </div>
                          </div>



                          {canWrite && (
                            <button
                              type="button"
                              className="dlv-btn-tomar-viaje"
                              disabled={!!ocupado}
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmarToma(p);
                              }}
                            >
                              <span>
                                Aceptar pedido…
                              </span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </>
                )}

                {/* PESTAÑA 3: HISTORIAL DEL CONDUCTOR (POR FECHA Y PRODUCTO) */}
                {tab === 'entregados' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '.65rem' }}>
                    <div style={{ display: 'flex', gap: '.35rem', flexWrap: 'wrap' }}>
                      {RANGOS_DELIVERY.map((r) => {
                        const activo = rangoDeliveryActivo(histDesde, histHasta, hoy) === r.valor;
                        return (
                          <button
                            key={r.valor}
                            type="button"
                            className={`dlv-tab-btn ${activo ? 'activo' : ''}`}
                            style={{ padding: '.3rem .65rem', fontSize: '.76rem' }}
                            onClick={() => {
                              const x = rangoDelivery(r.valor, hoy);
                              setHistDesde(x.desde);
                              setHistHasta(x.hasta);
                            }}
                          >
                            {r.label}
                          </button>
                        );
                      })}
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '.4rem' }}>
                      <input type="date" className="input" style={{ height: 34, fontSize: '.78rem' }} value={histDesde} onChange={(e) => setHistDesde(e.target.value)} />
                      <input type="date" className="input" style={{ height: 34, fontSize: '.78rem' }} value={histHasta} onChange={(e) => setHistHasta(e.target.value)} />
                    </div>

                    <input
                      type="search"
                      className="input"
                      style={{ height: 36, fontSize: '.82rem' }}
                      value={histBuscar}
                      onChange={(e) => setHistBuscar(e.target.value)}
                      placeholder="🔎 Buscar pedido, proveedor o producto…"
                    />

                    {!cargandoHist && <div style={{
                      display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '.4rem',
                      padding: '.45rem .6rem', borderRadius: 10, background: 'var(--surface-2)',
                      border: '1px solid var(--border)', textAlign: 'center', fontSize: '.74rem',
                    }}>
                      <div><strong style={{ display: 'block', color: 'var(--success)', fontFamily: 'var(--font-mono)', fontSize: '.95rem' }}>{histFiltrado.filter((x) => x.estado === 'entregado').length}</strong>Entregas</div>
                      <div><strong style={{ display: 'block', color: 'var(--danger)', fontFamily: 'var(--font-mono)', fontSize: '.95rem' }}>{histFiltrado.filter((x) => x.estado === 'cancelado').length}</strong>Cancelados</div>
                      <div><strong style={{ display: 'block', color: 'var(--primary)', fontFamily: 'var(--font-mono)', fontSize: '.95rem' }}>{minutosTxt(minutosPromedio(histFiltrado))}</strong>Prom.</div>
                    </div>}

                    {cargandoHist ? (
                      <CargaModulo tipo="telefono" etiqueta={"Cargando historial…"} />
                    ) : histFiltrado.length === 0 ? (
                      <div className="dlv-radar-empty">
                        <div className="dlv-radar-icon">📦</div>
                        <h3>Sin entregas en este rango</h3>
                        <p>Ajusta las fechas o la búsqueda para ver tus viajes.</p>
                      </div>
                    ) : (
                      histFiltrado.map((f) => {
                        const pMatch = feed.find((x) => x.p.pedido_id === f.id)?.p;
                        return (
                          <div key={f.id} className="dlv-trip-card" style={{ cursor: 'default' }}>
                            <div className="dlv-trip-header">
                              <span className="dlv-trip-codigo">{f.oc}</span>
                              <span style={{ color: f.estado === 'entregado' ? 'var(--success)' : 'var(--danger)', fontWeight: 700, fontSize: '.8rem' }}>
                                {f.estado === 'entregado' ? '✅ Entregado' : '⛔ Cancelado'}
                              </span>
                            </div>
                            <div style={{ fontSize: '.82rem', color: '#cbd5e1', display: 'flex', flexDirection: 'column', gap: 3 }}>
                              <div>🏭 {f.proveedor}{f.almacen_entrega ? ` → 🏬 ${f.almacen_entrega}` : ''}</div>
                              {f.productos && <div style={{ color: '#94a3b8', fontSize: '.76rem' }}>📦 {f.productos}</div>}
                              <div style={{ color: '#94a3b8', fontSize: '.74rem' }}>
                                ⏱ {f.minutos != null ? `${f.minutos} min` : '—'} · {fechaHoraVE(f.entregado_en ?? f.cancelado_en ?? f.fecha)}
                              </div>
                            </div>
                            {pMatch && (
                              <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
                                {pMatch.pedido_id && (
                                  <button type="button" className="dlv-btn-subtle" style={{ color: '#38bdf8' }} onClick={() => abrirFotos(pMatch)}>
                                    ✏ Ver / Editar fotos
                                  </button>
                                )}
                                <button type="button" className="dlv-btn-subtle" style={{ color: '#38bdf8' }} onClick={() => setChatDe(pMatch)}>
                                  💬 Chat
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* ── MODALES Y PANTALLAS DE SOPORTE ── */}
      {modalGpsInfo && (
        <Modal title="Permisos de Ubicación (GPS)" compact onClose={() => setModalGpsInfo(false)}>
          <div style={{ display: 'grid', gap: '1rem', color: '#f8fafc' }}>
            <p style={{ margin: 0, fontSize: '.92rem' }}>
              Para mostrar tu posición en el mapa en vivo y calcular distancias hacia los proveedores, la página necesita permiso de geolocalización.
            </p>
            <ol style={{ paddingLeft: '1.2rem', margin: 0, fontSize: '.88rem', lineHeight: '1.6' }}>
              <li>Toca el candado 🔒 junto a la barra de direcciones del navegador.</li>
              <li>Entra en <strong>Permisos</strong> &gt; <strong>Ubicación</strong> &gt; <strong>Permitir</strong>.</li>
              <li>Asegúrate de tener el GPS encendido en el teléfono y recarga la página.</li>
            </ol>
            <button type="button" className="btn btn-primary" onClick={() => setModalGpsInfo(false)}>
              Entendido
            </button>
          </div>
        </Modal>
      )}

      {modalLlamar && (
        <ModalLlamarRapido
          pedido={enCurso}
          onClose={() => setModalLlamar(false)}
        />
      )}

      {fotosModalDe && fotosModalDe.pedido_id && (
        <EditarFotosDeliveryModal
          pedidoId={fotosModalDe.pedido_id}
          estado={fotosModalDe.estado}
          origen={fotosModalDe.origen}
          titulo={esRetiroAlmacen(fotosModalDe) ? `Fotos de ${fotosModalDe.codigo}` : `Fotos de ${ocDe(fotosModalDe)}`}
          fotosRecibo={fotosModalDe.fotos_recibo}
          fotosEntrega={fotosModalDe.fotos_entrega}
          fotosFactura={fotosModalDe.fotos_factura}
          permitirFacturaAbierta={!esRetiroAlmacen(fotosModalDe)}
          grupoInicial={fotosGrupoInicial}
          onClose={cerrarFotos}
          onGuardado={() => { cerrarFotos(); void reload(); }}
        />
      )}

      {comprobanteDe && <ComprobantePago p={comprobanteDe} onClose={() => setComprobanteDe(null)} />}
      {chatDe && <ChatDeliveryModal pedido={chatDe} onClose={() => setChatDe(null)} />}
      {planificando && <PlanificarRecorrido disponibles={pedidosDisponibles.map(f => f.p)} propios={propios} yo={yo} provs={provs} lugares={lugares}
        onUbicar={async () => { const pos=await gps.actualizar(); setUbicacionSolicitada(pos); return pos; }}
        onClose={() => setPlanificando(false)} onHecho={() => { setPlanificando(false); setRutaClave(null); void reload().then(() => setModoConduccion(true)); }} />}
      {confirmarToma && <ConfirmDialog title="Aceptar pedido" confirmText="Confirmar y ponerme en camino"
        message={<><strong>{ocDe(confirmarToma)}</strong><p>Recoger en {esRetiroAlmacen(confirmarToma) ? ALMACEN_RETIRO : confirmarToma.proveedor_nombre || 'Proveedor'}.</p><p>Este pedido quedará a tu cargo.</p></>}
        onCancel={() => setConfirmarToma(null)} onConfirm={() => { const p = confirmarToma; setConfirmarToma(null); void tomar(p); }} />}
      {cambiarVehiculoDe && (
        <CambiarVehiculoModal
          pedido={cambiarVehiculoDe}
          canal={canal}
          canWrite={canWrite}
          onClose={() => setCambiarVehiculoDe(null)}
          onCambio={() => void reload()}
        />
      )}
      {incidenciaDe && (
        <ModalIncidencia
          pedido={incidenciaDe}
          onClose={() => setIncidenciaDe(null)}
          onEnviado={() => { setIncidenciaDe(null); void reload(); }}
        />
      )}
      {kmDe && vehiculoKmActual && (
        <RegistrosVehiculo
          vehiculo={vehiculoKmActual}
          pedidoId={kmDe.pedido_id}
          onClose={() => setKmDe(null)}
        />
      )}
      {kmDe && !vehiculoKmActual && (
        <Modal title="Sin vehículo para registrar Km" compact onClose={() => setKmDe(null)}>
          <div style={{ display: 'grid', gap: '.8rem', color: '#f8fafc' }}>
            <p style={{ margin: 0, fontSize: '.88rem' }}>
              Primero asigna o crea un vehículo en el pedido para llevar su registro de kilometraje y combustible.
            </p>
            <button type="button" className="btn btn-primary" onClick={() => { const p = kmDe; setKmDe(null); setCambiarVehiculoDe(p); }}>
              🔁 Elegir o crear vehículo
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ── Formulario de Desasignación / Cancelación ── */
function FormCancelar({ p, quien, onCancel, onHecho }: {
  p: PedidoDelivery; quien: string; onCancel: () => void; onHecho: (titulo: string, texto: string) => void;
}) {
  const [motivo, setMotivo] = useState('');
  const [detalle, setDetalle] = useState('');
  const [guardando, setGuardando] = useState(false);
  const esOtro = motivo === MOTIVOS_CANCELACION[MOTIVOS_CANCELACION.length - 1];

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (!p.pedido_id) return;
    if (tieneEvidenciaDelivery(p)) { toast('Este pedido tiene evidencias registradas y no se puede cancelar.', 'error'); return; }
    if (!motivo) { toast('Elige el motivo.', 'error'); return; }
    if (esOtro && !detalle.trim()) { toast('Escribe cuál es el motivo.', 'error'); return; }
    setGuardando(true);
    try {
      await cancelarPedido(p.pedido_id, motivo, detalle.trim() || null);
      toast(`Liberaste ${esRetiroAlmacen(p) ? `el retiro ${p.codigo}` : `la orden ${ocDe(p)}`}. Queda disponible para otro compañero.`, 'success');
      onHecho(esRetiroAlmacen(p) ? 'Retiro liberado' : 'Pedido liberado', mensajeCancelado(p, quien, motivo, detalle));
    } catch (err) {
      toast(errMsg(err, 'No se pudo cancelar el pedido'), 'error');
    } finally { setGuardando(false); }
  }

  return (
    <form className="dlv-cockpit" onSubmit={(e) => void guardar(e)}>
      <div className="dlv-cockpit-bar" style={{ borderColor: '#ef4444' }}>
        <span className="dlv-cockpit-tag" style={{ color: '#f87171' }}>⛔ Desasignar Pedido</span>
        <span style={{ fontSize: '.85rem', color: '#94a3b8' }}>{esRetiroAlmacen(p) ? p.codigo : ocDe(p)}</span>
      </div>
      <p style={{ margin: 0, fontSize: '.85rem', color: '#94a3b8' }}>
        El pedido volverá a quedar disponible para toda la flota. Selecciona el motivo:
      </p>
      <div style={{ display: 'grid', gap: '8px' }}>
        {MOTIVOS_CANCELACION.map((m) => (
          <button
            key={m}
            type="button"
            className="dlv-tab-btn"
            style={{
              justifyContent: 'flex-start',
              background: motivo === m ? '#1e293b' : 'rgba(255, 255, 255, 0.05)',
              border: motivo === m ? '1.5px solid #f59e0b' : '1px solid transparent',
              color: motivo === m ? '#f8fafc' : '#cbd5e1',
              padding: '10px 14px',
            }}
            onClick={() => setMotivo(m)}
          >
            <span>{motivo === m ? '●' : '○'}</span> {m}
          </button>
        ))}
      </div>
      {esOtro && (
        <textarea
          className="input surt-input"
          rows={3}
          value={detalle}
          placeholder="Escribe el motivo aquí…"
          onChange={(e) => setDetalle(e.target.value)}
        />
      )}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 6 }}>
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={guardando}>
          ← Volver
        </button>
        <button type="submit" className="btn btn-peligro" disabled={guardando || !motivo}>
          {guardando ? 'Guardando…' : 'Confirmar'}
        </button>
      </div>
    </form>
  );
}

/* ── Formulario de Entrega ── */
function FormEntregar({ p, quien, onCancel, onHecho }: {
  p: PedidoDelivery; quien: string; onCancel: () => void; onHecho: (titulo: string, texto: string) => void;
}) {
  const [recibidoPor, setRecibidoPor] = useState('');
  const [nota, setNota] = useState('');
  const [guardando, setGuardando] = useState(false);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (!p.pedido_id) return;
    if (!recibidoPor.trim()) { toast('Escribe el nombre de quien recibe.', 'error'); return; }
    if ((p.fotos_entrega?.length ?? 0) === 0) {
      toast('📸 Es obligatorio subir la foto de la guía firmada / entrega antes de finalizar.', 'error');
      return;
    }
    setGuardando(true);
    const almacen = nombreAlmacenVisible(p.almacen_entrega ?? p.almacen_destino);
    try {
      await marcarEntregado(p.pedido_id, almacen, nota.trim() || null);
      toast(`Entrega registrada correctamente.`, 'success');
      onHecho('Entrega finalizada', mensajeEntregado(p, quien, almacen, nota.trim() || null));
    } catch (err) {
      toast(errMsg(err, 'No se pudo registrar la entrega'), 'error');
    } finally { setGuardando(false); }
  }

  return (
    <form className="dlv-cockpit" onSubmit={(e) => void guardar(e)}>
      <div className="dlv-cockpit-bar" style={{ borderColor: '#10b981' }}>
        <span className="dlv-cockpit-tag" style={{ color: '#34d399' }}>📦 Finalizar Entrega</span>
        <span style={{ fontSize: '.85rem', color: '#94a3b8' }}>{esRetiroAlmacen(p) ? p.codigo : ocDe(p)}</span>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <label style={{ fontSize: '.82rem', color: '#94a3b8' }}>¿Quién recibe el material?</label>
        <input
          className="input surt-input"
          value={recibidoPor}
          placeholder="Nombre y apellido de quien firma / recibe"
          required
          onChange={(e) => setRecibidoPor(e.target.value)}
        />
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <label style={{ fontSize: '.82rem', color: '#94a3b8' }}>Nota u observaciones (opcional)</label>
        <textarea
          className="input surt-input"
          rows={2}
          value={nota}
          placeholder="Detalles de la entrega o descarga…"
          onChange={(e) => setNota(e.target.value)}
        />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 6 }}>
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={guardando}>
          ← Volver
        </button>
        <button type="submit" className="btn btn-primary dlv-btn-hero-green" disabled={guardando}>
          {guardando ? 'Guardando…' : 'Confirmar Entrega'}
        </button>
      </div>
    </form>
  );
}

/* ── Modal No Disponible ── */
function NoDisponibleModal({ p, quien, onCancel, onHecho }: {
  p: PedidoDelivery; quien: string; onCancel: () => void; onHecho: (titulo: string, texto: string) => void;
}) {
  const [motivo, setMotivo] = useState('');
  const [guardando, setGuardando] = useState(false);

  async function guardar() {
    if (!motivo) { toast('Elige un motivo.', 'error'); return; }
    setGuardando(true);
    try {
      await rechazarPedido(p.orden_id, p.origen ?? 'compra', motivo);
      toast('Marcado como no disponible para ti.', 'info');
      onHecho('No disponible', mensajeNoDisponible(p, quien, motivo));
    } catch (e) {
      toast(errMsg(e, 'No se pudo guardar el reporte'), 'error');
    } finally { setGuardando(false); }
  }

  return (
    <div className="dlv-cockpit">
      <div className="dlv-cockpit-bar" style={{ borderColor: '#f59e0b' }}>
        <span className="dlv-cockpit-tag">✕ No puedo tomar este pedido</span>
      </div>
      <div style={{ display: 'grid', gap: '8px' }}>
        {MOTIVOS_NO_DISPONIBLE.map((m) => (
          <button
            key={m}
            type="button"
            className="dlv-tab-btn"
            style={{
              justifyContent: 'flex-start',
              background: motivo === m ? '#1e293b' : 'rgba(255, 255, 255, 0.05)',
              border: motivo === m ? '1.5px solid #f59e0b' : '1px solid transparent',
              color: motivo === m ? '#f8fafc' : '#cbd5e1',
              padding: '10px 14px',
            }}
            onClick={() => setMotivo(m)}
          >
            <span>{motivo === m ? '●' : '○'}</span> {m}
          </button>
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 6 }}>
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={guardando}>
          ← Volver
        </button>
        <button type="button" className="btn btn-primary" onClick={() => void guardar()} disabled={guardando || !motivo}>
          {guardando ? 'Guardando…' : 'Confirmar'}
        </button>
      </div>
    </div>
  );
}

/* ── Modal de Contacto Rápido ── */
function ModalLlamarRapido({ pedido, onClose }: {
  pedido: PedidoDelivery | null;
  onClose: () => void;
}) {
  const telAnalista = pedido ? telHref(pedido.analista_telefono) : null;
  const telSolicitante = pedido ? telHref(pedido.solicitante_telefono) : null;

  return (
    <Modal title="Contactos de Despacho" compact onClose={onClose}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', color: '#f8fafc' }}>
        {pedido ? (
          <>
            <p style={{ margin: 0, fontSize: '.88rem', color: '#94a3b8' }}>
              Contactos autorizados para coordinar la entrega en curso:
            </p>
            {telAnalista && (
              <a
                href={telAnalista}
                className="dlv-btn-nav-gmaps"
                style={{ textDecoration: 'none', background: '#0284c7', borderColor: '#38bdf8', color: '#fff' }}
              >
                📞 Llamar al Analista ({pedido.analista_nombre || 'Compras'} · {pedido.analista_telefono})
              </a>
            )}
            {telSolicitante && (
              <a
                href={telSolicitante}
                className="dlv-btn-nav-gmaps"
                style={{ textDecoration: 'none', background: '#1e293b', borderColor: '#94a3b8', color: '#f8fafc' }}
              >
                📞 Llamar al Solicitante ({pedido.solicitante_nombre || 'Mina'} · {pedido.solicitante_telefono})
              </a>
            )}
            {!telAnalista && !telSolicitante && (
              <p style={{ color: '#fca5a5' }}>No hay teléfonos registrados para esta orden.</p>
            )}
          </>
        ) : (
          <p style={{ margin: 0, fontSize: '.88rem', color: '#94a3b8' }}>
            Acepta un pedido para comunicarte con su analista responsable.
          </p>
        )}
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Cerrar
        </button>
      </div>
    </Modal>
  );
}

/* ── Modal Comprobante de Pago ── */
function ComprobantePago({ p, onClose }: { p: PedidoDelivery; onClose: () => void }) {
  return (
    <Modal title={`Comprobante de ${ocDe(p)}`} onClose={onClose}>
      <ComprobantePagoCuerpo pedido={p} />
    </Modal>
  );
}

/* ── Modal Reportar Incidencia (registra evento en el chat de la orden) ── */
const INCIDENCIAS_RAPIDAS = [
  'Tráfico / retraso en vía',
  'Proveedor cerrado o sin respuesta',
  'Esperando despacho en proveedor',
  'Vehículo con falla mecánica',
  'Cambio de punto de entrega',
];

function ModalIncidencia({ pedido, onClose, onEnviado }: {
  pedido: PedidoDelivery;
  onClose: () => void;
  onEnviado: () => void;
}) {
  const [motivo, setMotivo] = useState(INCIDENCIAS_RAPIDAS[0]);
  const [nota, setNota] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const texto = [motivo, nota.trim()].filter(Boolean).join(' · ');
    if (!texto) return;
    setEnviando(true);
    try {
      await registrarEventoChatDelivery(pedido.orden_id, 'incidencia', `Incidencia: ${texto}`, {
        pedido_id: pedido.pedido_id,
        motivo,
        nota: nota.trim() || null,
      });
      toast('Incidencia registrada en el chat del pedido.', 'success');
      onEnviado();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'No se pudo registrar la incidencia.', 'error');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal title={`⚠️ Incidencia · ${esRetiroAlmacen(pedido) ? pedido.codigo : ocDe(pedido)}`} compact onClose={onClose}>
      <form onSubmit={(e) => void enviar(e)} style={{ display: 'grid', gap: '.75rem', color: '#f8fafc' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.35rem' }}>
          {INCIDENCIAS_RAPIDAS.map((m) => (
            <button
              key={m}
              type="button"
              className={`dlv-tab-btn ${motivo === m ? 'activo' : ''}`}
              style={{ fontSize: '.76rem', padding: '.3rem .6rem' }}
              onClick={() => setMotivo(m)}
            >
              {m}
            </button>
          ))}
        </div>
        <textarea
          className="input"
          rows={3}
          placeholder="Detalle opcional para Compras y el controlador…"
          value={nota}
          onChange={(e) => setNota(e.target.value)}
        />
        <div style={{ display: 'flex', gap: '.5rem', justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn-primary" disabled={enviando}>
            {enviando ? 'Enviando…' : 'Registrar en chat'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* ── Compartir Ubicación al Backend en Background ── */
function CompartirUbicacion({ pedido, gps }: { pedido: PedidoDelivery | null; gps: { pos: PosicionGps | null; error: string | null } }) {
  const quiere = leerGps();
  const activo = quiere && !!pedido;
  const pedidoId = useRef<string | null>(null);
  useEffect(() => { pedidoId.current = pedido?.pedido_id ?? null; }, [pedido?.pedido_id]);
  const ultimo = useRef<EnvioGps | null>(null);
  const enviando = useRef(false);
  const posRef = useRef<PosicionGps | null>(gps.pos);
  useEffect(() => { posRef.current = gps.pos; }, [gps.pos]);

  const enviar = useCallback((pos: PosicionGps, forzarHora = false) => {
    const punto: EnvioGps = { lat: pos.lat, lng: pos.lng, t: forzarHora ? Date.now() : pos.t };
    if (enviando.current || !debeEnviarUbicacion(ultimo.current, punto)) return;
    enviando.current = true;
    ultimo.current = punto;
    compartirUbicacion({ lat: pos.lat, lng: pos.lng, precision: pos.precision, velocidad: pos.velocidad, rumbo: pos.rumbo }, pedidoId.current)
      .finally(() => { enviando.current = false; });
  }, []);

  useEffect(() => {
    if (activo && gps.pos) enviar(gps.pos);
  }, [activo, gps.pos, enviar]);

  useEffect(() => {
    if (!activo) { ultimo.current = null; return; }
    const t = setInterval(() => {
      const p = posRef.current;
      if (p && Date.now() - p.t < GPS_VIGENTE_MS) enviar(p, true);
    }, 30_000);
    return () => clearInterval(t);
  }, [activo, enviar]);

  return null;
}

export function CargaPesadaMovilView() {
  return <DeliveryMovilView canal="carga_pesada" />;
}
