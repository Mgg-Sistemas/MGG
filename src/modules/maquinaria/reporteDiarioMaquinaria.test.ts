import { describe, expect, it } from 'vitest';
import {
  actividadesDeJornada,
  armarReporteDiarioMaquinaria,
  resumirDocumentosJornada,
  type DatosJornadaMaquinaria,
  type DocumentoJornada,
} from './reporteDiarioMaquinaria';
import type { MantenimientoMaquinaria } from './maquinariaMant.repository';
import type { OrdenServicio } from './flota.repository';
import { nombreVisible } from '@/shared/lib/directorioUsuarios';

const vacio = (): DatosJornadaMaquinaria => ({
  equipos: [
    {
      id: 'eq-1',
      equipo: 'Equipo de prueba',
      placa: 'PRUEBA',
      propietario: 'Propietario de prueba',
      created_at: '2026-01-01T10:00:00Z',
      created_by: 'usuario-prueba',
    },
  ],
  mantenimientos: [],
  ordenes: [],
  estados: [],
  lavados: [],
  lecturas: [],
  documentos: [],
});

const mantenimiento = (extra: Partial<MantenimientoMaquinaria> = {}): MantenimientoMaquinaria => ({
  id: 'mant-1',
  equipo_id: 'eq-1',
  created_at: '2026-12-05T03:30:00Z',
  fecha: '2026-12-04',
  tipo: 'cambio_aceite',
  tipos: ['cambio_aceite'],
  pieza: null,
  horometro: 100,
  kilometraje: null,
  alerta_km: null,
  aceite_lts: 10,
  refrigerante_lts: null,
  gasoil_lts: null,
  trabajo: 'Cambio de aceite de prueba',
  consumibles: null,
  mecanico: 'Mecánico de prueba',
  ubicacion: null,
  observacion: null,
  actor_name: 'Operador de prueba',
  created_by: 'usuario-prueba',
  ...extra,
});

