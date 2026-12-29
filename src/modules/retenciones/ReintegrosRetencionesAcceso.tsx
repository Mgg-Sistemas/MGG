import { useCallback, useEffect, useState } from 'react';
import { PanelReintegros } from '@/modules/pedidos/ReintegrosProveedor';
import { supabase } from '@/shared/lib/supabase';
import { useRealtime } from '@/shared/lib/useRealtime';
import { Modal } from '@/shared/ui/Modal';
import { ReintegrosPendientesView } from './ReintegrosPendientesView';
import { TABLA_REINTEGROS_RETENCIONES } from './reintegrosRetenciones.repository';

export function ReintegrosRetencionesAcceso({ canWrite = false, conciliacion = false, soloValidados = false }: { canWrite?: boolean; conciliacion?: boolean; soloValidados?: boolean }) {
  const [abierto, setAbierto] = useState(false);
  const [vista, setVista] = useState<'compras' | 'retenciones'>('retenciones');
  const [pendientesRetenciones, setPendientesRetenciones] = useState<number | null>(null);
  const [pendientesCompras, setPendientesCompras] = useState<number | null>(null);
  const cargarPendientes = useCallback(async () => {
    if (conciliacion) return;
    let pendientesFiscales = supabase.from(TABLA_REINTEGROS_RETENCIONES)
      .select('id', { count: 'exact', head: true }).eq('estado', 'pendiente').gt('monto_bs', 0);
    if (soloValidados) {
      pendientesFiscales = pendientesFiscales.not('aviso_compras', 'is', null)
        .or('aviso_compras->>recibido.eq.true,aviso_compras->>recibido.is.null');
    }
    const [retenciones, compras] = await Promise.all([
      pendientesFiscales,
      supabase.from('compras_reintegros').select('id', { count: 'exact', head: true }).eq('estado', 'pendiente'),
    ]);
    if (!retenciones.error) setPendientesRetenciones(retenciones.count);
    if (!compras.error) setPendientesCompras(compras.count);
  }, [conciliacion, soloValidados]);
  useEffect(() => { void cargarPendientes(); }, [cargarPendientes]);
  useRealtime([TABLA_REINTEGROS_RETENCIONES, 'compras_reintegros'], () => { void cargarPendientes(); }, { enabled: !conciliacion });

  const titulo = conciliacion ? 'Reintegros de Retenciones' : 'Reintegros de proveedores';
  const total = soloValidados ? pendientesRetenciones
    : pendientesCompras === null || pendientesRetenciones === null ? null : pendientesCompras + pendientesRetenciones;
  const cerrar = () => { setAbierto(false); void cargarPendientes(); };

  return <>
    <button type="button" className="btn btn-ghost" title={soloValidados ? "Reintegros validados pendientes de confirmación en Tesorería" : undefined} onClick={() => {
      setVista(!soloValidados && !pendientesRetenciones && pendientesCompras ? 'compras' : 'retenciones');
      setAbierto(true);
    }}>
      ↩ {titulo}
      {!conciliacion && total !== null && <span aria-live="polite" className={total > 0 ? 'badge warning' : undefined}> ({total})</span>}
    </button>
    {abierto && <Modal title={titulo} size="xl" onClose={cerrar}>
      {!conciliacion && <div className="view-toggle" role="group" aria-label="Origen del reintegro" style={{ marginBottom: '.9rem' }}>
        <button type="button" className={vista === 'retenciones' ? 'active' : ''} aria-pressed={vista === 'retenciones'} onClick={() => setVista('retenciones')}>
          Retenciones{pendientesRetenciones !== null && ' (' + pendientesRetenciones + ')'}
        </button>
        <button type="button" className={vista === 'compras' ? 'active' : ''} aria-pressed={vista === 'compras'} onClick={() => setVista('compras')}>
          Compras{pendientesCompras !== null && ' (' + pendientesCompras + ')'}
        </button>
      </div>}
      {conciliacion || vista === 'retenciones'
        ? <ReintegrosPendientesView canWrite={canWrite} tesoreria={!conciliacion} soloValidados={soloValidados && !conciliacion} todasEmpresas estadoInicial={conciliacion ? 'reintegrado' : 'esperando_reintegro'} />
        : <PanelReintegros integrado tesoreria canWrite={canWrite} onClose={cerrar} onPendientes={setPendientesCompras} />}
    </Modal>}
  </>;
}
