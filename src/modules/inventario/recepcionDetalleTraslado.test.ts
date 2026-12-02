import { describe, expect, it } from 'vitest';
import { lineasRecepcionTraslado, validarConteo } from './recepcionDetalleTraslado';

const items = [
  { producto_id: '1', nombre: 'Caucho', sku: 'C-1', unidad: 'UND', cantidad: 5 },
  { producto_id: '2', nombre: 'Motos', sku: 'M-1', unidad: 'UND', cantidad: 7 },
  { producto_id: '3', nombre: 'Anillos', sku: 'A-1', unidad: 'UND', cantidad: 9 },
];

describe('recepción de traslados', () => {
  it('requiere motivo por faltante y considera válido recibir cero con motivo', () => {
    expect(validarConteo(items[0], '4', ' ')).toBeNull();
    expect(validarConteo(items[0], '0', 'No se recibió')).toEqual({ producto_id: '1', cantidad_recibida: 0, motivo: 'No se recibió' });
    expect(validarConteo(items[0], '5', 'Otro')).toEqual({ producto_id: '1', cantidad_recibida: 5, motivo: null });
  });

  it('rechaza cantidades vacías, negativas, superiores o inválidas', () => {
    for (const texto of ['', '-1', '6', '1e0', '3,77777', '3x']) expect(validarConteo(items[0], texto, 'Faltante')).toBeNull();
  });

  it('genera un solo resumen con todos los materiales y una alerta por faltante', () => {
    const lineas = lineasRecepcionTraslado(items, [
      { cantidad_recibida: 4, motivo: 'NO LLEGÓ COMPLETO' },
      { cantidad_recibida: 7, motivo: null },
      { cantidad_recibida: 9, motivo: null },
    ]);
    expect(lineas.join('\n')).toContain('Caucho · *Recibido: 4 UND* de 5 UND enviados');
    expect(lineas.join('\n')).toContain('⚠️ *Faltante: 1 UND* · Motivo: NO LLEGÓ COMPLETO');
    expect(lineas.join('\n')).toContain('Motos · *Recibido: 7 UND* de 7 UND enviados');
    expect(lineas.join('\n')).toContain('Anillos · *Recibido: 9 UND* de 9 UND enviados');
    expect(lineas.filter((linea) => linea.includes('⚠️'))).toHaveLength(1);
  });
});
