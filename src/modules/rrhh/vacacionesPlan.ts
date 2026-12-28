const MS_DIA = 86_400_000;

function fechaUtc(iso: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const fecha = new Date(iso + 'T00:00:00Z');
  return Number.isFinite(fecha.getTime()) && fecha.toISOString().slice(0, 10) === iso ? fecha : null;
}

function moverMeses(fecha: Date, meses: number): string {
  const inicio = new Date(fecha);
  inicio.setUTCDate(1);
  inicio.setUTCMonth(inicio.getUTCMonth() + meses);
  const fin = new Date(inicio);
  fin.setUTCMonth(fin.getUTCMonth() + 1, 0);
  inicio.setUTCDate(Math.min(fecha.getUTCDate(), fin.getUTCDate()));
  return inicio.toISOString().slice(0, 10);
}

export function periodoVacacional(ingreso: string | null | undefined, desde: string) {
  const alta = fechaUtc(ingreso ?? '');
  const inicio = fechaUtc(desde);
  if (!alta || !inicio) return null;
  const diferencia = inicio.getUTCFullYear() - alta.getUTCFullYear();
  const cumplidos = diferencia - Number(desde < moverMeses(alta, diferencia * 12));
  const periodo = Math.max(1, cumplidos);
  const aniversario = moverMeses(alta, periodo * 12);
  return {
    aniversario,
    siguiente: moverMeses(alta, (periodo + 1) * 12),
    limite: moverMeses(new Date(aniversario + 'T00:00:00Z'), 3),
    diasHabiles: Math.min(30, 14 + periodo),
  };
}

export function validarSolicitudVacacional(input: {
  ingreso?: string | null;
  desde: string;
  hasta: string;
  dias: number;
  comprometidos: number;
  excepcion: string;
}): string | null {
  const { ingreso, desde, hasta, dias, comprometidos, excepcion } = input;
  const inicio = fechaUtc(desde);
  const fin = fechaUtc(hasta);
  if (!inicio || !fin || desde > hasta) return 'Indica un rango de fechas válido.';
  const periodo = periodoVacacional(ingreso, desde);
  if (!periodo) return 'Carga la fecha de ingreso del trabajador en Personal.';
  if (!Number.isInteger(dias) || dias < 1 || dias > (fin.getTime() - inicio.getTime()) / MS_DIA + 1) {
    return 'Indica los días hábiles según la jornada, descansos y feriados del trabajador.';
  }
  if (dias > periodo.diasHabiles - comprometidos) return 'Los días superan el saldo del período vacacional.';
  if ((desde < periodo.aniversario || desde > periodo.limite) && !excepcion.trim()) {
    return 'La fecha está fuera del período ordinario. Documenta la excepción legal aplicable para revisión de RRHH.';
  }
  return null;
}

export function finMesVacacional(desde: string): string | undefined {
  const inicio = fechaUtc(desde);
  if (!inicio) return undefined;
  const siguiente = fechaUtc(moverMeses(inicio, 1));
  return siguiente ? new Date(siguiente.getTime() - MS_DIA).toISOString().slice(0, 10) : undefined;
}
