import { describe, expect, it } from 'vitest';
import { plantillaAsignaciones, revisarAsignaciones } from './importarAsignaciones';

const encabezado = plantillaAsignaciones().trim().split(';');
const persona = { id: 'p1', cedula: 'V-12345678', nombre: 'ANA', apellido: 'PÉREZ' };
const item = ['A', '001-2026', '19/02/2026', 'V-12.345.678', '', 'Línea telefónica',
  'Digitel', '1', 'UND', '00001234A', '04228880000', 'Digitel', 'Sí', '', '', '', ''];

describe('carga histórica de asignaciones', () => {
  it('detecta la cabecera, conserva los identificadores y agrupa por acta', () => {
    const otro = item.map((campo, i) => i === 9 ? 'SERIAL-2' : i === 10 ? '04228889999' : campo);
    const r = revisarAsignaciones([['Actas'], encabezado, item, otro], 'A', [persona], []);
    expect(r.problemas).toEqual([]);
    expect(r.actas).toHaveLength(1);
    expect(r.actas[0]).toMatchObject({ empresa_clave: 'A', fecha: '2026-02-19', personal_id: 'p1' });
    expect(r.actas[0].items[0]).toMatchObject({ categoria: 'linea', serial: '00001234A', numero_linea: '04228880000', retornable: true });
    expect(r.actas[0].items).toHaveLength(2);
  });

  it('detecta otra empresa, duplicados y destinatarios sin identificar', () => {
    expect(revisarAsignaciones([encabezado, item], 'B', [persona], []).problemas[0]).toMatch(/empresa/);
    expect(revisarAsignaciones([encabezado, item], 'A', [persona], ['001-2026']).problemas[0]).toMatch(/ya existe/);
    expect(revisarAsignaciones([encabezado, item], 'A', [], []).problemas[0]).toMatch(/trabajador/);
    expect(revisarAsignaciones([encabezado, item, item], 'A', [persona], []).problemas[0]).toMatch(/repetido/);
  });
});
