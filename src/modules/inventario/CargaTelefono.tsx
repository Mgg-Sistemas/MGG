import '../pedidos/compras-listas.css';

interface CargaTelefonoProps {
  acciones?: number;
  primeraAncha?: boolean;
  etiqueta?: string;
}

/** Mantiene la estructura visible mientras todavía no hay datos para mostrar. */
export function CargaTelefono({ acciones, primeraAncha = false, etiqueta }: CargaTelefonoProps) {
  if (acciones != null) {
    return (
      <div className="surt-acciones" aria-hidden="true">
        {Array.from({ length: acciones }, (_, i) => (
          <div key={i} className="compras-skel-card"
            style={{ minHeight: 110, justifyContent: 'center', alignItems: 'center', gridColumn: i === 0 && primeraAncha ? '1 / -1' : undefined }}>
            <div className="compras-skel" style={{ width: 27, height: 27 }} />
            <div className="compras-skel" style={{ width: '55%', height: 15 }} />
            <div className="compras-skel" style={{ width: '72%', height: 11 }} />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div role="status" aria-label={etiqueta}>
      <div className="compras-skel-board" aria-hidden="true"
        style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 270px), 1fr))' }}>
        {[0, 1].map((col) => (
          <div key={col} className="compras-skel-col">
            <div className="compras-skel" style={{ width: '58%', height: 18 }} />
            {[0, 1].map((fila) => (
              <div key={fila} className="compras-skel-card">
                <div className="compras-skel" style={{ width: '44%', height: 13 }} />
                <div className="compras-skel" style={{ width: '86%', height: 16 }} />
                <div className="compras-skel" style={{ width: '62%', height: 11 }} />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
