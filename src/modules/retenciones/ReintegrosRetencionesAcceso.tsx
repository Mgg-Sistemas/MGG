import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/shared/lib/supabase';
import { useRealtime } from '@/shared/lib/useRealtime';
import { Modal } from '@/shared/ui/Modal';
import { ReintegrosPendientesView } from './ReintegrosPendientesView';
import { TABLA_REINTEGROS_RETENCIONES } from './reintegrosRetenciones.repository';

export function ReintegrosRetencionesAcceso({ canWrite = false, conciliacion = false }: { canWrite?: boolean; conciliacion?: boolean }) {
  const [abierto, setAbierto] = useState(false);
  const [pendientes, setPendientes] = useState<number | null>(null);
  const cargarPendientes = useCallback(async () => {
    if (conciliacion) return;
    const { count, error } = await supabase.from(TABLA_REINTEGROS_RETENCIONES)
      .select('id', { count: 'exact', head: true }).eq('estado', 'pendiente').gt('monto_bs', 0);
    if (!error) setPendientes(count);
  }, [conciliacion]);
  useEffect(() => { void cargarPendientes(); }, [cargarPendientes]);
  useRealtime([TABLA_REINTEGROS_RETENCIONES], () => { void cargarPendientes(); });

  const titulo = conciliacion ? 'Reintegros de Retenciones' : 'REINTEGRO POR PROVEEDOR';
  return <>
    <button className="btn btn-ghost" onClick={() => setAbierto(true)}>
      ↩ {titulo}
      {!conciliacion && Boolean(pendientes) && <span className="badge badge-warning"> {pendientes} {pendientes === 1 ? 'pendiente' : 'pendientes'}</span>}
    </button>
    {abierto && <Modal title={titulo} size="xl" onClose={() => { setAbierto(false); void cargarPendientes(); }}>
      <ReintegrosPendientesView canWrite={canWrite} tesoreria={!conciliacion} todasEmpresas estadoInicial={conciliacion ? 'reintegrado' : 'esperando_reintegro'} />
    </Modal>}
  </>;
}