describe('reporte de la actividad diaria de Maquinaria', () => {
  it('resume documentos únicos y distingue la carga inicial de una actualización real, con corte de Caracas', () => {
    const documento = (id: string, created_at: string, updated_at = created_at, equipo_id = 'eq-1'): DocumentoJornada => ({
      id,
      equipo_id,
      created_at,
      updated_at,
    });
    const nuevo = documento('nuevo', '2026-12-05T03:30:00Z');
    const documentos = [
      nuevo,
      nuevo,
      documento('editado', '2026-11-01T10:00:00Z', '2026-12-04T14:00:00Z', 'eq-2'),
      documento('ambos', '2026-12-04T12:00:00Z', '2026-12-04T13:00:00Z'),
      documento('mañana', '2026-12-05T04:00:00Z'),
      documento('ayer', '2026-12-04T03:59:59Z'),
    ];
    expect(resumirDocumentosJornada(documentos, '2026-12-04')).toEqual({
      cargados: 2,
      editados: 2,
      equipoIds: ['eq-1', 'eq-2'],
    });
    expect(resumirDocumentosJornada(documentos, '2026-12-04', 'eq-2')).toEqual({
      cargados: 0,
      editados: 1,
      equipoIds: ['eq-2'],
    });
  });

  it('presenta solo un resumen documental y lo incluye en totales y filtros, sin fichas individuales', () => {
    const datos = vacio();
    datos.documentos = [{ id: 'documento-privado', equipo_id: 'eq-1', created_at: '2026-11-01T10:00:00Z', updated_at: '2026-12-04T14:00:00Z' }];
    const r = armarReporteDiarioMaquinaria(datos, '2026-12-04');
    expect(r.registros).toBe(1);
    expect(r.equipos).toBe(1);
    expect(r.texto).toContain('Documentación: cargas 0 · actualizaciones 1 · equipos 1.');
    expect(r.texto).not.toContain('Sin actividad registrada');
    expect(r.texto).not.toContain('documento-privado');
    expect(r.texto).not.toContain('*1.');
    const sinDocumentos = armarReporteDiarioMaquinaria(datos, '2026-12-04', '', new Set(['alta']));
    expect(sinDocumentos.registros).toBe(0);
    expect(sinDocumentos.texto).not.toContain('📎 Documentación:');
    expect(armarReporteDiarioMaquinaria(datos, '2026-12-04', 'eq-2').registros).toBe(0);
  });

  it('presenta una lista de registros con estado, equipo, actividad, responsable y autor en líneas separadas', () => {
    const datos = vacio();
    const trabajo = 'Se reemplazó el sensor de freno de la unidad de prueba. Verificación completada.';
    datos.ordenes = [
      {
        id: 'os-prueba',
        codigo: 'OS-PRUEBA',
        equipo_id: 'eq-1',
        estado: 'abierta',
        created_at: '2026-12-04T14:00:00Z',
        descripcion: trabajo,
        responsable: 'responsable@ejemplo.invalid',
        created_by: 'analista@ejemplo.invalid',
        actor_name: null,
      } as OrdenServicio,
    ];
    const directorio = new Map([
      ['analista@ejemplo.invalid', 'ANA PÉREZ'],
      ['responsable@ejemplo.invalid', 'JORGE PRUEBA'],
    ]);
    const r = armarReporteDiarioMaquinaria(datos, '2026-12-04', '', undefined, (nombre, correo) =>
      nombreVisible(nombre, correo, directorio),
    );
    expect(r.texto).toContain(
      '*1. Orden creada · OS-PRUEBA*\nEstado actual: Abierta\nEquipo: Equipo de prueba · PRUEBA\nActividad: ' + trabajo,
    );
    expect(r.texto).toContain('\nResponsable: JORGE PRUEBA\nRegistrado por: ANA PÉREZ\nHora:');
    expect(r.texto).toContain('📅 Fecha:');
    expect(r.texto).not.toContain('Jornada');
    expect(r.texto).not.toContain('@ejemplo.invalid');
  });

  it('muestra la analista con nombre y apellido tanto en altas como en movimientos, respetando nombres históricos', () => {
    const datos = vacio();
    datos.equipos[0] = { ...datos.equipos[0], created_at: '2026-12-04T14:00:00Z', created_by: 'analista@ejemplo.invalid' };
    datos.mantenimientos = [
      mantenimiento({ actor_name: 'ANA', created_by: 'analista@ejemplo.invalid' }),
      mantenimiento({ id: 'historico', actor_name: 'MARÍA EJEMPLO', created_by: 'analista@ejemplo.invalid' }),
    ];
    const directorio = new Map([['analista@ejemplo.invalid', 'ANA PÉREZ']]);
    const resultado = armarReporteDiarioMaquinaria(datos, '2026-12-04', '', undefined, (guardado, correo) =>
      nombreVisible(guardado, correo, directorio),
    );
    expect(resultado.texto.match(/Registrado por: ANA PÉREZ/g)).toHaveLength(2);
    expect(resultado.texto).toContain('Registrado por: MARÍA EJEMPLO');
    expect(resultado.texto).not.toContain('analista@ejemplo.invalid');
  });

  it('no muestra correos si no hay nombre disponible y hace explícito un autor no registrado', () => {
    const datos = vacio();
    datos.mantenimientos = [
      mantenimiento({ actor_name: null, created_by: 'sin-directorio@ejemplo.invalid' }),
      mantenimiento({ id: 'sin-autor', actor_name: null, created_by: null }),
    ];
    const r = armarReporteDiarioMaquinaria(datos, '2026-12-04', '', undefined, (guardado, correo) =>
      nombreVisible(guardado, correo, new Map()),
    );
    expect(r.texto).toContain('Registrado por: Nombre no disponible');
    expect(r.texto).not.toContain('sin-directorio@ejemplo.invalid');
    expect(r.texto).toContain('Registrado por: Autor no registrado');
  });

  it('respeta el corte de Caracas e incluye trabajo registrado después de medianoche UTC', () => {
    const datos = vacio();
    datos.mantenimientos = [mantenimiento(), mantenimiento({ id: 'otro-dia', created_at: '2026-12-05T04:00:00Z' })];
    const r = armarReporteDiarioMaquinaria(datos, '2026-12-04');
    expect(r.registros).toBe(1);
    expect(r.equipos).toBe(1);
    expect(r.texto).toContain('Cambio de aceite de prueba');
    expect(r.texto).toContain('Operador de prueba');
  });

  it('distingue la jornada de carga de una actividad cargada con fecha anterior', () => {
    const datos = vacio();
    datos.mantenimientos = [mantenimiento({ fecha: '2026-11-30' })];
    const r = armarReporteDiarioMaquinaria(datos, '2026-12-04');
    expect(r.registros).toBe(1);
    expect(r.texto).toContain('Fecha de actividad:');
    expect(armarReporteDiarioMaquinaria(datos, '2026-11-30').registros).toBe(0);
  });

  it('no presenta como actividad una orden antigua todavía abierta; sí su cierre en la jornada', () => {
    const datos = vacio();
    const orden = {
      id: 'os-1',
      equipo_id: 'eq-1',
      codigo: 'OS-PRUEBA',
      estado: 'realizada',
      created_at: '2026-11-01T10:00:00Z',
      updated_at: '2026-12-04T15:00:00Z',
      cerrada_at: '2026-12-04T15:00:00Z',
      responsable: 'Responsable de prueba',
      actor_name: 'Creador anterior',
      nota_cierre: 'Trabajo completado',
    } as OrdenServicio;
    datos.ordenes = [orden];
    const r = actividadesDeJornada(datos, '2026-12-04');
    expect(r).toHaveLength(1);
    expect(r[0].titulo).toContain('Orden cerrada');
    expect(r[0].actor).toBeNull(); // no atribuir el cierre al autor original ni al responsable asignado
    expect(actividadesDeJornada({ ...datos, ordenes: [{ ...orden, updated_at: null, cerrada_at: null, estado: 'abierta' }] }, '2026-12-04')).toEqual([]);
  });

  it('filtra por equipo y categoría, deduplica registros y conserva lecturas de cero', () => {
    const datos = vacio();
    datos.mantenimientos = [mantenimiento(), mantenimiento()];
    datos.lecturas = [
      {
        id: 'lect-1',
        equipo_id: 'eq-1',
        fecha: '2026-12-04',
        created_at: '2026-12-04T14:00:00Z',
        horometro: 0,
        kilometraje: 0,
        nota: 'Lectura inicial',
        es_correccion: false,
        actor: null,
        actor_name: null,
      },
    ];
    expect(actividadesDeJornada(datos, '2026-12-04')).toHaveLength(2);
    const r = armarReporteDiarioMaquinaria(datos, '2026-12-04', 'eq-1', new Set(['lectura']));
    expect(r.registros).toBe(1);
    expect(r.texto).toContain('Horómetro: 0 h');
    expect(r.texto).not.toContain('Cambio de aceite de prueba');
    expect(armarReporteDiarioMaquinaria(datos, '2026-12-04', 'otro-equipo').registros).toBe(0);
  });

  it('informa jornadas sin actividad y ordena instantes con distintos husos correctamente', () => {
    const datos = vacio();
    expect(armarReporteDiarioMaquinaria(datos, '2026-12-04').texto).toContain('Sin actividad registrada');
    datos.mantenimientos = [
      mantenimiento({ id: 'tarde', created_at: '2026-12-04T15:00:00Z' }),
      mantenimiento({ id: 'antes', created_at: '2026-12-04T10:30:00-04:00' }),
    ];
    expect(actividadesDeJornada(datos, '2026-12-04').map((a) => a.id)).toEqual(['mantenimiento:antes', 'mantenimiento:tarde']);
  });
});
