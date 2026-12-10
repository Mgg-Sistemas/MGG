import { useState } from 'react';
import { usePermissions } from '@/modules/auth/PermissionsContext';
import { Modal } from '@/shared/ui/Modal';
import { toast } from '@/shared/ui/Toast';
import { liberarPedidoAdmin } from './delivery.repository';
import type { PedidoDelivery } from './delivery';
import { etiquetaPedidoRecorrido } from './recorridoDelivery';

export function LiberarPedidoAdmin({ pedido, onHecho }: { pedido: PedidoDelivery; onHecho: () => void }) {
  const { role } = usePermissions();
  const [abierto, setAbierto] = useState(false), [motivo, setMotivo] = useState(''), [ocupado, setOcupado] = useState(false);
  // La excepción depende del rol, nunca del correo, del UUID ni de permisos full.
  if (!['admin', 'administrador'].includes(role?.toLowerCase() ?? '') || !pedido.pedido_id || pedido.estado === 'cancelado') return null;
  async function liberar() {
    if (ocupado || motivo.trim().length < 5) return;
    setOcupado(true);
    try { await liberarPedidoAdmin(pedido.pedido_id!, motivo.trim()); setAbierto(false); setMotivo(''); onHecho(); toast('Pedido liberado. Se conservaron las evidencias.', 'success'); }
    catch (e) { toast(e instanceof Error ? e.message : 'No se pudo liberar.', 'error'); }
    finally { setOcupado(false); }
  }
  return <><button type="button" className="btn btn-ghost" onClick={() => setAbierto(true)}>Liberar {etiquetaPedidoRecorrido(pedido)}</button>
    {abierto && <Modal title={`Liberación administrativa · ${etiquetaPedidoRecorrido(pedido)}`} compact onClose={() => { if (!ocupado) setAbierto(false); }}>
      <p>Se retirará el pedido del recorrido aunque tenga evidencias. Las fotos y la trazabilidad se conservan. Esta acción no revierte la recepción de inventario.</p>
      <label>Motivo obligatorio<textarea className="input" value={motivo} onChange={e => setMotivo(e.target.value)} minLength={5} maxLength={1000} rows={3} /></label>
      <button type="button" className="btn btn-primary" disabled={ocupado || motivo.trim().length < 5} onClick={() => void liberar()}>{ocupado ? 'Liberando…' : 'Confirmar liberación'}</button>
    </Modal>}</>;
}
