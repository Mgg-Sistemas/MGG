import { describe, expect, it, vi } from 'vitest';
import type { Personal } from '@/shared/lib/types';
import type { DefinicionEmpresa } from './empresa';
import type { CambioSueldoRegistro, FamiliarPersonal } from './personal.repository';
import type { HistorialTabulador } from './tabulador';
import {
  normalizarPersonalRrhh,
  normalizarHistoricoSalarialRrhh,
  normalizarHistoricoCargosRrhh,
  filtrarFilasRrhh,
  procesarFilasReporteRrhh,
  resolverAgrupacionRrhh,
  calcularResumenRrhh,
  obtenerMetricasFichaRrhh,
  calcularAntiguedad,
  rangoSalarialDe,
  formatearDatosPagoRrhh,
  CAMPOS_REPORTE_RRHH,
  CAMPOS_DEFAULT_RRHH,
  textoInfoTasaRrhh,
} from './reporteRrhhDinamico';
import { descargarRrhhPdf, generarContenidoCsvRrhh, textoCeldaRrhh } from './exportarRrhhDinamico';
import { previewPdfDoc } from '@/shared/lib/reportPreview';

vi.mock('@/shared/lib/reportPreview', () => ({ previewPdfDoc: vi.fn() }));

describe('reporteRrhhDinamico - Utilidades', () => {
  it('filtra cuentas y conserva el detalle individual en el PDF con agrupación por departamento elegida', async () => {
    const persona: Personal = {
      id: 'prueba', nombre: 'Persona', apellido: 'de prueba', empresa: 'MGG', activo: true,
      sueldo_base: 0, created_at: '2026-12-30T12:00:00Z',
      datos_pago: {
        ficha_bancaria: { cuenta_nomina: '0163-0000-0000-00000002', tipo_cuenta: 'VI01' },
        cuentas: [{ tipo: 'pago_movil', banco: '0105' }],
      },
    };
    const [fila] = normalizarPersonalRrhh([persona], new Map(), 1);
    expect(textoCeldaRrhh(fila, 'numero_cuenta')).toBe('01630000000000000002');
    expect(textoCeldaRrhh(fila, 'tipo_cuenta')).toBe('Personal (VI01)');
    expect(filtrarFilasRrhh([fila], { buscarCuentas: true, texto: 'tesoro 0163-0000 personal' })).toEqual([fila]);
    expect(filtrarFilasRrhh([fila], { buscarCuentas: true, texto: '0105' })).toEqual([]);
    const columnas = ['nombre_completo', 'cedula', 'numero_cuenta'];
    const agrupacion = resolverAgrupacionRrhh('personal', 'departamento', columnas);
    expect(agrupacion).toBe('detallado');
    const filas = procesarFilasReporteRrhh([fila], agrupacion, 1);
    const opciones = {
      ambito: 'personal', agrupacion, columnasClaves: columnas,
      empresasTexto: 'MGG', resumen: calcularResumenRrhh(filas, 1, []), filas,
    } as const;
    expect(generarContenidoCsvRrhh(opciones)).toContain('"=""01630000000000000002"""');
    await descargarRrhhPdf(opciones);
    const pdf = vi.mocked(previewPdfDoc).mock.calls.at(-1)?.[0];
    const contenido = pdf?.output('arraybuffer');
    expect(contenido).toBeInstanceOf(ArrayBuffer);
    const textoPdf = new TextDecoder().decode(contenido as ArrayBuffer);
    expect(textoPdf).toContain('01630000000000000002');
    expect(textoPdf).toContain('Persona de prueba');
  });

  it('calcula rangos salariales correctamente', () => {
    expect(rangoSalarialDe(0)).toBe('Sin sueldo cargado');
    expect(rangoSalarialDe(150)).toBe('Menor a $ 200');
    expect(rangoSalarialDe(350)).toBe('$ 200 a $ 400');
    expect(rangoSalarialDe(500)).toBe('$ 400 a $ 700');
    expect(rangoSalarialDe(850)).toBe('$ 700 a $ 1,000');
    expect(rangoSalarialDe(1500)).toBe('Mayor a $ 1,000');
  });

  it('calcula antigüedad en texto y años', () => {
    expect(calcularAntiguedad(null).texto).toBe('-');
    expect(calcularAntiguedad('').texto).toBe('-');
    const hoy = new Date();
    const hace2Anios = new Date(hoy.getFullYear() - 2, hoy.getMonth(), hoy.getDate()).toISOString().slice(0, 10);
    const res = calcularAntiguedad(hace2Anios);
    expect(res.anios).toBe(2);
    expect(res.texto).toContain('2a');
  });
});

