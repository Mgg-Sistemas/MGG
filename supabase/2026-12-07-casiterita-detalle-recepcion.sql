-- MGG · Inventario Detallado de Casiterita (Los Pinos)
-- Agrega número de recepción (#72, #74, #75, #76, #77, #78...), orden de ítem del Drive
-- y fecha de análisis para permitir vista agrupada por N° de recepción igual al Drive.

ALTER TABLE public.casiterita_detalle
  ADD COLUMN IF NOT EXISTS recepcion text,
  ADD COLUMN IF NOT EXISTS item_orden integer,
  ADD COLUMN IF NOT EXISTS fecha_analisis date;

CREATE INDEX IF NOT EXISTS casiterita_detalle_recepcion_idx
  ON public.casiterita_detalle (recepcion);

-- Backfill suave desde la nota en filas históricas que todavía no tengan `recepcion`
UPDATE public.casiterita_detalle
SET recepcion = '#' || (regexp_match(nota, 'recepci[oó]n\s*#?(\d+)', 'i'))[1]
WHERE recepcion IS NULL
  AND nota ~* 'recepci[oó]n\s*#?\d+';
