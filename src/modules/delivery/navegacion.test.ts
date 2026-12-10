import { describe, expect, it } from 'vitest';
import { interpretarComando, maniobraSuperada } from './navegacion';
import type { PasoNavegacion } from './deliveryRutas';
const giro: PasoNavegacion = { instruccion:'Derecha', icono:'→', calle:'', distanciaM:100, duracionS:20, punto:{lat:8.28,lng:-62.74}, tipo:'turn', salida:{lat:8.28,lng:-62.738} };
const siguiente: PasoNavegacion = {...giro,punto:{lat:8.28,lng:-62.738},tipo:'arrive'};
describe('Comandos de navegación',()=>{
  it('reconoce únicamente órdenes puntuales, tolerando acentos y puntuación',()=>{
    expect(interpretarComando('¡Ubícame!')).toBe('ubicame');
    expect(interpretarComando('ubicame')).toBe('ubicame');
    expect(interpretarComando('Actualiza')).toBeNull();
    expect(interpretarComando('No me ubiques')).toBeNull();
    expect(interpretarComando('Recalcular')).toBe('recalcula');
    expect(interpretarComando('Maps')).toBe('maps');
    expect(interpretarComando('Abre Google Maps')).toBe('maps');
    expect(interpretarComando('No abras Maps')).toBeNull();
    expect(interpretarComando('Recalcula')).toBe('recalcula');
    expect(interpretarComando('Repite la instrucción.')).toBe('repite');
    expect(interpretarComando('No recalcula')).toBeNull();
    expect(interpretarComando('El conductor dice actualiza pero no quiero')).toBeNull();
    expect(interpretarComando('')).toBeNull();
  });
  it('acercarse al cruce no confirma el giro',()=>{
    expect(maniobraSuperada(giro,siguiente,{lat:8.2797,lng:-62.74},{lat:8.2799,lng:-62.74},8)).toBe(false);
  });
  it('confirma al pasar el punto y avanzar por la salida',()=>{
    expect(maniobraSuperada(giro,siguiente,{lat:8.27995,lng:-62.74},{lat:8.28,lng:-62.7398},8)).toBe(true);
  });
  it('no confirma seguir recto en vez de girar ni con GPS impreciso',()=>{
    expect(maniobraSuperada(giro,siguiente,{lat:8.27995,lng:-62.74},{lat:8.2802,lng:-62.74},8)).toBe(false);
    expect(maniobraSuperada(giro,siguiente,{lat:8.27995,lng:-62.74},{lat:8.28,lng:-62.7398},120)).toBe(false);
  });
  it('no inventa progreso sin una posición anterior ni salida siguiente',()=>{
    expect(maniobraSuperada(giro,siguiente,null,{lat:8.28,lng:-62.7398})).toBe(false);
    expect(maniobraSuperada(giro,undefined,{lat:8.27995,lng:-62.74},{lat:8.28,lng:-62.7398})).toBe(false);
  });
});
