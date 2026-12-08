/* ============================================================
   MGG · Retenciones · Pestaña «Realizadas» (multiempresa + unificada)

   Reúne en una sola vista histórica por empresa todas las retenciones
   ya realizadas:
   1. Documentos/facturas con retenciones practicadas vigentes en el Libro Fiscal
      (OC, Servicios directos, Compras directas, Buzón Móvil y Manuales).
   2. Órdenes históricas de MGG finalizadas en el flujo anterior (`retencion_finalizada = true`)
      que aún no tengan líneas asociadas en el Libro Fiscal.
   3. Facturas del Buzón Móvil con estatus `retenida` de la empresa seleccionada
      que no estén ya reflejadas en el Libro Fiscal.
   ============================================================ */
import type { RetencionPracticada } from '@/modules/libroFiscal/retencionesFiscal.repository';
import type { TipoImpuesto } from '@/modules/libroFiscal/retencionesCalculo';
import { norm } from '@/shared/lib/texto';
import { esEmpresaPrincipal, esIdEmpresaPrincipal } from './empresaActual';
import type { FacturaBuzon } from './facturasBuzon.repository';
import { rotuloNumeroFactura, rotuloTipoDocumento } from './facturasBuzon.repository';
import { comprobantesDeOrden, type RetencionItem } from './retenciones.repository';
import type { DatosDirectoExtra } from '@/modules/libroFiscal/documentosOrigen.repository';

export type OrigenRealizada = 'oc' | 'servicio_directo' | 'compra_directa' | 'buzon' | 'manual';

export interface ItemRealizado {
  id: string;
  origenTipo: OrigenRealizada;
  etiquetaOrigen: string;
  codigo: string;
  codigoSecundario: string | null;
  facturaNumero: string | null;
  proveedorNombre: string;
  proveedorRif: string | null;
  moneda: 'Bs' | 'USD';
  total: number;
  totalRetenido: number;
  pagada: boolean;
  declarada: boolean;
  fechaRealizada: string;
  tipos: TipoImpuesto[];
  retenciones: RetencionPracticada[];
  ordenItem?: RetencionItem;
  buzonItem?: FacturaBuzon;
  busquedaTexto: string;
}

const ETIQUETA_ORIGEN: Record<OrigenRealizada, string> = {
  oc: 'OC',
  servicio_directo: 'Servicio',
  compra_directa: 'Compra directa',
  buzon: 'Buzón Móvil',
  manual: 'Manual',
};

function perteneceAEmpresa(empItem: string | null | undefined, empresaId: string | null, esPrinc: boolean): boolean {
  if (esPrinc) {
    return !empItem || esIdEmpresaPrincipal(empItem) || esEmpresaPrincipal({ id: empItem });
  }
  return Boolean(empresaId && empItem === empresaId);
}

