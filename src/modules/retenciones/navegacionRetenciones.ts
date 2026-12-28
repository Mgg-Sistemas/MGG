export const VISTAS_RETENCIONES = ['pendientes', 'hechas', 'libro', 'agrupada', 'periodos', 'reportes', 'auditoria', 'buzon', 'reintegros'] as const;
export type VistaRetenciones = (typeof VISTAS_RETENCIONES)[number];

export interface NavegacionRetenciones {
  vista: VistaRetenciones;
  plantilla: string | null;
}

/** Lee el estado del historial y reconoce enlaces que todavía traen los parámetros anteriores. */
export function leerNavegacionRetenciones(search: string, state: unknown) {
  const params = new URLSearchParams(search);
  const previa = (state as { retenciones?: Partial<NavegacionRetenciones> } | null)?.retenciones;
  const vista = params.get('vista') ?? previa?.vista;
  const plantilla = params.get('plantilla') ?? previa?.plantilla;
  const legado = params.has('vista') || params.has('plantilla');
  params.delete('vista');
  params.delete('plantilla');
  const limpio = params.toString();
  return {
    legado,
    search: limpio ? '?' + limpio : '',
    seleccion: {
      vista: VISTAS_RETENCIONES.find((v) => v === vista) ?? 'agrupada',
      plantilla: typeof plantilla === 'string' && plantilla ? plantilla : null,
    } satisfies NavegacionRetenciones,
  };
}
