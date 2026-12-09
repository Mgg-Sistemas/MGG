import { describe, expect, it } from 'vitest';
import {
  agruparVehiculos,
  avisoCompatibilidad,
  colorVehiculo,
  etiquetaVehiculo,
  iconoVehiculo,
  motivoNoElegible,
  vehiculoElegible,
  type VehiculoDelivery,
} from './vehiculos';

const baseVehiculo: VehiculoDelivery = {
  id: 'v-1',
  flota: 'delivery',
  tipo_id: 't-1',
  tipo_nombre: 'Moto',
  tipo_icono: '🏍',
  grupo_id: null,
  grupo_nombre: null,
  grupo_color: null,
  placa: 'AB123CD',
  marca: 'Bera',
  modelo: 'SBR',
  capacidad: '40 kg',
  icono: '🏍',
  color: '#ff8a00',
  etiqueta_mapa: 'Moto 1',
  conductor_habitual_email: null,
  estado: 'disponible',
  notas: null,
  origen: 'delivery',
  maquinaria_equipo_id: null,
  activo: true,
  en_viaje: false,
};

describe('delivery · catálogo propio de vehículos', () => {
  it('vehiculoElegible solo permite activos, disponibles y sin pedido en curso', () => {
    expect(vehiculoElegible(baseVehiculo)).toBe(true);
    expect(vehiculoElegible({ ...baseVehiculo, en_viaje: true })).toBe(false);
    expect(vehiculoElegible({ ...baseVehiculo, estado: 'en_ruta' })).toBe(false);
    expect(vehiculoElegible({ ...baseVehiculo, estado: 'taller' })).toBe(false);
    expect(vehiculoElegible({ ...baseVehiculo, activo: false })).toBe(false);
  });

  it('motivoNoElegible devuelve el motivo legible o null si está disponible', () => {
    expect(motivoNoElegible(baseVehiculo)).toBeNull();
    expect(motivoNoElegible({ ...baseVehiculo, en_viaje: true })).toBe('En viaje');
    expect(motivoNoElegible({ ...baseVehiculo, estado: 'taller' })).toBe('En taller');
    expect(motivoNoElegible({ ...baseVehiculo, activo: false })).toBe('Inactivo');
  });

  it('avisoCompatibilidad avisa sin bloquear y tolera acentos/mayúsculas', () => {
    expect(avisoCompatibilidad('Camion', { tipo_nombre: 'Camión' })).toBeNull();
    expect(avisoCompatibilidad(null, { tipo_nombre: 'Moto' })).toBeNull();
    const aviso = avisoCompatibilidad('Moto-carga', { tipo_nombre: 'Moto' });
    expect(aviso).toContain('Moto-carga');
    expect(aviso).toContain('Se puede usar igual');
  });

  it('etiquetaVehiculo, iconoVehiculo y colorVehiculo aplican respaldos', () => {
    expect(etiquetaVehiculo(baseVehiculo)).toBe('Moto 1');
    expect(etiquetaVehiculo({ ...baseVehiculo, etiqueta_mapa: null })).toBe('AB123CD');
    expect(iconoVehiculo({ icono: null, tipo_icono: '🛵' })).toBe('🛵');
    expect(colorVehiculo({ color: null, grupo_color: '#10b981' })).toBe('#10b981');
  });

  it('agruparVehiculos ordena grupos alfabéticamente y deja Sin grupo al final', () => {
    const vSin: VehiculoDelivery = { ...baseVehiculo, id: 'v-2', etiqueta_mapa: 'Moto 2', grupo_nombre: null };
    const vNorte: VehiculoDelivery = { ...baseVehiculo, id: 'v-3', etiqueta_mapa: 'Moto Norte', grupo_nombre: 'Norte', grupo_color: '#38bdf8' };
    const grupos = agruparVehiculos([vSin, vNorte]);
    expect(grupos.map((g) => g.grupo)).toEqual(['Norte', 'Sin grupo']);
  });
});
