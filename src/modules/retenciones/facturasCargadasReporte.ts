import { diaVE } from '@/modules/tesoreria/tasas.repository';
import { esEmpresaPrincipal, esIdEmpresaPrincipal, ID_EMPRESA_PRINCIPAL } from './empresaActual';
import type { FacturaBuzon } from './facturasBuzon.repository';
import { ordenarCargasBuzon } from './mesesBuzon';
import type { TablaReporte } from './reportesRetenciones';

export function facturasCargadasMes(filas: readonly FacturaBuzon[], mes: string, empresaId?: string | null): FacturaBuzon[] {
  return ordenarCargasBuzon(filas, mes)
    .filter((f) => !empresaId || (
      esEmpresaPrincipal({ id: empresaId })
        ? (esEmpresaPrincipal({ id: f.empresaId || ID_EMPRESA_PRINCIPAL }) || esIdEmpresaPrincipal(f.empresaId || ID_EMPRESA_PRINCIPAL))
        : f.empresaId === empresaId
    ));
}

export function tablaFacturasCargadas(filas: readonly FacturaBuzon[]): TablaReporte {
  const estados = { recibida: 'Recibida', en_revision: 'En revisión', retenida: 'Retención hecha', descartada: 'Descartada' };
  return {
    encabezados: ['Carga (VE)', 'Fecha factura', 'Empresa', 'Proveedor', 'RIF', 'Factura', 'Control', 'Moneda', 'Total factura', 'Estado'],
    filas: filas.map((f) => [
      diaVE(f.createdAt),
      f.facturaFecha || '',
      f.empresaNombre,
      f.proveedorNombre,
      f.proveedorRif,
      f.facturaNumero,
      f.facturaControl || '',
      f.moneda,
      f.montoTotal,
      estados[f.estatus],
    ]),
    numeros: [8],
    totales: [],
  };
}

export function totalizarFacturasBuzon(facs: readonly FacturaBuzon[]) {
  const vigentes = facs.filter((f) => f.estatus !== 'descartada');
  const bs = vigentes.reduce((s, f) => s + (Number(f.montoBs) || 0), 0);
  const todasConUsd = vigentes.every((f) => f.montoUsd != null);
  const usd = todasConUsd ? vigentes.reduce((s, f) => s + (Number(f.montoUsd) || 0), 0) : null;
  return { bs, usd, vigentes: vigentes.length };
}
