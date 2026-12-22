import { CargaModulo } from '@/shared/ui/CargaModulo';
import { configurarPushSesion, normalizarPushRol, type ConfigPushRol } from '@/shared/lib/pushRol';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { getAppUser, useSession, type AppUser } from './authStore';
import { useRealtime } from '@/shared/lib/useRealtime';
import {
  loadAccesoRol,
  defaultsFor,
  normalizeRolePermisos,
  MODULES,
  modulePath,
  type ModuleKey,
  type ModulePermission,
  type RolePermisos,
} from '@/modules/usuarios/permisos.repository';
import { soloTelefonoDeRol } from '@/modules/usuarios/roles.repository';
import { VISTAS_TELEFONO, entraPorTelefono, inicioTelefono, vistasPermitidas, type VistaTelefono, type VistaTelefonoKey } from './vistasTelefono';

export type PermLevel = keyof ModulePermission;

interface PermissionsValue {
  loading: boolean;
  role: string | null;
  /** Usuario actual (de la tabla `usuarios`). Compartido para evitar re-consultarlo por página. */
  appUser: AppUser | null;
  permisos: RolePermisos | null;
  push: ConfigPushRol | null;
  isAdmin: boolean;
  /** ¿El rol actual tiene `level` (por defecto lectura) sobre `module`? */
  can: (module: ModuleKey, level?: PermLevel) => boolean;
  /** Módulos con al menos lectura, en el orden canónico de MODULES. */
  allowedModules: ModuleKey[];
  /** Pantallas de teléfono que puede abrir: las dadas a su rol que además tengan lectura en su módulo (13-10). */
  vistasTelefono: VistaTelefono[];
  /** ¿Puede abrir esta pantalla de teléfono? */
  puedeVista: (vista: VistaTelefonoKey) => boolean;
  /**
   * El rol está marcado «solo teléfono» (02-10): trabaja desde sus pantallas de
   * celular y no ve los módulos de escritorio, salvo Ajustes.
   */
  soloTelefono: boolean;
}

const PermissionsContext = createContext<PermissionsValue | null>(null);

export function PermissionsProvider({ children }: { children: ReactNode }) {
  const { user, loading: sessionLoading } = useSession();
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState<string | null>(null);
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [permisos, setPermisos] = useState<RolePermisos | null>(null);
  const [pushCargado, setPush] = useState<{ userId: string; role: string; config: ConfigPushRol } | null>(null);
  const [vistasRol, setVistasRol] = useState<string[]>([]);
  const [soloTelefono, setSoloTelefono] = useState(false);

  // Carga el rol del usuario y sus permisos. `mostrarCarga` evita el flash de
  // "Cargando…" en los refrescos en vivo (realtime), que sí ocurre al iniciar sesión.
  const cargar = useCallback(async (mostrarCarga: boolean) => {
    if (sessionLoading) return;
    if (!user) {
      setRole(null);
      setAppUser(null);
      setPermisos(null);
      setPush(null);
      setVistasRol([]);
      setSoloTelefono(false);
      setLoading(false);
      return;
    }
    if (mostrarCarga) setLoading(true);
    const u = await getAppUser(user);
    setAppUser(u);
    const r = u?.role ?? null;
    setRole(r);
    if (!r) {
      setPermisos(null);
      setPush(null);
      setVistasRol([]);
      setSoloTelefono(false);
      setLoading(false);
      return;
    }
    let stored: RolePermisos | null = null;
    let vistas: string[] = [];
    let marcaTelefono: boolean | null = null;
    try {
      const [acceso, marca] = await Promise.all([loadAccesoRol(r), soloTelefonoDeRol(r).catch(() => null)]);
      stored = acceso?.permisos ?? null;
      setPush({ userId: user.id, role: r, config: acceso?.push ?? normalizarPushRol(null) });
      vistas = acceso?.vistas ?? [];
      marcaTelefono = marca;
    } catch {
      setPush(null);
      stored = null; // RLS/offline: caemos a los defaults del rol
    }
    // La marca «solo teléfono» vive en el rol (custom_roles); las pantallas, en roles_permisos.
    setSoloTelefono(marcaTelefono === true);
    setVistasRol(vistas);
    // Si la matriz aún no tiene fila para el rol, usamos los defaults (mismos que el panel).
    setPermisos(stored ? normalizeRolePermisos(stored) : defaultsFor(r));
    setLoading(false);
  }, [user, sessionLoading]);

  useEffect(() => { void cargar(true); }, [cargar]);

  // Realtime: si el admin cambia los permisos o las pantallas del rol (roles_permisos),
  // la marca del rol (custom_roles) o reasigna el rol del usuario (usuarios),
  // recargamos en vivo —sin volver a entrar—.
  useRealtime(['roles_permisos', 'usuarios', 'custom_roles'], () => { void cargar(false); }, { enabled: !!user });

  const push = pushCargado && pushCargado.userId === user?.id && pushCargado.role === role ? pushCargado.config : null;

  const value = useMemo<PermissionsValue>(() => {
    const isAdmin = role === 'admin';
    const can = (module: ModuleKey, level: PermLevel = 'lectura') => {
      // El admin es superusuario: nunca queda bloqueado de su propio panel de permisos.
      if (isAdmin) return true;
      const p = permisos?.[module];
      if (!p) return false;
      if (level === 'vaciar_papelera') return p.vaciar_papelera === true && (p.escritura || p.full);
      return p.full || p[level];
    };
    const allowedModules = MODULES.map((m) => m.key).filter((k) => can(k, 'lectura'));
    const vistasTelefono = vistasPermitidas(vistasRol, (m) => can(m, 'lectura'), isAdmin);
    const puedeVista = (vista: VistaTelefonoKey) => vistasTelefono.some((v) => v.key === vista);
    // El administrador nunca queda encerrado en el teléfono.
    return { loading, role, appUser, permisos, push, isAdmin, can, allowedModules, vistasTelefono, puedeVista, soloTelefono: !isAdmin && soloTelefono };
  }, [loading, role, appUser, permisos, push, vistasRol, soloTelefono]);

  useLayoutEffect(() => {
    configurarPushSesion(!sessionLoading && !value.loading && value.appUser?.id === user?.id
      ? value.push : null, value.can);
    return () => configurarPushSesion(null);
  }, [sessionLoading, user?.id, value]);

  return <PermissionsContext.Provider value={value}>{children}</PermissionsContext.Provider>;
}

