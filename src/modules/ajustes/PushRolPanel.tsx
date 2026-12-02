import { useEffect, useState } from 'react';
import { useSession } from '@/modules/auth/authStore';
import { mensajeError } from '@/shared/lib/errores';
import type { CategoriaPushRol, ConfigPushRol } from '@/shared/lib/pushRol';
import { MODULES, loadPushRol, savePushRol, type RolePermisos } from '@/modules/usuarios/permisos.repository';

export function PushRolPanel({ rol, permisos }: {
  rol: string; permisos: RolePermisos;
}) {
  const { user } = useSession();
  const [config, setConfig] = useState<ConfigPushRol | null>(null);
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [modificado, setModificado] = useState(false);

  useEffect(() => {
    let vigente = true;
    loadPushRol(rol).then((valor) => { if (vigente) setConfig(valor); })
      .catch((e) => { if (vigente) setError(mensajeError(e, 'No se pudo cargar la configuración push.')); });
    return () => { vigente = false; };
  }, [rol]);

  async function guardar() {
    if (!config || guardando || !user) return;
    setGuardando(true);
    setError('');
    setMensaje('');
    try {
      await savePushRol(rol, config, user.email ?? 'sistema');
      setMensaje('Notificaciones push guardadas.');
      setModificado(false);
    } catch (e) {
      setError(mensajeError(e, 'No se pudo guardar la configuración push.'));
    } finally { setGuardando(false); }
  }

  function cambiar(valor: ConfigPushRol) {
    setConfig(valor);
    setModificado(true);
    setMensaje('');
    setError('');
  }

  if (!config) return error ? <p role="alert">{error}</p> : <p>Cargando avisos del rol…</p>;
  const categorias: { key: CategoriaPushRol; label: string }[] = [
    { key: 'general', label: 'Avisos generales' },
    ...MODULES.filter(({ key }) => rol === 'admin' || permisos[key]?.lectura || permisos[key]?.full),
  ];

  return (
    <div>
      <p className="muted">Cada usuario también debe permitir las notificaciones en su navegador y activarlas en Ajustes del dispositivo.</p>
      <label>
        <input type="checkbox" checked={config.habilitado} disabled={guardando}
          onChange={(e) => cambiar({ ...config, habilitado: e.target.checked })} />
        {' '}Permitir notificaciones push para este rol
      </label>
      <fieldset disabled={guardando || !config.habilitado} style={{ marginTop: '1rem' }}>
        <legend>Avisos que recibe el rol</legend>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 13rem), 1fr))', gap: '.55rem' }}>
          {categorias.map(({ key, label }) => (
            <label key={key}>
              <input type="checkbox" checked={config.modulos[key] !== false}
                onChange={(e) => cambiar({ ...config, modulos: { ...config.modulos, [key]: e.target.checked } })} />
              {' '}{label}
            </label>
          ))}
        </div>
      </fieldset>
      <button type="button" className="btn btn-primary" style={{ marginTop: '1rem' }}
        onClick={() => void guardar()} disabled={guardando || !modificado || !user}>
        {guardando ? 'Guardando…' : 'Guardar notificaciones'}
      </button>
      {mensaje && <p role="status">{mensaje}</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
