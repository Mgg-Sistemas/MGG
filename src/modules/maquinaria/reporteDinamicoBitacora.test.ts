import { describe, expect, it, vi } from 'vitest';
import { previewPdf } from '@/shared/lib/reportePreview';
import type { MaquinariaEquipo } from './maquinariaEquipos.repository';
import {
  FILTRO_REPORTE_DINAMICO_INICIAL,
  asignarCorrelativosSincronizados,
  ensamblarFichasReporteDinamico,
  extraerNumeroComprobanteTesoreria,
  formatearLineaFacturaRepuesto,
  previsualizarCorrelativoNuevo,
  recolectarRegistrosSincronizados,
  type ContextoEnsamblajeBitacora,
} from './reporteDinamicoBitacora';
import { generarReporteDinamicoBitacoraPdf } from './reporteDinamicoBitacoraPdf';

vi.mock('@/shared/lib/reportePreview', () => ({ previewPdf: vi.fn() }));
vi.mock('@/shared/lib/pdfLogo', () => ({ loadLogoPdfEmpresa: async () => null, dibujarLogoPdf: vi.fn(), anchoLogoPdf: () => 20 }));

function pdfTexto(doc: { output: (type: 'arraybuffer') => ArrayBuffer }): string {
  return new TextDecoder('latin1').decode(doc.output('arraybuffer'));
}

