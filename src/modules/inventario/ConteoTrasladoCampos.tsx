import { useState } from 'react';
import { validarConteo, type ConteoTraslado, type MaterialTraslado } from './recepcionDetalleTraslado';

interface Borrador {
  cantidad: string;
  motivo: string;
  confirmado: ConteoTraslado | null;
}

export function ConteoTrasladoCampos({ items, disabled, onChange }: {
  items: readonly MaterialTraslado[]; disabled: boolean; onChange: (conteos: (ConteoTraslado | null)[]) => void;
}) {
  const [filas, setFilas] = useState<Borrador[]>(() => items.map((item) => ({
    cantidad: String(item.cantidad), motivo: '', confirmado: null,
  })));

  function actualizar(indice: number, ajuste: Partial<Borrador>) {
    const siguientes = filas.map((fila, i) => i === indice ? { ...fila, ...ajuste } : fila);
    setFilas(siguientes);
    onChange(siguientes.map((fila) => fila.confirmado));
  }

  const revisados = filas.filter((fila) => fila.confirmado).length;
  return (
    <section aria-label="Confirmación por producto">
      <p role="status"><strong>{revisados} de {items.length} productos confirmados</strong></p>
      {items.map((item, indice) => {
        const fila = filas[indice];
        const faltan = fila.cantidad.trim() !== '' && Number(fila.cantidad.replace(',', '.')) < Number(item.cantidad);
        const valido = validarConteo(item, fila.cantidad, fila.motivo);
        const id = `conteo-traslado-${indice}`;
        return (
          <fieldset key={indice} className="card" style={{ minInlineSize: 0, marginBottom: '.75rem' }} disabled={disabled}>
            <legend><strong>{item.nombre}</strong>{item.sku && ` · ${item.sku}`}</legend>
            <div className="surt-campo">
              <label htmlFor={id}>Cantidad recibida ({item.unidad}) · Enviada: {item.cantidad}</label>
              <input id={id} className="input surt-input" value={fila.cantidad} inputMode="decimal"
                onChange={(e) => actualizar(indice, { cantidad: e.target.value, confirmado: null })} />
            </div>
            {faltan && (
              <div className="surt-campo">
                <label htmlFor={id + '-motivo'}>⚠️ Motivo del faltante</label>
                <textarea id={id + '-motivo'} className="input" maxLength={500} value={fila.motivo}
                  placeholder="Ej.: NO LLEGÓ COMPLETO"
                  onChange={(e) => actualizar(indice, { motivo: e.target.value, confirmado: null })} />
              </div>
            )}
            <button type="button" className={`btn btn-primary btn-grande${fila.confirmado ? ' surt-conteo-confirmado' : ''}`} disabled={!valido || Boolean(fila.confirmado)}
              onClick={() => actualizar(indice, { confirmado: valido })}>
              {fila.confirmado ? '✓ Confirmado' : 'Confirmar producto'}
            </button>
          </fieldset>
        );
      })}
    </section>
  );
}