describe('reporteRrhhDinamico - Personal y Carga Familiar', () => {
  const empresas: DefinicionEmpresa[] = [
    { key: 'MGG', label: 'MGG', razonSocial: 'Mineral Group Guayana', rif: 'J-12345678-0', icono: '🏢', color: '#ff8a00', orden: 1, activa: true, monedaPago: 'USD' },
    { key: 'MTO', label: 'MTO', razonSocial: 'Minera El Callao', rif: 'J-87654321-0', icono: '⛏', color: '#3498db', orden: 2, activa: true, monedaPago: 'USD' },
  ];
  const mapaEmpresas = new Map(empresas.map((e) => [e.key, e]));

  const personal: Personal[] = [
    {
      id: 'p1',
      nombre: 'Carlos',
      apellido: 'Perez',
      cedula: 'V-10200300',
      rif: 'V-10200300-1',
      cargo: 'OPERADOR',
      departamento: 'Operaciones',
      sueldo_base: 450,
      activo: true,
      empresa: 'MGG',
      genero: 'masculino',
      estado_civil: 'casado',
      fecha_nacimiento: '1990-04-12',
      grupo_sanguineo: 'O+',
      nacionalidad: 'VENEZOLANO',
      fecha_ingreso: '2022-01-15',
      carnet_vence: '2027-12-31',
      grado_instruccion: 'universitario',
      titulo_obtenido: 'Ingeniero Industrial',
      correo: 'carlos.perez@mgg.com',
      direccion: 'Puerto Ordaz, Unare II',
      contacto_emergencia: 'Laura Martinez',
      contacto_emergencia_parentesco: 'Esposa',
      contacto_emergencia_tlf: '0414-1234567',
      tiene_alergias: true,
      alergias_detalle: 'Penicilina',
      tiene_enfermedad: false,
      trabajo_anterior_empresa: 'Venalum',
      trabajo_anterior_cargo: 'Técnico de Planta',
      trabajo_anterior_duracion: '3 años',
      created_at: '2022-01-15T00:00:00Z',
    },
    {
      id: 'p2',
      nombre: 'Maria',
      apellido: 'Gomez',
      cedula: 'V-15600700',
      cargo: 'ADMINISTRADORA',
      departamento: 'Administración',
      sueldo_base: 800,
      activo: true,
      empresa: 'MGG',
      genero: 'femenino',
      fecha_ingreso: '2021-06-01',
      created_at: '2021-06-01T00:00:00Z',
    },
    {
      id: 'p3',
      nombre: 'Juan',
      apellido: 'Rivas',
      cedula: 'V-20111222',
      cargo: 'VIGILANTE',
      departamento: 'Seguridad',
      sueldo_base: 300,
      activo: false,
      empresa: 'MTO',
      genero: 'masculino',
      fecha_ingreso: '2023-03-10',
      created_at: '2023-03-10T00:00:00Z',
    },
  ];

  // Carlos tiene 2 hijos (uno menor, uno mayor). Maria no tiene hijos. Juan tiene 1 cónyuge pero no hijos.
  const mapaFamilia = new Map<string, FamiliarPersonal[]>([
    [
      'p1',
      [
        { id: 'f1', personalId: 'p1', nombre: 'Carlitos', parentesco: 'hijo', fechaNacimiento: '2018-05-10', genero: 'masculino', observacion: null, createdAt: '' },
        { id: 'f2', personalId: 'p1', nombre: 'Carla', parentesco: 'hijo', fechaNacimiento: '2000-01-01', genero: 'femenino', observacion: null, createdAt: '' },
      ],
    ],
    [
      'p3',
      [
        { id: 'f3', personalId: 'p3', nombre: 'Ana (Esposa)', parentesco: 'conyuge', fechaNacimiento: '1985-02-14', genero: 'femenino', observacion: null, createdAt: '' },
      ],
    ],
  ]);

  const tasaBcv = 42.5;

  it('normaliza personal detectando hijos y menores de edad', () => {
    const filas = normalizarPersonalRrhh(personal, mapaEmpresas, tasaBcv, mapaFamilia);
    expect(filas).toHaveLength(3);

    const carlos = filas.find((f) => f.id === 'p1')!;
    expect(carlos.tieneHijos).toBe(true);
    expect(carlos.cantidadHijos).toBe(2);
    expect(carlos.hijosMenores).toBe(1); // Carlitos nació en 2018 (<18 años)
    expect(carlos.cargaFamiliar).toBe(2);
    expect(carlos.empresaNombre).toBe('Mineral Group Guayana');
    expect(carlos.sueldoBs).toBe(450 * 42.5);
    expect(carlos.fechaNacimiento).toBe('1990-04-12');

    const maria = filas.find((f) => f.id === 'p2')!;
    expect(maria.tieneHijos).toBe(false);
    expect(maria.cantidadHijos).toBe(0);
    expect(maria.fechaNacimiento).toBeUndefined();

    const juan = filas.find((f) => f.id === 'p3')!;
    expect(juan.tieneHijos).toBe(false); // Tiene cónyuge pero NO hijos
    expect(juan.cargaFamiliar).toBe(1);
    expect(juan.empresaNombre).toBe('Minera El Callao');
  });

  it('filtra por con_hijos y sin_hijos', () => {
    const filas = normalizarPersonalRrhh(personal, mapaEmpresas, tasaBcv, mapaFamilia);

    const soloConHijos = filtrarFilasRrhh(filas, { filtroHijos: 'con_hijos' });
    expect(soloConHijos).toHaveLength(1);
    expect(soloConHijos[0].id).toBe('p1');

    const soloSinHijos = filtrarFilasRrhh(filas, { filtroHijos: 'sin_hijos' });
    expect(soloSinHijos).toHaveLength(2);
    expect(soloSinHijos.map((x) => x.id)).toEqual(['p2', 'p3']);
  });

  it('filtra multi-empresa por checks', () => {
    const filas = normalizarPersonalRrhh(personal, mapaEmpresas, tasaBcv, mapaFamilia);

    const soloMto = filtrarFilasRrhh(filas, { empresasSel: ['MTO'] });
    expect(soloMto).toHaveLength(1);
    expect(soloMto[0].id).toBe('p3');

    const ambas = filtrarFilasRrhh(filas, { empresasSel: ['MGG', 'MTO'] });
    expect(ambas).toHaveLength(3);
  });

  it('incluye columnas del formulario (RIF, nacionalidad, estado civil, correo, emergencia, etc.) y formatea celdas', () => {
    // Columnas registradas en el catálogo
    const clavesEsperadas = [
      'rif',
      'nacionalidad',
      'estado_civil',
      'grupo_sanguineo',
      'carnet_vence',
      'grado_instruccion',
      'titulo_obtenido',
      'correo',
      'direccion',
      'contacto_emergencia',
      'contacto_emergencia_parentesco',
      'contacto_emergencia_tlf',
      'alergias',
      'enfermedades',
      'trabajo_anterior',
    ];
    for (const clave of clavesEsperadas) {
      const col = CAMPOS_REPORTE_RRHH.find((c) => c.clave === clave);
      expect(col, `Columna ${clave} debe estar en CAMPOS_REPORTE_RRHH`).toBeDefined();
      expect(col?.ambitos).toContain('personal');
    }

    const colRif = CAMPOS_REPORTE_RRHH.find((c) => c.clave === 'rif')!;
    expect(colRif.ambitos).toContain('historico_salarial');

    const filas = normalizarPersonalRrhh(personal, mapaEmpresas, tasaBcv, mapaFamilia);
    const carlos = filas.find((f) => f.id === 'p1')!;
    const maria = filas.find((f) => f.id === 'p2')!;

    // Verificación de normalización
    expect(carlos.rif).toBe('V-10200300-1');
    expect(carlos.nacionalidad).toBe('VENEZOLANO');
    expect(carlos.estadoCivil).toBe('casado');
    expect(carlos.grupoSanguineo).toBe('O+');
    expect(carlos.carnetVence).toBe('2027-12-31');
    expect(carlos.gradoInstruccion).toBe('universitario');
    expect(carlos.tituloObtenido).toBe('Ingeniero Industrial');
    expect(carlos.correo).toBe('carlos.perez@mgg.com');
    expect(carlos.direccion).toBe('Puerto Ordaz, Unare II');
    expect(carlos.contactoEmergencia).toBe('Laura Martinez');
    expect(carlos.contactoEmergenciaParentesco).toBe('Esposa');
    expect(carlos.contactoEmergenciaTlf).toBe('0414-1234567');
    expect(carlos.alergias).toBe('Sí (Penicilina)');
    expect(carlos.enfermedades).toBe('No');
    expect(carlos.trabajoAnterior).toBe('Venalum - Técnico de Planta (3 años)');

    // Verificación de textoCeldaRrhh
    expect(textoCeldaRrhh(carlos, 'rif')).toBe('V-10200300-1');
    expect(textoCeldaRrhh(carlos, 'estado_civil')).toBe('Casado');
    expect(textoCeldaRrhh(carlos, 'grado_instruccion')).toBe('Universitario');
    expect(textoCeldaRrhh(carlos, 'correo')).toBe('carlos.perez@mgg.com');
    expect(textoCeldaRrhh(carlos, 'alergias')).toBe('Sí (Penicilina)');
    expect(textoCeldaRrhh(carlos, 'enfermedades')).toBe('No');

    // Casos vacíos en María
    expect(textoCeldaRrhh(maria, 'rif')).toBe('—');
    expect(textoCeldaRrhh(maria, 'correo')).toBe('—');
    expect(textoCeldaRrhh(maria, 'estado_civil')).toBe('—');
    expect(textoCeldaRrhh(maria, 'edad')).toBe('—');
    expect(textoCeldaRrhh(maria, 'detalle_familiares')).toBe('—');
    expect(textoCeldaRrhh(maria, 'datos_pago')).toBe('—');

    // Edad y detalle de carga familiar en Carlos y Juan
    expect(carlos.edad).toBeGreaterThanOrEqual(35);
    expect(textoCeldaRrhh(carlos, 'edad')).toContain('años');
    expect(carlos.detalleFamiliares).toContain('Carlitos (Hijo/a');
    expect(carlos.detalleFamiliares).toContain('Carla (Hijo/a');
    const juan = filas.find((f) => f.id === 'p3')!;
    expect(textoCeldaRrhh(juan, 'detalle_familiares')).toContain('Ana (Esposa) (Cónyuge / pareja');

    // RIF presente en preset detallado
    expect(CAMPOS_DEFAULT_RRHH.personal.detallado).toContain('rif');
  });

  it('formatea datos_pago legibles sin imprimir {} ni JSON crudo, y traduce catálogos de instrucción y parentesco', () => {
    expect(formatearDatosPagoRrhh(null)).toBeUndefined();
    expect(formatearDatosPagoRrhh({})).toBeUndefined();
    expect(formatearDatosPagoRrhh({ cuentas: [] })).toBeUndefined();
    expect(
      formatearDatosPagoRrhh({
        cuentas: [
          { id: 'c1', tipo: 'pago_movil', banco: '0102', telefono: '0414-1234567', cedula: 'V-10200300', principal: true },
        ],
      }),
    ).toContain('Pago móvil (Bs):');

    const [fichaTsu] = normalizarPersonalRrhh(
      [
        {
          id: 'p-tsu',
          nombre: 'Luis',
          apellido: 'Mora',
          sueldo_base: 400,
          activo: true,
          grados_instruccion: ['bachiller', 'tsu'],
          contacto_emergencia_parentesco: 'conyuge',
          trabajo_anterior_empresa: 'SIDOR',
          trabajo_anterior_cargo: 'Soldador',
          trabajo_anterior_sueldo: 350,
          trabajo_anterior_moneda: 'USD',
          datos_pago: {},
          created_at: '',
        },
      ],
      mapaEmpresas,
      tasaBcv,
    );
    expect(textoCeldaRrhh(fichaTsu, 'grado_instruccion')).toBe('TSU');
    expect(textoCeldaRrhh(fichaTsu, 'contacto_emergencia_parentesco')).toBe('Cónyuge / pareja');
    expect(textoCeldaRrhh(fichaTsu, 'trabajo_anterior')).toBe('SIDOR - Soldador · $ 350');
    expect(textoCeldaRrhh(fichaTsu, 'datos_pago')).toBe('—');
  });

  it('permite buscar por RIF y por correo en la búsqueda rápida', () => {
    const filas = normalizarPersonalRrhh(personal, mapaEmpresas, tasaBcv, mapaFamilia);

    const porRif = filtrarFilasRrhh(filas, { texto: '10200300-1' });
    expect(porRif).toHaveLength(1);
    expect(porRif[0].id).toBe('p1');

    const porCorreo = filtrarFilasRrhh(filas, { texto: 'carlos.perez@mgg' });
    expect(porCorreo).toHaveLength(1);
    expect(porCorreo[0].id).toBe('p1');
  });

  it('incluye columna fecha_nacimiento y formatea celda en reporte', () => {
    const colFechaNac = CAMPOS_REPORTE_RRHH.find((c) => c.clave === 'fecha_nacimiento');
    expect(colFechaNac).toBeDefined();
    expect(colFechaNac?.etiqueta).toBe('Fecha de Nacimiento');
    expect(colFechaNac?.ambitos).toContain('personal');
    expect(colFechaNac?.formato).toBe('fecha');

    const filas = normalizarPersonalRrhh(personal, mapaEmpresas, tasaBcv, mapaFamilia);
    const carlos = filas.find((f) => f.id === 'p1')!;
    const maria = filas.find((f) => f.id === 'p2')!;

    expect(textoCeldaRrhh(carlos, 'fecha_nacimiento')).toBe('1990-04-12');
    expect(textoCeldaRrhh(maria, 'fecha_nacimiento')).toBe('—');
  });

  it('agrupa por carga familiar', () => {
    const filas = normalizarPersonalRrhh(personal, mapaEmpresas, tasaBcv, mapaFamilia);
    const grupos = procesarFilasReporteRrhh(filas, 'carga_familiar', tasaBcv);

    expect(grupos.length).toBeGreaterThanOrEqual(2);
    const grupoHijos = grupos.find((g) => g.tieneHijos)!;
    expect(grupoHijos).toBeDefined();
    expect(grupoHijos.cantidadHijos).toBe(2);
    expect(grupoHijos.totalPersonas).toBe(1);

    const grupoSinHijos = grupos.find((g) => !g.tieneHijos)!;
    expect(grupoSinHijos).toBeDefined();
    expect(grupoSinHijos.totalPersonas).toBe(2);
  });

  it('agrupa por empresa y calcula porcentajes sobre masa salarial', () => {
    const filas = normalizarPersonalRrhh(personal, mapaEmpresas, tasaBcv, mapaFamilia);
    const grupos = procesarFilasReporteRrhh(filas, 'empresa', tasaBcv);

    expect(grupos).toHaveLength(2);
    const gMgg = grupos.find((g) => g.empresaKey === 'MGG')!;
    expect(gMgg.totalPersonas).toBe(2);
    expect(gMgg.masaSalarialUsd).toBe(450 + 800); // 1250

    const gMto = grupos.find((g) => g.empresaKey === 'MTO')!;
    expect(gMto.totalPersonas).toBe(1);
    expect(gMto.masaSalarialUsd).toBe(300);
  });

  it('calcula resumen y KPIs con estadísticas familiares', () => {
    const filas = normalizarPersonalRrhh(personal, mapaEmpresas, tasaBcv, mapaFamilia);
    const res = calcularResumenRrhh(filas, tasaBcv, empresas);

    expect(res.totalPersonas).toBe(3);
    expect(res.activos).toBe(2);
    expect(res.inactivos).toBe(1);
    expect(res.hombres).toBe(2);
    expect(res.mujeres).toBe(1);
    expect(res.conHijos).toBe(1);
    expect(res.sinHijos).toBe(2);
    expect(res.totalHijos).toBe(2);
    expect(res.totalHijosMenores).toBe(1);
    expect(res.conCargaFamiliar).toBe(2); // Carlos (hijos) + Juan (cónyuge)
    expect(res.masaSalarialUsd).toBe(450 + 800 + 300);
    expect(res.sueldoPromedioUsd).toBe(Math.round(((450 + 800 + 300) / 3) * 100) / 100);

    const kpis = obtenerMetricasFichaRrhh(res, 'personal');
    expect(kpis).toHaveLength(4);
    expect(kpis.some((k) => k.clave === 'hijos_familia')).toBe(true);
  });
});

