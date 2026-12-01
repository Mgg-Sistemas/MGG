import { describe, it, expect } from 'vitest';
import { empresaPorDefecto, esEmpresaGt, esEmpresaPrincipal } from './empresaActual';
import type { EmpresaReceptora } from './empresasReceptoras.repository';

/** Fábrica mínima: solo los campos que mira empresaPorDefecto / esEmpresaPrincipal. */
function emp(over: Partial<EmpresaReceptora> & { id: string }): EmpresaReceptora {
  return {
    clave: over.clave ?? over.id, nombre: over.id, rif: 'J-0', colorBadge: '#000',
    activo: true, orden: 1, ...over,
  } as EmpresaReceptora;
}

const MGG = emp({
  id: 'empresa-mgg',
  clave: 'mgg',
  nombre: 'Mineral Group Guayana C.A.',
  rif: 'J-50221930-7',
});

const GT_SEC = emp({
  id: 'empresa-golden-touch',
  clave: 'golden_touch',
  nombre: 'Golden Touch 1127 C.A.',
  rif: 'J-50129993-5',
});

describe('esEmpresaPrincipal · detecta a MGG por ID, clave o RIF', () => {
  it('MGG real (id=empresa-mgg, clave=mgg) es principal', () => {
    expect(esEmpresaPrincipal(MGG)).toBe(true);
    expect(esEmpresaGt(MGG)).toBe(true);
  });

  it('empresas secundarias (GT, MTO) no son la empresa principal en MGG', () => {
    expect(esEmpresaPrincipal(GT_SEC)).toBe(false);
    expect(esEmpresaPrincipal(emp({ id: 'empresa-mto', clave: 'empresa-mgg' }))).toBe(false);
    expect(esEmpresaPrincipal(emp({ id: 'empresa-mto', clave: 'mto' }))).toBe(false);
  });

  it('null/undefined no es principal', () => {
    expect(esEmpresaPrincipal(null)).toBe(false);
    expect(esEmpresaPrincipal(undefined)).toBe(false);
  });
});

describe('empresaPorDefecto', () => {
  it('null si no hay empresas', () => {
    expect(empresaPorDefecto([], 'x')).toBeNull();
  });

  it('respeta la guardada si sigue activa', () => {
    const lista = [MGG, emp({ id: 'b' })];
    expect(empresaPorDefecto(lista, 'b')).toBe('b');
  });

  it('ignora la guardada si ya no existe y cae en MGG (por id)', () => {
    const lista = [emp({ id: 'a' }), MGG];
    expect(empresaPorDefecto(lista, 'zzz')).toBe('empresa-mgg');
  });

  it('ignora la guardada si está inactiva', () => {
    const lista = [emp({ id: 'a' }), emp({ id: 'b', activo: false })];
    expect(empresaPorDefecto(lista, 'b')).toBe('a');
  });

  it('sin guardada ni MGG, toma la primera activa (ya vienen ordenadas)', () => {
    const lista = [emp({ id: 'uno' }), emp({ id: 'dos' })];
    expect(empresaPorDefecto(lista, null)).toBe('uno');
  });

  it('prefiere MGG sobre las secundarias cuando no hay guardada', () => {
    const lista = [GT_SEC, MGG];
    expect(empresaPorDefecto(lista, null)).toBe('empresa-mgg');
  });

  it('si todas están inactivas, igual elige una (no deja al módulo sin empresa)', () => {
    const lista = [emp({ id: 'a', activo: false }), emp({ id: 'b', activo: false })];
    expect(empresaPorDefecto(lista, null)).toBe('a');
  });
});
