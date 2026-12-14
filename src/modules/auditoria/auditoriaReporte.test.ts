import { describe, expect, it, vi } from 'vitest';

vi.mock('@/shared/lib/supabase', () => ({ supabase: {} }));

import { moduloDe, type AuditoriaEvento } from './auditoria.repository';
import {
  construirFilasReporteAuditoria,
  filtrarEventosAuditoria,
  resumirAcciones,
} from './auditoriaReporte';
import type { SesionRow } from '@/modules/usuarios/actividadUsuarios';

const EVENTOS: AuditoriaEvento[] = [
  {
    id: 1,
    at: '2026-12-14T13:10:00Z',
    user_id: 'u-ana',
    email: 'ana@gt.com',
    nombre: 'ANA PÉREZ',
    tabla: 'ordenes',
    accion: 'insert',
    entidad_id: 'ord-1',
    etiqueta: 'SP-2026-0775',
    cambios: null,
  },
  {
    id: 2,
    at: '2026-12-14T14:20:00Z',
    user_id: 'u-ana',
    email: 'ana@gt.com',
    nombre: 'ANA PÉREZ',
    tabla: 'retenciones',
    accion: 'update',
    entidad_id: 'ret-1',
    etiqueta: '20261200000010',
    cambios: { monto: [100, 150] },
  },
  {
    id: 3,
    at: '2026-12-13T16:00:00Z',
    user_id: 'u-luis',
    email: 'luis@gt.com',
    nombre: 'LUIS GÓMEZ',
    tabla: 'maquinaria_equipos',
    accion: 'delete',
    entidad_id: 'eq-9',
    etiqueta: 'CAT-320',
    cambios: null,
  },
];

const SESIONES: SesionRow[] = [
  {
    id: 's-1',
    user_id: 'u-ana',
    email: 'ana@gt.com',
    nombre: 'ANA PÉREZ',
    inicio: '2026-12-14T13:00:00Z',
    ultimo_latido: '2026-12-14T14:30:00Z',
    duracionMin: 90,
    conectado: true,
  },
];

describe('auditoriaReporte · filtros, agrupación y exportación dinámica', () => {
  it('mapea las tablas de retenciones al módulo Retenciones legible', () => {
    expect(moduloDe('retenciones')).toEqual({ modulo: 'Retenciones', icono: '🧾' });
    expect(moduloDe('retencion_facturas_externas')).toEqual({ modulo: 'Retenciones', icono: '🧾' });
  });

  it('filtra por usuario, módulo, acción y texto libre combinados', () => {
    expect(filtrarEventosAuditoria(EVENTOS, { usuarios: ['u-ana'] })).toHaveLength(2);
    expect(filtrarEventosAuditoria(EVENTOS, { modulos: ['Retenciones'] })).toHaveLength(1);
    expect(filtrarEventosAuditoria(EVENTOS, { acciones: ['delete'] })).toHaveLength(1);
    expect(filtrarEventosAuditoria(EVENTOS, { texto: 'SP-2026-0775' })).toHaveLength(1);
    expect(filtrarEventosAuditoria(EVENTOS, { usuarios: ['u-ana'], modulos: ['Pedidos / Compras'], acciones: ['insert'] })).toHaveLength(1);
  });

  it('resume creaciones, ediciones y eliminaciones con conteo de usuarios y módulos', () => {
    expect(resumirAcciones(EVENTOS)).toEqual({
      total: 3,
      creaciones: 1,
      ediciones: 1,
      eliminaciones: 1,
      usuariosDistintos: 2,
      modulosDistintos: 3,
    });
  });

  it('construye filas en los modos detallado, usuario, modulo, accion, dia y tabla', () => {
    const det = construirFilasReporteAuditoria('detallado', EVENTOS, SESIONES);
    expect(det).toHaveLength(3);
    expect(det[1].detalle).toContain('monto: 100 → 150');

    // Filtra IDs/rutas internas y formatea estados y timestamps a lenguaje humano
    const detLegible = construirFilasReporteAuditoria('detallado', [
      {
        id: 99,
        at: '2026-12-14T15:18:14Z',
        user_id: 'u-ana',
        email: 'ana@gt.com',
        nombre: 'ANA PÉREZ',
        tabla: 'ordenes',
        accion: 'update',
        entidad_id: 'ord-99',
        etiqueta: 'OC-2026-0350',
        cambios: {
          caja_id: [null, 'c4516e9d-793b-410c-9305-969f10491f12'],
          factura_path: [null, 'c77c51fd/fac.jpg'],
          factura_nombre: [null, 'OC-2026-0350.jpeg'],
          estado: ['oc_aprobada', 'pagada'],
        },
      },
    ], SESIONES);
    expect(detLegible[0].detalle).toContain('factura adjunta: OC-2026-0350.jpeg');
    expect(detLegible[0].detalle).toContain('estado: OC aprobada → Pagada');
    expect(detLegible[0].detalle).not.toContain('caja_id');
    expect(detLegible[0].detalle).not.toContain('c4516e9d');
    expect(detLegible[0].detalle).not.toContain('factura_path');

    const porUsuario = construirFilasReporteAuditoria('usuario', EVENTOS, SESIONES);
    expect(porUsuario[0]).toMatchObject({
      usuario: 'ANA PÉREZ',
      sesiones: 1,
      acciones: 2,
      creaciones: 1,
      ediciones: 1,
      eliminaciones: 0,
    });

    const porModulo = construirFilasReporteAuditoria('modulo', EVENTOS, SESIONES);
    expect(porModulo).toHaveLength(3);
    expect(porModulo[0].usuariosDetalle).toContain('(1)');

    const porModuloUsuario = construirFilasReporteAuditoria('modulo_usuario', EVENTOS, SESIONES);
    expect(porModuloUsuario).toHaveLength(3);
    expect(porModuloUsuario[0]).toHaveProperty('primeraAccion');
    expect(porModuloUsuario[0]).toHaveProperty('ultimaAccion');

    const porAccion = construirFilasReporteAuditoria('accion', EVENTOS, SESIONES);
    expect(porAccion.map((r) => r.accion)).toEqual(['Creó', 'Editó', 'Eliminó']);

    const porDia = construirFilasReporteAuditoria('dia', EVENTOS, SESIONES);
    expect(porDia).toHaveLength(2);

    const porTabla = construirFilasReporteAuditoria('tabla', EVENTOS, SESIONES);
    expect(porTabla).toHaveLength(3);
  });
});
