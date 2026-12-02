import { useEffect, useState } from 'react';
import { usePermissions } from '@/modules/auth/PermissionsContext';
import { defaultsFor, loadRolePermisos, normalizeRolePermisos, type RolePermisos } from '@/modules/usuarios/permisos.repository';
import { listRoles, type CustomRole } from '@/modules/usuarios/roles.repository';
import { mensajeError } from '@/shared/lib/errores';
import { PushRolPanel } from './PushRolPanel';

export function NotificacionesSistema() {
  const { can, isAdmin } = usePermissions();
  const puedeGestionar = can('usuarios', 'full');
  return puedeGestionar ? <ConfiguracionPorRol isAdmin={isAdmin} /> : null;
}

function ConfiguracionPorRol({ isAdmin }: { isAdmin: boolean }) {
  const [roles, setRoles] = useState<CustomRole[] | null>(null);
  const [rol, setRol] = useState('');
  const [matriz, setMatriz] = useState<{ rol: string; permisos: RolePermisos } | null>(null);
  const [errorRoles, setErrorRoles] = useState('');
  const [errorRol, setErrorRol] = useState<{ rol: string; texto: string } | null>(null);

  useEffect(() => {
    let vigente = true;
    listRoles().then((lista) => {
      if (vigente) setRoles(lista.filter((r) => isAdmin || r.key !== 'admin'));
    }).catch((e) => {
      if (vigente) setErrorRoles(mensajeError(e, 'No se pudieron cargar los roles.'));
    });
    return () => { vigente = false; };
  }, [isAdmin]);

  useEffect(() => {
    if (!rol) return;
    let vigente = true;
    loadRolePermisos(rol).then((permisos) => {
      if (vigente) setMatriz({ rol, permisos: permisos ? normalizeRolePermisos(permisos) : defaultsFor(rol) });
    }).catch((e) => {
      if (vigente) setErrorRol({ rol, texto: mensajeError(e, 'No se pudieron cargar los permisos del rol.') });
    });
    return () => { vigente = false; };
  }, [rol]);

  return (
    <section className="card" aria-labelledby="ajustes-notificaciones-sistema">
      <h2 id="ajustes-notificaciones-sistema" className="card-title">Notificaciones del sistema</h2>
      {errorRoles && <p role="alert">{errorRoles}</p>}
      {!roles && !errorRoles && <p>Cargando roles…</p>}
      {roles && (
        <div className="form-row">
          <label htmlFor="ajustes-notificaciones-rol">Rol</label>
          <select id="ajustes-notificaciones-rol" className="input" value={rol} onChange={(e) => {
            setMatriz(null);
            setErrorRol(null);
            setRol(e.target.value);
          }}>
            <option value="">Selecciona un rol</option>
            {roles.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
          </select>
        </div>
      )}
      {rol && errorRol?.rol === rol && <p role="alert">{errorRol.texto}</p>}
      {rol && matriz?.rol !== rol && errorRol?.rol !== rol && <p>Cargando permisos…</p>}
      {rol && matriz?.rol === rol && <PushRolPanel key={rol} rol={rol} permisos={matriz.permisos} />}
    </section>
  );
}