describe('reporteRrhhDinamico - Histórico Salarial', () => {
  const empresas: DefinicionEmpresa[] = [
    { key: 'MGG', label: 'MGG', razonSocial: 'Mineral Group Guayana', rif: 'J-12345678-0', icono: '🏢', color: '#ff8a00', orden: 1, activa: true, monedaPago: 'USD' },
  ];
  const mapaEmpresas = new Map(empresas.map((e) => [e.key, e]));

  const personal: Personal[] = [
    { id: 'p1', nombre: 'Carlos', apellido: 'Perez', cedula: 'V-10200300', cargo: 'OPERADOR', sueldo_base: 500, activo: true, empresa: 'MGG', created_at: '' },
  ];

  const cambios: CambioSueldoRegistro[] = [
    {
      id: 'c1',
      personalId: 'p1',
      sueldoAnterior: 400,
      sueldoNuevo: 500,
      vigenteDesde: '2026-10-01',
      motivo: 'Aumento por desempeño',
      tipo: 'aumento',
      actor: 'admin@mgg.com',
      actorName: 'Administradora MGG',
      createdAt: '2026-10-01T10:00:00Z',
    },
  ];

  it('normaliza cambios salariales y calcula variaciones en $ y %', () => {
    const filas = normalizarHistoricoSalarialRrhh(cambios, personal, mapaEmpresas, 40);
    expect(filas).toHaveLength(1);
    expect(filas[0].variacionUsd).toBe(100);
    expect(filas[0].variacionPct).toBe(25); // (100 / 400) * 100
    expect(filas[0].motivo).toBe('Aumento por desempeño');
    expect(filas[0].autor).toBe('Administradora MGG');
  });
});

