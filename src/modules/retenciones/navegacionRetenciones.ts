/** Conserva la navegación de Retenciones en la pestaña actual. */
export function leerNavegacionRetenciones(actor: string, campo: 'vista' | 'plantilla'): string | null {
  try {
    return sessionStorage.getItem(['retenciones', actor, campo].join('.'));
  } catch {
    return null;
  }
}

export function guardarNavegacionRetenciones(actor: string, campo: 'vista' | 'plantilla', valor: string): void {
  try {
    sessionStorage.setItem(['retenciones', actor, campo].join('.'), valor);
  } catch {
    // La navegación sigue disponible si el navegador bloquea el almacenamiento.
  }
}