function crearContextoBase(): ContextoEnsamblajeBitacora {
  const eq1 = {
    id: 'eq-1',
    equipo: 'MACHITO BLANCO',
    marca: 'TOYOTA',
    modelo: 'LAND CRUISER',
    anio: 2022,
    tipo: 'VEHÍCULO',
    placa: 'AM643MA',
    serial: 'JTE123456',
    propietario: 'GOLDEN TOUCH 1127',
    ubicacion: 'MINA GOLDEN TOUCH',
    mantenimiento_cada_km: 5000,
    mantenimiento_base_km: 100000,
    activo: true,
  } as MaquinariaEquipo;

  const eq2 = {
    id: 'eq-2',
    equipo: 'CAMIONETA ENCAVA EP-1000',
    marca: 'ENCAVA',
    modelo: 'EP-1000',
    anio: 2026,
    tipo: 'PICK-UP',
    placa: 'A96BM3R',
    serial: 'LVAV2MBB3',
    propietario: 'MINERAL GROUP GUAYANA',
    ubicacion: 'LA GUAIRA',
    activo: true,
  } as MaquinariaEquipo;

  return {
    equipos: [eq1, eq2],
    mantenimientos: [
      {
        id: 'm-1',
        equipo_id: 'eq-1',
        fecha: '2026-11-30',
        tipo: 'reparacion',
        tipos: ['reparacion'],
        pieza: null,
        horometro: 526769,
        kilometraje: 103000,
        alerta_km: null,
        aceite_lts: null,
        refrigerante_lts: null,
        gasoil_lts: null,
        trabajo: 'RECONSTRUCCIÓN DE CAJA DE CAMBIOS',
        consumibles: null,
        mecanico: 'TALLER VOLTIO',
        ubicacion: 'MINA',
        observacion: 'Orden de servicio OS-2026-0014 · Solicitud de Servicio SS-2026-0093',
        created_by: 'maquinariamgg@gmail.com',
        actor_name: 'JOSE GREGORIO',
        created_at: '2026-11-30T15:00:00Z',
      },
    ],
    ordenesServicio: [
      {
        id: 'os-1',
        codigo: 'OS-2026-0014',
        equipo_id: 'eq-1',
        tipo: 'reparacion',
        urgencia: 'alta',
        intervenciones: [],
        trabajos: ['RECONSTRUCCIÓN DE CAJA DE CAMBIOS'],
        origen: 'externo',
        responsable: 'JOSE GREGORIO',
        descripcion: 'Reconstrucción completa',
        estado: 'realizada',
        repuestos: [],
        horometro: 526769,
        kilometraje: 103000,
        solicitud_salida_id: null,
        orden_compra_id: 'oc-1',
        estado_equipo_previo: null,
        nota_cierre: null,
        created_by: 'maquinariamgg@gmail.com',
        actor_name: 'JOSE GREGORIO',
        created_at: '2026-11-30T12:00:00Z',
        updated_at: null,
        cerrada_at: '2026-11-30T18:00:00Z',
        compras_notificada_at: null,
      },
    ],
    ordenesCompra: [
      {
        id: 'oc-1',
        codigo: 'SS-2026-0093',
        oc_codigo: 'CS-2026-0052',
        tipo: 'servicio',
        estado: 'pagada',
        solicitante: 'JOSE GREGORIO TORRES LOZADA',
        solicitante_email: 'maquinariamgg@gmail.com',
        oc_creada_por: 'analista1mgg@gmail.com',
        proveedor_id: 'prov-1',
        total: 1400,
        total_moneda: 'USD',
        created_at: '2026-11-30T13:00:00Z',
        pagada_en: '2026-12-03T18:57:00Z',
        caja_id: 'caja-1',
        caja_mov_id: 'mc-1',
        factura_path: 'oc-1/factura-0052.jpeg',
        factura_nombre: 'factura-0052.jpeg',
        comprobantes_pago: [{ path: 'oc-1/comp-0052.jpeg', nombre: 'comp-0052.jpeg' }],
        metodo_pago: [{ metodo: 'binance_usdt', moneda: 'USDT', monto: 1400, datos: { email_o_id: 'TFHbc5L' } }],
        items: [
          {
            nombre: 'GOMA DE PANEL',
            cantidad: 4,
            unidad: 'UND',
            precio: 3.4,
            precio_usd: 3.4,
            equipo_id: 'eq-1',
            categoria_servicio: 'REPUESTOS',
            pieza_maquinaria: true,
          },
          {
            nombre: 'JUEGO DE BRONCES',
            cantidad: 1,
            unidad: 'UND',
            precio: 1386.4,
            precio_usd: 1386.4,
            equipo_id: 'eq-1',
            categoria_servicio: 'REPUESTOS',
            pieza_maquinaria: true,
          },
        ],
      },
    ],
    serviciosDirectos: [
      {
        id: 'sd-1',
        codigo: 'SD-2026-0014',
        descripcion: 'SERVICIO DE RADIADOR',
        estado: 'finalizada',
        gasto: 120,
        moneda: 'USD',
        proveedor_nombre: 'RADIADORES CASTRO',
        equipo_id: 'eq-2',
        solicitante: 'EDINSON ANGULO',
        actor: 'analista2@gmail.com',
        actor_name: 'KATHERINNE',
        created_at: '2026-12-01T10:00:00Z',
        finalizada_at: '2026-12-01T14:00:00Z',
        caja_mov_id: 'mc-2',
        adjunto_path: 'sd-1/fac-radiador.pdf',
        adjunto_nombre: 'fac-radiador.pdf',
        items: [{ descripcion: 'MANTENIMIENTO DE RADIADOR', cantidad: 1, gasto: 120, equipo_id: 'eq-2', categoria: 'MANTENIMIENTO' }],
      },
    ],
    entregasAlmacen: [],
    movimientosCaja: [
      {
        id: 'mc-1',
        caja_id: 'caja-1',
        tipo: 'salida',
        monto: 1400,
        moneda: 'USDT',
        motivo: 'Pago OC CS-2026-0052 · pago: ID Binance NEVP · USDT',
        cuenta: 'USDT2',
        ref_orden_id: 'oc-1',
        at: '2026-12-03T18:57:11Z',
      },
      {
        id: 'mc-2',
        caja_id: 'caja-2',
        tipo: 'salida',
        monto: 120,
        moneda: 'Bs',
        motivo: 'Pago SD-2026-0014 · pago: Ref. Bs 4050 · Bs',
        cuenta: 'general',
        at: '2026-12-01T14:00:00Z',
      },
    ],
    historicos: [],
    anclasCorrelativo: [],
    cajasPorId: new Map([['caja-1', 'CAJA USDT'], ['caja-2', 'CAJA GENERAL BS']]),
    proveedoresPorId: new Map([['prov-1', 'REPUESTOS GUAYANA C.A.']]),
    lecturasPorEquipo: new Map(),
    resolverNombre: (guardado, correo) => {
      if (correo === 'analista1mgg@gmail.com') return 'JAVIER PEREZ';
      if (correo === 'analista2@gmail.com') return 'KATHERINNE LOPEZ';
      return guardado || correo || '';
    },
  };
}

