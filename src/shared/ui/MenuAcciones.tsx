/* ============================================================
   MGG · Menú desplegable de acciones (patrón Combustible)
   Usa createPortal(..., document.body) + position: fixed para que
   nunca quede recortado por overflow:hidden en cabeceras o footers.
   ============================================================ */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface MenuAccionItem {
  id: string;
  label: string;
  icon?: string;
  badge?: string | number | null;
  danger?: boolean;
  disabled?: boolean;
  title?: string;
  onClick: () => void;
}

interface Props {
  label: string;
  icon?: string;
  badge?: string | number | null;
  items: MenuAccionItem[];
  direccion?: 'down' | 'up';
  alinear?: 'left' | 'right';
  className?: string;
  variant?: 'ghost' | 'outline' | 'primary';
  size?: 'sm' | 'md';
  disabled?: boolean;
}

export function MenuAcciones({
  label,
  icon,
  badge,
  items,
  direccion = 'down',
  alinear = 'left',
  className = '',
  variant = 'ghost',
  size = 'sm',
  disabled = false,
}: Props) {
  const [abierto, setAbierto] = useState(false);
  const [pos, setPos] = useState<{ top?: number; bottom?: number; left: number }>({ left: 8, top: 0 });
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const recalcular = useCallback(() => {
    const btn = btnRef.current;
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    const menuW = 235;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = alinear === 'right' ? r.right - menuW : r.left;
    left = Math.max(8, Math.min(left, vw - menuW - 8));

    if (direccion === 'up') {
      setPos({ left, bottom: Math.max(8, vh - r.top + 6) });
    } else {
      setPos({ left, top: Math.min(vh - 80, r.bottom + 6) });
    }
  }, [alinear, direccion]);

  useLayoutEffect(() => {
    if (!abierto) return;
    recalcular();
  }, [abierto, recalcular]);

  useEffect(() => {
    if (!abierto) return;
    const onDoc = (e: PointerEvent) => {
      const target = e.target as Node;
      if (btnRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setAbierto(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAbierto(false);
    };
    const onResize = () => recalcular();
    document.addEventListener('pointerdown', onDoc);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onResize, true);
    return () => {
      document.removeEventListener('pointerdown', onDoc);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onResize, true);
    };
  }, [abierto, recalcular]);

  const visibles = items.filter(Boolean);
  if (!visibles.length) return null;

  const btnCls = `btn ${size === 'sm' ? 'btn-sm' : ''} ${variant === 'primary' ? 'btn-primary' : variant === 'outline' ? 'btn-outline' : 'btn-ghost'} ${className}`.trim();

  return (
    <div className="gt-menu-wrap">
      <button
        ref={btnRef}
        type="button"
        className={btnCls}
        disabled={disabled}
        aria-expanded={abierto}
        onClick={(e) => {
          e.stopPropagation();
          setAbierto((v) => !v);
        }}
      >
        {icon && <span>{icon}</span>}
        <span>{label}</span>
        {badge != null && badge !== '' && Number(badge) !== 0 && (
          <span className="gt-menu-badge">{badge}</span>
        )}
        <span style={{ fontSize: '.7em', opacity: 0.75 }}>{direccion === 'up' ? '▴' : '▾'}</span>
      </button>

      {abierto && createPortal(
        <div
          ref={menuRef}
          className="gt-menu-pop"
          role="menu"
          style={{
            position: 'fixed',
            left: pos.left,
            ...(pos.top != null ? { top: pos.top } : {}),
            ...(pos.bottom != null ? { bottom: pos.bottom } : {}),
            width: 235,
            zIndex: 9999,
          }}
        >
          {visibles.map((it) => (
            <button
              key={it.id}
              type="button"
              role="menuitem"
              className={`gt-menu-item ${it.danger ? 'danger' : ''}`}
              disabled={it.disabled}
              title={it.title}
              onClick={(e) => {
                e.stopPropagation();
                setAbierto(false);
                it.onClick();
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '.45rem' }}>
                {it.icon && <span>{it.icon}</span>}
                <span>{it.label}</span>
              </span>
              {it.badge != null && it.badge !== '' && (
                <span className="gt-menu-badge">{it.badge}</span>
              )}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </div>
  );
}
