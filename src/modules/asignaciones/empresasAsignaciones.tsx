import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { crearRepoSupabase, type Empresa } from '@/modules/administracion/admin.repository';
import { SearchSelect } from '@/shared/ui/SearchSelect';

const PREF_EMPRESA = 'asignaciones.empresa';
const TODAS = '*';

export function useEmpresasAsignaciones() {
  const repo = useMemo(() => crearRepoSupabase(), []);
  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [error, setError] = useState('');
  const [preferida, setPreferida] = useState(() => {
    try { return localStorage.getItem(PREF_EMPRESA); } catch { return null; }
  });
  const recargar = useCallback(async () => {
    try {
      setEmpresas(await repo.listEmpresas());
      setError('');
    } catch { setError('No se pudieron cargar las empresas de Administración.'); }
  }, [repo]);
  useEffect(() => { void recargar(); }, [recargar]);

  const empresa = empresas.find((e) => e.clave === preferida)
    ?? (preferida === null && empresas.length === 1 ? empresas[0] : null);
  function elegir(clave: string) {
    setPreferida(clave);
    try { localStorage.setItem(PREF_EMPRESA, clave); } catch { /* opcional */ }
  }
  return { empresas, empresa, error, elegir, recargar };
}

export function SelectorEmpresaAsignaciones({ empresas, empresa, error, elegir, gestionar, recargar }: {
  empresas: Empresa[]; empresa: Empresa | null; error: string; elegir: (clave: string) => void;
  gestionar: boolean; recargar: () => Promise<void>;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '.55rem', flexWrap: 'wrap' }}>
      <label htmlFor="asignaciones-empresa">Empresa</label>
      <SearchSelect id="asignaciones-empresa" value={empresa?.clave ?? TODAS}
        style={{ minWidth: 230 }}
        options={[{ value: TODAS, label: 'Todas las empresas' }, ...empresas.map((e) => ({
          value: e.clave, label: e.nombre + (e.activa ? '' : ' (inactiva)'), hint: e.clave,
        }))]}
        placeholder="Buscar empresa…" onChange={elegir} />
      {gestionar && <Link to="/app/administracion" className="btn btn-ghost btn-sm">Gestionar empresas en Administración</Link>}
      {error && <div role="alert">{error} <button type="button" className="btn btn-ghost btn-sm" onClick={() => void recargar()}>Reintentar</button></div>}
    </div>
  );
}
