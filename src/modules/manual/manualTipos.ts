export type AreaOperativa =
  | 'TODAS'
  | 'COMPRAS_DELIVERY'
  | 'FISCAL_RETENCIONES'
  | 'ALMACEN_TRASLADOS'
  | 'MINERAL_FUNDICION'
  | 'COMBUSTIBLE_FLOTA'
  | 'TESORERIA_CONTABILIDAD'
  | 'RRHH_NOMINA'
  | 'SISTEMA_CONFIG';

export interface AreaInfo {
  id: AreaOperativa;
  label: string;
  descripcion: string;
}

export const AREAS_OPERATIVAS: AreaInfo[] = [
  { id: 'TODAS', label: 'Todo el sistema', descripcion: 'Todas las áreas operativas de MGG' },
  {
    id: 'FISCAL_RETENCIONES',
    label: '🧾 Retenciones y Conciliación',
    descripcion: 'IVA, ISLR, ISAE Caroní, Buzón Móvil, Reintegros, Libro Fiscal y Conciliación',
  },
  {
    id: 'COMPRAS_DELIVERY',
    label: '🛒 Compras, SP y Delivery',
    descripcion: 'Solicitudes de pedido, cotizaciones, órdenes de compra multi-proveedor y delivery',
  },
  {
    id: 'MINERAL_FUNDICION',
    label: '🔥 Recepciones, Fundición y Acopio',
    descripcion: 'Recepciones de casiterita por centro, fundición, refinación y cajas de costo',
  },
  {
    id: 'ALMACEN_TRASLADOS',
    label: '📦 Inventario y Traslados',
    descripcion: 'Inventario Matanza, depósito, almacenes por sede y salidas/traslados',
  },
  {
    id: 'COMBUSTIBLE_FLOTA',
    label: '🚜 Combustible, Flota y Choferes',
    descripcion: 'Surtidor de gasoil, mermas, maquinaria, órdenes de servicio y choferes',
  },
  {
    id: 'TESORERIA_CONTABILIDAD',
    label: '💵 Tesorería, Ventas y Contabilidad',
    descripcion: 'Cuentas bancarias, tasas BCV/feriados SUDEBAN, ventas, permutas y libros',
  },
  {
    id: 'RRHH_NOMINA',
    label: '👥 RRHH, Cocina y Asignaciones',
    descripcion: 'Personal, carnets QR, nómina, alimentación y asignación de implementos',
  },
  {
    id: 'SISTEMA_CONFIG',
    label: '⚙️ Usuarios, Auditoría y Sistema',
    descripcion: 'Roles, vistas teléfono, ayudas contextuales, auditoría y respaldo SQL',
  },
];

export interface PasoGuia {
  numero: number;
  titulo: string;
  detalle: string;
  boton?: string;
  ruta?: string;
}

export interface GuiaPasoAPaso {
  id: string;
  titulo: string;
  area: AreaOperativa;
  rolRequerido: string;
  rutaMenu: string;
  rutaDirecta?: string;
  resumen: string;
  pasos: PasoGuia[];
  resultado: string;
  revertir: string;
  palabrasClave: string[];
}

export interface PreguntaFrecuente {
  id: string;
  pregunta: string;
  area: AreaOperativa;
  respuestaCorta: string;
  causaRaiz: string;
  accionSolucion: string;
  rutaRecomendada?: string;
  textoRuta?: string;
  palabrasClave: string[];
}
