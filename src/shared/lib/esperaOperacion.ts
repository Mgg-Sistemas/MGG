/** Estado visible durante la preparación de archivos, incluida la lectura previa a generar un PDF. */
export async function conEsperaOperacion<T>(mensaje: string, accion: () => Promise<T>): Promise<T> {
  const fondo = document.createElement('div');
  fondo.style.cssText = 'position:fixed;inset:0;z-index:2147483646;background:#0008;display:flex;align-items:center;justify-content:center;padding:1rem;';
  const aviso = document.createElement('div');
  aviso.setAttribute('role', 'status');
  aviso.setAttribute('aria-live', 'polite');
  aviso.style.cssText = 'background:#20252d;color:#fff;padding:1.5rem;border-radius:12px;max-width:90vw;text-align:center;font:600 1rem system-ui;';
  aviso.textContent = mensaje;
  const progreso = document.createElement('progress');
  progreso.setAttribute('aria-label', mensaje);
  progreso.style.cssText = 'display:block;width:100%;margin-top:1rem;';
  aviso.appendChild(progreso);
  fondo.appendChild(aviso);
  document.body.appendChild(fondo);
  try {
    // Dar al navegador oportunidad de pintar el indicador antes del trabajo de generación.
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    return await accion();
  } finally {
    fondo.remove();
  }
}
