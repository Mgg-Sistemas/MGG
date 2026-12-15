import { describe, expect, it } from 'vitest';
import type { Personal } from '@/shared/lib/types';
import {
  ROOT_DIRECTOR_ID,
  construirOrganigramaDesdeNomina,
  eliminarNodoYSubarbol,
  esDescendiente,
  estructuraComparacionDepartamento,
  moverNodoOrden,
  rutaJerarquiaNodo,
  sincronizarOrganigramaConNomina,
} from './organigrama';

const personaBase = (over: Partial<Personal>): Personal => ({
  id: 'p-1',
  empresa: 'GT',
  nombre: 'Ana',
  apellido: 'Pérez',
  sueldo_base: 500,
  activo: true,
  created_at: '2026-01-01T00:00:00Z',
  ...over,
});

describe('organigrama de departamentos', () => {
  it('coloca a Jesús Lozada como Director General en la raíz y agrupa nómina activa por departamento', () => {
    const personal: Personal[] = [
      personaBase({ id: 'p-1', nombre: 'Jesús', apellido: 'Lozada', departamento: 'DIRECCIÓN', cargo: 'DIRECTOR GENERAL' }),
      personaBase({ id: 'p-2', nombre: 'María', apellido: 'Gómez', departamento: 'ADMINISTRACIÓN', cargo: 'GERENTE DE ADMINISTRACIÓN' }),
      personaBase({ id: 'p-3', nombre: 'Luis', apellido: 'Rojas', departamento: 'ADMINISTRACIÓN', cargo: 'ANALISTA CONTABLE' }),
      personaBase({ id: 'p-4', nombre: 'Pedro', apellido: 'Díaz', departamento: 'OPERACIONES', cargo: 'OPERADOR', activo: false }),
    ];

    const org = construirOrganigramaDesdeNomina('GT', personal);
    const raiz = org.nodos.find((n) => n.id === ROOT_DIRECTOR_ID);
    expect(raiz).toBeDefined();
    expect(raiz?.parentId).toBeNull();
    expect(raiz?.tituloCargo).toBe('DIRECTOR GENERAL');
    expect(raiz?.responsable).toContain('JESÚS LOZADA');

    const admin = org.nodos.find((n) => n.departamento === 'ADMINISTRACIÓN');
    expect(admin).toBeDefined();
    expect(admin?.responsable).toBe('MARÍA GÓMEZ');
    expect(admin?.integrantes.map((i) => i.nombre)).toEqual(['LUIS ROJAS']);

    // Inactivo no aparece
    expect(org.nodos.find((n) => n.departamento === 'OPERACIONES')).toBeUndefined();
  });

  it('crea a Jesús Lozada como Director General aunque no figure en la nómina de esa empresa', () => {
    const org = construirOrganigramaDesdeNomina('MTO', [
      personaBase({ id: 'p-10', empresa: 'MTO', nombre: 'Carlos', apellido: 'Ruiz', departamento: 'TALLER', cargo: 'MECÁNICO' }),
    ]);
    const raiz = org.nodos.find((n) => n.parentId === null);
    expect(raiz?.responsable).toBe('JESÚS LOZADA');
    expect(raiz?.tituloCargo).toBe('DIRECTOR GENERAL');
  });

  it('sincroniza nuevos colaboradores sin perder ediciones previas', () => {
    const inicial = construirOrganigramaDesdeNomina('GT', [
      personaBase({ id: 'p-1', nombre: 'María', apellido: 'Gómez', departamento: 'RRHH', cargo: 'JEFE DE RRHH' }),
    ]);
    inicial.nodos[1].nota = 'Nota personalizada';

    const { data, agregados } = sincronizarOrganigramaConNomina(inicial, [
      personaBase({ id: 'p-1', nombre: 'María', apellido: 'Gómez', departamento: 'RRHH', cargo: 'JEFE DE RRHH' }),
      personaBase({ id: 'p-2', nombre: 'Sofía', apellido: 'Mendoza', departamento: 'RRHH', cargo: 'ASISTENTE' }),
      personaBase({ id: 'p-3', nombre: 'Jorge', apellido: 'Silva', departamento: 'SISTEMAS', cargo: 'SOPORTE' }),
    ]);

    expect(agregados).toBe(2);
    const rrhh = data.nodos.find((n) => n.departamento === 'RRHH');
    expect(rrhh?.nota).toBe('Nota personalizada');
    expect(rrhh?.integrantes.some((i) => i.nombre === 'SOFÍA MENDOZA')).toBe(true);
    expect(data.nodos.some((n) => n.departamento === 'SISTEMAS')).toBe(true);
  });

  it('detecta descendientes, reordena hermanos y elimina subárboles', () => {
    const org = construirOrganigramaDesdeNomina('GT', [
      personaBase({ id: 'p-1', nombre: 'A', apellido: 'Uno', departamento: 'ALMACÉN' }),
      personaBase({ id: 'p-2', nombre: 'B', apellido: 'Dos', departamento: 'COMPRAS' }),
    ]);
    const almacen = org.nodos.find((n) => n.departamento === 'ALMACÉN')!;
    const compras = org.nodos.find((n) => n.departamento === 'COMPRAS')!;

    expect(esDescendiente(org.nodos, almacen.id, ROOT_DIRECTOR_ID)).toBe(true);
    expect(esDescendiente(org.nodos, ROOT_DIRECTOR_ID, almacen.id)).toBe(false);

    const movidos = moverNodoOrden(org.nodos, compras.id, -1);
    const comprasMov = movidos.find((n) => n.id === compras.id)!;
    const almacenMov = movidos.find((n) => n.id === almacen.id)!;
    expect(comprasMov.orden).toBeLessThan(almacenMov.orden);

    const trasBorrar = eliminarNodoYSubarbol(movidos, compras.id);
    expect(trasBorrar.some((n) => n.id === compras.id)).toBe(false);
  });

  it('calcula la ruta de jerarquía (ancestros + descendientes) y la comparación de departamentos', () => {
    const org = construirOrganigramaDesdeNomina('GT', [
      personaBase({ id: 'p-1', nombre: 'Jesús', apellido: 'Lozada', departamento: 'DIRECCIÓN', cargo: 'DIRECTOR GENERAL' }),
      personaBase({ id: 'p-2', nombre: 'María', apellido: 'Gómez', departamento: 'ADMINISTRACIÓN', cargo: 'GERENTE DE ADMINISTRACIÓN' }),
      personaBase({ id: 'p-3', nombre: 'Luis', apellido: 'Rojas', departamento: 'ADMINISTRACIÓN', cargo: 'ANALISTA CONTABLE' }),
      personaBase({ id: 'p-4', nombre: 'Pedro', apellido: 'Díaz', departamento: 'OPERACIONES', cargo: 'JEFE DE OPERACIONES' }),
    ]);

    const admin = org.nodos.find((n) => n.departamento === 'ADMINISTRACIÓN')!;
    const ops = org.nodos.find((n) => n.departamento === 'OPERACIONES')!;

    // Agregar una sub-área bajo ADMINISTRACIÓN
    const subArea = {
      id: 'sub-contabilidad',
      parentId: admin.id,
      nivel: 'subarea' as const,
      departamento: 'CONTABILIDAD',
      tituloCargo: 'COORDINADOR CONTABLE',
      responsable: 'CARLA LÓPEZ',
      responsablePersonalId: 'p-5',
      color: 'blue' as const,
      orden: 0,
      integrantes: [{ id: 'i-6', personalId: 'p-6', nombre: 'JOSÉ PÉREZ', cargo: 'ASISTENTE CONTABLE' }],
      nota: null,
    };
    const nodos = [...org.nodos, subArea];

    const rutaAdmin = rutaJerarquiaNodo(nodos, admin.id);
    expect(rutaAdmin.activo).toBe(true);
    expect(rutaAdmin.breadcrumb.map((n) => n.id)).toEqual([ROOT_DIRECTOR_ID, admin.id]);
    expect(rutaAdmin.cadenaIds.has(ROOT_DIRECTOR_ID)).toBe(true);
    expect(rutaAdmin.cadenaIds.has(admin.id)).toBe(true);
    expect(rutaAdmin.cadenaIds.has(subArea.id)).toBe(true);
    expect(rutaAdmin.cadenaIds.has(ops.id)).toBe(false);

    const compAdmin = estructuraComparacionDepartamento(nodos, admin.id)!;
    const compOps = estructuraComparacionDepartamento(nodos, ops.id)!;
    expect(compAdmin.totalNodos).toBe(2);
    expect(compAdmin.nivelesProfundidad).toBe(2);
    expect(compAdmin.totalColaboradores).toBe(4);
    expect(compAdmin.subareas.map((s) => s.nodo.departamento)).toEqual(['CONTABILIDAD']);
    expect(compOps.totalNodos).toBe(1);
    expect(compOps.totalColaboradores).toBe(1);
  });
});
