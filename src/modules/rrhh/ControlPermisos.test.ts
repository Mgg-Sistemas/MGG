import { expect, it } from 'vitest';
import type { RrhhEvento } from '@/shared/lib/types';
import { leerDuracionPermiso, resumirPermisos } from './ControlPermisos';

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
  expect(resumirPermisos(eventos, '2026').get('p')).toEqual({ dias: 6, sinGoce: 3, sinClasificar: 2 });
});
