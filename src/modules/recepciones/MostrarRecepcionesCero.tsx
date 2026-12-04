export function filtrarRecepcionesPorPeso<T extends { peso_kg: number }>(filas: T[], mostrarCeros: boolean): T[] {
  return mostrarCeros ? filas : filas.filter((fila) => Number(fila.peso_kg) !== 0);
}

export function MostrarRecepcionesCero({ marcado, onChange }: { marcado: boolean; onChange: (marcado: boolean) => void }) {
  return (
    <label style={{ display: 'inline-flex', alignItems: 'center', gap: '.45rem', cursor: 'pointer' }}>
      <input type="checkbox" checked={marcado} onChange={(e) => onChange(e.currentTarget.checked)} />
      Mostrar recepciones de 0 kg
    </label>
  );
}
