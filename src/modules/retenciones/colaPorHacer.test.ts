import { describe, expect, it } from 'vitest';
import { construirColaPorHacer, desglosarColaParaRegistro } from './colaPorHacer';
import type { Orden } from '@/shared/lib/types';
import type { FacturaBuzon } from './facturasBuzon.repository';
import type { FacturaDeOrigen } from '@/modules/libroFiscal/documentosOrigen.repository';
import type { RetencionItem } from './retenciones.repository';

// Fórmulas mínimas para mock
function mockOrden(id: string, over: Partial<Orden> = {}): Orden {
  return {
    id,
    codigo: `ORD-${id}`,
    oc_codigo: `OC-${id}`,
    proveedor_id: 'prov-1',
    solicitante_email: 'test@example.com',
    items: [],
    historial: [],
    total: 100,
    total_moneda: 'USD',
    estado: 'recibida',
    created_at: '2026-11-10T10:00:00Z',
    ...over,
  };
}

function mockBuzon(id: string, over: Partial<FacturaBuzon> = {}): FacturaBuzon {
  return {
    id,
    empresaId: 'empresa-mgg',
    empresaNombre: 'Mineral Group Guayana',
    tipoDocumento: 'factura',
    proveedorNombre: 'Proveedor Buzon',
    proveedorRif: 'J-12345678-0',
    facturaNumero: 'FAC-001',
    facturaControl: 'CTRL-001',
    facturaFecha: '2026-11-10',
    montoTotal: 250,
    moneda: 'USD',
    tasa: null,
    montoBs: 0,
    descripcion: 'Compra de insumos',
    observaciones: null,
    estatus: 'recibida',
    adjuntos: [{ id: 'adj-b1', facturaId: id, nombreOriginal: 'factura.pdf', path: 'buzon/factura.pdf', tamanoBytes: 1024, mimeType: 'application/pdf', tipo: 'pdf', createdAt: '2026-11-10' }],
    createdBy: 'user@test.com',
    createdAt: '2026-11-10T12:00:00Z',
    updatedAt: null,
    ...over,
  };
}

function mockFacturaOrigen(id: string, over: Partial<FacturaDeOrigen> = {}): FacturaDeOrigen {
  return {
    adjuntoId: `adj-${id}`,
    modulo: 'orden_factura',
    origen: { tipo: 'oc', id },
    bucket: 'compras-oc',
    path: `${id}/facturas/f.pdf`,
    nombre: 'f.pdf',
    contentType: 'application/pdf',
    subidoPor: 'compras@test.com',
    subidoEn: '2026-11-11T10:00:00Z',
    registrado: false,
    documentos: [],
    esFactura: true,
    ...over,
  };
}

