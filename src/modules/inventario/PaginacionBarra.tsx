interface PaginacionBarraProps {
  pagina: number;
  totalPaginas: number;
  totalItems: number;
  desde: number;
  hasta: number;
  onCambiarPagina: (pagina: number) => void;
  compacto?: boolean;
}

export function PaginacionBarra({
  pagina,
  totalPaginas,
  totalItems,
  desde,
  hasta,
  onCambiarPagina,
  compacto = false,
}: PaginacionBarraProps) {
  if (totalItems === 0 || totalPaginas <= 1) return null;

  return (
    <nav
      aria-label="Paginación de productos"
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '.5rem',
        marginTop: '.65rem',
        padding: compacto ? '.45rem .55rem' : '.55rem .75rem',
        borderRadius: 10,
        background: 'var(--bg-2, rgba(255,255,255,0.03))',
        border: '1px solid var(--border)',
      }}
    >
      <span className="muted mono" style={{ fontSize: compacto ? '.76rem' : '.8rem' }}>
        Mostrando <strong>{desde}–{hasta}</strong> de <strong>{totalItems}</strong>
      </span>
      <div style={{ display: 'flex', alignItems: 'center', gap: '.4rem' }}>
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          disabled={pagina <= 1}
          onClick={() => onCambiarPagina(pagina - 1)}
        >
          ← Anterior
        </button>
        <span className="mono" style={{ fontSize: compacto ? '.76rem' : '.82rem', fontWeight: 700, padding: '0 .3rem' }}>
          {pagina} / {totalPaginas}
        </span>
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          disabled={pagina >= totalPaginas}
          onClick={() => onCambiarPagina(pagina + 1)}
        >
          Siguiente →
        </button>
      </div>
    </nav>
  );
}
