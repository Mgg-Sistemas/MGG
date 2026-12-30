import { useState } from 'react';

interface Props {
  columnas: readonly { clave: string; etiqueta: string }[];
  seleccionadas: readonly string[];
  alternar: (clave: string) => void;
}

function normalizar(texto: string) {
  return texto.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
}

export function SelectorColumnasRrhh({ columnas, seleccionadas, alternar }: Props) {
  const [busqueda, setBusqueda] = useState('');
  const terminos = normalizar(busqueda).split(/\s+/).filter(Boolean);
  const visibles = columnas.filter(({ etiqueta }) => terminos.every(termino => normalizar(etiqueta).includes(termino)));
  const marcadas = new Set(seleccionadas);

  return (
    <div role="group" aria-label="Seleccionar columnas del reporte" style={{ display: 'grid', gap: '.4rem' }}>
      <input
        type="search"
        className="input"
        aria-label="Buscar columnas"
        placeholder="Buscar columnas…"
        value={busqueda}
        onChange={event => setBusqueda(event.target.value)}
      />
      {visibles.length === 0 ? (
        <p className="muted" role="status" style={{ padding: '.4rem .65rem', margin: 0 }}>No se encontraron columnas.</p>
      ) : (
        <ul style={{ maxHeight: '12rem', overflowY: 'auto', listStyle: 'none', margin: 0, padding: 0, border: '1px solid var(--border)', borderRadius: '6px' }}>
          {visibles.map(({ clave, etiqueta }) => (
            <li key={clave} style={{ borderBottom: '1px solid var(--border)' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '.55rem', minHeight: '2rem', padding: '.25rem .65rem', cursor: 'pointer' }}>
                <input type="checkbox" checked={marcadas.has(clave)} onChange={() => alternar(clave)} />
                <span>{etiqueta}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