function claveFactura(rif: string | null | undefined, factura: string | null | undefined): string | null {
  const f = (factura ?? '').trim().toUpperCase();
  if (!f) return null;
  const r = (rif ?? '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
  return `${r}|${f}`;
}

export function construirListaRealizadas({
  empresaId,
  esGt,
  libroPracticadas,
  hechasOrdenes,
  todasOrdenes = [],
  facturasBuzon = [],
  directosExtra,
}: {
  empresaId: string | null;
  esGt: boolean;
  libroPracticadas: RetencionPracticada[];
  hechasOrdenes: RetencionItem[];
  todasOrdenes?: RetencionItem[];
  facturasBuzon?: FacturaBuzon[];
  directosExtra?: Map<string, DatosDirectoExtra>;
}): ItemRealizado[] {
  const ordenesPorId = new Map<string, RetencionItem>();
  for (const item of [...hechasOrdenes, ...todasOrdenes]) {
    if (item?.orden?.id && !ordenesPorId.has(item.orden.id)) {
      ordenesPorId.set(item.orden.id, item);
    }
  }

  const libroEmpresa = libroPracticadas.filter(
    (r) => !r.anulada && perteneceAEmpresa(r.empresaId, empresaId, esGt),
  );

  // Agrupar líneas del Libro Fiscal por documento/origen
  const grupos = new Map<string, RetencionPracticada[]>();
  for (const r of libroEmpresa) {
    const clave = r.documentoId
      ? `doc:${r.documentoId}`
      : (r.docKind !== 'manual' && r.docId)
        ? `${r.docKind}:${r.docId}`
        : r.facturaNumero?.trim()
          ? `fac:${claveFactura(r.contraparteRif, r.facturaNumero) ?? r.id}`
          : `ret:${r.id}`;
    const lista = grupos.get(clave);
    if (lista) lista.push(r);
    else grupos.set(clave, [r]);
  }

  const out: ItemRealizado[] = [];
  const ordenIdsCubiertos = new Set<string>();
  const facturasBuzonCubiertas = new Set<string>();

  const buzonPorFactura = new Map<string, FacturaBuzon>();
  for (const b of facturasBuzon) {
    if (!perteneceAEmpresa(b.empresaId, empresaId, esGt)) continue;
    const cf = claveFactura(b.proveedorRif, b.facturaNumero);
    if (cf && !buzonPorFactura.has(cf)) buzonPorFactura.set(cf, b);
  }

  for (const [grupoId, rets] of grupos) {
    const base = rets[0];
    const ordenId = base.docKind === 'oc' ? base.docId : null;
    if (ordenId) ordenIdsCubiertos.add(ordenId);
    const ordenItem = ordenId ? ordenesPorId.get(ordenId) : undefined;
    const o = ordenItem?.orden;
    const directo = (base.docKind === 'compra_directa' || base.docKind === 'servicio_directo') && base.docId
      ? directosExtra?.get(base.docId)
      : undefined;
    const cf = claveFactura(base.contraparteRif, base.facturaNumero);
    const buzonMatch = cf ? buzonPorFactura.get(cf) : undefined;
    if (cf) facturasBuzonCubiertas.add(cf);

    let origenTipo: OrigenRealizada = 'manual';
    if (base.docKind === 'oc') origenTipo = 'oc';
    else if (base.docKind === 'servicio_directo') origenTipo = 'servicio_directo';
    else if (base.docKind === 'compra_directa') origenTipo = 'compra_directa';
    else if (buzonMatch || (base.observacion ?? '').includes('Buzón Móvil')) origenTipo = 'buzon';

    const codigo = base.docKind === 'oc'
      ? (o?.oc_codigo ?? o?.codigo ?? base.docCodigo ?? 'OC')
      : (base.docKind === 'servicio_directo' || base.docKind === 'compra_directa')
        ? (directo?.codigo ?? base.docCodigo ?? ETIQUETA_ORIGEN[origenTipo])
        : (base.facturaNumero ? `Factura ${base.facturaNumero}` : (base.numeroComprobante ?? 'Manual'));

    const codigoSecundario = o?.codigo ?? (base.facturaNumero ? `Fact. ${base.facturaNumero}` : null);
    const moneda: 'Bs' | 'USD' = (base.moneda === 'Bs' || o?.total_moneda === 'Bs') ? 'Bs' : 'USD';
    const total = base.facturaTotal
      ?? o?.total
      ?? directo?.total
      ?? rets.reduce((max, r) => Math.max(max, r.baseImponible + (r.impuesto ?? 0)), 0);
    const totalRetenido = Math.round(rets.reduce((s, r) => s + (r.montoRetenido || 0), 0) * 100) / 100;
    const tipos = [...new Set(rets.map((r) => r.tipo))];
    const fechaRealizada = rets
      .map((r) => r.createdAt || r.fecha || r.facturaFecha || '')
      .filter(Boolean)
      .sort()
      .reverse()[0]
      ?? o?.retencion_finalizada_en
      ?? '';

    const comprobantesNros = rets.map((r) => r.numeroComprobante ?? '').filter(Boolean).join(' ');
    const proveedorNombre = base.contraparteNombre || ordenItem?.proveedorNombre || directo?.proveedorNombre || '—';
    const proveedorRif = base.contraparteRif || directo?.proveedorRif || null;

    out.push({
      id: grupoId,
      origenTipo,
      etiquetaOrigen: ETIQUETA_ORIGEN[origenTipo],
      codigo,
      codigoSecundario,
      facturaNumero: base.facturaNumero ?? null,
      proveedorNombre,
      proveedorRif,
      moneda,
      total,
      totalRetenido,
      pagada: Boolean(o?.retencion_pagada),
      declarada: rets.every((r) => r.estado === 'declarada'),
      fechaRealizada,
      tipos,
      retenciones: rets,
      ordenItem,
      buzonItem: buzonMatch,
      busquedaTexto: norm([
        codigo,
        codigoSecundario ?? '',
        o?.oc_codigo ?? '',
        o?.codigo ?? '',
        o?.numero_administracion ?? '',
        base.facturaNumero ?? '',
        comprobantesNros,
        proveedorNombre,
        proveedorRif ?? '',
        ETIQUETA_ORIGEN[origenTipo],
      ].join(' ')),
    });
  }

  // Órdenes históricas de MGG finalizadas sin filas asociadas en `retenciones`
  if (esGt) {
    for (const item of hechasOrdenes) {
      const o = item.orden;
      if (ordenIdsCubiertos.has(o.id)) continue;
      const comps = comprobantesDeOrden(o);
      const tipos = comps.map((c) => c.tipo as TipoImpuesto);
      const codigo = o.oc_codigo ?? o.codigo ?? 'OC';
      out.push({
        id: `orden:${o.id}`,
        origenTipo: 'oc',
        etiquetaOrigen: 'OC',
        codigo,
        codigoSecundario: o.codigo ?? null,
        facturaNumero: o.factura_recepcion_nombre ?? null,
        proveedorNombre: item.proveedorNombre || '—',
        proveedorRif: null,
        moneda: o.total_moneda === 'Bs' ? 'Bs' : 'USD',
        total: o.total ?? 0,
        totalRetenido: 0,
        pagada: Boolean(o.retencion_pagada),
        declarada: false,
        fechaRealizada: o.retencion_finalizada_en ?? o.created_at ?? '',
        tipos,
        retenciones: [],
        ordenItem: item,
        busquedaTexto: norm([
          o.oc_codigo ?? '',
          o.codigo ?? '',
          o.numero_administracion ?? '',
          item.proveedorNombre ?? '',
        ].join(' ')),
      });
    }
  }

  // Facturas del Buzón Móvil marcadas como 'retenida' que aún no aparecen por número de factura en el libro
  for (const b of facturasBuzon) {
    if (b.estatus !== 'retenida') continue;
    if (!perteneceAEmpresa(b.empresaId, empresaId, esGt)) continue;
    const cf = claveFactura(b.proveedorRif, b.facturaNumero);
    if (cf && facturasBuzonCubiertas.has(cf)) continue;
    const codigo = rotuloNumeroFactura(b.facturaNumero);
    out.push({
      id: `buzon:${b.id}`,
      origenTipo: 'buzon',
      etiquetaOrigen: 'Buzón Móvil',
      codigo,
      codigoSecundario: rotuloTipoDocumento(b.tipoDocumento),
      facturaNumero: b.facturaNumero || null,
      proveedorNombre: b.proveedorNombre || '—',
      proveedorRif: b.proveedorRif || null,
      moneda: b.moneda,
      total: b.montoTotal ?? 0,
      totalRetenido: 0,
      pagada: false,
      declarada: false,
      fechaRealizada: b.facturaFecha ?? b.createdAt ?? '',
      tipos: [],
      retenciones: [],
      buzonItem: b,
      busquedaTexto: norm([
        b.facturaNumero ?? '',
        b.proveedorNombre ?? '',
        b.proveedorRif ?? '',
        b.empresaNombre ?? '',
        'Buzón Móvil',
      ].join(' ')),
    });
  }

  out.sort((a, b) => String(b.fechaRealizada).localeCompare(String(a.fechaRealizada)));
  return out;
}
