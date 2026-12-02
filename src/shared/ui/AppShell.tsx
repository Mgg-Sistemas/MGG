import { rolPermitePush } from '@/shared/lib/pushRol';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AvisoReloj } from './AvisoReloj';
import { signOut, useSession } from '@/modules/auth/authStore';
import { usePermissions } from '@/modules/auth/PermissionsContext';
import type { ModuleKey } from '@/modules/usuarios/permisos.repository';
import { NotificacionesPanel } from '@/modules/notificaciones/NotificacionesPanel';
import { moduloDeNotificacion, puedeVerNotificacion } from '@/modules/notificaciones/notifPermisos';
import type { Notificacion } from '@/shared/lib/types';
import { GlobalSearch } from '@/shared/ui/GlobalSearch';
import { TasaChip } from '@/modules/tesoreria/TasaChip';
import { toast } from '@/shared/ui/Toast';
import type { CapturasManual } from '@/shared/lib/manualUsuarioPdf';
import { descargarRespaldoSql, enviarRespaldoPorCorreo, chequearRespaldoAutomatico, textoPaso, BACKUP_EMAIL, BACKUP_EMAILS, correosValidos, type AvanceRespaldo } from '@/shared/lib/backup';
import { Modal } from '@/shared/ui/Modal';
import { AvisoActualizacion } from '@/shared/ui/AvisoActualizacion';
import { listLatest, scanStockAndNotify, unreadCount } from '@/modules/notificaciones/notif.repository';
import { leerUltimoEscaneo, marcarEscaneo, tocaEscanear } from '@/modules/notificaciones/escaneoStock';
import { initSound, playNotificationSound } from '@/shared/lib/sound';
import { onNotifRefresh } from '@/shared/lib/notify';
import { emitirWebPush, fueNotifLocalReciente, isModuloNotifActivo, isPushPreferenciaActiva, type ModuloNotifKey } from '@/shared/lib/webpush';
import { useRealtime } from '@/shared/lib/useRealtime';
import { prefetchRoute } from '@/shared/lib/routePrefetch';
import { ensureSession, heartbeat, endSession } from '@/modules/usuarios/userSessions.repository';
import { ayudasOcultas, aplicarAyudas } from '@/shared/lib/ayudas';
import { asegurarEmpresas } from '@/modules/rrhh/empresas.repository';
import { intentarSalir, registrarModulo, vaciarMinimizadas } from '@/shared/lib/minimizadas';
import { AvisoSalidaModulo } from '@/shared/ui/AvisoSalidaModulo';
import { DockMinimizadas } from '@/shared/ui/DockMinimizadas';
import { coincideMenu } from '@/shared/ui/menuBusqueda';
import { useFlujoRevisionAlmacen } from '@/modules/pedidos/revisionAlmacen.repository';
import { sedesQuePuedeResponder } from '@/modules/pedidos/revisionAlmacen';
import { sedesDeUsuario } from '@/modules/inventario/sectorizacion';
import { useNotificacionesGlobalesPush } from '@/shared/ui/useNotificacionesGlobalesPush';

const SIDEBAR_KEY = 'mgg.sidebar.collapsed';

/* Buscador del menú lateral (12-11-2026): se escribe el nombre del módulo y el menú
   deja solo lo que coincide (sin importar acentos ni mayúsculas); los grupos se abren
   solos. Enter abre el primero. */
const BusquedaMenu = createContext('');


function aModuloNotifKey(mod: ModuleKey | null): ModuloNotifKey | undefined {
  if (!mod) return undefined;
  if (
    mod === 'administracion' || mod === 'contabilidad' || mod === 'maquinaria'
    || mod === 'combustible' || mod === 'tesoreria' || mod === 'cocina' || mod === 'retenciones'
  ) {
    return mod;
  }
  if (mod === 'delivery' || mod === 'carga_pesada') return 'delivery';
  if (mod === 'inventario' || mod === 'deposito' || mod === 'salidas' || mod === 'recepciones') return 'inventario';
  if (mod === 'pedidos' || mod === 'solicitud_pedido' || mod === 'proveedores') return 'compras';
  if (mod === 'acopio' || mod.startsWith('acopio_')) return 'acopio';
  return undefined;
}

function esNotifParaPush(
  n: Notificacion,
  userId?: string | null,
  email?: string | null,
  role?: string | null,
): boolean {
  if (userId && n.destino === userId) return true;
  if (role && n.destino === role) return true;
  if (email && n.destino && n.destino.toLowerCase().trim() === email.toLowerCase().trim()) return true;
  if (n.kind === 'warning' || n.kind === 'error') return true;
  return /^(?:💬\s*mensaje en|🔔\s*te mencionaron en)\b/i.test((n.title ?? '').trim());
}