describe('reporteRrhhDinamico - Histórico de Cargos / Tabulador', () => {
  const personal: Personal[] = [
    { id: 'p1', nombre: 'Carlos', apellido: 'Perez', cargo: 'OPERADOR', sueldo_base: 500, activo: true, created_at: '' },
    { id: 'p2', nombre: 'Pedro', apellido: 'Gomez', cargo: 'OPERADOR', sueldo_base: 500, activo: true, created_at: '' },
  ];

  const historial: HistorialTabulador[] = [
    {
      id: 'h1',
      tabuladorId: 't1',
      cargo: 'OPERADOR',
      accion: 'cambio',
      sueldoAnterior: 450,
      sueldoNuevo: 500,
      vigenteDesde: '2026-10-15',
      motivo: 'Ajuste general de tabulador',
      cambiadoPor: 'admin@mgg.com',
      cambiadoPorNombre: 'Gerente General',
      createdAt: '2026-10-15T08:00:00Z',
    },
  ];

  it('normaliza histórico de cargos calculando ocupantes y costo mensual', () => {
    const filas = normalizarHistoricoCargosRrhh(historial, personal, 40);
    expect(filas).toHaveLength(1);
    expect(filas[0].cargo).toBe('OPERADOR');
    expect(filas[0].personasEnCargo).toBe(2);
    expect(filas[0].costoCargoUsd).toBe(1000); // 2 * 500
    expect(filas[0].variacionUsd).toBe(50);
  });
});

