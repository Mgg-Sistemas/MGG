import { describe, expect, it } from 'vitest';
import type { Empresa } from '@/modules/administracion/admin.repository';
import { analizarTextoActaWord, resolverActaWord } from './importarActaWord';

const parrafos = [
  'Puerto Ordaz, 19 de Febrero del 2026',
  'ASIGNACIÓN 001-2026',
  'Quien suscribe, ANA PRUEBA, titular de la cédula de identidad N° V-11.111.111, Gerente de la Empresa ALFA SERVICIOS C.A. Le hace entrega a la Ciudadana: MARÍA PÉREZ, Cédula de Identidad N° V-22.222.222, una (1) línea Digitel POSTPAGO La cual posee las siguientes especificaciones: Serial: 000001AB. Nro: 0422-0000001. Con devolución inmediata.',
];
const empresas = [{ id: 'e', clave: 'ALFA', nombre: 'Alfa Servicios, C.A.', activa: true, rif: null, moneda: null, logoPath: null, orden: 1 }] satisfies Empresa[];
const personal = [{ id: 'p', nombre: 'MARIA', apellido: 'PÉREZ', cedula: 'V-22222222' }];

describe('carga de actas Word de telefonía', () => {
  const borrador = analizarTextoActaWord(parrafos);

  it('usa la empresa del emisor, fecha y cédula, y conserva los identificadores como texto', () => {
    const r = resolverActaWord(borrador, empresas, personal, []);
    expect(r.problemas).toEqual([]);
    expect(r.acta).toMatchObject({ numero: '001-2026', fecha: '2026-02-19', empresa_clave: 'ALFA', personal_id: 'p', entrega_cargo: 'Gerente' });
    expect(r.acta?.items).toEqual([expect.objectContaining({ serial: '000001AB', numero_linea: '0422-0000001', cantidad: 1, retornable: true })]);
  });

  it('evita guardar duplicados aunque el documento siga disponible para revisar', () => {
    const r = resolverActaWord(borrador, empresas, personal, [{ empresa_clave: 'ALFA', numero: '001-2026' }]);
    expect(r.acta).toBeNull();
    expect(r.problemas.join()).toMatch(/ya existe/);
    expect(r.empresa?.clave).toBe('ALFA');
  });

  it('bloquea emisores desconocidos y coincidencias de cédula con otro nombre', () => {
    const r = resolverActaWord(borrador, [], [{ ...personal[0], nombre: 'OTRA' }], []);
    expect(r.problemas.join()).toMatch(/emisora/);
    expect(r.problemas.join()).toMatch(/nombre/);
    expect(r.acta).toBeNull();
  });
});

it('importa un equipo con IMEI aunque el acta no indique número de línea', () => {
  const borrador = analizarTextoActaWord([
    'Puerto Ordaz, 30 de abril de 2026', 'ACTA DE ASIGNACIÓN 001-2026',
    'Empresa: ALFA SERVICIOS C.A.', 'Destinataria: MARÍA PÉREZ', 'C.I.: V-22.222.222',
    'Equipo entregado: Celular Redmi 15C', 'Cantidad: 1', 'IMEI 1: 012345678901234',
  ]);
  const r = resolverActaWord(borrador, empresas, personal, []);
  expect(r.problemas).toEqual([]);
  expect(r.acta?.items[0]).toMatchObject({ categoria: 'equipo', descripcion: 'Celular Redmi 15C',
    cantidad: 1, serial: '012345678901234', numero_linea: '' });
});

it('permite confirmar los datos faltantes en la vista previa', () => {
  const incompleto = analizarTextoActaWord(['30/04/2026', 'ASIGNACIÓN 001-2026']);
  expect(resolverActaWord(incompleto, empresas, personal, []).acta).toBeNull();
  const r = resolverActaWord({ ...incompleto, empresaClave: 'ALFA', personaId: 'p',
    categoria: 'equipo', descripcion: 'Redmi 15C', cantidad: 1 }, empresas, personal, []);
  expect(r.acta).toMatchObject({ personal_id: 'p', empresa_clave: 'ALFA' });
  expect(r.acta?.items[0]).toMatchObject({ categoria: 'equipo', serial: '' });
});

it('registra un destinatario colectivo sin una ficha de trabajador', () => {
  const borrador = analizarTextoActaWord([
    '30/04/2026', 'ASIGNACIÓN 001-2026', 'Empresa: Alfa Servicios C.A.',
    'Asignado a: PERSONAL DE SEGURIDAD', 'Equipo: Redmi 15 C', 'Cantidad: 1',
  ]);
  expect(borrador.destinatarioGrupo).toBe('PERSONAL DE SEGURIDAD');
  const r = resolverActaWord(borrador, empresas, [], []);
  expect(r.problemas).toEqual([]);
  expect(r.acta).toMatchObject({ personal_id: null, destinatario_grupo: 'PERSONAL DE SEGURIDAD' });
  expect(resolverActaWord({ ...borrador, destinatarioGrupo: '  ' }, empresas, [], []).acta).toBeNull();
});
