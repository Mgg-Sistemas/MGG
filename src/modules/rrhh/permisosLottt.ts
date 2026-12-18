export const RESPONSABLES_PERMISO = {
  patrono: 'Patrono',
  ivss: 'IVSS / Seguridad Social',
  mixto: 'Mixto',
} as const;

export type ResponsablePermiso = keyof typeof RESPONSABLES_PERMISO;

interface ReglaPermiso {
  etiqueta: string;
  referencia: string;
  detalle: string;
  remunerado?: boolean;
  responsable?: ResponsablePermiso;
}

const reglasReposo = {
  detalle: 'Verifica el reposo y la cobertura de Seguridad Social. El patrono cubre la diferencia con la prestación y, si la falta de afiliación le es imputable, paga la totalidad.',
  remunerado: true,
};
const suspension = 'Revisa las condiciones del caso y los beneficios del convenio colectivo antes de clasificar el goce.';

export const TIPOS_PERMISO_LOTTT = {
  reposo_comun: { etiqueta: 'Reposo común o accidente no laboral', referencia: 'LOTTT, arts. 72 b y 73', ...reglasReposo },
  reposo_ocupacional: { etiqueta: 'Enfermedad ocupacional o accidente de trabajo', referencia: 'LOTTT, arts. 72 a y 73', ...reglasReposo },
  maternidad: { etiqueta: 'Descanso prenatal y postnatal', referencia: 'LOTTT, arts. 336–338',
    detalle: 'Seis semanas prenatales y veinte postnatales. Revisa el dictamen médico, la fecha real del parto y el prenatal acumulable.', remunerado: true },
  paternidad: { etiqueta: 'Licencia de paternidad', referencia: 'LOTTT, art. 339 · Ley de Familias, art. 11',
    detalle: 'Catorce días continuos en el supuesto ordinario. Revisa los casos de parto múltiple, complicaciones, fallecimiento de la madre o adopción.',
    remunerado: true, responsable: 'ivss' },
  adopcion: { etiqueta: 'Descanso maternal por adopción', referencia: 'LOTTT, art. 340',
    detalle: 'Veintiséis semanas desde la colocación familiar de un niño o niña menor de tres años.', remunerado: true },
  control_prenatal: { etiqueta: 'Consulta prenatal', referencia: 'Reglamento parcial de la LOPCYMAT, art. 15 · Ley de Parto Humanizado, art. 10',
    detalle: 'Un día o dos medios días por mes para la consulta prenatal. Revisa la constancia de asistencia.', remunerado: true, responsable: 'patrono' },
  control_pediatrico: { etiqueta: 'Control pediátrico del primer año', referencia: 'Reglamento parcial de la LOPCYMAT, art. 15',
    detalle: 'Un día por mes durante el primer año de vida para la madre o el padre incorporado al trabajo, con constancia de la consulta.', remunerado: true, responsable: 'patrono' },
  salud_laboral: { etiqueta: 'Atención en el Servicio de Seguridad y Salud en el Trabajo', referencia: 'Reglamento parcial de la LOPCYMAT, art. 26',
    detalle: 'Registra el tiempo empleado en el servicio de salud laboral durante la jornada.', remunerado: true, responsable: 'patrono' },
  consulta_medica: { etiqueta: 'Consulta médica o asistencia al IVSS sin reposo', referencia: 'Revisión de RRHH',
    detalle: 'Verifica la constancia y el convenio aplicable para determinar el goce. Distingue la consulta general del servicio de salud laboral.' },
  delegado: { etiqueta: 'Funciones de delegado de prevención', referencia: 'LOPCYMAT, art. 44 · Reglamento parcial, art. 54',
    detalle: 'Registra el tiempo dedicado a las funciones o formación en seguridad y salud laboral.', remunerado: true, responsable: 'patrono' },
  cuidado_familiar: { etiqueta: 'Cuidado de familiar', referencia: 'LOTTT, arts. 72 g y 73',
    detalle: 'Cuidado de cónyuge, ascendiente o descendiente de primer grado por necesidad y por el tiempo acordado. ' + suspension },
  estudios: { etiqueta: 'Licencia por estudios', referencia: 'LOTTT, arts. 72 h y 73',
    detalle: 'Licencia concedida por el patrono. ' + suspension },
  personal: { etiqueta: 'Licencia por asuntos personales', referencia: 'LOTTT, arts. 72 h y 73',
    detalle: 'Registra el acuerdo aplicable. ' + suspension },
  duelo: { etiqueta: 'Fallecimiento de un familiar', referencia: 'Convenio colectivo o normativa aplicable',
    detalle: 'Revisa el parentesco, la duración y la remuneración previstas en el convenio o acuerdo aplicable.' },
  matrimonio: { etiqueta: 'Matrimonio', referencia: 'Convenio colectivo o normativa aplicable',
    detalle: 'Revisa la duración y la remuneración previstas en el convenio o acuerdo aplicable.' },
  servicio_civil_militar: { etiqueta: 'Servicio civil o militar', referencia: 'LOTTT, arts. 72 d y 73', detalle: suspension },
  conflicto_colectivo: { etiqueta: 'Conflicto colectivo declarado', referencia: 'LOTTT, arts. 72 e y 73', detalle: suspension },
  privacion_libertad: { etiqueta: 'Privación de libertad en proceso penal', referencia: 'LOTTT, arts. 72 f y 73',
    detalle: 'Este supuesto procede siempre que el proceso no resulte en sentencia condenatoria. ' + suspension },
  fuerza_mayor: { etiqueta: 'Caso fortuito o fuerza mayor', referencia: 'LOTTT, arts. 72 i y 73',
    detalle: 'Suspensión temporal de labores con solicitud de autorización a la Inspectoría dentro de 48 horas y por un máximo de 60 días.' },
  otro: { etiqueta: 'Otro permiso', referencia: 'Revisión de RRHH', detalle: 'Registra el motivo y el fundamento aplicable.' },
} satisfies Record<string, ReglaPermiso>;

export type TipoPermisoLottt = keyof typeof TIPOS_PERMISO_LOTTT;

export function reglaPermiso(tipo?: TipoPermisoLottt | ''): ReglaPermiso | undefined {
  return tipo && Object.prototype.hasOwnProperty.call(TIPOS_PERMISO_LOTTT, tipo) ? TIPOS_PERMISO_LOTTT[tipo] : undefined;
}
