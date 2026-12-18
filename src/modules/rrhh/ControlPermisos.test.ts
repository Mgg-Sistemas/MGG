import { expect, it } from 'vitest';
import { reglaPermiso } from './permisosLottt';
import { filtrarPeriodoPermisos } from './ReportePermisosModal';
import type { RrhhEvento } from '@/shared/lib/types';
import { detallePermisos, leerDuracionPermiso, resumirPermisos } from './ControlPermisos';

it('distingue días de horas y rechaza duraciones ambiguas', () => {
  expect(leerDuracionPermiso('3 día(s)')).toEqual({ unidad: 'dias', cantidad: 3 });
  expect(leerDuracionPermiso('1,5 horas')).toEqual({ unidad: 'horas', cantidad: 1.5 });
  expect(leerDuracionPermiso('1 día y 4 horas')).toBeNull();
});

it('computa solo permisos por días y distingue los históricos sin clasificación', () => {
  const base: RrhhEvento = { id: 'a', tipo: 'permiso', personal_id: 'p', fecha_desde: '2026-12-15', created_at: '2026-12-15', estado: 'registrada', dias: 2 };
  const eventos: RrhhEvento[] = [
    base,
    { ...base, id: 'b', control_permiso: { unidad: 'horas', cantidad: 4, sinGoce: null } },
    { ...base, id: 'c', control_permiso: { unidad: 'dias', cantidad: 3, sinGoce: true } },
    { ...base, id: 'd', control_permiso: { unidad: 'dias', cantidad: 1, sinGoce: false } },
    { ...base, id: 'e', estado: 'cancelada' },
    { ...base, id: 'f', fecha_desde: '2027-01-01' },
    { ...base, id: 'g', tipo: 'vacacion' },
  ];
  expect(resumirPermisos(eventos, '2026').get('p')).toEqual({ dias: 6, conGoce: 1, sinGoce: 3, sinClasificar: 2 });
});


it('muestra el detalle del trabajador y año con fecha, motivo y goce', () => {
  const base: RrhhEvento = {
    id: 'a', tipo: 'permiso', personal_id: 'p', fecha_desde: '2026-12-15',
    created_at: '2026-12-15', estado: 'registrada', dias: 1, descripcion: 'Consulta médica',
    control_permiso: { unidad: 'dias', cantidad: 1, sinGoce: false },
  };
  const detalle = detallePermisos([
    base,
    { ...base, id: 'b', control_permiso: { unidad: 'dias', cantidad: 1, sinGoce: true } },
    { ...base, id: 'c', control_permiso: null },
    { ...base, id: 'd', personal_id: 'otra' },
    { ...base, id: 'e', fecha_desde: '2025-12-15' },
    { ...base, id: 'f', control_permiso: { unidad: 'horas', cantidad: 3, sinGoce: null } },
  ], '2026', 'p');
  expect(detalle).toHaveLength(3);
  expect(detalle[0]).toMatchObject({ desde: '2026-12-15', dias: 1, motivo: 'Consulta médica', remuneracion: 'Con goce' });
  expect(detalle.map((fila) => fila.remuneracion)).toEqual(['Con goce', 'Sin goce', 'Por clasificar']);
});


it('filtra por fecha de inicio con límites inclusivos al cruzar de año', () => {
  const base: RrhhEvento = { id: 'a', tipo: 'permiso', personal_id: 'p', fecha_desde: '2026-12-31', created_at: '2026-12-20', estado: 'registrada', dias: 1 };
  const registros = [base,
    { ...base, id: 'b', fecha_desde: '2027-01-03' },
    { ...base, id: 'c', fecha_desde: '2026-12-30', fecha_hasta: '2027-01-01' },
    { ...base, id: 'd', fecha_desde: '2027-01-04' },
  ];
  expect(filtrarPeriodoPermisos(registros, '2026-12-31', '2027-01-03').map((e) => e.id)).toEqual(['a', 'b']);
});


it('identifica la licencia remunerada y deja el goce de una licencia personal para revisión', () => {
  expect(reglaPermiso('paternidad')).toMatchObject({ remunerado: true, responsable: 'ivss' });
  expect(reglaPermiso('personal')?.remunerado).toBeUndefined();
  expect(reglaPermiso('consulta_medica')?.remunerado).toBeUndefined();
});


it('filtra permisos por tipo y goce, y excluye horas y cancelaciones', () => {
  const base: RrhhEvento = {
    id: 'a', tipo: 'permiso', personal_id: 'p', fecha_desde: '2026-12-16', created_at: '2026-12-16', estado: 'registrada',
    dias: 1, control_permiso: { unidad: 'dias', cantidad: 1, tipo: 'control_prenatal', sinGoce: false },
  };
  const lista: RrhhEvento[] = [
    base,
    { ...base, id: 'b', personal_id: 'otro', control_permiso: { unidad: 'horas', cantidad: 3, tipo: 'control_prenatal', sinGoce: false } },
    { ...base, id: 'c', personal_id: 'otro', estado: 'cancelada' },
    { ...base, id: 'd', personal_id: 'otro', control_permiso: { unidad: 'dias', cantidad: 1, tipo: 'personal', sinGoce: true } },
    { ...base, id: 'e', control_permiso: null },
  ];
  const desde = '2026-12-01', hasta = '2026-12-31';
  expect(filtrarPeriodoPermisos(lista, desde, hasta, 'control_prenatal', 'con').map((e) => e.id)).toEqual(['a']);
  expect(filtrarPeriodoPermisos(lista, desde, hasta, 'todos', 'sin').map((e) => e.id)).toEqual(['d']);
  expect(filtrarPeriodoPermisos(lista, desde, hasta, 'pendiente', 'pendiente').map((e) => e.id)).toEqual(['e']);
});
