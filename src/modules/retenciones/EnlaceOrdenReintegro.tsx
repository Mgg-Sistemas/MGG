import { useLocation, useSearchParams } from 'react-router-dom';
import { useMinimizarModal } from '@/shared/ui/Modal';

export function EnlaceOrdenReintegro({ id, codigo }: { id: string; codigo: string }) {
  const minimizar = useMinimizarModal();
  const { pathname } = useLocation();
  const [parametros, setParametros] = useSearchParams();
  const enCompras = pathname === '/app/pedidos';

  return (
    <a
      href={`#/app/pedidos?detalle=${encodeURIComponent(id)}`}
      target={enCompras ? undefined : '_blank'}
      rel={enCompras ? undefined : 'noopener noreferrer'}
      aria-label={`Abrir ${codigo} en Compras`}
      style={{ color: 'var(--accent)', textDecoration: 'underline' }}
      onClick={(evento) => {
        if (evento.metaKey || evento.ctrlKey || evento.altKey || evento.shiftKey) return;
        if (minimizar && !minimizar()) {
          evento.preventDefault();
          return;
        }
        if (!enCompras) return;
        evento.preventDefault();
        const siguiente = new URLSearchParams(parametros);
        siguiente.set('detalle', id);
        setParametros(siguiente, { replace: true });
      }}
    >{codigo}</a>
  );
}