describe('construirColaPorHacer · Rediseño de Retenciones (Etapa 1)', () => {
  const registradasVacias = new Map();
  const practicaDefecto = new Set(['iva', 'islr'] as const);

  it('el buzón conserva decisiones parciales y sale de la cola al resolver todos los impuestos', () => {
    const crear = (tipos: string[]) => construirColaPorHacer({
      empresaId: 'empresa-mgg', esGt: true, facturasBuzon: [mockBuzon('b-1')],
      facturasCompras: [], pendientesOrdenes: [], soportesFisicos: {},
      registradas: new Map([['buzon-b-1', new Set(tipos)]]),
      practica: new Set(['islr', 'municipal']),
    });
    expect(crear(['islr'])[0].impuestosPendientes).toEqual(['municipal']);
    expect(crear(['islr', 'municipal'])).toEqual([]);
  });

  describe('Regla estricta: Sin archivo adjunto no hay retención', () => {
    it('excluye órdenes que no tienen archivo de factura adjunto', () => {
      const sinArchivo: RetencionItem = {
        orden: mockOrden('oc-sin-archivo', { tipo: 'servicio', factura_recepcion_path: null }),
        proveedorNombre: 'Proveedor Sin Archivo',
      };
      const conArchivo: RetencionItem = {
        orden: mockOrden('oc-con-archivo', {
          tipo: 'servicio',
          factura_recepcion_path: 'oc-con-archivo/factura-recepcion-f.pdf',
          factura_recepcion_nombre: 'f.pdf',
        }),
        proveedorNombre: 'Proveedor Con Archivo',
      };

      const cola = construirColaPorHacer({
        empresaId: 'empresa-mgg',
        esGt: true,
        facturasBuzon: [],
        facturasCompras: [],
        pendientesOrdenes: [sinArchivo, conArchivo],
        registradas: registradasVacias,
        practica: practicaDefecto,
      });

      expect(cola).toHaveLength(1);
      expect(cola[0].codigo).toBe('OC-oc-con-archivo');
      expect(cola[0].archivoNombre).toBe('f.pdf');
    });

    it('excluye facturas de buzón que no tienen adjuntos', () => {
      const buzonSinAdjuntos = mockBuzon('b-vacio', { adjuntos: [] });
      const buzonConAdjuntos = mockBuzon('b-con-adjunto');

      const cola = construirColaPorHacer({
        empresaId: 'empresa-mgg',
        esGt: true,
        facturasBuzon: [buzonSinAdjuntos, buzonConAdjuntos],
        facturasCompras: [],
        pendientesOrdenes: [],
        registradas: registradasVacias,
        practica: practicaDefecto,
      });

      expect(cola).toHaveLength(1);
      expect(cola[0].id).toBe('buzon-b-con-adjunto');
    });

    it('incluye siempre facturas válidas de Compras (todas traen adjuntoId y path)', () => {
      const fc = mockFacturaOrigen('oc-compras-1');
      const cola = construirColaPorHacer({
        empresaId: 'empresa-mgg',
        esGt: true,
        facturasBuzon: [],
        facturasCompras: [fc],
        pendientesOrdenes: [],
        registradas: registradasVacias,
        practica: practicaDefecto,
      });

      expect(cola).toHaveLength(1);
      expect(cola[0].origen).toBe('compras_archivo');
      expect(cola[0].archivoNombre).toBe('f.pdf');
    });
  });

  describe('Regla multi-empresa: cola independiente por empresa', () => {
    it('para MGG: muestra facturas de buzón de MGG y compras de MGG, pero no de filiales', () => {
      const buzonMgg = mockBuzon('b-gt', { empresaId: 'empresa-mgg' });
      const buzonFilial = mockBuzon('b-filial', { empresaId: 'empresa-filial-1' });
      const fcMgg = mockFacturaOrigen('oc-gt');

      const cola = construirColaPorHacer({
        empresaId: 'empresa-mgg',
        esGt: true,
        facturasBuzon: [buzonMgg, buzonFilial],
        facturasCompras: [fcMgg],
        pendientesOrdenes: [],
        registradas: registradasVacias,
        practica: practicaDefecto,
      });

      const ids = cola.map((x) => x.id);
      expect(ids).toContain('buzon-b-gt');
      expect(ids).toContain('compras-adj-oc-gt');
      expect(ids).not.toContain('buzon-b-filial');
    });

    it('para empresa filial: muestra solo facturas de buzón de esa filial, sin compras ni órdenes de MGG', () => {
      const buzonMgg = mockBuzon('b-gt', { empresaId: 'empresa-mgg' });
      const buzonFilial1 = mockBuzon('b-filial1', { empresaId: 'empresa-filial-1' });
      const buzonFilial2 = mockBuzon('b-filial2', { empresaId: 'empresa-filial-2' });
      const fcMgg = mockFacturaOrigen('oc-gt');
      const ordenMgg: RetencionItem = {
        orden: mockOrden('oc-gt-orden', { factura_recepcion_path: 'oc-gt-orden/factura.pdf' }),
        proveedorNombre: 'Prov MGG',
      };

      const cola = construirColaPorHacer({
        empresaId: 'empresa-filial-1',
        esGt: false,
        facturasBuzon: [buzonMgg, buzonFilial1, buzonFilial2],
        facturasCompras: [fcMgg],
        pendientesOrdenes: [ordenMgg],
        registradas: registradasVacias,
        practica: practicaDefecto,
      });

      expect(cola).toHaveLength(1);
      expect(cola[0].id).toBe('buzon-b-filial1');
      expect(cola[0].empresaId).toBe('empresa-filial-1');
    });
  });

  describe('Deduplicación entre archivo de Compras y orden de recepción', () => {
    it('no duplica una orden si ya está listada como archivo de Compras', () => {
      const ordenId = 'oc-compartida';
      const fc = mockFacturaOrigen(ordenId, { origen: { tipo: 'oc', id: ordenId } });
      const ordenItem: RetencionItem = {
        orden: mockOrden(ordenId, {
          factura_recepcion_path: `${ordenId}/recepcion.pdf`,
          factura_recepcion_nombre: 'recepcion.pdf',
        }),
        proveedorNombre: 'Proveedor Compartido',
      };

      const cola = construirColaPorHacer({
        empresaId: 'empresa-mgg',
        esGt: true,
        facturasBuzon: [],
        facturasCompras: [fc],
        pendientesOrdenes: [ordenItem],
        registradas: registradasVacias,
        practica: practicaDefecto,
      });

      expect(cola).toHaveLength(1);
      expect(cola[0].origen).toBe('compras_archivo');
      expect(cola[0].id).toBe(`compras-${fc.adjuntoId}`);
    });
  });

  describe('Filtro por estatus de Buzón', () => {
    it('solo incluye facturas de buzón con estatus recibida o en_revision', () => {
      const recibida = mockBuzon('b-recibida', { estatus: 'recibida' });
      const enRevision = mockBuzon('b-revision', { estatus: 'en_revision' });
      const retenida = mockBuzon('b-retenida', { estatus: 'retenida' });
      const descartada = mockBuzon('b-descartada', { estatus: 'descartada' });

      const cola = construirColaPorHacer({
        empresaId: 'empresa-mgg',
        esGt: true,
        facturasBuzon: [recibida, enRevision, retenida, descartada],
        facturasCompras: [],
        pendientesOrdenes: [],
        registradas: registradasVacias,
        practica: practicaDefecto,
      });

      const ids = cola.map((x) => x.id);
      expect(ids).toContain('buzon-b-recibida');
      expect(ids).toContain('buzon-b-revision');
      expect(ids).not.toContain('buzon-b-retenida');
      expect(ids).not.toContain('buzon-b-descartada');
    });
  });

  describe('Resolución de orden asociada y soporte físico', () => {
    it('resuelve orden padre desde todasOrdenes aunque no esté en pendientesOrdenes', () => {
      const fc = mockFacturaOrigen('oc-resuelto');
      const ordenResuelta: RetencionItem = {
        orden: mockOrden('oc-resuelto', {
          oc_codigo: 'OC-2026-0999',
          total: 450,
          total_moneda: 'USD',
          iva_monto: 50,
        }),
        proveedorNombre: 'DISTRIBUIDORA REAL, C.A',
      };

      const cola = construirColaPorHacer({
        empresaId: 'empresa-mgg',
        esGt: true,
        facturasBuzon: [],
        facturasCompras: [fc],
        pendientesOrdenes: [], // Vacío en pendientes
        todasOrdenes: [ordenResuelta], // Resuelto
        registradas: registradasVacias,
        practica: practicaDefecto,
      });

      expect(cola).toHaveLength(1);
      expect(cola[0].codigo).toBe('OC-2026-0999');
      expect(cola[0].proveedorNombre).toBe('DISTRIBUIDORA REAL, C.A');
      expect(cola[0].total).toBe(450);
      expect(cola[0].ivaMonto).toBe(50);
      expect(cola[0].rawOrdenItem).toBeDefined();
    });

    it('excluye órdenes canceladas o desistidas de la cola por hacer', () => {
      const fc = mockFacturaOrigen('oc-cancelada');
      const ordenCancelada: RetencionItem = {
        orden: mockOrden('oc-cancelada', { estado: 'cancelada' }),
        proveedorNombre: 'Proveedor Cancelado',
      };

      const cola = construirColaPorHacer({
        empresaId: 'empresa-mgg',
        esGt: true,
        facturasBuzon: [],
        facturasCompras: [fc],
        pendientesOrdenes: [],
        todasOrdenes: [ordenCancelada],
        registradas: registradasVacias,
        practica: practicaDefecto,
      });

      expect(cola).toHaveLength(0);
    });

    it('asigna el soporte físico correspondiente según soportesFisicos', () => {
      const fc = mockFacturaOrigen('oc-con-fisico');
      const cola = construirColaPorHacer({
        empresaId: 'empresa-mgg',
        esGt: true,
        facturasBuzon: [],
        facturasCompras: [fc],
        pendientesOrdenes: [],
        registradas: registradasVacias,
        practica: practicaDefecto,
        soportesFisicos: {
          [`compras-${fc.adjuntoId}`]: {
            recibido: true,
            entregadoPor: 'Kelvin Peña',
            recibidoEn: '2026-11-25T10:00:00Z',
          },
        },
      });

      expect(cola).toHaveLength(1);
      expect(cola[0].soporteFisico?.recibido).toBe(true);
      expect(cola[0].soporteFisico?.entregadoPor).toBe('Kelvin Peña');
    });

    it('desglosarColaParaRegistro incluye solo OC y buzón excluyendo compras directas y servicios directos con conteo 1:1', () => {
      const directosExtra = new Map([
        ['cd-1', { id: 'cd-1', codigo: 'CD-2026-0010', proveedorId: 'prov-cd', proveedorNombre: 'Ferretería Uno', moneda: 'USD' as const, total: 120 }],
        ['sd-1', { id: 'sd-1', codigo: 'SD-2026-0005', proveedorId: 'prov-sd', proveedorNombre: 'Taller Dos', moneda: 'Bs' as const, total: 4500 }],
      ]);
      const cola = construirColaPorHacer({
        empresaId: 'empresa-mgg',
        esGt: true,
        facturasBuzon: [mockBuzon('buz-1')],
        facturasCompras: [
          mockFacturaOrigen('cd-1', {
            adjuntoId: 'adj-cd-1',
            origen: { tipo: 'compra_directa', id: 'cd-1' },
            nombre: 'fact_cd.pdf',
          }),
          mockFacturaOrigen('sd-1', {
            adjuntoId: 'adj-sd-1',
            origen: { tipo: 'servicio_directo', id: 'sd-1' },
            nombre: 'fact_sd.pdf',
          }),
        ],
        pendientesOrdenes: [{
          orden: mockOrden('oc-1', { tipo: 'servicio', factura_recepcion_path: 'oc-1/rec.pdf', factura_recepcion_nombre: 'rec.pdf' }),
          proveedorNombre: 'Proveedor OC',
        }],
        directosExtra,
        registradas: registradasVacias,
        practica: practicaDefecto,
      });

      const { comprasYServicios, buzon } = desglosarColaParaRegistro(cola, directosExtra);

      expect(buzon).toHaveLength(1);
      expect(comprasYServicios).toHaveLength(1);
      expect(comprasYServicios.length + buzon.length).toBe(cola.length);
      expect(comprasYServicios.map((x) => x.docKind)).toEqual(['oc']);
      expect(comprasYServicios[0]).toMatchObject({ docId: 'oc-1', etiquetaTipo: 'OC' });
    });

    it('incluye OCs con factura en facturas_almacen, factura_path de compras y facturas_delivery (excluyendo soportes de Tesorería)', () => {
      const cola = construirColaPorHacer({
        empresaId: 'empresa-mgg',
        esGt: true,
        facturasBuzon: [],
        facturasCompras: [],
        pendientesOrdenes: [
          {
            orden: mockOrden('oc-almacen', { tipo: 'servicio',
              factura_recepcion_path: null,
              facturas_almacen: [{ path: 'oc-almacen/fac-alm.jpg', filename: 'fac-alm.jpg' }],
            }),
            proveedorNombre: 'Prov Almacén',
          },
          {
            orden: mockOrden('oc-compras-path', { tipo: 'servicio',
              factura_recepcion_path: null,
              factura_path: 'oc-compras-path/fact-final.pdf',
              factura_nombre: 'fact-final.pdf',
              historial: [{ evento: 'finalizada', factura_path: 'oc-compras-path/fact-final.pdf' }] as any,
            }),
            proveedorNombre: 'Prov Compras',
          },
          {
            orden: mockOrden('oc-pago-tesoreria', { tipo: 'servicio',
              factura_recepcion_path: null,
              factura_path: 'oc-pago-tesoreria/pago-123.pdf',
              historial: [{ evento: 'pagada', comprobante_path: 'oc-pago-tesoreria/pago-123.pdf' }] as any,
            }),
            proveedorNombre: 'Prov Solo Pago Tesorería',
          },
          {
            orden: mockOrden('oc-delivery', { tipo: 'servicio',
              factura_recepcion_path: null,
              facturas_delivery: [{ path: 'oc-delivery/foto.jpg', filename: 'foto.jpg', tipo: 'factura', quien: 'Chofer' }],
            }),
            proveedorNombre: 'Prov Delivery',
          },
          {
            orden: mockOrden('oc-historica-path', { tipo: 'servicio',
              factura_recepcion_path: null,
              factura_path: 'oc-historica-path/fact.pdf',
              pagada_en: '2026-10-15T12:00:00Z',
            }),
            proveedorNombre: 'Prov Histórica',
          },
        ],
        registradas: registradasVacias,
        practica: practicaDefecto,
      });

      expect(cola.map((i) => i.id)).toEqual(['orden-oc-almacen', 'orden-oc-compras-path', 'orden-oc-delivery', 'orden-oc-historica-path']);
      expect(cola.find((i) => i.id === 'orden-oc-delivery')?.archivoBucket).toBe('delivery-fotos');
      expect(cola.find((i) => i.id === 'orden-oc-almacen')?.archivoBucket).toBe('compras-oc');
      expect(cola.find((i) => i.id === 'orden-oc-historica-path')?.archivoBucket).toBe('compras-oc');
    });

    it('propaga analistaRaw desde subidoPor en OC y excluye CD/SD incluso con directosExtra', () => {
      const fcOc = mockFacturaOrigen('oc-ana', {
        adjuntoId: 'adj-oc-ana',
        subidoPor: 'comprasanalista9@gmail.com',
      });
      const fcCompra = mockFacturaOrigen('cd-ana', {
        adjuntoId: 'adj-cd-ana',
        modulo: 'compra' as any,
        origen: { tipo: 'compra_directa', id: 'cd-ana' },
      });
      const fcServ = mockFacturaOrigen('sd-ana', {
        adjuntoId: 'adj-sd-ana',
        modulo: 'servicio' as any,
        origen: { tipo: 'servicio_directo', id: 'sd-ana' },
      });
      const directosExtra = new Map([
        ['cd-ana', { id: 'cd-ana', codigo: 'CD-9', proveedorNombre: 'Prov CD', moneda: 'USD' as const, total: 50, actor: 'comprasanalista9@gmail.com', actorNombre: 'KELVIN PEÑA' }],
        ['sd-ana', { id: 'sd-ana', codigo: 'SD-9', proveedorNombre: 'Prov SD', moneda: 'USD' as const, total: 80, actor: 'asistentecomprasgt2@gmail.com', actorNombre: null }],
      ]);

      const cola = construirColaPorHacer({
        empresaId: 'empresa-mgg',
        esGt: true,
        facturasBuzon: [],
        facturasCompras: [fcOc, fcCompra, fcServ],
        pendientesOrdenes: [],
        directosExtra,
        registradas: registradasVacias,
        practica: practicaDefecto,
      });

      const { comprasYServicios } = desglosarColaParaRegistro(cola, directosExtra);
      expect(comprasYServicios).toHaveLength(1);
      expect(comprasYServicios[0].docId).toBe('oc-ana');
      expect(comprasYServicios[0].analistaRaw).toBe('comprasanalista9@gmail.com');
    });
  });
});