describe('reporteRrhhDinamico - Sueldo en Bs, porcentajes y tasa del día', () => {
  const personal: Personal[] = [
    { id: 'p-bs', nombre: 'Ana', apellido: 'Diaz', cargo: 'OPERADOR', sueldo_base: 450, activo: true, created_at: '' },
  ];
  const mapaEmpresas = new Map<string, DefinicionEmpresa>();

  it('registra checks de 20%, 80% y 100% del sueldo en Bs solo en Directorio y Personal', () => {
    const esperados: Array<[string, string]> = [
      ['sueldo_bs_20', '20% Sueldo (Bs)'],
      ['sueldo_bs_80', '80% Sueldo (Bs)'],
      ['sueldo_bs_100', '100% Sueldo (Bs)'],
    ];
    for (const [clave, etiqueta] of esperados) {
      const col = CAMPOS_REPORTE_RRHH.find((c) => c.clave === clave);
      expect(col, `Falta la columna ${clave}`).toBeDefined();
      expect(col?.etiqueta).toBe(etiqueta);
      expect(col?.formato).toBe('moneda_bs');
      expect(col?.ambitos).toEqual(['personal']);
      for (const mods of Object.values(CAMPOS_DEFAULT_RRHH)) {
        for (const cols of Object.values(mods)) expect(cols).not.toContain(clave);
      }
    }
  });

  it('muestra el 20%, 80% y 100% a partir del sueldo equivalente en Bs', () => {
    const [ficha] = normalizarPersonalRrhh(personal, mapaEmpresas, 42.5);
    expect(ficha.sueldoBs).toBe(19125);
    expect(textoCeldaRrhh(ficha, 'sueldo_bs_20')).toBe('Bs 3.825,00');
    expect(textoCeldaRrhh(ficha, 'sueldo_bs_80')).toBe('Bs 15.300,00');
    expect(textoCeldaRrhh(ficha, 'sueldo_bs_100')).toBe('Bs 19.125,00');
  });

  it('explica la tasa aplicada y avisa cuando no es la del día o no se pudo cargar', () => {
    expect(textoInfoTasaRrhh(916.65, '2026-11-18', true, true)).toBe(
      'Tasa BCV 18-11-2026: 916,65 Bs por USD (aplicada a los importes en Bs)',
    );
    expect(textoInfoTasaRrhh(916.65, '2026-11-17', true, false)).toContain('AVISO');
    expect(textoInfoTasaRrhh(1, null, false, false)).toContain('No se pudo cargar');
  });
});

