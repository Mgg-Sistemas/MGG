import { describe, expect, it } from 'vitest';
import {
  agruparFilasDinamicas,
  exportarFilasDinamicasCsv,
  filtrarFilasDinamicas,
  type ColumnaDinamica,
  type FilaDinamica,
} from './reporteDinamicoGenerico';

const cols: ColumnaDinamica[] = [
  { key: 'fecha', label: 'Fecha' },
  { key: 'nombre', label: 'Nombre' },
  { key: 'estado', label: 'Estado' },
];

const filas: FilaDinamica[] = [
  {
    id: '1',
    fechaDia: '2026-12-15',
    grupo: 'Juan',
    valores: { fecha: '15/12/2026', nombre: 'Viaje A', estado: 'finalizado' },
    filtros: { conductor: 'Juan', estado: 'finalizado' },
  },
  {
    id: '2',
    fechaDia: '2026-12-17',
    grupo: 'Pedro',
    valores: { fecha: '17/12/2026', nombre: 'Viaje B', estado: 'en_ruta' },
    filtros: { conductor: 'Pedro', estado: 'en_ruta' },
  },
];

describe('reporteDinamicoGenerico', () => {
  it('filtra por rango de fechas, multiselect y búsqueda libre', () => {
    const res = filtrarFilasDinamicas(filas, {
      desde: '2026-12-16',
      hasta: '2026-12-18',
      seleccion: { estado: ['en_ruta'] },
      texto: 'viaje b',
    });
    expect(res).toHaveLength(1);
    expect(res[0].id).toBe('2');
  });

  it('agrupa y exporta CSV solo con las columnas seleccionadas', () => {
    const grupos = agruparFilasDinamicas(filas);
    expect(grupos.map((g) => g.grupo)).toEqual(['Juan', 'Pedro']);

    const csv = exportarFilasDinamicasCsv(filas, [cols[0], cols[1]]);
    expect(csv).toContain('Fecha;Nombre');
    expect(csv).not.toContain('Estado');
    expect(csv).toContain('15/12/2026;Viaje A');
  });
});
