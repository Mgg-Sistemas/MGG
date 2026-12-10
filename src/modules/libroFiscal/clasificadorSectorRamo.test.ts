import { describe, expect, it } from 'vitest';
import {
  RAMOS_ORDENANZA,
  filasExcelAClasificador,
  sectorYRamoOrdenanza,
} from './clasificadorSectorRamo';
import { leerTablaPegada } from './clasificaciones.repository';

describe('clasificadorSectorRamo', () => {
  it('mapea cada prefijo de código al Sector y Ramo oficial de la Ordenanza ISAE', () => {
    expect(sectorYRamoOrdenanza('2.1.01')).toEqual({
      clave: '2.1',
      sector: 'SECUNDARIO',
      ramo: 'Industria y/o Manufactura',
    });
    expect(sectorYRamoOrdenanza('2.2.03')).toEqual({
      clave: '2.2',
      sector: 'SECUNDARIO',
      ramo: 'Construcción',
    });
    expect(sectorYRamoOrdenanza('2.3.01')).toEqual({
      clave: '2.3',
      sector: 'SECUNDARIO',
      ramo: 'Construcción y servicios a la industria petrolera, petroquímica y similares',
    });
    expect(sectorYRamoOrdenanza('3.1.10.01')).toEqual({
      clave: '3.1',
      sector: 'TERCIARIO',
      ramo: 'Comercio al Mayor',
    });
    expect(sectorYRamoOrdenanza('3.2.09.01')).toEqual({
      clave: '3.2',
      sector: 'TERCIARIO',
      ramo: 'Comercio al Detal',
    });
    expect(sectorYRamoOrdenanza('3.3.17.2')).toEqual({
      clave: '3.3',
      sector: 'TERCIARIO',
      ramo: 'Servicios Personales y no Personales',
    });
    expect(sectorYRamoOrdenanza('3.4.01')).toEqual({
      clave: '3.4',
      sector: 'ACTIVIDAD NO BIEN ESPECIFICADA',
      ramo: 'Actividades no especificadas',
    });
  });

  it('devuelve null para códigos CIIU o desconocidos sin prefijo de ordenanza', () => {
    expect(sectorYRamoOrdenanza('5110')).toBeNull();
    expect(sectorYRamoOrdenanza('0100-0299')).toBeNull();
    expect(sectorYRamoOrdenanza('9.9.99')).toBeNull();
    expect(RAMOS_ORDENANZA).toHaveLength(7);
  });

  it('convierte una hoja Excel en texto tabular compatible con leerTablaPegada y omite cabecera', () => {
    const matriz: unknown[][] = [
      ['Código', 'Descripción', 'Alícuota (%)', 'Mínimo'],
      ['3.2.09.01', 'Detal de materiales de construcción', 2, 12],
      ['', '', '', ''],
      ['3.3.29', 'Servicios de asesorías técnicas', '2.5', '12'],
    ];

    const tsv = filasExcelAClasificador(matriz);
    const lectura = leerTablaPegada(tsv);
    expect(lectura.errores).toEqual([]);
    expect(lectura.filas).toEqual([
      {
        codigo: '3.2.09.01',
        descripcion: 'Detal de materiales de construcción',
        alicuota: 2,
        minimo: 12,
      },
      {
        codigo: '3.3.29',
        descripcion: 'Servicios de asesorías técnicas',
        alicuota: 2.5,
        minimo: 12,
      },
    ]);
  });
});