describe('reporteRrhhDinamico - Datos Binance', () => {
  const mapaEmpresas = new Map<string, DefinicionEmpresa>();
  const personal: Personal[] = [
    {
      id: 'p-b1',
      nombre: 'Leniska',
      apellido: 'Lezama',
      cedula: 'V-30851730',
      sueldo_base: 500,
      activo: true,
      datos_pago: {
        cuentas: [
          {
            id: 'c1',
            tipo: 'binance',
            binance_nombre: 'Leniska Lezama',
            binance_correo: 'leniska@gmail.com',
            binance_alias: 'leniskal',
            binance_id: '1246752119',
            trc20: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
            principal: true,
          },
        ],
      },
      created_at: '',
    },
    {
      id: 'p-b2',
      nombre: 'Pedro',
      apellido: 'Perez',
      cedula: 'V-11223344',
      sueldo_base: 400,
      activo: true,
      datos_pago: {
        cuentas: [{ id: 'c2', tipo: 'pago_movil', banco: '0102', telefono: '04141234567', cedula: 'V-11223344', principal: true }],
      },
      created_at: '',
    },
  ];

  it('configura solo los 5 campos Binance por defecto en datos_binance y filtra soloConBinance', () => {
    expect(CAMPOS_DEFAULT_RRHH.datos_binance.detallado).toEqual([
      'binance_nombre',
      'binance_correo',
      'binance_alias',
      'binance_id',
      'binance_trc20',
    ]);

    const filas = normalizarPersonalRrhh(personal, mapaEmpresas, 50);
    expect(filas).toHaveLength(2);
    expect(filas[0].tieneBinance).toBe(true);
    expect(filas[1].tieneBinance).toBe(false);

    const soloBinance = filtrarFilasRrhh(filas, { soloConBinance: true });
    expect(soloBinance).toHaveLength(1);
    expect(textoCeldaRrhh(soloBinance[0], 'binance_nombre')).toBe('Leniska Lezama');
    expect(textoCeldaRrhh(soloBinance[0], 'binance_correo')).toBe('leniska@gmail.com');
    expect(textoCeldaRrhh(soloBinance[0], 'binance_alias')).toBe('leniskal');
    expect(textoCeldaRrhh(soloBinance[0], 'binance_id')).toBe('1246752119');
    expect(textoCeldaRrhh(soloBinance[0], 'binance_trc20')).toBe('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t');
  });
});