describe('reporteDinamicoBitacora', () => {
  it('extrae el número de comprobante de Tesorería desde el motivo y correlativos', () => {
    expect(extraerNumeroComprobanteTesoreria([
      { id: '1', motivo: 'Pago OC CS-2026-0050 · pago: Ref. Bs 4050 · Bs' },
    ])).toBe('Ref. Bs 4050');

    expect(extraerNumeroComprobanteTesoreria([
      { id: '2', motivo: 'Pago OC CS-2026-0052 · pago: ID Binance NEVP · USDT' },
    ])).toBe('ID Binance NEVP');
  });

  it('formatea las líneas de repuestos estilo factura', () => {
    const linea = formatearLineaFacturaRepuesto({
      descripcion: 'Goma',
      cantidad: 4,
      unidad: 'und',
      precioUnitario: 3.4,
      subtotal: 13.6,
      moneda: 'USD',
      origen: 'compra',
    });
    expect(linea).toContain('- GOMA');
    expect(linea).toContain('4 UND');
    expect(linea).toContain('3,40');
    expect(linea).toContain('TOTAL');
    expect(linea).toContain('13,60');
  });

  it('cruza bitácora, compras y tesorería asignando correlativos SRV-001, SRV-002', () => {
    const ctx = crearContextoBase();
    const fichas = ensamblarFichasReporteDinamico(ctx, {
      ...FILTRO_REPORTE_DINAMICO_INICIAL,
      tipoReporte: 'mantenimiento_servicio',
      alcance: 'todos',
    });
    expect(fichas).toHaveLength(2);
    const f1 = fichas.find((f) => f.equipo.id === 'eq-1')!;
    const f2 = fichas.find((f) => f.equipo.id === 'eq-2')!;
    expect(f1.mantenimientos).toHaveLength(1);
    const m = f1.mantenimientos[0];
    expect(m.codigo).toBe('SRV-001');
    expect(f2.mantenimientos[0].codigo).toBe('SRV-002');
    expect(m.tipoMantenimiento).toBe('REPARACIÓN');
    expect(m.costoServicio).toBe(1400);
    expect(m.solicitadoPor).toBe('JOSE GREGORIO TORRES LOZADA');
    expect(m.analistaSolicitud).toBe('JAVIER PEREZ');
    expect(m.numeroComprobantePago).toBe('ID Binance NEVP');
    expect(m.facturas).toHaveLength(2);
    expect(f1.totalesMantPorMoneda).toEqual({ USD: 1400 });
  });

  it('arma el reporte de REPUESTOS E INSUMOS con código COD-001, proveedor, datos de pago, comprobante y totales', () => {
    const ctx = crearContextoBase();
    const fichas = ensamblarFichasReporteDinamico(ctx, {
      ...FILTRO_REPORTE_DINAMICO_INICIAL,
      tipoReporte: 'repuestos_insumos',
      alcance: 'equipo',
      equipoId: 'eq-1',
    });
    expect(fichas).toHaveLength(1);
    expect(fichas[0].repuestos).toHaveLength(1);
    const rep = fichas[0].repuestos[0];
    expect(rep.codigo).toBe('COD-001');
    expect(rep.proveedor).toBe('REPUESTOS GUAYANA C.A.');
    expect(rep.numeroComprobantePago).toBe('ID Binance NEVP');
    expect(rep.items).toHaveLength(2);
    expect(rep.total).toBe(1400);
    expect(fichas[0].totalesRepPorMoneda).toEqual({ USD: 1400 });
  });

  it('sincroniza correlativos SRV/COD en cascada al cargar data vieja o modificar un correlativo', () => {
    const ctx = crearContextoBase();
    // 1. Cargamos un histórico viejo (enero 2026) -> toma SRV-001 y desplaza los 2 existentes a SRV-002 y SRV-003
    ctx.historicos = [
      {
        id: 'h-1',
        tipo_reporte: 'mantenimiento_servicio',
        equipo_id: 'eq-1',
        fecha: '2026-01-15',
        tipo_mantenimiento: 'PREVENTIVO',
        servicio_realizado: 'CAMBIO DE ACEITE Y FILTROS (HISTÓRICO)',
        taller_o_mecanico: 'TALLER CENTRAL',
        costo: 250,
        moneda: 'USD',
        numero_comprobante: 'COMP-ANT-001',
        created_at: '2026-01-15T10:00:00Z',
      },
      {
        id: 'h-2',
        tipo_reporte: 'repuestos_insumos',
        equipo_id: 'eq-1',
        fecha: '2026-02-10',
        proveedor: 'AUTOPARTES ORINOCO',
        moneda: 'USD',
        items: [{ descripcion: 'FILTRO ACEITE', cantidad: 2, unidad: 'UND', precioUnitario: 15, subtotal: 30, moneda: 'USD' }],
        costo: 30,
        numero_comprobante: 'REC-HIST-009',
        created_at: '2026-02-10T10:00:00Z',
      },
    ];

    const col = recolectarRegistrosSincronizados(ctx);
    expect(col.mantenimientos.map((x) => `${x.id}:${x.codigo}`)).toEqual([
      'hist-h-1:SRV-001',
      'mant-m-1:SRV-002',
      'sd-mant-sd-1-eq-2:SRV-003',
    ]);
    expect(col.repuestos.map((x) => `${x.id}:${x.codigo}`)).toEqual([
      'hist-h-2:COD-001',
      'oc-rep-oc-1-eq-1:COD-002',
    ]);

    // 2. Modificamos el correlativo del registro medio (mant-m-1) a 10 -> el siguiente se sincroniza a SRV-011
    ctx.anclasCorrelativo = [
      { registro_key: 'mant-m-1', tipo_reporte: 'mantenimiento_servicio', correlativo_num: 10 },
    ];
    const colMod = recolectarRegistrosSincronizados(ctx);
    expect(colMod.mantenimientos.map((x) => `${x.id}:${x.codigo}`)).toEqual([
      'hist-h-1:SRV-001',
      'mant-m-1:SRV-010',
      'sd-mant-sd-1-eq-2:SRV-011',
    ]);

    // 3. Reubicar un registro posterior a un correlativo anterior (ej. 2) desplaza en cascada sin duplicar
    const reubicados = asignarCorrelativosSincronizados(
      [
        { id: 'a', fecha: '2026-01-01', ordenTemporal: '1', correlativoNum: 0, correlativoFijo: false, codigo: '' },
        { id: 'b', fecha: '2026-02-01', ordenTemporal: '2', correlativoNum: 0, correlativoFijo: false, codigo: '' },
        { id: 'c', fecha: '2026-03-01', ordenTemporal: '3', correlativoNum: 0, correlativoFijo: false, codigo: '' },
        { id: 'd', fecha: '2026-04-01', ordenTemporal: '4', correlativoNum: 0, correlativoFijo: false, codigo: '' },
      ],
      'SRV',
      new Map([['d', 2]]),
    );
    expect(reubicados.map((r) => `${r.id}:${r.codigo}`)).toEqual([
      'a:SRV-001',
      'd:SRV-002',
      'b:SRV-003',
      'c:SRV-004',
    ]);

    // 4. Previsualización al cargar un registro anterior reporta desplazados
    const prev = previsualizarCorrelativoNuevo(col.mantenimientos, 'SRV', '2025-12-01', new Map());
    expect(prev).toEqual({ codigoAsignado: 'SRV-001', numeroAsignado: 1, desplazados: 3 });
  });

  it('busca por número de código SRV/COD y por cualquier característica del equipo o registro', () => {
    const ctx = crearContextoBase();
    // Buscar por código exacto SRV-002 (pertenece a eq-2 ENCAVA)
    const porCodigo = ensamblarFichasReporteDinamico(ctx, {
      ...FILTRO_REPORTE_DINAMICO_INICIAL,
      tipoReporte: 'mantenimiento_servicio',
      alcance: 'todos',
      busqueda: 'SRV-002',
    });
    expect(porCodigo).toHaveLength(1);
    expect(porCodigo[0].equipo.id).toBe('eq-2');

    // Buscar multi-término combinando característica del equipo (marca + año) + característica del pago (NEVP)
    const porCaracteristicas = ensamblarFichasReporteDinamico(ctx, {
      ...FILTRO_REPORTE_DINAMICO_INICIAL,
      tipoReporte: 'repuestos_insumos',
      alcance: 'todos',
      busqueda: 'COD-001 TOYOTA 2022 GOMA NEVP',
    });
    expect(porCaracteristicas).toHaveLength(1);
    expect(porCaracteristicas[0].repuestos[0].codigo).toBe('COD-001');

    // Buscar por serial del equipo
    const porSerial = ensamblarFichasReporteDinamico(ctx, {
      ...FILTRO_REPORTE_DINAMICO_INICIAL,
      tipoReporte: 'mantenimiento_servicio',
      alcance: 'todos',
      busqueda: 'LVAV2MBB3',
    });
    expect(porSerial).toHaveLength(1);
    expect(porSerial[0].equipo.id).toBe('eq-2');
  });

  it('genera PDF de MANTENIMIENTO Y SERVICIO con código SRV-001, placa, solicitante, analista, comprobante y próximo mantenimiento', async () => {
    const ctx = crearContextoBase();
    const fichas = ensamblarFichasReporteDinamico(ctx, {
      ...FILTRO_REPORTE_DINAMICO_INICIAL,
      tipoReporte: 'mantenimiento_servicio',
      alcance: 'equipo',
      equipoId: 'eq-1',
      fechaProximoManual: '2026-12-30',
    });
    await generarReporteDinamicoBitacoraPdf({
      tipoReporte: 'mantenimiento_servicio',
      fichas,
      subtituloFiltros: 'MACHITO BLANCO · Todo el historial',
    });
    const [doc, nombre] = vi.mocked(previewPdf).mock.lastCall!;
    const out = pdfTexto(doc as unknown as { output: (t: 'arraybuffer') => ArrayBuffer });
    for (const esperado of [
      'SRV-001',
      'MACHITO BLANCO',
      'AM643MA',
      'REPARACIÓN',
      'RECONSTRUCCIÓN DE CAJA DE CAMBIOS',
      'JOSE GREGORIO TORRES LOZADA',
      'JAVIER PEREZ',
      'ID Binance NEVP',
      'factura-0052.jpeg',
      'PRÓXIMO MANTENIMIENTO: 30/12/2026',
    ]) {
      expect(out).toContain(esperado);
    }
    expect(nombre).toContain('Mantenimiento y Servicio');
  });

  it('genera PDF de REPUESTOS E INSUMOS estilo factura con código COD-001, proveedor, ítems y totales', async () => {
    const ctx = crearContextoBase();
    const fichas = ensamblarFichasReporteDinamico(ctx, {
      ...FILTRO_REPORTE_DINAMICO_INICIAL,
      tipoReporte: 'repuestos_insumos',
      alcance: 'equipo',
      equipoId: 'eq-1',
    });
    await generarReporteDinamicoBitacoraPdf({
      tipoReporte: 'repuestos_insumos',
      fichas,
      subtituloFiltros: 'MACHITO BLANCO · Todo el historial',
    });
    const [doc, nombre] = vi.mocked(previewPdf).mock.lastCall!;
    const out = pdfTexto(doc as unknown as { output: (t: 'arraybuffer') => ArrayBuffer });
    for (const esperado of [
      'COD-001',
      'MACHITO BLANCO',
      'AM643MA',
      '- GOMA DE PANEL',
      'REPUESTOS GUAYANA C.A.',
      'ID Binance NEVP',
      'TOTAL REPUESTOS E INSUMOS',
    ]) {
      expect(out).toContain(esperado);
    }
    expect(nombre).toContain('Repuestos e Insumos');
  });

  it('soporta campos completos de Drive: doble moneda ($ y Bs), N° factura, Km al servicio, categoría/marca y totales consolidados', () => {
    const ctx = crearContextoBase();
    (ctx.equipos[0] as MaquinariaEquipo & { motor_serial?: string }).motor_serial = 'KW162FMJ*H5M84918*';
    ctx.historicos = [
      {
        id: 'h-drv-1',
        tipo_reporte: 'mantenimiento_servicio',
        equipo_id: 'eq-1',
        fecha: '2026-11-23',
        tipo_mantenimiento: 'PREVENTIVO',
        servicio_realizado: 'Cambio de aceite',
        taller_o_mecanico: 'Motos Guayana RR, C.A',
        costo: 25,
        costo_bs: 22995.5,
        moneda: 'USD',
        kilometraje: 7976.5,
        numero_factura: '3374',
        numero_comprobante: '36690608',
      },
      {
        id: 'h-drv-2',
        tipo_reporte: 'repuestos_insumos',
        equipo_id: 'eq-1',
        fecha: '2026-11-02',
        proveedor: 'Corporacion Motorie',
        costo: 19,
        costo_bs: 135153.05,
        moneda: 'USD',
        numero_factura: '95',
        numero_comprobante: '37428372',
        items: [
          {
            descripcion: 'Lubricante p/cadena c4 motul',
            categoria: 'Lubricantes',
            marca: 'Motul',
            numeroFactura: '95',
            cantidad: 1,
            unidad: 'UND',
            precioUnitario: 19,
            subtotal: 19,
            moneda: 'USD',
          },
        ],
      },
    ];

    const fichasMant = ensamblarFichasReporteDinamico(ctx, {
      ...FILTRO_REPORTE_DINAMICO_INICIAL,
      tipoReporte: 'mantenimiento_servicio',
      alcance: 'todos',
      busqueda: '3374 KW162FMJ',
    });
    expect(fichasMant).toHaveLength(1);
    const regMant = fichasMant[0].mantenimientos[0];
    expect(regMant.numeroFactura).toBe('3374');
    expect(regMant.kilometraje).toBe(7976.5);
    expect(regMant.costoServicio).toBe(25);
    expect(regMant.costoServicioBs).toBe(22995.5);
    expect(fichasMant[0].totalesMantPorMoneda).toEqual({ USD: 25, Bs: 22995.5 });

    const fichasRep = ensamblarFichasReporteDinamico(ctx, {
      ...FILTRO_REPORTE_DINAMICO_INICIAL,
      tipoReporte: 'repuestos_insumos',
      alcance: 'todos',
      busqueda: 'Motul Lubricantes 37428372',
    });
    expect(fichasRep).toHaveLength(1);
    const regRep = fichasRep[0].repuestos[0];
    expect(regRep.numeroFactura).toBe('95');
    expect(regRep.total).toBe(19);
    expect(regRep.totalBs).toBe(135153.05);
    expect(regRep.items[0].categoria).toBe('Lubricantes');
    expect(regRep.items[0].marca).toBe('Motul');
    expect(fichasRep[0].totalesConsolidadosPorMoneda).toEqual({ USD: 19, Bs: 135153.05 });
  });
});