export function usePermissions(): PermissionsValue {
  const ctx = useContext(PermissionsContext);
  if (!ctx) throw new Error('usePermissions debe usarse dentro de <PermissionsProvider>');
  return ctx;
}

/** Adónde va el usuario cuando entra o cuando cae en algo que no puede ver.
 *  Quien tiene una pantalla de teléfono dada (el Surtidor, por ejemplo) entra por ella (13-10). */
function destinoInicial(p: Pick<PermissionsValue, 'allowedModules' | 'soloTelefono' | 'vistasTelefono' | 'isAdmin'>): string {
  if (entraPorTelefono({ isAdmin: p.isAdmin, soloTelefono: p.soloTelefono, vistas: p.vistasTelefono })) return inicioTelefono(p.vistasTelefono);
  // «Solicitud de Pedido» lo tienen todos (31-10-2026): se entra por el módulo propio y solo
  // se cae en las SP si no hay otro.
  const first = p.allowedModules.find((k) => k !== 'solicitud_pedido') ?? p.allowedModules[0];
  return first ? `/app/${modulePath(first)}` : '/app/sin-acceso';
}

/** Envuelve una página: si el rol no tiene lectura sobre `module`, redirige al primer módulo permitido. */
/** `tambien`: otro módulo que también abre la pantalla (Pedidos: Compras o Solicitud de Pedido, 31-10-2026). */
export function RequireModule({ module, tambien, children }: { module: ModuleKey; tambien?: ModuleKey; children: ReactNode }) {
  const p = usePermissions();
  if (p.loading) return <CargaModulo tipo="tarjetas" etiqueta={"Cargando…"} />;
  // Solo teléfono: de las pantallas de PC solo queda Ajustes (para cambiar la clave).
  if (p.soloTelefono && module !== 'ajustes') return <Navigate to={inicioTelefono(p.vistasTelefono)} replace />;
  if (p.can(module, 'lectura') || (tambien && p.can(tambien, 'lectura'))) return <>{children}</>;
  return <Navigate to={destinoInicial(p)} replace />;
}

/**
 * Envuelve una pantalla de teléfono: hace falta la pantalla en el rol y lectura en su módulo.
 * Quien tiene el módulo pero no la pantalla va a la versión de PC del módulo.
 * Excepción: la de Retenciones la abre cualquiera con lectura en Retenciones,
 * también desde la PC (botón «📱 Vista teléfono» del módulo).
 */
export function RequireVistaTelefono({ vista, children }: { vista: VistaTelefonoKey; children: ReactNode }) {
  const p = usePermissions();
  if (p.loading) return <CargaModulo tipo="tarjetas" etiqueta={"Cargando…"} />;
  if (p.puedeVista(vista)) return <>{children}</>;
  if (vista === 'retenciones' && p.can('retenciones', 'lectura')) return <>{children}</>;
  const v = VISTAS_TELEFONO.find((x) => x.key === vista);
  if (!p.soloTelefono && v && p.can(v.modulo, 'lectura')) return <Navigate to={`/app/${modulePath(v.modulo)}`} replace />;
  return <Navigate to={destinoInicial(p)} replace />;
}

/** Redirige al primer módulo al que el usuario tiene acceso (usado como índice de /app).
 *  Un rol solo teléfono va a su pantalla, o a «Mis pantallas» si tiene varias. */
export function HomeRedirect() {
  const p = usePermissions();
  if (p.loading) return <CargaModulo tipo="tarjetas" etiqueta={"Cargando…"} />;
  return <Navigate to={destinoInicial(p)} replace />;
}
