/* ============================================================
   MGG · Delivery · Chat interno compartido con Compras
   La conversación de una orden (y de un retiro de Almacén) vive en el
   mismo hilo que ya usan Compras y Tesorería (`orden_mensajes`): lo que
   escribe el motorizado lo ve el analista en la OC y viceversa, sin
   sacar la información a WhatsApp.
   Se usa en la PC (Delivery y Carga pesada) y en la vista de teléfono.
   ============================================================ */
import { useCallback, useEffect, useState } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { useRealtime } from '@/shared/lib/useRealtime';
import { ChatOrden } from '@/modules/pedidos/ChatOrden';
import { noLeidosPorOrden } from '@/modules/pedidos/ordenChat.repository';
import { useSession } from '@/modules/auth/authStore';
import { type PedidoDelivery } from './delivery';
import { etiquetaChatPedido } from './chatDelivery.utils';
import './chatDelivery.css';

/**
 * Mensajes sin leer por orden de los pedidos visibles, actualizados en vivo.
 * La lectura se marca sola al abrir <ChatDeliveryModal />.
 */
export function useChatDeliveryNoLeidos(ordenIds: string[]): Map<string, number> {
  const { user } = useSession();
  const [noLeidos, setNoLeidos] = useState<Map<string, number>>(new Map());
  const clave = ordenIds.join('|');

  const cargar = useCallback(async () => {
    if (!user?.id || !clave) {
      setNoLeidos(new Map());
      return;
    }
    try {
      setNoLeidos(await noLeidosPorOrden(ordenIds, user.id, user.email));
    } catch {
      /* sin badge si falla */
    }
    // `clave` resume la lista de órdenes para no re-suscribir en cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.email, clave]);

  useEffect(() => { void cargar(); }, [cargar]);
  useRealtime(['orden_mensajes', 'orden_chat_lecturas'], () => { void cargar(); });

  return noLeidos;
}

/** Suma de mensajes sin leer (badge del botón). */
export { totalNoLeidos } from './chatDelivery.utils';

/**
 * Hilo de chat de un pedido. Reutiliza `ChatOrden` (menciones @, referencias #,
 * formato enriquecido) apuntando al módulo Delivery.
 */
export function ChatDeliveryModal({ pedido, onClose }: { pedido: PedidoDelivery; onClose: () => void }) {
  const etiqueta = etiquetaChatPedido(pedido);
  return (
    <Modal title={`💬 Compras · ${etiqueta}`} className="dlv-chat-modal" minimizable={false} onClose={onClose}>
      <ChatOrden
        ordenId={pedido.orden_id}
        ordenLabel={etiqueta}
        contextoModulo="delivery"
      />
    </Modal>
  );
}
