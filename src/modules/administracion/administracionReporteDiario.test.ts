import { describe, expect, it } from 'vitest';
import type { DocumentoEmpresa, Empresa, EnvioTesoreria, Gestion, Movimiento, OpcionRef, Profesional } from './admin.repository';
import { actividadPorEmpresaAdmin, armarReporteDiarioAdmin } from './administracionReporteDiario';

const empresas: Empresa[] = [
  { id: '1', clave: 'MGG', nombre: 'Mineral Group Guayana C.A.', rif: 'J-50221930-7', moneda: 'USD', logoPath: null, activa: true, orden: 1 },
  { id: '2', clave: 'MTO', nombre: 'Mantenimiento Guayana', rif: 'J-40000001-0', moneda: 'USD', logoPath: null, activa: true, orden: 2 },
];

const categorias: OpcionRef[] = [{ id: 'cat-serv', nombre: 'Servicios Públicos' }];
const profesionales: Profesional[] = [{ id: 'prof-1', nombre: 'Escritorio Legal', profesion: 'Abogado', contacto: null, activo: true }];

describe('administracionReporteDiario', () => {
  it('consolida movimientos por categoría, documentos por quién actualizó y envíos a Tesorería', () => {
    const movs: Movimiento[] = [
      {
        id: 'm1',
        empresaClave: 'MGG',
        gastoFijoId: null,
        concepto: 'Electricidad',
        proveedorNombre: 'Corpoelec',
        categoriaGastoId: 'cat-serv',
        periodo: '2026-11',
        fecha: '2026-11-30',
        monto: 250,
        moneda: 'USD',
        tasaRef: 50,
        estadoPago: 'pagado',
        origen: 'manual',
        servicioDirectoId: null,
        createdAt: '2026-11-30T10:15:00-04:00',
      },
    ];

    const docs: DocumentoEmpresa[] = [
      {
        id: 'd1',
        empresaClave: 'MGG',
        carpeta: 'Permisos',
        tipo: 'rupdae',
        nombre: 'Patente Municipal',
        path: 'mgg/patente.pdf',
        contentType: 'application/pdf',
        tamano: 1000,
        fechaEmision: '2026-01-01',
        fechaVencimiento: '2027-01-01',
        statusVencimiento: 'vigente',
        socioNombre: null,
        entidadEmisora: 'Alcaldía',
        numeroRegistro: null,
        notaTramite: null,
        historial: [
          { id: 'h-1', fecha: '2026-11-30T14:20:00-04:00', actor: 'ana@mgg.com', accion: 'renovacion', detalle: 'Renovada' },
        ],
        createdAt: '2026-01-01T10:00:00-04:00',
        updatedAt: '2026-11-30T14:20:00-04:00',
      },
    ];

    const gestiones: Gestion[] = [
      {
        id: 'g1',
        empresaClave: 'MGG',
        profesionalId: 'prof-1',
        categoriaId: null,
        centroAcopioId: null,
        documentoId: null,
        concepto: 'Asesoría mensual',
        costoTotal: 400,
        moneda: 'USD',
        tasaRef: 50,
        fecha: '2026-11-30',
        fechaPactada: null,
        estado: 'abierta',
        notaAcuerdo: null,
      },
    ];

    const envios: EnvioTesoreria[] = [
      {
        id: 'e1',
        gestionId: 'g1',
        empresaClave: 'MGG',
        monto: 400,
        moneda: 'USD',
        fechaEnvio: '2026-11-30',
        estado: 'enviado',
        servicioDirectoId: 'sd-1',
        enviadoPor: 'ana@mgg.com',
        pagadoEn: null,
      },
    ];

    const act = actividadPorEmpresaAdmin({ fechaVe: '2026-11-30', empresas, movimientos: movs, documentos: docs, gestiones, envios });
    expect(act.find((a) => a.clave === 'MGG')?.totalActividad).toBe(4);
    expect(act.find((a) => a.clave === 'MTO')?.totalActividad).toBe(0);

    const rep = armarReporteDiarioAdmin({
      fechaVe: '2026-11-30',
      empresas,
      empresasSeleccionadas: new Set(['MGG']),
      movimientos: movs,
      categorias,
      documentos: docs,
      gestiones,
      envios,
      profesionales,
      tasaBcv: 50,
      resolverActor: (a) => (a === 'ana@mgg.com' ? 'Ana Rodríguez' : 'Sistema'),
    });

    expect(rep.hayActividadHoy).toBe(true);
    expect(rep.texto).toContain('Movimientos / Gastos cargados hoy (1)');
    expect(rep.texto).toContain('Servicios Públicos (1): *$ 250,00*');
    expect(rep.texto).toContain('Documentos actualizados hoy (1)');
    expect(rep.texto).toContain('👤 *Ana Rodríguez* — *1* (1 renovación)');
    expect(rep.texto).toContain('🏢 Mineral Group Guayana C.A. (*1*): Permisos (1)');
    expect(rep.texto).toContain('🔹 _Patente Municipal_');
    expect(rep.texto).toContain('Quién envió: Ana Rodríguez');
    expect(rep.texto).not.toContain('•');
  });

  it('compacta el alcance cuando hay más de 2 empresas y resume usuarios con muchas ediciones', () => {
    const muchasEmp: Empresa[] = [
      ...empresas,
      { id: '3', clave: 'GOMETAL', nombre: 'Fundiciones Gometal, C.A.', rif: 'J-40000002-0', moneda: 'USD', logoPath: null, activa: true, orden: 3 },
    ];
    const muchosDocs: DocumentoEmpresa[] = Array.from({ length: 8 }, (_, idx) => ({
      id: `doc-${idx}`,
      empresaClave: 'MTO',
      carpeta: 'tributario',
      tipo: 'rif',
      nombre: `CERTIFICADO RETENCION IVA MUY LARGO NUMERO ${idx} MINERAL GROUP GUAYANA`,
      path: `mto/doc-${idx}.pdf`,
      contentType: 'application/pdf',
      tamano: 100,
      fechaEmision: null,
      fechaVencimiento: null,
      statusVencimiento: 'no_vence',
      socioNombre: null,
      entidadEmisora: null,
      numeroRegistro: null,
      notaTramite: null,
      historial: [{ id: `h-${idx}`, fecha: '2026-11-30T11:00:00-04:00', actor: 'kareannys@mgg.com', accion: 'modificacion', detalle: 'Editado' }],
      createdAt: '2026-11-01T10:00:00-04:00',
      updatedAt: '2026-11-30T11:00:00-04:00',
    }));

    const rep = armarReporteDiarioAdmin({
      fechaVe: '2026-11-30',
      empresas: muchasEmp,
      empresasSeleccionadas: new Set(['MGG', 'MTO', 'GOMETAL']),
      movimientos: [],
      categorias,
      documentos: muchosDocs,
      gestiones: [],
      envios: [],
      profesionales,
      tasaBcv: 50,
      resolverActor: () => 'Kareannys Boscan',
    });

    expect(rep.texto).toContain('🏢 Alcance: *Todas las empresas (3)*');
    expect(rep.texto).toContain('🏢 Mantenimiento Guayana (*8*): Tributario / Fiscal (8)');
    expect(rep.texto).not.toContain('CERTIFICADO RETENCION IVA MUY LARGO NUMERO 7');
  });

  it('cuando no hay cargas hoy devuelve hayActividadHoy=false y texto limpio sin acusar usuarios', () => {
    const rep = armarReporteDiarioAdmin({
      fechaVe: '2026-11-30',
      empresas,
      empresasSeleccionadas: new Set(['MGG', 'MTO']),
      movimientos: [],
      categorias,
      documentos: [],
      gestiones: [],
      envios: [],
      profesionales,
      tasaBcv: 50,
    });
    expect(rep.hayActividadHoy).toBe(false);
    expect(rep.texto).toContain('Sin cargas ni actualizaciones registradas hoy');
  });
});