/** Vistas que se capturan en vivo para ilustrar el manual (key → ruta → permiso). */
const CAPTURA_RUTAS: Array<{ key: string; ruta: string; permiso: ModuleKey }> = [
  { key: 'dashboard', ruta: '/app/dashboard', permiso: 'dashboard' },
  { key: 'pedidos', ruta: '/app/pedidos', permiso: 'pedidos' },
  { key: 'proveedores', ruta: '/app/proveedores', permiso: 'proveedores' },
  { key: 'inventario', ruta: '/app/inventario', permiso: 'inventario' },
  { key: 'produccion', ruta: '/app/produccion', permiso: 'produccion' },
  { key: 'salidas', ruta: '/app/salidas', permiso: 'salidas' },
  { key: 'usuarios', ruta: '/app/usuarios', permiso: 'usuarios' },
  { key: 'ajustes', ruta: '/app/ajustes', permiso: 'ajustes' },
];

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function AppShell() {
  const { user } = useSession();
  const location = useLocation();
  const { can, role, appUser, isAdmin, soloTelefono, vistasTelefono } = usePermissions();
  // Vigilante global de recordatorios, buzón móvil y alertas en segundo plano
  useNotificacionesGlobalesPush();
  // Vistas inmersivas a pantalla completa para conductores en calle (Delivery / Carga Pesada)
  const esVistaInmersiva = location.pathname.startsWith('/app/delivery/telefono') || location.pathname.startsWith('/app/carga-pesada/telefono');
  // Interruptor del flujo SP → Almacén → Compras (config.compras.revision_almacen, arranca apagado).
  const flujoAlmacen = useFlujoRevisionAlmacen();
  // 31-10-2026: «Solicitudes de Pedido» (revisión de almacén) solo para el almacenista con sede, o el admin.
  const revisaSolicitudes = sedesQuePuedeResponder(sedesDeUsuario(appUser), isAdmin).length > 0;
  // Quien tiene pantallas de teléfono dadas las ve en su propia sección del menú (13-10).
  const mostrarTelefono = !isAdmin && (soloTelefono || vistasTelefono.length > 0);
  // Si el rol tiene la pantalla de teléfono de un módulo, ese módulo ya abre como teléfono:
  // en «Operación» no se repite (vería «Surtidor» arriba y «Combustible» abajo para lo mismo).
  const tienePantalla = (key: 'surtidor' | 'comidas') => !isAdmin && vistasTelefono.some((v) => v.key === key);
  const navigate = useNavigate();
  const showOperacion = !soloTelefono && (can('dashboard') || can('pedidos') || can('solicitud_pedido') || can('proveedores') || can('inventario') || can('produccion') || can('refinacion') || can('salidas') || can('cocina') || can('combustible') || can('maquinaria') || can('choferes') || can('acopio') || can('ventas') || can('tesoreria') || can('administracion') || can('retenciones') || can('conciliacion') || can('delivery') || can('carga_pesada'));
  // El "Menú del Sistema" (manual HTML) está disponible para todos, así que la
  // sección Sistema siempre se muestra.
  const showSistema = true;
  // Manual de Sistema (PDF con capturas): oculto por ahora (se retomará más adelante).
  const MOSTRAR_MANUAL = false;
  const manualSistemaUrl = `${import.meta.env.BASE_URL}manual-sistema.html`;
  const [notifOpen, setNotifOpen] = useState(false);
  const [descargandoManual, setDescargandoManual] = useState(false);
  const [descargandoBackup, setDescargandoBackup] = useState(false);
  const mostrarRespaldo = can('respaldo');
  const [unread, setUnread] = useState(0);
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem(SIDEBAR_KEY) === '1';
  });

  function toggleSidebar() {
    setCollapsed((prev) => {
      const next = !prev;
      try { localStorage.setItem(SIDEBAR_KEY, next ? '1' : '0'); } catch { /* quota */ }
      return next;
    });
  }

  // Ayudas (textos explicativos): mostrar/ocultar global con persistencia.
  const [ayudasOff, setAyudasOff] = useState<boolean>(() => ayudasOcultas());
  useEffect(() => { aplicarAyudas(ayudasOff); }, [ayudasOff]);

  // En móvil (≤768px) el sidebar es un drawer deslizable; en desktop, colapsa a íconos.
  const [drawerOpen, setDrawerOpen] = useState(false);
  function handleMenuBtn() {
    if (typeof window !== 'undefined' && window.innerWidth <= 768) setDrawerOpen((o) => !o);
    else toggleSidebar();
  }
  const closeDrawer = () => setDrawerOpen(false);
  const [busquedaMenu, setBusquedaMenu] = useState('');
  const [sinResultadosMenu, setSinResultadosMenu] = useState(false);
  const asideRef = useRef<HTMLElement>(null);
  // Al cambiar de módulo o colapsar el menú, el buscador se limpia.
  useEffect(() => { setBusquedaMenu(''); }, [location.pathname, collapsed]);
  useLayoutEffect(() => {
    const n = asideRef.current?.querySelectorAll('.nav a:not(.nav-group-head)').length ?? 0;
    setSinResultadosMenu(!!busquedaMenu.trim() && n === 0);
  }, [busquedaMenu]);
  const abrirPrimeroMenu = () => {
    const a = asideRef.current?.querySelector<HTMLAnchorElement>('.nav a[href^="/"]:not(.nav-group-head)');
    a?.click();
  };
  // Cierra el drawer al cambiar de ruta (navegar desde el menú en móvil).
  useEffect(() => { setDrawerOpen(false); }, [location.pathname]);

  const filtroNotif = useCallback(
    (n: Notificacion) => puedeVerNotificacion(n, can, isAdmin, role, user?.id, user?.email),
    [can, isAdmin, role, user?.id, user?.email]
  );

  async function refreshUnread() {
    try {
      setUnread(await unreadCount(filtroNotif));
    } catch {
      setUnread(0);
    }
  }

  const notifInicioIsoRef = useRef<string>(new Date().toISOString());
  const notifPushEmitidasRef = useRef<Set<string>>(new Set());

  const procesarNotifRealtime = useCallback(async () => {
    void refreshUnread();
    if (!user || !isPushPreferenciaActiva()) return;
    try {
      const recientes = await listLatest(8, filtroNotif);
      for (const n of recientes) {
        if (n.read || n.at < notifInicioIsoRef.current) continue;
        if (notifPushEmitidasRef.current.has(n.id)) continue;
        if (!esNotifParaPush(n, user.id, user.email, role)) continue;
        notifPushEmitidasRef.current.add(n.id);
        if (fueNotifLocalReciente(n.title)) continue;
        const moduloRol = n.link?.includes('/carga-pesada') ? 'carga_pesada' : moduloDeNotificacion(n);
        const categoriasRol = moduloRol ? [moduloRol] : [];
        if (!rolPermitePush(categoriasRol)) continue;
        const modKey = moduloRol === 'carga_pesada' ? 'delivery' : aModuloNotifKey(moduloRol);
        if (modKey && !isModuloNotifActivo(modKey)) continue;
        playNotificationSound();
        void emitirWebPush({
          titulo: n.title,
          cuerpo: n.message || n.title,
          url: n.link || '#/app/dashboard',
          modulo: modKey,
          categoriasRol,
          tag: n.dedup_key || `mgg-notif-${n.id}`,
          vibrar: true,
        });
      }
    } catch { /* best-effort */ }
  }, [user, role, filtroNotif]);

  /* Al montar (con sesión activa): pintamos el contador, que es una consulta
     chica, y dejamos el escaneo de stock para cuando el navegador esté ocioso.

     El escaneo baja la tabla `productos` ENTERA (más de mil filas, paginadas)
     para ver qué llegó al mínimo. Lo pagaba TODO usuario en TODO arranque,
     compitiendo por la conexión justo mientras la primera página pedía sus
     datos. Deja pasar primero a la página y, desde el 14-10-2026, corre a lo
     sumo una vez cada 30 minutos por navegador (ver escaneoStock.ts): medido,
     era una de las consultas más repetidas de la base. Desde el 12-11-2026 el
     escaneo lo hace la base (RPC notif_escanear_stock): ya no baja `productos`
     ni duplica alertas. */
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    void refreshUnread();
    const escanear = () => {
      if (cancelled) return;
      if (!tocaEscanear(leerUltimoEscaneo()) || document.hidden) return;
      // Solo escanea stock si el usuario tiene acceso a inventario o es admin
      if (!isAdmin && !can('inventario')) return;
      marcarEscaneo();
      scanStockAndNotify()
        .then(() => { if (!cancelled) void refreshUnread(); })
        .catch(() => {/* RLS u offline: el contador inicial sigue válido */});
    };
    const w = window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(escanear, { timeout: 8000 });
      return () => { cancelled = true; w.cancelIdleCallback?.(id); };
    }
    const id = window.setTimeout(escanear, 5000);
    return () => { cancelled = true; window.clearTimeout(id); };
  }, [user?.id]);

  // Inicializa el contexto de audio (se "desbloquea" en el primer click/tecla).
  useEffect(() => { initSound(); }, []);
  // Las empresas de la nómina (rrhh_empresas) en memoria desde el arranque: los
  // PDF fuera de RRHH (recibos de chofer, flota) imprimen la razón social correcta.
  useEffect(() => { asegurarEmpresas().catch(() => { /* sin tabla o sin red: MGG */ }); }, []);

  // Supervisión de actividad: abre/retoma una sesión, manda latidos cada 60s y la
  // cierra al salir (logout, cierre de pestaña). Permite ver quién está conectado
  // y cuánto tiempo dura en el sistema (Usuarios → Resumen de Actividad).
  const sessionIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | null = null;
    void ensureSession().then((id) => {
      if (cancelled || !id) return;
      sessionIdRef.current = id;
      void heartbeat(id);
      timer = setInterval(() => { void heartbeat(id); }, 60_000);
    });
    const cerrar = () => { const id = sessionIdRef.current; if (id) void endSession(id); };
    window.addEventListener('beforeunload', cerrar);
    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
      window.removeEventListener('beforeunload', cerrar);
    };
  }, [user?.id]);

  // Cuando cualquier `notify()` persista en BD, refresca el contador de la campana.
  useEffect(() => onNotifRefresh(() => { void refreshUnread(); }), []);
  // Realtime (incluso en segundo plano): actualiza el contador y emite Push nativo si entra un aviso dirigido o crítico.
  useRealtime(['notificaciones'], () => { void procesarNotifRealtime(); }, { background: true });

  async function handleLogout() {
    const id = sessionIdRef.current;
    if (id) { await endSession(id).catch(() => { /* no bloquea el logout */ }); sessionIdRef.current = null; }
    vaciarMinimizadas();
    await signOut();
    navigate('/login');
  }

  function handleOpenNotif() {
    setNotifOpen(true);
  }

  function handleAllRead() {
    setUnread(0);
  }

  // Genera el manual capturando en vivo (html2canvas) cada vista a la que el
  // usuario tiene acceso, luego arma el PDF con esas capturas embebidas.
  async function handleManual() {
    if (descargandoManual) return;
    setDescargandoManual(true);
    const rutaOriginal = location.pathname;
    try {
      const { default: html2canvas } = await import('html2canvas');
      const objetivos = CAPTURA_RUTAS.filter((r) => can(r.permiso));
      const capturas: CapturasManual = {};
      const fondo = getComputedStyle(document.body).backgroundColor || '#0b0f17';

      for (const obj of objetivos) {
        navigate(obj.ruta);
        await sleep(1600); // dar tiempo a renderizar y cargar datos de Supabase
        const main = document.querySelector('main') as HTMLElement | null;
        if (!main) continue;
        main.scrollTop = 0;
        await sleep(120);
        try {
          const canvas = await html2canvas(main, {
            backgroundColor: fondo,
            scale: Math.min(1.5, window.devicePixelRatio || 1),
            useCORS: true,
            logging: false,
            width: main.clientWidth,
            height: main.clientHeight,
            windowWidth: main.clientWidth,
            windowHeight: main.clientHeight,
          });
          capturas[obj.key] = {
            dataUrl: canvas.toDataURL('image/jpeg', 0.85),
            w: canvas.width,
            h: canvas.height,
          };
        } catch { /* si una captura falla, el manual igual se genera con texto */ }
      }

      navigate(rutaOriginal);
      await sleep(150);
      // Import dinámico: la generación del manual (jsPDF) no debe pesar en el arranque.
      const { descargarManualUsuario } = await import('@/shared/lib/manualUsuarioPdf');
      await descargarManualUsuario(capturas);
    } catch {
      toast('No se pudo generar el manual de usuario', 'error');
    } finally {
      setDescargandoManual(false);
    }
  }

  // Respaldo manual: al hacer clic se elige Descargar o Enviar por correo.
  const [respaldoOpen, setRespaldoOpen] = useState(false);
  /* Generar el respaldo tarda MINUTOS: la base recorre 139 tablas. Sin nada que
     mirar, el usuario cree que se colgó y recarga la página justo antes de que
     termine. Por eso se muestra en qué paso va y cuánto lleva esperando. */
  const [avance, setAvance] = useState<AvanceRespaldo | null>(null);
  const [segundos, setSegundos] = useState(0);
  useEffect(() => {
    if (!descargandoBackup) { setSegundos(0); return; }
    const t = setInterval(() => setSegundos((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [descargandoBackup]);

  const actorRespaldo = user?.email ?? 'sistema';
  /* A quién va ESTE envío. Arranca con los dos fijos y el correo de quien lo
     pide: el respaldo se manda y no le llega a quien apretó el botón —pasó— y
     desde afuera parece que el envío falló. */
  const [correos, setCorreos] = useState<string[]>([]);
  const [correoNuevo, setCorreoNuevo] = useState('');
  useEffect(() => {
    if (!respaldoOpen) return;
    const mio = (user?.email ?? '').trim().toLowerCase();
    const base = [...BACKUP_EMAILS];
    if (mio && !base.some((c) => c.toLowerCase() === mio)) base.push(mio);
    setCorreos(base);
    setCorreoNuevo('');
  }, [respaldoOpen, user?.email]);
  function agregarCorreo() {
    const e = correoNuevo.trim().toLowerCase();
    if (!correosValidos([e]).length) { toast('Ese correo no parece válido', 'error'); return; }
    if (correos.some((c) => c.toLowerCase() === e)) { toast('Ese correo ya está en la lista', 'warning'); return; }
    setCorreos((v) => [...v, e]);
    setCorreoNuevo('');
  }

  async function handleRespaldoDescargar() {
    if (descargandoBackup) return;
    setDescargandoBackup(true); setAvance(null);
    try {
      const { bytes } = await descargarRespaldoSql(actorRespaldo, false, setAvance);
      toast(`Respaldo descargado (.sql · ${(bytes / (1024 * 1024)).toFixed(1)} MB)`, 'success');
      setRespaldoOpen(false);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo generar el respaldo', 'error');
    } finally {
      setDescargandoBackup(false); setAvance(null);
    }
  }
  async function handleRespaldoCorreo() {
    if (descargandoBackup) return;
    if (!correos.length) { toast('Dejá al menos un correo destinatario', 'error'); return; }
    setDescargandoBackup(true); setAvance(null);
    try {
      const { destinatarios, bytesSql, bytesZip } = await enviarRespaldoPorCorreo(actorRespaldo, false, correos, setAvance);
      const mb = (b: number) => `${(b / (1024 * 1024)).toFixed(1)} MB`;
      toast(`Respaldo enviado a ${destinatarios.join(', ')} · ${mb(bytesZip)} comprimido (${mb(bytesSql)} sin comprimir)`, 'success');
      setRespaldoOpen(false);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo enviar el respaldo', 'error');
    } finally {
      setDescargandoBackup(false); setAvance(null);
    }
  }

  // Respaldo AUTOMÁTICO cada 30 días: al entrar un admin/analista, si toca,
  // descarga el .sql y registra la fecha. Corre una sola vez por sesión.
  const backupAutoCorrido = useRef(false);
  useEffect(() => {
    if (backupAutoCorrido.current) return;
    if (!mostrarRespaldo) return;
    backupAutoCorrido.current = true;
    chequearRespaldoAutomatico(mostrarRespaldo, user?.email ?? 'sistema')
      .then((corrio) => { if (corrio) toast(`Respaldo automático (cada 30 días) enviado por correo a ${BACKUP_EMAIL}`, 'info'); })
      .catch((err) => { console.error('[Respaldo Automático]', err); });
  }, [role, user?.email]);

  return (
    <div className={`app${collapsed ? ' sidebar-collapsed' : ''}${drawerOpen ? ' drawer-open' : ''}${esVistaInmersiva ? ' app--inmersivo' : ''}`}>
      <div className="sidebar-overlay" onClick={closeDrawer} aria-hidden="true" />
      <aside className={`sidebar${busquedaMenu.trim() ? ' buscando' : ''}`} ref={asideRef}>
       <BusquedaMenu.Provider value={busquedaMenu}>
        <div className="sidebar-brand">
          <NavLink to="/app" className="brand" onClick={(e) => { if (!intentarSalir('/app')) e.preventDefault(); }}>
            <img src="/image.jpeg" alt="MGG" />
            <div className="brand-text">
              <strong>MGG</strong>
              <small>BIENVENIDO</small>
            </div>
          </NavLink>
        </div>
        <div className="sidebar-search">
          <input
            type="search"
            className="input"
            placeholder="🔍 Buscar módulo…"
            aria-label="Buscar un módulo en el menú"
            value={busquedaMenu}
            onChange={(e) => setBusquedaMenu(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setBusquedaMenu('');
              if (e.key === 'Enter') { e.preventDefault(); abrirPrimeroMenu(); }
            }}
          />
          {sinResultadosMenu && <div className="sidebar-search-vacio">Ningún módulo con «{busquedaMenu.trim()}»</div>}
        </div>

        {/* Pantallas de teléfono dadas en Roles y Permisos (13-10): sección propia; para un rol
            «solo teléfono» es todo su menú. */}
        {mostrarTelefono && (
          <>
            <div className="sidebar-section">Teléfono</div>
            <nav className="nav">
              {vistasTelefono.length > 1 && <NavItem to="/app/telefono" icon="📱" label="Mis pantallas" />}
              {vistasTelefono.filter((v) => v.key !== 'solicitudes' || flujoAlmacen).map((v) => <NavItem key={v.key} to={v.ruta} icon={v.icono} label={v.label} />)}
            </nav>
          </>
        )}
        {showOperacion && <div className="sidebar-section">Operación</div>}
        {!soloTelefono && <nav className="nav">
          {can('dashboard') && <NavItem to="/app/dashboard" icon="▦" label="Dashboard" />}
          {/* 31-10-2026: quien solo tiene «Solicitud de Pedido» ve el mismo módulo, solo con las SP. */}
          {can('pedidos') ? <NavItem to="/app/pedidos" icon="✉" label="Pedidos / Compras" />
            : can('solicitud_pedido') && <NavItem to="/app/pedidos" icon="✉" label="Solicitud de Pedido" />}
          {can('proveedores') && <NavItem to="/app/proveedores" icon="⚒" label="Proveedores" />}
          {(can('delivery') || can('carga_pesada')) && <NavItem to="/app/delivery" icon="🛵" label="Delivery" />}
          {(can('inventario') || can('deposito')) && (
            can('deposito') ? (
              <NavGroup icon="⬢" label="Inventario" defaultOpen={location.pathname.startsWith('/app/inventario') || location.pathname.startsWith('/app/deposito')}>
                {can('inventario') && <NavItem to="/app/inventario" icon="⬢" label="Inventario Matanza" />}
                <NavItem to="/app/deposito" icon="🏬" label="Depósito" />
              </NavGroup>
            ) : (
              <NavItem to="/app/inventario" icon="⬢" label="Inventario Matanza" />
            )
          )}
          {/* Flujo SP → Almacén → Compras (29-10-2026): solo con el interruptor prendido. */}
          {can('inventario') && flujoAlmacen && revisaSolicitudes && <NavItem to="/app/solicitudes-pedido" icon="📋" label="Solicitudes de Pedido" />}
          {can('inventario') && (
            <NavGroup icon="▣" label="Almacenes" defaultOpen={location.pathname.startsWith('/app/almacenes')}>
              <NavItem to="/app/almacenes/los-pinos" icon="🌲" label="Los Pinos" />
              <NavItem to="/app/almacenes/el-burro" icon="🏭" label="El Burro" />
              <NavItem to="/app/almacenes/la-esperanza" icon="🏭" label="La Esperanza" />
              <NavItem to="/app/almacenes/los-pijiguaos" icon="🏭" label="Los Pijiguaos" />
              <NavItem to="/app/almacenes/parguaza" icon="🏭" label="Parguaza" />
            </NavGroup>
          )}
          {(can('produccion') || can('refinacion')) && (
            can('refinacion') ? (
              <NavGroup icon="🏭" label="Producción" defaultOpen={location.pathname.startsWith('/app/produccion') || location.pathname.startsWith('/app/refinacion')}>
                {can('produccion') && <NavItem to="/app/produccion" icon="🔥" label="Fundición" />}
                <NavItem to="/app/refinacion" icon="⚗️" label="Refinación de Material" />
              </NavGroup>
            ) : (
              <NavItem to="/app/produccion" icon="🔥" label="Fundición" />
            )
          )}
          {can('salidas') && <NavItem to="/app/salidas" icon="↘" label="Salidas / Traslados" />}
          {can('cocina') && !tienePantalla('comidas') && <NavItem to="/app/cocina" icon="🍽" label="Control de Alimentación" />}
          {can('combustible') && !tienePantalla('surtidor') && <NavItem to="/app/combustible" icon="⛽" label="Combustible" />}
          {/* Los submódulos (Flota, Órdenes, Averías, Lavados, Repuestos, Servicio) van en la tira del propio módulo: una sola entrada en el menú. */}
          {can('maquinaria') && <NavItem to="/app/maquinaria" icon="🚜" label="Control de Maquinaria y Vehículos" exact={false} />}
          {can('choferes') && <NavItem to="/app/choferes" icon="🚛" label="Choferes / Conductores" />}
          {(can('acopio') || can('acopio_reporte') || can('acopio_gmt') || can('acopio_peramanal') || can('acopio_esmeralda') || can('acopio_pijiguaos')) && (
            <NavGroup icon="🏭" label="Cajas Centro de Costo" defaultOpen={location.pathname.startsWith('/app/acopio')}>
              {can('acopio_reporte') && <NavItem to="/app/acopio/reporte-preliminar" icon="📅" label="Reporte Preliminar" />}
              {can('acopio') && <NavItem to="/app/acopio" icon="🏭" label="La Esperanza" />}
              {can('acopio_gmt') && <NavItem to="/app/acopio/global-mineral-tin" icon="🏭" label="Global Mineral TIN" />}
              {can('acopio_peramanal') && <NavItem to="/app/acopio/peramanal-ender" icon="🏭" label="Peramanal (Ender Mejías)" />}
              {/* Oculto a pedido: La Esmeralda (Alí). La vista/ruta siguen existiendo; solo no aparece en el menú. */}
              {/* {can('acopio_esmeralda') && <NavItem to="/app/acopio/esmeralda-ali" icon="🏭" label="La Esmeralda (Alí)" />} */}
              {can('acopio_pijiguaos') && <NavItem to="/app/acopio/los-pijiguaos" icon="🏭" label="Los Pijiguaos" />}
            </NavGroup>
          )}
          {can('recepciones') && <NavItem to="/app/recepciones" icon="📥" label="Recepciones" />}
          {can('ventas') && <NavItem to="/app/ventas" icon="🧾" label="Ventas" />}
          {can('tesoreria') && <NavItem to="/app/tesoreria" icon="🏦" label="Tesorería" />}
          {can('administracion') && <NavItem to="/app/administracion" icon="💼" label="Administración" />}
          {can('retenciones') && <NavItem to="/app/retenciones" icon="🧾" label="Retenciones" />}
          {can('conciliacion') && <NavItem to="/app/conciliacion" icon="🧮" label="Conciliación" />}
          {can('rrhh') && <NavItem to="/app/rrhh" icon="👥" label="RRHH / Nómina" />}
          {can('asignaciones') && <NavItem to="/app/asignaciones" icon="🎒" label="Asignaciones" />}
          {can('documentacion') && <NavItem to="/app/documentacion" icon="📁" label="Documentación" />}
          {can('contabilidad') && <NavItem to="/app/contabilidad" icon="📒" label="Contabilidad" />}
        </nav>}

        {showSistema && <div className="sidebar-section">Sistema</div>}
        <nav className="nav">
          {can('usuarios') && (
            <NavItem
              to="/app/usuarios"
              icon={
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <circle cx="12" cy="8" r="4" />
                  <path d="M4 21a8 8 0 0 1 16 0v1H4z" />
                </svg>
              }
              label="Usuarios"
            />
          )}
          {can('auditoria') && <NavItem to="/app/auditoria" icon="🕵" label="Auditoría de Usuarios" />}
          {can('ajustes') && <NavItem to="/app/ajustes" icon="⚙" label="Ajustes" />}
          {coincideMenu('Menú del Sistema manual', busquedaMenu) && <a
            href={manualSistemaUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="Abrir el manual del sistema"
          >
            <span className="icn">📘</span> <span>Menú del Sistema</span>
          </a>}
          {mostrarRespaldo && coincideMenu('Respaldo de Data', busquedaMenu) && (
            <a
              href="#"
              onClick={(e) => { e.preventDefault(); setRespaldoOpen(true); }}
              title="Respaldo de la base de datos (.sql): descargar o enviar por correo"
            >
              <span className="icn">💾</span>{' '}
              <span>Respaldo de Data</span>
            </a>
          )}
          {MOSTRAR_MANUAL && coincideMenu('Manual de Sistema', busquedaMenu) && (
            <a
              href="#"
              onClick={(e) => { e.preventDefault(); void handleManual(); }}
              title="Descargar el manual de usuario en PDF"
              style={descargandoManual ? { opacity: 0.6, pointerEvents: 'none' } : undefined}
            >
              <span className="icn">📘</span>{' '}
              <span>{descargandoManual ? 'Generando…' : 'Manual de Sistema'}</span>
            </a>
          )}
        </nav>

        <div className="sidebar-footer">
          <div className="user-chip">
            <div className="avatar" style={{ overflow: 'hidden', background: '#fff', padding: 0 }}>
              <img
                src="/image.jpeg"
                alt="Avatar"
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            </div>
            <div className="info">
              <div className="name">{appUser?.nombre?.trim() || user?.email || '—'}</div>
              <div className="role">{role ?? 'Sesión activa'}</div>
            </div>
            <button onClick={handleLogout} className="btn btn-icon btn-ghost" title="Cerrar sesión">
              ⎋
            </button>
          </div>
        </div>
      </BusquedaMenu.Provider>
      </aside>

      {!esVistaInmersiva && (
        <header className="topbar">
          <div className="crumb" style={{ display: 'flex', alignItems: 'center', gap: '.6rem' }}>
            <button
              type="button"
              onClick={handleMenuBtn}
              className="btn btn-icon btn-ghost"
              title={collapsed ? 'Mostrar menú' : 'Ocultar menú'}
              aria-label={collapsed ? 'Mostrar menú' : 'Ocultar menú'}
              style={{ fontSize: '1.1rem', lineHeight: 1 }}
            >
              ☰
            </button>
            <span>MGG · <strong>Sistema</strong></span>
          </div>
          <div className="top-actions">
            <TasaChip />
            <GlobalSearch />
            <button
              type="button"
              className="btn btn-icon btn-ghost"
              onClick={() => setAyudasOff((v) => {
                // El botón avisa lo que hizo: sin esto parecía muerto cuando la
                // pantalla de turno no tenía textos de ayuda que esconder.
                toast(v ? 'Ayudas visibles' : 'Ayudas ocultas', 'info');
                return !v;
              })}
              title={ayudasOff ? 'Mostrar las ayudas (textos explicativos)' : 'Ocultar las ayudas (textos explicativos)'}
              aria-label={ayudasOff ? 'Mostrar ayudas' : 'Ocultar ayudas'}
              aria-pressed={!ayudasOff}
              style={{ fontSize: '1rem', lineHeight: 1, opacity: ayudasOff ? 0.55 : 1 }}
            >
              (?)
            </button>
            <button
              type="button"
              className="notif-btn"
              onClick={handleOpenNotif}
              title="Notificaciones"
              style={{
                position: 'relative',
                background: 'transparent',
                border: '1px solid var(--border)',
                color: 'var(--text)',
                padding: '.45rem .65rem',
                borderRadius: 'var(--r-md)',
                cursor: 'pointer',
                fontSize: '1.05rem',
                lineHeight: 1,
              }}
            >
              ◔
              {unread > 0 && (
                <span
                  aria-label={`${unread} sin leer`}
                  style={{
                    position: 'absolute',
                    top: '-4px',
                    right: '-4px',
                    background: 'var(--danger)',
                    color: '#fff',
                    borderRadius: '999px',
                    minWidth: 18,
                    height: 18,
                    fontSize: '.65rem',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '0 5px',
                    boxShadow: '0 0 0 2px var(--bg-1)',
                  }}
                >
                  {unread > 9 ? '9+' : unread}
                </span>
              )}
            </button>
          </div>
        </header>
      )}

      {!esVistaInmersiva && <AvisoActualizacion />}
      {!esVistaInmersiva && <DockMinimizadas />}
      {!esVistaInmersiva && <AvisoSalidaModulo />}

      <main className={`main${esVistaInmersiva ? ' main--inmersivo' : ''}`}>
        {!esVistaInmersiva && <AvisoReloj />}
        <Outlet />
      </main>

      <NotificacionesPanel
        open={notifOpen}
        onClose={() => { setNotifOpen(false); void refreshUnread(); }}
        onAllRead={handleAllRead}
      />


      {respaldoOpen && (
        <Modal
          title="Respaldo de la base de datos"
          size="md"
          onClose={() => { if (!descargandoBackup) setRespaldoOpen(false); }}
          footer={
            <>
              <button className="btn btn-ghost" onClick={() => setRespaldoOpen(false)} disabled={descargandoBackup}>Cancelar</button>
              <button className="btn btn-ghost" onClick={() => void handleRespaldoDescargar()} disabled={descargandoBackup}>↓ Descargar</button>
              <button className="btn btn-primary" onClick={() => void handleRespaldoCorreo()} disabled={descargandoBackup}>✉ Enviar por correo</button>
            </>
          }
        >
          {!descargandoBackup ? (
            <div>
              <p className="muted" style={{ margin: '0 0 .7rem', fontSize: '.9rem' }}>
                ¿Cómo querés el respaldo de la base de datos (.sql)? El correo va <strong>comprimido en .zip</strong> para que entre en el adjunto.
              </p>
              <div className="form-row">
                <label>Se envía a</label>
                <div style={{ display: 'flex', gap: '.35rem', flexWrap: 'wrap', marginBottom: '.4rem' }}>
                  {!correos.length && <span className="muted" style={{ fontSize: '.8rem' }}>Sin destinatarios: agregá al menos uno.</span>}
                  {correos.map((c) => (
                    <span key={c} className="badge" style={{ display: 'inline-flex', alignItems: 'center', gap: '.35rem' }}>
                      {c}
                      <button type="button" onClick={() => setCorreos((v) => v.filter((x) => x !== c))}
                        title="Quitar de la lista"
                        style={{ background: 'none', border: 0, color: 'var(--danger)', cursor: 'pointer', padding: 0, lineHeight: 1 }}>✕</button>
                    </span>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: '.4rem' }}>
                  <input className="input" type="email" value={correoNuevo} placeholder="Agregar otro correo…"
                    onChange={(e) => setCorreoNuevo(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); agregarCorreo(); } }}
                    style={{ flex: 1 }} />
                  <button type="button" className="btn btn-sm btn-ghost" onClick={agregarCorreo} disabled={!correoNuevo.trim()}>+ Añadir</button>
                </div>
                <small className="hint muted">Los fijos son <strong>{BACKUP_EMAIL}</strong>. Tu propio correo se suma solo; los que agregues valen <strong>solo para este envío</strong>.</small>
              </div>
            </div>
          ) : (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '.5rem', marginBottom: '.4rem' }}>
                <strong style={{ fontSize: '.9rem' }}>
                  {avance ? `${avance.numero}/${avance.total} · ${textoPaso(avance.paso)}` : 'Preparando…'}
                </strong>
                <span className="mono muted" style={{ fontSize: '.8rem' }}>
                  {Math.floor(segundos / 60)}:{String(segundos % 60).padStart(2, '0')}
                </span>
              </div>
              {/* La barra avanza por PASOS cumplidos, no por un porcentaje
                  inventado: la base no informa cuánto le falta, y una barra que
                  miente es peor que ninguna. Dentro del paso se mueve sola para
                  que se vea que sigue trabajando. */}
              <div style={{ height: 8, borderRadius: 999, background: 'var(--bg-2)', overflow: 'hidden' }}>
                <div style={{
                  height: '100%',
                  width: avance ? `${Math.round(((avance.numero - 1) / avance.total) * 100)}%` : '4%',
                  minWidth: 24,
                  borderRadius: 999,
                  background: 'var(--primary, #ff8a00)',
                  transition: 'width .4s ease',
                  backgroundImage: 'linear-gradient(90deg, rgba(255,255,255,.0) 0%, rgba(255,255,255,.35) 50%, rgba(255,255,255,.0) 100%)',
                  backgroundSize: '200% 100%',
                  animation: 'mgg-barra 1.2s linear infinite',
                }} />
              </div>
              <style>{'@keyframes mgg-barra{0%{background-position:200% 0}100%{background-position:-200% 0}}'}</style>
              <p className="muted" style={{ margin: '.5rem 0 0', fontSize: '.8rem' }}>
                {avance?.detalle ? `${avance.detalle} · ` : ''}
                La base recorre 139 tablas: esto puede tardar <strong>varios minutos</strong>. No cierres la ventana.
              </p>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}

/** Grupo colapsable del menú: cabecera con chevron + sub-ítems indentados. */
function NavGroup({
  icon,
  label,
  defaultOpen,
  children,
}: {
  icon: ReactNode;
  label: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen ?? false);
  const q = useContext(BusquedaMenu);
  const buscando = !!q.trim();
  // Buscando: el grupo se abre solo. Si el nombre del grupo coincide, se ven todos sus
  // módulos; si no, solo los que coinciden (y sin ninguno, el grupo se oculta por CSS).
  const abierto = buscando || open;
  const grupoCoincide = buscando && coincideMenu(label, q);
  return (
    <div className="nav-group">
      <a
        href="#"
        className="nav-group-head"
        onClick={(e) => { e.preventDefault(); setOpen((o) => !o); }}
        aria-expanded={abierto}
        title={label}
      >
        <span className="icn">{icon}</span>
        <span style={{ flex: 1 }}>{label}</span>
        <span style={{ fontSize: '.7rem', opacity: .7, transition: 'transform .15s', transform: abierto ? 'rotate(90deg)' : 'none' }}>▸</span>
      </a>
      {abierto && (
        <div className="nav-group-items" style={{ display: 'flex', flexDirection: 'column', gap: 2, paddingLeft: '.7rem', marginLeft: '.3rem', borderLeft: '1px solid var(--border)' }}>
          {grupoCoincide ? <BusquedaMenu.Provider value="">{children}</BusquedaMenu.Provider> : children}
        </div>
      )}
    </div>
  );
}

function NavItem({
  to,
  icon,
  label,
  disabled,
  soon,
  exact = true,
}: {
  to: string;
  icon: ReactNode;
  label: string;
  disabled?: boolean;
  soon?: boolean;
  /** false: la entrada queda marcada también en sus subrutas (p. ej. /app/maquinaria/ordenes). */
  exact?: boolean;
}) {
  const q = useContext(BusquedaMenu);
  if (!coincideMenu(label, q)) {
    if (!disabled) registrarModulo(to, label);
    return null;
  }
  if (disabled) {
    return (
      <a href="#" onClick={(e) => e.preventDefault()} style={{ opacity: 0.4, cursor: 'not-allowed' }} title={soon ? 'Próximamente' : undefined}>
        <span className="icn">{icon}</span> <span>{label}</span>
        {soon && <span className="badge" style={{ marginLeft: 'auto', fontSize: '.58rem', opacity: .8 }}>próx.</span>}
      </a>
    );
  }
  // Así el aviso de salida y la barra saben en qué módulo está cada ventana minimizada.
  registrarModulo(to, label);
  return (
    // Prefetch del chunk de la página al pasar el mouse o enfocar: el clic abre al instante.
    <NavLink
      to={to}
      className={({ isActive }) => (isActive ? 'active' : '')}
      end={exact}
      onMouseEnter={() => prefetchRoute(to)}
      onFocus={() => prefetchRoute(to)}
      // Con pestañas minimizadas, salir del módulo pide confirmación (minimizadas.ts).
      onClick={(e) => { if (!intentarSalir(to)) e.preventDefault(); }}
    >
      <span className="icn">{icon}</span> <span>{label}</span>
    </NavLink>
  );
}
