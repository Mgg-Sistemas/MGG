import { TablaIslrModal } from '@/modules/retenciones/TablaIslrModal';
import { leerIslrFiscalParaPago } from '@/modules/retenciones/islrFiscalParaPago';
import { baseIslrDeServicios, tieneServiciosIslr } from '@/modules/retenciones/baseIslrServicios';
  import { AnticipoPagoBloque } from './AnticipoPagoBloque';
import { CargaFilas, CargaModulo } from '@/shared/ui/CargaModulo';
import { CATEGORIA_SERVICIOS_TECNOLOGICOS, OPCIONES_SERVICIOS_TECNOLOGICOS, esCategoriaTecnologica, esTipoTecnologico, ERROR_TIPO_TECNOLOGICO } from './serviciosTecnologicos';
import { esServicioTecnologico } from './serviciosTecnologicos';
import { cantidadEnUso, textoCantidadCompra, usaUnidadCompra } from './unidadCompra';
import { ExcedentesRecepcion } from './ExcedentesRecepcion';
import { ReintegrosProveedor } from './ReintegrosProveedor';
import { PendientesCotizar } from './PendientesCotizar';
import { errorMarcasRecepcion, marcaCambio, textoMarcaRecepcion } from './marcaRecibida';
import type { RecepcionRenglon } from './pedidos.repository';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Modal, ConfirmDialog } from '@/shared/ui/Modal';
import { MenuAcciones } from '@/shared/ui/MenuAcciones';
import './compras-listas.css';
import { errorMotivoCambio, lineaCambioProveedor, lineaReaperturaOc } from './cambioProveedor';
import { textoOrdenAprobacion, textoOrdenPago, type CotizacionMensaje } from './ordenPagoTxt';
import { montoFinalOferta } from './score';
import { MensajeWhatsappModal } from './MensajeWhatsappModal';
import { mensajeConfirmarRetiro, puedeMostrarWhatsappRetiro } from './mensajeConfirmarRetiro';
import { FichaEquipoCompras } from './FichaEquipoCompras';
import { MAX_MINIMIZADAS, intercambiarMinimizada, minimizar, quitarMinimizada, vaciarMinimizadas } from '@/shared/lib/minimizadas';
import { StatusBadge } from '@/shared/ui/StatusBadge';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import { opcionesCategoria } from '@/modules/inventario/opcionesCategoria';
import { toast } from '@/shared/ui/Toast';
import { notify } from '@/shared/lib/notify';
import { dateTime, money, num, relTime } from '@/shared/lib/format';
import { getTasaHoy } from '@/modules/tesoreria/tasas.repository';
import { useRealtime } from '@/shared/lib/useRealtime';
import { useSession } from '@/modules/auth/authStore';
import { usePermissions } from '@/modules/auth/PermissionsContext';
import { useSectorizacion } from '@/modules/inventario/useSectorizacion';
import { useAutorizacionAprobar } from '@/modules/usuarios/autorizados.repository';
import { opcionesRecepcion, destinoRecepcionPorUsuario } from '@/modules/inventario/sectorizacion';
import { esDespiezable } from '@/modules/inventario/despieceRes';
import { DespieceResForm, despieceInicial, despieceValido, type EstadoDespiece } from '@/modules/inventario/DespieceResForm';
import { obtenerInfoModalidadPago } from './modalidadPago';
import { esGeneralPendiente, skuOGuion } from './renglonVisible';
import { ComprasFijasModal } from './ComprasFijasModal';
import { cantidadesPrevias, estadoFija, renglonesDePlantilla, textoEstadoFija, type CompraFija } from './comprasFijas';
import { listComprasFijas, marcarCompraFijaGenerada, ultimosItemsDe } from './comprasFijas.repository';
import { crearCompraDirecta as crearCompraDirectaFija } from './compras.repository';
import { FINALIDAD_MERCADO as FINALIDAD_MERCADO_FIJA } from './mercadoDirecto';
import { hoyVenezuela as hoyVenezuelaFijas } from '@/shared/lib/rangosFecha';
import {
  listAlertasMercadoPendientes, marcarTodasAtendidas, type AlertaMercado,
} from '@/modules/cocina/alertasMercado.repository';
import type {
  DetalleServicioItem,
  EstadoOrden,
  EventoHistorial,
  ItemOrden,
  OfertaAdjunto,
  Orden,
  PagoMetodo,
  Producto,
  Proveedor,
  Usuario,
} from '@/shared/lib/types';
import { ChatOrden } from './ChatOrden';
import { DetalleItemsEditor, sumaDetallePrecios } from './DetalleItemsEditor';
import { noLeidosPorOrden } from './ocChat.repository';
import {
  aprobarOrden,
  aprobarOcsEnLote,
  actualizarComprarItems,
  actualizarCantidadesOrden,
  anularOrden,
  reabrirOrdenCancelada,
  repuestosPendientesDeReversa,
  cancelarOrden,
  crearOrden,
  actualizarOrden,
  guardarAnticipoOrden,
  actualizarOc,
  sincronizarNombreProductos,
  listSubOcs,
  guardarImagenesOrden,
  MAX_IMAGENES_OP,
  desistirProveedor,
  reabrirOcAOfertas,
  finalizarPedido,
  getCurrentUsuario,
  getHistoricoPreciosPorSku,
  listOrdenes,
  getOrdenById,
  listProductosActivos,
  listProveedores,
  nextCodigo,
  nextCodigoServicio,
  recibirOrdenParcial,
  recibirOrdenDespiezada,
  type RecepcionDespiezada,
  esServicioOrden,
  enviarCreditoARecepcion,
  listAbonos,
  urlAdjuntoOc,
  comprobantePagoTesoreria,
  adjuntarComprobanteOc,
  indicarMetodoPago,
  corregirMetodoPago,
  cambiarModalidadPagoOc,
  sincronizarModalidadesPagoOrdenes,
  sincronizarOrdenesFinalizadas,
  METODOS_PAGO,
  labelMetodoPago,
  listCatalogoPedido,
  crearCatalogoPedido,
  actualizarCatalogoPedido,
  setEstadoCatalogoPedido,
  eliminarCatalogoPedido,
  ensureUnidadSolicitante,
  ultimaOrdenMercado,
  reelegirModalidadEntregaOc,
  type PrecioHistorico,
  type CatalogoPedido,
  type ScopeCatalogoPedido,
} from './pedidos.repository';
import { listOfertasDeOrdenes, labelCondicionPago, descuentoEfectivo, CONDICIONES_PAGO, getPdfOfertaSignedUrl } from './ofertas.repository';
import { listCajasActivas } from '@/modules/salidas/cajas.repository';
import type { AbonoCredito, Caja, CreditoDetalle, OfertaProveedor } from '@/shared/lib/types';
import { listDatosPago, requiereDatos, type DatosPago } from './datosPago.repository';
import { legsDesdeMetodoPago, motivoNoCorregible } from './metodoPagoEdicion';
import { DatosPagoFields, validarDatosPago } from '@/shared/ui/DatosPagoFields';
import { crearEvaluacion } from './evaluaciones.repository';
import { CALIDAD_LABELS, calcularPuntualidadAutomatica, validarArchivoFactura } from './finalizarPedidoEvaluacion';
import { FacturasOrdenModal } from './FacturasOrdenModal';
import { ImagenesSolicitud, ImagenesPorSubir } from './ImagenesSolicitud';
import { cantidadFacturas } from './facturasOrden.repository';
import { BannerAlertasCredito, BadgesCondicionCredito, ModalEditarCredito, CamposCreditoForm } from './CamposCreditoForm';
import { listarAlertasCreditoPorVencer, normalizarCreditoDetalle, resolverInfoCredito } from './creditoVencimiento';
import { createProducto, getUnidades, getCategorias, addCategoria, siguienteSkuLibre, listProductosConStock, type ProductoConStock } from '@/modules/inventario/inventario.repository';
import { normalizarNombre, productosSimilares, type Duplicado } from '@/modules/inventario/duplicados';
import { registrarMovimiento } from '@/modules/inventario/movimientos.repository';
import { listAlmacenes } from '@/modules/inventario/almacenes.repository';
import { listUsuarios } from '@/modules/usuarios/usuarios.repository';
import { listEquipos, type MaquinariaEquipo } from '@/modules/maquinaria/maquinariaEquipos.repository';
import type { Almacen } from '@/shared/lib/types';
import { OPCIONES_ENTREGA, enPendientePorRecibir, entregaDe, etiquetaEntrega, pendienteRetiro, pideEntrega, type EntregaModalidad } from './entregaModalidad';
import { ConfirmarRetiroModal } from './ConfirmarRetiroModal';
import { etiquetaRetiroMotorizado } from './retiroMotorizado';
import { OfertasComparativa } from './OfertasComparativa';
import { AsignarProveedoresModal } from './AsignarProveedoresModal';
import { AgregarOfertaModal } from './AgregarOfertaModal';
import { AgregarProductoCompra } from './AgregarProductoCompra';
import { esOfertaAceptadaDeEstaOc, puedeGestionarOfertas, ordenesConOfertasDe, unificarPorProveedor } from './ordenDeOfertas';
import { avisoDeCuadre, desglosarOc } from './cuadreOc';
import { etiquetaAjuste, etiquetaIva, ivaDesdePorcentaje, porcentajeDesdeIva, totalDesdePartes } from './impuestosOc';
import { fijarNumeroAdministracionProveedor } from '@/modules/proveedores/numeroAdministracion.repository';
import { telefonoAdministracionValido } from '@/modules/proveedores/telefonoAdministracion';
import { SolicitudMercadoModal } from './SolicitudMercadoModal';
// descargarTrazabilidadPdf / descargarOrdenCompraPdf se importan dinámicamente
// (al generar) para no cargar jsPDF al abrir Pedidos.
import { enviarTrazabilidadAMultiples } from './enviarTrazabilidad';
import { previewFileUrl } from '@/shared/lib/reportPreview';
import { textoDeError } from '@/shared/lib/errores';
import { cargarHistorialNombres, nombreEnFecha, type CambioNombre, type PersonasMap } from '@/shared/lib/personas';
import { PendientesPorPagarModal } from './PendientesPorPagarModal';
import { ReporteReintegrosCompras } from '@/modules/retenciones/ReporteReintegrosCompras';
import { ReporteComprasModal } from './ReporteComprasModal';
import { ExportarComprasModal } from './ExportarComprasModal';
import { CierreDiarioModal } from './CierreDiarioModal';
import { CompraDirectaView } from './CompraDirectaView';
import { ServicioDirectoView } from './ServicioDirectoView';
import { OcPorLoteView } from './OcPorLoteView';
import { analistaDeOrden, quienCargo, quienSolicita } from './quienSolicita';
import { filtrarOrdenes, filtrarPorCreador, opcionesCreador } from './buscarOrdenes';
import { esOrdenDelFlujoNuevo, useFlujoCompras, useFlujoRevisionAlmacen } from './revisionAlmacen.repository';
import { etiquetaRetencionMomento, type RetencionMomento } from './retencionMomento';
import {
  TIPOS_RETENCION,
  armarRetenciones,
  baseParaTipoRetencion,
  retencionesDe,
  totalRetenciones,
  type BasesRetencionOc,
  type MonedaImpuesto,
  type RetencionOc,
  type TipoRetencion,
  PCT_SUGERIDO_RETENCION,
} from './retencionesOc';
import {
  desgloseAlmacen, etiquetaSede, fmtCant, mensajeRevisionAlmacen, mensajeSolicitudPedido, resumenRevision, SEDES_REVISION_ALMACEN,
  textoEstadoSedes, trasladosDeSolicitud,
} from './revisionAlmacen';

/* ============================================================
   MGG · Pedidos / Órdenes · Página principal
   Mantiene la lógica de negocio del demo (estados, historial,
   reglas de aprobación) sobre datos persistidos en Supabase.
   ============================================================ */

const VIEW_KEY = 'mgg.view.pedidos';
const SCOPE_KEY = 'mgg.scope.pedidos';
type ViewMode = 'kanban' | 'lista';
type Scope = 'pedidos' | 'oc' | 'compra_directa' | 'oc_lote' | 'servicio' | 'servicio_directo';

// Columnas del kanban según el "scope" (Pedidos vs Órdenes de Compra).
const KANBAN_COLS_PEDIDOS: { key: EstadoOrden; label: string }[] = [
  { key: 'pendiente', label: 'Pendiente' },
  { key: 'aprobada', label: 'Aprobada' },
  { key: 'recibida', label: 'Recibida' },
  { key: 'finalizada', label: 'Finalizada' },
  { key: 'cancelada', label: 'Cancelada' },
];

/* Revisión de ALMACÉN (29-10-2026, apagada hasta que la administradora la prenda):
   la SP nace «En revisión de almacén» y, si almacén lo tiene todo, queda «Atendida
   por almacén». Las columnas solo aparecen con el flujo prendido o si alguna orden
   cargada ya está en esos estados; apagado, el tablero es el de siempre. */
const ESTADOS_ALMACEN: Partial<Record<EstadoOrden, { label: string; className: string; accent: string }>> = {
  revision_almacen: { label: 'En revisión de almacén', className: 'info', accent: 'var(--info)' },
  atendida_almacen: { label: 'Atendida por almacén', className: 'success', accent: 'var(--success)' },
};
const KANBAN_COLS_PEDIDOS_ALMACEN: { key: EstadoOrden; label: string }[] = [
  { key: 'revision_almacen', label: 'En revisión de almacén' },
  { key: 'pendiente', label: 'Pendiente' },
  { key: 'aprobada', label: 'Aprobada' },
  { key: 'recibida', label: 'Recibida' },
  { key: 'finalizada', label: 'Finalizada' },
  { key: 'atendida_almacen', label: 'Atendida por almacén' },
  { key: 'cancelada', label: 'Cancelada' },
];

/** Las fases de la Solicitud de Pedido (las columnas de su tablero): lo único que ve quien no tiene Compras. */
const ESTADOS_FASES_SP = new Set<EstadoOrden>(KANBAN_COLS_PEDIDOS_ALMACEN.map((c) => c.key));

/** El badge de estado de siempre, más los dos estados de la revisión de almacén. */
function EstadoBadge({ estado }: { estado: string | null | undefined }) {
  const extra = estado ? ESTADOS_ALMACEN[estado as EstadoOrden] : undefined;
  if (extra) return <span className={`badge ${extra.className}`}>{extra.label}</span>;
  return <StatusBadge estado={estado} />;
}

/** 06-11-2026: columna que no es un estado: OC pagadas que esperan que Compras confirme el retiro. */
type ColumnaKanban = EstadoOrden | 'por_retirar';
/**
 * 06-11-2026 (pedido de la administradora): el tablero de Órdenes de Compra tiene SOLO estas
 * tarjetas, en este orden y con estos nombres. Los pasos que ya no tienen tarjeta caen en la que
 * les toca, así ninguna orden se pierde:
 *   · Pagada sin recibir (esperando el retiro o ya con el delivery) y «Pendiente por recepción»
 *     (contra entrega / crédito saldado) → «Pendiente por recibir».
 *   · Pagada que ya se recibió (contra entrega) → «Recibida».
 *   · Anulada → «Canceladas».
 *   · El proveedor desistió → «Pendiente por cargar ofertas» (hay que reasignarla).
 */
function columnaOc(o: Orden): ColumnaKanban {
  if (enPendientePorRecibir(o)) return 'por_retirar';
  switch (o.estado) {
    case 'pagada': return 'recibida';
    case 'anulada': return 'cancelada';
    case 'desistida_proveedor': return 'aprobada';
    default: return o.estado;
  }
}

function columnaServicio(o: Orden): ColumnaKanban {
  return o.estado === 'anulada' ? 'cancelada' : o.estado;
}

const KANBAN_COLS_OC:{ key: ColumnaKanban; label: string }[] = [
  { key: 'aprobada', label: 'Pendiente por cargar ofertas' },   // OP aprobada → cargar cotizaciones
  { key: 'oc_creada', label: 'Pendientes por aprobar' },        // oferta elegida → espera al Gerente
  { key: 'cuenta_abierta', label: 'Crédito / cuentas abiertas' }, // a crédito → abonos hasta saldar
  { key: 'confirmada_metodo', label: 'Pendiente método de pago' }, // gerente confirmó → falta método
  { key: 'oc_aprobada', label: 'Confirmada pagar' },            // método indicado → Tesorería
  { key: 'por_retirar', label: 'Pendiente por recibir' },       // pagada → confirmar retiro → delivery → almacén
  { key: 'recibida', label: 'Recibida' },
  { key: 'finalizada', label: 'Finalizada' },
  { key: 'cancelada', label: 'Canceladas' },
];

// Servicios (clase='servicio'): comparten el ciclo completo de una OC, pero viven en su
// propia pestaña. El kanban cubre todo el flujo para que nada quede oculto.
const KANBAN_COLS_SERVICIO: { key: EstadoOrden; label: string }[] = [
  { key: 'pendiente', label: 'Solicitado' },
  { key: 'aprobada', label: 'Pendiente por cargar ofertas' },
  { key: 'oc_creada', label: 'Pendiente por aprobación' },
  { key: 'cuenta_abierta', label: 'Crédito / cuenta abierta' },
  { key: 'confirmada_metodo', label: 'Confirmado (método de pago)' },
  { key: 'oc_aprobada', label: 'Confirmado pagar' },
  { key: 'por_recibir', label: 'Pendiente por realizar' },
  { key: 'pagada', label: 'Pagado' },
  { key: 'recibida', label: 'Servicio realizado' },
  { key: 'finalizada', label: 'Finalizado' },
  { key: 'cancelada', label: 'Cancelado' },
];

// Etiqueta y clase visual de cada evento del historial (igual al demo).
function eventLabel(ev: string): string {
  return (
    {
      creada: 'Orden creada',
      aprobada: 'Aprobada',
      rechazada: 'Rechazada',
      cancelada_reabierta: 'Orden reabierta · pendiente por cargar ofertas',
      cancelada: 'Cancelada por la empresa',
      desistida_proveedor: 'Proveedor desistió',
      proveedor_cambiado: 'Cambio de proveedor',
      editada: 'Orden editada',
      cantidades_editadas: 'Cantidades editadas',
      items_eliminados: 'Productos eliminados',
      oc_creada: 'OC creada (oferta elegida)',
      oc_editada: 'OC editada',
      nota_editada: 'Nota de la SP actualizada',
      oc_reabierta: 'OC reabierta · volver a cotizar y re-elegir oferta',
      oc_reabierta_edicion: 'OC modificada · vuelve a aprobación del Gerente',
      confirmada_metodo: 'OC confirmada · indicar método de pago',
      confirmada_por_recibir: 'OC confirmada · pendiente por recepción',
      confirmada_cuenta_abierta: 'OC confirmada · crédito (cuenta abierta)',
      metodo_pago: 'Método de pago indicado · enviada a pagar',
      metodo_pago_corregido: 'Método de pago corregido (sigue en Tesorería)',
      oc_aprobada: 'Confirmada pagar',
      anticipo_por_pagar: 'Anticipo programado para Tesorería',
      anticipo: 'Pago anticipado',
      abono: 'Abono registrado (crédito)',
      credito_saldado: 'Crédito saldado · pendiente por recepción',
      pagada: 'Pago registrado (Tesorería)',
      recibida: 'Recepción confirmada',
      finalizada: 'Pedido finalizado',
      revisada_almacen: 'Revisada por almacén',
      mercado_directo: 'Pedido de mercado · directo a cotización (sin revisión de almacén ni aprobación)',
      compra_fija_directa: 'Compra fija · directo a Compras (sin revisión de almacén ni aprobación)',
      destino_entrega: 'Destino de entrega indicado',
      pagada_sin_caja: 'Pagada sin descontar de caja (Tesorería)',
      retiro_confirmado: 'Retiro confirmado por Compras',
      modalidad_cambiada: 'Transporte reelegido',
      delivery_tomado: 'Pedido tomado para retirar',
      delivery_entregado: 'Pedido entregado en el almacén',
      delivery_no_disponible: 'No disponible para retirarlo',
      factura_cargada: 'Factura / nota de entrega cargada (Compras)',
      referencia_conciliacion: 'Referencia / comprobante de pago colocado en Conciliación',
    } as Record<string, string>
  )[ev] ?? ev;
}
function eventClass(ev: string): string {
  return (
    {
      aprobada: 'ok',
      rechazada: 'err',
      cancelada: 'err',
      desistida_proveedor: 'warn',
      proveedor_cambiado: 'info',
      editada: 'info',
      cantidades_editadas: 'info',
      oc_creada: 'info',
      oc_editada: 'info',
      nota_editada: 'info',
      oc_reabierta: 'warn',
      oc_reabierta_edicion: 'warn',
      confirmada_metodo: 'info',
      anticipo: 'info',
      confirmada_por_recibir: 'info',
      confirmada_cuenta_abierta: 'warn',
      metodo_pago: 'ok',
      metodo_pago_corregido: 'warn',
      oc_aprobada: 'ok',
      abono: 'info',
      credito_saldado: 'ok',
      pagada: 'ok',
      recibida: 'ok',
      finalizada: 'ok',
      revisada_almacen: 'info',
      mercado_directo: 'info',
      compra_fija_directa: 'info',
      retiro_confirmado: 'ok',
      modalidad_cambiada: 'info',
      delivery_tomado: 'info',
      delivery_entregado: 'ok',
      delivery_no_disponible: 'warn',
    } as Record<string, string>
  )[ev] ?? '';
}

type ModalKind =
  | { kind: 'none' }
  | { kind: 'detail'; ordenId: string }
  | { kind: 'create'; compraFija?: CompraFija | null }
  | { kind: 'mercado' }
  | { kind: 'create-servicio' }
  | { kind: 'edit'; orden: Orden }
  | { kind: 'edit-oc'; orden: Orden }
  | { kind: 'asignar'; orden: Orden }
  | { kind: 'approve'; orden: Orden }
  | { kind: 'metodo-pago'; orden: Orden }
  | { kind: 'corregir-metodo-pago'; orden: Orden }
  | { kind: 'reabrir-cancelada'; orden: Orden }
  | { kind: 'cancel'; orden: Orden }
  | { kind: 'anular-oc'; orden: Orden }
  | { kind: 'modificar-oc'; orden: Orden }
  | { kind: 'desistir'; orden: Orden }
  | { kind: 'cambiar-proveedor'; orden: Orden }
  | { kind: 'confirmar-retiro'; orden: Orden }
  | { kind: 'receive'; orden: Orden }
  | { kind: 'abono'; orden: Orden }
  | { kind: 'editar-credito'; orden: Orden }
  | { kind: 'finalizar'; orden: Orden }
  | { kind: 'price-history'; sku: string; nombre: string }
  | { kind: 'catalogo' }
  | { kind: 'add-offer'; orden: Orden };

export function PedidosPage() {
  const { user } = useSession();
  const { can } = usePermissions();
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [ordenes, setOrdenes] = useState<Orden[]>([]);
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [proveedoresAll, setProveedoresAll] = useState<Proveedor[]>([]);
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  // Historial de renombres de usuarios: lo hecho con el nombre viejo se muestra
  // con el nombre viejo (07-10-2026).
  const [historialNombres, setHistorialNombres] = useState<CambioNombre[]>([]);
  const cargarHistorial = useCallback(() => { cargarHistorialNombres().then(setHistorialNombres).catch(() => undefined); }, []);
  useEffect(() => { cargarHistorial(); }, [cargarHistorial]);
  useRealtime(['usuarios_nombre_historial'], cargarHistorial);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [filterText, setFilterText] = useState('');
  const [filterEstado, setFilterEstado] = useState<ColumnaKanban | ''>('');
  // «Realizada por» (16-10-2026): correo del analista que creó la OC ('' = todos los usuarios).
  const [filterCreador, setFilterCreador] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem(VIEW_KEY) : null;
    return saved === 'lista' ? 'lista' : 'kanban';
  });
  // Al entrar al módulo siempre arrancamos en "Órdenes de Pedido" (vista por defecto).
  const [scope, setScope] = useState<Scope>('pedidos');

  const [modal, setModal] = useState<ModalKind>({ kind: 'none' });
  // 27-11-2026: aviso de WhatsApp que sale al confirmar el retiro de una OC.
  const [mensajeRetiroWs, setMensajeRetiroWs] = useState<{ titulo: string; texto: string } | null>(null);
  const [offersReloadKey, setOffersReloadKey] = useState(0);
  // Chat interno por OC: mapa orden_id → nº de mensajes sin leer (badge 💬 en la tarjeta).
  const [noLeidos, setNoLeidos] = useState<Map<string, number>>(new Map());

  const loadNoLeidos = useCallback(async () => {
    if (!user?.id) return;
    try {
      const ids = ordenes.map((o) => o.id);
      setNoLeidos(await noLeidosPorOrden(ids.length > 0 ? ids : user.id, user.id, user.email));
    } catch { /* sin badge si falla */ }
  }, [ordenes, user?.id, user?.email]);

  const refresh = useCallback(async () => {
    try {
      setError(null);
      setOrdenes(await listOrdenes());
    } catch (e) {
      setError(textoDeError(e, 'Error al cargar pedidos'));
    }
  }, []);

  const cargarProductos = useCallback(async () => {
    try { setProductos(await listProductosActivos()); }
    catch { /* Se conserva el catálogo anterior. */ }
  }, []);

  const cargarProveedores = useCallback(async () => {
    try {
      const lista = await listProveedores();
      setProveedores(lista.filter((p) => p.estado === 'activo'));
      setProveedoresAll(lista);
    } catch { /* Se conserva el catálogo anterior. */ }
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    void cargarProductos();
    void cargarProveedores();
    let vigente = true;
    void listUsuarios().then((lista) => { if (vigente) setUsuarios(lista); }).catch(() => undefined);
    return () => { vigente = false; };
  }, [cargarProductos, cargarProveedores, user?.id]);

  useRealtime(['productos'], () => { void cargarProductos(); }, { enabled: modal.kind === 'none' });
  useRealtime(['proveedores'], () => { void cargarProveedores(); });

  // Realtime multiusuario: las órdenes/compras se reflejan al instante entre usuarios.
  // Realtime multiusuario. Se PAUSA mientras hay un modal abierto: un refresh
  // re-renderiza el modal y, sobre un formulario, hace perder teclas de los
  // inputs controlados (se borraba el apellido/nota/finalidad al tipear).
  // Al cerrar el modal se reanuda y se pone al día con un refresh (efecto abajo).
  useRealtime(['ordenes'], () => { void refresh(); }, { enabled: modal.kind === 'none' });

  // El chat (badges 💬) se mantiene al día SIEMPRE, también con un modal abierto:
  // así el contador baja al leer y sube si llega un mensaje mientras revisás otra OC.
  useRealtime(['orden_mensajes', 'orden_chat_lecturas', 'oc_mensajes'], () => { void loadNoLeidos(); });
  useEffect(() => { void loadNoLeidos(); }, [loadNoLeidos]);

  // Alertas "a restablecer el mercado" enviadas desde Cocina (tarjeta para el analista).
  const [alertasMercado, setAlertasMercado] = useState<AlertaMercado[]>([]);
  const loadAlertas = useCallback(async () => {
    try { setAlertasMercado(await listAlertasMercadoPendientes()); } catch { /* sin tarjeta si falla */ }
  }, []);
  useEffect(() => { void loadAlertas(); }, [loadAlertas]);
  useRealtime(['alertas_mercado'], () => { void loadAlertas(); });

  // ── Pendientes por pagar (modal en pantalla + PDF) ──
  // Unifica TODO lo pendiente de pago (OC, servicios, compras/servicios directos) e indica
  // las CUENTAS A CRÉDITO. El modal lee en vivo (realtime) y adentro genera el PDF.
  const [porPagarOpen, setPorPagarOpen] = useState(false);
  const [reporteOpen, setReporteOpen] = useState(false);
  const [abrirReintegrosKey, setAbrirReintegrosKey] = useState(0);
  const [abrirExcedentesKey, setAbrirExcedentesKey] = useState(0);
  const [abrirCotizarPendKey, setAbrirCotizarPendKey] = useState(0);
  const [reintegrosCount, setReintegrosCount] = useState(0);
  const [excedentesCount, setExcedentesCount] = useState(0);
  const [cotizarPendCount, setCotizarPendCount] = useState(0);
  const [tablaIslrServiciosOpen, setTablaIslrServiciosOpen] = useState(false);
  const [reporteReintegrosOpen, setReporteReintegrosOpen] = useState(false);
  const [reporteMoldeableOpen, setReporteMoldeableOpen] = useState(false);
  const [cierreOpen, setCierreOpen] = useState(false);

  // Al cerrar cualquier modal, traer lo que haya cambiado mientras estuvo pausado.
  const modalKindPrev = useRef(modal.kind);
  useEffect(() => {
    if (modalKindPrev.current !== 'none' && modal.kind === 'none') {
      void refresh();
      void cargarProductos();
    }
    modalKindPrev.current = modal.kind;
  }, [cargarProductos, modal.kind, refresh]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void getCurrentUsuario().then((actual) => {
      if (!cancelled) setUsuario(actual);
    }).catch(() => undefined);
    void refresh().finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [refresh, user?.id]);

  // Sincronizar automáticamente órdenes existentes y finalizadas
  useEffect(() => {
    sincronizarModalidadesPagoOrdenes().catch(() => {});
    sincronizarOrdenesFinalizadas().catch(() => {});
  }, []);

  // El obrero solo crea solicitudes de pedido y las finaliza: sin acceso a Órdenes de Compra.
  const isObrero = usuario?.role === 'obrero';
  // 31-10-2026 (regla de la administradora): quien NO tiene «Compras» (la key 'pedidos') y sí
  // «Solicitud de Pedido» ve SOLO la pestaña de SP y sus fases; Compras ve todo lo demás.
  const soloSolicitud = isObrero || !can('pedidos', 'lectura');
  const puedeCrearSolicitud = can('pedidos', 'escritura') || can('solicitud_pedido', 'escritura');
  const navigate = useNavigate();

  // Abrir el detalle de una orden desde el buscador global (?detalle=ID).
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    const id = searchParams.get('detalle');
    if (!id || !ordenes.length) return;
    const limpiar = () => { const next = new URLSearchParams(searchParams); next.delete('detalle'); setSearchParams(next, { replace: true }); };
    // Sin «Compras» (31-10-2026) solo se abren SP en sus fases, también desde el buscador.
    const vedada = (o: Orden) => soloSolicitud && (o.clase === 'servicio' || !ESTADOS_FASES_SP.has(o.estado));
    const cargada = ordenes.find((o) => o.id === id);
    if (cargada && vedada(cargada)) { toast('Esa orden ya está en Compras: no la puedes abrir.', 'warning'); limpiar(); return; }
    if (cargada) { setModal({ kind: 'detail', ordenId: id }); limpiar(); return; }
    // No está en la lista cargada (orden vieja o recién creada en otra sesión): se pide por su id (14-10-2026).
    let vivo = true;
    void getOrdenById(id).then((o) => {
      if (!vivo) return;
      if (o && vedada(o)) toast('Esa orden ya está en Compras: no la puedes abrir.', 'warning');
      else if (o) { setOrdenes((prev) => (prev.some((x) => x.id === o.id) ? prev : [...prev, o])); setModal({ kind: 'detail', ordenId: o.id }); }
      else toast('Esa orden no existe o fue eliminada.', 'warning');
      limpiar();
    }).catch(() => { if (vivo) { toast('No se pudo abrir la orden.', 'error'); limpiar(); } });
    return () => { vivo = false; };
  }, [ordenes, searchParams, setSearchParams, soloSolicitud]);

  // Callback estable para abrir el detalle: evita re-renderizar todas las tarjetas
  // del kanban en cada render (KanbanCard está memoizado).
  const openDetail = useCallback((id: string) => setModal({ kind: 'detail', ordenId: id }), []);

  const proveedorMap = useMemo(
    () => new Map(proveedoresAll.map((p) => [p.id, p])),
    [proveedoresAll]
  );
  const alertasCredito = useMemo(
    () => listarAlertasCreditoPorVencer(
      ordenes.filter((o) => o.estado === 'cuenta_abierta' || Boolean(o.credito_cxp_id)),
      new Map(proveedoresAll.map((p) => [p.id, p.razon_social])),
    ),
    [ordenes, proveedoresAll],
  );
  // email → "Nombre Apellido" para mostrar personas en vez del correo.
  const personaMap = useMemo<PersonasMap>(
    () => Object.assign(
      new Map(usuarios.map((u) => [u.email.toLowerCase(), `${u.nombre ?? ''} ${u.apellido ?? ''}`.trim() || u.email])),
      { historial: historialNombres },
    ),
    [usuarios, historialNombres]
  );

  const armarMensajeRetiro = useCallback((o: Orden, emailConfirmador?: string | null): string | null => {
    const provRetiro = o.proveedor_id ? proveedorMap.get(o.proveedor_id) : undefined;
    const emailQuien = emailConfirmador ?? o.retiro_confirmado_por ?? null;
    return mensajeConfirmarRetiro(
      o,
      provRetiro?.razon_social ?? null,
      emailQuien ? persona(emailQuien, personaMap, o.retiro_confirmado_en) : null,
      {
        proveedorDireccion: provRetiro?.direccion ?? null,
        solicita: quienSolicita(o),
        analista: analistaDeOrden(o, (email, fecha) => persona(email ?? null, personaMap, fecha ?? null)),
      },
    );
  }, [proveedorMap, personaMap]);

  const abrirWhatsappRetiro = useCallback((o: Orden) => {
    const texto = armarMensajeRetiro(o);
    if (!texto) {
      toast('Esta modalidad de entrega no genera aviso de WhatsApp para flota.', 'info');
      return;
    }
    setMensajeRetiroWs({ titulo: `Confirmar retiro · ${o.oc_codigo ?? o.codigo}`, texto });
  }, [armarMensajeRetiro]);

  // Admin o quien tenga FULL CONTROL de Pedidos/Compras puede hacer todo en el módulo.
  const isAdmin = usuario?.role === 'admin' || can('pedidos', 'full');
  // Analista y admin manejan compras (cargar ofertas, emitir OC, recibir mercancía).
  // El "aprobar" final (aceptar la oferta ganadora) sigue siendo solo del jefe/admin.
  const canManageProcurement = isAdmin || usuario?.role === 'analista';

  // Compras FIJAS (12-11-2026, de GT): tablero, aviso de las que tocan y generación.
  const [comprasFijas, setComprasFijas] = useState<CompraFija[]>([]);
  const [comprasFijasOpen, setComprasFijasOpen] = useState(false);
  const refreshComprasFijas = useCallback(async () => {
    if (!canManageProcurement) { setComprasFijas([]); return; }
    try { setComprasFijas((await listComprasFijas()).lista); } catch { /* best-effort */ }
  }, [canManageProcurement]);
  useEffect(() => { void refreshComprasFijas(); }, [refreshComprasFijas]);
  useRealtime(['compras_fijas'], () => { void refreshComprasFijas(); });
  // Aviso de la campana de una compra fija (?comprasFijas=1): abre el tablero.
  useEffect(() => {
    if (searchParams.get('comprasFijas') !== '1') return;
    if (canManageProcurement) setComprasFijasOpen(true);
    const next = new URLSearchParams(searchParams);
    next.delete('comprasFijas');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, canManageProcurement]);
  // Solo las configuradas y activas avisan (las sugeridas están pausadas hasta configurarlas).
  const fijasQueTocan = useMemo(() => {
    const hoy = hoyVenezuelaFijas();
    return comprasFijas.filter((c) => !c.sugerida && ['vencida', 'hoy'].includes(estadoFija(c, hoy)));
  }, [comprasFijas]);
  // La compra fija MERCADO (activa y configurada). Si existe, reemplaza al botón
  // «🛒 Solicitud de Mercado» y la alerta de la cocina se monta con ella.
  const plantillaMercado = useMemo(
    () => comprasFijas.find((c) => c.activa && !c.sugerida && c.finalidad === FINALIDAD_MERCADO_FIJA) ?? null,
    [comprasFijas],
  );
  /** Montar el mercado: con la compra fija si existe; si no (SQL sin aplicar), el modal de siempre. */
  const montarMercado = () => {
    if (plantillaMercado) setModal({ kind: 'create', compraFija: plantillaMercado });
    else setModal({ kind: 'mercado' });
  };
  function generarSolicitudFija(c: CompraFija) {
    setComprasFijasOpen(false);
    setModal({ kind: 'create', compraFija: c });
  }
  async function generarCompraDirectaFija(c: CompraFija) {
    try {
      const previo = await ultimosItemsDe(c);
      const renglones = renglonesDePlantilla(c, productos, cantidadesPrevias(previo.items));
      if (!renglones.length) { toast('La compra fija no tiene productos: edítala y agrega categorías o productos.', 'error'); return; }
      const creada = await crearCompraDirectaFija({
        lineas: renglones.filter((r) => r.productoId).map((r) => ({ modo: 'existente' as const, productoId: r.productoId!, cantidad: Number(r.cantidad) || 1 })),
        almacen: 'General', proveedorId: c.proveedor_id, proveedorNombre: c.proveedor_nombre,
        nota: c.nota || `Compra fija: ${c.nombre}`, compraFijaId: c.id,
        actor: usuario?.email ?? user?.email ?? 'sistema', actorName: usuario?.nombre ?? null,
      }, productos);
      await marcarCompraFijaGenerada(c, { tipo: 'compra_directa', id: creada.id, codigo: creada.codigo }).catch(() => { /* la compra ya quedó */ });
      toast(`Compra directa ${creada.codigo ?? ''} creada en proceso con ${renglones.length} producto(s): ajusta cantidades y precios.`, 'success');
      setComprasFijasOpen(false);
      setScope('compra_directa');
      void refreshComprasFijas();
    } catch (e) {
      toast(textoDeError(e, 'No se pudo crear la compra directa'), 'error');
    }
  }
  // Autorizar (confirmar) las Órdenes de Compra: quien esté en «Usuarios autorizados para:
  // Aprobar órdenes de compra» (Usuarios > Roles y Permisos, 28-10-2026). Cada uno firma
  // con su firma cargada en el PDF.
  const { aprobarOc: puedeAprobarOc } = useAutorizacionAprobar(usuario?.email ?? user?.email, usuario?.role ?? (isAdmin ? 'admin' : undefined));
  // Flujo SP → Almacén → Compras (29-10-2026). Apagado: todo como siempre.
  const flujoAlmacen = useFlujoRevisionAlmacen();

  // Si el obrero quedara con scope 'oc' (estado viejo), lo forzamos a 'pedidos'.
  useEffect(() => {
    if (soloSolicitud && scope !== 'pedidos') setScope('pedidos');
  }, [soloSolicitud, scope]);

  // El admin arranca directo en Órdenes de Compra (una sola vez, al cargar su perfil).
  const scopeDefaulted = useRef(false);
  useEffect(() => {
    if (!usuario || scopeDefaulted.current) return;
    scopeDefaulted.current = true;
    if (usuario.role === 'admin') setScope('oc');
  }, [usuario]);

  // Deep-link (Dashboard / buscador): ?scope=oc_lote abre directo esa vista y manda
  // a "aprobar por lote". Gana sobre el default del admin y se consume de la URL.
  useEffect(() => {
    const s = searchParams.get('scope');
    if (!s) return;
    const validos: Scope[] = ['pedidos', 'oc', 'oc_lote', 'compra_directa'];
    // Sin «Compras» no se cambia de pestaña (se queda en las SP).
    if (validos.includes(s as Scope) && !soloSolicitud) {
      scopeDefaulted.current = true;
      switchScope(s as Scope);
    }
    const next = new URLSearchParams(searchParams);
    next.delete('scope');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, soloSolicitud]);

  useEffect(() => {
    const accion = searchParams.get('accion');
    if (!accion) return;
    if (puedeCrearSolicitud) {
      if (accion === 'nueva_sp') {
        scopeDefaulted.current = true;
        setScope('pedidos');
        setModal({ kind: 'create' });
      } else if (accion === 'nuevo_servicio') {
        scopeDefaulted.current = true;
        setScope('servicio');
        setModal({ kind: 'create' });
      }
    }
    const next = new URLSearchParams(searchParams);
    next.delete('accion');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, puedeCrearSolicitud]);

  // Órdenes de la pestaña actual (Servicios muestra solo clase='servicio'; el resto, solo productos).
  const ordenesDePestana = useMemo(
    () => ordenes.filter((o) => (o.clase === 'servicio') === (scope === 'servicio')
      && (!soloSolicitud || ESTADOS_FASES_SP.has(o.estado))),
    [ordenes, scope, soloSolicitud],
  );
  // Desplegable «Realizada por»: los usuarios que crearon alguna orden de esta pestaña, con su nombre.
  const nombreDeCorreo = useCallback(
    (email: string | null | undefined) => (email ? personaMap.get(email.toLowerCase()) : undefined),
    [personaMap],
  );
  const creadores = useMemo(() => opcionesCreador(ordenesDePestana, nombreDeCorreo), [ordenesDePestana, nombreDeCorreo]);

  const filteredOrdenes = useMemo(() => {
    // El filtro de estado vale en Lista Y en Kanban (17-10-2026: antes en Kanban estaba
    // deshabilitado y la administradora lo reportó como «no funciona»); en Kanban deja solo esa columna.
    const porEstado = ordenesDePestana.filter((o) => !filterEstado || o.estado === filterEstado
      || (scope === 'oc' && columnaOc(o) === filterEstado)
      || (scope === 'servicio' && columnaServicio(o) === filterEstado));
    // Buscador ampliado (16-10-2026): por cualquier dato de la orden (código, proveedor,
    // solicitante, renglones, estado, monto, fecha, método de pago, quién la hizo…) y el
    // filtro «Realizada por». Ver buscarOrdenes.ts.
    return filtrarOrdenes(filtrarPorCreador(porEstado, filterCreador), filterText, {
      proveedor: (o) => (o.proveedor_id ? proveedorMap.get(o.proveedor_id) : undefined),
      labelMetodo: labelMetodoPago,
      nombreDe: nombreDeCorreo,
    });
  }, [ordenesDePestana, filterText, filterEstado, filterCreador, proveedorMap, nombreDeCorreo, scope]);

  function switchView(mode: ViewMode) {
    setViewMode(mode);
    try {
      localStorage.setItem(VIEW_KEY, mode);
    } catch {
      /* localStorage no disponible */
    }
  }

  function switchScope(next: Scope) {
    setScope(next);
    try {
      localStorage.setItem(SCOPE_KEY, next);
    } catch {
      /* localStorage no disponible */
    }
  }

  // Revisión de almacén: sus columnas aparecen con el flujo prendido o si alguna SP ya
  // está en esos estados (para que nunca quede una orden fuera del tablero).
  const conColumnasAlmacen = flujoAlmacen
    || ordenesDePestana.some((o) => o.estado === 'revision_almacen' || o.estado === 'atendida_almacen');
  const kanbanColsTodas = scope === 'oc' ? KANBAN_COLS_OC : scope === 'servicio' ? KANBAN_COLS_SERVICIO
    : conColumnasAlmacen ? KANBAN_COLS_PEDIDOS_ALMACEN : KANBAN_COLS_PEDIDOS;
  // Con un estado elegido, el tablero muestra solo esa columna (si el estado no es una
  // columna de esta pestaña, se muestran todas y el filtro de órdenes igual aplica).
  const kanbanCols = filterEstado && kanbanColsTodas.some((c) => c.key === filterEstado)
    ? kanbanColsTodas.filter((c) => c.key === filterEstado)
    : kanbanColsTodas;

  const currentDetail =
    modal.kind === 'detail' ? (soloSolicitud ? ordenesDePestana : ordenes).find((o) => o.id === modal.ordenId) ?? null : null;

  // Pestañas minimizadas (20-10-2026): el detalle de una orden se minimiza a la barra de abajo
  // para abrir otra; viven SOLO en este módulo (al salir, AppShell avisa y se pierden).
  const tituloMin = (o: Orden) => `Orden ${o.codigo}${o.urgente ? ' · 🚨' : ''}`;
  // Restaura desde la barra (que vive en AppShell): siempre la versión más reciente de la función.
  const restauradorDe = (id: string) => ({ restaurar: () => { void restaurarRef.current(id); }, conVentanaAbierta: true });
  function minimizarDetalle() {
    if (!currentDetail) return;
    const r = minimizar('Pedidos / Compras', '/app/pedidos', { id: currentDetail.id, titulo: tituloMin(currentDetail) }, restauradorDe(currentDetail.id));
    if (r === 'lleno') {
      toast(`Ya tienes ${MAX_MINIMIZADAS} pestañas minimizadas (el máximo). Restaura o descarta una para minimizar esta.`, 'warning');
      return;
    }
    setModal({ kind: 'none' });
  }
  async function restaurarMinimizada(id: string) {
    // Con un formulario abierto (no el detalle) restaurar lo taparía o lo descartaría.
    if (modal.kind !== 'none' && modal.kind !== 'detail') { toast('Cierra la ventana abierta para restaurar esta pestaña.', 'warning'); return; }
    let o = ordenes.find((x) => x.id === id) ?? null;
    if (!o) {
      // La lista cargada ya no la trae (otra sesión la movió o la borró): se pide por su id.
      try { o = await getOrdenById(id); } catch { o = null; }
      if (!o) { quitarMinimizada(id); toast('Esa orden ya no existe.', 'warning'); return; }
      const nueva = o;
      setOrdenes((prev) => (prev.some((x) => x.id === nueva.id) ? prev : [...prev, nueva]));
    }
    // Con otro detalle abierto, ese ocupa el lugar de la restaurada en la barra (no se pierde).
    if (currentDetail && currentDetail.id !== id) intercambiarMinimizada(id, { id: currentDetail.id, titulo: tituloMin(currentDetail) }, restauradorDe(currentDetail.id));
    else quitarMinimizada(id);
    setModal({ kind: 'detail', ordenId: id });
  }
  const restaurarRef = useRef(restaurarMinimizada);
  restaurarRef.current = restaurarMinimizada;
  // Si la orden se abre por otro camino (lista, buscador) deja de estar «minimizada».
  useEffect(() => { if (modal.kind === 'detail') quitarMinimizada(modal.ordenId); }, [modal]);
  // Al salir del módulo (con el aviso o por otro camino) la barra se pierde.
  useEffect(() => () => vaciarMinimizadas(), []);

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{soloSolicitud ? 'Solicitudes de Pedido' : scope === 'oc' ? 'Órdenes de Compra' : scope === 'compra_directa' ? 'Compra Directa' : scope === 'servicio_directo' ? 'Servicio Directo' : scope === 'oc_lote' ? 'OC por lote' : scope === 'servicio' ? 'Servicios' : 'Órdenes'}</h1>
          <p className="hint muted">
            {soloSolicitud
              ? 'Crea tus solicitudes de pedido y sigue en qué fase van. Compras se encarga del resto.'
              : scope === 'oc'
              ? 'Seguimiento del ciclo de compras: emisión de OC, recepción y finalización del pedido.'
              : scope === 'oc_lote'
                ? 'Checklist de órdenes de compra pendientes por confirmar. Aprobá en lote, imprimí o enviá por correo.'
              : scope === 'compra_directa'
                ? 'Compras sin proveedor. En proceso → Finalizada: al finalizar, el material entra al inventario.'
                : isAdmin
                  ? 'Solicitudes de pedido generadas por analistas. Aprobá la mejor oferta antes de emitir la OC.'
                  : 'Crea solicitudes de pedido. El administrador aprueba antes de emitir la orden de compra.'}
          </p>
        </div>
        <div className="actions compras-acciones-cabecera">
          {!soloSolicitud && (scope === 'servicio' || scope === 'servicio_directo') && (
            <button type="button" className="btn btn-ghost" onClick={() => setTablaIslrServiciosOpen(true)}>
              Tabla ISLR
            </button>
          )}
          {!soloSolicitud && <>
            <ReintegrosProveedor verImpuestos canWrite={canManageProcurement} ocultarBoton abrirTrigger={abrirReintegrosKey} onCount={setReintegrosCount} />
            <ExcedentesRecepcion ocultarBoton abrirTrigger={abrirExcedentesKey} onCount={setExcedentesCount} />
            <PendientesCotizar ocultarBoton abrirTrigger={abrirCotizarPendKey} onCount={setCotizarPendCount} />
          </>}
          {!soloSolicitud && (
            <MenuAcciones
              label="Reportes"
              icon="📊"
              alinear="right"
              variant="outline"
              items={[
                ...(!soloSolicitud ? [{ id: 'reintegros', label: 'Reintegros por proveedores', icon: '↩', onClick: () => setReporteReintegrosOpen(true) }] : []),
                { id: 'hist', label: 'Histórico', icon: '⌕', onClick: () => navigate('/app/pedidos/historico') },
                { id: 'moldeable', label: 'Reporte dinámico', icon: '📄', onClick: () => setReporteMoldeableOpen(true) },
              ]}
            />
          )}
          {!soloSolicitud && (
            <MenuAcciones
              label="Gestión"
              icon="⚙️"
              badge={(reintegrosCount + excedentesCount + cotizarPendCount + fijasQueTocan.length) || null}
              alinear="right"
              variant="outline"
              items={[
                { id: 'exc', label: 'Excedentes', icon: '📦', badge: excedentesCount || null, onClick: () => setAbrirExcedentesKey((k) => k + 1) },
                { id: 'rein', label: 'Reintegros de proveedores', icon: '↩', badge: reintegrosCount || null, onClick: () => setAbrirReintegrosKey((k) => k + 1) },
                { id: 'pend', label: 'Pendientes de cotizar', icon: '⏳', badge: cotizarPendCount || null, onClick: () => setAbrirCotizarPendKey((k) => k + 1) },
                ...(scope !== 'compra_directa' && scope !== 'oc_lote' && scope !== 'servicio_directo'
                  ? [{ id: 'cat', label: 'Categorías', icon: '📒', onClick: () => setModal({ kind: 'catalogo' }) }]
                  : []),
                ...((scope === 'pedidos' || scope === 'oc') && canManageProcurement
                  ? [{ id: 'fijas', label: 'Compras fijas', icon: '🔁', badge: fijasQueTocan.length || null, onClick: () => setComprasFijasOpen(true) }]
                  : []),
                ...(scope === 'pedidos' && !plantillaMercado
                  ? [{ id: 'mercado', label: 'Solicitud de Mercado', icon: '🛒', onClick: () => setModal({ kind: 'mercado' }) }]
                  : []),
              ]}
            />
          )}
          {!soloSolicitud && scope === 'servicio' && (
            <button
              className="btn btn-primary"
              onClick={() => setModal({ kind: 'create-servicio' })}
            >
              + Nuevo servicio
            </button>
          )}
          {puedeCrearSolicitud && scope === 'pedidos' && (
            <button
              className="btn btn-primary"
              onClick={() => setModal({ kind: 'create' })}
              title="Iniciar una Solicitud de Pedido (flujo SP → aprobación → cotización → OC)"
            >
              + Nueva SP
            </button>
          )}
        </div>
      </div>

      {/* Compras fijas que tocan hoy o están vencidas (12-11-2026). */}
      {canManageProcurement && (scope === 'pedidos' || scope === 'oc') && !soloSolicitud && fijasQueTocan.length > 0 && (
        <div className="card" style={{ padding: '.8rem 1rem', marginBottom: '.7rem', borderLeft: '4px solid var(--warning)', display: 'flex', gap: '.8rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 220 }}>
            <div style={{ fontWeight: 800 }}>🔁 Compras fijas que tocan</div>
            <div className="muted" style={{ fontSize: '.84rem' }}>
              {fijasQueTocan.map((c) => `${c.icono} ${c.nombre} (${textoEstadoFija(c, hoyVenezuelaFijas()).toLowerCase()})`).join(' · ')}
            </div>
          </div>
          <button className="btn btn-primary" onClick={() => setComprasFijasOpen(true)}>Ver y generar</button>
        </div>
      )}

      {/* Alertas de vencimiento de créditos de Compras (19-11-2026). */}
      {!soloSolicitud && scope === 'oc' && (
        <BannerAlertasCredito
          alertas={alertasCredito}
          contexto="compras"
          onAccion={(item) => openDetail(item.orden.id)}
        />
      )}

      {/* Alerta de Cocina: hay que restablecer el mercado. El analista monta el pedido MERCADO. */}
      {alertasMercado.length > 0 && scope === 'pedidos' && !soloSolicitud && (
        <div className="card" style={{ borderColor: 'var(--warning)', background: 'var(--bg-1)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '.6rem', flexWrap: 'wrap', marginBottom: '.7rem', cursor: 'pointer' }}
          onClick={montarMercado} title="Montar la Solicitud de Mercado para reponer los víveres">
          <div>
            <strong>🛒 La cocina solicitó restablecer el mercado</strong>
            <div className="muted" style={{ fontSize: '.8rem' }}>
              {alertasMercado.length} alerta(s) · última {dateTime(alertasMercado[0].creada_en)}{alertasMercado[0].creada_por ? ` · ${alertasMercado[0].creada_por}` : ''}. Hacé clic para montar el pedido MERCADO.
            </div>
          </div>
          <div style={{ display: 'flex', gap: '.4rem' }}>
            <button className="btn btn-ghost btn-sm" onClick={async (e) => { e.stopPropagation(); await marcarTodasAtendidas(user?.email).catch(() => {}); await loadAlertas(); }}>✓ Descartar</button>
            <button className="btn btn-primary btn-sm" onClick={(e) => { e.stopPropagation(); montarMercado(); }}>🛒 {plantillaMercado ? 'Generar Mercado' : 'Solicitud de Mercado'}</button>
          </div>
        </div>
      )}

      {/* Quien solo tiene «Solicitud de Pedido» (y el obrero) no ve las otras pestañas: solo trabaja SP. */}
      {!soloSolicitud && (
        <div
          className="view-toggle"
          role="tablist"
          aria-label="Tipo de vista"
          style={{ marginBottom: '1rem', marginLeft: 0 }}
        >
          <button
            className={scope === 'pedidos' ? 'active' : ''}
            onClick={() => switchScope('pedidos')}
            title="Ver solicitudes de pedido"
          >
            ✉ Solicitud de Pedido
          </button>
          <button
            className={scope === 'oc' ? 'active' : ''}
            onClick={() => switchScope('oc')}
            title="Ver órdenes de compra"
          >
            🧾 Órdenes de Compra
          </button>
          <button
            className={scope === 'oc_lote' ? 'active' : ''}
            onClick={() => switchScope('oc_lote')}
            title="Checklist de compras pendientes por pagar"
          >
            📋 OC por lote
          </button>
          <button
            className={scope === 'compra_directa' ? 'active' : ''}
            onClick={() => switchScope('compra_directa')}
            title="Compras sin proveedor"
          >
            🛒 Compra Directa
          </button>
          <button
            className={scope === 'servicio' ? 'active' : ''}
            onClick={() => switchScope('servicio')}
            title="Solicitudes de servicio (recarga de gas, recarga de agua, mantenimiento de maquinaria…)"
          >
            🛠 Servicios
          </button>
          <button
            className={scope === 'servicio_directo' ? 'active' : ''}
            onClick={() => switchScope('servicio_directo')}
            title="Servicio sin solicitud previa: cargás la factura y el monto (paga por Tesorería, casa con Maquinaria)"
          >
            🔧 Servicio Directo
          </button>
        </div>
      )}

      {error && (
        <div className="card" style={{ borderColor: 'var(--danger)', marginBottom: '1rem' }}>
          <strong>Error:</strong> {error}
        </div>
      )}

      {scope === 'oc_lote' ? (
        <OcPorLoteView />
      ) : scope === 'compra_directa' ? (
        <CompraDirectaView
          actor={usuario?.email ?? user?.email ?? 'sistema'}
          actorName={usuario?.nombre ?? null}
        />
      ) : scope === 'servicio_directo' ? (
        <ServicioDirectoView
          actor={usuario?.email ?? user?.email ?? 'sistema'}
          actorName={usuario?.nombre ?? null}
        />
      ) : (
      <>
      <div className="filterbar">
        <input
          className="search"
          placeholder="Buscar por código, proveedor, solicitante, ítem, estado, monto, fecha…"
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
        />
        <select
          className="select"
          style={{ maxWidth: 220 }}
          value={filterEstado}
          onChange={(e) => setFilterEstado(e.target.value as ColumnaKanban | '')}
          title="Filtra por estado en Kanban (deja solo esa columna) y en Lista"
        >
          <option value="">Todos los estados</option>
          {conColumnasAlmacen && <option value="revision_almacen">En revisión de almacén</option>}
          <option value="pendiente">Pendientes</option>
          <option value="aprobada">Aprobadas (OP)</option>
          {!soloSolicitud && (<>
          <option value="oc_creada">OC creada</option>
          <option value="oc_aprobada">OC confirmada</option>
          <option value="por_retirar">Pendiente por recibir</option>
          <option value="pagada">Pagadas</option>
          <option value="desistida_proveedor">Proveedor desistió</option>
          </>)}
          <option value="recibida">Recibidas</option>
          <option value="finalizada">Finalizadas</option>
          {conColumnasAlmacen && <option value="atendida_almacen">Atendidas por almacén</option>}
          <option value="cancelada">Canceladas</option>
        </select>
        {/* Realizada por (16-10-2026): el analista que creó la OC; en Kanban y en Lista. */}
        <select
          className="select"
          style={{ maxWidth: 240 }}
          value={filterCreador}
          onChange={(e) => setFilterCreador(e.target.value)}
          aria-label="Realizada por"
          title="Ver solo las órdenes realizadas por un usuario"
        >
          <option value="">Realizada por: todos los usuarios</option>
          {creadores.map((c) => (
            <option key={c.email} value={c.email}>{c.label}</option>
          ))}
        </select>
        <div className="view-toggle" role="tablist" aria-label="Modo de vista">
          <button
            className={viewMode === 'kanban' ? 'active' : ''}
            onClick={() => switchView('kanban')}
            title="Vista Kanban"
          >
            ▦ Kanban
          </button>
          <button
            className={viewMode === 'lista' ? 'active' : ''}
            onClick={() => switchView('lista')}
            title="Vista Lista"
          >
            ☰ Lista
          </button>
        </div>
      </div>

      {loading ? (
        viewMode === 'kanban' ? (
          <div className="compras-skel-board" aria-label="Cargando órdenes">
            {[0, 1, 2, 3].map((col) => (
              <div key={col} className="compras-skel-col">
                <div className="compras-skel" style={{ height: 18, width: '58%' }} />
                {[0, 1, 2].slice(0, col % 2 === 0 ? 3 : 2).map((card) => (
                  <div key={card} className="compras-skel-card">
                    <div className="compras-skel" style={{ height: 13, width: '44%' }} />
                    <div className="compras-skel" style={{ height: 16, width: '86%' }} />
                    <div className="compras-skel" style={{ height: 11, width: '62%' }} />
                  </div>
                ))}
              </div>
            ))}
          </div>
        ) : (
          <div className="compras-skel-table" aria-label="Cargando lista de órdenes">
            {[0, 1, 2, 3, 4, 5].map((r) => (
              <div key={r} className="compras-skel-row">
                <div className="compras-skel" style={{ height: 14, width: '82%' }} />
                <div className="compras-skel" style={{ height: 14, width: '74%' }} />
                <div className="compras-skel" style={{ height: 14, width: '64%' }} />
                <div className="compras-skel" style={{ height: 14, width: '70%' }} />
                <div className="compras-skel" style={{ height: 22, width: '88%', borderRadius: 99 }} />
              </div>
            ))}
          </div>
        )
      ) : (
        <div key={`${scope}-${viewMode}`} className="compras-view-enter">
          {viewMode === 'kanban' ? (
            <KanbanBoard
              ordenes={filteredOrdenes}
              proveedorMap={proveedorMap}
              personaMap={personaMap}
              canManageProcurement={canManageProcurement}
              cols={kanbanCols}
              columnaDe={scope === 'oc' ? columnaOc : scope === 'servicio' ? columnaServicio : undefined}
              onOpen={openDetail}
              onVerWhatsappRetiro={abrirWhatsappRetiro}
              noLeidos={noLeidos}
              // En Órdenes de Compra el tablero muestra hasta 10 por columna (el resto se ve en el
              // Histórico); «Pendiente (cargar ofertas)» queda SIN límite para no ocultar lo que falta cotizar.
              maxPorColumna={scope === 'oc' ? 10 : undefined}
              columnasSinLimite={scope === 'oc' ? ['aprobada', 'por_retirar'] : undefined}
            />
          ) : (
            <OrdenesTable
              ordenes={filteredOrdenes}
              proveedorMap={proveedorMap}
              personaMap={personaMap}
              canManageProcurement={canManageProcurement}
              noLeidos={noLeidos}
              onView={(id) => setModal({ kind: 'detail', ordenId: id })}
              onApprove={(o) => setModal({ kind: 'approve', orden: o })}
            />
          )}
        </div>
      )}
      </>
      )}

      {/* Modal: detalle */}
      {modal.kind === 'detail' && currentDetail && (
        <OrdenDetailModal
          onMinimizar={minimizarDetalle}
          orden={currentDetail}
          proveedor={currentDetail.proveedor_id ? proveedorMap.get(currentDetail.proveedor_id) ?? null : null}
          proveedorMap={proveedorMap}
          personaMap={personaMap}
          isAdmin={isAdmin}
          puedeAprobarOc={puedeAprobarOc}
          canManageProcurement={canManageProcurement}
          enOc={scope === 'oc' || currentDetail.clase === 'servicio'}
          actorEmail={user?.email ?? ''}
          actorUserId={user?.id ?? ''}
          actorNombre={personaMap.get((user?.email ?? '').toLowerCase()) ?? user?.email ?? ''}
          offersReloadKey={offersReloadKey}
          onAddOffer={() => setModal({ kind: 'add-offer', orden: currentDetail })}
          onAcceptedOffer={async () => {
            await refresh();
            setOffersReloadKey((k) => k + 1);
          }}
          onComprobanteSaved={async () => { await refresh(); }}
          onAbrirOrden={openDetail}
          onClose={() => setModal({ kind: 'none' })}
          onApprove={() => setModal({ kind: 'approve', orden: currentDetail })}
          onEditar={() => setModal({ kind: 'edit', orden: currentDetail })}
          onEditarOc={() => setModal({ kind: 'edit-oc', orden: currentDetail })}
          onAsignar={() => setModal({ kind: 'asignar', orden: currentDetail })}
          onConfirmOc={async () => {
            if (!puedeAprobarOc) { toast('Solo los usuarios autorizados para aprobar órdenes de compra (Usuarios > Roles y Permisos) pueden autorizarlas.', 'error'); return; }
            try {
              await aprobarOcsEnLote([currentDetail], usuario?.email ?? user?.email ?? 'sistema', null);
              notify(`OC confirmada: ${currentDetail.oc_codigo ?? currentDetail.codigo} · falta indicar el método de pago (el almacén destino se elige al recibir)`, 'success', { link: '#/app/pedidos' });
              setModal({ kind: 'none' });
              await refresh();
            } catch (e) {
              toast(textoDeError(e, 'Error al confirmar'), 'error');
            }
          }}
          onEnviarPagar={() => setModal({ kind: 'metodo-pago', orden: currentDetail })}
          onCorregirPago={() => setModal({ kind: 'corregir-metodo-pago', orden: currentDetail })}
          onReabrirCancelada={() => setModal({ kind: 'reabrir-cancelada', orden: currentDetail })}
          onCancel={() => setModal({ kind: 'cancel', orden: currentDetail })}
          onAnular={() => setModal({ kind: 'anular-oc', orden: currentDetail })}
          onModificar={() => setModal({ kind: 'modificar-oc', orden: currentDetail })}
          onDesistir={() => setModal({ kind: 'desistir', orden: currentDetail })}
          onCambiarProveedor={() => setModal({ kind: 'cambiar-proveedor', orden: currentDetail })}
          onConfirmarRetiro={() => setModal({ kind: 'confirmar-retiro', orden: currentDetail })}
          onReceive={() => setModal({ kind: 'receive', orden: currentDetail })}
          onAbono={() => setModal({ kind: 'abono', orden: currentDetail })}
          onEditarCredito={() => setModal({ kind: 'editar-credito', orden: currentDetail })}
          onEnviarRecepcion={async () => {
            try {
              await enviarCreditoARecepcion(currentDetail, usuario?.email ?? user?.email ?? 'sistema');
              notify(`Crédito pagado · ${currentDetail.oc_codigo ?? currentDetail.codigo} → Pendiente por recepción`, 'success', { link: '#/app/pedidos' });
              setModal({ kind: 'none' });
              await refresh();
            } catch (e) { toast(textoDeError(e, 'No se pudo enviar a recepción'), 'error'); }
          }}
          onFinalizar={() => setModal({ kind: 'finalizar', orden: currentDetail })}
          usuarioRole={usuario?.role ?? null}
          onSeePriceHistory={(sku, nombre) =>
            setModal({ kind: 'price-history', sku, nombre })
          }
        />
      )}

      {/* Modal: crear */}
      {modal.kind === 'create' && (
        <CrearOrdenModal
          productos={productos}
          usuario={usuario}
          authEmail={user?.email ?? ''}
          compraFija={modal.compraFija ?? null}
          onClose={() => setModal({ kind: 'none' })}
          onCreated={async () => {
            setModal({ kind: 'none' });
            await refresh();
            // El Mercado de compras fijas atiende las alertas de la cocina, igual que la Solicitud de Mercado.
            if (modal.compraFija?.finalidad === FINALIDAD_MERCADO_FIJA) await marcarTodasAtendidas(user?.email).catch(() => {});
            await loadAlertas();
            if (modal.compraFija) void refreshComprasFijas();
          }}
        />
      )}

      {comprasFijasOpen && (
        <ComprasFijasModal productos={productos} proveedores={proveedores} puedeEditar={canManageProcurement}
          onProductoCreado={(p) => setProductos((prev) => prev.some((x) => x.id === p.id) ? prev : [...prev, p])}
          onGenerarSolicitud={generarSolicitudFija} onGenerarDirecta={generarCompraDirectaFija}
          onClose={() => setComprasFijasOpen(false)} />
      )}

      {/* Modal: SOLICITUD DE MERCADO (botón independiente · COCINA · urgente · Víveres y Art. de Limpieza) */}
      {porPagarOpen && <PendientesPorPagarModal onClose={() => setPorPagarOpen(false)} />}
      {reporteOpen && <ReporteComprasModal onClose={() => setReporteOpen(false)} />}
      {tablaIslrServiciosOpen && <TablaIslrModal onClose={() => setTablaIslrServiciosOpen(false)} />}
      {reporteReintegrosOpen && (!soloSolicitud) && <ReporteReintegrosCompras onClose={() => setReporteReintegrosOpen(false)} />}
      {reporteMoldeableOpen && <ExportarComprasModal onReporteRenglon={() => { setReporteMoldeableOpen(false); setReporteOpen(true); }} onClose={() => setReporteMoldeableOpen(false)} onCierreDiario={() => { setReporteMoldeableOpen(false); setCierreOpen(true); }} />}
      {cierreOpen && <CierreDiarioModal onClose={() => setCierreOpen(false)} />}

      {modal.kind === 'mercado' && (
        <SolicitudMercadoModal
          productos={productos}
          usuario={usuario}
          authEmail={user?.email ?? ''}
          onClose={() => setModal({ kind: 'none' })}
          onCreated={async () => {
            // La Solicitud de Mercado atiende las alertas pendientes de cocina.
            await marcarTodasAtendidas(user?.email).catch(() => {});
            setModal({ kind: 'none' });
            await refresh();
            await loadAlertas();
          }}
        />
      )}

      {/* Modal: nuevo servicio (clase='servicio') */}
      {modal.kind === 'create-servicio' && (
        <NuevoServicioModal
          usuario={usuario}
          authEmail={user?.email ?? ''}
          onClose={() => setModal({ kind: 'none' })}
          onCreated={async () => { setModal({ kind: 'none' }); await refresh(); }}
        />
      )}

      {/* Modal: editar OP (solo pendiente, antes de aprobación del GG).
          Los servicios se editan con el FORMATO DE SERVICIO (no el de productos). */}
      {modal.kind === 'edit' && modal.orden.clase === 'servicio' && (
        <NuevoServicioModal
          usuario={usuario}
          authEmail={user?.email ?? ''}
          orden={modal.orden}
          onClose={() => setModal({ kind: 'none' })}
          onCreated={async () => { setModal({ kind: 'none' }); await refresh(); }}
        />
      )}
      {modal.kind === 'edit' && modal.orden.clase !== 'servicio' && (
        <CrearOrdenModal
          productos={productos}
          usuario={usuario}
          authEmail={user?.email ?? ''}
          orden={modal.orden}
          onClose={() => setModal({ kind: 'none' })}
          onCreated={async () => {
            setModal({ kind: 'none' });
            await refresh();
          }}
        />
      )}

      {/* Modal: editar OC (oc_creada, confirmada_metodo u oc_aprobada; solo un cambio material la reabre) */}
      {modal.kind === 'edit-oc' && (
        <EditarOcModal
          orden={modal.orden}
          proveedores={proveedores}
          proveedorMap={proveedorMap}
          productos={productos}
          actorEmail={usuario?.email ?? user?.email ?? 'sistema'}
          onClose={() => setModal({ kind: 'none' })}
          onSaved={async () => { setModal({ kind: 'none' }); await refresh(); }}
        />
      )}

      {/* Modal: asignar proveedores por producto (OC multi-proveedor) */}
      {modal.kind === 'asignar' && (
        <AsignarProveedoresModal
          orden={modal.orden}
          proveedorMap={proveedorMap}
          actorEmail={usuario?.email ?? user?.email ?? 'sistema'}
          onClose={() => setModal({ kind: 'none' })}
          onDone={async () => { setModal({ kind: 'none' }); await refresh(); }}
        />
      )}

      {/* Modal: catálogos de pedidos (clasificación + unidad solicitante) */}
      {modal.kind === 'catalogo' && (
        <CatalogoPedidosModal
          actor={user?.email ?? ''}
          onClose={() => setModal({ kind: 'none' })}
        />
      )}

      {/* Modal: agregar oferta */}
      {modal.kind === 'add-offer' && (
        <AddOfferGate
          orden={modal.orden}
          proveedores={proveedores}
          registradoPorEmail={user?.email ?? ''}
          onClose={() => setModal({ kind: 'detail', ordenId: modal.orden.id })}
          onCreated={() => {
            setOffersReloadKey((k) => k + 1);
            setModal({ kind: 'detail', ordenId: modal.orden.id });
          }}
        />
      )}

      {/* Modal: aprobar */}
      {modal.kind === 'approve' && (
        <ConfirmDialog
          title="Aprobar orden"
          message={`Aprobar ${modal.orden.codigo} por ${money(modal.orden.total, modal.orden.moneda)}.`}
          confirmText="Aprobar"
          onCancel={() => setModal({ kind: 'none' })}
          onConfirm={async () => {
            try {
              await aprobarOrden(modal.orden, usuario?.email ?? user?.email ?? 'sistema');
              notify(`Orden aprobada: ${modal.orden.codigo}`, 'success', { link: '#/app/pedidos' });
              setModal({ kind: 'none' });
              await refresh();
            } catch (e) {
              toast(textoDeError(e, 'Error al aprobar'), 'error');
            }
          }}
        />
      )}

      {modal.kind === 'reabrir-cancelada' && (
        <MotivoModal
          title={`Reabrir ${modal.orden.oc_codigo ?? modal.orden.codigo}`}
          confirmText="Reabrir orden"
          intro="La orden volverá a «Pendiente por cargar ofertas» con las cotizaciones que ya tiene."
          label="Motivo de reapertura"
          onClose={() => setModal({ kind: 'detail', ordenId: modal.orden.id })}
          onConfirm={async (motivo) => {
            try {
              await reabrirOrdenCancelada(modal.orden.id, motivo);
              await refresh();
              setFilterEstado('');
              setModal({ kind: 'detail', ordenId: modal.orden.id });
              toast('Orden reabierta · Pendiente por cargar ofertas', 'success');
            } catch (e) {
              toast(e instanceof Error ? e.message : 'No se pudo reabrir la orden', 'error');
            }
          }}
        />
      )}

      {/* Modal: cancelar */}
      {modal.kind === 'cancel' && (
        <MotivoModal
          title={`Cancelar ${modal.orden.codigo}`}
          confirmText="Cancelar orden"
          danger
          confirmMessage={`¿Seguro que querés cancelar la orden ${modal.orden.codigo}?`}
          intro="Cancelar la orden. Útil cuando el cliente solicita cancelar o la empresa desiste del proyecto."
          label="Motivo"
          onClose={() => setModal({ kind: 'none' })}
          onConfirm={async (motivo) => {
            try {
              const cancelada = modal.orden;
              await cancelarOrden(cancelada, usuario?.email ?? user?.email ?? 'sistema', motivo);
              if (cancelada.clase === 'servicio') {
                try {
                  for (const repuesto of await repuestosPendientesDeReversa(cancelada.id)) {
                    await registrarMovimiento({
                      ...repuesto, tipo: 'entrada',
                      actor: usuario?.email ?? user?.email ?? 'sistema', actor_name: usuario?.nombre ?? null,
                      ref_tipo: 'servicio_reversa', ref_id: cancelada.id, ref_codigo: cancelada.codigo ?? undefined,
                      detalle: `Reversa de repuesto · servicio ${cancelada.codigo ?? ''} cancelado`,
                      precio_unitario: null,
                    });
                  }
                } catch {
                  toast('La orden se canceló, pero quedaron repuestos pendientes de devolver al inventario.', 'warning');
                }
              }
              notify(`Orden cancelada: ${modal.orden.codigo}`, 'warning', { link: '#/app/pedidos' });
              setModal({ kind: 'none' });
              await refresh();
            } catch (e) {
              toast(textoDeError(e, 'Error al cancelar'), 'error');
            }
          }}
        />
      )}

      {/* Modal: confirmar el retiro de una OC pagada (06-11-2026) */}
      {modal.kind === 'confirmar-retiro' && (
        <ConfirmarRetiroModal
          orden={modal.orden}
          proveedorNombre={modal.orden.proveedor_id ? proveedorMap.get(modal.orden.proveedor_id)?.razon_social ?? null : null}
          actorEmail={usuario?.email ?? user?.email ?? 'sistema'}
          onClose={() => setModal({ kind: 'detail', ordenId: modal.orden.id })}
          onHecho={async (o) => {
            // 27-11-2026: el aviso se arma SOLO aquí, una vez, con la orden ya guardada.
            // Nunca desde refresh/realtime (reelegir transporte también refresca el retiro).
            const texto = armarMensajeRetiro(o, usuario?.email ?? user?.email ?? null);
            setMensajeRetiroWs(texto ? { titulo: `Confirmar retiro · ${o.oc_codigo ?? o.codigo}`, texto } : null);
            notify(`Retiro confirmado · ${o.oc_codigo ?? o.codigo} · ${etiquetaEntrega(o.entrega_modalidad)}`, 'success', { link: '#/app/pedidos' });
            await refresh();
            setModal({ kind: 'detail', ordenId: o.id });
          }}
        />
      )}
      {mensajeRetiroWs && (
        <MensajeWhatsappModal
          titulo={mensajeRetiroWs.titulo}
          texto={mensajeRetiroWs.texto}
          onClose={() => setMensajeRetiroWs(null)}
        />
      )}

      {/* Modal: desistir proveedor */}
      {modal.kind === 'desistir' && (
        <MotivoModal
          title={`Desistimiento · ${modal.orden.codigo}`}
          confirmText="Registrar desistimiento"
          danger
          intro="Registra que el proveedor no cumplió. La orden quedará abierta para reasignar a otro proveedor."
          label="¿Por qué no cumplió?"
          placeholder="No respondió, no entregó a tiempo, retiró la propuesta…"
          onClose={() => setModal({ kind: 'none' })}
          onConfirm={async (motivo) => {
            try {
              await desistirProveedor(
                modal.orden,
                usuario?.email ?? user?.email ?? 'sistema',
                motivo
              );
              notify(`Proveedor desistió en ${modal.orden.codigo} · abierta para reasignar`, 'warning', { link: '#/app/pedidos' });
              setModal({ kind: 'none' });
              await refresh();
            } catch (e) {
              toast(textoDeError(e, 'Error'), 'error');
            }
          }}
        />
      )}

      {/* Modal: cambiar de proveedor una OC en «Confirmada pagar» (07-11-2026): vuelve a cotizar
          y el Gerente la aprueba de nuevo. */}
      {modal.kind === 'cambiar-proveedor' && (
        <MotivoModal
          title={`Cambiar de proveedor · ${modal.orden.oc_codigo ?? modal.orden.codigo}`}
          confirmText="Cambiar de proveedor (volver a cotizar)"
          danger
          intro="La OC sale de Tesorería y vuelve a «Pendiente por cargar ofertas»: se reabren las cotizaciones para escoger el nuevo proveedor y después el Gerente General la vuelve a aprobar. Se borran la confirmación, el método de pago y los datos del beneficiario (eran del proveedor anterior). Todo queda en la trazabilidad."
          label="Motivo del cambio de proveedor"
          placeholder="No tiene el material, cambió el precio, no responde…"
          onClose={() => setModal({ kind: 'none' })}
          onConfirm={async (motivo) => {
            try {
              await reabrirOcAOfertas(modal.orden, usuario?.email ?? user?.email ?? 'sistema', motivo);
              notify(`OC ${modal.orden.oc_codigo ?? modal.orden.codigo} · cambio de proveedor: salió de Tesorería y vuelve a «cargar ofertas» para escoger la nueva cotización`, 'warning', { link: '#/app/pedidos' });
              setModal({ kind: 'none' });
              await refresh();
              setOffersReloadKey((k) => k + 1);
            } catch (e) {
              toast(textoDeError(e, 'No se pudo cambiar de proveedor'), 'error');
            }
          }}
        />
      )}

      {/* Modal: anular OC (pendiente de aprobación del gerente) */}
      {modal.kind === 'anular-oc' && (
        <MotivoModal
          title={`Anular OC · ${modal.orden.oc_codigo ?? modal.orden.codigo}`}
          confirmText="Anular OC"
          danger
          confirmMessage={`¿Seguro que querés anular la OC ${modal.orden.oc_codigo ?? modal.orden.codigo}?`}
          intro="La OC pasa a estado ANULADA y no continúa el flujo. No mueve inventario ni caja."
          label="Motivo de la anulación"
          placeholder="Ya no se requiere, error de carga, se reemplaza por otra…"
          onClose={() => setModal({ kind: 'none' })}
          onConfirm={async (motivo) => {
            try {
              await anularOrden(modal.orden, usuario?.email ?? user?.email ?? 'sistema', motivo);
              notify(`OC anulada: ${modal.orden.oc_codigo ?? modal.orden.codigo}`, 'warning', { link: '#/app/pedidos' });
              setModal({ kind: 'none' });
              await refresh();
            } catch (e) {
              toast(textoDeError(e, 'Error al anular'), 'error');
            }
          }}
        />
      )}

      {/* Modal: modificar OC → vuelve a la etapa de ofertas para re-elegir */}
      {modal.kind === 'modificar-oc' && (
        <ConfirmDialog
          title={`Modificar OC · ${modal.orden.oc_codigo ?? modal.orden.codigo}`}
          message="La OC vuelve a “Pendiente · cargar ofertas”: se reabren las ofertas de los proveedores para que elijas de nuevo la ganadora. ¿Continuar?"
          confirmText="Modificar (volver a ofertas)"
          onCancel={() => setModal({ kind: 'none' })}
          onConfirm={async () => {
            try {
              await reabrirOcAOfertas(modal.orden, usuario?.email ?? user?.email ?? 'sistema');
              notify(`OC ${modal.orden.oc_codigo ?? modal.orden.codigo} reabierta para re-elegir oferta`, 'info', { link: '#/app/pedidos' });
              setModal({ kind: 'none' });
              await refresh();
            } catch (e) {
              toast(textoDeError(e, 'Error al modificar'), 'error');
            }
          }}
        />
      )}

      {/* Modal: indicar método de pago (multipago) → Enviar para Pagar */}
      {modal.kind === 'metodo-pago' && (
        <MetodoPagoModal
          orden={modal.orden}
          proveedorActual={modal.orden.proveedor_id ? proveedorMap.get(modal.orden.proveedor_id) ?? null : null}
          onClose={() => setModal({ kind: 'none' })}
          // Cambiar de proveedor = volver a cotizar: la OC regresa a «cargar ofertas» (con su motivo en la traza).
          onReabrir={async (motivo) => {
            const email = usuario?.email ?? user?.email ?? 'sistema';
            await reabrirOcAOfertas(modal.orden, email, motivo);
            notify(`OC ${modal.orden.oc_codigo ?? modal.orden.codigo} · cambio de proveedor: vuelve a «cargar ofertas» para escoger nueva cotización`, 'info', { link: '#/app/pedidos' });
            setModal({ kind: 'none' });
            await refresh();
            setOffersReloadKey((k) => k + 1);
          }}
          onSent={async (metodos, soporte, qr, descuentoPago) => {
            try {
              const email = usuario?.email ?? user?.email ?? 'sistema';
              const codigo = modal.orden.oc_codigo ?? modal.orden.codigo;
              await indicarMetodoPago(modal.orden, metodos, email, soporte, qr, descuentoPago);
              if (soporte.retencionMomento === 'antes') {
                // Flujo nuevo: primero Retenciones; Tesorería la ve cuando la retención esté hecha.
                notify(`OC ${codigo} · se retiene ANTES de pagar: va primero a Retenciones y después a Tesorería`, 'success', { link: '#/app/retenciones' });
              } else {
                const extra = soporte.retencionMomento === 'despues' ? ' · después de pagada pasa a Retenciones'
                  : soporte.comprobanteTipo === 'factura' ? ' · enviada también a Retenciones' : '';
                notify(`OC ${codigo} enviada para pagar · disponible en Tesorería${extra}`, 'success', { link: '#/app/tesoreria' });
              }
              setModal({ kind: 'none' });
              await refresh();
            } catch (e) {
              toast(textoDeError(e, 'Error al enviar para pagar'), 'error');
              throw e;
            }
          }}
        />
      )}

      {/* Modal: corregir el método de pago de una OC que ya está en «Confirmada pagar».
          No cambia el estado: la OC sigue en la cola de Tesorería, solo cambia cómo se paga. */}
      {modal.kind === 'corregir-metodo-pago' && (
        <MetodoPagoModal
          orden={modal.orden}
          proveedorActual={modal.orden.proveedor_id ? proveedorMap.get(modal.orden.proveedor_id) ?? null : null}
          modo="corregir"
          onClose={() => setModal({ kind: 'none' })}
          onSent={async (metodos, soporte) => {
            try {
              const email = usuario?.email ?? user?.email ?? 'sistema';
              const codigo = modal.orden.oc_codigo ?? modal.orden.codigo;
              await corregirMetodoPago(modal.orden, metodos, email, soporte.numeroAdministracion, soporte.entregaModalidad);
              notify(modal.orden.estado === 'cuenta_abierta'
                ? `${codigo} · método de pago del crédito indicado · sale en el WhatsApp y Tesorería lo ve al abonar`
                : `OC ${codigo} · método de pago corregido · Tesorería ya ve los datos nuevos`, 'success', { link: '#/app/tesoreria' });
              setModal({ kind: 'none' });
              await refresh();
            } catch (e) {
              toast(textoDeError(e, 'Error al corregir el método de pago'), 'error');
              throw e;
            }
          }}
        />
      )}

      {/* Modal: recepción (parcial) — confirma cuánto entró por ítem */}
      {modal.kind === 'receive' && (
        <RecepcionParcialModal
          orden={modal.orden}
          onClose={() => setModal({ kind: 'none' })}
          onConfirm={async (recepciones, nota, almacenDestino, sinInventario, despiece) => {
            try {
              const quien = usuario?.email ?? user?.email ?? 'sistema';
              // RES EN CANAL: entra despiezada en cortes y se reparte a las cocinas.
              if (despiece) {
                const { entradas } = await recibirOrdenDespiezada(
                  modal.orden, despiece.skuRes, despiece.datos,
                  almacenDestino, nota, quien, usuario?.nombre ?? null,
                );
                notify(
                  `Res despiezada · ${modal.orden.codigo} · ${entradas.map((e) => `${num(e.kg)} kg → 📦 ${e.almacen}`).join(' · ')}`,
                  'success', { link: '#/app/inventario' },
                );
                setModal({ kind: 'none' });
                await refresh();
                return;
              }
              await recibirOrdenParcial(
                modal.orden,
                recepciones,
                nota,
                quien,
                usuario?.nombre ?? null,
                almacenDestino,
                sinInventario,
              );
              const esContra = modal.orden.condiciones_pago === 'contra_entrega';
              const omitio = sinInventario || modal.orden.sin_inventario === true;
              notify(
                esContra
                  ? `Recepción confirmada · ${modal.orden.codigo} · indicá el método para pagar lo recibido`
                  : omitio
                    ? `Recepción confirmada · ${modal.orden.codigo} · sin sumar al inventario (carga manual)`
                    : `Mercancía recibida · ${modal.orden.codigo} · stock actualizado`,
                'success', { link: esContra || omitio ? '#/app/pedidos' : '#/app/inventario' },
              );
              setModal({ kind: 'none' });
              await refresh();
            } catch (e) {
              toast(textoDeError(e, 'Error al recibir'), 'error');
              throw e;
            }
          }}
        />
      )}

      {/* Modal: registrar abono / ver crédito (cuenta abierta) */}
      {modal.kind === 'abono' && (
        <AbonosModal
          orden={modal.orden}
          onClose={() => setModal({ kind: 'none' })}
          onEditarCredito={() => setModal({ kind: 'editar-credito', orden: modal.orden })}
        />
      )}

      {/* Modal: editar condición de crédito y fecha vigente */}
      {modal.kind === 'editar-credito' && (
        <ModalEditarCredito
          orden={modal.orden}
          actorEmail={usuario?.email ?? user?.email ?? 'sistema'}
          onClose={() => setModal({ kind: 'none' })}
          onSaved={async () => {
            setModal({ kind: 'none' });
            await refresh();
          }}
        />
      )}

      {/* Modal: finalizar pedido + evaluación de recepción (calidad/puntualidad/comentario) */}
      {modal.kind === 'finalizar' && (
        <FinalizarPedidoModal
          orden={modal.orden}
          rolEvaluador={usuario?.role === 'obrero' ? 'almacenista' : 'jefe'}
          onClose={() => setModal({ kind: 'none' })}
          onConfirm={async ({ calidad, puntualidadDias, comentario, factura }) => {
            const actor = usuario?.email ?? user?.email ?? 'sistema';
            // Registrar la evaluación (queda en la trazabilidad PDF y en el correo).
            if (modal.orden.proveedor_id) {
              await crearEvaluacion({
                orden_id: modal.orden.id,
                proveedor_id: modal.orden.proveedor_id,
                calidad,
                puntualidad_dias: puntualidadDias,
                comentario: comentario || null,
                evaluado_por_email: actor,
                evaluado_por_rol: usuario?.role === 'obrero' ? 'almacenista' : 'jefe',
              });
            }
            await finalizarPedido(modal.orden, actor, factura);
            notify(`Pedido finalizado · ${modal.orden.codigo}`, 'success', { link: '#/app/pedidos' });
            setModal({ kind: 'none' });
            await refresh();
          }}
        />
      )}

      {/* Modal: histórico de precios (FASE 1) */}
      {modal.kind === 'price-history' && (
        <HistoricoPreciosModal
          sku={modal.sku}
          nombre={modal.nombre}
          onClose={() => setModal({ kind: 'none' })}
        />
      )}
    </div>
  );
}

/* ─────────────────────────────────────────────
   Gate: carga ofertas existentes y abre AgregarOfertaModal
   ───────────────────────────────────────────── */
function AddOfferGate({
  orden,
  proveedores,
  registradoPorEmail,
  onClose,
  onCreated,
}: {
  orden: Orden;
  proveedores: Proveedor[];
  registradoPorEmail: string;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [ya, setYa] = useState<Set<string> | null>(null);

  // La exclusión se calcula sobre la orden que GUARDA las ofertas (la madre, si esta
  // es una sub-OC). Mirando la orden propia, la lista no coincidía con lo que muestra
  // la comparativa: escondía proveedores por ofertas que el panel no llegaba a mostrar.
  // Se miran los dos lugares, igual que la comparativa: si una oferta vieja quedó
  // en la hija, el proveedor tiene que salir excluido lo mismo, porque el panel SÍ
  // la muestra. Lista y panel tienen que contar lo mismo o vuelve el desconcierto.
  const ordenesOfertas = ordenesConOfertasDe(orden).join(',');
  useEffect(() => {
    let cancelled = false;
    listOfertasDeOrdenes(ordenesOfertas.split(','))
      .then((rows) => { if (!cancelled) setYa(new Set(rows.map((r) => r.proveedor_id))); })
      .catch(() => { if (!cancelled) setYa(new Set()); });
    return () => { cancelled = true; };
  }, [ordenesOfertas]);

  if (!ya) return null;
  return (
    <AgregarOfertaModal
      orden={orden}
      proveedores={proveedores}
      proveedoresYaOfertados={ya}
      registradoPorEmail={registradoPorEmail}
      onClose={onClose}
      onCreated={onCreated}
    />
  );
}

/* ─────────────────────────────────────────────
   Modal: finalizar pedido + evaluación de recepción
   ───────────────────────────────────────────── */
function FinalizarPedidoModal({
  orden,
  rolEvaluador,
  onClose,
  onConfirm,
}: {
  orden: Orden;
  rolEvaluador: 'almacenista' | 'jefe';
  onClose: () => void;
  onConfirm: (data: { calidad: number; puntualidadDias: number; comentario: string; factura: File | null }) => Promise<void>;
}) {
  const [factura, setFactura] = useState<File | null>(null);
  const [calidad, setCalidad] = useState(5);
  const [hoverCalidad, setHoverCalidad] = useState<number | null>(null);
  const [comentario, setComentario] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Fecha prometida (de la oferta elegida) vs fecha de recibido → calcula los días automáticamente.
  const hoyISO = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(new Date());
  const [fechaPrometida, setFechaPrometida] = useState('');
  // En una sub-OC la oferta aceptada vive en la orden madre: buscándola solo acá no
  // aparecía nunca y la fecha prometida salía vacía, así que la puntualidad del
  // proveedor se terminaba evaluando a mano en toda compra multiproveedor.
  const ordenesOferta = ordenesConOfertasDe(orden).join(',');
  useEffect(() => {
    listOfertasDeOrdenes(ordenesOferta.split(','))
      .then((ofs) => {
        // La oferta elegida es la que casó con el proveedor de la orden (aceptada).
        const elegida = ofs.find((o) => o.estado === 'aceptada' && o.proveedor_id === orden.proveedor_id)
          ?? ofs.find((o) => o.proveedor_id === orden.proveedor_id)
          ?? ofs.find((o) => o.fecha_entrega_prometida);
        if (elegida?.fecha_entrega_prometida) setFechaPrometida(elegida.fecha_entrega_prometida.slice(0, 10));
      })
      .catch(() => { /* sin oferta o error de red */ });
  }, [ordenesOferta, orden.proveedor_id]);

  async function handle() {
    setError(null);
    const errFactura = validarArchivoFactura(factura);
    if (errFactura) {
      setError(errFactura);
      return;
    }
    const puntualidadDias = calcularPuntualidadAutomatica(fechaPrometida, hoyISO);
    setSaving(true);
    try {
      await onConfirm({ calidad, puntualidadDias, comentario: comentario.trim(), factura });
    } catch (e) {
      setError(textoDeError(e, 'No se pudo finalizar'));
    } finally {
      setSaving(false);
    }
  }

  const ratingVisual = hoverCalidad ?? calidad;

  return (
    <Modal
      title={`Finalizar pedido · ${orden.codigo}`}
      size="md"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancelar</button>
          <button className="btn btn-primary" onClick={handle} disabled={saving}>
            {saving ? 'Finalizando…' : 'Finalizar'}
          </button>
        </>
      }
    >
      <p className="hint muted" style={{ marginTop: 0, fontSize: '.88rem' }}>
        Confirmá que recibiste todo correctamente y evaluá la recepción
        {orden.proveedor_id ? ' del proveedor' : ''}. Esta evaluación queda en la
        <strong> trazabilidad PDF</strong> y en el correo.
      </p>

      {error && <div className="card" style={{ borderColor: 'var(--danger)', marginBottom: '.75rem' }}><strong>Error:</strong> {error}</div>}

      <div className="form-row">
        <label style={{ display: 'block', marginBottom: '.35rem', fontWeight: 600 }}>Calificación del proveedor *</label>
        <div style={{ display: 'flex', alignItems: 'center', gap: '.75rem', flexWrap: 'wrap' }}>
          <div
            role="group"
            aria-label="Calificación de 1 a 5 estrellas"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            onMouseLeave={() => setHoverCalidad(null)}
          >
            {[1, 2, 3, 4, 5].map((star) => {
              const activo = star <= ratingVisual;
              return (
                <button
                  key={star}
                  type="button"
                  onClick={() => setCalidad(star)}
                  onMouseEnter={() => setHoverCalidad(star)}
                  onFocus={() => setHoverCalidad(star)}
                  onBlur={() => setHoverCalidad(null)}
                  title={CALIDAD_LABELS[star]}
                  aria-label={`${star} estrella${star > 1 ? 's' : ''}`}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: '6px 4px',
                    fontSize: '2.3rem',
                    lineHeight: 1,
                    cursor: 'pointer',
                    color: activo ? 'var(--warning, #f5b133)' : 'rgba(150, 150, 150, 0.35)',
                    transform: activo ? 'scale(1.12)' : 'scale(1)',
                    transition: 'transform 0.15s ease, color 0.15s ease',
                  }}
                >
                  ★
                </button>
              );
            })}
          </div>
          <span style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text)' }}>
            {CALIDAD_LABELS[ratingVisual]}
          </span>
        </div>
      </div>

      {/* Cargar la factura al finalizar (queda en la calificación del proveedor). */}
      <div className="form-row">
        <label>CARGAR FACTURA {orden.factura_path ? '(reemplaza la actual)' : ''}</label>
        <input className="input" type="file" accept="application/pdf,image/*"
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null;
            const err = validarArchivoFactura(f);
            if (err) { setError(err); e.target.value = ''; return; }
            setError(null); setFactura(f);
          }} />
        {factura
          ? <small className="hint muted">✓ {factura.name} ({(factura.size / 1024).toFixed(0)} KB)</small>
          : <small className="hint muted">PDF o imagen · máx. 10 MB.</small>}
      </div>

      <div className="form-row">
        <label>Comentario adicional (opcional)</label>
        <textarea className="input" rows={3} value={comentario} onChange={(e) => setComentario(e.target.value)}
          placeholder="Observaciones de la recepción…" />
      </div>
      <small className="hint muted">Evaluador: {rolEvaluador === 'jefe' ? 'Jefe / analista' : 'Almacenista'}.</small>
    </Modal>
  );
}

/* ─────────────────────────────────────────────
   Modal: indicar método de pago (multipago) y enviar a pagar
   ───────────────────────────────────────────── */
/** Moneda implícita según el método de pago (ya no se elige a mano). */
function monedaPorMetodo(metodo: string): string {
  if (metodo === 'efectivo_bs' || metodo === 'transferencia' || metodo === 'pago_movil') return 'Bs';
  if (metodo === 'binance_usdt') return 'USDT';
  return 'USD'; // divisas_efectivo, zelle, otro
}
/** Monto con su moneda ($ para USD, "Bs 1.000,00" para el resto). */
function fmtMonto(n: number, moneda: string): string {
  const v = Number(n || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return moneda === 'USD' ? `$ ${v}` : `${moneda} ${v}`;
}

function MetodoPagoModal({
  orden,
  proveedorActual,
  modo = 'enviar',
  onClose,
  onSent,
  onReabrir,
}: {
  orden: Orden;
  proveedorActual: Proveedor | null;
  /** 'enviar' = indicar el método y mandar a pagar. 'corregir' = la OC ya está en
   *  Confirmada pagar y solo se arregla CÓMO se le paga (método y datos del beneficiario). */
  modo?: 'enviar' | 'corregir';
  onClose: () => void;
  onSent: (metodos: PagoMetodo[], soporte: { comprobanteTipo: 'nota_entrega' | 'factura'; retencionModo: 'se_paga_despues' | 'completo_reembolso' | null; numeroAdministracion: string | null; retencionMomento?: RetencionMomento | null; retenciones?: RetencionOc[] | null; entregaModalidad?: EntregaModalidad | null }, qr: File | null, descuentoPago: number | null) => Promise<void> | void;
  /** «Cambiar de proveedor»: reabre las cotizaciones de la OC (con su motivo) para escoger otra. Solo al enviar. */
  onReabrir?: (motivo: string) => Promise<void> | void;
}) {
  // Al corregir se arranca con lo que ya tiene la OC (método, moneda, monto y datos),
  // para que el usuario vea y edite exactamente lo que se cargó.
  const corrigiendo = modo === 'corregir';
  const [legs, setLegs] = useState<PagoMetodo[]>(() => {
    const previos = corrigiendo ? legsDesdeMetodoPago(orden.metodo_pago, monedaPorMetodo) : [];
    return previos.length
      ? previos
      : [{ metodo: 'divisas_efectivo', moneda: monedaPorMetodo('divisas_efectivo'), monto: 0 }];
  });
  const [qr, setQr] = useState<File | null>(null); // imagen / QR de pago (ej. QR de Binance) para Tesorería
  const [saving, setSaving] = useState(false);
  const [tablaIslrPago, setTablaIslrPago] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Datos de pago del proveedor ya guardados (para precargar por método).
  const [datosGuardados, setDatosGuardados] = useState<Record<string, DatosPago>>({});
  const proveedorId = orden.proveedor_id ?? '';
  // CAMBIAR DE PROVEEDOR (20-10-2026): no se cambia a dedo, se vuelve a COTIZAR: la OC regresa a
  // «cargar ofertas», se agrega la nueva cotización y se escoge la ganadora; después el Gerente la
  // confirma de nuevo. Solo en «indicar método de pago» (una OC contra entrega ya recibida no).
  const puedeCambiarProveedor = !corrigiendo && orden.estado === 'confirmada_metodo' && !!onReabrir;
  const [reabriendo, setReabriendo] = useState(false);
  // Motivo (obligatorio): queda en la traza de la OC.
  const [motivoCambio, setMotivoCambio] = useState('');
  // TELÉFONO de administración del PROVEEDOR (14-10-2026): el número de teléfono de la
  // administración del proveedor (a quien se le avisa del pago / se le pide la factura).
  // Es obligatorio y se pide UNA vez: la primera OC que se manda a pagar lo carga y queda
  // en la ficha del proveedor; las siguientes lo traen precargado (se puede corregir).
  // Cada OC guarda su copia y la ven Tesorería (al pagar) y Retenciones (certificados).
  // (Columna `numero_administracion`: nació como "número" y resultó ser un teléfono.)
  const numeroAdminGuardado = proveedorActual?.numero_administracion ?? '';
  const [numeroAdmin, setNumeroAdmin] = useState<string>(orden.numero_administracion || numeroAdminGuardado);
  useEffect(() => { setNumeroAdmin(orden.numero_administracion || numeroAdminGuardado); }, [proveedorId, numeroAdminGuardado, orden.numero_administracion]);
  // Contra entrega: ya se recibió y verificó; se confirma la Nota de entrega antes de pagar.
  const esContraEntrega = orden.condiciones_pago === 'contra_entrega';
  const [notaEntrega, setNotaEntrega] = useState(false);
  // 04-11-2026: ¿quién entrega una vez pagada? Delivery, Carga pesada o el proveedor (a domicilio).
  const conEntrega = pideEntrega(orden);
  const [entrega, setEntrega] = useState<EntregaModalidad | null>(orden.entrega_modalidad ?? null);
  // Soporte: Nota de entrega → directo a Tesorería. Factura → además pasa por Retenciones.
  const [comprobanteTipo, setComprobanteTipo] = useState<'nota_entrega' | 'factura'>('nota_entrega');
  // Flujo nuevo de compras (30-10-2026): ¿se retiene ANTES o DESPUÉS de pagar? Solo con el
  // flujo prendido y al enviar a pagar. 'antes' → cola «antes» de Retenciones; 'despues' → ya pagada.
  // 31-10-2026: solo las órdenes NUEVAS; las que ya estaban en curso se pagan como siempre.
  // 01-11-2026: OPCIONAL y no frena el pago (Tesorería paga igual, retenida o no).
  // 03-11-2026: para toda orden con Factura (ya no solo las del flujo nuevo); la pregunta
  // vieja «se paga después / completo y reembolso» se quitó.
  const pideMomentoRet = !corrigiendo && comprobanteTipo === 'factura';
  const [retMomento, setRetMomento] = useState<RetencionMomento | null>(
    orden.retencion_momento === 'antes' || orden.retencion_momento === 'despues' ? orden.retencion_momento : null,
  );
  // Descuento en el pago (opcional): reduce el monto a pagar en Tesorería (no el total OC).
  // Se puede indicar en % (sobre el total) o como monto manual.
  const [incluyeDesc, setIncluyeDesc] = useState(false);
  const [descModo, setDescModo] = useState<'monto' | 'pct'>('monto');
  const [descStr, setDescStr] = useState('');
  const monedaOrden = orden.moneda ?? 'USD';

  // 13-11-2026: switch visual $ / Bs para ayudar al analista con cálculos de conversión
  const [vistaMoneda, setVistaMoneda] = useState<'USD' | 'Bs'>('USD');
  const [tasaBcv, setTasaBcv] = useState<number | null>(null);
  useEffect(() => {
    let vivo = true;
    getTasaHoy().then((t) => {
      if (vivo && t.usd && Number(t.usd) > 0) setTasaBcv(Number(t.usd));
    }).catch(() => {});
    return () => { vivo = false; };
  }, []);

  const fmtVista = (valUsd: number) => {
    if (vistaMoneda === 'Bs' && tasaBcv && tasaBcv > 0 && monedaOrden !== 'Bs') {
      const bs = Math.round((Number(valUsd) || 0) * tasaBcv * 100) / 100;
      return `Bs ${bs.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
    return money(valUsd, monedaOrden);
  };
  const baseTotal = esContraEntrega && orden.recibido_total != null ? Number(orden.recibido_total) : Number(orden.total);
  const descPct = incluyeDesc && descModo === 'pct' ? Math.max(0, Math.min(100, Number(descStr) || 0)) : 0;
  const descNum = !incluyeDesc ? 0
    : descModo === 'pct'
      ? Math.round(baseTotal * descPct) / 100                              // total × % , a 2 decimales
      : Math.max(0, Math.round((Number(descStr) || 0) * 100) / 100);       // monto manual
  const netoAPagar = Math.round(Math.max(0, baseTotal - descNum) * 100) / 100;
  // Bases legales de retención (IVA sobre el IVA facturado, ISLR e ISAE sobre base imponible neta, IGTF sobre el total).
  const ivaOrden = Math.max(0, Number(orden.iva) || 0);
  const igtfOrden = Math.max(0, Number(orden.igtf) || 0);
  const baseImponibleCalc = Math.max(0, Math.round((netoAPagar - ivaOrden - igtfOrden) * 100) / 100);
  const basesRetencion: BasesRetencionOc = useMemo(() => ({
    total: netoAPagar,
    baseImponible: baseImponibleCalc > 0 ? baseImponibleCalc : netoAPagar,
    baseIslr: baseIslrDeServicios({ tipo: orden.clase === 'servicio' ? 'servicio' : orden.tipo, items: orden.items }, baseImponibleCalc),
    iva: ivaOrden,
  }), [netoAPagar, baseImponibleCalc, ivaOrden, orden]);

  // Retenciones por tipo (03-11-2026): qué retienen y cuánto (% según base legal o monto fijo).
  // 08-11-2026: cada impuesto dice si se paga en $ o en Bs (en Bs solo lo ve Tesorería).
  const [retMarc, setRetMarc] = useState<Partial<Record<TipoRetencion, { modo: 'pct' | 'monto'; valor: string; moneda_pago: MonedaImpuesto }>>>({});
  const retenciones = useMemo(() => armarRetenciones(
    Object.fromEntries(Object.entries(retMarc).map(([k, v]) => [k, { modo: v!.modo, valor: Number(String(v!.valor).replace(',', '.')) || 0, moneda_pago: v!.moneda_pago }])),
    basesRetencion,
  ), [retMarc, basesRetencion]);
  const totalRet = totalRetenciones(retenciones);

  // Precarga los datos de pago guardados del proveedor SELECCIONADO (no del original).
  useEffect(() => {
    if (!proveedorId) { setDatosGuardados({}); return; }
    listDatosPago(proveedorId).then(setDatosGuardados).catch(() => setDatosGuardados({}));
  }, [proveedorId]);

  function setLeg(i: number, patch: Partial<PagoMetodo>) {
    setLegs((ls) => ls.map((l, k) => (k === i ? { ...l, ...patch } : l)));
  }
  // Al cambiar de método, precarga los datos guardados del proveedor para ese método.
  function cambiarMetodo(i: number, metodo: string) {
    setLeg(i, { metodo, moneda: monedaPorMetodo(metodo), datos: requiereDatos(metodo) ? (datosGuardados[metodo] ?? {}) : undefined });
  }
  function addLeg() { setLegs((ls) => [...ls, { metodo: 'transferencia', moneda: monedaPorMetodo('transferencia'), monto: 0, datos: datosGuardados['transferencia'] ?? {} }]); }
  function removeLeg(i: number) { setLegs((ls) => ls.filter((_, k) => k !== i)); }

  const validos = legs.filter((l) => l.metodo && l.moneda);
  // Multipago = 2+ métodos: ahí sí se indica desde la OC cuánto va por cada moneda.
  const esMultipago = validos.length > 1;
  // Total indicado por moneda (informa a Tesorería el reparto previsto).
  const totalesPorMoneda = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of validos) if ((l.monto ?? 0) > 0) m.set(l.moneda, Math.round(((m.get(l.moneda) ?? 0) + Number(l.monto)) * 100) / 100);
    return [...m.entries()];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [legs]);

  async function handleSend() {
    setError(null);
    if (!proveedorId) { setError('Indicá el proveedor.'); return; }
    // Cambiar de proveedor: no se indica método de pago; se reabren las cotizaciones (con su MOTIVO, que queda en la traza).
    if (reabriendo) {
      const errMotivo = errorMotivoCambio(motivoCambio);
      if (errMotivo) { setError(errMotivo); return; }
      setSaving(true);
      try { await onReabrir?.(motivoCambio.trim()); }
      catch (e) { setError(textoDeError(e, 'No se pudo reabrir la cotización')); }
      finally { setSaving(false); }
      return;
    }
    if (!numeroAdmin.trim()) { setError('Indicá el teléfono de administración del proveedor: se carga una sola vez y queda en su ficha.'); return; }
    if (!telefonoAdministracionValido(numeroAdmin)) { setError('El teléfono de administración no parece un teléfono (mínimo 7 dígitos; se admiten +, espacios, guiones y paréntesis).'); return; }
    if (!validos.length) { setError('Indicá al menos un método de pago.'); return; }
    // En multipago, cada método/moneda debe llevar su monto (es el reparto que define la OC).
    if (esMultipago && validos.some((l) => !((l.monto ?? 0) > 0))) {
      setError('En multipago, indicá el monto por cada método/moneda.'); return;
    }
    if (esContraEntrega && !corrigiendo && !notaEntrega) { setError('Confirmá la Nota de entrega (verificaste lo recibido) antes de enviar a pagar.'); return; }
    // 11-11-2026: al CORREGIR (crédito o Confirmada pagar) el selector de quién entrega no se muestra, así que
    // no se exige: el error trababa «Método de pago del crédito» (OC-2026-0246). Se conserva el que tenga.
    if (conEntrega && !entrega && !corrigiendo) { setError('Indica quién entrega: Delivery, Carga pesada o Con entrega a domicilio.'); return; }
    if (pideMomentoRet && retMomento && Object.keys(retMarc).length && retenciones.length < Object.keys(retMarc).length) {
      setError('Indica el % o el monto de cada retención marcada (o desmárcala).'); return;
    }
    if (pideMomentoRet && retMomento === 'antes' && totalRet > netoAPagar) { setError('Las retenciones no pueden superar el monto a pagar.'); return; }
    if (incluyeDesc) {
      if (descNum <= 0) { setError('Indicá el monto del descuento o desmarcá «El pago incluye descuento».'); return; }
      if (descNum > baseTotal) { setError('El descuento no puede superar el total de la OC.'); return; }
    }
    const repartoBsUsd = esMultipago && monedaOrden === 'USD' && orden.estado !== 'cuenta_abierta'
      && validos.some((leg) => leg.moneda === 'Bs')
      && validos.some((leg) => leg.moneda !== 'Bs')
      && validos.every((leg) => ['Bs', 'USD', 'USDT'].includes(leg.moneda));
    if (repartoBsUsd) {
      if (!tasaBcv) { setError('La tasa BCV es necesaria para validar el reparto en bolívares y divisas.'); return; }
      const equivalenteUsd = validos.reduce((total, leg) => total + leg.monto / (leg.moneda === 'Bs' ? tasaBcv : 1), 0);
      const esperado = netoAPagar - (pideMomentoRet && retMomento === 'antes' ? totalRet : 0);
      if (Math.abs(Math.round(equivalenteUsd * 100) / 100 - esperado) > 0.011) {
        setError(`El reparto equivale a ${money(equivalenteUsd, 'USD')} y debe sumar ${money(esperado, 'USD')}. Revisa el monto en bolívares.`);
        return;
      }
    }
    // Validar datos del proveedor en los métodos que los requieren.
    for (const l of validos) {
      if (requiereDatos(l.metodo)) {
        const err = validarDatosPago(l.metodo, l.datos ?? {});
        if (err) { setError(`${METODOS_PAGO.find((m) => m.value === l.metodo)?.label}: ${err}`); return; }
      }
    }
    setSaving(true);
    try {
      // El número queda en la ficha del proveedor (si es nuevo o cambió) ANTES del envío:
      // si falla, se avisa y no se manda a pagar sin el dato.
      const numero = numeroAdmin.trim() || null;
      if (numero && numero !== numeroAdminGuardado) await fijarNumeroAdministracionProveedor(proveedorId, numero);
      await onSent(validos, {
        comprobanteTipo, retencionModo: null, numeroAdministracion: numero,
        ...(conEntrega && entrega ? { entregaModalidad: entrega } : {}),
        ...(pideMomentoRet && retMomento ? { retencionMomento: retMomento } : {}),
        ...(pideMomentoRet && retMomento && retenciones.length ? { retenciones } : {}),
      }, qr, incluyeDesc && descNum > 0 ? descNum : null);
    }
    catch (e) { setError(textoDeError(e, 'No se pudo enviar')); }
    finally { setSaving(false); }
  }

  return (
    <Modal
      title={`${corrigiendo ? (orden.estado === 'cuenta_abierta' ? 'Método de pago del crédito' : 'Corregir método de pago') : 'Método de pago'} · ${orden.clase === 'servicio' ? `SERVICIO ${orden.codigo}` : `OC ${orden.oc_codigo ?? orden.codigo}`}`}
      size="lg"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancelar</button>
          <button className="btn btn-primary" onClick={handleSend} disabled={saving}>
            {saving ? 'Guardando…' : corrigiendo ? '💾 Guardar corrección' : reabriendo ? '↩ Reabrir cotizaciones' : '💳 Enviar para Pagar'}
          </button>
        </>
      }
    >
      {corrigiendo && orden.estado === 'cuenta_abierta' ? (
        <p className="hint muted" style={{ marginTop: 0, fontSize: '.88rem' }}>
          Indica <strong>cómo se le paga al proveedor</strong> esta cuenta a crédito: el método y los datos del beneficiario.
          La cuenta <strong>no se mueve</strong>: sigue abierta y Tesorería registra los abonos. El método sale en el
          <strong> WhatsApp para pagar</strong>, queda en la trazabilidad y los datos se guardan en la ficha del proveedor.
        </p>
      ) : corrigiendo ? (
        <p className="hint muted" style={{ marginTop: 0, fontSize: '.88rem' }}>
          Corregí <strong>cómo se le paga al proveedor</strong>: el método y los datos del beneficiario (banco, CI/RIF, teléfono, cuenta).
          La OC <strong>no se mueve</strong>: sigue en <strong>Confirmada pagar</strong> y en la cola de Tesorería. El cambio queda
          firmado en la trazabilidad y los datos corregidos se guardan en la ficha del proveedor.
        </p>
      ) : (
      <p className="hint muted" style={{ marginTop: 0, fontSize: '.88rem' }}>
        Indicá <strong>con qué método(s)</strong> se va a pagar la OC ({orden.condiciones_pago === 'contra_entrega' && orden.recibido_total != null
          ? <>recibido <strong>{money(orden.recibido_total)}</strong></>
          : <>total <strong>{money(orden.total)}</strong></>}). Podés combinar
        varios (<strong>multipago</strong>); en ese caso <strong>indicá cuánto va por cada método/moneda</strong>. Con un solo método, el monto lo define Tesorería al pagar. Al enviar pasa a <strong>Confirmada pagar</strong> y aparece en Tesorería.
      </p>
      )}

      {/* Opción de pago escogida por el analista */}
      {(orden.modalidad_pago || orden.pago_en_divisa || orden.oferta_precio_bcv != null) && (
        <div className="card" style={{ margin: '0 0 .75rem', padding: '.65rem .85rem', borderLeft: '4px solid var(--brand, #ff8a00)', background: 'var(--bg-1)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '.4rem' }}>
            <span style={{ fontWeight: 600 }}>Opción de pago elegida por el analista:</span>
            {orden.modalidad_pago === 'usd' || orden.pago_en_divisa ? (
              <span className="badge success" style={{ fontWeight: 600, fontSize: '.8rem' }}>
                💵 Pago en $ (USD / Divisa) · {money(orden.total, 'USD')}
              </span>
            ) : (
              <span className="badge" style={{ fontWeight: 600, fontSize: '.8rem', background: 'rgba(59,130,246,.15)', color: 'var(--primary)' }}>
                🏦 Pago en Bs al cambio (tasa BCV) · {money(orden.total, orden.moneda ?? 'USD')}
              </span>
            )}
          </div>
          {orden.oferta_precio_bcv != null && (orden.modalidad_pago === 'usd' || orden.pago_en_divisa) && Math.abs(Number(orden.oferta_precio_bcv) - Number(orden.total)) > 1 && (
            <div className="muted" style={{ fontSize: '.76rem', marginTop: '.25rem' }}>
              La cotización original a tasa BCV marcaba <strong>{money(orden.oferta_precio_bcv, orden.moneda)}</strong>, pero el analista acordó pagar en dólares (<strong>{money(orden.total, 'USD')}</strong>).
            </div>
          )}
        </div>
      )}
      {error && <div className="card" style={{ borderColor: 'var(--danger)', marginBottom: '.75rem' }}><strong>Error:</strong> {error}</div>}

      {/* Proveedor: se muestra el actual; cambiarlo = volver a cotizar (ver puedeCambiarProveedor).
          Al CORREGIR no aparece: reabrir las cotizaciones sacaría la OC de Tesorería. */}
      {!corrigiendo && (
      <div className="card" style={{ margin: '0 0 .75rem', padding: '.7rem .85rem', borderColor: reabriendo ? 'var(--brand, #ff8a00)' : 'var(--border)' }}>
        <div className="card-title" style={{ marginBottom: '.45rem' }}>Proveedor</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '.6rem', flexWrap: 'wrap' }}>
          <strong>{proveedorActual?.razon_social ?? '—'}</strong>
          {proveedorActual?.rif && <span className="muted mono">{proveedorActual.rif}</span>}
          {puedeCambiarProveedor && !reabriendo && (
            <button type="button" className="btn btn-ghost" style={{ marginLeft: 'auto' }} onClick={() => setReabriendo(true)}
              title="Volver a cotizar: se reabren las ofertas para escoger otra cotización">
              🔁 Cambiar de proveedor (volver a cotizar)
            </button>
          )}
        </div>
        {reabriendo && (
          <>
            <small className="hint muted" style={{ display: 'block', marginTop: '.5rem', color: 'var(--brand, #ff8a00)' }}>
              ⚠️ Para cambiar de proveedor se <strong>vuelve a cotizar</strong>: la OC regresa a <strong>“Pendiente · cargar ofertas”</strong>, se reabren las ofertas para que cargues la <strong>nueva cotización</strong> y escojas la ganadora, y después el <strong>Gerente General la confirma de nuevo</strong>. La confirmación actual se anula y el método de pago se indica al final. Todo queda en la <strong>trazabilidad</strong> de la OC: quién, cuándo, el proveedor anterior y el motivo.
            </small>
            <div className="form-row" style={{ margin: '.5rem 0 0' }}>
              <label>Motivo del cambio de proveedor <span className="muted" style={{ fontWeight: 400 }}>(obligatorio)</span></label>
              <input
                className="input"
                value={motivoCambio}
                onChange={(e) => setMotivoCambio(e.target.value)}
                placeholder="Ej.: el proveedor no tiene existencia / mejor precio de otro proveedor"
                maxLength={200}
              />
            </div>
            <button type="button" className="btn btn-ghost" style={{ marginTop: '.5rem' }} onClick={() => { setReabriendo(false); setMotivoCambio(''); setError(null); }} disabled={saving}>
              No cambiar de proveedor
            </button>
          </>
        )}
        {!puedeCambiarProveedor && orden.estado !== 'confirmada_metodo' && (
          <small className="hint muted" style={{ display: 'block', marginTop: '.4rem' }}>
            El proveedor ya no se puede cambiar: la OC ya fue recibida.
          </small>
        )}
      </div>
      )}

      {/* Teléfono de administración del proveedor (14-10-2026): lo ven Tesorería y Retenciones. */}
      {!reabriendo && (
        <div className="card" style={{ margin: '0 0 .75rem', padding: '.7rem .85rem', borderColor: numeroAdmin.trim() ? 'var(--border)' : 'var(--warning)' }}>
          <div className="card-title" style={{ marginBottom: '.45rem' }}>📞 Teléfono de administración del proveedor <span className="muted" style={{ fontWeight: 400 }}>(obligatorio)</span></div>
          <input className="input mono" type="tel" value={numeroAdmin} maxLength={40} placeholder="Ej. 0414-1234567 o +58 412 1234567"
            onChange={(e) => setNumeroAdmin(e.target.value)} />
          <small className="hint muted" style={{ display: 'block', marginTop: '.35rem' }}>
            {numeroAdminGuardado
              ? 'Ya está en la ficha del proveedor; solo se cambia si estaba mal (se actualiza la ficha).'
              : 'Se carga una sola vez y queda en la ficha del proveedor; las próximas OC lo traen precargado.'}
            {' '}Tesorería lo ve al pagar y Retenciones al cargar los certificados.
          </small>
        </div>
      )}

      {reabriendo ? (
        <div className="card" style={{ margin: 0, padding: '.85rem 1rem', borderColor: 'var(--brand, #ff8a00)' }}>
          <strong>No hace falta indicar el método de pago.</strong> Al volver a cotizar, el método se indicará cuando el Gerente confirme de nuevo la OC con la cotización que escojas.
        </div>
      ) : (
      <>
      {/* Soporte, QR y descuento se definieron al enviar a pagar; corregir el método no los toca. */}
      {!corrigiendo && (
      <>
      {/* Soporte: Nota de entrega (directo a Tesorería) vs Factura (pasa por Retenciones) */}
      <div className="card" style={{ margin: '0 0 .75rem', padding: '.7rem .85rem' }}>
        <div className="card-title" style={{ marginBottom: '.45rem' }}>Tipo de soporte</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '.5rem' }}>
          <label className="card" style={{ display: 'flex', alignItems: 'flex-start', gap: '.5rem', margin: 0, padding: '.55rem .7rem', cursor: 'pointer', borderColor: comprobanteTipo === 'nota_entrega' ? 'var(--brand, #ff8a00)' : 'var(--border)' }}>
            <input type="radio" name="comprobante" checked={comprobanteTipo === 'nota_entrega'} onChange={() => setComprobanteTipo('nota_entrega')} style={{ marginTop: '.2rem' }} />
            <span style={{ fontSize: '.86rem' }}><strong>Nota de entrega</strong></span>
          </label>
          <label className="card" style={{ display: 'flex', alignItems: 'center', gap: '.5rem', margin: 0, padding: '.55rem .7rem', cursor: 'pointer', borderColor: comprobanteTipo === 'factura' ? 'var(--brand, #ff8a00)' : 'var(--border)' }}>
            <input type="radio" name="comprobante" checked={comprobanteTipo === 'factura'} onChange={() => setComprobanteTipo('factura')} style={{ marginTop: '.2rem' }} />
            <span style={{ fontSize: '.86rem' }}><strong>Factura</strong></span>
          </label>
        </div>
      </div>

      {/* ¿Quién entrega? (04-11-2026): Delivery / Carga pesada → una vez pagada va a esa vista;
          Con entrega a domicilio → la trae el proveedor y no va a ninguna. */}
      {conEntrega && (
        <div className="card" style={{ margin: '0 0 .75rem', padding: '.7rem .85rem', borderLeft: '3px solid var(--brand, #ff8a00)' }}>
          <div style={{ fontSize: '.8rem', fontWeight: 700, letterSpacing: '.04em', marginBottom: '.45rem' }}>🛵 DELIVERY · ¿QUIÉN ENTREGA?</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '.45rem' }}>
            {OPCIONES_ENTREGA.map((op) => (
              <label key={op.value} className="card" style={{ display: 'flex', alignItems: 'flex-start', gap: '.5rem', margin: 0, padding: '.55rem .7rem', cursor: 'pointer', borderColor: entrega === op.value ? 'var(--brand, #ff8a00)' : 'var(--border)' }}>
                <input type="checkbox" checked={entrega === op.value} onChange={() => setEntrega(entrega === op.value ? null : op.value)} style={{ marginTop: '.2rem' }} />
                <span style={{ fontSize: '.86rem' }}>
                  <strong>{op.icono} {op.label}</strong>
                  <span className="muted" style={{ display: 'block', fontSize: '.74rem', marginTop: '.15rem' }}>{op.ayuda}</span>
                </span>
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Retención (02-11 → 03-11-2026): solo con Factura. Primero ¿cuándo se retiene?; con eso
          marcado, qué retienen (IVA / IGTF / ISLR / ISAE) en % del total o monto fijo. ANTES: el
          monto que paga Tesorería BAJA. DESPUÉS: Tesorería paga completo y luego va a Retenciones. */}
      {pideMomentoRet && (
        <div className="card" style={{ margin: '0 0 .75rem', padding: '.7rem .85rem' }}>
          <div className="muted" style={{ fontSize: '.8rem', marginBottom: '.45rem' }}>Retención · ¿cuándo se retiene? (opcional)</div>
          <div style={{ display: 'grid', gap: '.45rem' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '.5rem', cursor: 'pointer', fontSize: '.88rem' }}>
              <input type="radio" name="ret-momento" checked={retMomento === 'antes'} onChange={() => setRetMomento('antes')} />
              <span><span style={{ color: 'var(--danger)' }}>▼</span> <strong>Retener ANTES de pagar</strong> → va primero a <strong>Retenciones</strong>. Tesorería la paga por el total <strong>menos la retención (el monto BAJA)</strong>.</span>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '.5rem', cursor: 'pointer', fontSize: '.88rem' }}>
              <input type="radio" name="ret-momento" checked={retMomento === 'despues'} onChange={() => setRetMomento('despues')} />
              <span><span style={{ color: 'var(--danger)' }}>▲</span> <strong>Retener DESPUÉS de pagar</strong> → va directo a <strong>Tesorería</strong>, que paga el <strong>total completo (el monto SUBE)</strong>. Ya pagada, pasa a Retenciones.</span>
            </label>
            {retMomento && (
              <button type="button" className="btn btn-ghost btn-sm" style={{ justifySelf: 'start' }} onClick={() => { setRetMomento(null); setRetMarc({}); }}>✕ Sin retención</button>
            )}
          </div>
          {retMomento && (
            <div style={{ marginTop: '.6rem', borderTop: '1px dashed var(--border)', paddingTop: '.6rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '.4rem', flexWrap: 'wrap', gap: '.4rem' }}>
                <span style={{ fontWeight: 700, fontSize: '.86rem' }}>¿Qué retienen?</span>
                {tasaBcv && tasaBcv > 0 && monedaOrden !== 'Bs' && (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '.35rem', fontSize: '.75rem' }}>
                    <span className="muted" style={{ fontSize: '.72rem' }}>BCV: {tasaBcv.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}</span>
                    <div style={{ display: 'inline-flex', borderRadius: 4, overflow: 'hidden', border: '1px solid var(--border)', background: 'var(--bg-1)' }}>
                      <button
                        type="button"
                        style={{
                          padding: '.15rem .45rem',
                          fontSize: '.72rem',
                          fontWeight: 600,
                          border: 'none',
                          cursor: 'pointer',
                          background: vistaMoneda === 'USD' ? 'var(--primary, #3b82f6)' : 'transparent',
                          color: vistaMoneda === 'USD' ? '#fff' : 'inherit',
                        }}
                        onClick={() => setVistaMoneda('USD')}
                      >
                        $ USD
                      </button>
                      <button
                        type="button"
                        style={{
                          padding: '.15rem .45rem',
                          fontSize: '.72rem',
                          fontWeight: 600,
                          border: 'none',
                          cursor: 'pointer',
                          background: vistaMoneda === 'Bs' ? 'var(--primary, #3b82f6)' : 'transparent',
                          color: vistaMoneda === 'Bs' ? '#fff' : 'inherit',
                        }}
                        onClick={() => setVistaMoneda('Bs')}
                      >
                        Bs BCV
                      </button>
                    </div>
                  </div>
                )}
              </div>
              <div className="muted" style={{ fontSize: '.8rem', marginBottom: '.4rem' }}>Marca las que correspondan. El sistema calcula cada retención según su base legal (IVA sobre el IVA facturado, ISLR e ISAE sobre la base imponible neta, IGTF sobre el total) o podés fijar un monto manual.</div>
              <div style={{ display: 'grid', gap: '.5rem' }}>
                {(basesRetencion.baseIslr ?? 0) > 0 && <button type="button" className="btn btn-xs btn-ghost" onClick={() => setTablaIslrPago(true)}>Consultar tabla ISLR</button>}
                {TIPOS_RETENCION.filter((tipo) => tipo !== 'ISLR' || (basesRetencion.baseIslr ?? 0) > 0).map((tipo) => {
                  const m = retMarc[tipo];
                  const calc = retenciones.find((r) => r.tipo === tipo);
                  const baseUsada = baseParaTipoRetencion(tipo, basesRetencion);
                  const baseDesc = tipo === 'IVA'
                    ? `de IVA ${fmtVista(baseUsada)}`
                    : tipo === 'IGTF'
                      ? `del total ${fmtVista(baseUsada)}`
                      : `de base imponible ${fmtVista(baseUsada)}`;
                  const sinBaseIva = tipo === 'IVA' && baseUsada <= 0;
                  return (
                    <div key={tipo} style={{ display: 'flex', flexDirection: 'column', gap: '.15rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '.4rem', cursor: 'pointer', minWidth: 90 }}>
                          <input type="checkbox" checked={!!m} onChange={(e) => setRetMarc((x) => {
                            const n = { ...x };
                            if (e.target.checked) n[tipo] = { modo: 'pct', valor: String(PCT_SUGERIDO_RETENCION[tipo] ?? ''), moneda_pago: 'USD' };
                            else delete n[tipo];
                            return n;
                          })} />
                          <strong>{tipo}</strong>
                        </label>
                        {m && (
                          <>
                            <select className="select" style={{ width: 'auto' }} value={m.modo}
                              onChange={(e) => setRetMarc((x) => ({ ...x, [tipo]: { ...m, modo: e.target.value as 'pct' | 'monto' } }))}>
                              <option value="pct">%</option>
                              <option value="monto">Monto ({monedaOrden === 'Bs' ? 'Bs' : '$'})</option>
                            </select>
                            <input className="input mono" style={{ width: 110 }} inputMode="decimal" value={m.valor}
                              placeholder={m.modo === 'pct' ? String(PCT_SUGERIDO_RETENCION[tipo] ?? '0') : '0,00'}
                              onChange={(e) => setRetMarc((x) => ({ ...x, [tipo]: { ...m, valor: e.target.value } }))} />
                            <span className="mono" style={{ color: 'var(--danger)' }}>− {fmtVista(calc?.monto ?? 0)}</span>
                            {m.modo === 'pct' && (
                              <span className="muted" style={{ fontSize: '.75rem' }}>({m.valor || 0}% {baseDesc})</span>
                            )}
                            {/* 08-11-2026: ¿el impuesto se paga en $ o en Bs? En Bs solo lo ve Tesorería (no va al WhatsApp). */}
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '.25rem', marginLeft: '.25rem' }}>
                              <span className="muted" style={{ fontSize: '.78rem' }}>Se paga en</span>
                              {(['USD', 'Bs'] as const).map((mp) => (
                                <button key={mp} type="button"
                                  className={m.moneda_pago === mp ? 'btn btn-sm btn-primary' : 'btn btn-sm btn-ghost'}
                                  style={{ padding: '.1rem .5rem' }}
                                  title={mp === 'Bs' ? 'Tesorería lo paga en bolívares (tasa del día). No sale en el WhatsApp.' : 'Se paga en dólares'}
                                  onClick={() => setRetMarc((x) => ({ ...x, [tipo]: { ...m, moneda_pago: mp } }))}>
                                  {mp === 'USD' ? '$' : 'Bs'}
                                </button>
                              ))}
                            </span>
                          </>
                        )}
                      </div>
                      {m && sinBaseIva && (
                        <small className="hint" style={{ color: 'var(--brand, #ff8a00)', marginLeft: '1.6rem', fontSize: '.74rem' }}>
                          ⚠️ Esta orden no tiene IVA liquidado registrado (${money(0, monedaOrden)}). Si la factura trae IVA, cambiá el modo a "Monto" para fijar la retención manual.
                        </small>
                      )}
                    </div>
                  );
                })}
              </div>
              {retenciones.length > 0 && (
                <div style={{ marginTop: '.55rem', fontSize: '.88rem', display: 'grid', gap: '.15rem' }}>
                  <div>Total OC <strong className="mono">{fmtVista(baseTotal)}</strong></div>
                  <div>Retenciones <strong className="mono" style={{ color: 'var(--danger)' }}>− {fmtVista(totalRet)}</strong></div>
                  {retMomento === 'antes'
                    ? <div>Total a pagar <strong className="mono" style={{ color: 'var(--success)' }}>{fmtVista(Math.max(0, netoAPagar - totalRet))}</strong> <span className="muted">(Tesorería paga este monto)</span></div>
                    : <div className="muted">Tesorería paga el total completo; las retenciones quedan anotadas para Retenciones.</div>}
                  {retenciones.some((r) => r.moneda_pago === 'Bs') && (
                    <div className="muted" style={{ fontSize: '.8rem' }}>
                      🏛 Se pagan en <strong>Bs</strong>: {retenciones.filter((r) => r.moneda_pago === 'Bs').map((r) => r.tipo).join(', ')} · solo los ve <strong>Tesorería</strong> (no salen en el WhatsApp).
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Imagen / QR de pago (opcional): ej. el QR de Binance para pagar por cripto.
          Se muestra en Tesorería al pagar, para escanear y pagar directo. */}
      <div className="card" style={{ margin: '0 0 .75rem', padding: '.7rem .85rem' }}>
        <div className="card-title" style={{ marginBottom: '.35rem' }}>Imagen / QR de pago <span className="muted" style={{ fontWeight: 400, fontSize: '.78rem' }}>(opcional · lo ve Tesorería al pagar)</span></div>
        <div className="muted" style={{ fontSize: '.76rem', marginBottom: '.5rem' }}>
          Subí una imagen (ej. el <strong>QR de Binance</strong> del pago en cripto): Tesorería la <strong>escanea y paga</strong> directo.
        </div>
        <div style={{ display: 'flex', gap: '.6rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <input type="file" accept="image/*" onChange={(e) => setQr(e.target.files?.[0] ?? null)} />
          {qr && (
            <>
              <img src={URL.createObjectURL(qr)} alt="QR de pago" style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--border)' }} />
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setQr(null)}>✕ Quitar</button>
            </>
          )}
        </div>
      </div>

      {/* Descuento en el pago (opcional): reduce el monto a pagar en Tesorería (el total OC no cambia). */}
      <div className="card" style={{ margin: '0 0 .75rem', padding: '.7rem .85rem', borderColor: incluyeDesc ? 'var(--brand, #ff8a00)' : 'var(--border)' }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: '.5rem', cursor: 'pointer' }}>
          <input type="checkbox" checked={incluyeDesc} onChange={(e) => setIncluyeDesc(e.target.checked)} />
          <strong style={{ fontSize: '.9rem' }}>El pago incluye descuento</strong>
          <span className="muted" style={{ fontSize: '.76rem' }}>(se resta del monto a pagar en Tesorería)</span>
        </label>
        {incluyeDesc && (
          <div style={{ marginTop: '.6rem', borderTop: '1px dashed var(--border)', paddingTop: '.6rem' }}>
            <div style={{ display: 'flex', gap: '.4rem', marginBottom: '.5rem' }}>
              <button type="button" className={descModo === 'monto' ? 'btn btn-sm btn-primary' : 'btn btn-sm btn-ghost'}
                onClick={() => { setDescModo('monto'); setDescStr(''); }}>Monto ({monedaOrden})</button>
              <button type="button" className={descModo === 'pct' ? 'btn btn-sm btn-primary' : 'btn btn-sm btn-ghost'}
                onClick={() => { setDescModo('pct'); setDescStr(''); }}>Porcentaje (%)</button>
            </div>
            <div className="form-row" style={{ margin: 0, maxWidth: 220 }}>
              <label>{descModo === 'pct' ? 'Descuento (%)' : `Descuento (${monedaOrden})`}</label>
              <input className="input mono" type="number" min={0} step="any" max={descModo === 'pct' ? 100 : undefined} value={descStr}
                onChange={(e) => setDescStr(e.target.value)} placeholder={descModo === 'pct' ? '0' : '0,00'} />
            </div>
            <div className="card" style={{ margin: '.6rem 0 0', padding: '.5rem .75rem', borderColor: 'var(--brand, #ff8a00)' }}>
              <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'baseline' }}>
                <span className="muted" style={{ fontSize: '.8rem' }}>Total OC <strong className="mono">{money(baseTotal)}</strong></span>
                <span className="muted" style={{ fontSize: '.8rem' }}>− Descuento <strong className="mono">{money(descNum)}</strong>{descModo === 'pct' && descPct > 0 ? ` (${descPct}%)` : ''}</span>
                <span style={{ fontSize: '.92rem' }}>A pagar <strong className="mono" style={{ color: 'var(--success)' }}>{money(netoAPagar)}</strong></span>
              </div>
            </div>
          </div>
        )}
      </div>

      </>
      )}

      <div style={{ display: 'grid', gap: '.6rem' }}>
        {legs.map((l, i) => (
          <div key={i} className="card" style={{ margin: 0, padding: '.7rem' }}>
            <div style={{ display: 'flex', gap: '.5rem', alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <div className="form-row" style={{ margin: 0, flex: '1 1 220px' }}>
                <label>Método</label>
                <select className="select" value={l.metodo} onChange={(e) => cambiarMetodo(i, e.target.value)}>
                  {METODOS_PAGO.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
              </div>
              {esMultipago && (
                <div className="form-row" style={{ margin: 0, flex: '0 1 170px' }}>
                  <label>{l.moneda === 'Bs' ? 'Monto a pagar en bolívares (Bs) *' : `Monto (${l.moneda}) *`}</label>
                  <input className="input mono" type="number" min={0} step="any"
                    value={l.monto ? String(l.monto) : ''}
                    onChange={(e) => setLeg(i, { monto: Number(e.target.value) || 0 })}
                    placeholder="0,00" />
                  {l.moneda === 'Bs' && monedaOrden !== 'Bs' && tasaBcv && (
                    <>
                      <label>Equivalente en USD a tasa BCV ({tasaBcv.toLocaleString('es-VE')})</label>
                      <input className="input mono" type="number" min={0} step="0.01"
                        value={l.monto ? String(Math.round(l.monto / tasaBcv * 100) / 100) : ''}
                        onChange={(e) => setLeg(i, { monto: Math.round(Number(e.target.value) * tasaBcv * 100) / 100 })}
                        placeholder="0,00" />
                    </>
                  )}
                </div>
              )}
              {legs.length > 1 && <button type="button" className="btn btn-sm btn-ghost" onClick={() => removeLeg(i)}>✕ Quitar</button>}
            </div>
            {requiereDatos(l.metodo) && (
              <div style={{ marginTop: '.6rem', borderTop: '1px dashed var(--border)', paddingTop: '.6rem' }}>
                <div className="muted" style={{ fontSize: '.74rem', marginBottom: '.4rem' }}>Datos del proveedor para pagarle (se guardan para próximas compras)</div>
                <DatosPagoFields metodo={l.metodo} value={l.datos ?? {}} onChange={(d) => setLeg(i, { datos: d })} />
              </div>
            )}
          </div>
        ))}
      </div>
      <button type="button" className="btn btn-sm btn-ghost" style={{ marginTop: '.5rem' }} onClick={addLeg}>+ Agregar método (multipago)</button>
      {esMultipago && totalesPorMoneda.length > 0 && (
        <div className="card" style={{ margin: '.6rem 0 0', padding: '.55rem .75rem', borderColor: 'var(--brand, #ff8a00)' }}>
          <div className="muted" style={{ fontSize: '.74rem', marginBottom: '.25rem' }}>Reparto indicado (lo confirma Tesorería al pagar)</div>
          <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
            {totalesPorMoneda.map(([m, v]) => (
              <strong key={m} className="mono" style={{ fontSize: '.9rem' }}>{fmtMonto(v, m)}</strong>
            ))}
          </div>
        </div>
      )}
      {esContraEntrega && !corrigiendo && (
        <label className="card" style={{ display: 'flex', alignItems: 'flex-start', gap: '.5rem', marginTop: '.6rem', padding: '.55rem .7rem', cursor: 'pointer', borderColor: notaEntrega ? 'var(--success)' : 'var(--warning)' }}>
          <input type="checkbox" checked={notaEntrega} onChange={(e) => setNotaEntrega(e.target.checked)} style={{ marginTop: '.2rem' }} />
          <span style={{ fontSize: '.86rem' }}>
            <strong>Confirmo que la mercancía se recibió y verificó contra lo solicitado. Recién entonces se paga (contra entrega).</strong>
          </span>
        </label>
      )}
      <small className="hint muted" style={{ display: 'block', marginTop: '.4rem' }}>
        Si el método es <strong>en efectivo</strong> (divisas o Bs), en Tesorería <strong>no se exigirá comprobante</strong>.
      </small>
      </>
      )}
      {tablaIslrPago && <TablaIslrModal onClose={() => setTablaIslrPago(false)} />}
</Modal>
  );
}

/* ─────────────────────────────────────────────
   Recepción parcial: confirma cuánto entró por ítem (≤ pedido) + nota
   ───────────────────────────────────────────── */
function RecepcionParcialModal({
  orden,
  onClose,
  onConfirm,
}: {
  orden: Orden;
  onClose: () => void;
  /**
   * `despiece` viene solo cuando la orden trae una RES EN CANAL: en ese caso
   * la res no entra como res, entra despiezada en cortes (y se reparte a las
   * cocinas). Lo demás se recibe como siempre.
   */
  onConfirm: (recepciones: RecepcionRenglon[], nota: string | null, almacenDestino: string, sinInventario: boolean, despiece?: { skuRes: string; datos: RecepcionDespiezada }) => Promise<void> | void;
}) {
  const [recs, setRecs] = useState<Record<string, string>>(() => {
    const m: Record<string, string> = {};
    orden.items.forEach((it) => { m[it.sku] = String(it.cantidad); });
    return m;
  });
  // Marca con la que llegó cada renglón (prellenada con la pedida) y la nota si cambió.
  const [marcas, setMarcas] = useState<Record<string, string>>(() => Object.fromEntries(orden.items.map((it) => [it.sku, it.marca ?? ''])));
  const [notasMarca, setNotasMarca] = useState<Record<string, string>>({});
  const [nota, setNota] = useState('');
  // Un SERVICIO no se almacena ni entra al inventario: se presta y su rastro queda en el
  // equipo asociado. Por eso no elige almacén y va SIEMPRE sin movimiento de stock.
  const esServicio = esServicioOrden(orden);
  // "Sin inventario": los productos ya se ingresaron manualmente, no sumar stock al recibir.
  // En un servicio es obligatorio, no una opción.
  const [sinInv, setSinInv] = useState<boolean>(esServicio || orden.sin_inventario === true);
  const [almacenes, setAlmacenes] = useState<Almacen[]>([]);
  const [almacen, setAlmacen] = useState<string>(esServicio ? '' : (orden.almacen_destino ?? ''));
  // Equipos de maquinaria a los que se le hizo el servicio (cada renglón trae el suyo):
  // son los que reciben el rastro en Control de Mantenimiento.
  const equiposServicio = useMemo(
    () => (esServicio
      ? Array.from(new Set((orden.items ?? [])
          .map((it) => it.equipo_nombre)
          .filter((n): n is string => !!n && !!n.trim())))
      : []),
    [esServicio, orden.items],
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /* Una RES EN CANAL no entra al inventario como res: entra despiezada en
     cortes. Esta pantalla es la OTRA puerta de recepción (la de Pedidos); la
     de Inventario ya lo hacía, y recibir por acá se saltaba el despiece. */
  const itemRes = orden.items.find((it) => esDespiezable(it.nombre));
  const [despiece, setDespiece] = useState<EstadoDespiece>(despieceInicial);

  useEffect(() => {
    if (esServicio) return; // los servicios no eligen almacén
    listAlmacenes().then((as) => {
      setAlmacenes(as);
      // Si la OC ya traía un destino, se respeta; si no, queda vacío para ELEGIR.
      // Antes se preseleccionaba el primer almacén de la lista, que viene ordenada
      // por nombre: la mercancía se iba a «ALMACEN CASITERITA» sin que nadie lo
      // decidiera. La sede se elige a mano, siempre.
      setAlmacen((prev) => prev || orden.almacen_destino || '');
    }).catch(() => setAlmacenes([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Destinos de recepción: LOS PINOS, MATANZA o LA ESPERANZA. Es la misma lista que
  // ve el almacenista en Inventario; si el usuario está sectorizado, ve solo la suya.
  const { appUser: usuarioRecepcion } = usePermissions();
  const destinosRecepcion = useMemo(
    () => opcionesRecepcion(destinoRecepcionPorUsuario(usuarioRecepcion, almacenes)?.sedes),
    [usuarioRecepcion, almacenes],
  );

  function setRec(sku: string, cantPedida: number, v: string) {
    const n = Number(v);
    if (Number.isFinite(n) && n > cantPedida) { setRecs((r) => ({ ...r, [sku]: String(cantPedida) })); return; }
    setRecs((r) => ({ ...r, [sku]: v }));
  }


  const kgRes = itemRes ? Math.max(0, Number(recs[itemRes.sku]) || 0) : 0;
  const costoRes = itemRes ? Math.round(kgRes * (Number(itemRes.precio) || 0) * 100) / 100 : 0;

  const recibidoTotal = orden.items.reduce((a, it) => a + (Number(recs[it.sku]) || 0) * Number(it.precio), 0);
  const hayDiferencia = orden.items.some((it) => (Number(recs[it.sku]) || 0) < Number(it.cantidad));

  async function handleConfirm() {
    setError(null);
    const recepciones: RecepcionRenglon[] = orden.items.map((it) => ({
      sku: it.sku, cantidad_recibida: Number(recs[it.sku]) || 0,
      marca_recibida: (marcas[it.sku] ?? '').trim() || null, nota_marca: (notasMarca[it.sku] ?? '').trim() || null,
    }));
    if (recepciones.every((r) => r.cantidad_recibida <= 0) && (esServicio || !nota.trim())) { setError('Indicá una nota explicando por qué no llegó ningún producto.'); return; }
    if (!esServicio) { const em = errorMarcasRecepcion(orden.items, recepciones); if (em) { setError(em); return; } }
    if (!esServicio && !almacen.trim()) { setError('Elegí el almacén destino al que entra la mercancía.'); return; }
    if (hayDiferencia && !nota.trim()) { setError('Recibiste menos de lo pedido: indicá una nota explicando la diferencia.'); return; }
    // La res se recibe despiezada: los kg de los cortes + la merma tienen que
    // dar exactamente lo recibido, o el inventario queda mintiendo.
    let despieceEnvio: { skuRes: string; datos: RecepcionDespiezada } | undefined;
    if (itemRes && kgRes > 0 && !sinInv) {
      const v = despieceValido(despiece, kgRes, costoRes);
      if (!v.ok) { setError(v.motivo); return; }
      const n = (x: string) => Number(String(x).replace(',', '.')) || 0;
      despieceEnvio = {
        skuRes: itemRes.sku,
        datos: {
          kgRecibidos: kgRes,
          cortes: despiece.cortes.map((c) => ({ nombre: c.nombre, kg: n(String(c.kg)) })),
          mermaKg: n(String(despiece.merma)),
        },
      };
    }
    setSaving(true);
    try { await onConfirm(recepciones, nota.trim() || null, almacen.trim(), sinInv, despieceEnvio); }
    catch (e) { setError(textoDeError(e, 'No se pudo confirmar')); }
    finally { setSaving(false); }
  }

  return (
    <Modal
      title={esServicio ? `Servicio realizado · ${orden.codigo}` : `Confirmar recepción · ${orden.oc_codigo ?? orden.codigo}`}
      size="lg"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancelar</button>
          <button className="btn btn-primary" onClick={handleConfirm} disabled={saving}>
            {saving ? 'Confirmando…' : '📦 Confirmar recepción'}
          </button>
        </>
      }
    >
      <p className="hint muted" style={{ marginTop: 0, fontSize: '.88rem' }}>
        Confirmá cuánto entró realmente al almacén por ítem. Solo lo recibido se suma al inventario.
        Si llegó menos de lo pedido, dejá una <strong>nota</strong>. Al confirmar se generan automáticamente el reintegro pendiente y una solicitud para cotizar las cantidades faltantes, vinculados a esta OC.
      </p>
      {error && <div className="card" style={{ borderColor: 'var(--danger)', marginBottom: '.75rem' }}><strong>Error:</strong> {error}</div>}

      <div className="table-wrap">
        <table className="table" style={{ fontSize: '.85rem' }}>
          <thead><tr><th>SKU</th><th>Producto</th>{!esServicio && <th>Marca recibida</th>}<th style={{ textAlign: 'right' }}>Pedido</th><th style={{ textAlign: 'right' }}>Recibido</th><th style={{ textAlign: 'right' }}>Subtotal</th></tr></thead>
          <tbody>
            {orden.items.map((it) => {
              const rec = Number(recs[it.sku]) || 0;
              const falta = rec < Number(it.cantidad);
              const cambioMarca = marcaCambio(it.marca, marcas[it.sku]);
              return (
                <tr key={it.sku}>
                  <td className="mono">{skuOGuion(it)}</td>
                  <td>
                    {it.nombre}
                    {it.marca && <div className="muted" style={{ fontSize: '.74rem' }}>🏷️ Pedido: {it.marca}</div>}
                  </td>
                  {/* Con qué marca llegó. Si no es la pedida, se avisa y se pide una nota corta. */}
                  {!esServicio && (
                    <td style={{ minWidth: 150 }}>
                      <input className="input" value={marcas[it.sku] ?? ''} placeholder={it.marca ? it.marca : 'marca que llegó'}
                        onChange={(e) => setMarcas((m) => ({ ...m, [it.sku]: e.target.value }))}
                        style={{ width: '100%', borderColor: cambioMarca ? 'var(--warning)' : undefined }} />
                      {cambioMarca && (
                        <>
                          <small style={{ display: 'block', color: 'var(--warning, #f5a524)', fontSize: '.72rem', marginTop: '.15rem' }}>⚠ Llegó otra marca: anotá por qué</small>
                          <input className="input" value={notasMarca[it.sku] ?? ''} placeholder="Ej.: el proveedor no tenía, mandó esta"
                            onChange={(e) => setNotasMarca((m) => ({ ...m, [it.sku]: e.target.value }))}
                            style={{ width: '100%', marginTop: '.2rem', fontSize: '.8rem' }} />
                        </>
                      )}
                    </td>
                  )}
                  <td className="mono" style={{ textAlign: 'right' }}>{usaUnidadCompra(it) ? textoCantidadCompra(it, Number(it.cantidad)) : num(it.cantidad)}</td>
                  <td style={{ textAlign: 'right' }}>
                    <input className="input mono" type="number" min={0} max={it.cantidad} step="any"
                      value={recs[it.sku]} onChange={(e) => setRec(it.sku, Number(it.cantidad), e.target.value)}
                      style={{ width: 90, textAlign: 'right', borderColor: falta ? 'var(--warning)' : undefined }} />
                    {/* Se cuenta en la medida del proveedor; al inventario entra en la de uso. */}
                    {usaUnidadCompra(it) && !sinInv && (
                      <small className="muted" style={{ display: 'block', fontSize: '.72rem' }}>
                        {it.unidad_compra} · entran <strong className="mono">{num(cantidadEnUso(it, rec))} {it.unidad}</strong>
                      </small>
                    )}
                  </td>
                  <td className="mono" style={{ textAlign: 'right' }}>{money(rec * Number(it.precio))}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr><td colSpan={esServicio ? 4 : 5} style={{ textAlign: 'right', fontWeight: 600 }}>Total recibido</td><td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{money(recibidoTotal)}</td></tr>
          </tfoot>
        </table>
      </div>

      {esServicio ? (
        <div className="form-row" style={{ marginTop: '.5rem' }}>
          <small className="hint muted">🔧 Es un <strong>servicio</strong>: <strong>no entra al inventario</strong> ni se le asigna almacén. Se registra como prestado y su rastro queda en el <strong>equipo asociado</strong>{equiposServicio.length ? <> (<strong>{equiposServicio.join(' · ')}</strong>)</> : null}.</small>
        </div>
      ) : (
      <div className="form-row" style={{ marginTop: '.5rem' }}>
        <label>¿A qué sede entra? *</label>
        <select className="select" value={almacen} onChange={(e) => setAlmacen(e.target.value)} required>
          <option value="">— elegí la sede —</option>
          {destinosRecepcion.map((d) => (
            <option key={d.almacen} value={d.almacen}>{d.label}</option>
          ))}
        </select>
        <small className="hint muted">
          Una compra entra por <strong>LOS PINOS</strong>, <strong>MATANZA</strong> o <strong>LA ESPERANZA</strong>;
          los demás centros de acopio reciben por traslado. Si el producto se creó desde una solicitud y todavía no tenía almacén,
          <strong> acá gana su ubicación</strong>.
        </small>
      </div>
      )}

      {/* El despiece va DESPUÉS de la sede: hasta que no se elige, no hay
          almacén al que mandar lo que no se reparte a las cocinas. */}
      {itemRes && kgRes > 0 && !sinInv && !esServicio && (
        almacen ? (
          <DespieceResForm
            nombreRes={itemRes.nombre ?? itemRes.sku}
            kgRecibidos={kgRes}
            precioUnitario={Number(itemRes.precio) || 0}
            almacenDestino={almacen}
            estado={despiece}
            onChange={setDespiece}
          />
        ) : (
          <div className="card" style={{ borderColor: 'var(--warning)', background: 'rgba(245,177,51,0.08)', margin: '.6rem 0 0', padding: '.55rem .7rem', fontSize: '.84rem' }}>
            🥩 <strong>{itemRes.nombre}</strong> no entra como res: entra despiezada en cortes.
            <strong> Elegí primero la sede</strong> y acá se abre el despiece.
          </div>
        )
      )}

      <div className="form-row" style={{ marginTop: '.5rem' }}>
        <label>Nota de recepción {hayDiferencia && <span style={{ color: 'var(--warning)' }}>(obligatoria · llegó menos de lo pedido)</span>}</label>
        <textarea className="input" rows={2} value={nota} onChange={(e) => setNota(e.target.value)}
          placeholder="Diferencias, faltantes, observaciones de la recepción…" />
      </div>

      {/* En un servicio no se ofrece la opción: nunca suma stock. */}
      {!esServicio && (
      <div className="form-row" style={{ marginTop: '.5rem' }}>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '.5rem', cursor: 'pointer' }}>
          <input type="checkbox" checked={sinInv} onChange={(e) => setSinInv(e.target.checked)} style={{ cursor: 'pointer' }} />
          <span>No sumar al inventario (productos ya ingresados manualmente)</span>
        </label>
        {sinInv && (
          <small className="hint muted" style={{ display: 'block', color: 'var(--warning)' }}>
            ⚠ Esta orden se recibirá y cerrará, pero <strong>no</strong> generará entradas de stock (evita duplicar lo cargado a mano).
          </small>
        )}
      </div>
      )}
      {orden.condiciones_pago === 'contra_entrega' && (
        <small className="hint muted" style={{ display: 'block' }}>
          Contra entrega: luego se indicará el método para pagar <strong>{money(recibidoTotal)}</strong> (lo recibido) en Tesorería.
        </small>
      )}
    </Modal>
  );
}

/* ─────────────────────────────────────────────
   Abonos de crédito: traza + nuevo abono (egreso real de caja)
   ───────────────────────────────────────────── */
function AbonosModal({
  orden,
  onClose,
  onEditarCredito,
}: {
  orden: Orden;
  onClose: () => void;
  onEditarCredito?: () => void;
}) {
  const [abonos, setAbonos] = useState<AbonoCredito[]>([]);
  const [cajas, setCajas] = useState<Caja[]>([]);
  const [loading, setLoading] = useState(true);

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const [ab, cj] = await Promise.all([
        listAbonos(orden.id),
        listCajasActivas().catch(() => [] as Caja[]),
      ]);
      setAbonos(ab); setCajas(cj);
    } finally { setLoading(false); }
  }, [orden.id]);
  useEffect(() => { void cargar(); }, [cargar]);

  const abonado = Number(orden.abonado_total) || abonos.reduce((a, b) => a + Number(b.monto), 0);
  const saldo = Math.round((Number(orden.total) - abonado) * 100) / 100;

  async function verComprobante(b: AbonoCredito) {
    if (!b.comprobante_path) return;
    try { await previewFileUrl(await urlAdjuntoOc(b.comprobante_path), b.comprobante_nombre ?? 'comprobante', 'Comprobante del abono'); }
    catch (e) { toast(textoDeError(e, 'No se pudo abrir el comprobante'), 'error'); }
  }

  return (
    <Modal title={`Crédito · OC ${orden.oc_codigo ?? orden.codigo}`} size="lg" onClose={onClose}
      footer={<button className="btn btn-ghost" onClick={onClose}>Cerrar</button>}>
      <div className="m-tiles" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '.6rem', marginBottom: '.75rem' }}>
        <div className="card" style={{ margin: 0, padding: '.6rem .85rem' }}>
          <div className="muted" style={{ fontSize: '.7rem' }}>TOTAL</div>
          <div className="mono" style={{ fontSize: '1.1rem', fontWeight: 700 }}>{money(orden.total)}</div>
        </div>
        <div className="card" style={{ margin: 0, padding: '.6rem .85rem' }}>
          <div className="muted" style={{ fontSize: '.7rem' }}>ABONADO</div>
          <div className="mono" style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--primary-3)' }}>{money(abonado)}</div>
        </div>
        <div className="card" style={{ margin: 0, padding: '.6rem .85rem' }}>
          <div className="muted" style={{ fontSize: '.7rem' }}>SALDO</div>
          <div className="mono" style={{ fontSize: '1.1rem', fontWeight: 700, color: saldo > 0 ? 'var(--warning)' : 'var(--success)' }}>{money(saldo)}</div>
        </div>
      </div>

      {/* Condición de crédito / vigencia */}
      {(() => {
        const info = resolverInfoCredito(orden);
        return (
          <div className="card" style={{ padding: '.55rem .8rem', marginBottom: '.75rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '.5rem', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '.45rem', flexWrap: 'wrap' }}>
              <span className="muted" style={{ fontSize: '.8rem' }}>📅 Vigencia:</span>
              <BadgesCondicionCredito fuente={orden} />
              <span style={{ fontSize: '.84rem' }}>{info.resumenLargo}</span>
            </div>
            {onEditarCredito && (
              <button type="button" className="btn btn-sm btn-ghost" onClick={onEditarCredito} title="Modificar la fecha vigente del crédito">
                ✎ Editar fecha vigente
              </button>
            )}
          </div>
        );
      })()}

      {/* Los abonos se registran en Tesorería; acá es solo consulta. */}
      <div className="card" style={{ padding: '.65rem .8rem', marginBottom: '.75rem', borderColor: saldo <= 0 ? 'var(--success)' : 'var(--brand, #ff8a00)' }}>
        <small style={{ fontSize: '.84rem' }}>
          {saldo <= 0
            ? <>✅ <strong>Crédito pagado en su totalidad.</strong> Desde el detalle de la orden podés enviarla a <strong>Pendiente por recepción</strong> o finalizarla si ya llegó.</>
            : <>💳 Los <strong>abonos se registran en Tesorería</strong> → <strong>Cuentas por pagar (créditos)</strong>. Acá ves el historial.</>}
        </small>
      </div>

      {/* Traza de abonos */}
      <div className="table-wrap">
        <table className="table" style={{ fontSize: '.82rem' }}>
          <thead><tr><th>Fecha</th><th style={{ textAlign: 'right' }}>Monto</th><th style={{ textAlign: 'right' }}>Comisión banc.</th><th>Caja</th><th style={{ textAlign: 'right' }}>Saldo</th><th>Comprobante</th><th>Nota</th></tr></thead>
          <tbody>
            {loading ? (
              <CargaFilas columnas={7} etiqueta={"Cargando…"} />
            ) : !abonos.length ? (
              <tr><td colSpan={7}><EmptyState message="Sin abonos todavía." icon="💵" /></td></tr>
            ) : abonos.map((b) => (
              <tr key={b.id}>
                <td className="muted" style={{ fontSize: '.78rem' }}>{dateTime(b.at)}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{money(Number(b.monto))} {b.moneda}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{Number(b.comision_monto) > 0 ? `${money(Number(b.comision_monto))} ${b.comision_moneda || 'Bs'}` : '—'}</td>
                <td>{cajas.find((c) => c.id === b.caja_id)?.nombre ?? '—'}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{b.saldo_restante != null ? money(Number(b.saldo_restante)) : '—'}</td>
                <td>{b.comprobante_path
                  ? <button className="btn btn-sm btn-ghost" onClick={() => void verComprobante(b)} title="Ver comprobante (vista previa)" style={{ padding: 0 }}>📎 Ver</button>
                  : <span className="muted">—</span>}</td>
                <td className="muted" style={{ fontSize: '.78rem' }}>{b.nota || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}

/* ─────────────────────────────────────────────
   Sub-componente: tabla (vista Lista)
   ───────────────────────────────────────────── */
interface OrdenesTableProps {
  ordenes: Orden[];
  proveedorMap: Map<string, Proveedor>;
  /** email → nombre completo, para mostrar el nombre del solicitante (no la unidad). */
  personaMap: Map<string, string>;
  /** Quién puede aprobar la Solicitud de Pedido: administrador o analista de compras. */
  canManageProcurement: boolean;
  noLeidos: Map<string, number>;
  onView: (id: string) => void;
  onApprove: (o: Orden) => void;
}
function OrdenesTable({ ordenes, proveedorMap, personaMap, canManageProcurement, noLeidos, onView, onApprove }: OrdenesTableProps) {
  if (!ordenes.length) {
    return (
      <div className="card">
        <EmptyState message="Sin órdenes que coincidan." icon="✉" />
      </div>
    );
  }
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Código</th>
            <th>Proveedor</th>
            <th>Solicitante</th>
            <th style={{ textAlign: 'right' }}>Ítems</th>
            <th style={{ textAlign: 'right' }}>Total</th>
            <th>Estado</th>
            <th>Fecha</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {ordenes.map((o) => {
            const prov = o.proveedor_id ? proveedorMap.get(o.proveedor_id) : undefined;
            const canApprove = canManageProcurement && o.estado === 'pendiente';
            const cambios = (o.historial ?? []).filter((h) => h.evento === 'proveedor_cambiado').length;
            return (
              <tr key={o.id} className="row-selectable" style={{ cursor: 'pointer' }} onClick={() => onView(o.id)} title="Ver detalle">
                <td className="mono">
                  {o.codigo}
                  {o.urgente && <span className="badge" style={{ marginLeft: '.35rem', background: 'var(--danger)', color: '#fff', fontSize: '.6rem', padding: '.05rem .35rem' }}>🚨 URGENTE</span>}
                  {(noLeidos.get(o.id) ?? 0) > 0 && (
                    <span className="badge" title={`${noLeidos.get(o.id)} mensaje(s) sin leer`} style={{ marginLeft: '.35rem', background: 'var(--primary)', color: '#fff', fontSize: '.6rem', padding: '.05rem .4rem' }}>💬 {noLeidos.get(o.id)}</span>
                  )}
                </td>
                <td>
                  <div>{prov?.razon_social ?? '—'}</div>
                  {cambios > 0 && (
                    <div className="muted" style={{ fontSize: '.72rem' }}>
                      ↻ {cambios} cambio(s) de proveedor
                    </div>
                  )}
                </td>
                <td>
                  <div>{quienSolicita(o) ?? persona(o.solicitante_email, personaMap, o.created_at)}</div>
                </td>
                <td className="mono" style={{ textAlign: 'right' }}>{o.items.length}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{money(o.total, o.moneda)}</td>
                <td><EstadoBadge estado={o.estado} /></td>
                <td className="muted" style={{ fontSize: '.82rem' }}>{dateTime(o.created_at)}</td>
                <td className="actions" onClick={(e) => e.stopPropagation()}>
                  <button className="btn btn-sm btn-ghost" onClick={() => onView(o.id)}>Ver</button>
                  {canApprove && (
                    <button className="btn btn-sm btn-success" onClick={() => onApprove(o)}>Aprobar</button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/* ─────────────────────────────────────────────
   Sub-componente: Kanban
   ───────────────────────────────────────────── */
interface KanbanBoardProps {
  ordenes: Orden[];
  proveedorMap: Map<string, Proveedor>;
  personaMap: PersonasMap;
  canManageProcurement: boolean;
  cols: { key: ColumnaKanban; label: string }[];
  onOpen: (id: string) => void;
  onVerWhatsappRetiro: (o: Orden) => void;
  noLeidos: Map<string, number>;
  /** Máximo de tarjetas por columna (el resto se consulta en el Histórico). Sin definir = sin límite. */
  maxPorColumna?: number;
  /** Columnas exentas del límite (se muestran completas). */
  columnasSinLimite?: ColumnaKanban[];
  /** En qué tarjeta cae cada orden (sin definir = la de su estado). */
  columnaDe?: (o: Orden) => ColumnaKanban;
}
function KanbanBoard({ ordenes, proveedorMap, personaMap, canManageProcurement, cols, onOpen, onVerWhatsappRetiro, noLeidos, maxPorColumna, columnasSinLimite, columnaDe }: KanbanBoardProps) {
  const byState = useMemo(() => {
    const map = new Map<ColumnaKanban, Orden[]>();
    cols.forEach((c) => map.set(c.key, []));
    ordenes.forEach((o) => {
      const list = map.get(columnaDe ? columnaDe(o) : o.estado);
      if (list) list.push(o);
    });
    // «Pendiente por recibir»: primero las que esperan que Compras confirme el retiro.
    const pr = map.get('por_retirar');
    if (pr) pr.sort((a, b) => Number(pendienteRetiro(b)) - Number(pendienteRetiro(a)));
    return map;
  }, [ordenes, cols, columnaDe]);
  const sinLimite = useMemo(() => new Set(columnasSinLimite ?? []), [columnasSinLimite]);

  return (
    <div className="kanban">
      {cols.map((col) => {
        const items = byState.get(col.key) ?? [];
        // Cap por columna: se muestran las primeras `maxPorColumna`; el resto queda en el Histórico.
        const limitada = maxPorColumna != null && !sinLimite.has(col.key) && items.length > maxPorColumna;
        const visibles = limitada ? items.slice(0, maxPorColumna) : items;
        const ocultas = items.length - visibles.length;
        return (
          <div className="kanban-col" data-state={col.key} key={col.key}
            style={ESTADOS_ALMACEN[col.key as EstadoOrden] ? ({ '--col-accent': ESTADOS_ALMACEN[col.key as EstadoOrden]!.accent } as CSSProperties) : undefined}>
            <div className="kanban-col-head">
              <span className="title">{col.label}</span>
              <span className="count">{items.length}</span>
            </div>
            <div className="kanban-col-body">
              {items.length === 0 ? (
                <div className="kanban-empty">Sin órdenes</div>
              ) : (
                <>
                  {visibles.map((o) => (
                    <KanbanCard
                      key={o.id}
                      orden={o}
                      proveedor={o.proveedor_id ? proveedorMap.get(o.proveedor_id) ?? null : null}
                      personaMap={personaMap}
                      canManageProcurement={canManageProcurement}
                      onOpen={onOpen}
                      onVerWhatsappRetiro={onVerWhatsappRetiro}
                      sinLeer={noLeidos.get(o.id) ?? 0}
                    />
                  ))}
                  {ocultas > 0 && (
                    <Link to="/app/pedidos/historico" className="kanban-empty" style={{ display: 'block', textAlign: 'center', textDecoration: 'none' }} title="Ver las órdenes restantes en el Histórico">
                      + {ocultas} más · ver en el Histórico →
                    </Link>
                  )}
                </>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const KanbanCard = memo(function KanbanCard({
  orden,
  proveedor,
  personaMap,
  canManageProcurement,
  onOpen,
  onVerWhatsappRetiro,
  sinLeer,
}: {
  orden: Orden;
  proveedor: Proveedor | null;
  personaMap: PersonasMap;
  canManageProcurement: boolean;
  onOpen: (id: string) => void;
  onVerWhatsappRetiro: (o: Orden) => void;
  sinLeer: number;
}) {
  // Solo tiene sentido cuadrar una OC ya emitida: antes de eso el total es 0 a propósito.
  const avisoCuadre = (orden.oc_codigo || orden.parent_orden_id || ['oc_creada', 'confirmada_metodo', 'oc_aprobada'].includes(orden.estado)) ? avisoDeCuadre(orden) : null;
  const changes = (orden.historial ?? []).filter((h) => h.evento === 'proveedor_cambiado').length;
  // Crédito pagado en su totalidad (cuenta abierta saldada) → tarjeta resaltada.
  const creditoPagado = orden.estado === 'cuenta_abierta' && (Number(orden.abonado_total) || 0) >= Number(orden.total) - 0.01;
  return (
    <div
      className="kanban-card"
      tabIndex={0}
      onClick={() => onOpen(orden.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onOpen(orden.id);
      }}
      style={orden.urgente
        ? { borderColor: 'var(--danger)', boxShadow: '0 0 0 1px var(--danger)' }
        : creditoPagado ? { borderColor: 'var(--success)', boxShadow: '0 0 0 1px var(--success)' } : undefined}
    >
      <div className="code" style={{ display: 'flex', alignItems: 'center', gap: '.35rem', flexWrap: 'wrap' }}>
        <span>{orden.codigo}</span>
        {orden.oc_codigo?.trim() && orden.oc_codigo.trim() !== orden.codigo.trim() && (
          <span className="badge" title="Código de orden de compra">{orden.oc_codigo.trim()}</span>
        )}
        {orden.urgente && <span className="badge" style={{ background: 'var(--danger)', color: '#fff', fontSize: '.6rem', padding: '.05rem .35rem' }}>🚨 URGENTE</span>}
        {sinLeer > 0 && (
          <span className="badge" title={`${sinLeer} mensaje${sinLeer !== 1 ? 's' : ''} sin leer`}
            style={{ background: 'var(--primary)', color: '#fff', fontSize: '.6rem', padding: '.05rem .4rem', marginLeft: 'auto' }}>
            💬 {sinLeer}
          </span>
        )}
      </div>
      <div className="prov">
        {proveedor?.razon_social
          ?? (quienSolicita(orden) || orden.solicitante
            ? `Solicita: ${quienSolicita(orden) ?? orden.solicitante}`
            : 'Sin proveedor asignado')}
      </div>
      <div className="meta">
        <span>{orden.items.length} ítem{orden.items.length !== 1 ? 's' : ''}</span>
        {(orden.items_no_cotizados?.length ?? 0) > 0 && <PendientesCotizar origenId={orden.id} compacto />}
        {creditoPagado && (
          <span className="badge success" style={{ fontSize: '.62rem', padding: '.05rem .35rem' }}>
            ✓ Pagado · {orden.recibida_en ? 'finalizar' : 'a recepción'}
          </span>
        )}
        {changes > 0 && (
          <span className="badge warning" style={{ fontSize: '.65rem', padding: '.05rem .35rem' }}>
            ↻ {changes}
          </span>
        )}
        {/* Condición de crédito / fecha vigente */}
        {(orden.estado === 'cuenta_abierta' || orden.condiciones_pago === 'credito') && (
          <BadgesCondicionCredito fuente={orden} compact />
        )}
        {/* 04-11-2026 (como en GT): la OC que contiene retención dice si ya se retuvo, y si está pagada. */}
        {(orden.retencion_momento || retencionesDe(orden).length > 0) && (<>
          <span className="badge" style={{ fontSize: '.62rem', padding: '.05rem .35rem' }}
            title={retencionesDe(orden).length ? `Retiene: ${retencionesDe(orden).map((r) => r.tipo).join(', ')}` : 'Contiene retención'}>
            🧾 Contiene retención
          </span>
          <span className={`badge ${orden.retencion_hecha_en ? 'success' : 'danger'}`} style={{ fontSize: '.62rem', padding: '.05rem .35rem' }}
            title={orden.retencion_hecha_en ? `Retenida · ${dateTime(orden.retencion_hecha_en)}` : 'Falta hacer la retención'}>
            {orden.retencion_hecha_en ? '✓ Retenida' : 'No retenida'}
          </span>
          {['pagada', 'recibida', 'finalizada'].includes(orden.estado) && <span className="muted" style={{ fontSize: '.62rem' }}>✓ Pagada</span>}
        </>)}
        {/* 06-11-2026: dentro de «Pendiente por recibir», en qué va la orden. */}
        {pendienteRetiro(orden) ? (
          <span className="badge warning" style={{ fontSize: '.62rem', padding: '.05rem .35rem' }} title="Pagada: falta que Compras confirme el retiro y quién entrega">⏳ Confirmar retiro</span>
        ) : orden.estado === 'pagada' && !orden.recibida_en ? (
          <span className="badge info" style={{ fontSize: '.62rem', padding: '.05rem .35rem' }} title="Pagada, falta recibirla en el almacén">
            ✓ Pagada
          </span>
        ) : orden.estado === 'por_recibir' ? (
          <span className="badge info" style={{ fontSize: '.62rem', padding: '.05rem .35rem' }} title="Contra entrega o crédito saldado: falta recibirla">📦 Por recepción</span>
        ) : orden.estado === 'anulada' ? (
          <span className="badge danger" style={{ fontSize: '.62rem', padding: '.05rem .35rem' }}>Anulada</span>
        ) : orden.estado === 'desistida_proveedor' ? (
          <span className="badge warning" style={{ fontSize: '.62rem', padding: '.05rem .35rem' }}>⚠ Proveedor desistió</span>
        ) : null}
        {orden.revisada_almacen_en && (
          <span className="badge info" style={{ fontSize: '.62rem', padding: '.05rem .35rem' }} title={`Revisada por almacén · ${dateTime(orden.revisada_almacen_en)}`}>
            📦 Revisada por almacén
          </span>
        )}
      </div>
      {/* Primero QUIÉN PIDE —lo que se busca de un vistazo—, después quién la
          cargó. `.meta` es flex con wrap, así que el tercer dato se acomoda solo
          y baja de renglón únicamente si no entra: no se fuerza altura en una
          tarjeta que ya es apretada.

          El capturista se omite cuando es la misma persona que pide: repetir el
          nombre dos veces gasta el poco espacio que hay sin agregar nada. */}
      <div
        className="meta"
        style={{ fontSize: '.72rem', marginTop: '.15rem' }}
        /* Por `quienSolicita`, no por el campo crudo: en los SERVICIOS
           `ci_solicitante` guarda la cédula, y leerlo derecho ponía «26359267»
           donde va un nombre. En el tablero conviven 19 servicios con las
           órdenes de producto. */
        title={
          `${quienSolicita(orden) ? `Solicita: ${quienSolicita(orden)}` : 'Sin solicitante indicado'}`
          + `${orden.solicitante ? ` · Unidad: ${orden.solicitante}` : ''}`
          + `${quienCargo(orden) ? `\nCargada por: ${quienCargo(orden)}` : ''}`
          + `\nCreada: ${dateTime(orden.created_at)}`
        }
      >
        <span>👤 {quienSolicita(orden) ?? orden.solicitante_email ?? '—'}
          {orden.solicitante ? <span className="muted"> · {orden.solicitante}</span> : null}
        </span>
        {quienCargo(orden) && (
          <span className="dim" title="Quién cargó la solicitud">✎ {quienCargo(orden)}</span>
        )}
        <span className="muted">· {dateTime(orden.created_at)}</span>
      </div>
      {enPendientePorRecibir(orden) && (orden.oc_creada_por || orden.aprobada_por) && (
        <div className="meta" style={{ fontSize: '.72rem', marginTop: '.1rem', marginBottom: '.25rem' }}>
          <span>🛒 Analista: <strong>{analistaDeOrden(orden, (email, fecha) => persona(email ?? null, personaMap, fecha ?? null))}</strong></span>
        </div>
      )}
      {orden.retiro_confirmado_en && !orden.recibida_en && (() => {
        const mod = entregaDe(orden);
        const moto = mod === 'delivery' ? etiquetaRetiroMotorizado(orden.historial) : undefined;
        const quienConf = orden.retiro_confirmado_por ? persona(orden.retiro_confirmado_por, personaMap, orden.retiro_confirmado_en) : '';
        return (
          <div className="kanban-retiro-box">
            <div
              className="kanban-retiro-pill"
              title={`Confirmado${quienConf ? ` por ${quienConf}` : ''} · ${dateTime(orden.retiro_confirmado_en)}${moto ? ` · ${moto}` : ''}`}
            >
              ✅ Retiro confirmado · {etiquetaEntrega(orden.entrega_modalidad)}{moto ? ` · ${moto}` : ''}
            </div>
            {canManageProcurement && puedeMostrarWhatsappRetiro(orden) && (
              <button
                type="button"
                className="kanban-wa-btn"
                title="Ver o reenviar el mensaje de WhatsApp enviado a delivery / carga pesada"
                onClick={(e) => {
                  e.stopPropagation();
                  onVerWhatsappRetiro(orden);
                }}
              >
                💬 Ver msj de WhatsApp
              </button>
            )}
          </div>
        );
      })()}
      {orden.anticipo_monto != null && (
        <div className="meta" style={{ fontSize: '.7rem', marginTop: '.15rem', flexWrap: 'wrap' }} title="Pago anticipado y pendiente (crédito en Tesorería)">
          <span style={{ color: 'var(--success)' }}>💳 Anticipo {money(orden.anticipo_monto, orden.anticipo_moneda ?? orden.moneda)}</span>
          <span style={{ color: 'var(--warning)' }}>· Pendiente {(orden.anticipo_moneda ?? orden.moneda ?? 'USD') === (orden.moneda ?? 'USD') ? money(Math.max(0, Number(orden.total) - Number(orden.anticipo_monto)), orden.moneda) : 'crédito'}</span>
        </div>
      )}
      <div className="foot">
        <span className="total" title={avisoCuadre ?? undefined} style={avisoCuadre ? { color: 'var(--warning)' } : undefined}>
          {avisoCuadre && '⚠ '}{money(orden.total, orden.moneda)}
        </span>
        <span className="when" title={dateTime(orden.created_at)}>{relTime(orden.created_at)}</span>
      </div>
      {orden.proveedor_id && (() => {
        const modInfo = obtenerInfoModalidadPago(orden);
        return (
          <div style={{ marginTop: '.25rem', display: 'flex', flexDirection: 'column', gap: '.1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '.3rem', flexWrap: 'wrap' }}>
              {modInfo.esDivisa ? (
                <span className="badge" style={{ background: 'rgba(34, 197, 94, 0.15)', color: '#22c55e', border: '1px solid rgba(34, 197, 94, 0.3)', fontSize: '.64rem', padding: '.05rem .35rem', fontWeight: 700 }}>
                  💵 Pago en $ (Divisa)
                </span>
              ) : (
                <span className="badge" style={{ background: 'rgba(59, 130, 246, 0.15)', color: '#3b82f6', border: '1px solid rgba(59, 130, 246, 0.3)', fontSize: '.64rem', padding: '.05rem .35rem', fontWeight: 700 }}>
                  🏦 Pago en Bs (BCV)
                </span>
              )}
            </div>
            {modInfo.esDivisa && modInfo.precioBcv != null && modInfo.precioBcv > Number(orden.total) && (
              <div className="muted" style={{ fontSize: '.68rem', lineHeight: 1.25 }} title="Cotización original a tasa BCV vs pago en divisa">
                Cotiz. BCV: <span className="mono">{money(modInfo.precioBcv, orden.moneda ?? 'USD')}</span> → en $: <strong style={{ color: '#22c55e' }}>{money(orden.total, orden.moneda ?? 'USD')}</strong>
                {modInfo.ahorro != null && modInfo.ahorro > 0 && <span style={{ color: 'var(--success, #22c55e)', marginLeft: '.2rem' }}>(-{money(modInfo.ahorro, orden.moneda ?? 'USD')})</span>}
              </div>
            )}
            {!modInfo.esDivisa && modInfo.precioDivisa != null && modInfo.precioDivisa < Number(orden.total) && (
              <div className="muted" style={{ fontSize: '.68rem', lineHeight: 1.25 }} title="Opción en divisa si se paga en efectivo/divisa">
                Opción en $: <span className="mono">{money(modInfo.precioDivisa, orden.moneda ?? 'USD')}</span>
              </div>
            )}
          </div>
        );
      })()}
      {((orden.iva_aplicado && (Number(orden.iva_monto) || 0) > 0) || (Number(orden.iva) || 0) > 0) && (
        <div className="muted mono" style={{ fontSize: '.7rem', marginTop: '.15rem' }} title="El total ya incluye el IVA">
          incl. IVA{Number(orden.iva_pct) > 0 ? ` ${Number(orden.iva_pct).toLocaleString('es-VE', { maximumFractionDigits: 2 })}%` : ''} · {money(Number(orden.iva_monto || orden.iva), orden.moneda ?? 'USD')}
        </div>
      )}
    </div>
  );
});

/* ─────────────────────────────────────────────
   Modal: Detalle de la orden + historial
   ───────────────────────────────────────────── */
interface OrdenDetailModalProps {
  orden: Orden;
  /** Minimiza el detalle a la barra de abajo (máx. 3 pestañas). */
  onMinimizar: () => void;
  proveedor: Proveedor | null;
  proveedorMap: Map<string, Proveedor>;
  personaMap: Map<string, string>;
  isAdmin: boolean;
  /** Puede autorizar (confirmar) la OC: Gerente General o Jefa de Administración (LEYDIS). */
  puedeAprobarOc: boolean;
  canManageProcurement: boolean;
  /** true cuando se abre desde la pestaña Órdenes de Compra (allí se gestionan ofertas/proveedor). */
  enOc: boolean;
  actorEmail: string;
  actorUserId: string;
  actorNombre: string;
  onClose: () => void;
  onApprove: () => void;
  onEditar: () => void;
  onEditarOc: () => void;
  onAsignar: () => void;
  onConfirmOc: () => void;
  onEnviarPagar: () => void;
  /** Corregir el método de pago de una OC que ya está en «Confirmada pagar». */
  onCorregirPago: () => void;
  onReabrirCancelada: () => void;
  onCancel: () => void;
  onAnular: () => void;
  onModificar: () => void;
  onDesistir: () => void;
  /** 07-11-2026: OC en «Confirmada pagar» → cambiar de proveedor (vuelve a cotizar y a aprobar). */
  onCambiarProveedor: () => void;
  /** 06-11-2026: OC pagada en «Pendientes por recibir» → confirmar el retiro y quién entrega. */
  onConfirmarRetiro: () => void;
  onReceive: () => void;
  onAbono: () => void;
  onEditarCredito?: () => void;
  onEnviarRecepcion: () => void;
  onFinalizar: () => void;
  onSeePriceHistory: (sku: string, nombre: string) => void;
  onAddOffer: () => void;
  onAcceptedOffer: () => void;
  /** Abre el detalle de otra orden (salto de una sub-OC a su OP madre). */
  onAbrirOrden: (ordenId: string) => void;
  onComprobanteSaved: () => Promise<void> | void;
  offersReloadKey: number;
  usuarioRole: string | null;
}
function OrdenDetailModal({
  orden: o,
  onMinimizar,
  proveedor,
  proveedorMap,
  personaMap,
  isAdmin,
  puedeAprobarOc,
  canManageProcurement,
  enOc,
  actorEmail,
  actorUserId: _actorUserId,
  actorNombre,
  onClose,
  onApprove,
  onEditar,
  onEditarOc,
  onAsignar,
  onConfirmOc,
  onEnviarPagar,
  onCorregirPago,
  onReabrirCancelada,
  onCancel,
  onAnular,
  onModificar,
  onDesistir,
  onCambiarProveedor,
  onConfirmarRetiro,
  onReceive,
  onAbono,
  onEditarCredito,
  onEnviarRecepcion,
  onFinalizar,
  onSeePriceHistory,
  onAddOffer,
  onAcceptedOffer,
  onAbrirOrden,
  onComprobanteSaved,
  offersReloadKey,
  usuarioRole,
}: OrdenDetailModalProps) {
  const isPendiente = o.estado === 'pendiente';
  // 27-11-2026: en «Pendiente por recibir» se ocultan los WhatsApp de SP y de almacén.
  const ocPendientePorRecibir = enPendientePorRecibir(o);
  // Un SERVICIO no entra al inventario: se presta y queda en la traza del equipo asociado.
  const esServicioDet = o.clase === 'servicio';
  // La OP la aprueba quien gestiona compras (admin o analista); al aprobarla pasa a
  // Órdenes de Compra. La elección de la oferta ganadora sí queda solo para el jefe/admin.
  const canApprove = canManageProcurement && isPendiente;  // Aprobar Orden de Pedido
  // Editar la OP mientras NO tenga OC creada (pendiente o aprobada): quien gestiona
  // compras o el propio solicitante que la creó. Con OC ya creada se usa «Editar OC».
  // Revisión de almacén (29-10-2026): mientras almacén la revisa, Compras NO la aprueba
  // (canApprove sigue pidiendo 'pendiente'), pero quien la pidió o Compras sí la editan o cancelan.
  const enRevisionAlmacen = o.estado === 'revision_almacen';
  const flujoAlmacen = useFlujoRevisionAlmacen();
  const canEditar = (isPendiente || o.estado === 'aprobada' || enRevisionAlmacen) && !o.oc_codigo
    && (canManageProcurement || o.solicitante_email === actorEmail);
  // Editar las CANTIDADES (inline) mientras la OC todavía no fue aprobada por el
  // Gerente: en la OP (pendiente/aprobada) y también en la OC recién creada sin
  // confirmar (oc_creada). Al guardar, se re-sincronizan las ofertas pendientes.
  const canEditarCant = (['pendiente', 'aprobada', 'oc_creada'].includes(o.estado))
    && (canManageProcurement || o.solicitante_email === actorEmail);
  const isOcCreada = o.estado === 'oc_creada';      // oferta elegida, sin confirmar
  const isConfirmadaMetodo = o.estado === 'confirmada_metodo'; // gerente confirmó → falta método de pago
  const isOcAprobada = o.estado === 'oc_aprobada';  // método indicado → Tesorería
  const isPagada = o.estado === 'pagada';
  const isOcEmitida = o.estado === 'oc_emitida';    // legado
  const isRecibida = o.estado === 'recibida';
  const isPorRecibir = o.estado === 'por_recibir';      // contra entrega / crédito saldado
  const isCuentaAbierta = o.estado === 'cuenta_abierta'; // a crédito, abonos abiertos
  const esContraEntrega = o.condiciones_pago === 'contra_entrega';
  // Contra entrega: tras recibir falta indicar método para pagar lo recibido.
  const contraEntregaPorPagar = isRecibida && esContraEntrega && !(o.metodo_pago && o.metodo_pago.length);
  // Contra entrega: ya pagó (tras recibir) → se puede finalizar.
  const contraEntregaFinalizar = isPagada && esContraEntrega && !!o.recibida_en;
  const canCancel = ['pendiente', 'aprobada', 'revision_almacen'].includes(o.estado);
  // ¿Almacén ya cerró la revisión? Los renglones traen lo pedido (cantidad_solicitada), lo
  // que almacén tenía (cantidad_almacen) y en `cantidad` queda lo que falta comprar. Mientras
  // la revisión sigue en curso solo hay marcas parciales: la tabla se muestra como siempre.
  const revisadaAlmacen = !esServicioDet && !enRevisionAlmacen
    && (!!o.revisada_almacen_en || (o.items ?? []).some((it) => it.cantidad_solicitada != null));

  const puedeTrazabilidad = ['recibida', 'finalizada', 'pagada'].includes(o.estado);
  const isFinalizada = o.estado === 'finalizada';
  // Las ofertas (añadir proveedor) se gestionan SOLO desde la pestaña Órdenes de Compra.
  // 24/11/2026: también se ven en una orden descartada para poder corregir precios y
  // medidas; mostrarlas no cambia el estado ni reactiva la orden.
  const mostrarOfertas = puedeGestionarOfertas(o, enOc);

  // Crédito: ¿está totalmente pagado? (los abonos se hacen en Tesorería).
  const creditoSaldadoDet = isCuentaAbierta && (Number(o.abonado_total) || 0) >= Number(o.total) - 0.01;
  // Crédito saldado y ya recibido (entró antes de pagar) → se puede finalizar.
  const creditoFinalizable = creditoSaldadoDet && !!o.recibida_en;

  // Anticipado/contado/crédito finalizan desde 'recibida'. Contra entrega recibe
  // ANTES de pagar, así que NO finaliza en 'recibida' (debe pagar primero) sino en 'pagada'.
  const finalizableRecibida = isRecibida && !esContraEntrega;
  const canFinalizarOrden = (finalizableRecibida || contraEntregaFinalizar || creditoFinalizable) && (isAdmin || usuarioRole === 'analista');
  const canCerrarSolicitudObrero = finalizableRecibida && usuarioRole === 'obrero';

  const [enviarOpen, setEnviarOpen] = useState(false);
  const [comprobanteOpen, setComprobanteOpen] = useState(false);
  // «🧾 Factura» (11-11-2026): FACTURAS DELIVERY y FACTURAS ALMACÉN de la OC recibida.
  const [facturasOpen, setFacturasOpen] = useState(false);

  // Sub-OC por proveedor (si la OP se repartió entre varios proveedores).
  const [subOcs, setSubOcs] = useState<Orden[]>([]);
  useEffect(() => {
    if (o.parent_orden_id) { setSubOcs([]); return; }
    let cancel = false;
    listSubOcs(o.id).then((r) => { if (!cancel) setSubOcs(r); }).catch(() => { if (!cancel) setSubOcs([]); });
    return () => { cancel = true; };
  }, [o.id, o.parent_orden_id, offersReloadKey]);

  // Ítems de la OP madre que TODAVÍA no se asignaron a ninguna sub-OC (lo que falta por
  // comprar). Mientras queden, la SP madre sigue en "Pendiente (cargar ofertas)".
  const itemsPendientesAsignar = useMemo(() => {
    if (!subOcs.length) return [];
    const cubiertos = new Set(subOcs.flatMap((h) => (h.items ?? []).map((it) => it.sku)));
    return o.items.filter((it) => it.comprar !== false && !cubiertos.has(it.sku));
  }, [subOcs, o.items]);

  // Si la orden viene de una máquina o tiene repuestos asignados a un equipo
  const equipoAsociado = useMemo(() => {
    const itConEq = (o.items ?? []).find((it) => it.equipo_id || it.equipo_nombre);
    if (itConEq) return { id: itConEq.equipo_id ?? null, nombre: itConEq.equipo_nombre ?? null };
    return null;
  }, [o.items]);

  // Marca/desmarca un ítem como "a comprar" en la etapa OP (antes de tener precio).
  // Así una OP con 4 productos puede quedar con solo 2 aprobados para comprar.
  const [togglingSku, setTogglingSku] = useState<string | null>(null);
  async function toggleComprar(sku: string, comprar: boolean) {
    setTogglingSku(sku);
    try {
      await actualizarComprarItems(o, { [sku]: comprar }, actorEmail || 'sistema');
      await onAcceptedOffer(); // refresca la orden en el listado
    } catch (e) {
      toast(textoDeError(e, 'No se pudo actualizar el ítem'), 'error');
    } finally {
      setTogglingSku(null);
    }
  }

  // Edición inline de CANTIDADES de la OP (etapa de selección de proveedores, antes
  // de elegir oferta): el analista corrige cuántas unidades pide de cada producto.
  // Al guardar se recalcula el total y se re-sincronizan las cotizaciones cargadas.
  const [editandoCant, setEditandoCant] = useState(false);
  const [cantDraft, setCantDraft] = useState<Record<string, string>>({});
  const [savingCant, setSavingCant] = useState(false);
  const [reelegirTransporteOpen, setReelegirTransporteOpen] = useState(false);
  // Productos marcados para eliminar en esta edición (se aplica al guardar, así
  // «Cancelar» los devuelve). El ítem en confirmación vive aparte.
  const [skusAEliminar, setSkusAEliminar] = useState<Set<string>>(new Set());
  const [porEliminar, setPorEliminar] = useState<ItemOrden | null>(null);
  // «Avisar» por WhatsApp (21-10-2026): el mensaje a la vista con «Copiar» y «Enviar por WhatsApp», como en Combustible.
  const [mensajeWs, setMensajeWs] = useState<{ titulo: string; texto: string; textoCorto?: string } | null>(null);
  // Tasa BCV del día para el «💬 WhatsApp para pagar»: el monto también sale en Bs (29-10-2026).
  const [tasaHoyBs, setTasaHoyBs] = useState<number | null>(null);
  useEffect(() => {
    const cargarTasa = () => {
      getTasaHoy().then((t) => setTasaHoyBs(Number(t.usd) > 0 ? Number(t.usd) : null)).catch(() => { /* sin tasa: no sale la línea en Bs */ });
    };
    cargarTasa();
    window.addEventListener('mgg:tasas', cargarTasa);
    return () => window.removeEventListener('mgg:tasas', cargarTasa);
  }, []);
  function abrirEdicionCant() {
    const d: Record<string, string> = {};
    o.items.forEach((it) => { d[it.sku] = String(it.cantidad ?? 0); });
    setCantDraft(d);
    setSkusAEliminar(new Set());
    setEditandoCant(true);
  }
  function cerrarEdicionCant() {
    setEditandoCant(false);
    setSkusAEliminar(new Set());
    setPorEliminar(null);
  }
  async function guardarCantidades() {
    const mapa: Record<string, number> = {};
    for (const it of o.items) {
      if (skusAEliminar.has(it.sku)) continue;   // se elimina: no se valida su cantidad
      const v = Number(cantDraft[it.sku]);
      if (!Number.isFinite(v) || v <= 0) { toast(`La cantidad de "${it.nombre}" debe ser mayor que 0.`, 'error'); return; }
      mapa[it.sku] = v;
    }
    if (!Object.keys(mapa).length) {
      toast('La orden debe conservar al menos un producto: no se pueden eliminar todos.', 'error');
      return;
    }
    setSavingCant(true);
    try {
      const eliminados = Array.from(skusAEliminar);
      await actualizarCantidadesOrden(o, mapa, actorEmail || 'sistema', eliminados);
      toast(
        eliminados.length
          ? `${eliminados.length} producto(s) eliminado(s) · ofertas y presupuesto recalculados`
          : 'Cantidades actualizadas · comparativa recalculada',
        'success',
      );
      cerrarEdicionCant();
      await onAcceptedOffer(); // refresca la orden + recarga las ofertas
    } catch (e) {
      toast(textoDeError(e, 'No se pudieron actualizar las cantidades'), 'error');
    } finally {
      setSavingCant(false);
    }
  }

  async function handleDownloadPdf() {
    try {
      // Carga jsPDF solo al generar (no al abrir la página).
      const { descargarTrazabilidadPdf } = await import('./trazabilidadPdf');
      await descargarTrazabilidadPdf(o.id);
    } catch (e) {
      toast(textoDeError(e, 'No se pudo generar el PDF'), 'error');
    }
  }
  /* La orden en texto plano, para mandarla por correo o WhatsApp a quien paga y
     no entra al sistema. Se genera solo con este botón. */
  /* «💬 WhatsApp para pagar» (20-10-2026): antes era «↓ TXT para pagar», un archivo que se
     bajaba y se pegaba a mano. Ahora el mismo texto, con sus emojis, sale directo por WhatsApp
     como los movimientos de Combustible: en el teléfono por la hoja de compartir (llega exacto)
     y en la PC por el enlace derecho a api.whatsapp.com (nunca wa.me, que se come los emojis). */
  const nombreProveedorMsg = () => proveedor?.razon_social ?? (o.proveedor_id ? proveedorMap.get(o.proveedor_id)?.razon_social : '') ?? '—';
  /* Las personas del mensaje: quién pide, qué analista de compras la lleva (quien creó la OC;
     si no, quien aprobó la solicitud) y quién la autorizó (la confirmación del Gerente o de la
     Jefa de Administración). Lo que no exista todavía no sale. */
  const personasMsg = () => ({
    solicita: quienSolicita(o),
    analista: o.oc_creada_por ? persona(o.oc_creada_por, personaMap, o.oc_creada_en)
      : o.aprobada_por ? persona(o.aprobada_por, personaMap, o.aprobada_en) : null,
    autorizo: o.oc_aprobada_por ? persona(o.oc_aprobada_por, personaMap, o.oc_aprobada_en) : null,
  });
  // Todas las cotizaciones con su monto en $ y Bs, y qué analista escogió cuál (02-11-2026).
  // Se leen al tocar el botón; si fallan, el mensaje sale sin ellas.
  const cotizacionesConOfertasMsg = async (): Promise<{ cotizaciones: CotizacionMensaje[]; ofertas: OfertaProveedor[] }> => {
    try {
      const ofs = unificarPorProveedor(await listOfertasDeOrdenes(ordenesConOfertasDe(o)), ordenesConOfertasDe(o)[0]);
      // 04-11-2026: el ✅ solo en la que escogió el analista PARA ESTA OC. En una SP repartida
      // entre proveedores hay varias «aceptadas» (una por sub-OC) y salían todas con ✅.
      const esLaDeEstaOc = (of: (typeof ofs)[number]) => esOfertaAceptadaDeEstaOc(of, o);
      const cotizaciones = ofs
        .map((of) => ({
          proveedor: proveedorMap.get(of.proveedor_id)?.razon_social ?? '—',
          monto: montoFinalOferta(of).final,
          elegida: esLaDeEstaOc(of),
          elegidaPor: esLaDeEstaOc(of) && of.decidida_por_email ? persona(of.decidida_por_email, personaMap, of.decidida_en) : null,
        }))
        .sort((a, b) => a.monto - b.monto);
      return { cotizaciones, ofertas: ofs };
    } catch { return { cotizaciones: [], ofertas: [] }; }
  };
  // 04-11-2026 (pedido de la administradora): el de pagar también lleva las cotizaciones;
  // 07-12-2026: ofrece versión larga (completa) y versión corta, indicando SP + OC en ambas.
  const textoPagoVersiones = async () => {
    const tasaOc = Number(o.oferta_detalle?.tasa_oc) > 0 ? Number(o.oferta_detalle?.tasa_oc) : null;
    const [{ cotizaciones, ofertas }, tasaAct] = await Promise.all([
      cotizacionesConOfertasMsg(),
      tasaOc != null
        ? Promise.resolve(tasaOc)
        : getTasaHoy().then((t) => (Number(t.usd) > 0 ? Number(t.usd) : tasaHoyBs)).catch(() => tasaHoyBs),
    ]);
    const prov = nombreProveedorMsg();
    const pers = personasMsg();
    const fiscal = await leerIslrFiscalParaPago(o.id, o.moneda || 'USD', tasaAct).catch(() => {
      toast('No se pudo cotejar el ISLR con el comprobante fiscal.', 'error');
      return null;
    });
    const ordenMensaje = fiscal ? { ...o, retenciones: [...retencionesDe(o).filter((r) => r.tipo !== 'ISLR'),
      { tipo: 'ISLR' as const, modo: 'pct' as const, valor: fiscal.porcentaje, monto: fiscal.montoMoneda }] } : o;
    return {
      larga: textoOrdenPago(ordenMensaje, prov, pers, { tasaBs: tasaAct, cotizaciones, ofertas, islrFiscalBs: fiscal?.montoBs, version: 'larga' }),
      corta: textoOrdenPago(o, prov, pers, { tasaBs: tasaAct, cotizaciones, ofertas, version: 'corta' }),
    };
  };
  const textoAprobacion = async () => {
    const tasaOc = Number(o.oferta_detalle?.tasa_oc) > 0 ? Number(o.oferta_detalle?.tasa_oc) : null;
    const { cotizaciones, ofertas } = await cotizacionesConOfertasMsg();
    const proveedor = nombreProveedorMsg();
    const personas = personasMsg();
    const extra = { cotizaciones, ofertas, tasaBs: tasaOc ?? tasaHoyBs };
    setMensajeWs({
      titulo: `Avisar para aprobar · ${o.oc_codigo ?? o.codigo}`,
      texto: textoOrdenAprobacion(o, proveedor, personas, extra),
      textoCorto: textoOrdenAprobacion(o, proveedor, personas, { ...extra, version: 'corta' }),
    });
  };
  const botonWhatsappPago = (titulo: string) => (
    <button
      type="button"
      className="btn btn-ghost"
      title={titulo}
      onClick={() => {
        void textoPagoVersiones().then(({ larga, corta }) =>
          setMensajeWs({ titulo: `Avisar para pagar · ${o.oc_codigo ?? o.codigo}`, texto: larga, textoCorto: corta }));
      }}
    >
      💬 WhatsApp para pagar
    </button>
  );
  // 27-11-2026: si el retiro ya estaba confirmado (también en OC anteriores al aviso),
  // el detalle permite volver a ver el mismo WhatsApp sin volver a confirmar nada.
  const mensajeRetiroListo = canManageProcurement && o.retiro_confirmado_en
    ? mensajeConfirmarRetiro(o, nombreProveedorMsg(), o.retiro_confirmado_por ? persona(o.retiro_confirmado_por, personaMap, o.retiro_confirmado_en) : null, {
      proveedorDireccion: proveedor?.direccion ?? (o.proveedor_id ? proveedorMap.get(o.proveedor_id)?.direccion ?? null : null),
      solicita: personasMsg().solicita,
      analista: personasMsg().analista,
    })
    : null;
  /* La solicitud aprobada en PDF, para mandarla a cotizar: lleva los materiales
     con su medida y cantidad, y la columna de precio EN BLANCO. Se genera solo
     con este botón. */
  function handleCotizarPdf() {
    import('./solicitudCotizacionPdf')
      .then(({ descargarSolicitudCotizacionPdf }) => descargarSolicitudCotizacionPdf(o))
      .catch((e) => toast(textoDeError(e, 'No se pudo generar el PDF'), 'error'));
  }
  function handleOcPdf() {
    import('./ordenCompraPdf')
      .then(({ descargarOrdenCompraPdf }) => descargarOrdenCompraPdf(o.id))
      .catch((e) => toast(textoDeError(e, 'No se pudo generar'), 'error'));
  }
  async function handleComprobante() {
    if (!o.factura_path) return;
    try {
      const url = await urlAdjuntoOc(o.factura_path);
      await previewFileUrl(url, o.factura_nombre ?? 'comprobante', 'Comprobante de la OC');
    } catch (e) {
      toast(textoDeError(e, 'No se pudo abrir el comprobante'), 'error');
    }
  }
  // Comprobante de pago GENERADO (voucher) en vista previa: disponible desde que la
  // OC está pagada y en el histórico ya finalizada (aunque el pago fuera en efectivo).
  function handleComprobantePago() {
    import('./comprobantePagoPdf')
      .then(({ descargarComprobantePagoPdf }) => descargarComprobantePagoPdf(o.id))
      .catch((e) => toast(textoDeError(e, 'No se pudo generar el comprobante de pago'), 'error'));
  }
  async function handleDescargarComprobanteTesoreria() {
    try {
      const adj = await comprobantePagoTesoreria(o);
      if (!adj) {
        toast('Tesorería no adjuntó comprobante en este pago', 'info');
        return;
      }
      // Vista previa (desde ahí se descarga o imprime), no descarga directa (12-11-2026).
      await previewFileUrl(await urlAdjuntoOc(adj.path), adj.nombre, 'Comprobante de Tesorería');
    } catch (e) {
      toast(textoDeError(e, 'No se pudo abrir el comprobante'), 'error');
    }
  }

  const buttons = (
    <>
      {/* Etapa OP: solo Aprobar / Rechazar Orden de Pedido + PDF de la OP. */}
      {isPendiente && (
        <button className="btn btn-ghost" onClick={handleDownloadPdf} title="Descargar la Orden de Pedido en PDF">
          ↓ PDF de la OP
        </button>
      )}
      {/* Revisión de almacén (29-10-2026): los mensajes salen SOLO con estos botones. */}
      {flujoAlmacen && !esServicioDet && !isCuentaAbierta && !ocPendientePorRecibir && (
        <button type="button" className="btn btn-ghost"
          title="Ver el mensaje de la Solicitud de Pedido (productos y cantidades) para copiarlo o mandarlo por WhatsApp"
          onClick={() => setMensajeWs({
            titulo: `Solicitud de Pedido · ${o.codigo}`,
            texto: mensajeSolicitudPedido(o, { unidad: o.solicitante, persona: quienSolicita(o) }),
          })}>
          💬 WhatsApp de la SP
        </button>
      )}
      {revisadaAlmacen && !isCuentaAbierta && !ocPendientePorRecibir && (
        <button type="button" className="btn btn-ghost"
          title="Ver el mensaje de almacén (qué tiene y qué va a solicitar a Compras) para copiarlo o mandarlo por WhatsApp"
          onClick={() => setMensajeWs({
            titulo: `Revisión de almacén · ${o.codigo}`,
            texto: mensajeRevisionAlmacen(o, {
              revisor: o.revisada_almacen_por ? persona(o.revisada_almacen_por, personaMap, o.revisada_almacen_en) : null,
              nombre: (correo) => persona(correo, personaMap),
            }),
          })}>
          💬 Mensaje de almacén
        </button>
      )}
      {puedeTrazabilidad && (
        <button className="btn btn-ghost" onClick={handleDownloadPdf} title="Descargar trazabilidad en PDF">
          ↓ Trazabilidad PDF
        </button>
      )}
      {isFinalizada && (
        <button
          className="btn btn-ghost"
          onClick={() => setEnviarOpen(true)}
          title="Enviar la trazabilidad por correo"
        >
          📧 Enviar por correo
        </button>
      )}
      {isFinalizada && canManageProcurement && (
        <button
          className="btn btn-primary"
          onClick={() => setComprobanteOpen(true)}
          title="Cargar la factura o la nota de entrega (PDF o imagen). Al subirla, la OC entra a Retenciones."
        >
          📎 {o.factura_path ? 'Reemplazar factura / nota' : 'Cargar factura / nota de entrega'}
        </button>
      )}
      {canManageProcurement && (o.estado === 'cancelada' || o.estado === 'anulada') && (
        <button type="button" className="btn btn-primary" onClick={onReabrirCancelada}>↺ Reabrir orden</button>
      )}
      {canCancel && (
        <button className="btn btn-danger" onClick={onCancel}>Cancelar orden</button>
      )}
      {/* Descargar es de solo lectura: no se pide permiso de compras para bajarlo. */}
      {(o.estado === 'aprobada' || o.estado === 'asignada') && (
        <button className="btn btn-ghost" onClick={handleCotizarPdf}
          title="Descargar la solicitud en PDF (materiales, medidas y cantidades) para mandarla a cotizar">
          ↓ PDF para cotizar
        </button>
      )}
      {(o.estado === 'aprobada' || o.estado === 'asignada') && canManageProcurement && (
        <button className="btn btn-primary" onClick={onAsignar} title="Repartir los productos entre varios proveedores (una OC por proveedor)">
          🧩 Asignar por producto (multi-proveedor)
        </button>
      )}
      {/* Etapa OC: oferta ya elegida (sin confirmar). Se confirma individual o en lote (checklist). */}
      {isOcCreada && canManageProcurement && (
        <>
          <button className="btn btn-ghost" onClick={onDesistir} title="Proveedor no cumplió">⚠ Proveedor desistió</button>
          <button className="btn btn-ghost" onClick={onEditarOc} title="Antes de aprobarla se corrige todo: unidad y persona que solicita, motivo, finalidad, proveedor, productos (marca, cantidad, precio), descuento, IVA e IGTF, condición y nota">✎ Editar OC (todo)</button>
          <button className="btn btn-ghost" onClick={onModificar} title="Volver a la etapa de ofertas para re-elegir la oferta ganadora">↩ Re-elegir oferta</button>
          <button className="btn btn-ghost" onClick={handleOcPdf} title="Descargar la OC en PDF">↓ OC PDF</button>
          <button type="button" className="btn btn-ghost" onClick={() => { void textoAprobacion(); }}>
            💬 WhatsApp para aprobar
          </button>
          <button className="btn btn-danger" onClick={onAnular} title="Anular esta OC (queda en estado Anulada)">⊘ Anular OC</button>
        </>
      )}
      {/* Autorizar la OC = confirmación del Gerente General o de la Jefa de Administración
          (LEYDIS RENGEL). Cada uno firma con su propia firma en el PDF. */}
      {isOcCreada && puedeAprobarOc && (
        <button className="btn btn-success" onClick={onConfirmOc} title="Autorizar esta OC de forma puntual (sin pasar por el lote)">
          ✔ Aprobar OC
        </button>
      )}
      {/* Confirmada por el gerente: falta indicar el método de pago y enviar a pagar. */}
      {isConfirmadaMetodo && canManageProcurement && (
        <>
          <button className="btn btn-ghost" onClick={handleOcPdf} title="Descargar la OC en PDF">↓ OC PDF</button>
          <button className="btn btn-ghost" onClick={onEditarOc} title="Editar la OC. Si cambian ítems, precios, proveedor o condición, vuelve a aprobación del Gerente General; la nota no la reabre">✎ Modificar OC</button>
          <button className="btn btn-primary" onClick={onEnviarPagar} title="Indicar método de pago y enviar a Tesorería">
            💳 Indicar método de pago / Enviar para Pagar
          </button>
          {/* Ya la aprobó el Gerente: solo quien aprueba OC la anula (también lo exige la base). */}
          {puedeAprobarOc && <button className="btn btn-danger" onClick={onAnular} title="Anular esta OC (aún no se pagó ni recibió)">⊘ Anular OC</button>}
        </>
      )}
      {/* OC confirmada pagar: el pago se hace en Tesorería → Órdenes pendientes por pagar. */}
      {isOcAprobada && (
        <>
          <button className="btn btn-ghost" onClick={handleOcPdf} title="Descargar la OC en PDF">↓ OC PDF</button>
          {botonWhatsappPago('Mandar la orden por WhatsApp con sus emojis: orden, proveedor, detalle, total y cómo se paga con los datos del beneficiario')}
          {canManageProcurement && (
            <button className="btn btn-ghost" onClick={onEditarOc} title="Editar los precios de la OC. El nuevo total se sincroniza con Tesorería sin sacar la OC de pago; queda en la trazabilidad.">✎ Editar precios</button>
          )}
          {/* El método se indicó antes de mandarla a pagar; acá se corrige sin sacarla de Tesorería. */}
          {canManageProcurement && !motivoNoCorregible(o) && (
            <button className="btn btn-ghost" onClick={onCorregirPago} title="Corregir el método de pago y los datos del beneficiario (banco, CI/RIF, teléfono, cuenta). La OC sigue en Confirmada pagar.">
              💳 Editar método de pago / datos
            </button>
          )}
          {/* 07-11-2026: todavía no se pagó → se puede cambiar de proveedor (vuelve a cotizar y a aprobar). */}
          {canManageProcurement && !o.retencion_hecha_en && (
            <button className="btn btn-ghost" onClick={onCambiarProveedor} title="Volver a cotizar con otro proveedor: la OC sale de Tesorería, se escoge la nueva cotización y el Gerente la aprueba de nuevo">
              🔁 Cambiar de proveedor
            </button>
          )}
          {puedeAprobarOc && (
            <button className="btn btn-danger" onClick={onAnular} title="Anular esta OC (aún no se pagó en Tesorería)">⊘ Anular OC</button>
          )}
        </>
      )}
      {/* Crédito · cuenta abierta. Los abonos se registran en TESORERÍA; acá el
          analista hace seguimiento y mueve la orden según corresponda. */}
      {isCuentaAbierta && canManageProcurement && (
        <>
          <button className="btn btn-ghost" onClick={handleOcPdf} title="Descargar la OC en PDF">↓ OC PDF</button>
          {/* Una cuenta abierta se paga por abonos, y casi siempre la paga alguien
              que no entra al sistema: necesita el mismo papelito que una OC
              confirmada, pero con el SALDO en vez del total. */}
          {botonWhatsappPago('Mandar el abono por WhatsApp con sus emojis: proveedor, total, lo ya abonado, el saldo pendiente y el método de pago')}
          {/* Editar la orden completa: ítems, precios, impuestos, condición de crédito o nota */}
          <button className="btn btn-ghost" onClick={onEditarOc} title="Editar productos, cantidades, precios, condición de crédito o nota de esta orden">
            ✎ Editar OC
          </button>
          {/* Indicar / editar fecha vigente del crédito */}
          {onEditarCredito && (
            <button className="btn btn-ghost" onClick={onEditarCredito} title="Indicar o actualizar la fecha vigente (vencimiento), plazo en días y condiciones de crédito">
              📅 Editar crédito / fecha vigente
            </button>
          )}
          {/* 09-11-2026: el método de pago del crédito (sale en el WhatsApp y lo ve Tesorería al abonar). */}
          <button className="btn btn-ghost" onClick={onCorregirPago} title="Indicar con qué método y a qué datos se le paga al proveedor: sale en el WhatsApp y lo ve Tesorería al abonar">
            💳 {(o.metodo_pago ?? []).length ? 'Editar método de pago' : 'Indicar método de pago'}
          </button>
          <button className="btn btn-ghost" onClick={onAbono} title="Ver la cuenta del crédito y el historial de abonos">
            📋 Ver crédito / historial
          </button>
          {/* La mercancía llegó antes de terminar de pagar. */}
          {!o.recibida_en && !creditoSaldadoDet && (
            <button className="btn btn-ghost" onClick={onReceive} title="La mercancía llegó: recibir en inventario aunque el crédito siga pendiente">
              📦 Recibir (crédito pendiente)
            </button>
          )}
          {/* Pagado en su totalidad y aún sin recibir → a Pendiente por recepción. */}
          {creditoSaldadoDet && !o.recibida_en && (
            <button className="btn btn-primary" onClick={onEnviarRecepcion} title="Crédito pagado: enviar a Pendiente por recepción">
              📦 Enviar a Pendiente por recepción
            </button>
          )}
          {/* Crédito sin abonos todavía: se puede anular. */}
          {puedeAprobarOc && !(Number(o.abonado_total) || 0) && (
            <button className="btn btn-danger" onClick={onAnular} title="Anular esta OC a crédito (aún sin abonos)">⊘ Anular OC</button>
          )}
        </>
      )}
      {/* Pendiente por recepción (contra entrega / crédito saldado): confirmar lo recibido. */}
      {isPorRecibir && canManageProcurement && (
        <>
          <button className="btn btn-ghost" onClick={handleOcPdf} title="Descargar la OC en PDF">↓ OC PDF</button>
          <button className="btn btn-primary" onClick={onReceive}>📦 Confirmar recepción</button>
          {puedeAprobarOc && !o.recibida_en && (
            <button className="btn btn-danger" onClick={onAnular} title="Anular esta OC (aún no se recibió)">⊘ Anular OC</button>
          )}
        </>
      )}
      {/* Contra entrega ya recibida: indicar método para pagar SOLO lo recibido. */}
      {contraEntregaPorPagar && canManageProcurement && (
        <button className="btn btn-primary" onClick={onEnviarPagar} title="Indicar método de pago y enviar a Tesorería (paga lo recibido)">
          💳 Indicar método de pago (pagar lo recibido)
        </button>
      )}
      {/* Comprobante de pago que adjuntó Tesorería: disponible desde que la OC se pagó y al finalizar */}
      {(o.pagada_en || isFinalizada || (Number(o.abonado_total) || 0) > 0) && (
        <button className="btn btn-ghost" onClick={handleDescargarComprobanteTesoreria} title="Ver el comprobante de pago adjuntado por Tesorería (vista previa)">
          👁 Comprobante de Tesorería
        </button>
      )}
      {/* Comprobante de pago GENERADO (voucher, vista previa): desde que la OC tiene pago
          —pagada o con abonos a crédito— y en el histórico finalizada, aun sin factura (efectivo). */}
      {(o.pagada_en || (Number(o.abonado_total) || 0) > 0) && (
        <button className="btn btn-ghost" onClick={handleComprobantePago} title="Comprobante de pago de la OC (vista previa)">
          🧾 Comprobante de pago
        </button>
      )}
      {/* Comprobante/soporte cargado en la OC (factura o nota adjunta), si existe. */}
      {o.factura_path && (
        <button className="btn btn-ghost" onClick={handleComprobante} title={o.factura_nombre ?? 'Soporte adjunto'}>
          📎 {isFinalizada ? 'Ver factura / soporte' : 'Ver soporte adjunto'}
        </button>
      )}
      {/* Facturas del delivery y del almacén: desde que la orden está recibida (11-11-2026). */}
      {!!o.recibida_en && (
        <button className="btn btn-ghost" onClick={() => setFacturasOpen(true)} title="Facturas que cargaron el delivery y el almacén (vista previa, descargar e imprimir)">
          🧾 Factura{cantidadFacturas(o) ? ` (${cantidadFacturas(o)})` : ''}
        </button>
      )}
      {/* OC pagada y aún no recibida (anticipado/contado): ya se puede recibir.
          En contra entrega la recepción ocurrió ANTES del pago, así que no se repite. */}
      {pendienteRetiro(o) && canManageProcurement && (
        <button className="btn btn-primary" onClick={onConfirmarRetiro}
          title="Confirmar que se va a retirar y quién entrega: Delivery, Carga pesada o Con entrega a domicilio. Recién entonces le llega al delivery.">
          🚚 Confirmar retiro
        </button>
      )}
      {mensajeRetiroListo && (
        <button type="button" className="btn btn-ghost"
          title="Volver a ver el aviso de WhatsApp para la flota; no confirma ni cambia el retiro"
          onClick={() => setMensajeWs({ titulo: `Confirmar retiro · ${o.oc_codigo ?? o.codigo}`, texto: mensajeRetiroListo })}>
          💬 WhatsApp de retiro
        </button>
      )}
      {isPagada && !o.recibida_en && canManageProcurement && (
        <>
          <button className="btn btn-ghost" onClick={handleOcPdf} title="Descargar la OC en PDF">↓ OC PDF</button>
          {/* Un servicio no se «recibe» en almacén: se deja constancia de que se prestó. */}
          <button className="btn btn-primary" onClick={onReceive}
            title={esServicioDet ? 'Dejar constancia de que el servicio se prestó (no entra al inventario)' : undefined}>
            {esServicioDet ? '🔧 Servicio realizado' : 'Marcar recibida'}
          </button>
        </>
      )}
      {/* Contra entrega pagada (ya recibida): solo queda el PDF; finaliza con el botón de abajo. */}
      {isPagada && o.recibida_en && canManageProcurement && (
        <button className="btn btn-ghost" onClick={handleOcPdf} title="Descargar la OC en PDF">↓ OC PDF</button>
      )}
      {isOcEmitida && canManageProcurement && (
        <>
          <button className="btn btn-ghost" onClick={onDesistir} title="Proveedor no cumplió">⚠ Proveedor desistió</button>
          <button className="btn btn-ghost" onClick={handleOcPdf} title="Volver a descargar el PDF de la OC">↓ OC PDF</button>
          <button className="btn btn-primary" onClick={onReceive}>Marcar recibida</button>
        </>
      )}
      {canFinalizarOrden && (
        <button className="btn btn-primary" onClick={onFinalizar} title="Marcar la orden como finalizada">
          ✓ Finalizar orden
        </button>
      )}
      {canCerrarSolicitudObrero && (
        <button className="btn btn-primary" onClick={onFinalizar} title="Confirmar recepción y cerrar tu solicitud">
          ✓ Cerrar solicitud
        </button>
      )}
      {canEditar && (
        <button className="btn btn-ghost" onClick={onEditar} title="Editar la orden antes de su aprobación">
          ✎ Editar orden
        </button>
      )}
      {canApprove && (
        <button className="btn btn-success" onClick={onApprove} title="Aprobar la Orden de Pedido">
          Aprobar Orden de Pedido
        </button>
      )}
      <button className="btn btn-ghost" onClick={onClose}>Cerrar</button>
    </>
  );

  return (
    <>
    <Modal title={`Orden ${o.codigo}${o.urgente ? ' · 🚨 URGENTE' : ''}`} size="lg" onClose={onClose} onMinimizar={onMinimizar} footer={buttons}>
      {o.urgente && (
        <div className="card" style={{ borderColor: 'var(--danger)', background: 'rgba(239,68,68,.08)', margin: '0 0 .75rem', padding: '.5rem .8rem', fontWeight: 700, color: 'var(--danger)' }}>
          🚨 ORDEN URGENTE — solicitud marcada como prioritaria.
        </div>
      )}
      {/* Revisión de almacén (29-10-2026). */}
      {enRevisionAlmacen && (
        <div className="card" style={{ borderColor: 'var(--info)', background: 'var(--bg-1)', margin: '0 0 .75rem', padding: '.5rem .8rem', fontWeight: 600 }}>
          ⏳ En revisión de almacén ({textoEstadoSedes(o)}): Compras la recibe cuando todos los almacenes confirmen.
          {o.sede_destino?.trim() && <div className="muted" style={{ fontSize: '.8rem', fontWeight: 400 }}>📍 Se necesita en {etiquetaSede(o.sede_destino)}</div>}
        </div>
      )}
      {revisadaAlmacen && (
        <div className="card" style={{ borderColor: o.estado === 'atendida_almacen' ? 'var(--success)' : 'var(--info)', background: 'var(--bg-1)', margin: '0 0 .75rem', padding: '.5rem .8rem' }}>
          <div style={{ fontWeight: 600 }}>
            📦 Revisada por almacén
            {o.revisada_almacen_por && <> · {persona(o.revisada_almacen_por, personaMap, o.revisada_almacen_en)}</>}
            {o.revisada_almacen_en && <span className="muted" style={{ fontWeight: 400 }}> · {dateTime(o.revisada_almacen_en)}</span>}
          </div>
          <div className="muted" style={{ fontSize: '.8rem' }}>
            {o.estado === 'atendida_almacen'
              ? 'Almacén tiene todo lo solicitado: no pasa a Compras.'
              : 'A Compras llega solo lo que falta (columna «A comprar»).'}
            {(() => {
              const entregan = (resumenRevision(o.items ?? [], o.sede_destino).porSede ?? []).filter((e) => e.sede);
              return entregan.length
                ? <> Entrega: {entregan.map((e) => `${e.etiqueta} ${e.renglones.length} renglón(es)`).join(' · ')}.</>
                : null;
            })()}
          </div>
          {o.sede_destino?.trim() && (
            <div style={{ fontSize: '.84rem', marginTop: '.25rem' }}>📍 Se necesita en <strong>{etiquetaSede(o.sede_destino)}</strong></div>
          )}
          {/* Lo que entrega la otra sede viaja por traslado (30-10-2026). */}
          {trasladosDeSolicitud(o).map((t) => (
            <div key={t.sede} style={{ fontSize: '.84rem', marginTop: '.2rem' }}>
              🔁 {t.etiqueta} → {t.etiquetaDestino}{t.completo ? ' (stock completo)' : ''}:{' '}
              {t.hecho
                ? <span className="badge success">trasladado{t.hecho.por ? ` · ${persona(t.hecho.por, personaMap, t.hecho.en ?? undefined)}` : ''}{t.hecho.en ? ` · ${dateTime(t.hecho.en)}` : ''}</span>
                : <span className="badge warning">traslado pendiente</span>}
            </div>
          ))}
          {o.nota_almacen?.trim() && (
            <div style={{ fontSize: '.84rem', marginTop: '.25rem', whiteSpace: 'pre-wrap' }}>📝 {o.nota_almacen}</div>
          )}
        </div>
      )}
      {(() => {
        // Galería: las imágenes nuevas (jsonb `imagenes`) o, si no hay, la legada `imagen_path`.
        const imgs = (o.imagenes?.length ? o.imagenes : (o.imagen_path ? [{ path: o.imagen_path, filename: 'imagen' }] : []));
        if (!imgs.length) return null;
        return (
          <div className="detail-row">
            <div className="k">Imágenes de referencia</div>
            <div className="v">
              <ImagenesSolicitud imagenes={imgs} />
              <small className="muted" style={{ fontSize: '.72rem' }}>Toca una imagen para verla en grande (descargar o imprimir).</small>
            </div>
          </div>
        );
      })()}
      <div className="detail-row">
        <div className="k">Código</div>
        <div className="v mono">{o.codigo}</div>
      </div>
      {canManageProcurement && (o.clase === 'servicio' || tieneServiciosIslr(o)) && o.oc_codigo && (
        <div className="detail-row">
          <div className="k">Retención de ISLR</div>
          <div className="v">
            <Link className="btn btn-sm btn-ghost" to="/app/retenciones" state={{ ordenIslr: o.id, retenciones: { vista: 'pendientes' } }}>
              Consultar ISLR del servicio
            </Link>
          </div>
        </div>
      )}
      <div className="detail-row">
        <div className="k">Estado</div>
        <div className="v" style={{ display: 'flex', alignItems: 'center', gap: '.4rem', flexWrap: 'wrap' }}>
          <EstadoBadge estado={o.estado} />
          {isCuentaAbierta && o.recibida_en && (
            <span className="badge warning">📦 Recibido · pendiente por pagar</span>
          )}
          {(isCuentaAbierta || o.condiciones_pago === 'credito') && (
            <BadgesCondicionCredito fuente={o} />
          )}
        </div>
      </div>
      {(isCuentaAbierta || o.condiciones_pago === 'credito') && (() => {
        const info = resolverInfoCredito(o);
        return (
          <div className="detail-row">
            <div className="k">Condición de crédito</div>
            <div className="v" style={{ display: 'flex', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
              <span>{info.resumenLargo}</span>
              {canManageProcurement && isCuentaAbierta && onEditarCredito && (
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  onClick={onEditarCredito}
                  title="Modificar fecha vigente o condiciones de crédito"
                >
                  ✎ Editar fecha vigente
                </button>
              )}
            </div>
          </div>
        );
      })()}
      <div className="detail-row">
        <div className="k">Proveedor actual</div>
        <div className="v">
          {proveedor?.razon_social ?? '—'}{' '}
          <span className="muted mono">{proveedor?.rif ?? ''}</span>
        </div>
      </div>
      <div className="detail-row">
        <div className="k">Unidad solicitante</div>
        <div className="v">{o.solicitante ?? '—'}</div>
      </div>
      {/* TRES ROLES DISTINTOS, y hasta ahora los tres se mostraban como uno.
          «Solicitante» pintaba `solicitante_persona`, que guarda a quien CARGA la
          solicitud — por eso decía siempre NAZARET SALAZAR. Quien pide de verdad
          vive en `ci_solicitante`, y la gente lo venía repitiendo a mano en la
          nota («SOLICITADO POR EL SR…») en 17 de 40 órdenes. */}
      <div className="detail-row">
        <div className="k">Solicita</div>
        <div className="v">{(esServicioOrden(o) ? o.solicitante_persona : o.ci_solicitante) || '—'}</div>
      </div>
      <div className="detail-row">
        <div className="k">Cargada por</div>
        <div className="v">
          {(!esServicioOrden(o) ? o.solicitante_persona : null) ?? persona(o.solicitante_email, personaMap, o.created_at)}
        </div>
      </div>
      <div className="detail-row">
        <div className="k">Creada</div>
        <div className="v">{dateTime(o.created_at)}</div>
      </div>
      {o.notas?.trim() && (
        <div className="detail-row">
          <div className="k">Nota</div>
          <div className="v">{o.notas}</div>
        </div>
      )}
      {o.aprobada_en && (
        <div className="detail-row">
          <div className="k">Aprobada</div>
          <div className="v">
            {dateTime(o.aprobada_en)} <span className="muted">por {persona(o.aprobada_por, personaMap, o.aprobada_en)}</span>
          </div>
        </div>
      )}
      {o.rechazada_en && (
        <div className="detail-row">
          <div className="k">Rechazada</div>
          <div className="v">{dateTime(o.rechazada_en)} · {o.motivo_rechazo ?? ''}</div>
        </div>
      )}
      {o.oc_codigo && (
        <div className="detail-row">
          <div className="k">Código OC</div>
          <div className="v mono">{o.oc_codigo}</div>
        </div>
      )}
      {o.oc_creada_en && (
        <div className="detail-row">
          <div className="k">OC creada</div>
          <div className="v">{dateTime(o.oc_creada_en)} <span className="muted">por {persona(o.oc_creada_por, personaMap, o.oc_creada_en)}</span></div>
        </div>
      )}
      {o.oc_aprobada_en && (
        <div className="detail-row">
          <div className="k">OC confirmada</div>
          <div className="v">{dateTime(o.oc_aprobada_en)} <span className="muted">por {persona(o.oc_aprobada_por, personaMap, o.oc_aprobada_en)}</span></div>
        </div>
      )}
      {o.oc_codigo && (
        <div className="detail-row">
          <div className="k">Condición de pago</div>
          <div className="v">
            <span className="badge" style={{ background: 'var(--primary-2)', color: '#fff', fontWeight: 600 }}>
              {o.condiciones_pago ? labelCondicionPago(o.condiciones_pago) : 'Contado / anticipado'}
            </span>
          </div>
        </div>
      )}
      <AnticipoPagoBloque key={o.id + ':' + JSON.stringify(o.anticipo_por_pagar ?? o.anticipo_monto)}
        id={o.id} cuentaId={o.credito_cxp_id} total={Number(o.total) || 0} abonado={Number(o.abonado_total) || 0}
        monedaOrden={o.moneda === 'Bs' ? 'Bs' : 'USD'} plan={o.anticipo_por_pagar}
        pagadoMonto={o.anticipo_monto} pagadoMoneda={o.anticipo_moneda}
        editable={canManageProcurement && ['oc_creada', 'confirmada_metodo', 'oc_aprobada', 'cuenta_abierta'].includes(o.estado)}
        onSaved={onAcceptedOffer} />
      {/* 06-11-2026: pagada por Tesorería sin descontar de ninguna caja. */}
      {o.pago_sin_caja_motivo && (
        <div className="detail-row">
          <div className="k">Pago</div>
          <div className="v"><span className="badge warning">🧾 Pagada sin descontar de caja</span> <span className="muted">{o.pago_sin_caja_motivo}</span></div>
        </div>
      )}
      {/* 04-11-2026: quién entrega (se elige al indicar el método de pago). */}
      {o.oc_codigo && (o.entrega_modalidad || pendienteRetiro(o) || canManageProcurement) && (
        <div className="detail-row">
          <div className="k">Entrega</div>
          <div className="v" style={{ display: 'flex', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
            {o.entrega_modalidad && <span className="badge">{etiquetaEntrega(o.entrega_modalidad)}</span>}{' '}
            {/* 06-11-2026: la OC pagada espera que Compras confirme el retiro. */}
            {pendienteRetiro(o) && <span className="badge warning">⏳ Pendiente por confirmar el retiro</span>}
            {o.retiro_confirmado_en && (
              <span className="muted" style={{ fontSize: '.85rem' }}>
                ✓ Retiro confirmado por {persona(o.retiro_confirmado_por, personaMap, o.retiro_confirmado_en)} · {dateTime(o.retiro_confirmado_en)}
              </span>
            )}
            {canManageProcurement && !o.recibida_en && (
              <button
                type="button"
                className="btn btn-xs btn-ghost"
                style={{ fontSize: '.75rem', padding: '.15rem .5rem', border: '1px solid var(--border)' }}
                onClick={() => setReelegirTransporteOpen((v) => !v)}
                title="Reelegir si busca Delivery, Carga pesada o la trae el proveedor"
              >
                🔄 Reelegir transporte
              </button>
            )}
          </div>
        </div>
      )}
      {reelegirTransporteOpen && canManageProcurement && !o.recibida_en && (
        <ReelegirTransporteBox
          orden={o}
          actorEmail={actorEmail}
          onDone={async () => {
            setReelegirTransporteOpen(false);
            await onAcceptedOffer();
          }}
          onCancel={() => setReelegirTransporteOpen(false)}
        />
      )}
      {o.oc_codigo && (() => {
        // Datos de la oferta elegida (snapshot): técnicos, logística y precio BCV/efectivo.
        const d = o.oferta_detalle;
        // El descuento ya está aplicado en `total`; el BCV original se conserva para el ahorro.
        const bcvRef = o.oferta_precio_bcv ?? o.total;
        const ahorro = descuentoEfectivo(bcvRef, o.oferta_precio_efectivo);
        const labLog = (v?: string | null) => v === 'incluido' ? 'incluido' : v === 'por_cuenta' ? 'por cuenta del comprador' : null;
        const tecn = ([
          ['Marca', d?.marca], ['Modelo', d?.modelo], ['Procedencia', d?.procedencia],
          ['Materiales', d?.materiales], ['Dimensiones', d?.dimensiones], ['Peso', d?.peso], ['Calidad', d?.calidad],
        ] as [string, string | null | undefined][]).filter(([, v]) => v && String(v).trim());
        const log = ([
          ['Flete', d?.logistica?.flete], ['Transporte', d?.logistica?.transporte],
          ['Embalaje', d?.logistica?.embalaje], ['Seguros', d?.logistica?.seguros],
        ] as [string, string | null | undefined][]).map(([k, v]) => [k, labLog(v)] as const).filter(([, v]) => v);
        if (!tecn.length && !log.length && !ahorro) return null;
        return (
          <div className="detail-row">
            <div className="k">Datos de la oferta</div>
            <div className="v" style={{ display: 'flex', flexWrap: 'wrap', gap: '.3rem .6rem', fontSize: '.84rem' }}>
              {tecn.map(([k, v]) => <span key={k} className="muted"><strong>{k}:</strong> {v}</span>)}
              {log.map(([k, v]) => <span key={k} className="muted">🚚 <strong>{k}:</strong> {v}</span>)}
              {ahorro && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '.3rem' }}>
                  💵 <strong>Efectivo:</strong> {money(o.oferta_precio_efectivo!)}
                  <span className="badge success">−{ahorro.pct.toFixed(2)}%</span>
                  <span className="muted">(BCV {money(bcvRef)})</span>
                </span>
              )}
            </div>
          </div>
        );
      })()}
      {o.oc_codigo && (o.modalidad_pago || o.pago_en_divisa || o.oferta_precio_efectivo != null) && (
        <div className="detail-row">
          <div className="k">Modalidad de pago</div>
          <div className="v" style={{ display: 'flex', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
            {o.modalidad_pago === 'usd' || o.pago_en_divisa ? (
              <span className="badge success" style={{ fontSize: '.82rem', padding: '.2rem .5rem', fontWeight: 600 }}>
                💵 Pago en $ (USD / Divisa) · {money(o.total, 'USD')}
              </span>
            ) : (
              <span className="badge" style={{ fontSize: '.82rem', padding: '.2rem .5rem', fontWeight: 600, background: 'rgba(59,130,246,.15)', color: 'var(--primary)' }}>
                🏦 Pago en Bs al cambio (tasa BCV) · {money(o.total, o.moneda ?? 'USD')}
              </span>
            )}
            {o.oferta_precio_bcv != null && (o.modalidad_pago === 'usd' || o.pago_en_divisa) && Math.abs(Number(o.oferta_precio_bcv) - Number(o.total)) > 1 && (
              <span className="muted" style={{ fontSize: '.8rem' }}>
                (Cotización original a tasa BCV: <strong>{money(o.oferta_precio_bcv, o.moneda)}</strong>)
              </span>
            )}
            {['oc_creada', 'confirmada_metodo'].includes(o.estado) && canManageProcurement && (
              <div style={{ marginLeft: 'auto', display: 'flex', gap: '.3rem' }}>
                {o.modalidad_pago === 'usd' || o.pago_en_divisa ? (
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    style={{ fontSize: '.75rem' }}
                    onClick={async () => {
                      try {
                        await cambiarModalidadPagoOc(o, 'bs', actorEmail);
                        notify('Modalidad cambiada a Pago en Bs al cambio (tasa BCV)', 'success');
                        await onAcceptedOffer();
                      } catch (e) {
                        toast(textoDeError(e, 'Error al cambiar'), 'error');
                      }
                    }}
                    title="Cambiar para pagar en Bs a tasa BCV"
                  >
                    🔄 Cambiar a Pago en Bs (BCV)
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
                    style={{ fontSize: '.75rem', color: 'var(--success)' }}
                    onClick={async () => {
                      try {
                        await cambiarModalidadPagoOc(o, 'usd', actorEmail);
                        notify('Modalidad cambiada a Pago en $ (USD / Divisa)', 'success');
                        await onAcceptedOffer();
                      } catch (e) {
                        toast(textoDeError(e, 'Error al cambiar'), 'error');
                      }
                    }}
                    title="Cambiar para pagar en $ (USD / Divisa)"
                  >
                    🔄 Cambiar a Pago en $ (Divisa)
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
      {(o.oferta_motivo || (o.oferta_motivo_adjuntos && o.oferta_motivo_adjuntos.length > 0)) && (
        <div className="detail-row">
          <div className="k">📝 Motivo de elección</div>
          <div className="v" style={{ fontSize: '.86rem' }}>
            {o.oferta_motivo && <div style={{ whiteSpace: 'pre-wrap' }}>{o.oferta_motivo}</div>}
            {o.oferta_motivo_adjuntos && o.oferta_motivo_adjuntos.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.3rem', marginTop: '.35rem' }}>
                {o.oferta_motivo_adjuntos.map((a, i) => (
                  <button key={a.path ?? i} type="button" className="btn btn-sm btn-ghost" style={{ padding: '.1rem .4rem' }}
                    onClick={() => getPdfOfertaSignedUrl(a.path).then((u) => window.open(u, '_blank', 'noopener')).catch(() => toast('No se pudo abrir el adjunto', 'error'))}
                    title={a.filename}>📎 {a.filename ?? `Adjunto ${i + 1}`}</button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
      {o.metodo_pago && o.metodo_pago.length > 0 && (
        <div className="detail-row">
          <div className="k">Método de pago</div>
          <div className="v">
            {o.metodo_pago.map((m, i) => (
              <div key={i} className="mono" style={{ fontSize: '.86rem' }}>
                {labelMetodoPago(m.metodo)} · {m.monto > 0 ? `${money(m.monto)} ${m.moneda}` : m.moneda}
              </div>
            ))}
            {o.metodo_pago_en && <span className="muted" style={{ fontSize: '.74rem' }}>indicado {dateTime(o.metodo_pago_en)} por {persona(o.metodo_pago_por, personaMap, o.metodo_pago_en)}</span>}
          </div>
        </div>
      )}
      {/* Flujo nuevo (30-10-2026): momento de la retención y si Retenciones ya la hizo. */}
      {etiquetaRetencionMomento(o) && (
        <div className="detail-row">
          <div className="k">Retención</div>
          <div className="v">
            <span className={`badge ${o.retencion_hecha_en ? 'success' : 'warning'}`}>🧾 {etiquetaRetencionMomento(o)}</span>
            {o.retencion_hecha_en && (
              <span className="muted" style={{ fontSize: '.74rem' }}>
                {' '}· {dateTime(o.retencion_hecha_en)}{o.retencion_hecha_por ? ` por ${persona(o.retencion_hecha_por, personaMap, o.retencion_hecha_en)}` : ''}
                {o.retencion_previa?.monto ? ` · retenido ${money(o.retencion_previa.monto, o.moneda)} (Tesorería paga ${money(Math.max(0, (Number(o.total) || 0) - o.retencion_previa.monto), o.moneda)})` : ''}
                {o.retencion_nota ? ` · ${o.retencion_nota}` : ''}
              </span>
            )}
          </div>
        </div>
      )}
      {(Number(o.descuento_pago) || 0) > 0 && (
        <div className="detail-row">
          <div className="k">Descuento en el pago</div>
          <div className="v">
            <span className="badge success">− {money(Number(o.descuento_pago), o.moneda)}</span>{' '}
            <span className="mono">A pagar {money(Math.round((Number(o.total) - Number(o.descuento_pago)) * 100) / 100, o.moneda)}</span>{' '}
            <span className="muted" style={{ fontSize: '.74rem' }}>· total OC {money(o.total, o.moneda)} (no cambia)</span>
          </div>
        </div>
      )}
      {o.abonado_total != null && o.abonado_total > 0 && (
        <div className="detail-row">
          <div className="k">Abonado (crédito)</div>
          <div className="v mono">{money(o.abonado_total, o.moneda)} <span className="muted">de {money(o.total, o.moneda)}</span></div>
        </div>
      )}
      {o.recibida_en && (
        <div className="detail-row">
          <div className="k">Recepción</div>
          <div className="v">
            {dateTime(o.recibida_en)} <span className="muted">por {persona(o.recibida_por, personaMap, o.recibida_en)}</span>
            {o.recibido_total != null && <div className="mono" style={{ fontSize: '.84rem' }}>Total recibido: {money(o.recibido_total, o.moneda)}{o.recibido_total < o.total && <span className="muted"> · de {money(o.total, o.moneda)}</span>}</div>}
            {o.items.some(i => i.cantidad_recibida != null && Number(i.cantidad_recibida) < Number(i.cantidad)) && <div>
              <strong>Faltantes de esta OC</strong>
              {o.items.filter(i => i.cantidad_recibida != null && Number(i.cantidad_recibida) < Number(i.cantidad)).map((i, n) =>
                <div key={n}>{i.sku} · {i.nombre} · Recibidos {i.cantidad_recibida} de {i.cantidad} · Faltan {Number(i.cantidad) - Number(i.cantidad_recibida)}</div>)}
              <span className="muted">El reintegro pendiente se consulta en Reintegros de proveedores.</span>
            </div>}
          </div>
        </div>
      )}
      {(o.items_no_cotizados?.length ?? 0) > 0 && (
        <div className="detail-row">
          <div className="k">Pendientes de cotizar</div>
          <div className="v">
            <p>Estos productos quedaron fuera de la compra de esta OC por tener precio cero.</p>
            <ul>{o.items_no_cotizados!.map((i, n) => <li key={n}>{i.sku} · {i.nombre} · {i.cantidad} {i.unidad}</li>)}</ul>
            <PendientesCotizar origenId={o.id} />
          </div>
        </div>
      )}
      {o.almacen_destino && (
        <div className="detail-row">
          <div className="k">Almacén destino</div>
          <div className="v">📦 {o.almacen_destino}</div>
        </div>
      )}
      {o.nota_recepcion && (
        <div className="detail-row">
          <div className="k">Nota de recepción</div>
          <div className="v">{o.nota_recepcion}</div>
        </div>
      )}
      {o.pagada_en && (
        <div className="detail-row">
          <div className="k">Pagada</div>
          <div className="v">{dateTime(o.pagada_en)} <span className="muted">por {persona(o.pagada_por, personaMap, o.pagada_en)}</span></div>
        </div>
      )}
      {o.motivo && (
        <div className="detail-row">
          <div className="k">Motivo</div>
          <div className="v">{o.motivo}</div>
        </div>
      )}
      {o.finalidad && (
        <div className="detail-row">
          <div className="k">Finalidad</div>
          <div className="v">{o.finalidad}</div>
        </div>
      )}

      {subOcs.length > 0 && (
        <div className="card" style={{ marginTop: '1rem' }}>
          <div className="card-title"><span>🧩 Sub-órdenes por proveedor ({subOcs.length})</span></div>
          <div className="table-wrap">
            <table className="table" style={{ fontSize: '.82rem' }}>
              <thead><tr><th>OC</th><th>Proveedor</th><th style={{ textAlign: 'right' }}>Productos</th><th style={{ textAlign: 'right' }}>Total</th><th>Estado</th></tr></thead>
              <tbody>
                {subOcs.map((h) => (
                  <tr key={h.id}>
                    <td className="mono">{h.oc_codigo ?? h.codigo}</td>
                    <td>{h.proveedor_id ? (proveedorMap.get(h.proveedor_id)?.razon_social ?? '—') : '—'}</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{(h.items ?? []).length}</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{money(h.total)}</td>
                    <td><EstadoBadge estado={h.estado} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="hint muted" style={{ fontSize: '.76rem', margin: '.4rem 0 0' }}>Cada sub-OC se confirma, paga y recibe por separado (método de pago por proveedor).</p>
          {itemsPendientesAsignar.length > 0 && (
            <div className="card" style={{ borderColor: 'var(--warning)', background: 'var(--bg-1)', marginTop: '.6rem', padding: '.55rem .8rem' }}>
              <div style={{ fontWeight: 600, marginBottom: '.25rem' }}>⚠️ {itemsPendientesAsignar.length} ítem(s) sin asignar — la SP sigue en «Pendiente (cargar ofertas)»</div>
              <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '.8rem' }}>
                {itemsPendientesAsignar.map((it) => (
                  <li key={it.sku}>{it.nombre}{it.cantidad ? <span className="muted"> · {num(it.cantidad)} {it.unidad ?? ''}</span> : null}</li>
                ))}
              </ul>
              {canManageProcurement && (
                <button className="btn btn-sm btn-primary" style={{ marginTop: '.5rem' }} onClick={onAsignar}>🧩 Asignar / cargar ofertas de lo que falta</button>
              )}
            </div>
          )}
        </div>
      )}

      {mostrarOfertas && (
        <OfertasComparativa
          orden={o}
          proveedorMap={proveedorMap}
          canDecidir={canManageProcurement}
          canCrearOferta={canManageProcurement}
          actorEmail={actorEmail}
          reloadKey={offersReloadKey}
          onAccepted={onAcceptedOffer}
          onAddOferta={onAddOffer}
          onAbrirOrden={onAbrirOrden}
        />
      )}

      {/* Ficha técnica y repuestos de la máquina para el analista de Compras */}
      {equipoAsociado && (
        <FichaEquipoCompras equipoId={equipoAsociado.id} equipoNombre={equipoAsociado.nombre} />
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '.5rem', marginTop: '1rem' }}>
        <h4 style={{ margin: 0 }}>
          Ítems
          {o.sin_inventario === true && (
            <span className="badge warning" style={{ marginLeft: '.5rem', fontWeight: 600 }} title="Al recibir no suma stock: los productos se ingresaron manualmente">
              📦 Sin inventario
            </span>
          )}
        </h4>
        {/* Editar cantidades antes de aprobar la OC (OP y OC creada sin confirmar). */}
        {canEditarCant && (editandoCant ? (
          <span style={{ display: 'inline-flex', gap: '.4rem' }}>
            {skusAEliminar.size > 0 && (
              <span className="badge danger" style={{ alignSelf: 'center' }}>
                {skusAEliminar.size} por eliminar
              </span>
            )}
            <button className="btn btn-sm btn-ghost" onClick={cerrarEdicionCant} disabled={savingCant}>Cancelar</button>
            <button className="btn btn-sm btn-primary" onClick={guardarCantidades} disabled={savingCant}>{savingCant ? 'Guardando…' : '✓ Guardar cambios'}</button>
          </span>
        ) : (
          <button className="btn btn-sm btn-ghost" onClick={abrirEdicionCant} title="Editar las cantidades de la SP o eliminar productos antes de elegir el proveedor">
            ✎ Cantidades
          </button>
        ))}
      </div>
      {/* Confirmación para sacar un producto de la solicitud. Se marca y se aplica al
          guardar; las cotizaciones cargadas se recalculan sin ese producto. */}
      {porEliminar && (
        <ConfirmDialog
          title="Eliminar producto de la solicitud"
          message={`¿Eliminar "${porEliminar.nombre}"${porEliminar.sku ? ` (${porEliminar.sku})` : ''} de ${o.codigo}?\n\nSale de la solicitud y las ofertas cargadas se recalculan sin él: su presupuesto baja y el IVA/IGTF se ajusta a lo que queda.\n\nSe aplica al guardar los cambios.`}
          confirmText="Eliminar producto"
          danger
          onCancel={() => setPorEliminar(null)}
          onConfirm={() => {
            setSkusAEliminar((s) => new Set(s).add(porEliminar.sku));
            setPorEliminar(null);
          }}
        />
      )}
      {/* En etapa OP (sin oferta aceptada) no hay precio: se oculta Precio/Subtotal
          y se marca cuáles se compran. Con oferta aceptada (total>0) se muestra todo. */}
      {(() => {
        const conPrecio = Number(o.total) > 0;
        // En etapa OP (sin precio) quien gestiona compras puede marcar/desmarcar
        // qué ítems se aprueban para comprar.
        // Mientras almacén la revisa (o si almacén la atendió completa) no se tocan los «a comprar».
        const puedeEditarComprar = !conPrecio && canManageProcurement
          && o.estado !== 'revision_almacen' && o.estado !== 'atendida_almacen';
        // Revisada por almacén: dos columnas más (Solicitado · Almacén tiene) y «Cantidad» pasa a «A comprar».
        const colsAlmacen = revisadaAlmacen ? 2 : 0;
        const unidadDe = (u?: string | null) => (u ? ` ${u}` : '');
        return (
      <div className="table-wrap">
      <table className="items-table">
        <thead>
          <tr>
            <th>SKU</th>
            <th>Producto</th>
            <th>Categoría</th>
            <th>Subcategoría</th>
            {revisadaAlmacen && (
              <>
                <th className="num">Solicitado</th>
                <th className="num">Almacén tiene</th>
              </>
            )}
            <th className="num">{revisadaAlmacen ? 'A comprar' : 'Cantidad'}</th>
            {conPrecio ? (
              <>
                <th className="num">Precio</th>
                <th className="num">Subtotal</th>
              </>
            ) : (
              <th className="num">Comprar</th>
            )}
            <th></th>
          </tr>
        </thead>
        <tbody>
          {o.items.map((it, idx) => {
            const marcado = skusAEliminar.has(it.sku);
            return (
            <tr key={`${it.sku}-${idx}`} style={{ opacity: marcado ? 0.45 : (!conPrecio && it.comprar === false ? 0.5 : 1) }}>
              <td className="mono">{skuOGuion(it)}</td>
              <td style={marcado ? { textDecoration: 'line-through' } : undefined}>
                {it.nombre}
                {it.nombre_solicitado && it.nombre_solicitado !== it.nombre && (
                  <div className="muted" style={{ fontSize: '.72rem' }} title="Así lo pidió la solicitud (nombre general)">pedido como: {it.nombre_solicitado}</div>
                )}
                {esGeneralPendiente(it) && (
                  <span className="badge warning" style={{ marginLeft: '.35rem', fontSize: '.62rem', padding: '.05rem .35rem' }}
                    title="Nombre general: no es un producto del inventario. Compras fija el nombre de inventario al cotizar.">
                    nombre general
                  </span>
                )}
                {it.equipo_nombre && (
                  <div className="muted" style={{ fontSize: '.74rem', color: 'var(--primary, #3b82f6)', fontWeight: 600 }}>
                    🚜 {it.equipo_nombre}
                  </div>
                )}
                {[it.marca, it.modelo].filter(Boolean).length > 0 && (
                  <div className="muted" style={{ fontSize: '.74rem' }}>🏷️ {[it.marca, it.modelo].filter(Boolean).join(' · ')}</div>
                )}
                {/* Llegó otra marca: se ve «Pedido: X · Recibido: Y» y la nota del almacenista. */}
                {textoMarcaRecepcion(it) && (
                  <div style={{ fontSize: '.74rem', color: 'var(--warning, #f5a524)' }}>
                    ⚠ {textoMarcaRecepcion(it)}{it.nota_marca ? <span className="muted"> — {it.nota_marca}</span> : null}
                  </div>
                )}
              </td>
              <td style={{ fontSize: '.84rem' }}>{it.servicio_categoria?.trim() ? it.servicio_categoria : <span className="muted">—</span>}</td>
              <td style={{ fontSize: '.84rem' }}>{it.servicio_tipo?.trim() ? it.servicio_tipo : <span className="muted">—</span>}</td>
              {revisadaAlmacen && (
                <>
                  <td className="num">
                    {it.cantidad_solicitada != null ? `${fmtCant(Number(it.cantidad_solicitada))}${unidadDe(it.unidad)}` : <span className="muted">—</span>}
                  </td>
                  <td className="num" style={(Number(it.cantidad_almacen) || 0) > 0 ? { color: 'var(--success)', fontWeight: 600 } : undefined}>
                    {it.cantidad_almacen != null ? `${fmtCant(Number(it.cantidad_almacen))}${unidadDe(it.unidad)}` : <span className="muted">—</span>}
                    {desgloseAlmacen(it) && (
                      <div className="muted" style={{ fontSize: '.72rem', fontWeight: 400 }}>{desgloseAlmacen(it)}</div>
                    )}
                  </td>
                </>
              )}
              <td className="num">
                {editandoCant ? (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '.25rem', justifyContent: 'flex-end' }}>
                    <input
                      type="number" min="0" step="any" className="input mono"
                      value={cantDraft[it.sku] ?? ''}
                      disabled={savingCant}
                      onChange={(e) => setCantDraft((d) => ({ ...d, [it.sku]: e.target.value }))}
                      style={{ width: 80, textAlign: 'right', padding: '.15rem .35rem' }}
                    />
                    {(it.unidad_compra || it.unidad) ? <span className="muted" style={{ fontSize: '.78rem' }}>{usaUnidadCompra(it) ? it.unidad_compra : it.unidad}</span> : null}
                  </span>
                ) : usaUnidadCompra(it) ? (
                  // Medida del proveedor y lo que entra al inventario (05-10-2026).
                  <>{textoCantidadCompra(it, Number(it.cantidad))}</>
                ) : (
                  <>{num(it.cantidad)}{it.unidad ? ` ${it.unidad}` : ''}</>
                )}
              </td>
              {conPrecio ? (
                <>
                  <td className="num">{money(it.precio, o.moneda)}</td>
                  <td className="num">{money(it.cantidad * it.precio, o.moneda)}</td>
                </>
              ) : (
                <td className="num">
                  {puedeEditarComprar ? (
                    <input
                      type="checkbox"
                      checked={it.comprar !== false}
                      disabled={togglingSku === it.sku}
                      title={it.comprar === false ? 'Marcar para comprar' : 'Quitar de la compra'}
                      onChange={(e) => toggleComprar(it.sku, e.target.checked)}
                      style={{ cursor: 'pointer' }}
                    />
                  ) : (
                    it.comprar === false ? '—' : '✓'
                  )}
                </td>
              )}
              <td>
                <span style={{ display: 'inline-flex', gap: '.25rem' }}>
                  <button
                    className="btn btn-sm btn-ghost"
                    onClick={() => onSeePriceHistory(it.sku, it.nombre)}
                    title="Comparativa histórica de precios"
                  >
                    ⌁ histórico
                  </button>
                  {/* Eliminar el producto de la solicitud (solo mientras se editan cantidades).
                      Se marca acá y se aplica al guardar, así «Cancelar» lo devuelve. */}
                  {editandoCant && (marcado ? (
                    <button
                      className="btn btn-sm btn-ghost"
                      disabled={savingCant}
                      title="Deshacer: volver a incluir este producto"
                      onClick={() => setSkusAEliminar((s) => { const n = new Set(s); n.delete(it.sku); return n; })}
                    >↩ deshacer</button>
                  ) : (
                    <button
                      className="btn btn-sm btn-ghost"
                      disabled={savingCant}
                      style={{ color: 'var(--danger)' }}
                      title="Eliminar este producto de la solicitud"
                      onClick={() => setPorEliminar(it)}
                    >🗑</button>
                  ))}
                </span>
              </td>
            </tr>
            );
          })}
        </tbody>
        {conPrecio && (() => {
          /* El pie mostraba Subtotal y TOTAL, y el subtotal lo deducía HACIA ATRÁS
             (total + descuento). El IVA no aparecía en ningún lado: por eso nadie
             vio que SP-2026-0098-1-1 arrastraba 107,20 de IVA sobre una base de
             223,65. Ahora se muestra la suma tal como se calcula, renglón por
             renglón, y si el total no da se dice. */
          const d = desglosarOc(o);
          const detalle = d.descuento > 0 || d.iva > 0 || d.igtf > 0 || d.ajuste !== 0;
          return (
          <tfoot>
            {detalle && (
              <>
                <tr><td colSpan={6 + colsAlmacen} className="num">Base{d.ivaIncluido && d.iva > 0 ? ' (precios con IVA)' : ''}</td><td className="num">{money(d.base, o.moneda)}</td><td></td></tr>
                {d.descuento > 0 && (
                  <tr><td colSpan={6 + colsAlmacen} className="num" style={{ color: 'var(--success)' }}>Descuento obtenido</td><td className="num" style={{ color: 'var(--success)' }}>− {money(d.descuento, o.moneda)}</td><td></td></tr>
                )}
                {d.iva > 0 && !d.ivaIncluido && (
                  <tr><td colSpan={6 + colsAlmacen} className="num">IVA</td><td className="num">+ {money(d.iva, o.moneda)}</td><td></td></tr>
                )}
                {d.igtf > 0 && (
                  <tr><td colSpan={6 + colsAlmacen} className="num">IGTF</td><td className="num">+ {money(d.igtf, o.moneda)}</td><td></td></tr>
                )}
                {d.ajuste !== 0 && (
                  <tr><td colSpan={6 + colsAlmacen} className="num">{etiquetaAjuste(o.ajuste_motivo)}</td><td className="num">{d.ajuste > 0 ? '+' : '−'} {money(Math.abs(d.ajuste), o.moneda)}</td><td></td></tr>
                )}
              </>
            )}
            <tr>
              <td colSpan={6 + colsAlmacen} className="num">TOTAL</td>
              <td className="num" style={!d.cuadra ? { color: 'var(--warning)' } : undefined}>{money(o.total, o.moneda)}</td>
              <td></td>
            </tr>
            {d.ivaIncluido && d.iva > 0 && (
              /* Como lo imprime la factura de punto de venta: base sin IVA e IVA, ya adentro del total. */
              <>
                <tr className="muted"><td colSpan={6 + colsAlmacen} className="num" style={{ fontSize: '.8rem' }}>Base sin IVA (informativo)</td><td className="num" style={{ fontSize: '.8rem' }}>{money(Math.round(((Number(o.total) || 0) - d.iva - d.igtf) * 100) / 100, o.moneda)}</td><td></td></tr>
                <tr className="muted"><td colSpan={6 + colsAlmacen} className="num" style={{ fontSize: '.8rem' }}>{etiquetaIva(true)} · ya sumado</td><td className="num" style={{ fontSize: '.8rem' }}>{money(d.iva, o.moneda)}</td><td></td></tr>
              </>
            )}
            {!d.cuadra && (
              <tr>
                <td colSpan={8 + colsAlmacen} style={{ color: 'var(--warning)', fontSize: '.8rem', whiteSpace: 'normal' }}>
                  ⚠ {avisoDeCuadre(o)}
                </td>
              </tr>
            )}
          </tfoot>
          );
        })()}
      </table>
      </div>
        );
      })()}

      {/* Despiece: qué entró de verdad al inventario. La res se compró entera
          pero al almacén entraron los cortes, y la merma no entró a ningún lado
          aunque se pagó. Sin esto la traza de la compra no cierra con el kardex. */}
      {(o.items ?? []).filter((it) => it.despiece).map((it) => {
        const d = it.despiece!;
        return (
          <div key={`despiece-${it.sku}`} className="card" style={{ marginTop: '1rem', borderLeft: '3px solid var(--primary)' }}>
            <div className="card-title" style={{ margin: '0 0 .3rem' }}>
              🔪 Despiece de {it.nombre ?? it.sku}
              <span className="muted" style={{ fontWeight: 400, fontSize: '.8rem' }}> · {num(d.kg_recibidos)} kg → 📦 {d.almacen}</span>
            </div>
            <div className="table-wrap">
              <table className="table" style={{ fontSize: '.84rem', margin: 0 }}>
                <thead><tr>
                  <th>Corte</th>
                  <th className="num">Kg</th>
                  <th className="num">Costo / kg</th>
                  <th className="num">Valor</th>
                </tr></thead>
                <tbody>
                  {d.cortes.map((c) => (
                    <tr key={c.nombre}>
                      <td style={{ fontWeight: 600 }}>{c.nombre}</td>
                      <td className="num">{num(c.kg)}</td>
                      <td className="num muted">{money(c.costo_unitario)}</td>
                      <td className="num" style={{ fontWeight: 700 }}>{money(c.subtotal)}</td>
                    </tr>
                  ))}
                  {d.merma_kg > 0 && (
                    <tr style={{ background: 'rgba(245,177,51,0.08)' }}>
                      <td>⚠ Merma <span className="muted" style={{ fontSize: '.74rem' }}>(no entró al inventario)</span></td>
                      <td className="num">{num(d.merma_kg)}</td>
                      <td className="num muted" style={{ fontSize: '.76rem' }}>encareció los cortes</td>
                      <td className="num muted">{money(d.costo_merma)}</td>
                    </tr>
                  )}
                </tbody>
                <tfoot><tr style={{ background: 'rgba(255,138,0,0.12)' }}>
                  <td style={{ fontWeight: 800 }}>TOTAL</td>
                  <td className="num" style={{ fontWeight: 800 }}>{num(d.kg_recibidos)}</td>
                  <td className="num" style={{ fontWeight: 700 }}>{money(d.costo_por_kg)}</td>
                  <td className="num" style={{ fontWeight: 800 }}>{money(d.costo_total)}</td>
                </tr></tfoot>
              </table>
            </div>
            {d.reparto.length > 0 && (
              <p className="hint muted" style={{ fontSize: '.8rem', margin: '.5rem 0 0' }}>
                🍳 Repartido a cocinas: {d.reparto.map((r) => `${num(r.kg)} kg ${r.corte} → ${r.cocinaNombre}`).join(' · ')}
                <br />Cada envío salió como <strong>solicitud de traslado</strong>, a autorizar en Salidas.
              </p>
            )}
          </div>
        );
      })}

      <h4 style={{ marginTop: '1.25rem' }}>Historial</h4>
      <Timeline historial={o.historial ?? []} proveedorMap={proveedorMap} personaMap={personaMap} />

      <div style={{ marginTop: '1.25rem' }}>
        <ChatOrden
          ordenId={o.id}
          ordenLabel={o.oc_codigo ?? o.codigo}
          autorNombre={actorNombre || (personaMap?.get(actorEmail.toLowerCase())) || actorEmail}
          contextoModulo="compras"
          fase={o.estado}
          tipoOperacion={o.oc_codigo ? 'Orden de Compra' : o.tipo === 'servicio' ? 'Servicio' : 'Solicitud de Pedido'}
          ordenActual={o}
        />
      </div>
    </Modal>
    {mensajeWs && <MensajeWhatsappModal titulo={mensajeWs.titulo} texto={mensajeWs.texto} textoCorto={mensajeWs.textoCorto} onClose={() => setMensajeWs(null)} />}
    {enviarOpen && (
      <EnviarPorCorreoModal
        ordenId={o.id}
        ordenCodigo={o.codigo}
        defaultEmail={actorEmail}
        onClose={() => setEnviarOpen(false)}
      />
    )}
    {facturasOpen && <FacturasOrdenModal orden={o} onClose={() => setFacturasOpen(false)} />}
    {comprobanteOpen && (
      <ComprobanteOcModal
        orden={o}
        onClose={() => setComprobanteOpen(false)}
        onSaved={async () => { setComprobanteOpen(false); await onComprobanteSaved(); }}
      />
    )}
    </>
  );
}

/* ─────────────────────────────────────────────
   Cargar la factura / nota de entrega de una OC finalizada.
   Al subirla, la OC queda con su comprobante y entra a Retenciones.
   ───────────────────────────────────────────── */
function ComprobanteOcModal({ orden, onClose, onSaved }: {
  orden: Orden; onClose: () => void; onSaved: () => Promise<void> | void;
}) {
  const { user } = useSession();
  const [tipo, setTipo] = useState<'factura' | 'nota_entrega'>((orden.comprobante_tipo as 'factura' | 'nota_entrega') ?? 'factura');
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function guardar() {
    if (!file) { setError('Elegí el archivo (PDF o imagen).'); return; }
    setSaving(true); setError(null);
    try {
      await adjuntarComprobanteOc(orden.id, file, tipo, user?.email ?? undefined);
      toast(`${tipo === 'factura' ? 'Factura' : 'Nota de entrega'} cargada · la OC entró a Retenciones`, 'success');
      await onSaved();
    } catch (e) { setError(textoDeError(e, 'No se pudo subir el comprobante')); }
    finally { setSaving(false); }
  }

  async function verActual() {
    if (!orden.factura_path) return;
    try {
      const url = await urlAdjuntoOc(orden.factura_path);
      await previewFileUrl(url, orden.factura_nombre ?? 'comprobante', 'Comprobante de la OC');
    } catch (e) { toast(textoDeError(e, 'No se pudo abrir'), 'error'); }
  }

  return (
    <Modal title={`📎 Comprobante · OC ${orden.oc_codigo ?? orden.codigo}`} size="md" onClose={onClose} footer={
      <>
        <button className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancelar</button>
        <button className="btn btn-primary" onClick={() => void guardar()} disabled={saving || !file}>{saving ? 'Subiendo…' : 'Subir comprobante'}</button>
      </>
    }>
      {error && <div className="card" style={{ borderColor: 'var(--danger)', marginBottom: '.6rem' }}><strong>Error:</strong> {error}</div>}
      {orden.factura_path && (
        <div className="card" style={{ margin: '0 0 .75rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '.5rem' }}>
          <span className="muted" style={{ fontSize: '.85rem' }}>Ya hay un comprobante cargado: <strong>{orden.factura_nombre}</strong></span>
          <button className="btn btn-sm btn-ghost" onClick={() => void verActual()}>👁 Vista previa</button>
        </div>
      )}
      <div className="form-row">
        <label>Tipo de comprobante</label>
        <select className="select" value={tipo} onChange={(e) => setTipo(e.target.value as 'factura' | 'nota_entrega')}>
          <option value="factura">Factura</option>
          <option value="nota_entrega">Nota de entrega</option>
        </select>
      </div>
      <div className="form-row">
        <label>Archivo <span className="muted" style={{ fontWeight: 400 }}>(PDF o imagen · máx. 10 MB)</span></label>
        <input className="input" type="file" accept="application/pdf,image/*" onChange={(e) => { setFile(e.target.files?.[0] ?? null); if (error) setError(null); }} />
      </div>
      <small className="hint muted">Al subir el comprobante, la orden aparece en <strong>Retenciones</strong> para cargar los certificados (IVA / ISLR / Municipal).</small>
    </Modal>
  );
}

/* ─────────────────────────────────────────────
   Chat interno por OC (seguimiento gerente ↔ analista)
   Embebido en el detalle. Realtime propio (no se pausa con el modal).
   ───────────────────────────────────────────── */
function EnviarPorCorreoModal({
  ordenId,
  ordenCodigo,
  defaultEmail,
  onClose,
}: {
  ordenId: string;
  ordenCodigo: string;
  defaultEmail: string;
  onClose: () => void;
}) {
  const [incluirPropio, setIncluirPropio] = useState(true);
  const [extra, setExtra] = useState('');
  const [enviando, setEnviando] = useState(false);

  const propio = defaultEmail.trim().toLowerCase();
  const emailRx = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  async function handleEnviar() {
    const lista: string[] = [];
    if (incluirPropio && propio) lista.push(propio);
    const extraClean = extra.trim().toLowerCase();
    if (extraClean) {
      if (!emailRx.test(extraClean)) {
        toast('El correo adicional no es válido', 'error');
        return;
      }
      lista.push(extraClean);
    }
    if (!lista.length) {
      toast('Marcá al menos un destinatario', 'error');
      return;
    }
    setEnviando(true);
    try {
      const { enviados, fallidos } = await enviarTrazabilidadAMultiples(ordenId, lista);
      if (fallidos.length) {
        const detalle = fallidos.map((f) => `${f.email} (${f.motivo})`).join(' · ');
        notify(`Enviado a ${enviados.join(', ')}. Falló: ${detalle}`, 'warning', { link: '#/app/pedidos' });
      } else {
        notify(`Trazabilidad enviada a ${enviados.join(', ')}`, 'success', { link: '#/app/pedidos' });
      }
      onClose();
    } catch (e) {
      toast(textoDeError(e, 'No se pudo enviar'), 'error');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal
      title={`Enviar trazabilidad · ${ordenCodigo}`}
      size="md"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={enviando}>Cancelar</button>
          <button className="btn btn-primary" onClick={handleEnviar} disabled={enviando}>
            {enviando ? 'Enviando…' : '📧 Enviar'}
          </button>
        </>
      }
    >
      <p className="hint muted" style={{ marginTop: 0, fontSize: '.88rem' }}>
        Se enviará el PDF de trazabilidad de la orden a los destinatarios seleccionados.
      </p>

      <label
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '.6rem',
          padding: '.7rem .85rem',
          border: '1px solid var(--border)',
          borderRadius: 'var(--r-md)',
          background: incluirPropio ? 'rgba(255,138,0,0.06)' : 'transparent',
          cursor: propio ? 'pointer' : 'not-allowed',
          marginBottom: '.6rem',
        }}
      >
        <input
          type="checkbox"
          checked={incluirPropio}
          disabled={!propio}
          onChange={(e) => setIncluirPropio(e.target.checked)}
        />
        <div>
          <div style={{ fontWeight: 600 }}>Tu correo</div>
          <div className="mono" style={{ fontSize: '.82rem' }}>{propio || '—'}</div>
        </div>
      </label>

      <div className="form-row" style={{ marginTop: '.4rem' }}>
        <label>Correo adicional (opcional)</label>
        <input
          className="input"
          type="email"
          value={extra}
          onChange={(e) => setExtra(e.target.value)}
          placeholder="otro@correo.com"
          maxLength={120}
        />
        <small className="hint muted">Podés mandarlo a un segundo destinatario al mismo tiempo.</small>
      </div>
    </Modal>
  );
}

/** Muestra el nombre de la persona a partir de su email; si no está, el propio email. */
/** Correo → nombre. Con `fecha`, el nombre que la persona tenía ese día (historial de renombres). */
function persona(email: string | null | undefined, map: PersonasMap, fecha?: string | null): string {
  if (!email) return '—';
  return nombreEnFecha(email, fecha, map.historial, map.get(email.toLowerCase())) ?? email;
}

/**
 * 25/11/2026: permite al analista reelegir o corregir el tipo de transporte
 * (delivery motorizado, carga pesada camión, o entrega a domicilio del proveedor).
 */
function ReelegirTransporteBox({
  orden: o,
  actorEmail,
  onDone,
  onCancel,
}: {
  orden: Orden;
  actorEmail: string;
  onDone: () => void | Promise<void>;
  onCancel: () => void;
}) {
  const [modalidad, setModalidad] = useState<EntregaModalidad>(o.entrega_modalidad ?? 'delivery');
  const [motivo, setMotivo] = useState('');
  const [saving, setSaving] = useState(false);

  async function guardar() {
    if (!modalidad || saving) return;
    setSaving(true);
    try {
      await reelegirModalidadEntregaOc(o, modalidad, actorEmail, motivo.trim());
      const label = modalidad === 'carga_pesada' ? 'Carga pesada 🚚' : modalidad === 'proveedor' ? 'A domicilio (proveedor) 🏠' : 'Delivery (motorizado) 🛵';
      notify(`OC ${o.oc_codigo ?? o.codigo} · transporte cambiado a ${label}`, 'success');
      toast(`Modalidad actualizada a ${label}`, 'success');
      await onDone();
    } catch (e) {
      toast(textoDeError(e, 'No se pudo cambiar el transporte'), 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="card"
      style={{
        margin: '.5rem 0',
        padding: '.75rem .95rem',
        borderLeft: '3px solid var(--accent, #3b82f6)',
        background: 'var(--surface-2, rgba(255,255,255,0.03))',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '.35rem' }}>
        <div style={{ fontSize: '.82rem', fontWeight: 700, letterSpacing: '.03em' }}>
          🔄 REELEGIR TIPO DE TRANSPORTE
        </div>
        <button
          type="button"
          className="btn btn-xs btn-ghost"
          onClick={onCancel}
          disabled={saving}
          style={{ opacity: 0.7 }}
        >
          ✕
        </button>
      </div>
      <div className="muted" style={{ fontSize: '.78rem', marginBottom: '.6rem' }}>
        Selecciona cómo se retirarán o trasladarán los productos. Si la orden ya estaba en Delivery o Carga pesada, se reubicará automáticamente al nuevo canal.
      </div>
      <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', marginBottom: '.65rem' }}>
        {OPCIONES_ENTREGA.map((m) => (
          <label
            key={m.value}
            className="card"
            title={m.ayuda}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '.4rem',
              margin: 0,
              padding: '.45rem .75rem',
              cursor: 'pointer',
              border: `1px solid ${modalidad === m.value ? 'var(--primary, #f59e0b)' : 'var(--border)'}`,
              background: modalidad === m.value ? 'rgba(245, 158, 11, 0.08)' : 'transparent',
            }}
          >
            <input
              type="radio"
              name={`reelegir-transporte-${o.id}`}
              checked={modalidad === m.value}
              onChange={() => setModalidad(m.value)}
              disabled={saving}
            />
            <strong>{m.icono} {m.label.toUpperCase()}</strong>
          </label>
        ))}
      </div>
      <div style={{ marginBottom: '.65rem' }}>
        <input
          type="text"
          className="input input-sm"
          style={{ width: '100%', fontSize: '.8rem' }}
          placeholder="Motivo del cambio (opcional, ej. Marcado delivery por error, requiere camión)"
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          disabled={saving}
        />
      </div>
      <div style={{ display: 'flex', gap: '.5rem', justifyContent: 'flex-end' }}>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel} disabled={saving}>
          Cancelar
        </button>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={saving || (modalidad === o.entrega_modalidad && !motivo)}
          onClick={() => void guardar()}
        >
          {saving ? 'Guardando…' : '✓ Aplicar cambio'}
        </button>
      </div>
    </div>
  );
}

function Timeline({
  historial,
  proveedorMap,
  personaMap,
}: {
  historial: EventoHistorial[];
  proveedorMap: Map<string, Proveedor>;
  personaMap: Map<string, string>;
}) {
  if (!historial.length) return <p className="hint muted">Sin eventos registrados.</p>;
  // Mostrar en orden cronológico inverso (más reciente arriba).
  const items = [...historial].reverse();
  return (
    <div className="timeline">
      {items.map((h, i) => {
        // Cambio de proveedor: «de A → B · motivo» (lo guardado ese día; si no, por id).
        const reg = h as unknown as Record<string, unknown>;
        const buscarProv = (id: string) => proveedorMap.get(id) ?? null;
        const cambio = h.evento === 'oc_reabierta' && reg.cambio_proveedor ? lineaReaperturaOc(reg, buscarProv) : lineaCambioProveedor(reg, buscarProv);
        // La revisión de almacén deja su resultado en `detalle` («Pasa a Compras con lo que falta»…).
        const detalleAlmacen = h.evento === 'revisada_almacen' && typeof reg.detalle === 'string' && reg.detalle.trim() ? ` · ${reg.detalle}` : '';
        const extra = cambio || (h.motivo ? ` · ${h.motivo}` : '') || detalleAlmacen;
        const anulada = reg.confirmada_por ? String(reg.confirmada_por) : null;
        return (
          <div className="tl-item" key={`${h.at}-${i}`}>
            <div className={`tl-dot ${eventClass(h.evento)}`}></div>
            <div className="tl-body">
              <div className="tl-title">
                {eventLabel(h.evento)}
                {extra}
              </div>
              {anulada && (
                <div className="tl-meta" style={{ marginTop: '.15rem' }}>
                  ↩ {h.evento === 'oc_reabierta' ? 'Vuelve a cotizar' : 'Vuelve a aprobación del Gerente'} · se anula la confirmación de {persona(anulada, personaMap)}
                </div>
              )}
              {h.documentos && h.documentos.length > 0 && (
                <div className="tl-meta" style={{ marginTop: '.15rem' }}>
                  📄 Documentos: {h.documentos.join(' · ')}
                </div>
              )}
              <div className="tl-meta">{dateTime(h.at)} · {persona(h.actor, personaMap, h.at)}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ─────────────────────────────────────────────
   Modal: Crear orden
   ───────────────────────────────────────────── */
/* ───────────── Editar OC (oc_creada, antes de aprobarla) ─────────────
   Mientras la OC espera al Gerente General se puede corregir TODO (10-10-2026,
   pedido de la administradora): la unidad y la persona que solicita, motivo y
   finalidad, urgencia, proveedor, cada ítem (nombre, marca/modelo, cantidad,
   precio, finalidad), descuento, IVA e IGTF, condición de pago y nota. Después
   de aprobada se vuelve al alcance de siempre (ítems, precios, proveedor…). */
function EditarOcModal({ orden, proveedores = [], proveedorMap, productos = [], actorEmail, onClose, onSaved }: {
  orden: Orden; proveedores?: Proveedor[]; proveedorMap?: Map<string, Proveedor>; productos?: Producto[]; actorEmail: string; onClose: () => void; onSaved: () => void;
}) {
  const [items, setItems] = useState<ItemOrden[]>(orden.items.map((i) => ({ ...i })));
  const [cond, setCond] = useState(orden.condiciones_pago ?? '');
  const [notas, setNotas] = useState(orden.notas ?? '');
  const [proveedorId, setProveedorId] = useState<string>(orden.proveedor_id ?? '');
  // Descuento OBTENIDO (negociado), opcional: reduce el total → total = Σ ítems − descuento.
  const [descuentoStr, setDescuentoStr] = useState(orden.descuento_obtenido != null ? String(orden.descuento_obtenido) : '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tasaGuardadaOc = Number(orden.oferta_detalle?.tasa_oc) > 0 ? Number(orden.oferta_detalle?.tasa_oc) : null;
  const [tasaAplicada, setTasaAplicada] = useState<number | null>(tasaGuardadaOc);
  const [tasaConv, setTasaConv] = useState(() => (tasaGuardadaOc ? String(tasaGuardadaOc) : ''));
  const [tasaBase, setTasaBase] = useState(() => (tasaGuardadaOc ? String(tasaGuardadaOc) : ''));
  const [tasaBcv, setTasaBcv] = useState(0);
  useEffect(() => {
    getTasaHoy().then((t) => {
      const v = Number(t.usd) || 0;
      if (v > 0) {
        setTasaBcv(v);
        setTasaConv((p) => p || String(v));
        setTasaBase((p) => p || String(v));
      }
    }).catch(() => { /* sin tasa */ });
  }, []);
  function recalcularPorCambioTasa() {
    const tAnt = Number(tasaBase.replace(',', '.')) || 0;
    const tNueva = Number(tasaConv.replace(',', '.')) || 0;
    if (tAnt <= 0 || tNueva <= 0) { setError('Indica tanto la tasa anterior como la nueva tasa (> 0).'); return; }
    const factor = tAnt / tNueva;
    setItems((prev) => prev.map((it) => {
      const cur = Number(it.precio) || 0;
      return { ...it, precio: Math.round(cur * factor * 10000) / 10000 };
    }));
    const dNum = Number(descuentoStr) || 0;
    if (dNum > 0) {
      const nd = Math.round(dNum * factor * 100) / 100;
      setDescuentoStr(nd > 0 ? String(nd) : '');
    }
    setTasaBase(String(tNueva));
    setTasaAplicada(tNueva);
    toast(`Precios recalculados de tasa ${tAnt.toLocaleString('es-VE')} a ${tNueva.toLocaleString('es-VE')}`, 'success');
  }
  function convertirPreciosPorTasa(dividir: boolean) {
    const r = Number(tasaConv.replace(',', '.')) || 0;
    if (r <= 0) { setError('Indica una tasa válida (Bs/$) para convertir los precios.'); return; }
    setItems((prev) => prev.map((it) => {
      const cur = Number(it.precio) || 0;
      return { ...it, precio: Math.round((dividir ? cur / r : cur * r) * 10000) / 10000 };
    }));
    const dNum = Number(descuentoStr) || 0;
    if (dNum > 0) {
      const nd = Math.round((dividir ? dNum / r : dNum * r) * 100) / 100;
      setDescuentoStr(nd > 0 ? String(nd) : '');
    }
    setTasaBase(String(r));
    setTasaAplicada(r);
    toast(`Precios ${dividir ? 'divididos entre' : 'multiplicados por'} la tasa ${r.toLocaleString('es-VE')}`, 'info');
  }
  function fijarSoloTasa() {
    const tNueva = Number(tasaConv.replace(',', '.')) || 0;
    if (tNueva <= 0) { setError('Indica una nueva tasa válida (> 0).'); return; }
    setTasaBase(String(tNueva));
    setTasaAplicada(tNueva);
    toast(`Tasa ${tNueva.toLocaleString('es-VE')} fijada sin alterar precios · presiona Guardar cambios`, 'info');
  }

  // Retención editable en «Confirmada pagar» (oc_aprobada)
  const esConfirmadaPagar = orden.estado === 'oc_aprobada';
  const [retTocado, setRetTocado] = useState(false);
  const [retMomento, setRetMomento] = useState<RetencionMomento | null>(
    orden.retencion_momento === 'antes' || orden.retencion_momento === 'despues' ? orden.retencion_momento : null,
  );
  const [retMarc, setRetMarc] = useState<Partial<Record<TipoRetencion, { modo: 'pct' | 'monto'; valor: string; moneda_pago: MonedaImpuesto }>>>(() => {
    const prev: Partial<Record<TipoRetencion, { modo: 'pct' | 'monto'; valor: string; moneda_pago: MonedaImpuesto }>> = {};
    for (const r of retencionesDe(orden)) {
      prev[r.tipo] = {
        modo: r.modo,
        valor: String(r.valor ?? ''),
        moneda_pago: r.moneda_pago === 'Bs' ? 'Bs' : 'USD',
      };
    }
    return prev;
  });

  // ── Todo editable mientras está por aprobar ──
  const puedeTodo = orden.estado === 'oc_creada';
  const puedeImpuestos = ['oc_creada', 'confirmada_metodo', 'oc_aprobada', 'cuenta_abierta'].includes(orden.estado);
  const [creditoDetalle, setCreditoDetalle] = useState<CreditoDetalle | null>(orden.oferta_detalle?.credito ?? null);
  const [unidadSol, setUnidadSol] = useState(orden.solicitante ?? '');
  const personaGuardada = (esServicioOrden(orden) ? orden.solicitante_persona : orden.ci_solicitante) ?? '';
  const [personaSol, setPersonaSol] = useState(personaGuardada);
  const [motivo, setMotivo] = useState(orden.motivo ?? '');
  const [finalidad, setFinalidad] = useState(orden.finalidad ?? '');
  const [urgente, setUrgente] = useState(!!orden.urgente);
  const [ivaStr, setIvaStr] = useState((Number(orden.iva) || 0) > 0 ? String(orden.iva) : '');
  const [igtfStr, setIgtfStr] = useState((Number(orden.igtf) || 0) > 0 ? String(orden.igtf) : '');
  // Precios con el IVA adentro y ajuste declarado frente a la factura (impuestosOc.ts).
  const [ivaIncluido, setIvaIncluido] = useState(!!orden.iva_incluido);
  const [ajusteStr, setAjusteStr] = useState(orden.ajuste != null && Number(orden.ajuste) !== 0 ? String(orden.ajuste) : '');
  const [ajusteMotivo, setAjusteMotivo] = useState(orden.ajuste_motivo ?? '');
  // Unidad solicitante: catálogo + alta al vuelo (igual que al cargar la OP).
  const [unidadesSol, setUnidadesSol] = useState<string[]>([]);
  const [nuevaUnidad, setNuevaUnidad] = useState('');
  const [addingUnidad, setAddingUnidad] = useState(false);
  useEffect(() => {
    if (!puedeTodo) return;
    listCatalogoPedido('unidad_solicitante', true)
      .then((rows) => setUnidadesSol(rows.map((r) => r.nombre)))
      .catch(() => setUnidadesSol([]));
  }, [puedeTodo]);
  async function handleAddUnidad() {
    const n = nuevaUnidad.trim();
    if (!n) { toast('Escribí el nombre de la unidad', 'error'); return; }
    const existente = unidadesSol.find((u) => u.toLowerCase() === n.toLowerCase());
    if (existente) { setUnidadSol(existente); setNuevaUnidad(''); toast(`La unidad "${existente}" ya existe — se seleccionó`, 'warning'); return; }
    setAddingUnidad(true);
    try {
      await crearCatalogoPedido('unidad_solicitante', n, actorEmail);
      setUnidadesSol((prev) => [...prev, n].sort((a, b) => a.localeCompare(b, 'es')));
      setUnidadSol(n); setNuevaUnidad('');
      toast(`Unidad "${n}" agregada al catálogo`, 'success');
    } catch (e) { toast(textoDeError(e, 'No se pudo agregar la unidad'), 'error'); }
    finally { setAddingUnidad(false); }
  }

  // Selector de proveedor: activos + el actual (aunque esté inactivo), sin duplicar.
  const proveedorActual = orden.proveedor_id ? proveedorMap?.get(orden.proveedor_id) ?? null : null;
  const proveedoresSel = useMemo(() => {
    const out = [...proveedores];
    if (proveedorActual && !out.some((p) => p.id === proveedorActual.id)) out.unshift(proveedorActual);
    return out;
  }, [proveedores, proveedorActual]);
  const proveedorCambiado = proveedorId !== (orden.proveedor_id ?? '');

  // SKUs que ya están en la OC (no se ofrecen de nuevo al agregar).
  const skusEnOc = useMemo(() => new Set(items.map((i) => i.sku)), [items]);

  const subtotal = items.reduce((a, i) => a + (Number(i.cantidad) || 0) * (Number(i.precio) || 0), 0);
  const descuentoObt = Math.max(0, Math.round((Number(descuentoStr) || 0) * 100) / 100);

  // Renglones exentos de IVA (Art. 18 Ley del IVA)
  const montoExento = items.reduce((a, i) => a + (i.exento ? (Number(i.cantidad) || 0) * (Number(i.precio) || 0) : 0), 0);
  const subtotalGravado = Math.max(0, subtotal - montoExento);
  const descGravado = montoExento > 0 && subtotal > 0
    ? Math.round(descuentoObt * (subtotalGravado / subtotal) * 100) / 100
    : descuentoObt;
  const baseGravadaNeta = Math.max(0, subtotalGravado - descGravado);

  // Mismo cálculo que actualizarOc(): por aprobar, el IVA/IGTF son los de la pantalla;
  // después de aprobada se conservan los de la OC.
  const r2m = (s: string) => Math.max(0, Math.round((Number(s) || 0) * 100) / 100);
  const ivaOc = puedeImpuestos ? r2m(ivaStr) : Math.max(0, Number(orden.iva) || 0);
  const igtfOc = puedeImpuestos ? r2m(igtfStr) : Math.max(0, Number(orden.igtf) || 0);
  const facturaNeta = Math.max(0, subtotal - descuentoObt);
  const ivaAdentro = puedeImpuestos ? (ivaIncluido && ivaOc > 0) : !!orden.iva_incluido;
  const ajusteOc = puedeImpuestos ? Math.round((Number(ajusteStr) || 0) * 100) / 100 : Math.round((Number(orden.ajuste) || 0) * 100) / 100;
  const total = totalDesdePartes({ subtotal: facturaNeta, iva: ivaOc, igtf: igtfOc, iva_incluido: ivaAdentro, ajuste: ajusteOc });
  const basesRetencion: BasesRetencionOc = useMemo(() => ({
    baseImponible: baseGravadaNeta,
    baseIslr: baseIslrDeServicios({ tipo: orden.clase === 'servicio' ? 'servicio' : orden.tipo, items }, Math.max(0, facturaNeta - (ivaAdentro ? ivaOc : 0))),
    iva: ivaOc,
    total,
  }), [baseGravadaNeta, ivaOc, total, orden.clase, orden.tipo, items, facturaNeta, ivaAdentro]);
  const retencionesEdit = useMemo(() => armarRetenciones(
    Object.fromEntries(Object.entries(retMarc).map(([k, v]) => [k, { modo: v!.modo, valor: Number(String(v!.valor).replace(',', '.')) || 0, moneda_pago: v!.moneda_pago }])),
    basesRetencion,
  ), [retMarc, basesRetencion]);
  const totalRetEdit = totalRetenciones(retencionesEdit);
  // Ayuda: IVA sobre la base gravada neta; IGTF sobre la factura neta.
  const pctDe = (monto: number, incluido = false) => porcentajeDesdeIva(baseGravadaNeta, monto, incluido);
  const pctIgtfDe = (monto: number) => (facturaNeta > 0 && monto > 0 ? Math.round((monto / facturaNeta) * 10000) / 100 : 0);
  const aplicarPct = (pct: number, set: (s: string) => void, incluido = false) => { const m = ivaDesdePorcentaje(baseGravadaNeta, pct, incluido); set(m > 0 ? String(m) : ''); };
  const aplicarIgtfPct = (pct: number) => { const m = Math.round(facturaNeta * pct) / 100; setIgtfStr(m > 0 ? String(m) : ''); };
  const upd = (idx: number, patch: Partial<ItemOrden>) =>
    setItems((prev) => prev.map((it, k) => (k === idx ? { ...it, ...patch } : it)));
  const quitarItem = (idx: number) => setItems((prev) => prev.filter((_, k) => k !== idx));
  function agregarProducto(p: Producto) {
    setItems((prev) => prev.some((i) => i.sku === p.sku)
      ? prev
      : [...prev, { sku: p.sku, nombre: p.nombre, cantidad: 1, precio: Number(p.precio) || 0, productoId: p.id, unidad: p.unidad, comprar: true }]);
  }

  async function guardar() {
    setError(null); setSaving(true);
    const baseFecha = orden.oc_aprobada_en ?? orden.oc_creada_en ?? orden.created_at ?? new Date().toISOString();
    const crNorm = cond === 'credito' ? normalizarCreditoDetalle(creditoDetalle, baseFecha) : null;
    const baseOfertaDetalle = cond === 'credito'
      ? { ...(orden.oferta_detalle ?? {}), credito: crNorm }
      : (() => {
          if (!orden.oferta_detalle) return null;
          const { credito: _c, ...rest } = orden.oferta_detalle;
          void _c;
          return Object.keys(rest).length ? rest : null;
        })();
    const nuevoOfertaDetalle = tasaAplicada && tasaAplicada > 0
      ? { ...(baseOfertaDetalle ?? {}), tasa_oc: tasaAplicada }
      : baseOfertaDetalle;
    try {
      const guardada = await actualizarOc(orden, {
        items, condiciones_pago: cond || null, notas, proveedorId: proveedorId || null, descuentoObtenido: descuentoObt,
        iva: ivaOc, igtf: igtfOc,
        iva_incluido: ivaAdentro, ajuste: ajusteOc, ajuste_motivo: ajusteOc ? ajusteMotivo : null,
        oferta_detalle: nuevoOfertaDetalle,
        ...(esConfirmadaPagar && (retTocado || (!!retMomento && retencionesEdit.length > 0)) ? {
          retencionMomento: retMomento,
          retenciones: retMomento && retencionesEdit.length ? retencionesEdit : null,
        } : {}),
        ...(puedeTodo ? {
          ...(unidadSol !== (orden.solicitante ?? '') ? { solicitante: unidadSol } : {}),
          ...(personaSol !== personaGuardada ? { personaSolicitante: personaSol } : {}),
          motivo, finalidad, urgente,
        } : {}),
      }, actorEmail);
      if (guardada === orden) {
        // No había nada que guardar (mismos ítems, precios, proveedor, condición, nota):
        // no se toca la OC ni su estado, y tampoco se sincronizan nombres.
        toast('Sin cambios que guardar', 'info');
        onSaved();
        return;
      }
      // Sincroniza con inventario los nombres que cambiaron respecto al original.
      const orig = new Map(orden.items.map((i) => [i.sku, i.nombre]));
      // Los renglones con NOMBRE GENERAL (revisión de almacén) no son productos del inventario: no se sincronizan.
      const cambios = items
        .filter((i) => !i.general && (i.nombre ?? '').trim() && i.nombre !== orig.get(i.sku))
        .map((i) => ({ productoId: i.productoId, sku: i.sku, nombre: i.nombre }));
      if (cambios.length) await sincronizarNombreProductos(cambios).catch(() => { /* no bloquear el guardado */ });
      toast(`OC actualizada${cambios.length ? ` · ${cambios.length} nombre(s) sincronizado(s) con inventario` : ''}`, 'success');
      onSaved();
    } catch (e) { setError(textoDeError(e, 'No se pudo guardar')); }
    finally { setSaving(false); }
  }

  return (
    <Modal title={`Editar OC ${orden.oc_codigo ?? orden.codigo}`} size="lg" onClose={onClose} footer={
      <><button className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancelar</button>
      <button className="btn btn-primary" onClick={() => void guardar()} disabled={saving}>{saving ? 'Guardando…' : 'Guardar cambios'}</button></>
    }>
      {error && <div className="card" style={{ borderColor: 'var(--danger)', marginBottom: '.75rem' }}><strong>Error:</strong> {error}</div>}
      <p className="hint muted" style={{ marginTop: 0, fontSize: '.84rem' }}>
        {orden.estado === 'oc_aprobada'
          ? <>Ajustá <strong>precios y cantidades</strong>: el nuevo total se <strong>sincroniza con Tesorería</strong> y la OC <strong>sigue en «Confirmada pagar»</strong> (queda en la trazabilidad). Si cambiás el <strong>proveedor</strong>, la OC vuelve a aprobación del Gerente General.</>
          : puedeTodo
            ? <>La OC todavía <strong>no la aprobó el Gerente General</strong>: acá se corrige <strong>todo</strong> —unidad y persona que solicita, motivo, finalidad, urgencia, proveedor, cada producto (nombre, marca/modelo, cantidad, precio, finalidad), descuento, <strong>IVA e IGTF</strong>, condición de pago y nota—. El total se recalcula solo y la OC sigue esperando su aprobación.</>
            : <>Ajustá el proveedor, cantidades, precios y la condición de pago. El total se recalcula solo. Si cambiás <strong>ítems, precios, proveedor, condición o descuento</strong>, la OC vuelve a aprobación del Gerente General; corregir la <strong>nota</strong> o un <strong>nombre</strong> no la reabre.</>}
      </p>
      {puedeTodo && (
        <div className="card" style={{ padding: '.6rem .8rem', marginBottom: '.6rem' }}>
          <div style={{ fontWeight: 700, fontSize: '.82rem', marginBottom: '.4rem' }}>Solicitud</div>
          <div className="form-grid">
            <div className="form-row">
              <label>Unidad solicitante</label>
              <SearchSelect
                value={unidadSol}
                onChange={setUnidadSol}
                options={unidadesSol.map((u) => ({ value: u, label: u }))}
                placeholder="Departamento / unidad que solicita"
                emptyText="Sin unidades en el catálogo. Agregá una abajo."
              />
              <div style={{ display: 'flex', gap: '.4rem', marginTop: '.4rem' }}>
                <input className="input" style={{ flex: 1 }} placeholder="¿No está? Escribí la unidad nueva…" value={nuevaUnidad}
                  onChange={(e) => setNuevaUnidad(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void handleAddUnidad(); } }} maxLength={60} />
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => void handleAddUnidad()} disabled={addingUnidad}>{addingUnidad ? 'Añadiendo…' : '+ Añadir'}</button>
              </div>
            </div>
            <div className="form-row">
              <label>Persona que solicita</label>
              <input className="input" autoComplete="off" value={personaSol} onChange={(e) => setPersonaSol(e.target.value)} placeholder="Quién pide el material" />
            </div>
          </div>
          <div className="form-grid">
            <div className="form-row"><label>Motivo</label><input className="input" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Por qué se compra" /></div>
            <div className="form-row"><label>Finalidad</label><input className="input" value={finalidad} onChange={(e) => setFinalidad(e.target.value)} placeholder="Para qué se usa" /></div>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: '.5rem', cursor: 'pointer', fontWeight: 700, color: urgente ? 'var(--danger)' : undefined }}>
            <input type="checkbox" checked={urgente} onChange={(e) => setUrgente(e.target.checked)} /> 🚨 ORDEN: URGENTE
          </label>
        </div>
      )}
      {proveedoresSel.length > 0 && (
        <div className="form-row" style={{ marginBottom: '.6rem' }}>
          <label>Proveedor</label>
          <select className="select" value={proveedorId} onChange={(e) => setProveedorId(e.target.value)}>
            {!proveedorId && <option value="">— elegí el proveedor —</option>}
            {proveedoresSel.map((p) => <option key={p.id} value={p.id}>{p.razon_social}{p.rif ? ` · ${p.rif}` : ''}</option>)}
          </select>
          {proveedorCambiado && (
            <small className="hint muted" style={{ color: 'var(--brand, #ff8a00)' }}>
              ⚠️ Cambiás el proveedor: la OC vuelve a aprobación del Gerente General.
            </small>
          )}
        </div>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: '.45rem', flexWrap: 'wrap', marginBottom: '.55rem', padding: '.45rem .65rem', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--bg-2)' }}>
        <span className="muted" style={{ fontSize: '.78rem', fontWeight: 600 }}>Tasa anterior:</span>
        <input className="input mono" type="number" min={0} step="any" style={{ width: 95, padding: '.2rem .4rem', height: 'auto' }}
          value={tasaBase} onChange={(e) => setTasaBase(e.target.value)} placeholder="937,35" disabled={saving} title="Tasa BCV con la que se calcularon los precios actuales" />
        <span className="muted" style={{ fontSize: '.78rem', fontWeight: 600 }}>→ Nueva tasa:</span>
        <input className="input mono" type="number" min={0} step="any" style={{ width: 95, padding: '.2rem .4rem', height: 'auto' }}
          value={tasaConv} onChange={(e) => setTasaConv(e.target.value)} placeholder="1100" disabled={saving} title="Nueva tasa a aplicar" />
        <button type="button" className="btn btn-sm btn-primary" onClick={recalcularPorCambioTasa} disabled={saving} title="Recalcula los precios en $ manteniendo el monto en Bs (precio × tasa anterior ÷ nueva tasa)">✓ Aplicar tasa</button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={fijarSoloTasa} disabled={saving} title="Guarda esta tasa en la OC sin alterar los precios unitarios actuales">📌 Solo fijar tasa</button>
        {tasaBcv > 0 && Number(tasaConv) !== tasaBcv && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setTasaConv(String(tasaBcv))} disabled={saving}>↻ Hoy ({tasaBcv.toLocaleString('es-VE')})</button>
        )}
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => convertirPreciosPorTasa(true)} disabled={saving} title="Divide los precios actuales entre la nueva tasa">Bs → $</button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => convertirPreciosPorTasa(false)} disabled={saving} title="Multiplica los precios actuales por la nueva tasa">$ → Bs</button>
      </div>
      <div className="table-wrap">
        <table className="table" style={{ fontSize: '.85rem' }}>
          <thead><tr><th>{orden.clase === 'servicio' ? 'Servicio' : 'Producto'}</th><th style={{ textAlign: 'center', width: 60 }} title={orden.clase === 'servicio' ? 'Servicio exento de IVA (Art. 17 Ley del IVA)' : 'Producto exento de IVA (Art. 18 Ley del IVA)'}>Exento</th><th style={{ textAlign: 'right', width: 110 }}>Cantidad</th><th style={{ textAlign: 'right', width: 130 }}>Precio unit.</th><th style={{ textAlign: 'right', width: 130 }}>Subtotal</th><th style={{ width: 40 }}></th></tr></thead>
          <tbody>
            {items.map((it, idx) => (
              <tr key={`${it.sku ?? idx}|${it.marca ?? ''}|${it.modelo ?? ''}`}>
                <td>
                  <input className="input" value={it.nombre} onChange={(e) => upd(idx, { nombre: e.target.value.toUpperCase() })}
                    title="Editar nombre (se sincroniza con el inventario al guardar)" />
                  <span className="muted mono" style={{ fontSize: '.72rem' }}>{skuOGuion(it)}{it.unidad ? ` · ${it.unidad}` : ''}</span>
                  {puedeTodo && (
                    <div style={{ display: 'flex', gap: '.3rem', marginTop: '.25rem' }}>
                      <input className="input" style={{ flex: 1, fontSize: '.78rem' }} value={it.marca ?? ''} placeholder="Marca" title="Marca ofertada para este renglón"
                        onChange={(e) => upd(idx, { marca: e.target.value.toUpperCase() || null })} />
                      <input className="input" style={{ flex: 1, fontSize: '.78rem' }} value={it.modelo ?? ''} placeholder="Modelo" title="Modelo ofertado"
                        onChange={(e) => upd(idx, { modelo: e.target.value.toUpperCase() || null })} />
                      <input className="input" style={{ flex: 1.4, fontSize: '.78rem' }} value={it.finalidad ?? ''} placeholder="Finalidad del producto" title="Para qué se compra este producto"
                        onChange={(e) => upd(idx, { finalidad: e.target.value })} />
                    </div>
                  )}
                </td>
                <td style={{ textAlign: 'center' }}>
                  <input
                    type="checkbox"
                    checked={!!it.exento}
                    onChange={(e) => upd(idx, { exento: e.target.checked })}
                    title="Marcar como exento de IVA (Art. 18 Ley del IVA)"
                  />
                </td>
                <td>
                  <input className="input mono" type="number" min={0} step="any" value={it.cantidad} onChange={(e) => upd(idx, { cantidad: Number(e.target.value) || 0 })} style={{ textAlign: 'right' }} />
                  {usaUnidadCompra(it) && <span className="muted mono" style={{ fontSize: '.72rem' }}>{textoCantidadCompra(it, Number(it.cantidad) || 0)}</span>}
                </td>
                <td><input className="input mono" type="number" min={0} step="any" value={it.precio} onChange={(e) => upd(idx, { precio: Number(e.target.value) || 0 })} style={{ textAlign: 'right' }} /></td>
                <td className="mono" style={{ textAlign: 'right' }}>{money((Number(it.cantidad) || 0) * (Number(it.precio) || 0))}</td>
                <td style={{ textAlign: 'center' }}>{items.length > 1 && <button type="button" className="btn btn-sm btn-ghost" title="Quitar producto" onClick={() => quitarItem(idx)}>✕</button>}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            {(descuentoObt > 0 || ivaOc > 0 || igtfOc > 0 || ajusteOc !== 0 || montoExento > 0) && (
              <>
                <tr><td colSpan={4} style={{ textAlign: 'right' }}>Subtotal{ivaAdentro ? ' (precios con IVA)' : ''}</td><td className="mono" style={{ textAlign: 'right' }}>{money(subtotal)}</td><td></td></tr>
                {montoExento > 0 && <tr><td colSpan={4} style={{ textAlign: 'right', color: 'var(--text-muted)' }}>Monto exento (0% IVA)</td><td className="mono" style={{ textAlign: 'right' }}>{money(montoExento)}</td><td></td></tr>}
                {descuentoObt > 0 && <tr><td colSpan={4} style={{ textAlign: 'right', color: 'var(--success)' }}>Descuento obtenido</td><td className="mono" style={{ textAlign: 'right', color: 'var(--success)' }}>− {money(descuentoObt)}</td><td></td></tr>}
                {ivaOc > 0 && (ivaAdentro
                  ? <tr className="muted"><td colSpan={4} style={{ textAlign: 'right' }}>{etiquetaIva(true)}{puedeTodo && pctDe(ivaOc, true) > 0 ? ` (${num(pctDe(ivaOc, true))} %)` : ''} · ya sumado</td><td className="mono" style={{ textAlign: 'right' }}>{money(ivaOc)}</td><td></td></tr>
                  : <tr><td colSpan={4} style={{ textAlign: 'right' }}>IVA{puedeTodo && pctDe(ivaOc) > 0 ? ` (${num(pctDe(ivaOc))} %)` : ''}</td><td className="mono" style={{ textAlign: 'right' }}>+ {money(ivaOc)}</td><td></td></tr>)}
                {igtfOc > 0 && <tr><td colSpan={4} style={{ textAlign: 'right' }}>IGTF{puedeTodo && pctIgtfDe(igtfOc) > 0 ? ` (${num(pctIgtfDe(igtfOc))} %)` : ''}</td><td className="mono" style={{ textAlign: 'right' }}>+ {money(igtfOc)}</td><td></td></tr>}
                {ajusteOc !== 0 && <tr><td colSpan={4} style={{ textAlign: 'right' }}>{etiquetaAjuste(puedeTodo ? ajusteMotivo : orden.ajuste_motivo)}</td><td className="mono" style={{ textAlign: 'right' }}>{ajusteOc > 0 ? '+' : '−'} {money(Math.abs(ajusteOc))}</td><td></td></tr>}
              </>
            )}
            <tr style={{ fontWeight: 700 }}><td colSpan={4} style={{ textAlign: 'right' }}>Total</td><td className="mono" style={{ textAlign: 'right' }}>{money(total)}</td><td></td></tr>
          </tfoot>
        </table>
      </div>
      <div className="form-row" style={{ marginTop: '.5rem' }}>
        <label>Descuento obtenido (opcional)</label>
        <input className="input mono" type="number" min={0} step="any" value={descuentoStr}
          onChange={(e) => setDescuentoStr(e.target.value)} placeholder="0,00" style={{ maxWidth: 200 }} />
        <small className="hint muted">Descuento negociado que se le resta al total (la factura a pagar). Se sincroniza con Tesorería y se ve en el PDF y la trazabilidad.</small>
      </div>
      {puedeImpuestos && (
        <div className="form-grid" style={{ marginTop: '.4rem' }}>
          <div className="form-row">
            <label>IVA (monto)</label>
            <div style={{ display: 'flex', gap: '.4rem', alignItems: 'center' }}>
              <input className="input mono" type="number" min={0} step="any" value={ivaStr} onChange={(e) => setIvaStr(e.target.value)} placeholder="0,00" style={{ maxWidth: 160 }} />
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => aplicarPct(16, setIvaStr, ivaIncluido)} title={ivaIncluido ? 'Calcular el 16 % sobre la base gravada sin IVA' : 'Calcular el 16 % sobre la base gravada neta'}>16 %</button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => { setIvaStr(''); setIvaIncluido(false); }} title="Sin IVA">Quitar</button>
            </div>
            <small className="hint muted">{ivaIncluido ? 'Los precios ya lo traen: se guarda para la retención y NO se suma al total.' : <>Se calcula sobre la base gravada neta ({money(baseGravadaNeta)}){montoExento > 0 ? ` [excluye ${money(montoExento)} exento]` : ''} y se suma al total. Dejalo vacío si la OC no lleva IVA.</>}</small>
            <label style={{ display: 'flex', alignItems: 'center', gap: '.5rem', cursor: 'pointer', marginTop: '.35rem', fontSize: '.85rem' }}>
              <input type="checkbox" checked={ivaIncluido} onChange={(e) => setIvaIncluido(e.target.checked)} />
              <span>Los precios ya traen el IVA (factura de punto de venta)</span>
            </label>
          </div>
          <div className="form-row">
            <label>IGTF (monto)</label>
            <div style={{ display: 'flex', gap: '.4rem', alignItems: 'center' }}>
              <input className="input mono" type="number" min={0} step="any" value={igtfStr} onChange={(e) => setIgtfStr(e.target.value)} placeholder="0,00" style={{ maxWidth: 160 }} />
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => aplicarIgtfPct(3)} title="Calcular el 3 % sobre la factura neta">3 %</button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setIgtfStr('')} title="Sin IGTF">Quitar</button>
            </div>
            <small className="hint muted">Típico en pagos en divisas. Se suma al total a pagar.</small>
          </div>
          <div className="form-row" style={{ gridColumn: '1 / -1' }}>
            <label>Ajuste frente a la factura (opcional, ± con signo)</label>
            <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <input className="input mono" type="number" step="any" value={ajusteStr} onChange={(e) => setAjusteStr(e.target.value)} placeholder="0,00" style={{ maxWidth: 160 }} />
              <input className="input" type="text" maxLength={120} value={ajusteMotivo} onChange={(e) => setAjusteMotivo(e.target.value)} placeholder="Motivo (p. ej. redondeo de precios unitarios de la factura N.º …)" style={{ flex: 1, minWidth: 220 }} />
            </div>
            <small className="hint muted">Lo que la factura trae de más o de menos frente a los renglones y ningún concepto explica. Se ve en el pie de la OC con su motivo.</small>
          </div>
        </div>
      )}
      {/* Agregar a la OC un producto del inventario o uno nuevo (nace en el inventario). */}
      <AgregarProductoCompra
        skusPresentes={skusEnOc}
        productos={productos}
        actorEmail={actorEmail}
        onAgregar={agregarProducto}
        hint="El precio viene del inventario (un producto nuevo entra en 0): ajustalo en la tabla. Agregar/quitar productos deja la OC en aprobación del Gerente General."
      />
      <div className="form-row" style={{ marginTop: '.6rem' }}>
        <label>Condición de pago</label>
        <select className="select" value={cond} onChange={(e) => setCond(e.target.value)}>
          <option value="">— sin especificar —</option>
          {CONDICIONES_PAGO.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
      </div>
      {cond === 'credito' && (
        <CamposCreditoForm
          value={creditoDetalle}
          onChange={setCreditoDetalle}
          fechaBaseIso={orden.oc_aprobada_en ?? orden.oc_creada_en ?? orden.created_at}
        />
      )}
      {esConfirmadaPagar && (
        <div className="card" style={{ marginTop: '.6rem', padding: '.65rem .8rem' }}>
          <div className="muted" style={{ fontSize: '.78rem', marginBottom: '.4rem' }}>RETENCIÓN · ¿lleva retención? (opcional)</div>
          <div style={{ display: 'grid', gap: '.35rem' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '.5rem', cursor: 'pointer', fontSize: '.86rem' }}>
              <input type="radio" name="edit-oc-ret-momento" checked={retMomento === 'antes'}
                onChange={() => { setRetTocado(true); setRetMomento('antes'); }} disabled={saving} />
              <span><span style={{ color: 'var(--danger)' }}>▼</span> <strong>Retener ANTES de pagar</strong> → va primero a <strong>Retenciones</strong>. Tesorería paga el total menos la retención.</span>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '.5rem', cursor: 'pointer', fontSize: '.86rem' }}>
              <input type="radio" name="edit-oc-ret-momento" checked={retMomento === 'despues'}
                onChange={() => { setRetTocado(true); setRetMomento('despues'); }} disabled={saving} />
              <span><span style={{ color: 'var(--danger)' }}>▲</span> <strong>Retener DESPUÉS de pagar</strong> → Tesorería paga completo y luego pasa a <strong>Retenciones</strong>.</span>
            </label>
            {retMomento && (
              <button type="button" className="btn btn-ghost btn-sm" style={{ justifySelf: 'start' }}
                onClick={() => { setRetTocado(true); setRetMomento(null); setRetMarc({}); }} disabled={saving}>✕ Sin retención</button>
            )}
          </div>
          {retMomento && (
            <div style={{ marginTop: '.5rem', borderTop: '1px dashed var(--border)', paddingTop: '.5rem' }}>
              <div style={{ fontWeight: 700, fontSize: '.84rem', marginBottom: '.35rem' }}>¿Qué retienen?</div>
              <div style={{ display: 'grid', gap: '.45rem' }}>
                {TIPOS_RETENCION.filter((tipo) => tipo !== 'ISLR' || (basesRetencion.baseIslr ?? 0) > 0).map((tipo) => {
                  const m = retMarc[tipo];
                  const calc = retencionesEdit.find((r) => r.tipo === tipo);
                  const monedaOrd = orden.moneda === 'Bs' ? 'Bs' : 'USD';
                  return (
                    <div key={tipo} style={{ display: 'flex', alignItems: 'center', gap: '.5rem', flexWrap: 'wrap' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '.4rem', cursor: 'pointer', minWidth: 90 }}>
                        <input type="checkbox" checked={!!m} onChange={(e) => {
                          setRetTocado(true);
                          setRetMarc((x) => {
                            const n = { ...x };
                            if (e.target.checked) n[tipo] = { modo: 'pct', valor: String(PCT_SUGERIDO_RETENCION[tipo] ?? ''), moneda_pago: 'USD' };
                            else delete n[tipo];
                            return n;
                          });
                        }} disabled={saving} />
                        <strong>{tipo}</strong>
                      </label>
                      {m && (
                        <>
                          <select className="select" style={{ width: 'auto' }} value={m.modo}
                            onChange={(e) => { setRetTocado(true); setRetMarc((x) => ({ ...x, [tipo]: { ...m, modo: e.target.value as 'pct' | 'monto' } })); }} disabled={saving}>
                            <option value="pct">%</option>
                            <option value="monto">Monto ({monedaOrd === 'Bs' ? 'Bs' : '$'})</option>
                          </select>
                          <input className="input mono" style={{ width: 100 }} inputMode="decimal" value={m.valor}
                            placeholder={m.modo === 'pct' ? String(PCT_SUGERIDO_RETENCION[tipo] ?? '0') : '0,00'}
                            onChange={(e) => { setRetTocado(true); setRetMarc((x) => ({ ...x, [tipo]: { ...m, valor: e.target.value } })); }} disabled={saving} />
                          <span className="mono" style={{ color: 'var(--danger)' }}>− {money(calc?.monto ?? 0, monedaOrd)}</span>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
              {retencionesEdit.length > 0 && (
                <div style={{ marginTop: '.45rem', fontSize: '.84rem', display: 'flex', justifyContent: 'space-between' }}>
                  <span>Retenciones: <strong className="mono" style={{ color: 'var(--danger)' }}>− {money(totalRetEdit, orden.moneda === 'Bs' ? 'Bs' : 'USD')}</strong></span>
                  {retMomento === 'antes' && (
                    <span>Neto a pagar: <strong className="mono" style={{ color: 'var(--success)' }}>{money(Math.max(0, total - totalRetEdit), orden.moneda === 'Bs' ? 'Bs' : 'USD')}</strong></span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
      <div className="form-row" style={{ marginTop: '.6rem' }}><label htmlFor="oc-nota-sp">Nota de la SP</label><textarea id="oc-nota-sp" className="input" rows={3} value={notas} onChange={(e) => setNotas(e.target.value)} /></div>
    </Modal>
  );
}

/* ───────────── Nuevo Servicio (clase='servicio') ───────────── */
interface LineaServicio { id: number; categoria: string; tipo: string; equipoId: string; electro: string; cantidad: string; precio: string; bombonas: string; kg: string; repuestoId: string; repuestoCant: string; detalle: DetalleServicioItem[]; }

/** Recorta el detalle: descripciones vacías fuera, cantidades y precios válidos. */
function limpiarDetalle(items?: DetalleServicioItem[] | null): DetalleServicioItem[] {
  return (items ?? [])
    .map((d) => ({
      descripcion: (d.descripcion ?? '').trim(),
      cantidad: d.cantidad != null && Number(d.cantidad) > 0 ? Number(d.cantidad) : null,
      precio: d.precio != null && Number(d.precio) > 0 ? Number(d.precio) : null,
    }))
    .filter((d) => d.descripcion.length > 0);
}

/** ¿La categoría es de recarga (gas / oxígeno / extintores)? → pide bombonas + KG. */
function esRecargaGas(cat: string): boolean {
  return /gas|ox[ií]geno|extintor|bombona/i.test(cat);
}

/** ¿La categoría es de recarga de AGUA? (botellones, garrafones o cisterna) → cantidad × litros. */
function esRecargaAgua(cat: string): boolean {
  return /\bagua\b|botell[oó]n|garraf|cisterna/i.test(cat);
}

/** Recarga en general (gas O agua): ambas piden cantidad + medida (KG o litros). */
function esRecarga(cat: string): boolean {
  return esRecargaGas(cat) || esRecargaAgua(cat);
}

/** ¿El equipo es una MOTO/motocicleta? (evita falsos positivos como motoniveladora/motobomba). */
function esMoto(e: MaquinariaEquipo): boolean {
  return /\bmotos?\b|motocicleta/i.test(`${e.tipo ?? ''} ${e.equipo ?? ''}`);
}

/** Un equipo es VEHÍCULO si su tipo es carro, camión, camioneta o vehículo (y NO una moto); el resto es maquinaria. */
function esVehiculo(e: MaquinariaEquipo): boolean {
  return /carro|cami[oó]n|camioneta|veh[ií]culo|auto/i.test(e.tipo ?? '') && !esMoto(e);
}

/**
 * Para una categoría de servicio de mantenimiento, qué lista de equipos aplica:
 *  - 'motos'      → Control de Motos (motos / motocicletas)
 *  - 'vehiculos'  → Control de Vehículos (carro / camión / camioneta…)
 *  - 'maquinaria' → Control de Maquinaria (todo lo demás: grúas, plantas, montacargas…)
 *  - null         → no es mantenimiento de equipo (no pide equipo)
 */
function tipoMantenimiento(cat: string): 'maquinaria' | 'vehiculos' | 'motos' | null {
  if (/\bmotos?\b|motocicleta/i.test(cat)) return 'motos';
  if (/veh[ií]culo/i.test(cat)) return 'vehiculos';
  if (/maquinaria|planta/i.test(cat)) return 'maquinaria';
  return null;
}

/** ¿La categoría se casa con un equipo de Control de Maquinaria/Vehículos? */
function esMantenimientoEquipo(cat: string): boolean {
  return tipoMantenimiento(cat) !== null;
}

/** ¿La categoría es mantenimiento de electrodomésticos? → elige un artículo de la lista. */
function esMantenimientoElectrodomestico(cat: string): boolean {
  return /electrodom/i.test(cat);
}

/** Lista base de electrodomésticos (con íconos). El usuario puede escribir uno nuevo (allowCreate). */
const ELECTRODOMESTICOS: { value: string; label: string }[] = [
  { value: 'COCINA', label: '🍳 Cocina' },
  { value: 'NEVERA', label: '🧊 Nevera' },
  { value: 'CONGELADOR', label: '🧊 Congelador' },
  { value: 'LAVADORA', label: '🧺 Lavadora' },
  { value: 'SECADORA', label: '🌀 Secadora' },
  { value: 'MICROONDAS', label: '📡 Microondas' },
  { value: 'AIRE ACONDICIONADO', label: '❄️ Aire acondicionado' },
  { value: 'VENTILADOR', label: '💨 Ventilador' },
  { value: 'TELEVISOR', label: '📺 Televisor' },
  { value: 'LICUADORA', label: '🥤 Licuadora' },
  { value: 'CAFETERA', label: '☕ Cafetera' },
  { value: 'FREIDORA', label: '🍟 Freidora' },
  { value: 'CALENTADOR / TERMO', label: '🚿 Calentador / termo' },
  { value: 'CAMPANA EXTRACTORA', label: '🌫️ Campana extractora' },
  { value: 'LAVAPLATOS', label: '🍽️ Lavaplatos' },
  { value: 'PLANCHA', label: '👕 Plancha' },
  { value: 'OTRO', label: '• Otro electrodoméstico' },
];

/** Filtra los equipos según el tipo de mantenimiento de la categoría (por el tipo del equipo). */
function equiposDeTipo(equipos: MaquinariaEquipo[], tipo: 'maquinaria' | 'vehiculos' | 'motos' | null): MaquinariaEquipo[] {
  if (tipo === 'motos') return equipos.filter(esMoto);
  if (tipo === 'vehiculos') return equipos.filter(esVehiculo);
  if (tipo === 'maquinaria') return equipos.filter((e) => !esVehiculo(e) && !esMoto(e));
  return equipos;
}

/** Tipos de servicio de mantenimiento sugeridos (lista base con íconos). El usuario
 *  igual puede escribir uno nuevo (allowCreate) y queda guardado en el catálogo. */
const TIPOS_SERVICIO_MANT: { value: string; label: string }[] = [
  { value: 'CAMBIO DE ACEITE', label: '🛢️ Cambio de aceite' },
  { value: 'CAMBIO DE FILTRO', label: '🧯 Cambio de filtro' },
  { value: 'CAMBIO DE CAUCHOS / NEUMÁTICOS', label: '🛞 Cambio de cauchos / neumáticos' },
  { value: 'REPUESTOS', label: '🛠️ Repuestos' },
  { value: 'CAMBIO DE PIEZA', label: '⚙️ Cambio de pieza' },
  { value: 'PINTURA / LATONERÍA', label: '🎨 Pintura / latonería' },
  { value: 'FRENOS', label: '🛑 Frenos' },
  { value: 'BATERÍA', label: '🔋 Batería' },
  { value: 'SISTEMA ELÉCTRICO', label: '💡 Sistema eléctrico' },
  { value: 'SISTEMA HIDRÁULICO', label: '💧 Sistema hidráulico' },
  { value: 'SOLDADURA', label: '🔥 Soldadura' },
  { value: 'ENGRASE / LUBRICACIÓN', label: '🧴 Engrase / lubricación' },
  { value: 'REFRIGERANTE', label: '❄️ Refrigerante' },
  { value: 'SERVICIO / PREVENTIVO', label: '🔧 Servicio / preventivo' },
  { value: 'REPARACIÓN', label: '🛠️ Reparación' },
  { value: 'INSPECCIÓN', label: '🔍 Inspección' },
  { value: 'LECTURA DE HORÓMETRO', label: '⏱️ Lectura de horómetro' },
  { value: 'OTRO', label: '• Otro' },
];

function NuevoServicioModal({ usuario, authEmail, orden, onClose, onCreated }: {
  usuario: Usuario | null; authEmail: string; orden?: Orden | null; onClose: () => void; onCreated: () => void | Promise<void>;
}) {
  const esEdicion = !!orden;
  // Reconstruye las líneas de servicio desde los ítems de una orden (para editar).
  const lineasDeOrden = (o: Orden): LineaServicio[] => {
    const its = Array.isArray(o.items) ? o.items : [];
    const out = its.map((it, i): LineaServicio => {
      const cat = it.servicio_categoria ?? '';
      // tipo: el guardado en servicio_tipo; si no, se infiere del nombre (ítems viejos).
      let tipo = it.servicio_tipo ?? '';
      if (!tipo) {
        if (esMantenimientoEquipo(cat) && it.equipo_nombre) {
          const pref = `${cat} · ${it.equipo_nombre}`.toUpperCase();
          const full = String(it.nombre ?? '').toUpperCase();
          tipo = full.startsWith(pref) ? full.slice(pref.length).replace(/^\s*·\s*/, '') : '';
        } else if (!esMantenimientoEquipo(cat)) {
          tipo = it.nombre ?? '';
        }
      }
      // tipo para electrodomésticos (ítems viejos): el nombre sin el prefijo "CAT · ARTÍCULO".
      if (!it.servicio_tipo && esMantenimientoElectrodomestico(cat) && it.equipo_nombre) {
        const pref = `${cat} · ${it.equipo_nombre}`.toUpperCase();
        const full = String(it.nombre ?? '').toUpperCase();
        tipo = full.startsWith(pref) ? full.slice(pref.length).replace(/^\s*·\s*/, '') : tipo;
      }
      const electro = esMantenimientoElectrodomestico(cat) ? (it.equipo_nombre ?? '') : '';
      return { id: i + 1, categoria: cat, tipo, equipoId: it.equipo_id ?? '', electro, cantidad: String(it.cantidad ?? 1), precio: String(it.precio ?? ''), bombonas: String(it.bombonas ?? ''), kg: String(it.kg_recarga ?? ''), repuestoId: it.repuesto_producto_id ?? '', repuestoCant: it.repuesto_cantidad != null ? String(it.repuesto_cantidad) : '1', detalle: Array.isArray(it.detalle_items) ? it.detalle_items : [] };
    });
    return out.length ? out : [{ id: 1, categoria: '', tipo: '', equipoId: '', electro: '', cantidad: '1', precio: '', bombonas: '', kg: '', repuestoId: '', repuestoCant: '1', detalle: [] }];
  };

  const [codigo, setCodigo] = useState(orden?.codigo ?? 'SV-…');
  const [categorias, setCategorias] = useState<CatalogoPedido[]>([]);
  const [tipos, setTipos] = useState<CatalogoPedido[]>([]);
  const [equipos, setEquipos] = useState<MaquinariaEquipo[]>([]);
  const [unidades, setUnidades] = useState<string[]>([]);
  const [unidadSol, setUnidadSol] = useState(esEdicion ? (orden!.solicitante ?? '') : '');
  const [nuevaUnidad, setNuevaUnidad] = useState('');
  const [solicitantePersona, setSolicitantePersona] = useState(esEdicion ? (orden!.solicitante_persona ?? '') : '');
  const [nota, setNota] = useState(esEdicion ? (orden!.notas ?? '') : '');
  // Moneda del servicio ($ o Bs): los precios estimados se cargan en esta moneda.
  const [moneda, setModeda] = useState<'USD' | 'Bs'>(esEdicion && orden!.moneda === 'Bs' ? 'Bs' : 'USD');
  const monedaSym = moneda === 'USD' ? '$' : 'Bs';
  // Conversión de moneda a la tasa (BCV del día o la que ponga el usuario).
  const [tasaConv, setTasaConv] = useState('');
  const [tasaBcv, setTasaBcv] = useState(0);
  useEffect(() => { getTasaHoy().then((t) => { const v = Number(t.usd) || 0; if (v > 0) { setTasaBcv(v); setTasaConv((p) => p || String(v)); } }).catch(() => { /* sin tasa */ }); }, []);
  const [lineas, setLineas] = useState<LineaServicio[]>(esEdicion ? lineasDeOrden(orden!) : [{ id: 1, categoria: '', tipo: '', equipoId: '', electro: '', cantidad: '1', precio: '', bombonas: '', kg: '', repuestoId: '', repuestoCant: '1', detalle: [] }]);
  const [productosStock, setProductosStock] = useState<ProductoConStock[]>([]);
  useEffect(() => { listProductosConStock().then(setProductosStock).catch(() => setProductosStock([])); }, []);
  const [seq, setSeq] = useState(() => (esEdicion ? lineasDeOrden(orden!).length + 1 : 2));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Pago anticipado (opcional): se registra y genera un crédito por el pendiente = total − anticipo.
  const [anticipoOn, setAnticipoOn] = useState(esEdicion && orden!.anticipo_monto != null);
  const [anticipoMonto, setAnticipoMonto] = useState(esEdicion && orden!.anticipo_monto != null ? String(orden!.anticipo_monto) : '');
  const [anticipoMoneda, setAnticipoMoneda] = useState<'USD' | 'Bs'>((esEdicion && (orden!.anticipo_moneda === 'Bs' || orden!.anticipo_moneda === 'USD')) ? orden!.anticipo_moneda : (esEdicion && orden!.moneda === 'Bs' ? 'Bs' : 'USD'));

  useEffect(() => {
    if (!esEdicion) nextCodigoServicio().then(setCodigo).catch(() => setCodigo('SV-?'));
    listCatalogoPedido('servicio_categoria', true).then(setCategorias).catch(() => { /* sin catálogo */ });
    listCatalogoPedido('servicio_tipo', true).then(setTipos).catch(() => { /* sin catálogo */ });
    listEquipos().then(setEquipos).catch(() => setEquipos([]));
    listCatalogoPedido('unidad_solicitante', true).then((u) => setUnidades(u.map((x) => x.nombre))).catch(() => { /* sin catálogo */ });
  }, [esEdicion]);

  const addLinea = () => { setLineas((ls) => [...ls, { id: seq, categoria: '', tipo: '', equipoId: '', electro: '', cantidad: '1', precio: '', bombonas: '', kg: '', repuestoId: '', repuestoCant: '1', detalle: [] }]); setSeq((s) => s + 1); };
  const setLinea = (id: number, patch: Partial<Omit<LineaServicio, 'id'>>) => setLineas((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  const delLinea = (id: number) => setLineas((ls) => ls.filter((l) => l.id !== id));

  // Precio efectivo de la línea: si el detalle lleva precios, su suma manda; si no, el precio manual.
  const precioLinea = (l: LineaServicio) => { if (esServicioTecnologico(l.tipo, l.categoria)) return 0; const s = sumaDetallePrecios(l.detalle); return s > 0 ? s : (Number(l.precio) || 0); };
  const total = lineas.reduce((a, l) => a + (Number(l.cantidad) || 0) * precioLinea(l), 0);

  // Convierte los precios estimados a la otra moneda ($↔Bs) a la tasa y cambia la moneda.
  function convertirMoneda() {
    const r = Number(tasaConv) || 0;
    if (r <= 0) { setError('Colocá la tasa (Bs por $) para convertir.'); return; }
    // 06-11-2026: las órdenes van siempre en $. Convertir = pasar a $ lo que se escribió en Bs
    // (o una solicitud vieja que estaba en Bs). Ya no se convierte de $ a Bs.
    const toBs = false;
    const conv = (n: number) => Math.round((n / r) * 100) / 100;
    setLineas((ls) => ls.map((l) => {
      // Si el precio viene del detalle, convierto cada pieza; si es precio manual, convierto ese.
      if (sumaDetallePrecios(l.detalle) > 0) {
        return { ...l, detalle: l.detalle.map((d) => (Number(d.precio) > 0 ? { ...d, precio: conv(Number(d.precio)) } : d)) };
      }
      const p = Number(l.precio) || 0;
      return p > 0 ? { ...l, precio: String(conv(p)) } : l;
    }));
    setModeda(toBs ? 'Bs' : 'USD');
    setError(null);
    toast(`Precios convertidos a ${toBs ? 'Bs' : '$'} a la tasa ${r.toLocaleString('es-VE')}`, 'success');
  }

  async function submit(e: FormEvent) {
    e.preventDefault(); setError(null);
    const unidad = (nuevaUnidad.trim() || unidadSol).trim().toUpperCase();
    if (!unidad) { setError('Indicá la unidad solicitante.'); return; }

    const items: ItemOrden[] = [];
    const tiposNuevos: string[] = [];
    for (const l of lineas) {
      const cat = l.categoria.trim();
      if (!cat) continue;
      if (esCategoriaTecnologica(cat) && !esTipoTecnologico(l.tipo)) { setError(ERROR_TIPO_TECNOLOGICO); return; }
      const aguaCat = esRecargaAgua(cat);
      const recargaCat = esRecargaGas(cat) || aguaCat;
      // Recarga (gas / oxígeno / extintores / AGUA): la "cantidad" es el nº de unidades
      // (bombonas o botellones/cisternas); la medida por unidad × unidades da el total
      // (KG para gas, litros para agua).
      const bombonas = recargaCat ? (Number(l.bombonas) || 0) : 0;
      const medidaPorUnidad = recargaCat ? (Number(l.kg) || 0) : 0;
      const kgTotal = Math.round(bombonas * medidaPorUnidad * 100) / 100;
      const cant = recargaCat ? bombonas : (Number(l.cantidad) || 0);
      if (cant <= 0) { setError(recargaCat ? (aguaCat ? 'Indicá la cantidad (botellones o cisternas; 1 si es una cisterna).' : 'Indicá la cantidad de bombonas.') : 'Cada servicio debe tener cantidad mayor que 0.'); return; }
      const precio = precioLinea(l);
      const recarga = recargaCat ? { bombonas, kg_recarga: kgTotal } : {};
      // Sufijo visible (tablero + PDF): gas "· 2 BOMBONA(S) · 86 KG" · agua "· 100 L DE AGUA (5 UND)".
      const recargaSuf = recargaCat
        ? (aguaCat ? ` · ${kgTotal} L DE AGUA${bombonas > 1 ? ` (${bombonas} UND)` : ''}` : ` · ${bombonas} BOMBONA(S) · ${kgTotal} KG`)
        : '';
      if (esMantenimientoEquipo(cat) || esMantenimientoElectrodomestico(cat)) {
        const esElectro = esMantenimientoElectrodomestico(cat);
        let equipoId: string | null = null;
        let equipoNombre: string;
        if (esElectro) {
          equipoNombre = l.electro.trim();
          if (!equipoNombre) { setError(`Elegí el electrodoméstico de "${cat}".`); return; }
        } else {
          const eq = equipos.find((x) => x.id === l.equipoId);
          if (!eq) { setError(`Elegí el equipo de "${cat}".`); return; }
          equipoId = eq.id; equipoNombre = eq.equipo;
        }
        const desc = l.tipo.trim();
        // Repuesto del inventario (opcional): si el repuesto sale del stock, se valida y se descuenta.
        const prod = l.repuestoId ? productosStock.find((p) => p.id === l.repuestoId) ?? null : null;
        const prodCant = prod ? (Number(l.repuestoCant) || 0) : 0;
        if (prod && prodCant <= 0) { setError(`Indicá cuántas unidades de "${prod.nombre}" se toman del inventario.`); return; }
        if (prod && prodCant > prod.stock) { setError(`Solo hay ${prod.stock} ${prod.unidad} de "${prod.nombre}" en el inventario.`); return; }
        // equipo_id mantiene el vínculo con Control de Maquinaria (null en electrodomésticos: no son equipos del módulo).
        items.push({ sku: `SRV-${items.length + 1}`, nombre: `${cat} · ${equipoNombre}${desc ? ` · ${desc}` : ''}${recargaSuf}${prod && prodCant ? ` · ${prodCant} ${prod.nombre} (inventario)` : ''}`.toUpperCase(), cantidad: cant, precio, servicio_categoria: cat, servicio_tipo: desc.toUpperCase() || null, equipo_id: equipoId, equipo_nombre: equipoNombre, ...recarga, comprar: true, repuesto_producto_id: prod?.id ?? null, repuesto_nombre: prod?.nombre ?? null, repuesto_cantidad: prod ? prodCant : null, repuesto_almacen: prod?.almacen ?? null, detalle_items: limpiarDetalle(l.detalle).length ? limpiarDetalle(l.detalle) : null });
        // El tipo de servicio elegido/escrito acá también alimenta el catálogo compartido.
        if (desc && !tipos.some((t) => t.nombre.toLowerCase() === desc.toLowerCase())) tiposNuevos.push(desc.toUpperCase());
      } else {
        const tipo = l.tipo.trim();
        if (!recargaCat && !tipo) { setError(`Indicá el servicio de "${cat}".`); return; }
        const nombre = recargaCat ? `${cat}${tipo ? ` · ${tipo}` : ''}${recargaSuf}`.toUpperCase() : tipo.toUpperCase();
        items.push({ sku: `SRV-${items.length + 1}`, nombre, cantidad: cant, precio, servicio_categoria: cat, servicio_tipo: tipo.toUpperCase() || null, ...recarga, comprar: true, detalle_items: limpiarDetalle(l.detalle).length ? limpiarDetalle(l.detalle) : null });
        if (tipo && !tipos.some((t) => t.nombre.toLowerCase() === tipo.toLowerCase())) tiposNuevos.push(tipo.toUpperCase());
      }
    }
    if (!items.length) { setError('Agregá al menos un servicio con su categoría.'); return; }

    setSaving(true);
    try {
      for (const t of Array.from(new Set(tiposNuevos))) {
        try { await crearCatalogoPedido('servicio_tipo', t, authEmail); } catch { /* duplicado: no bloquea */ }
      }
      try { await ensureUnidadSolicitante(unidad, authEmail); } catch { /* ya existe */ }
      const anticipoNum = anticipoOn ? (Number(anticipoMonto) || 0) : 0;
      if (anticipoOn && anticipoNum > 0 && total <= 0) { setError('Cargá el precio estimado de los servicios antes del anticipo.'); setSaving(false); return; }
      if (esEdicion) {
        const upd = await actualizarOrden(orden!, {
          items,
          notas: nota.trim() || null,
          solicitante: unidad,
          solicitante_persona: solicitantePersona.trim() || null,
          ci_solicitante: orden!.ci_solicitante ?? null,
          moneda: lineas.some((l) => esServicioTecnologico(l.tipo, l.categoria)) ? 'USD' : moneda,
        }, authEmail);
        // Anticipo: registrar/editar si está activo; quitar si se desactivó y existía.
        if (anticipoOn && anticipoNum > 0) {
          await guardarAnticipoOrden({ orden: upd, anticipoMonto: anticipoNum, anticipoMoneda, actor: authEmail });
        } else if (!anticipoOn && upd.anticipo_monto != null) {
          await guardarAnticipoOrden({ orden: upd, anticipoMonto: 0, anticipoMoneda, actor: authEmail });
        }
        toast(`Servicio ${codigo} actualizado`, 'success');
      } else {
        const nueva = await crearOrden({
          clase: 'servicio',
          proveedor_id: null,
          items,
          moneda: lineas.some((l) => esServicioTecnologico(l.tipo, l.categoria)) ? 'USD' : moneda,
          solicitante_email: authEmail,
          solicitante: unidad,
          solicitante_persona: solicitantePersona.trim() || null,
          ci_solicitante: usuario?.ci ?? null,
          notas: nota.trim() || null,
          clasificacion: ['Servicios'],
        });
        // Repuestos tomados del inventario: se descuentan del stock (salida en el kardex).
        for (const it of items) {
          const qty = Number(it.repuesto_cantidad) || 0;
          if (!it.repuesto_producto_id || qty <= 0) continue;
          try {
            await registrarMovimiento({
              producto_id: it.repuesto_producto_id, tipo: 'salida', delta: -qty,
              almacen: it.repuesto_almacen ?? undefined,
              actor: authEmail, actor_name: usuario?.nombre ?? null,
              ref_tipo: 'servicio', ref_id: nueva.id, ref_codigo: nueva.codigo ?? undefined,
              detalle: `Servicio · repuesto de mantenimiento · ${nueva.codigo ?? codigo}`,
              precio_unitario: null,
            });
          } catch { /* el descuento no bloquea la creación del servicio */ }
        }
        // Pago anticipado (opcional): genera el crédito por el pendiente.
        if (anticipoOn && anticipoNum > 0) {
          try { await guardarAnticipoOrden({ orden: nueva, anticipoMonto: anticipoNum, anticipoMoneda, actor: authEmail }); }
          catch (e) { toast(textoDeError(e, 'El servicio se creó pero no se pudo registrar el anticipo.'), 'warning'); }
        }
        toast(`Servicio ${codigo} creado`, 'success');
      }
      await onCreated();
    } catch (err) {
      setError(textoDeError(err, 'No se pudo guardar el servicio.'));
    } finally { setSaving(false); }
  }

  return (
    <Modal title={esEdicion ? `Editar servicio · ${codigo}` : `Nuevo servicio · ${codigo}`} size="lg" onClose={onClose} footer={
      <>
        <button className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancelar</button>
        <button className="btn btn-primary" onClick={(e) => void submit(e as unknown as FormEvent)} disabled={saving}>
          {saving ? 'Guardando…' : (esEdicion ? '🛠 Guardar cambios' : '🛠 Crear servicio')}
        </button>
      </>
    }>
      <p className="hint muted" style={{ marginTop: 0, fontSize: '.85rem' }}>
        Mismo flujo que una Solicitud de Pedido pero para <strong>servicios</strong> (recarga de gas, oxígeno,
        recarga de agua —botellones o cisterna—, mantenimiento de maquinaria, recarga de extintores…). Correlativo <strong className="mono">{codigo}</strong>. Luego se aprueba,
        se cotiza y se paga como cualquier OC. <strong>Mantenimiento de maquinaria</strong> lista los equipos de Maquinaria y Plantas Eléctricas; <strong>mantenimiento de vehículos</strong> lista los vehículos. En ambos se casa con el equipo de Control de Maquinaria/Vehículos.
      </p>

      <div className="form-row">
        <label>Unidad solicitante</label>
        <SearchSelect value={unidadSol} onChange={(v) => { setUnidadSol(v); setNuevaUnidad(''); }}
          options={unidades.map((u) => ({ value: u, label: u }))}
          placeholder="🔎 Elegí o buscá la unidad…" emptyText="Sin unidades. Escribí una nueva abajo." />
        <input className="input" style={{ marginTop: '.4rem' }} value={nuevaUnidad}
          onChange={(e) => { setNuevaUnidad(e.target.value.toUpperCase()); if (e.target.value) setUnidadSol(''); }}
          placeholder="¿No está? Escribí una nueva…" />
        <small className="hint muted" style={{ fontSize: '.72rem' }}>La unidad nueva queda guardada en el catálogo (Categorías → Unidad solicitante).</small>
      </div>

      <div className="form-row">
        <label>Quién lo solicita</label>
        <input className="input" value={solicitantePersona}
          onChange={(e) => setSolicitantePersona(e.target.value.toUpperCase())}
          placeholder="Nombre de la persona que pide el servicio…" />
        <small className="hint muted" style={{ fontSize: '.72rem' }}>La persona que solicita (queda registrada en la solicitud y se ve en Control de Mantenimiento).</small>
      </div>

      <div className="form-row">
        <label>Moneda del servicio</label>
        {/* 06-11-2026: siempre en $ (SV-0021 y SV-0034 salieron en Bs siendo en $). Lo que se paga
            en Bs se paga al cambio BCV del día; la orden es en $. La base tampoco deja crearla en Bs. */}
        <div className="view-toggle" role="tablist" style={{ margin: 0 }}>
          <button type="button" className="active" disabled>$ Dólares</button>
          {moneda === 'Bs' && <button type="button" className="" disabled title="Solicitud vieja en Bs">Bs (vieja)</button>}
        </div>
        <small className="hint muted" style={{ fontSize: '.72rem' }}>Los precios se cargan en <strong>$</strong>. Si el proveedor dio el precio en Bs, escríbelo y pásalo a $ con la tasa.</small>
        {/* Convertir los precios a la otra moneda a la tasa (del día o la que ponga el usuario). */}
        <div style={{ display: 'flex', gap: '.5rem', alignItems: 'center', flexWrap: 'wrap', marginTop: '.45rem' }}>
          <span className="muted" style={{ fontSize: '.78rem' }}>Tasa (Bs/$)</span>
          <input className="input mono" type="number" min={0} step="any" style={{ maxWidth: 140 }} value={tasaConv} onChange={(e) => setTasaConv(e.target.value)} placeholder="0,00" />
          {tasaBcv > 0 && Number(tasaConv) !== tasaBcv && <button type="button" className="btn btn-sm btn-ghost" onClick={() => setTasaConv(String(tasaBcv))}>↻ Hoy ({tasaBcv.toLocaleString('es-VE')})</button>}
          <button type="button" className="btn btn-sm btn-primary" onClick={convertirMoneda}>⇄ Los precios están en Bs: pasar a $</button>
        </div>
        <small className="hint muted" style={{ fontSize: '.72rem' }}>Divide los precios cargados entre la tasa: quedan en $. Tesorería paga en Bs al cambio si el método es en Bs.</small>
      </div>

      <div className="form-row">
        <label>Servicios</label>
        <small className="hint muted" style={{ display: 'block', margin: '-.3rem 0 .5rem' }}>Podés agregar <strong>varios servicios de distinto tipo</strong> en la misma solicitud (mantenimiento, recarga de gas/agua, electrodoméstico…).</small>
        <div style={{ display: 'grid', gap: '.5rem' }}>
          {lineas.map((l, idx) => {
            const mantTipo = tipoMantenimiento(l.categoria);
            const mant = mantTipo !== null;
            const electro = esMantenimientoElectrodomestico(l.categoria);
            const equiposLista = equiposDeTipo(equipos, mantTipo);
            const sumDet = sumaDetallePrecios(l.detalle); // >0 ⇒ el precio de la línea lo manda el detalle
            return (
              <div key={l.id} className="card" style={{ margin: 0, padding: '.6rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '.45rem' }}>
                  <span className="badge primary">Servicio #{idx + 1}</span>
                  {lineas.length > 1 && <button type="button" className="btn btn-sm btn-ghost" onClick={() => delLinea(l.id)} title="Quitar este servicio">✕ Quitar</button>}
                </div>
                <div className="form-grid">
                  <div className="form-row" style={{ margin: 0 }}>
                    <label style={{ fontSize: '.74rem' }}>Categoría</label>
                    <SearchSelect value={l.categoria} onChange={(v) => setLinea(l.id, { categoria: v, equipoId: '', tipo: '' })}
                      options={Array.from(new Set([CATEGORIA_SERVICIOS_TECNOLOGICOS, ...categorias.map((c) => c.nombre)])).map((nombre) => ({ value: nombre, label: nombre }))}
                      placeholder="🔎 Elegí o buscá categoría…" emptyText="Sin categorías." />
                  </div>
                  {mant ? (
                    <div className="form-row" style={{ margin: 0 }}>
                      <label style={{ fontSize: '.74rem' }}>{mantTipo === 'vehiculos' ? 'Vehículo (Control de Vehículos)' : mantTipo === 'motos' ? 'Moto (Control de Motos)' : 'Equipo (Control de Maquinaria)'}</label>
                      <SearchSelect value={l.equipoId} onChange={(v) => setLinea(l.id, { equipoId: v })}
                        options={equiposLista.map((eq) => ({ value: eq.id, label: `${eq.equipo}${eq.placa ? ` · ${eq.placa}` : ''}` }))}
                        placeholder={mantTipo === 'vehiculos' ? '🔎 Elegí o buscá el vehículo…' : mantTipo === 'motos' ? '🔎 Elegí o buscá la moto…' : '🔎 Elegí o buscá el equipo…'}
                        emptyText={mantTipo === 'vehiculos' ? 'Sin vehículos en ese grupo.' : mantTipo === 'motos' ? 'Sin motos registradas.' : 'Sin equipos.'} />
                    </div>
                  ) : electro ? (
                    <div className="form-row" style={{ margin: 0 }}>
                      <label style={{ fontSize: '.74rem' }}>Electrodoméstico</label>
                      <SearchSelect allowCreate value={l.electro} onChange={(v) => setLinea(l.id, { electro: v.toUpperCase() })}
                        options={ELECTRODOMESTICOS}
                        placeholder="🔎 Elegí (cocina, nevera, lavadora, microondas…)" emptyText="Escribí uno nuevo." />
                    </div>
                  ) : (
                    <div className="form-row" style={{ margin: 0 }}>
                      <label style={{ fontSize: '.74rem' }}>Servicio</label>
                      <SearchSelect value={l.tipo} onChange={(v) => setLinea(l.id, { tipo: v.toUpperCase() })}
                        options={esCategoriaTecnologica(l.categoria) ? OPCIONES_SERVICIOS_TECNOLOGICOS : tipos.map((t) => ({ value: t.nombre, label: t.nombre }))}
                        allowCreate={!esCategoriaTecnologica(l.categoria)} disabled={!l.categoria}
                        placeholder={esCategoriaTecnologica(l.categoria) ? 'Selecciona un servicio tecnológico…' : 'Busca o escribe un servicio…'} />
                    </div>
                  )}
                </div>
                {(mant || electro) && (
                  <div className="form-row" style={{ marginTop: '.4rem' }}>
                    <label style={{ fontSize: '.74rem' }}>Tipo de servicio</label>
                    <SearchSelect value={l.tipo} onChange={(v) => setLinea(l.id, { tipo: v.toUpperCase() })}
                      options={[
                        ...TIPOS_SERVICIO_MANT,
                        ...tipos.filter((t) => !TIPOS_SERVICIO_MANT.some((x) => x.value === t.nombre.trim().toUpperCase())).map((t) => ({ value: t.nombre, label: t.nombre })),
                      ]}
                      placeholder="🔎 Elegí el tipo (caucho, repuesto, aceite, pintura…)" emptyText="Escribí uno nuevo." allowCreate />
                    <small className="hint muted" style={{ fontSize: '.72rem' }}>Lista base + catálogo. Si escribís uno nuevo, queda guardado.</small>
                  </div>
                )}
                {(mant || electro) && (() => {
                  const prod = l.repuestoId ? productosStock.find((p) => p.id === l.repuestoId) ?? null : null;
                  return (
                    <div className="form-grid" style={{ marginTop: '.4rem' }}>
                      <div className="form-row" style={{ margin: 0 }}>
                        <label style={{ fontSize: '.74rem' }}>Repuesto del inventario</label>
                        <SearchSelect value={l.repuestoId} onChange={(v) => setLinea(l.id, { repuestoId: v })}
                          options={productosStock.map((p) => ({ value: p.id, label: `${p.nombre} · ${p.sku} · stock ${num(p.stock)} ${p.unidad}${p.almacen ? ` · ${p.almacen}` : ''}` }))}
                          placeholder="🔎 Buscá el repuesto (caucho, filtro…) si sale del inventario" emptyText="Sin productos con stock." />
                        <small className="hint muted" style={{ fontSize: '.72rem' }}>Si el repuesto está en el inventario, se descuenta del stock al crear el servicio. Dejalo en blanco si no aplica.</small>
                      </div>
                      {prod && (() => {
                        const enTope = (Number(l.repuestoCant) || 0) >= prod.stock;
                        return (
                        <div className="form-row" style={{ margin: 0 }}>
                          <label style={{ fontSize: '.74rem' }}>Cantidad a tomar del inventario</label>
                          <input className="input mono" type="number" min={1} step="any" max={prod.stock}
                            value={l.repuestoCant}
                            onChange={(e) => {
                              const v = e.target.value;
                              setLinea(l.id, { repuestoCant: (Number(v) || 0) > prod.stock ? String(prod.stock) : v });
                            }} />
                          <small className="hint muted" style={{ fontSize: '.72rem', color: enTope ? 'var(--warning)' : undefined }}>
                            Disponible: {num(prod.stock)} {prod.unidad}{prod.almacen ? ` · ${prod.almacen}` : ''}{enTope ? ' · tope alcanzado' : ''}.
                          </small>
                        </div>
                        );
                      })()}
                    </div>
                  );
                })()}
                {esRecarga(l.categoria) ? (
                  <>
                    <div className="form-grid" style={{ marginTop: '.4rem' }}>
                      <div className="form-row" style={{ margin: 0 }}>
                        <label style={{ fontSize: '.74rem' }}>{esRecargaAgua(l.categoria) ? '🚰 Botellones / cisternas (cantidad)' : '🛢️ Cantidad de bombonas'}</label>
                        <input className="input mono" type="number" min={0} step="any" value={l.bombonas} onChange={(e) => setLinea(l.id, { bombonas: e.target.value })} placeholder={esRecargaAgua(l.categoria) ? 'N° de botellones/cisternas (1 = cisterna)' : 'N° de bombonas'} />
                      </div>
                      <div className="form-row" style={{ margin: 0 }}>
                        <label style={{ fontSize: '.74rem' }}>{esRecargaAgua(l.categoria) ? '💧 Litros por unidad' : '⚖️ KG por bombona'}</label>
                        <input className="input mono" type="number" min={0} step="any" value={l.kg} onChange={(e) => setLinea(l.id, { kg: e.target.value })} placeholder={esRecargaAgua(l.categoria) ? 'Litros de cada uno' : 'Kg de cada una'} />
                      </div>
                    </div>
                    <div className="form-grid" style={{ marginTop: '.4rem', alignItems: 'end' }}>
                      <div className="form-row" style={{ margin: 0 }}>
                        <label style={{ fontSize: '.74rem' }}>Total recarga</label>
                        <div className="card mono" style={{ margin: 0, padding: '.45rem .7rem', fontWeight: 700 }}>
                          {esRecargaAgua(l.categoria)
                            ? <>{Math.round((Number(l.bombonas) || 0) * (Number(l.kg) || 0) * 100) / 100} L de agua{(Number(l.bombonas) || 0) > 1 ? ` · ${(Number(l.bombonas) || 0)} und` : ''}</>
                            : <>{(Number(l.bombonas) || 0)} bombona(s) · {Math.round((Number(l.bombonas) || 0) * (Number(l.kg) || 0) * 100) / 100} KG</>}
                        </div>
                      </div>
                      <div className="form-row" style={{ margin: 0 }}>
                        <label style={{ fontSize: '.74rem' }}>Precio estimado ({monedaSym}, opcional)</label>
                        <input className="input mono" type="number" min={0} step="any" value={sumDet > 0 ? String(sumDet) : l.precio} onChange={(e) => setLinea(l.id, { precio: e.target.value })} placeholder="0,00" disabled={sumDet > 0} title={sumDet > 0 ? 'Tomado de la suma del detalle' : undefined} />
                        {sumDet > 0 && <small className="hint muted" style={{ fontSize: '.72rem' }}>Precio tomado del detalle: {fmtMonto(sumDet, moneda)}.</small>}
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="form-grid" style={{ marginTop: '.4rem', alignItems: 'end' }}>
                    <div className="form-row" style={{ margin: 0 }}>
                      <label style={{ fontSize: '.74rem' }}>Cantidad</label>
                      <input className="input mono" type="number" min={0} step="any" value={l.cantidad} onChange={(e) => setLinea(l.id, { cantidad: e.target.value })} />
                    </div>
                    <div className="form-row" style={{ margin: 0 }}>
                      {esServicioTecnologico(l.tipo, l.categoria) ? <small className="hint muted">Precio al cargar la cotización en USD.</small> : <>
                      <label style={{ fontSize: '.74rem' }}>Precio estimado ({monedaSym}, opcional)</label>
                      <input className="input mono" type="number" min={0} step="any" value={sumDet > 0 ? String(sumDet) : l.precio} onChange={(e) => setLinea(l.id, { precio: e.target.value })} placeholder="0,00" disabled={sumDet > 0} title={sumDet > 0 ? 'Tomado de la suma del detalle' : undefined} />
                      {sumDet > 0 && <small className="hint muted" style={{ fontSize: '.72rem' }}>Precio tomado del detalle: {fmtMonto(sumDet, moneda)}.</small>}
                      </>}
                    </div>
                  </div>
                )}
                {/* Detalle libre del renglón (piezas/reparaciones) — siempre disponible, opcional. */}
                <DetalleItemsEditor value={l.detalle} onChange={(v) => setLinea(l.id, { detalle: v })} />
              </div>
            );
          })}
        </div>
        <button type="button" className="btn btn-ghost" style={{ marginTop: '.5rem', width: '100%', borderStyle: 'dashed' }} onClick={addLinea}>＋ Agregar otro servicio (puede ser de otro tipo)</button>
        {total > 0 && (
          <div className="card" style={{ margin: '.5rem 0 0', display: 'flex', justifyContent: 'space-between' }}>
            <span className="muted">Total estimado</span><strong className="mono">{fmtMonto(total, moneda)}</strong>
          </div>
        )}
      </div>

      <div className="form-row">
        <label>Nota (opcional)</label>
        <input className="input" value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Detalle / referencia del servicio…" />
      </div>

      {/* Pago anticipado (opcional): se registra y genera un crédito por el pendiente. Editable. */}
      <div className="form-row" style={{ borderTop: '1px solid var(--border)', paddingTop: '.8rem' }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: '.5rem', cursor: 'pointer' }}>
          <input type="checkbox" checked={anticipoOn} onChange={(e) => setAnticipoOn(e.target.checked)} />
          <span>💳 Pago anticipado <span className="muted" style={{ fontWeight: 400 }}>(se registra y genera un crédito por el pendiente; no descuenta de una caja real)</span></span>
        </label>
        {anticipoOn && (
          <div style={{ marginTop: '.5rem' }}>
            <div className="view-toggle" role="tablist" style={{ margin: '0 0 .4rem' }}>
              <button type="button" className={anticipoMoneda === 'USD' ? 'active' : ''} onClick={() => setAnticipoMoneda('USD')}>$ Dólares</button>
              <button type="button" className={anticipoMoneda === 'Bs' ? 'active' : ''} onClick={() => setAnticipoMoneda('Bs')}>Bs Bolívares</button>
            </div>
            <input className="input mono" type="number" min={0} step="any" value={anticipoMonto} onChange={(e) => setAnticipoMonto(e.target.value)} placeholder="Monto del anticipo" />
            {anticipoMoneda !== moneda && <small className="hint muted" style={{ display: 'block' }}>Se convierte a {moneda === 'USD' ? '$' : 'Bs'} con la tasa BCV para calcular el pendiente.</small>}
            {total > 0 && (Number(anticipoMonto) || 0) > 0 && anticipoMoneda === moneda && (
              <small className="hint muted" style={{ display: 'block' }}>Pendiente: <strong className="mono">{fmtMonto(Math.max(0, total - (Number(anticipoMonto) || 0)), moneda)}</strong> — queda como crédito en Tesorería.</small>
            )}
            <small className="hint muted" style={{ display: 'block', fontSize: '.72rem' }}>Se puede editar o quitar mientras el servicio no esté pagado.</small>
          </div>
        )}
      </div>

      {total > 0 && <div className="muted" style={{ textAlign: 'right', fontSize: '.85rem' }}>Total estimado: <strong className="mono">{money(total)}</strong></div>}
      {error && <div className="card" style={{ borderColor: 'var(--danger)', marginTop: '.5rem' }}><strong>Error:</strong> {error}</div>}
    </Modal>
  );
}

interface CrearOrdenModalProps {
  productos: Producto[];
  usuario: Usuario | null;
  authEmail: string;
  /** Si viene, el modal edita esa OP (pendiente) en vez de crear una nueva. */
  orden?: Orden | null;
  /** Compra FIJA de la que sale (12-11-2026): precarga sus productos con las cantidades
   *  de la última vez, su unidad solicitante, finalidad, nota y urgencia, y queda amarrada a ella. */
  compraFija?: CompraFija | null;
  onClose: () => void;
  onCreated: () => void;
}
function CrearOrdenModal({
  productos,
  usuario,
  authEmail,
  orden,
  compraFija,
  onClose,
  onCreated,
}: CrearOrdenModalProps) {
  const esEdicion = !!orden;
  const [items, setItems] = useState<ItemOrden[]>(orden?.items ?? []);
  // COMPRA FIJA: los productos de la plantilla (categorías + fijos) con las cantidades de la
  // última vez que se generó (si nunca: las del último pedido de mercado, si es Mercado; o 1).
  const [fijaPrevio, setFijaPrevio] = useState<{ codigo: string; fecha: string } | null>(null);
  const fijaCargada = useRef(false);
  useEffect(() => {
    if (!compraFija || fijaCargada.current || !productos.length) return;
    fijaCargada.current = true;
    let vivo = true;
    void (async () => {
      let previo = await ultimosItemsDe(compraFija).catch(() => ({ items: [], codigo: null as string | null, fecha: null as string | null }));
      if (!previo.codigo && compraFija.finalidad === FINALIDAD_MERCADO_FIJA) {
        const m = await ultimaOrdenMercado().catch(() => null);
        if (m && m.finalidad === FINALIDAD_MERCADO_FIJA) previo = { items: (m.items ?? []).filter((i) => i.comprar !== false), codigo: m.codigo, fecha: m.created_at };
      }
      if (!vivo) return;
      setItems(renglonesDePlantilla(compraFija, productos, cantidadesPrevias(previo.items)));
      if (previo.codigo && previo.fecha) setFijaPrevio({ codigo: previo.codigo, fecha: previo.fecha });
    })();
    return () => { vivo = false; };
  }, [compraFija, productos]);
  // Texto crudo de cada cantidad (permite escribir decimales como 0,5 sin perder el punto).
  const [cantEdit, setCantEdit] = useState<Record<string, string>>({});
  const [notaOp, setNotaOp] = useState(orden?.notas ?? (compraFija ? (compraFija.nota || `Compra fija: ${compraFija.nombre}`) : ''));
  // Unidad solicitante: desplegable desde el catálogo + alta al vuelo (se guarda en el catálogo).
  const [unidadesSol, setUnidadesSol] = useState<string[]>([]);
  const [nuevaUnidad, setNuevaUnidad] = useState('');
  const [addingUnidad, setAddingUnidad] = useState(false);
  useEffect(() => {
    listCatalogoPedido('unidad_solicitante', true)
      .then((rows) => setUnidadesSol(rows.map((r) => r.nombre)))
      .catch(() => setUnidadesSol([]));
  }, []);
  async function handleAddUnidad() {
    const n = nuevaUnidad.trim();
    if (!n) { toast('Escribí el nombre de la unidad', 'error'); return; }
    const existente = unidadesSol.find((u) => u.toLowerCase() === n.toLowerCase());
    if (existente) { setSolicitanteNombre(existente); setNuevaUnidad(''); toast(`La unidad "${existente}" ya existe — se seleccionó`, 'warning'); return; }
    setAddingUnidad(true);
    try {
      await crearCatalogoPedido('unidad_solicitante', n, usuario?.email ?? authEmail);
      setUnidadesSol((prev) => [...prev, n].sort((a, b) => a.localeCompare(b, 'es')));
      setSolicitanteNombre(n);
      setNuevaUnidad('');
      toast(`Unidad "${n}" agregada al catálogo`, 'success');
    } catch (e) { toast(textoDeError(e, 'No se pudo agregar la unidad'), 'error'); }
    finally { setAddingUnidad(false); }
  }
  // Productos del inventario + los nuevos creados al vuelo en este modal.
  const [extraProductos, setExtraProductos] = useState<Producto[]>([]);
  const allProductos = useMemo(() => [...productos, ...extraProductos], [productos, extraProductos]);
  const [prodSelectId, setProdSelectId] = useState<string>(productos[0]?.id ?? '');
  const [codigo, setCodigo] = useState<string>('…');
  const [submitting, setSubmitting] = useState(false);

  // Refs a los inputs (no controlados): en el submit leemos el DOM —la verdad—
  // y no el estado, que puede ir atrasado si los re-renders del modal van lentos.
  const solicitanteRef = useRef<HTMLInputElement>(null);
  const notaRef = useRef<HTMLTextAreaElement>(null);
  const finalidadRef = useRef<Record<string, string>>({});
  const [urgente, setUrgente] = useState(orden?.urgente ?? (compraFija ? compraFija.urgente : false));
  // Imágenes de referencia de la OP (hasta 4). En edición se conservan las que ya tenía.
  const [imagenes, setImagenes] = useState<File[]>([]);
  const [imagenesExist] = useState<OfertaAdjunto[]>(() => (
    orden?.imagenes?.length ? orden.imagenes : (orden?.imagen_path ? [{ path: orden.imagen_path, filename: 'imagen' }] : [])
  ));
  const [imagenesQuitar, setImagenesQuitar] = useState<string[]>([]);
  const totalImg = imagenesExist.filter((a) => !imagenesQuitar.includes(a.path)).length + imagenes.length;
  function agregarImagenes(files: FileList | null) {
    if (!files?.length) return;
    const cupo = Math.max(0, MAX_IMAGENES_OP - totalImg);
    const nuevas = Array.from(files).filter((f) => !f.type || f.type.startsWith('image/')).slice(0, cupo);
    if (Array.from(files).length > nuevas.length) toast(`Máximo ${MAX_IMAGENES_OP} imágenes.`, 'warning');
    setImagenes((prev) => [...prev, ...nuevas]);
  }

  // Alta rápida de un producto que aún no existe en inventario (datos mínimos;
  // el resto se completa luego desde el módulo de inventario).
  const [nuevoOpen, setNuevoOpen] = useState(false);
  const [nuevoNombre, setNuevoNombre] = useState('');
  // Arranca VACÍA: antes venía en «GENERAL» y así nacieron 317 productos sin
  // categoría real, todos con SKU NEW-. La categoría ahora es obligatoria.
  const [nuevoCategoria, setNuevoCategoria] = useState('');
  // Nombre para el que el usuario YA confirmó que quiere crear igual.
  const [avisadoPara, setAvisadoPara] = useState('');
  const [nuevoUnidad, setNuevoUnidad] = useState('UNIDAD');
  const [medidas, setMedidas] = useState<string[]>([]);
  const [categoriasInv, setCategoriasInv] = useState<string[]>([]);
  const opcionesCat = useMemo(() => opcionesCategoria(categoriasInv, productos), [categoriasInv, productos]);
  const [creandoNuevo, setCreandoNuevo] = useState(false);
  // Revisión de almacén (29-10-2026): con el flujo prendido, lo que no está en el inventario
  // se pide con un NOMBRE GENERAL (no se crea ficha); Compras fija el nombre de inventario al cotizar.
  // 31-10-2026: al EDITAR una SP que ya estaba en curso cuando se prendió, sigue como siempre.
  const flujoCompras = useFlujoCompras();
  const flujoAlmacen = !compraFija && esOrdenDelFlujoNuevo(orden ?? null, flujoCompras);
  const [generalCant, setGeneralCant] = useState('1');
  // 30-10-2026 (regla de la administradora): con el flujo prendido, la SP va SIEMPRE con
  // nombres generales salvo que la haga un analista de Compras (o admin): el almacenista
  // pide «TORNILLO 1/2» y el analista pone el nombre de inventario al cargar la cotización.
  const { can: puedeModulo } = usePermissions();
  const esAnalistaCompras = usuario?.role === 'admin' || usuario?.role === 'analista' || puedeModulo('pedidos', 'full');
  const soloNombreGeneral = flujoAlmacen && !esAnalistaCompras;
  // Dónde se NECESITA lo pedido (Los Pinos / Matanza): esa sede entrega primero y lo que
  // tenga la otra llega por traslado. Se propone la sede del usuario si tiene una sola.
  const { sedes: misSedes } = useSectorizacion();
  const [sedeDestino, setSedeDestino] = useState<string>(orden?.sede_destino ?? '');
  useEffect(() => {
    if (sedeDestino) return;
    const mias = SEDES_REVISION_ALMACEN.filter((x) => misSedes?.includes(x.sede));
    if (mias.length === 1) setSedeDestino(mias[0].sede);
  }, [misSedes, sedeDestino]);

  // Lista de medidas (unidades) y de CATEGORÍAS del inventario para el "Producto nuevo".
  // Las categorías se comparten con el inventario (misma taxonomía): al crear una nueva
  // acá queda guardada y sincronizada con el módulo de inventario.
  useEffect(() => {
    getUnidades(productos).then(setMedidas).catch(() => { /* usa defaults del repo */ });
    getCategorias(productos).then(setCategoriasInv).catch(() => setCategoriasInv([]));
  }, [productos]);

  /* Productos del inventario que se parecen al nombre que se está escribiendo.
     El mismo detector que usa el alta de Inventario: acá hacía más falta todavía,
     porque quien carga una solicitud no está mirando el catálogo. */
  // 12-11-2026: también con NOMBRE GENERAL («¿Es este?»): quien pide ve los parecidos del
  // inventario y, si es el mismo, lo pide con el nombre EXACTO de la ficha; así Compras lo
  // liga solo al cotizar y no se crea un duplicado.
  const nuevoSimilares = useMemo<Duplicado<Producto>[]>(
    () => (nuevoOpen ? productosSimilares(nuevoNombre, allProductos) : []),
    [nuevoOpen, nuevoNombre, allProductos],
  );

  /** Mete en la solicitud un producto que YA existe, en vez de crear uno nuevo. */
  function usarExistente(p: Producto) {
    setProdSelectId(p.id);
    setItems((prev) => prev.some((i) => i.productoId === p.id)
      ? prev
      : [...prev, { productoId: p.id, sku: p.sku, nombre: p.nombre, cantidad: 1, precio: 0, unidad: p.unidad, comprar: true }]);
    toast(`"${p.nombre}" (${p.sku}) agregado a la solicitud`, 'success');
    setNuevoNombre('');
    setNuevoOpen(false);
  }

  /** «¿Es este?» con nombre general: el renglón va con el nombre y la unidad EXACTOS de la
   *  ficha del inventario (sigue siendo nombre general; Compras lo liga solo al cotizar). */
  function usarNombreDelInventario(p: Producto) {
    agregarNombreGeneral(p.nombre, p.unidad || undefined);
  }

  /** Flujo de almacén: agrega un renglón con NOMBRE GENERAL, sin crear producto en inventario. */
  function agregarNombreGeneral(nombreFijo?: string, unidadFija?: string) {
    const nombre = (nombreFijo ?? nuevoNombre).toUpperCase().trim();
    if (!nombre) { toast('Escribí el nombre general de lo que se pide', 'error'); return; }
    const cantidad = Number(generalCant.replace(',', '.'));
    if (!Number.isFinite(cantidad) || cantidad <= 0) { toast('Indicá una cantidad mayor que 0', 'error'); return; }
    if (items.some((i) => (i.nombre ?? '').trim().toUpperCase() === nombre)) {
      toast(`"${nombre}" ya está en la solicitud: cambiá su cantidad en la lista.`, 'warning');
      return;
    }
    const unidad = (unidadFija ?? nuevoUnidad).trim() || 'UNIDAD';
    setItems((prev) => [...prev, {
      sku: `GEN-${Date.now().toString(36).toUpperCase()}-${prev.length}`,
      nombre,
      cantidad,
      precio: 0,
      unidad,
      comprar: true,
      general: true,
    }]);
    toast(`"${nombre}" agregado con nombre general · ${fmtCant(cantidad)} ${unidad}`, 'success');
    setNuevoNombre('');
    setGeneralCant('1');
    setNuevoOpen(false);
  }

  async function crearProductoNuevo() {
    const nombre = nuevoNombre.trim().toUpperCase();
    if (!nombre) { toast('Escribí el nombre del producto', 'error'); return; }
    if (!nuevoCategoria.trim()) { toast('Elegí la categoría: define el código del producto', 'error'); return; }
    // Si hay parecidos, el primer clic avisa y el segundo crea. No se bloquea: puede
    // ser de verdad otro material, y un aviso que no deja pasar se vuelve un estorbo.
    if (nuevoSimilares.length && avisadoPara !== normalizarNombre(nombre)) {
      setAvisadoPara(normalizarNombre(nombre));
      toast(
        nuevoSimilares.some((d) => d.nivel === 'exacto')
          ? 'Ese producto ya existe con el mismo nombre. Mirá la lista de abajo: si es el mismo, usá «Usar este». Si de verdad es otro, tocá «Crear» de nuevo.'
          : `Hay ${nuevoSimilares.length} producto(s) parecido(s) en el inventario. Revisá la lista y, si igual es otro material, tocá «Crear» de nuevo.`,
        'warning',
      );
      return;
    }
    setCreandoNuevo(true);
    try {
      // SKU correlativo por categoría: 3 primeras letras (o el prefijo ya usado en esa
      // categoría) + secuencia. Ej.: PROTEINA → PRO-001. (Antes usaba NEW-<slug>-<rand>.)
      const categoria = nuevoCategoria.trim().toUpperCase();
      // Si la categoría es nueva, se registra en la taxonomía del inventario (sincroniza la lista).
      if (categoria && !categoriasInv.some((c) => c.toLowerCase() === categoria.toLowerCase())) {
        try { await addCategoria(categoria, authEmail); setCategoriasInv((prev) => [...prev, categoria]); } catch { /* duplicado/red: no bloquea */ }
      }
      const sku = await siguienteSkuLibre(categoria, allProductos);
      const creado = await createProducto({
        sku,
        nombre,
        categoria,
        unidad: nuevoUnidad.trim() || 'und',
        stock: 0,
        stock_min: 0,
        precio: 0,
        // Sin almacén: la ubicación real nace cuando se RECIBE la mercancía y el
        // almacenista elige dónde entra, desde Inventario. Preguntarla acá era pedir
        // una decisión que quien arma la solicitud no puede tomar.
        almacen: '',
        estado: 'activo',
      });
      setExtraProductos((prev) => [...prev, creado]);
      setProdSelectId(creado.id);
      // Agregar de una vez a la solicitud.
      setItems((prev) => prev.some((i) => i.productoId === creado.id)
        ? prev
        : [...prev, { productoId: creado.id, sku: creado.sku, nombre: creado.nombre, cantidad: 1, precio: 0, unidad: creado.unidad, comprar: true }]);
      // Dos cosas pasaron de un saque: el producto nació en el inventario y además
      // ya quedó cargado en la solicitud. Se dicen las dos, con el SKU que se le asignó.
      toast(`Producto "${creado.nombre}" (${creado.sku}) creado en inventario y agregado a la solicitud`, 'success');
      setNuevoNombre('');
      setAvisadoPara('');
      setNuevoOpen(false);
    } catch (e) {
      toast(textoDeError(e, 'No se pudo crear el producto'), 'error');
    } finally {
      setCreandoNuevo(false);
    }
  }

  // Unidad solicitante (departamento) arranca VACÍA: la escribe quien crea la OP.
  // El Solicitante (nombre) viene precargado con el NOMBRE COMPLETO (nombre + apellido)
  // del usuario logueado pero es editable (un analista puede crear la solicitud a
  // nombre de otra persona).
  const nombreCompletoUsuario = `${usuario?.nombre ?? ''} ${usuario?.apellido ?? ''}`.trim();
  // Compra fija: la unidad solicitante y la persona salen de la plantilla.
  const [solicitanteNombre, setSolicitanteNombre] = useState(orden?.solicitante ?? (compraFija?.unidad_solicitante || compraFija?.solicitante || ''));
  const [solicitanteCi, setSolicitanteCi] = useState(orden ? orden.ci_solicitante ?? '' : compraFija?.solicitante || nombreCompletoUsuario);

  useEffect(() => {
    // En edición el código ya existe; al crear se reserva el siguiente.
    if (esEdicion) { setCodigo(orden!.codigo); return; }
    nextCodigo().then(setCodigo).catch(() => setCodigo('OP-?'));
  }, [esEdicion, orden]);

  // El prefill del solicitante se hace SOLO en el valor inicial (useState arriba).
  // Antes había un useEffect que reprecargaba al cargar `usuario` async: ese
  // setState caía a mitad del tipeo (el Solicitante se llena primero, apenas se
  // abre el modal) y hacía perder las teclas del campo (quedaba solo el nombre,
  // sin apellido). Sin ese efecto, el input se comporta como los demás.

  function addItem() {
    const p = allProductos.find((x) => x.id === prodSelectId);
    if (!p) return;
    // El número manda tras (re)agregar: olvidamos el texto crudo de esa cantidad.
    setCantEdit((m) => { const n = { ...m }; delete n[p.id]; return n; });
    // Se mira ANTES de actualizar para saber qué avisar: agregar el producto no daba
    // ninguna señal, y re-agregar uno que ya estaba solo le subía la cantidad en
    // silencio (fácil de no notar en una lista larga y de cargar de más sin querer).
    const yaEstaba = items.find((i) => i.productoId === p.id);
    setItems((prev) => {
      const ex = prev.find((i) => i.productoId === p.id);
      if (ex) {
        return prev.map((i) =>
          i.productoId === p.id ? { ...i, cantidad: i.cantidad + 1 } : i
        );
      }
      // Precio inicia en 0; el precio real lo fija la oferta del proveedor.
      // comprar=true por defecto: se puede desmarcar para no comprarlo.
      return [
        ...prev,
        { productoId: p.id, sku: p.sku, nombre: p.nombre, cantidad: 1, precio: 0, unidad: p.unidad, comprar: true },
      ];
    });
    if (yaEstaba) {
      const nueva = (Number(yaEstaba.cantidad) || 0) + 1;
      toast(`"${p.nombre}" ya estaba en la solicitud · cantidad ahora ${nueva}${p.unidad ? ` ${p.unidad}` : ''}`, 'warning');
    } else {
      toast(`"${p.nombre}" agregado a la solicitud`, 'success');
    }
  }

  function updateItem(idx: number, patch: Partial<ItemOrden>) {
    setItems((prev) => prev.map((i, k) => (k === idx ? { ...i, ...patch } : i)));
  }
  function removeItem(idx: number) {
    setItems((prev) => prev.filter((_, k) => k !== idx));
  }

  async function handleSubmit() {
    if (!items.length) {
      toast('Añade al menos un producto', 'error');
      return;
    }
    if (!items.some((i) => i.comprar !== false)) {
      toast('Marcá al menos un artículo a comprar', 'error');
      return;
    }
    // La nota es obligatoria (12-10-2026, pedido de la administradora): es lo que
    // Tesorería lee al pagar para saber qué es y para quién. Se lee del DOM, como el resto.
    if (!(notaRef.current?.value ?? notaOp).trim()) {
      toast('Escribe la nota del analista: qué se pide y para quién. Tesorería la ve al pagar.', 'error');
      notaRef.current?.focus();
      return;
    }
    if (flujoAlmacen && !sedeDestino) {
      toast('Indica dónde se necesita lo pedido: Los Pinos o Matanza.', 'error');
      return;
    }
    if (soloNombreGeneral && items.some((i) => i.productoId && !(orden?.items ?? []).some((o) => o.sku === i.sku))) {
      toast('La solicitud va con nombres generales: el analista de Compras pone el nombre de inventario al cotizar.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const email = usuario?.email ?? authEmail;
      // Leemos el DOM (refs), no el estado, que puede ir atrasado por re-renders.
      const ciValor = (solicitanteRef.current?.value ?? solicitanteCi).trim();
      const notaValor = (notaRef.current?.value ?? notaOp).trim();
      const itemsValor = items.map((i) => ({
        ...i,
        finalidad: (finalidadRef.current[i.sku] ?? i.finalidad ?? '').trim() || undefined,
      }));
      // La unidad solicitante tipeada se guarda en el catálogo (botón Categorías).
      await ensureUnidadSolicitante(solicitanteNombre, email);
      if (esEdicion) {
        const saved = await actualizarOrden(orden!, {
          items: itemsValor,
          notas: notaValor || null,
          solicitante: solicitanteNombre.trim() || null,
          ...(solicitanteCi !== (orden!.ci_solicitante ?? '') ? { ci_solicitante: solicitanteCi.trim() || null } : {}),
          urgente,
          ...(flujoAlmacen ? { sede_destino: sedeDestino || null } : {}),
        }, email);
        // Sincroniza con inventario los nombres editados.
        const orig = new Map((orden!.items ?? []).map((i) => [i.sku, i.nombre]));
        // Los de NOMBRE GENERAL no tienen ficha en el inventario: no se sincronizan.
        const cambios = itemsValor
          .filter((i) => !i.general && (i.nombre ?? '').trim() && i.nombre !== orig.get(i.sku))
          .map((i) => ({ productoId: i.productoId, sku: i.sku, nombre: i.nombre }));
        if (cambios.length) await sincronizarNombreProductos(cambios).catch(() => { /* no bloquear */ });
        if (imagenes.length || imagenesQuitar.length) {
          try { await guardarImagenesOrden(saved.id, imagenes, imagenesExist, imagenesQuitar); }
          catch (e) { toast(`Orden guardada, pero no se pudieron subir las imágenes: ${textoDeError(e, 'error al subir')}`, 'warning'); }
        }
        notify(`Orden ${saved.codigo} editada${urgente ? ' · URGENTE' : ''}`, 'success', { link: '#/app/pedidos' });
        onCreated();
        return;
      }
      const saved = await crearOrden({
        // proveedor_id se asigna luego por el admin durante el flujo de sourcing.
        proveedor_id: null,
        items: itemsValor,
        notas: notaValor || null,
        motivo: null,
        finalidad: compraFija?.finalidad || null,
        clasificacion: [],
        solicitante_email: email,
        solicitante: solicitanteNombre.trim() || null,
        ci_solicitante: ciValor || null,
        // Quién CARGA la solicitud, que casi nunca es quien la pide: en 40 órdenes
        // hay 3 personas cargando y 17 pidiendo. Se toma del usuario logueado y no
        // se pregunta, porque el sistema ya lo sabe.
        solicitante_persona: nombreCompletoUsuario || null,
        urgente,
        ...(flujoAlmacen ? { sede_destino: sedeDestino || null } : {}),
        ...(compraFija ? { compra_fija_id: compraFija.id } : {}),
      });
      if (compraFija) {
        await marcarCompraFijaGenerada(compraFija, { tipo: 'orden', id: saved.id, codigo: saved.codigo })
          .catch(() => toast('La solicitud quedó, pero no se pudo correr la fecha de la compra fija.', 'warning'));
      }
      if (imagenes.length) {
        try { await guardarImagenesOrden(saved.id, imagenes); }
        catch (e) { toast(`Orden creada, pero no se pudieron subir las imágenes: ${textoDeError(e, 'error al subir')}`, 'warning'); }
      }
      // Con el flujo de almacén prendido la SP nace «En revisión de almacén» (lo decide la base
      // al crear): se avisa eso, no que fue a aprobación. Apagado, el aviso de siempre.
      if (saved.estado === 'aprobada') {
        notify(`Compra fija ${saved.codigo}${compraFija?.nombre ? ` (${compraFija.nombre})` : ''}${urgente ? ' · URGENTE' : ''} · directo a Compras (cargar ofertas)`, 'success', { link: '#/app/pedidos', destino: 'admin' });
      } else if (saved.estado === 'revision_almacen') {
        notify(`${saved.codigo}${urgente ? ' · URGENTE' : ''} enviada a Almacén para revisión`, 'success', { link: '#/app/pedidos' });
      } else {
        notify(`Nueva orden de pedido ${saved.codigo}${urgente ? ' · URGENTE' : ''} enviada para aprobación`, 'success', { link: '#/app/pedidos', destino: 'admin' });
      }
      onCreated();
    } catch (e) {
      toast(textoDeError(e, 'Error al crear'), 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      title={esEdicion ? `Editar orden de pedido ${orden!.codigo}` : compraFija ? `${compraFija.icono} ${compraFija.nombre} · compra fija` : 'Nueva orden de pedido'}
      size="lg"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>
            Cancelar
          </button>
          <button className="btn btn-primary" onClick={handleSubmit} disabled={submitting}>
            {submitting ? 'Guardando…' : (esEdicion ? 'Guardar cambios' : 'Crear solicitud')}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <div className="form-row">
          <label>Unidad solicitante</label>
          <SearchSelect
            value={solicitanteNombre}
            onChange={setSolicitanteNombre}
            options={unidadesSol.map((u) => ({ value: u, label: u }))}
            placeholder="Departamento / unidad que solicita"
            emptyText="Sin unidades en el catálogo. Agregá una abajo."
          />
          <div style={{ display: 'flex', gap: '.4rem', marginTop: '.4rem' }}>
            <input
              className="input"
              style={{ flex: 1 }}
              placeholder="¿No está? Escribí la unidad nueva…"
              value={nuevaUnidad}
              onChange={(e) => setNuevaUnidad(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void handleAddUnidad(); } }}
              maxLength={60}
            />
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => void handleAddUnidad()} disabled={addingUnidad}>
              {addingUnidad ? 'Añadiendo…' : '+ Añadir'}
            </button>
          </div>
          <small className="hint muted" style={{ fontSize: '.72rem' }}>La unidad nueva queda guardada en el catálogo (Categorías → Unidad solicitante).</small>
        </div>
        <div className="form-row">
          <label>Código</label>
          <input className="input mono" value={codigo} disabled />
        </div>
      </div>

      <div className="form-row">
        <label>Persona que solicita</label>
        {/* No controlado (defaultValue): inmune a re-renders de fondo que, sobre
            un input controlado, revertían el texto y "borraban" lo tecleado.

            EDITANDO manda lo que la orden ya tiene. Antes era SIEMPRE el usuario
            logueado, así que abrir a editar una solicitud de ENDER MEJIAS y
            guardar la dejaba a nombre de quien editó. El usuario logueado sirve
            como punto de partida al CREAR, no como respuesta al editar. */}
        <input
          ref={solicitanteRef}
          className="input"
          autoComplete="off"
          defaultValue={solicitanteCi}
          onChange={(e) => setSolicitanteCi(e.target.value)}
          placeholder="Quién pide el material (no quien carga la solicitud)"
        />
        <small className="hint muted" style={{ fontSize: '.72rem' }}>
          Quien pide el material. La solicitud queda registrada a nombre de <strong>{nombreCompletoUsuario || 'vos'}</strong> como quien la cargó.
        </small>
      </div>

      {flujoAlmacen && (
        <div className="form-row">
          <label>¿Dónde se necesita? *</label>
          <div className="view-toggle" role="radiogroup" aria-label="Sede donde se necesita" style={{ flexWrap: 'wrap' }}>
            {SEDES_REVISION_ALMACEN.map((x) => (
              <button key={x.sede} type="button" role="radio" aria-checked={sedeDestino === x.sede}
                className={sedeDestino === x.sede ? 'active' : ''} onClick={() => setSedeDestino(x.sede)}>
                📍 {x.etiqueta}
              </button>
            ))}
          </div>
          <small className="hint muted" style={{ fontSize: '.72rem' }}>
            Los dos almacenes revisan si lo tienen. Entrega primero el de esta sede; si lo tiene el otro, lo envía por traslado.
          </small>
        </div>
      )}

      {compraFija && (
        <div className="card" style={{ padding: '.7rem .9rem', marginBottom: '1rem', borderLeft: '4px solid var(--brand, #ff8a00)' }}>
          <strong>🔁 Compra fija · {compraFija.nombre}</strong>
          <span className="muted" style={{ fontSize: '.8rem' }}>
            {' '}· {fijaPrevio
              ? <>materiales establecidos (ref. previa <strong className="mono">{fijaPrevio.codigo}</strong> {dateTime(fijaPrevio.fecha)})</>
              : 'materiales establecidos en la plantilla'}. Son editables.
          </span>
        </div>
      )}

      <div className="form-row">
        <label>Productos solicitados</label>
        <div className="muted" style={{ fontSize: '.74rem', marginBottom: '.3rem' }}>
          Marcá los artículos a comprar e indicá la finalidad de cada uno. Los desmarcados quedan en la solicitud pero no se cotizan.
        </div>
        {/* Buscador SIEMPRE arriba: se pueden agregar todos los productos que haga falta (sin tope).
            Con el flujo de almacén, quien no es analista de Compras pide solo con nombre general. */}
        {soloNombreGeneral && (
          <div className="aviso info sm" style={{ marginBottom: '.5rem' }}>
            <span className="aviso-icono">ℹ</span>
            <div>Escribe lo que necesitas con un <strong>nombre general</strong> (ej. «TORNILLO 1/2»). No se guarda en el inventario: el analista de Compras le pone el nombre correcto al cargar la cotización.</div>
          </div>
        )}
        <div style={{ display: soloNombreGeneral ? 'none' : 'flex', gap: '.5rem', alignItems: 'center', marginBottom: '.5rem' }}>
          <SearchSelect
            style={{ flex: 1 }}
            value={prodSelectId}
            onChange={setProdSelectId}
            options={allProductos.map((p) => ({ value: p.id, label: `${p.sku} · ${p.nombre}` }))}
            placeholder="Buscar producto por nombre o SKU…"
            emptyText="Ningún producto coincide"
          />
          <button type="button" className="btn btn-ghost" onClick={addItem}>+ Añadir</button>
        </div>
        <div className="line-picker head" style={{ gridTemplateColumns: '30px minmax(0, 1.4fr) 180px 34px' }}>
          <div title="Comprar">✓</div>
          <div>Producto</div>
          <div>Cantidad</div>
          <div></div>
        </div>
        <div style={{ maxHeight: 300, overflowY: 'auto' }}>
          {items.map((it, idx) => {
            const comprar = it.comprar !== false;
            return (
            <div key={`${it.sku}-${idx}`} style={{ opacity: comprar ? 1 : 0.5, marginBottom: '.4rem' }}>
            <div className="line-picker" style={{ gridTemplateColumns: '30px minmax(0, 1.4fr) 180px 34px', marginBottom: 0 }}>
              <input
                type="checkbox"
                checked={comprar}
                title={comprar ? 'Se comprará' : 'No se comprará'}
                onChange={(e) => updateItem(idx, { comprar: e.target.checked })}
                style={{ alignSelf: 'center' }}
              />
              <div>
                <input className="input" style={{ fontSize: '.9rem' }} value={it.nombre}
                  onChange={(e) => updateItem(idx, { nombre: e.target.value.toUpperCase() })}
                  title={it.general
                    ? 'Nombre general (Compras fija el nombre de inventario al cotizar)'
                    : 'Editar nombre (se sincroniza con el inventario al guardar)'} />
                {it.general ? (
                  <div className="muted" style={{ fontSize: '.72rem' }}>
                    <span className="badge warning" style={{ fontSize: '.6rem', padding: '.02rem .3rem' }}>nombre general</span>{' '}
                    Compras fija el nombre de inventario al cotizar
                  </div>
                ) : (
                  <div className="muted mono" style={{ fontSize: '.72rem' }}>{it.sku}</div>
                )}
              </div>
              {/* Cantidad + unidad de medida del producto (KG, L, und…). */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '.35rem' }}>
                <input
                  className="input mono"
                  type="number"
                  min={0}
                  step="any"
                  style={{ flex: 1, minWidth: 0, fontSize: '1.1rem', fontWeight: 700, textAlign: 'center' }}
                  value={cantEdit[it.sku] ?? String(it.cantidad)}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setCantEdit((m) => ({ ...m, [it.sku]: raw }));
                    const n = Number(raw.replace(',', '.'));
                    if (raw !== '' && Number.isFinite(n) && n > 0) updateItem(idx, { cantidad: n });
                  }}
                  onBlur={() => {
                    const n = Number((cantEdit[it.sku] ?? String(it.cantidad)).replace(',', '.'));
                    const val = Number.isFinite(n) && n > 0 ? n : 1;
                    updateItem(idx, { cantidad: val });
                    setCantEdit((m) => ({ ...m, [it.sku]: String(val) }));
                  }}
                />
                {/* Unidad de medida editable (bulto, caja, KG, und…) con sugerencias del inventario. */}
                <input
                  className="input mono"
                  list="item-medidas"
                  style={{ width: 96, minWidth: 0, fontSize: '.78rem' }}
                  placeholder="unidad"
                  value={it.unidad ?? ''}
                  onChange={(e) => updateItem(idx, { unidad: e.target.value })}
                  title="Unidad de medida (bulto, caja, KG, und…)"
                />
              </div>
              <button
                type="button"
                className="rm"
                title="Quitar"
                onClick={() => removeItem(idx)}
              >
                ✕
              </button>
            </div>
            {/* Finalidad de la compra de este producto (solo si se va a comprar). */}
            {comprar && (
              <input
                className="input"
                style={{ marginLeft: 34, width: 'calc(100% - 34px)', fontSize: '.82rem' }}
                placeholder="Finalidad de este producto (¿para qué se compra?)"
                defaultValue={it.finalidad ?? ''}
                onChange={(e) => { finalidadRef.current[it.sku] = e.target.value; updateItem(idx, { finalidad: e.target.value }); }}
              />
            )}
            </div>
            );
          })}
          {/* Sugerencias de unidades de medida (del inventario) para los renglones de arriba. */}
          <datalist id="item-medidas">
            {medidas.map((u) => <option key={u} value={u} />)}
          </datalist>
        </div>

        <div style={{ marginTop: '.5rem' }}>
          {!soloNombreGeneral && <button type="button" className="btn btn-sm btn-ghost" onClick={() => setNuevoOpen((v) => !v)}>
            {nuevoOpen ? '× Cerrar' : flujoAlmacen ? '+ No está en inventario (pedir con nombre general)' : '+ Producto nuevo (no existe en inventario)'}
          </button>}
          {(nuevoOpen || soloNombreGeneral) && (
            <div className="card" style={{ padding: '.65rem', marginTop: '.4rem', display: 'grid', gap: '.5rem' }}>
              <div className="muted" style={{ fontSize: '.78rem' }}>
                {flujoAlmacen
                  ? <>Nombre general (Compras fija el nombre de inventario al cotizar). <strong>No se crea</strong> ningún producto en el inventario.</>
                  : 'Datos mínimos. Se crea en inventario y lo completás luego (stock, precio…).'}
              </div>
              <input
                className="input"
                placeholder={flujoAlmacen ? 'Nombre general de lo que se pide *' : 'Nombre del producto *'}
                value={nuevoNombre}
                onChange={(e) => setNuevoNombre(e.target.value.toUpperCase())}
              />

              {nuevoSimilares.length > 0 && (
                <div className="card" style={{ padding: '.6rem .8rem', borderColor: 'var(--warning)', background: 'var(--bg-1)' }}>
                  <div style={{ fontSize: '.86rem', fontWeight: 600, marginBottom: '.15rem' }}>
                    🔎 ¿Es este? {nuevoSimilares.length === 1 ? 'Ya existe un producto parecido en el inventario' : `Ya existen ${nuevoSimilares.length} productos parecidos en el inventario`}
                  </div>
                  {flujoAlmacen ? (
                    <div className="muted" style={{ fontSize: '.76rem', marginBottom: '.45rem' }}>
                      Si es el mismo, tocá <strong>«Es este»</strong>: se pide con el nombre exacto del inventario
                      y Compras lo liga a esa ficha al cotizar (no se crea un duplicado). Si es otro material,
                      seguí con tu nombre general.
                    </div>
                  ) : (
                  <div className="muted" style={{ fontSize: '.76rem', marginBottom: '.45rem' }}>
                    Antes de crear uno nuevo, fijate si es alguno de estos. Dos fichas del mismo material
                    parten el kardex y el costo promedio, y después nadie sabe cuál es el bueno. Si es el
                    mismo, usá <strong>«Usar este»</strong> y va directo a la solicitud. Si de verdad es otro
                    material, tocá <strong>«Crear»</strong> otra vez y sigue.
                  </div>
                  )}
                  <div className="table-wrap">
                    <table className="table" style={{ fontSize: '.8rem' }}>
                      <thead><tr><th>SKU</th><th>Producto</th><th>Almacén</th><th /></tr></thead>
                      <tbody>
                        {nuevoSimilares.map(({ producto: sp, nivel }) => (
                          <tr key={sp.id}>
                            <td className="mono">{sp.sku}</td>
                            <td>
                              <strong>{sp.nombre}</strong>
                              {nivel === 'exacto' && (
                                <span className="badge" style={{ marginLeft: '.35rem', color: 'var(--danger)', borderColor: 'var(--danger)' }}>mismo nombre</span>
                              )}
                              <div className="muted" style={{ fontSize: '.72rem' }}>
                                {sp.categoria ?? '—'} · {sp.unidad ?? '—'}
                                {sp.estado !== 'activo' && (
                                  <span className="badge" style={{ marginLeft: '.35rem', color: 'var(--warning)', borderColor: 'var(--warning)' }}>dado de baja</span>
                                )}
                              </div>
                            </td>
                            <td className="mono" style={{ fontSize: '.74rem' }}>
                              {sp.almacen ? sp.almacen : <span className="dim">sin ubicación</span>}
                            </td>
                            <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                              {/* Una ficha dada de baja no se puede pedir: hay que reactivarla
                                  primero desde Inventario, así que acá no se ofrece el atajo. */}
                              {sp.estado === 'activo' ? (
                                <button type="button" className="btn btn-sm" onClick={() => (soloNombreGeneral ? usarNombreDelInventario(sp) : usarExistente(sp))}
                                  title={soloNombreGeneral ? 'Pedirlo con el nombre exacto de este producto del inventario' : 'Agregar este producto a la solicitud en vez de crear uno nuevo'}>
                                  {soloNombreGeneral ? 'Es este' : 'Usar este'}
                                </button>
                              ) : (
                                <span className="dim" style={{ fontSize: '.72rem' }} title="Reactivalo desde Inventario y después pedilo">
                                  reactivar en Inventario
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {flujoAlmacen ? (
                <>
                  <div className="form-grid">
                    <input className="input mono" type="number" min={0} step="any" value={generalCant}
                      onChange={(e) => setGeneralCant(e.target.value)} placeholder="Cantidad *" aria-label="Cantidad"
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); agregarNombreGeneral(); } }} />
                    <select className="select" value={nuevoUnidad} onChange={(e) => setNuevoUnidad(e.target.value)} aria-label="Unidad">
                      {!medidas.includes(nuevoUnidad) && nuevoUnidad && <option value={nuevoUnidad}>{nuevoUnidad}</option>}
                      {medidas.map((u) => <option key={u} value={u}>{u}</option>)}
                    </select>
                  </div>
                  <div>
                    <button type="button" className="btn btn-sm btn-primary" onClick={() => agregarNombreGeneral()}
                      disabled={!nuevoNombre.trim()}>
                      Añadir a la solicitud con nombre general
                    </button>
                  </div>
                </>
              ) : (
              <>
              <div className="form-grid">
                <div>
                  <SearchSelect allowCreate options={opcionesCat} value={nuevoCategoria}
                    onChange={(v) => setNuevoCategoria(v.toUpperCase())}
                    placeholder="Categoría * (buscá por nombre, código o producto, o escribí una nueva)"
                    emptyText="Ninguna categoría coincide" />
                  <small className="hint muted" style={{ fontSize: '.72rem' }}>Define el código: PLOMERIA → PLO-044.</small>
                </div>
                <select className="select" value={nuevoUnidad} onChange={(e) => setNuevoUnidad(e.target.value)}>
                  {!medidas.includes(nuevoUnidad) && nuevoUnidad && <option value={nuevoUnidad}>{nuevoUnidad}</option>}
                  {medidas.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
              <small className="hint muted" style={{ fontSize: '.72rem' }}>
                El almacén no se elige acá: se define al <strong>recibir la mercancía</strong>, desde Inventario.
              </small>
              <div>
                <button type="button" className="btn btn-sm btn-primary" onClick={crearProductoNuevo}
                  disabled={creandoNuevo || !nuevoNombre.trim() || !nuevoCategoria.trim()}>
                  {creandoNuevo
                    ? 'Creando…'
                    : nuevoSimilares.length && avisadoPara !== normalizarNombre(nuevoNombre)
                      ? 'Crear igual (hay parecidos)'
                      : 'Crear y añadir a la solicitud'}
                </button>
              </div>
              </>
              )}
            </div>
          )}
        </div>
      </div>

      <label className="card" style={{ display: 'flex', alignItems: 'center', gap: '.6rem', margin: '0 0 .8rem', padding: '.6rem .8rem', cursor: 'pointer', borderColor: urgente ? 'var(--danger)' : 'var(--border)', background: urgente ? 'rgba(239,68,68,.08)' : undefined }}>
        <input type="checkbox" checked={urgente} onChange={(e) => setUrgente(e.target.checked)} />
        <span style={{ fontWeight: 700, color: urgente ? 'var(--danger)' : undefined }}>🚨 ORDEN: URGENTE</span>
        <span className="muted" style={{ fontSize: '.78rem', fontWeight: 400 }}>Marca la orden como prioritaria (se refleja en el PDF y en toda la trazabilidad).</span>
      </label>

      <div className="form-row">
        <label>Nota del analista <span style={{ color: 'var(--danger)' }}>*</span> <span className="muted" style={{ fontWeight: 400 }}>· la ve Tesorería al pagar</span></label>
        {/* `defaultValue=""` borraba la nota en cada edición: el guardado lee el
            DOM, así que el campo vacío se escribía sobre lo que había. La nota
            suele traer el respaldo de quién pidió el material. Obligatoria desde
            el 12-10-2026: Tesorería paga sabiendo qué es y para quién. */}
        <textarea
          className="textarea"
          required
          placeholder="Qué se pide y para quién, ej.: equipo switch solicitado por Joel, técnico de las cámaras, para el cableado de las oficinas nuevas"
          ref={notaRef}
          defaultValue={orden?.notas ?? ''}
          onChange={(e) => setNotaOp(e.target.value)}
        />
      </div>

      <div className="form-row" style={{ marginTop: '.2rem' }}>
        <label>Imágenes de referencia <span className="muted" style={{ fontWeight: 400 }}>(hasta {MAX_IMAGENES_OP} · opcional)</span></label>
        <input type="file" accept="image/*" multiple className="input" disabled={totalImg >= MAX_IMAGENES_OP} onChange={(e) => { agregarImagenes(e.target.files); e.target.value = ''; }} />
        {/* Imágenes que ya tenía la OP (en edición): se pueden quitar. */}
        {totalImg > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.45rem', marginTop: '.45rem' }}>
            <ImagenesSolicitud imagenes={imagenesExist.filter((a) => !imagenesQuitar.includes(a.path))}
              quitar={(path) => setImagenesQuitar((p) => [...p, path])} />
            <ImagenesPorSubir archivos={imagenes} quitar={(i) => setImagenes((prev) => prev.filter((_, k) => k !== i))} />
          </div>
        )}
        <small className="hint muted">Fotos del repuesto/modelo a comprar (máx. {MAX_IMAGENES_OP}). Se adjuntan a la orden y quedan en su trazabilidad.</small>
      </div>

      <p className="hint muted" style={{ fontSize: '.78rem', marginTop: '.75rem' }}>
        El precio lo fijará el proveedor al cargar su oferta. La solicitud queda sin monto hasta entonces.
      </p>
    </Modal>
  );
}

/* ─────────────────────────────────────────────
   Modal: Catálogos de pedidos (switch Clasificación / Unidad solicitante)
   Agregar · filtrar · editar · habilitar/deshabilitar.
   ───────────────────────────────────────────── */
const CATALOGO_TABS: { key: ScopeCatalogoPedido; label: string; singular: string; placeholder: string }[] = [
  { key: 'unidad_solicitante', label: 'Unidad solicitante', singular: 'unidad solicitante', placeholder: 'Gerencia, Taller, Mina…' },
  { key: 'servicio_categoria', label: 'Categorías de servicio', singular: 'categoría de servicio', placeholder: 'Recarga de gas, Mantenimiento…' },
  { key: 'servicio_tipo', label: 'Tipos de servicio', singular: 'tipo de servicio', placeholder: 'Recarga 20kg, Cambio de aceite…' },
];

function CatalogoPedidosModal({ actor, onClose }: { actor: string; onClose: () => void }) {
  const [tab, setTab] = useState<ScopeCatalogoPedido>('unidad_solicitante');
  const [items, setItems] = useState<CatalogoPedido[]>([]);
  const [filtro, setFiltro] = useState('');
  const [nombre, setNombre] = useState('');
  const [edit, setEdit] = useState<{ id: string; nombre: string } | null>(null);
  const [borrar, setBorrar] = useState<CatalogoPedido | null>(null);
  const [busy, setBusy] = useState(false);

  const cargar = useCallback(async () => {
    try { setItems(await listCatalogoPedido(tab)); }
    catch (e) { toast(textoDeError(e, 'No se pudo cargar'), 'error'); }
  }, [tab]);
  useEffect(() => { void cargar(); }, [cargar]);
  useEffect(() => { setNombre(''); setFiltro(''); setEdit(null); }, [tab]);
  // Realtime: si otro usuario (o el form de OP / Salidas) agrega una unidad, se refleja al instante.
  useRealtime(['catalogos_pedido'], () => { void cargar(); });

  const meta = CATALOGO_TABS.find((t) => t.key === tab)!;
  const filtrados = items.filter((i) => i.nombre.toLowerCase().includes(filtro.trim().toLowerCase()));

  async function agregar() {
    if (!nombre.trim()) { toast('Escribí el nombre', 'error'); return; }
    setBusy(true);
    try {
      await crearCatalogoPedido(tab, nombre, actor);
      setNombre('');
      await cargar();
      toast('Agregado', 'success');
    } catch (e) { toast(textoDeError(e, 'No se pudo agregar'), 'error'); }
    finally { setBusy(false); }
  }
  async function guardarEdit() {
    if (!edit || !edit.nombre.trim()) { toast('Indicá el nombre', 'error'); return; }
    setBusy(true);
    try { await actualizarCatalogoPedido(edit.id, edit.nombre); setEdit(null); await cargar(); }
    catch (e) { toast(textoDeError(e, 'No se pudo guardar'), 'error'); }
    finally { setBusy(false); }
  }
  async function toggle(it: CatalogoPedido) {
    try { await setEstadoCatalogoPedido(it.id, it.estado === 'activo' ? 'inactivo' : 'activo'); await cargar(); }
    catch (e) { toast(textoDeError(e, 'No se pudo cambiar'), 'error'); }
  }
  async function eliminar() {
    const it = borrar;
    if (!it) return;
    setBorrar(null);
    try { await eliminarCatalogoPedido(it.id); await cargar(); toast('Eliminado', 'success'); }
    catch (e) { toast(textoDeError(e, 'No se pudo eliminar'), 'error'); }
  }

  return (
    <Modal title="📒 Categorías de pedidos" size="lg" onClose={onClose} footer={<button className="btn btn-primary" onClick={onClose}>Cerrar</button>}>
      <div className="view-toggle" role="tablist" style={{ marginBottom: '.8rem', marginLeft: 0 }}>
        {CATALOGO_TABS.map((t) => (
          <button key={t.key} type="button" className={tab === t.key ? 'active' : ''} onClick={() => setTab(t.key)}>{t.label}</button>
        ))}
      </div>

      <div className="card" style={{ marginBottom: '1rem' }}>
        <div className="card-title"><span>Agregar {meta.singular}</span></div>
        <div style={{ display: 'flex', gap: '.5rem', alignItems: 'flex-end' }}>
          <input
            className="input"
            style={{ flex: 1 }}
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            placeholder={meta.placeholder}
            autoFocus
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void agregar(); } }}
          />
          <button className="btn btn-primary" onClick={() => void agregar()} disabled={busy}>+ Agregar</button>
        </div>
      </div>

      <input
        className="input"
        placeholder={`Buscar ${meta.singular}…`}
        value={filtro}
        onChange={(e) => setFiltro(e.target.value)}
        style={{ marginBottom: '.5rem' }}
      />

      <div className="table-wrap" style={{ maxHeight: 360, overflowY: 'auto' }}>
        <table className="table">
          <thead><tr><th>{meta.label}</th><th>Estado</th><th></th></tr></thead>
          <tbody>
            {!filtrados.length && <tr><td colSpan={3} className="muted" style={{ textAlign: 'center', padding: '1rem' }}>Sin resultados.</td></tr>}
            {filtrados.map((it) => (
              <tr key={it.id} style={{ opacity: it.estado === 'activo' ? 1 : 0.55 }}>
                <td>{it.nombre}</td>
                <td>{it.estado === 'activo' ? '🟢 Activo' : '⚪ Inactivo'}</td>
                <td className="actions" style={{ whiteSpace: 'nowrap' }}>
                  <button className="btn btn-sm btn-ghost" onClick={() => setEdit({ id: it.id, nombre: it.nombre })}>✎ Editar</button>
                  <button className="btn btn-sm btn-ghost" onClick={() => void toggle(it)}>{it.estado === 'activo' ? 'Deshabilitar' : 'Habilitar'}</button>
                  <button className="btn btn-sm btn-ghost" style={{ color: 'var(--danger)' }} onClick={() => setBorrar(it)} title="Eliminar definitivamente">🗑 Eliminar</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {edit && (
        <Modal title={`Editar ${meta.singular}`} size="md" onClose={() => setEdit(null)} footer={
          <>
            <button className="btn btn-ghost" onClick={() => setEdit(null)} disabled={busy}>Cancelar</button>
            <button className="btn btn-primary" onClick={() => void guardarEdit()} disabled={busy}>Guardar</button>
          </>
        }>
          <div className="form-row">
            <label>Nombre</label>
            <input className="input" autoFocus value={edit.nombre} onChange={(e) => setEdit({ ...edit, nombre: e.target.value })}
              onKeyDown={(e) => { if (e.key === 'Enter') void guardarEdit(); }} />
          </div>
        </Modal>
      )}

      {borrar && (
        <ConfirmDialog
          title={`Eliminar ${meta.singular}`}
          message={`¿Eliminar definitivamente «${borrar.nombre}» del catálogo? Esta acción no se puede deshacer.`}
          confirmText="Eliminar"
          danger
          onCancel={() => setBorrar(null)}
          onConfirm={() => void eliminar()}
        />
      )}
    </Modal>
  );
}

/* ─────────────────────────────────────────────
   Modal: Captura de motivo (rechazo / cancelación / desistimiento)
   ───────────────────────────────────────────── */
interface MotivoModalProps {
  title: string;
  confirmText: string;
  label: string;
  intro?: string;
  placeholder?: string;
  danger?: boolean;
  /** Si se indica, antes de ejecutar muestra un «¿Seguro?» con este mensaje. */
  confirmMessage?: string;
  onClose: () => void;
  onConfirm: (motivo: string) => void | Promise<void>;
}
function MotivoModal({
  title,
  confirmText,
  label,
  intro,
  placeholder,
  danger,
  confirmMessage,
  onClose,
  onConfirm,
}: MotivoModalProps) {
  const [motivo, setMotivo] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmar, setConfirmar] = useState(false);

  async function ejecutar() {
    setConfirmar(false);
    setSubmitting(true);
    try {
      await onConfirm(motivo.trim());
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>Cancelar</button>
          <button
            className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`}
            disabled={submitting || !motivo.trim()}
            onClick={() => { if (confirmMessage) setConfirmar(true); else void ejecutar(); }}
          >
            {confirmText}
          </button>
        </>
      }
    >
      {intro && <p className="hint muted">{intro}</p>}
      <div className="form-row">
        <label>{label}</label>
        <textarea
          className="textarea"
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          placeholder={placeholder}
          required
        />
      </div>
      {confirmar && (
        <ConfirmDialog
          title={title}
          message={confirmMessage as string}
          confirmText={confirmText}
          danger
          onConfirm={() => void ejecutar()}
          onCancel={() => setConfirmar(false)}
        />
      )}
    </Modal>
  );
}

/* ─────────────────────────────────────────────
   Modal: Comparativa histórica de precios por SKU (FASE 1)
   ───────────────────────────────────────────── */
interface HistoricoPreciosModalProps {
  sku: string;
  nombre: string;
  onClose: () => void;
}
function HistoricoPreciosModal({ sku, nombre, onClose }: HistoricoPreciosModalProps) {
  const [rows, setRows] = useState<PrecioHistorico[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getHistoricoPreciosPorSku(sku)
      .then((r) => {
        if (!cancelled) setRows(r);
      })
      .catch((e) => {
        if (!cancelled) setErr(textoDeError(e, 'Error'));
      });
    return () => {
      cancelled = true;
    };
  }, [sku]);

  // Agrupar por proveedor y calcular min/promedio/max.
  const resumen = useMemo(() => {
    if (!rows) return [];
    const grupos = new Map<string, { nombre: string; precios: number[] }>();
    rows.forEach((r) => {
      const g = grupos.get(r.proveedor_id) ?? { nombre: r.proveedor_nombre, precios: [] };
      g.precios.push(r.precio);
      grupos.set(r.proveedor_id, g);
    });
    return Array.from(grupos.entries()).map(([id, g]) => {
      const min = Math.min(...g.precios);
      const max = Math.max(...g.precios);
      const avg = g.precios.reduce((a, b) => a + b, 0) / g.precios.length;
      return { id, nombre: g.nombre, min, max, avg, n: g.precios.length };
    });
  }, [rows]);

  return (
    <Modal
      title={`Histórico de precios · ${sku}`}
      size="lg"
      onClose={onClose}
      footer={<button className="btn btn-ghost" onClick={onClose}>Cerrar</button>}
    >
      <p className="hint muted">{nombre}</p>
      {err && (
        <div className="card" style={{ borderColor: 'var(--danger)' }}>
          <strong>Error:</strong> {err}
        </div>
      )}
      {!rows && !err && <CargaModulo tipo="tabla" etiqueta={"Cargando…"} />}
      {rows && rows.length === 0 && (
        <EmptyState message="No hay órdenes anteriores con este SKU." icon="◇" />
      )}
      {rows && rows.length > 0 && (
        <>
          <h4 style={{ marginTop: '1rem' }}>Resumen por proveedor</h4>
          <div className="table-wrap">
          <table className="items-table">
            <thead>
              <tr>
                <th>Proveedor</th>
                <th className="num">Mín</th>
                <th className="num">Promedio</th>
                <th className="num">Máx</th>
                <th className="num">Compras</th>
              </tr>
            </thead>
            <tbody>
              {resumen.map((r) => (
                <tr key={r.id}>
                  <td>{r.nombre}</td>
                  <td className="num">{money(r.min)}</td>
                  <td className="num">{money(r.avg)}</td>
                  <td className="num">{money(r.max)}</td>
                  <td className="num">{r.n}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>

          <h4 style={{ marginTop: '1.25rem' }}>Detalle</h4>
          <div className="table-wrap">
          <table className="items-table">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Orden</th>
                <th>Proveedor</th>
                <th>Estado</th>
                <th className="num">Cantidad</th>
                <th className="num">Precio</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={`${r.codigo_orden}-${i}`}>
                  <td className="muted" style={{ fontSize: '.82rem' }}>{dateTime(r.fecha)}</td>
                  <td className="mono">{r.codigo_orden}</td>
                  <td>{r.proveedor_nombre}</td>
                  <td><EstadoBadge estado={r.estado_orden} /></td>
                  <td className="num">{num(r.cantidad)}</td>
                  <td className="num">{money(r.precio)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </>
      )}
    </Modal>
  );
}
