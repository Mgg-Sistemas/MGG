import { useEffect, useMemo, useState } from 'react';
import { Modal } from '@/shared/ui/Modal';
import { toast } from '@/shared/ui/Toast';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import { debeSincronizarOcAlEditarOferta, ordenDeOfertas, avisoProveedoresOcultos } from './ordenDeOfertas';
import { ConversorBcv } from '@/shared/ui/ConversorBcv';
import { notify } from '@/shared/lib/notify';
import { money } from '@/shared/lib/format';
import { textoDeError } from '@/shared/lib/errores';
import { limpiarMontoEs, montoAStrEs, parseMontoEs } from '@/shared/lib/montoEs';
import { PREFIJOS_RIF, normalizarRif, partirRif } from '@/shared/lib/rif';
import type { ItemOrden, Orden, OrigenProveedor, Proveedor, OfertaDetalle, CostoLogistico, OfertaProveedor, Producto, MonedaCotizacion } from '@/shared/lib/types';
import { AgregarProductoCompra } from './AgregarProductoCompra';
import { CamposCreditoForm, validarCamposCredito } from './CamposCreditoForm';
import { normalizarCreditoDetalle } from './creditoVencimiento';
import { crearOferta, actualizarOferta, revisarCambioProveedorOferta, subirAdjuntosOferta, adjuntosDeOferta, CONDICIONES_PAGO, descuentoEfectivo, ligarRenglonesAInventario, type EditarOfertaInput } from './ofertas.repository';
import { resincronizarOcDesdeOferta, listSubOcs, listProductosActivos } from './pedidos.repository';
import { errorMotivoProveedorOferta } from './proveedorOfertaAceptada';
import { useOrdenEnFlujoNuevo } from './revisionAlmacen.repository';
import { parecidosAntesDeCrear, planFichas, type DestinoRenglon, type EleccionNombreInventario, type ModoNombreInventario } from './nombreInventario';
import type { Duplicado } from '@/modules/inventario/duplicados';
import { skuOGuion } from './renglonVisible';
import { getCategorias, getUnidades } from '@/modules/inventario/inventario.repository';
import { opcionesCategoria } from '@/modules/inventario/opcionesCategoria';
import { fijarActividadTextoProveedor } from '@/modules/proveedores/actividades.repository';
import { ivaDesdePorcentaje, porcentajeDesdeIva, totalDesdePartes } from './impuestosOc';
import { getStatsForProveedores, type ProveedorStats } from './evaluaciones.repository';
import { insert as crearProveedor } from '@/modules/proveedores/proveedores.repository';
import { cantidadCompraPara, cantidadEnUso, costoPorUnidadDeUso, factorDe, normalizarUnidad, pideFactor, usaUnidadCompra } from './unidadCompra';
import { contextoPresentaciones, recordarPresentaciones, sugerirPara } from './presentaciones.repository';
import { bsDesdeUsdBcv, factorEuroAUsdBcv, monedaDesdeUsdBcv, usdBcvDesdeMoneda } from './cotizacionMoneda';
import { getBinance3, getTasaHoy, getTasasMercado } from '@/modules/tesoreria/tasas.repository';
import { SelectorTasaCotizacion } from './SelectorTasaCotizacion';
import {
  calcularMontoBs, configTipoTasa, formatearBs, formatearNumeroEs, monedaBaseDeTipoTasa,
  normalizarTipoTasa, tasaSugeridaPorTipo,
  type TasasReferenciaCotizacion, type TipoTasaCotizacion,
} from './tasaCotizacion';

/** Estrellas ★ según un promedio 1–5. */
function estrellas(avg: number): string {
  const full = Math.round(avg);
  return '★★★★★'.slice(0, full) + '☆☆☆☆☆'.slice(0, 5 - full);
}

interface Props {
  orden: Orden;
  proveedores: Proveedor[];
  proveedoresYaOfertados: Set<string>;
  registradoPorEmail: string;
  /** Si se pasa, el modal edita esa oferta (proveedor fijo) en vez de crear una nueva. */
  ofertaEdit?: OfertaProveedor | null;
  /** Si se pasa, la oferta nueva solo cotiza estos SKU (los productos que quedaron pendientes
   *  por asignar en una compra multiproveedor). Sin filtro, se cotizan todos los de la OP. */
  soloSkus?: Set<string> | null;
  onClose: () => void;
  onCreated: () => void;
}

interface FormItem extends ItemOrden {
  precio: number;       // precio unitario a tasa BCV
  precio_usd: number;   // precio unitario en divisa efectivo (USD)
  precioStr: string;    // texto crudo del precio BCV (permite escribir "." o "," decimal)
  precioUsdStr: string; // texto crudo del precio USD
  _rid: string;         // id local estable (las variantes comparten SKU)
  _variante?: boolean;  // true = renglón agregado como marca/variante extra
  _agregado?: boolean;  // true = producto sumado en esta edición (se puede quitar)
  /** Lo pedido en UNIDAD DE USO: al cambiar la unidad de compra, la cantidad se recalcula desde acá. */
  _usoPedido: number;
  /** El usuario ya eligió la unidad de compra de este renglón: no se pisa con la sugerencia. */
  _ucTocada?: boolean;
  /** «Se guarda en inventario como» (flujo de revisión de almacén). Falta = dejar como viene. */
  _inv?: EleccionNombreInventario;
}

let _ridSeq = 0;
const nextRid = () => `r${++_ridSeq}`;

// El PRECIO UNITARIO conserva hasta 4 decimales: un proveedor puede cotizar 10,2648 y, a 2 decimales,
// cantidad × precio ya no daba el total de la oferta (105 × 10,26 = 1.077,30 contra 1.077,80).
const round4 = (n: number) => Math.round((Number(n) || 0) * 10000) / 10000;
// Muestra vacío cuando el número es 0 (así no aparece el "0" que estorba al escribir).
// Los precios unitarios se muestran con hasta 4 decimales (sin colas largas tipo 6.7138554…).
const numToStr = (n: number) => (n > 0 ? montoAStrEs(round4(n)) : '');
// Deja solo dígitos, punto y coma tal como se escriben (1.234,56 · 1234,56 · 6.5); la lectura decide cuál es el decimal.
const sanitizeDecimal = (s: string) => limpiarMontoEs(s);
// Convierte el texto (con "." o "," y miles) a número ≥ 0, SIN redondear.
const parseDecimal = (s: string) => Math.max(0, parseMontoEs(s));

/**
 * Celda «Se guarda en inventario como» de un renglón (flujo de revisión de almacén).
 * Dejar como viene (por defecto) · Cambiar: elegir un producto del inventario o
 * escribir otro nombre. Si hace falta ficha nueva, pide categoría y unidad.
 */
function CeldaNombreInventario({
  item, destino, fichaActual, parecidos, opcionesProductos, opcionesCategorias, unidades, onChange,
}: {
  item: ItemOrden & { _inv?: EleccionNombreInventario };
  destino: DestinoRenglon | undefined;
  fichaActual: Producto | undefined;
  /** «¿Es este?»: productos del inventario parecidos al nombre de la ficha nueva. */
  parecidos?: Duplicado<Producto>[];
  opcionesProductos: { value: string; label: string; hint?: string }[];
  opcionesCategorias: { value: string; label: string; hint?: string; keywords?: string[] }[];
  unidades: string[];
  onChange: (patch: Partial<EleccionNombreInventario>) => void;
}) {
  const e = item._inv;
  const modo: ModoNombreInventario = e?.modo ?? 'como_viene';
  const unidad = e?.unidad ?? item.unidad ?? '';
  const chico = { fontSize: '.78rem' } as const;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '.25rem' }}>
      <select className="select" style={chico} value={modo}
        onChange={(ev) => onChange({ modo: ev.target.value as ModoNombreInventario })}>
        <option value="como_viene">Dejar como viene</option>
        <option value="existente">Cambiar · elegir del inventario</option>
        <option value="nuevo">Cambiar · escribir otro nombre</option>
      </select>
      {modo === 'existente' && (
        <SearchSelect value={e?.productoId ?? ''} onChange={(v) => onChange({ productoId: v || null })}
          options={opcionesProductos} placeholder="Buscar producto del inventario…" emptyText="Ningún producto coincide" />
      )}
      {modo === 'nuevo' && (
        <input className="input" style={chico} placeholder="Nombre con que se guarda *"
          value={e?.nombre ?? ''} onChange={(ev) => onChange({ nombre: ev.target.value.toUpperCase() })} />
      )}
      {destino?.tipo === 'igual' && (
        <small style={{ ...chico, color: 'var(--success)' }}>
          ✓ {fichaActual ? <>{fichaActual.nombre} <span className="mono muted">{fichaActual.sku}</span></> : item.nombre}
        </small>
      )}
      {destino?.tipo === 'ficha' && (
        <small style={{ ...chico, color: 'var(--success)' }}>
          ✓ Entra a <strong>{destino.ficha.nombre}</strong> <span className="mono muted">{destino.ficha.sku}</span>
          {destino.ficha.unidad && item.unidad && destino.ficha.unidad !== item.unidad ? <span className="muted"> · en {destino.ficha.unidad}</span> : null}
        </small>
      )}
      {destino?.tipo === 'incompleto' && (
        <small style={{ ...chico, color: 'var(--warning)' }}>⚠️ {destino.falta[0].toUpperCase() + destino.falta.slice(1)}.</small>
      )}
      {destino?.tipo === 'crear' && (
        <>
          {!!parecidos?.length && (
            <div style={{ border: '1px solid var(--warning)', borderRadius: 6, padding: '.3rem .4rem', background: 'var(--bg-1)' }}>
              <div style={{ ...chico, fontWeight: 700, color: 'var(--warning)' }}>🔎 ¿Es este? Ya hay {parecidos.length === 1 ? 'uno parecido' : `${parecidos.length} parecidos`} en el inventario</div>
              {parecidos.map(({ producto: p }) => (
                <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '.3rem', marginTop: '.2rem' }}>
                  <span style={{ ...chico, flex: 1 }}>{p.nombre} <span className="mono muted">{p.sku}</span>{p.unidad ? <span className="muted"> · {p.unidad}</span> : null}</span>
                  <button type="button" className="btn btn-xs btn-primary" title="Guardar este renglón con ese producto del inventario (no crea uno nuevo)"
                    onClick={() => onChange({ modo: 'existente', productoId: p.id })}>Es este</button>
                </div>
              ))}
              <small className="muted" style={{ fontSize: '.7rem' }}>Si es otro material, sigue abajo y se crea la ficha nueva.</small>
            </div>
          )}
          <small style={chico}>＋ Ficha nueva: <strong>{destino.nombre}</strong></small>
          <SearchSelect allowCreate value={e?.categoria ?? ''} onChange={(v) => onChange({ categoria: v.toUpperCase() })}
            options={opcionesCategorias} placeholder="Categoría * (define el código)" emptyText="Ninguna categoría coincide" />
          <select className="select" style={chico} value={unidad} onChange={(ev) => onChange({ unidad: ev.target.value })}>
            {!unidad && <option value="">— unidad —</option>}
            {unidad && !unidades.includes(unidad) && <option value={unidad}>{unidad}</option>}
            {unidades.map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
          {destino.falta && <small style={{ ...chico, color: 'var(--warning)' }}>⚠️ {destino.falta[0].toUpperCase() + destino.falta.slice(1)}.</small>}
        </>
      )}
    </div>
  );
}

export function AgregarOfertaModal({
  orden,
  proveedores,
  proveedoresYaOfertados,
  registradoPorEmail,
  ofertaEdit,
  soloSkus,
  onClose,
  onCreated,
}: Props) {
  const isEdit = !!ofertaEdit;
  const esServicio = orden.clase === 'servicio';
  // Las ofertas de una sub-OC multiproveedor viven en su orden madre: es donde el
  // panel comparativo las busca, así que es donde hay que guardarlas.
  const ordenOfertas = ordenDeOfertas(orden);
  const provEdit = ofertaEdit ? proveedores.find((p) => p.id === ofertaEdit.proveedor_id) : undefined;
  const opcionesProveedor = useMemo(
    () => proveedores.filter((p) => p.estado === 'activo' && !proveedoresYaOfertados.has(p.id)),
    [proveedores, proveedoresYaOfertados]
  );
  // Quiénes quedaron fuera del selector y por qué, para decirlo en vez de esconderlo.
  const avisoOcultos = useMemo(
    () => avisoProveedoresOcultos(proveedores, proveedoresYaOfertados),
    [proveedores, proveedoresYaOfertados]
  );
  // En edición: activos + el proveedor actual (aunque esté inactivo), sin duplicar.
  const opcionesProveedorEdit = useMemo(() => {
    const out = proveedores.filter((p) => p.estado === 'activo');
    if (provEdit && !out.some((p) => p.id === provEdit.id)) out.unshift(provEdit);
    return out.sort((a, b) => a.razon_social.localeCompare(b.razon_social, 'es'));
  }, [proveedores, provEdit]);

  // Modo proveedor: si el checkbox está activo, se crea uno nuevo en línea.
  const [nuevoProveedor, setNuevoProveedor] = useState(false);
  const [proveedorId, setProveedorId] = useState<string>(ofertaEdit?.proveedor_id ?? opcionesProveedor[0]?.id ?? '');
  // Oferta ACEPTADA a la que se le corrige el proveedor: el cambio pasa también a su orden
  // (proveedorOfertaAceptada.ts) y el motivo es obligatorio.
  const [motivoCambioProv, setMotivoCambioProv] = useState('');
  const cambiaProvAceptada = !!ofertaEdit && ofertaEdit.estado === 'aceptada' && !!proveedorId && proveedorId !== ofertaEdit.proveedor_id;

  // Campos del proveedor nuevo (cuando nuevoProveedor=true)
  const [provRazon, setProvRazon] = useState('');
  const [provRif, setProvRif] = useState('');
  const [provTelefono, setProvTelefono] = useState('');
  const [provEmail, setProvEmail] = useState('');
  const [provDireccion, setProvDireccion] = useState('');
  const [provOrigen, setProvOrigen] = useState<OrigenProveedor>('nacional');
  const rifPartes = partirRif(provRif);
  // Actividad económica del proveedor en TEXTO LIBRE (14-10-2026, segunda vuelta): se
  // escribe en la cotización, es OPCIONAL y queda en la ficha del proveedor (columna
  // actividad_economica_texto). Sin desplegable hasta que la administración pase el catálogo.
  const proveedorElegido = proveedores.find((p) => p.id === (proveedorId || ofertaEdit?.proveedor_id));
  const idElegido = proveedorElegido?.id;
  const actividadTextoGuardada = proveedorElegido?.actividad_economica_texto ?? '';
  const [provActividadTexto, setProvActividadTexto] = useState<string>(actividadTextoGuardada);
  useEffect(() => { if (!nuevoProveedor) setProvActividadTexto(actividadTextoGuardada); }, [idElegido, actividadTextoGuardada, nuevoProveedor]);
  /** Deja la actividad (texto) en la ficha del proveedor si cambió; no tumba la oferta si falla. */
  async function guardarActividadTextoEn(provId: string, guardada: string) {
    const nuevo = provActividadTexto.trim().toUpperCase();
    if (nuevo === (guardada ?? '').trim().toUpperCase()) return;
    try { await fijarActividadTextoProveedor(provId, nuevo || null); }
    catch (e) { toast(textoDeError(e, 'No se pudo guardar la actividad económica del proveedor'), 'error'); }
  }

  // Calificación histórica de los proveedores (se guarda al finalizar cada pedido).
  const [stats, setStats] = useState<Map<string, ProveedorStats>>(new Map());
  useEffect(() => {
    const ids = opcionesProveedor.map((p) => p.id);
    if (!ids.length) return;
    getStatsForProveedores(ids).then(setStats).catch(() => setStats(new Map()));
  }, [opcionesProveedor]);
  const statSel = !nuevoProveedor ? stats.get(proveedorId) : undefined;

  // Tasa de trabajo de la cotización (Dólar BCV · Euro BCV · USDT / Paralelo · Tasa acordada).
  // El valor de cálculo/persistencia sigue siendo USD a BCV; EUR convierte lo que se escribe
  // y toda la cotización muestra siempre su conversión en Bolívares según la tasa elegida.
  const cotizacionGuardada = ofertaEdit?.detalle?.cotizacion ?? null;
  const [tipoTasa, setTipoTasa] = useState<TipoTasaCotizacion>(() =>
    normalizarTipoTasa(cotizacionGuardada?.tipo_tasa, cotizacionGuardada?.moneda),
  );
  const monedaCot: MonedaCotizacion = monedaBaseDeTipoTasa(tipoTasa);
  const cfgTasa = configTipoTasa(tipoTasa);
  const [tasasCot, setTasasCot] = useState({
    tasa_usd_bcv: cotizacionGuardada?.tasa_usd_bcv ?? null,
    tasa_eur_bcv: cotizacionGuardada?.tasa_eur_bcv ?? null,
  });
  const [tasaUsdtRef, setTasaUsdtRef] = useState<number>(Number(cotizacionGuardada?.tasa_usdt) || 0);
  const [tasaAplicada, setTasaAplicada] = useState<number>(() => {
    const guardada = Number(cotizacionGuardada?.tasa_aplicada) || 0;
    if (guardada > 0) return guardada;
    if (cotizacionGuardada?.moneda === 'EUR') return Number(cotizacionGuardada?.tasa_eur_bcv) || 0;
    return Number(cotizacionGuardada?.tasa_usd_bcv) || 0;
  });
  const [tasaAcordadaManual, setTasaAcordadaManual] = useState<number>(
    cotizacionGuardada?.tipo_tasa === 'acordada' ? (Number(cotizacionGuardada.tasa_aplicada) || 0) : 0,
  );
  useEffect(() => {
    let vivo = true;
    Promise.all([
      getTasaHoy().catch(() => null),
      getBinance3().catch(() => null),
      getTasasMercado().catch(() => null),
    ]).then(([t, bin, merc]) => {
      if (!vivo) return;
      const usdVal = Number(t?.usd ?? merc?.bcvUsd) || 0;
      const eurVal = Number(t?.eur) || 0;
      const usdtVal = Number(bin?.promedio ?? merc?.usdtVes ?? bin?.sell ?? bin?.buy) || 0;
      setTasasCot((prev) => ({
        tasa_usd_bcv: (Number(prev.tasa_usd_bcv) || 0) > 0 ? prev.tasa_usd_bcv : (usdVal > 0 ? usdVal : null),
        tasa_eur_bcv: (Number(prev.tasa_eur_bcv) || 0) > 0 ? prev.tasa_eur_bcv : (eurVal > 0 ? eurVal : null),
      }));
      setTasaUsdtRef((prev) => (prev > 0 ? prev : usdtVal));
      setTasaAplicada((prev) => {
        if (prev > 0) return prev;
        return tasaSugeridaPorTipo(tipoTasa, { usdBcv: usdVal, eurBcv: eurVal, usdt: usdtVal }, tasaAcordadaManual);
      });
    });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const tasasRef: TasasReferenciaCotizacion = {
    usdBcv: Number(tasasCot.tasa_usd_bcv) || 0,
    eurBcv: Number(tasasCot.tasa_eur_bcv) || 0,
    usdt: tasaUsdtRef,
  };

  // Solo se cotizan los ítems marcados "comprar" en la OP (los desmarcados no se compran).
  // En edición, se traen los ítems con el precio que ya tenía la oferta.
  const [items, setItems] = useState<FormItem[]>(
    ofertaEdit
      ? ofertaEdit.items.map((i) => {
          const precio = round4(Number(i.precio) || 0);
          const precioUsd = round4(Number(i.precio_usd) || 0);
          return { ...i, precio, precio_usd: precioUsd, precioStr: numToStr(monedaDesdeUsdBcv(precio, monedaCot, tasasCot)), precioUsdStr: numToStr(precioUsd), _rid: nextRid(), _usoPedido: cantidadEnUso(i, Number(i.cantidad) || 0), _ucTocada: true };
        })
      : orden.items
          .filter((i) => i.comprar !== false && (!soloSkus || soloSkus.has(i.sku)))
          .map((i) => ({ ...i, precio: 0, precio_usd: 0, precioStr: '', precioUsdStr: '', _rid: nextRid(), _usoPedido: cantidadEnUso(i, Number(i.cantidad) || 0) })),
  );
  const [fechaEntrega, setFechaEntrega] = useState<string>(ofertaEdit?.fecha_entrega_prometida ?? '');
  const [condiciones, setCondiciones] = useState(ofertaEdit?.condiciones_pago ?? '');
  const [notas, setNotas] = useState(ofertaEdit?.notas ?? '');
  // Descuento OBTENIDO (negociado): reduce el monto de la factura (total a pagar).
  const [descuentoStr, setDescuentoStr] = useState(ofertaEdit?.descuento != null ? montoAStrEs(Number(ofertaEdit.descuento)) : '');
  // Impuestos de la oferta (opcionales). IVA e IGTF se cargan por % o por monto (sincronizados)
  // sobre la FACTURA NETA (subtotal − descuento) y se SUMAN al total a pagar.
  const [incluyeIva, setIncluyeIva] = useState<boolean>((Number(ofertaEdit?.iva) || 0) > 0);
  const [ivaMontoStr, setIvaMontoStr] = useState<string>((Number(ofertaEdit?.iva) || 0) > 0 ? montoAStrEs(Number(ofertaEdit!.iva)) : '');
  const [ivaPctStr, setIvaPctStr] = useState<string>('');
  const [incluyeIgtf, setIncluyeIgtf] = useState<boolean>((Number(ofertaEdit?.igtf) || 0) > 0);
  const [igtfMontoStr, setIgtfMontoStr] = useState<string>((Number(ofertaEdit?.igtf) || 0) > 0 ? montoAStrEs(Number(ofertaEdit!.igtf)) : '');
  const [igtfPctStr, setIgtfPctStr] = useState<string>('');
  // Driver del impuesto: 'pct' = el monto se deriva del % (sigue a la base); 'monto' = monto
  // fijo escrito a mano (se respeta). Al abrir una oferta guardada arranca en 'monto' para no
  // alterar el valor cargado; al elegir % (o activar el impuesto) pasa a 'pct' y sincroniza.
  const [ivaModo, setIvaModo] = useState<'pct' | 'monto'>((Number(ofertaEdit?.iva) || 0) > 0 ? 'monto' : 'pct');
  const [igtfModo, setIgtfModo] = useState<'pct' | 'monto'>((Number(ofertaEdit?.igtf) || 0) > 0 ? 'monto' : 'pct');
  // Factura de punto de venta: los precios YA traen el IVA. El monto se guarda (retención,
  // libro fiscal) pero no se suma al total (impuestosOc.ts, 14-10-2026).
  const [ivaIncluido, setIvaIncluido] = useState<boolean>(!!ofertaEdit?.iva_incluido);
  // Ajuste declarado frente a la factura (con signo) y su motivo: p. ej. redondeo de los
  // precios unitarios en un ticket de muchos renglones.
  const [ajusteStr, setAjusteStr] = useState<string>(ofertaEdit?.ajuste != null && Number(ofertaEdit.ajuste) !== 0 ? montoAStrEs(Number(ofertaEdit.ajuste)) : '');
  const [ajusteMotivo, setAjusteMotivo] = useState<string>(ofertaEdit?.ajuste_motivo ?? '');
  // Datos técnicos/logísticos de la oferta (todos opcionales).
  const [detalle, setDetalle] = useState<OfertaDetalle>(ofertaEdit?.detalle ?? {});
  const setD = (patch: Partial<OfertaDetalle>) => setDetalle((d) => ({ ...d, ...patch }));
  const setLog = (k: 'flete' | 'transporte' | 'embalaje' | 'seguros', v: CostoLogistico) =>
    setDetalle((d) => ({ ...d, logistica: { ...(d.logistica ?? {}), [k]: v } }));
  const [pdfFiles, setPdfFiles] = useState<File[]>([]);
  // Adjuntos que YA tenía la oferta (en edición): se pueden quitar uno por uno.
  const [adjuntosExist, setAdjuntosExist] = useState(() => (isEdit && ofertaEdit ? adjuntosDeOferta(ofertaEdit) : []));
  const [submitting, setSubmitting] = useState(false);

  /* «Se guarda en inventario como» (29-10-2026). Solo con el flujo de revisión de
     almacén prendido y en compras de productos: acá Compras fija con qué ficha entra
     cada renglón (los de nombre general de la SP todavía no tienen). Apagado, el
     modal es el de siempre. */
  // 31-10-2026: solo en las órdenes nuevas (las que ya estaban en curso, como siempre).
  const flujoAlmacen = useOrdenEnFlujoNuevo(orden);
  // Un renglón general sin ficha la necesita aunque el flujo se haya apagado después.
  const hayGenerales = items.some((i) => i.general && !i.productoId);
  const conNombreInv = (flujoAlmacen || hayGenerales) && !esServicio;
  const [catalogo, setCatalogo] = useState<Producto[]>([]);
  const [categoriasInv, setCategoriasInv] = useState<string[]>([]);
  const [unidadesInv, setUnidadesInv] = useState<string[]>([]);
  useEffect(() => {
    if (!conNombreInv) return;
    let vivo = true;
    listProductosActivos()
      .then(async (prods) => {
        if (!vivo) return;
        setCatalogo(prods);
        const [cats, unis] = await Promise.all([getCategorias(prods).catch(() => []), getUnidades(prods).catch(() => [])]);
        if (!vivo) return;
        setCategoriasInv(cats.filter((c) => c.trim().toUpperCase() !== 'GENERAL'));
        setUnidadesInv(unis);
      })
      .catch(() => { if (vivo) setCatalogo([]); });
    return () => { vivo = false; };
  }, [conNombreInv]);
  const catalogoPorId = useMemo(() => new Map(catalogo.map((p) => [p.id, p])), [catalogo]);
  const opcionesProductosInv = useMemo(
    () => catalogo.map((p) => ({ value: p.id, label: `${p.nombre} · ${p.sku}`, hint: p.unidad || undefined })),
    [catalogo],
  );
  const opcionesCatInv = useMemo(() => opcionesCategoria(categoriasInv, catalogo), [categoriasInv, catalogo]);
  const planInv = useMemo(
    () => (conNombreInv ? planFichas(items.map((it) => ({ item: it, eleccion: it._inv })), catalogo) : null),
    [conNombreInv, items, catalogo],
  );
  // «¿Es este?»: por renglón que va a crear ficha nueva, los parecidos del inventario.
  const parecidosInv = useMemo(
    () => (planInv ? parecidosAntesDeCrear(planInv, catalogo) : new Map<number, Duplicado<Producto>[]>()),
    [planInv, catalogo],
  );
  // Guardar con fichas nuevas que tienen parecidos: el primer clic avisa, el segundo guarda.
  const [nuevasConfirmadas, setNuevasConfirmadas] = useState('');
  const firmaNuevas = [...parecidosInv.keys()].map((i) => `${i}:${planInv?.destinos[i]?.tipo === 'crear' ? (planInv.destinos[i] as { nombre: string }).nombre : ''}`).join('|');
  function updateInv(idx: number, patch: Partial<EleccionNombreInventario>) {
    setItems((prev) => prev.map((it, k) => (k === idx
      ? { ...it, _inv: { modo: 'como_viene' as ModoNombreInventario, unidad: it.unidad ?? null, ...(it._inv ?? {}), ...patch } }
      : it)));
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const nuevos = Array.from(e.target.files ?? []);
    if (!nuevos.length) return;
    const validos: File[] = [];
    for (const f of nuevos) {
      if (f.type !== 'application/pdf' && !f.type.startsWith('image/')) {
        toast(`"${f.name}": debe ser PDF o imagen`, 'error'); continue;
      }
      if (f.size > 10 * 1024 * 1024) {
        toast(`"${f.name}": no puede superar 10 MB`, 'error'); continue;
      }
      validos.push(f);
    }
    // Se acumulan (podés ir agregando fotos en varias selecciones), sin duplicar por nombre+tamaño.
    // Tope de 4 adjuntos por cotización (contando los que ya tenía la oferta).
    const MAX_ADJUNTOS = 4;
    setPdfFiles((prev) => {
      const key = (f: File) => `${f.name}-${f.size}`;
      const ya = new Set(prev.map(key));
      const restantes = Math.max(0, MAX_ADJUNTOS - adjuntosExist.length - prev.length);
      const aAgregar = validos.filter((f) => !ya.has(key(f))).slice(0, restantes);
      if (validos.length > aAgregar.length) toast(`Máximo ${MAX_ADJUNTOS} imágenes por cotización.`, 'warning');
      return [...prev, ...aAgregar];
    });
    e.target.value = '';
  }
  function quitarArchivo(idx: number) {
    setPdfFiles((prev) => prev.filter((_, k) => k !== idx));
  }

  const bcvSubtotal = items.reduce((a, i) => a + i.cantidad * round4(i.precio), 0);
  const totalMonedaOriginal = monedaDesdeUsdBcv(bcvSubtotal, monedaCot, tasasCot);
  const totalBsBcv = bsDesdeUsdBcv(bcvSubtotal, tasasCot);
  const usdTotal = items.reduce((a, i) => a + i.cantidad * round4(i.precio_usd || 0), 0);
  // El MONTO FINAL de la oferta es el total BCV; si la oferta se cotizó SOLO en USD
  // (sin BCV), el total USD es el monto final. `precio_efectivo` solo tiene sentido
  // como DESCUENTO por pago en divisa cuando además existe un precio BCV.
  const precioTotal = Math.round((bcvSubtotal > 0 ? bcvSubtotal : usdTotal) * 100) / 100;
  const precioEfectivo = bcvSubtotal > 0 && usdTotal > 0 ? Math.round(usdTotal * 100) / 100 : 0;
  // Diferencia y % de ahorro al pagar en divisa efectivo (BCV − efectivo) / BCV.
  const ahorroEfectivo = descuentoEfectivo(precioTotal, precioEfectivo);
  // Descuento obtenido y monto de la factura resultante (sobre el efectivo si hay, si no el BCV).
  const descuentoObt = Math.max(0, Math.round((parseMontoEs(descuentoStr) || 0) * 100) / 100);

  // Renglones exentos de IVA (Art. 18 Ley del IVA).
  const bcvExento = items.reduce((a, i) => a + (i.exento ? i.cantidad * round4(i.precio) : 0), 0);
  const usdExento = items.reduce((a, i) => a + (i.exento ? i.cantidad * round4(i.precio_usd || 0) : 0), 0);
  const montoExento = Math.round((bcvSubtotal > 0 ? bcvExento : usdExento) * 100) / 100;
  const subtotalGravado = Math.max(0, Math.round((precioTotal - montoExento) * 100) / 100);

  // Base imponible del IVA/IGTF = precio BCV (la base legal de la factura), NO el precio
  // efectivo con descuento. El descuento por pago en efectivo es un beneficio de pago y
  // NO reduce la base del impuesto. (Antes se usaba el efectivo y el IVA salía más bajo:
  // p.ej. 58,32 sobre efectivo cuando correspondía 67,28 sobre BCV.)
  const baseFactura = precioTotal > 0 ? precioTotal : precioEfectivo;
  const facturaNeta = Math.round(Math.max(0, baseFactura - descuentoObt) * 100) / 100;

  // Prorrateo del descuento sobre la base gravada de IVA (Art. 18 y Art. 19 Ley del IVA)
  const descGravado = montoExento > 0 && precioTotal > 0
    ? Math.round(descuentoObt * (subtotalGravado / precioTotal) * 100) / 100
    : descuentoObt;
  const baseGravadaNeta = Math.max(0, Math.round((subtotalGravado - descGravado) * 100) / 100);

  // Impuestos: IVA se calcula sobre la base gravada neta; IGTF sobre la factura neta. % ↔ monto sincronizados.
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const IVA_PCT_SUGERIDO = 16, IGTF_PCT_SUGERIDO = 3;
  const ivaMonto = incluyeIva ? Math.max(0, r2(parseMontoEs(ivaMontoStr) || 0)) : 0;
  const igtfMonto = incluyeIgtf ? Math.max(0, r2(parseMontoEs(igtfMontoStr) || 0)) : 0;
  const ivaAdentro = incluyeIva && ivaIncluido;
  const ajusteMonto = r2(parseMontoEs(ajusteStr) || 0);
  const totalConImpuestos = totalDesdePartes({ subtotal: facturaNeta, iva: ivaMonto, igtf: igtfMonto, iva_incluido: ivaAdentro, ajuste: ajusteMonto });

  const setIvaPct = (v: string) => {
    setIvaModo('pct');
    setIvaPctStr(v);
    const p = Math.max(0, parseMontoEs(v));
    const monto = ivaDesdePorcentaje(baseGravadaNeta, p, ivaIncluido);
    setIvaMontoStr(monto > 0 ? montoAStrEs(monto) : '');
  };
  const setIvaMonto = (v: string) => {
    setIvaModo('monto');
    setIvaMontoStr(v);
    const m = Math.max(0, parseMontoEs(v));
    const pct = porcentajeDesdeIva(baseGravadaNeta, m, ivaIncluido);
    setIvaPctStr(pct > 0 ? montoAStrEs(pct) : '');
  };
  const setIgtfPct = (v: string) => {
    setIgtfModo('pct');
    setIgtfPctStr(v);
    const p = Math.max(0, parseMontoEs(v));
    const monto = r2((facturaNeta * p) / 100);
    setIgtfMontoStr(monto > 0 ? montoAStrEs(monto) : '');
  };
  const setIgtfMonto = (v: string) => {
    setIgtfModo('monto');
    setIgtfMontoStr(v);
    const m = Math.max(0, parseMontoEs(v));
    const pct = facturaNeta > 0 ? r2((m / facturaNeta) * 100) : 0;
    setIgtfPctStr(pct > 0 ? montoAStrEs(pct) : '');
  };
  function toggleIva(on: boolean) {
    setIncluyeIva(on);
    if (on) { setIvaModo('pct'); if (!(parseMontoEs(ivaMontoStr) > 0)) setIvaPct(String(IVA_PCT_SUGERIDO)); }
    if (!on) { setIvaMontoStr(''); setIvaPctStr(''); setIvaIncluido(false); }
  }
  function toggleIvaIncluido(on: boolean) {
    setIvaIncluido(on);
    // Si el monto venía del %, se recalcula con la base que corresponde.
    const pct = parseMontoEs(ivaPctStr) || 0;
    if (ivaModo === 'pct' && pct > 0) {
      const monto = ivaDesdePorcentaje(baseGravadaNeta, pct, on);
      setIvaMontoStr(monto > 0 ? montoAStrEs(monto) : '');
    } else if (parseMontoEs(ivaMontoStr) > 0) {
      const p = porcentajeDesdeIva(baseGravadaNeta, parseMontoEs(ivaMontoStr) || 0, on);
      setIvaPctStr(p > 0 ? montoAStrEs(p) : '');
    }
  }
  function toggleIgtf(on: boolean) {
    setIncluyeIgtf(on);
    if (on) { setIgtfModo('pct'); if (!(parseMontoEs(igtfMontoStr) > 0)) setIgtfPct(String(IGTF_PCT_SUGERIDO)); }
    if (!on) { setIgtfMontoStr(''); setIgtfPctStr(''); }
  }
  // Backfill del % al abrir en edición (monto conocido, % vacío).
  useEffect(() => {
    if (parseMontoEs(ivaMontoStr) > 0 && !ivaPctStr && baseGravadaNeta > 0) {
      const p = porcentajeDesdeIva(baseGravadaNeta, parseMontoEs(ivaMontoStr) || 0, ivaIncluido);
      if (p > 0) setIvaPctStr(montoAStrEs(p));
    }
    if (parseMontoEs(igtfMontoStr) > 0 && !igtfPctStr && facturaNeta > 0) setIgtfPctStr(montoAStrEs(r2(parseMontoEs(igtfMontoStr) / facturaNeta * 100)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseGravadaNeta, facturaNeta]);

  // ── Sincronización IVA/IGTF: cuando el driver es el «%», el MONTO sigue a la factura
  // neta al cambiar (precios de ítems, descuento, etc.). Sin esto el monto quedaba
  // fijo/viejo —o en 0 si el % se puso con la base todavía en 0— y no sincronizaba.
  // Si el usuario cargó un MONTO fijo (modo 'monto'), se respeta y no se toca.
  useEffect(() => {
    if (!incluyeIva || ivaModo !== 'pct') return;
    const pct = parseMontoEs(ivaPctStr) || 0;
    if (pct <= 0) return;
    const monto = ivaDesdePorcentaje(baseGravadaNeta, pct, ivaIncluido);
    const nuevo = monto > 0 ? montoAStrEs(monto) : '';
    setIvaMontoStr((prev) => (prev === nuevo ? prev : nuevo));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseGravadaNeta, ivaPctStr, incluyeIva, ivaModo, ivaIncluido]);
  useEffect(() => {
    if (!incluyeIgtf || igtfModo !== 'pct') return;
    const pct = parseMontoEs(igtfPctStr) || 0;
    if (pct <= 0) return;
    const nuevo = facturaNeta > 0 ? montoAStrEs(r2(facturaNeta * pct / 100)) : '';
    setIgtfMontoStr((prev) => (prev === nuevo ? prev : nuevo));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facturaNeta, igtfPctStr, incluyeIgtf, igtfModo]);

  function updateItemExento(idx: number, exento: boolean) {
    setItems((prev) => prev.map((it, k) => (k === idx ? { ...it, exento } : it)));
  }

  function updateItemPrecio(idx: number, raw: string) {
    const str = sanitizeDecimal(raw);
    setItems((prev) => prev.map((it, k) => (k === idx ? { ...it, precioStr: str, precio: usdBcvDesdeMoneda(parseDecimal(str), monedaCot, tasasCot) } : it)));
  }
  function seleccionarTipoTasa(nuevo: TipoTasaCotizacion) {
    if (nuevo === tipoTasa) return;
    const prevMoneda = monedaBaseDeTipoTasa(tipoTasa);
    const nextMoneda = monedaBaseDeTipoTasa(nuevo);
    const nextTasaAplicada = tasaSugeridaPorTipo(nuevo, tasasRef, tasaAcordadaManual);
    if (nextMoneda === 'EUR' && prevMoneda !== 'EUR') {
      const tasasNext = {
        tasa_usd_bcv: tasasCot.tasa_usd_bcv,
        tasa_eur_bcv: nextTasaAplicada > 0 ? nextTasaAplicada : tasasCot.tasa_eur_bcv,
      };
      const f = factorEuroAUsdBcv(tasasNext);
      if (f <= 0) {
        toast('No hay tasa EUR a BCV disponible para convertir la cotización.', 'error');
        return;
      }
      setItems((prev) => prev.map((it) => {
        const visible = parseDecimal(it.precioStr);
        if (visible <= 0) return it;
        return { ...it, precioStr: numToStr(visible / f) };
      }));
    } else if (prevMoneda === 'EUR' && nextMoneda !== 'EUR') {
      const f = factorEuroAUsdBcv(tasasCot);
      if (f > 0) {
        setItems((prev) => prev.map((it) => {
          const visible = parseDecimal(it.precioStr);
          if (visible <= 0) return it;
          return { ...it, precioStr: numToStr(visible * f) };
        }));
      }
    }
    setTipoTasa(nuevo);
    setTasaAplicada(nextTasaAplicada);
  }

  function actualizarTasaAplicada(valor: number) {
    const limpio = Math.max(0, Number(valor) || 0);
    setTasaAplicada(limpio);
    if (tipoTasa === 'usd_bcv') {
      setTasasCot((prev) => ({ ...prev, tasa_usd_bcv: limpio > 0 ? limpio : null }));
    } else if (tipoTasa === 'eur_bcv') {
      const nextTasas = { ...tasasCot, tasa_eur_bcv: limpio > 0 ? limpio : null };
      setTasasCot(nextTasas);
      setItems((prev) => prev.map((it) => {
        const visible = parseDecimal(it.precioStr);
        if (visible <= 0) return it;
        return { ...it, precio: usdBcvDesdeMoneda(visible, 'EUR', nextTasas) };
      }));
    } else if (tipoTasa === 'acordada') {
      setTasaAcordadaManual(limpio);
    }
  }

  function actualizarTasaUsdBcvRef(valor: number) {
    const limpio = Math.max(0, Number(valor) || 0);
    const nextTasas = { ...tasasCot, tasa_usd_bcv: limpio > 0 ? limpio : null };
    setTasasCot(nextTasas);
    if (tipoTasa === 'eur_bcv') {
      setItems((prev) => prev.map((it) => {
        const visible = parseDecimal(it.precioStr);
        if (visible <= 0) return it;
        return { ...it, precio: usdBcvDesdeMoneda(visible, 'EUR', nextTasas) };
      }));
    }
  }
  function updateItemPrecioUsd(idx: number, raw: string) {
    const str = sanitizeDecimal(raw);
    setItems((prev) => prev.map((it, k) => (k === idx ? { ...it, precioUsdStr: str, precio_usd: parseDecimal(str) } : it)));
  }
  function updateItemCampo(idx: number, patch: Partial<FormItem>) {
    setItems((prev) => prev.map((it, k) => {
      if (k !== idx) return it;
      const nuevo = { ...it, ...patch };
      // La cantidad escrita a mano redefine lo pedido en unidad de uso.
      if (patch.cantidad !== undefined) nuevo._usoPedido = cantidadEnUso(nuevo, nuevo.cantidad);
      return nuevo;
    }));
  }
  /* Unidad de compra del renglón (05-10-2026). La cantidad se recalcula desde lo
     pedido en unidad de uso: 500 kg en bultos de 50 → 10 bultos. */
  function updatePresentacion(idx: number, patch: { unidad_compra?: string; factor_compra?: number | null }) {
    setItems((prev) => prev.map((it, k) => {
      if (k !== idx) return it;
      const unidad_compra = patch.unidad_compra !== undefined ? patch.unidad_compra : (it.unidad_compra ?? '');
      const factor_compra = patch.factor_compra !== undefined ? patch.factor_compra : (it.factor_compra ?? null);
      const f = factorDe({ unidad_compra, factor_compra });
      return { ...it, unidad_compra: unidad_compra || null, factor_compra, cantidad: cantidadCompraPara(it._usoPedido, f), _ucTocada: true };
    }));
  }

  /* Sugerencia de la unidad de compra: lo último que cotizó ESTE proveedor; si
     nunca lo cotizó, lo de la ficha del producto. Solo en renglones que el
     usuario no tocó, y nunca al editar una oferta ya guardada. */
  const provSugerencia = isEdit ? null : (nuevoProveedor ? '' : proveedorId);
  const idsProductos = useMemo(() => [...new Set(items.map((i) => i.productoId).filter(Boolean) as string[])].sort().join(','), [items]);
  useEffect(() => {
    if (provSugerencia === null || esServicio || !idsProductos) return;
    let vivo = true;
    contextoPresentaciones(provSugerencia || null, idsProductos.split(','))
      .then((ctx) => {
        if (!vivo) return;
        setItems((prev) => prev.map((it) => {
          if (it._ucTocada) return it;
          const sug = sugerirPara(ctx, it.productoId);
          const unidad_compra = sug?.unidad_compra ?? null;
          const factor_compra = sug?.factor_compra ?? null;
          if ((it.unidad_compra ?? null) === unidad_compra && (it.factor_compra ?? null) === factor_compra) return it;
          return { ...it, unidad_compra, factor_compra, cantidad: cantidadCompraPara(it._usoPedido, factorDe({ unidad_compra, factor_compra })) };
        }));
      })
      .catch(() => { /* sin sugerencia: se compra en la unidad de uso */ });
    return () => { vivo = false; };
  }, [provSugerencia, idsProductos, esServicio]);
  // Agrega otra marca/variante del MISMO producto justo debajo (mismo SKU, su propio precio).
  function agregarVariante(idx: number) {
    setItems((prev) => {
      const base = prev[idx];
      const nueva: FormItem = {
        ...base, _rid: nextRid(), _variante: true,
        marca: '', modelo: '', precio: 0, precio_usd: 0, precioStr: '', precioUsdStr: '',
      };
      const out = [...prev];
      out.splice(idx + 1, 0, nueva);
      return out;
    });
  }
  /* Productos agregados a la cotización (del inventario o nuevos). Solo mientras la
     OC no pasó por el Gerente General: después, el total de la OC ya no se
     re-sincroniza con la oferta. En una sub-OC no, porque cada hija toma solo
     los SKU que le repartieron. */
  const puedeAgregarProductos = !esServicio && !orden.parent_orden_id
    && ['pendiente', 'aprobada', 'asignada', 'desistida_proveedor', 'oc_creada'].includes(orden.estado);
  const skusEnOferta = useMemo(() => new Set(items.map((i) => i.sku)), [items]);
  function agregarProducto(p: Producto) {
    setItems((prev) => prev.some((i) => i.sku === p.sku) ? prev : [...prev, {
      sku: p.sku, nombre: p.nombre, cantidad: 1, productoId: p.id, unidad: p.unidad, comprar: true,
      precio: 0, precio_usd: 0, precioStr: '', precioUsdStr: '', _rid: nextRid(), _agregado: true, _usoPedido: 1,
    }]);
  }
  function quitarItem(idx: number) {
    setItems((prev) => prev.filter((_, k) => k !== idx));
  }

  async function handleSubmit() {
    if (monedaCot === 'EUR' && factorEuroAUsdBcv(tasasCot) <= 0) {
      toast('No se puede guardar en EUR sin una tasa EUR a BCV válida.', 'error');
      return;
    }
    if (tipoTasa === 'acordada' && !(tasaAplicada > 0)) {
      toast('Definí el valor de la tasa acordada (Bs/$) para esta cotización.', 'error');
      return;
    }
    if (precioTotal <= 0 && precioEfectivo <= 0) {
      toast('Ingresá el precio en Bs (BCV) y/o en USD efectivo: al menos uno.', 'error');
      return;
    }
    if (!condiciones.trim()) {
      toast('Elegí la condición de pago (define el flujo: contado, crédito, contra entrega…)', 'error');
      return;
    }
    const errCredito = validarCamposCredito(condiciones.trim(), detalle.credito);
    if (errCredito) {
      toast(errCredito, 'error');
      return;
    }
    // El descuento por pago en efectivo solo aplica cuando la oferta trae AMBOS precios.
    if (precioTotal > 0 && precioEfectivo > 0 && precioEfectivo >= precioTotal) {
      toast('El precio en divisa efectivo debe ser menor al total BCV (es un descuento por pago en efectivo).', 'error');
      return;
    }
    // Solo se exige factor cuando se compra en OTRA medida (BULTO → KG); KG en KG no pregunta.
    const sinFactor = items.find((i) => pideFactor(i.unidad_compra, i.unidad) && !(Number(i.factor_compra) > 0));
    if (sinFactor) {
      toast(`${sinFactor.nombre}: indicá cuántas ${sinFactor.unidad || 'unidades'} trae cada ${normalizarUnidad(sinFactor.unidad_compra)}.`, 'error');
      return;
    }
    // Cada renglón tiene que saber con qué ficha entra al inventario (categoría de la ficha nueva, etc.).
    if (planInv?.error) {
      toast(`Se guarda en inventario como · ${planInv.error}`, 'error');
      return;
    }
    // Fichas nuevas que se parecen a productos del inventario: avisar antes de duplicar.
    if (parecidosInv.size && nuevasConfirmadas !== firmaNuevas) {
      setNuevasConfirmadas(firmaNuevas);
      const nombres = [...parecidosInv.keys()].map((i) => `«${items[i]?.nombre ?? ''}»`).join(', ');
      toast(`${nombres}: se ${parecidosInv.size === 1 ? 'va' : 'van'} a crear como producto nuevo, pero hay parecidos en el inventario. Revisa «¿Es este?». Si de verdad ${parecidosInv.size === 1 ? 'es nuevo' : 'son nuevos'}, toca Guardar otra vez.`, 'warning');
      return;
    }
    // Antes de escribir nada: el cambio de proveedor de una oferta aceptada pide su motivo.
    const errMotivoProv = cambiaProvAceptada ? errorMotivoProveedorOferta(motivoCambioProv) : null;
    if (errMotivoProv) {
      toast(errMotivoProv, 'error');
      return;
    }
    const baseFechaCredito = orden.oc_aprobada_en ?? orden.oc_creada_en ?? orden.created_at ?? new Date().toISOString();
    const detalleFinal: OfertaDetalle = (() => {
      const cotizacion = {
        moneda: monedaCot,
        tasa_usd_bcv: tasasCot.tasa_usd_bcv,
        tasa_eur_bcv: tasasCot.tasa_eur_bcv,
        tipo_tasa: tipoTasa,
        tasa_aplicada: tasaAplicada > 0 ? tasaAplicada : (Number(tasasCot.tasa_usd_bcv) || null),
        tasa_usdt: tasaUsdtRef > 0 ? tasaUsdtRef : null,
      };
      if (condiciones.trim() === 'credito') {
        return { ...detalle, cotizacion, credito: normalizarCreditoDetalle(detalle.credito, baseFechaCredito) };
      }
      const { credito: _omit, ...resto } = detalle;
      void _omit;
      return { ...resto, cotizacion };
    })();
    setSubmitting(true);
    // Se quitan los campos locales (_rid/_variante) y se normaliza marca/modelo.
    let itemsLimpios: ItemOrden[] = items.map(({ _rid, _variante, _agregado, precioStr, precioUsdStr, _usoPedido, _ucTocada, _inv, ...rest }) => {
      void _rid; void _variante; void _agregado; void precioStr; void precioUsdStr; void _usoPedido; void _ucTocada; void _inv;
      // Unidad de compra: solo si es OTRA medida con su factor; si es la misma
      // de uso (o vacía), se compra en la unidad de uso.
      const uc = pideFactor(rest.unidad_compra, rest.unidad) ? normalizarUnidad(rest.unidad_compra) : '';
      return {
        ...rest,
        exento: !!rest.exento,
        unidad_compra: uc || null,
        factor_compra: uc ? Number(rest.factor_compra) : null,
        // Precio unitario hasta 4 decimales (cantidad × precio = el total de la oferta); evita colas largas.
        precio: round4(Number(rest.precio) || 0),
        precio_usd: round4(Number(rest.precio_usd) || 0),
        marca: (rest.marca ?? '').toString().trim() || null,
        modelo: (rest.modelo ?? '').toString().trim() || null,
      };
    });
    try {
      // «Se guarda en inventario como»: antes de guardar, cada renglón queda ligado a su
      // ficha (la elegida, una que ya se llama igual, o una nueva). El SKU del renglón no
      // cambia y ninguna ficha existente se renombra.
      if (conNombreInv) {
        const ligado = await ligarRenglonesAInventario(itemsLimpios, items.map((i) => i._inv), catalogo, registradoPorEmail);
        itemsLimpios = ligado.items;
        if (ligado.creadas.length) {
          setCatalogo((prev) => [...prev, ...ligado.creadas]);
          notify(`${ligado.creadas.length === 1 ? 'Ficha nueva en inventario' : `${ligado.creadas.length} fichas nuevas en inventario`}: ${ligado.creadas.map((p) => `${p.nombre} (${p.sku})`).join(', ')}`, 'success', { link: '#/app/inventario' });
        }
      }
      // La actividad económica del proveedor es OPCIONAL (14-10-2026, por pedido de la
      // administración): si se carga, queda en la ficha del proveedor; si la ficha ya la
      // trae, viene precargada. No frena la cotización.
      // ── Modo edición: proveedor fijo, se actualiza la oferta existente ──
      if (isEdit && ofertaEdit) {
        // Cambio de proveedor de una oferta aceptada: se revisa (orden pagada o recibida) antes
        // de subir adjuntos o tocar el proveedor, para no dejar nada a medias si se rechaza.
        if (cambiaProvAceptada) await revisarCambioProveedorOferta(ofertaEdit.id, proveedorId, { motivoCambioProveedor: motivoCambioProv });
        // Adjuntos finales = los existentes que se conservaron (se pueden quitar) + los
        // nuevos que se cargaron. Siempre se persiste, así las remociones quedan guardadas.
        {
          // La actividad económica (texto, opcional) queda en la ficha del proveedor de la oferta.
          const provIdEdit = proveedorId || ofertaEdit.proveedor_id;
          await guardarActividadTextoEn(provIdEdit, proveedores.find((p) => p.id === provIdEdit)?.actividad_economica_texto ?? '');
        }
        const subidos = pdfFiles.length ? await subirAdjuntosOferta(ordenOfertas, ofertaEdit.proveedor_id, pdfFiles) : [];
        const todos = [...adjuntosExist, ...subidos];
        const adjuntosPatch: EditarOfertaInput = {
          adjuntos: todos.length ? todos : null,
          pdf_path: todos[0]?.path ?? null,
          pdf_filename: todos[0]?.filename ?? null,
        };
        const ofertaGuardada = await actualizarOferta(ofertaEdit.id, {
          proveedor_id: proveedorId || ofertaEdit.proveedor_id,
          items: itemsLimpios,
          precio_total: precioTotal,
          precio_efectivo: precioEfectivo > 0 ? precioEfectivo : null,
          descuento: descuentoObt > 0 ? descuentoObt : null,
          iva: ivaMonto > 0 ? ivaMonto : null,
          igtf: igtfMonto > 0 ? igtfMonto : null,
          iva_incluido: ivaAdentro && ivaMonto > 0,
          ajuste: ajusteMonto !== 0 ? ajusteMonto : null,
          ajuste_motivo: ajusteMonto !== 0 ? (ajusteMotivo.trim() || null) : null,
          fecha_entrega_prometida: fechaEntrega || null,
          condiciones_pago: condiciones.trim() || null,
          notas: notas.trim() || null,
          detalle: detalleFinal,
          ...adjuntosPatch,
        }, { actor: registradoPorEmail, motivoCambioProveedor: motivoCambioProv });
        // Si el cambio de proveedor pasó a esta orden, se sigue con la orden ya guardada: la de
        // memoria tiene el proveedor y el historial viejos y la re-sincronización los pisaría.
        const ordenVigente = ofertaGuardada.ordenes_sincronizadas?.find((x) => x.id === orden.id) ?? orden;
        const provEfectivo = proveedorId || ofertaEdit.proveedor_id;
        const datosOfertaParaSync = {
          proveedor_id: provEfectivo,
          items: itemsLimpios,
          precio_total: precioTotal,
          precio_efectivo: precioEfectivo > 0 ? precioEfectivo : null,
          descuento: descuentoObt > 0 ? descuentoObt : null,
          iva: ivaMonto > 0 ? ivaMonto : null,
          igtf: igtfMonto > 0 ? igtfMonto : null,
          iva_incluido: ivaAdentro && ivaMonto > 0,
          ajuste: ajusteMonto !== 0 ? ajusteMonto : null,
          ajuste_motivo: ajusteMonto !== 0 ? (ajusteMotivo.trim() || null) : null,
          condiciones_pago: condiciones.trim() || null,
          detalle: detalleFinal,
        };

        // Si la oferta editada está aceptada o pertenece al proveedor de la orden/sub-orden,
        // re-sincronizamos el total y el IVA de la OC para que reflejen inmediatamente la cotización.
        // Una oferta descartada se puede corregir, pero NO debe mover el total ni tocar sub-OCs.
        if (debeSincronizarOcAlEditarOferta(ofertaEdit.estado, ordenVigente.proveedor_id === provEfectivo)) {
          try {
            if (['oc_creada', 'confirmada_metodo', 'oc_aprobada'].includes(ordenVigente.estado)) {
              await resincronizarOcDesdeOferta(ordenVigente, datosOfertaParaSync, registradoPorEmail);
            }
            // También revisar si hay sub-órdenes de este proveedor que dependan de esta cotización
            const hijas = await listSubOcs(ordenOfertas);
            for (const h of hijas) {
              if (h.proveedor_id === provEfectivo && ['oc_creada', 'confirmada_metodo', 'oc_aprobada'].includes(h.estado)) {
                await resincronizarOcDesdeOferta(h, datosOfertaParaSync, registradoPorEmail);
              }
            }
          } catch (e) {
            console.error('No se pudo re-sincronizar el total de la OC:', e);
          }
        }
        recordarPresentaciones(proveedorId || ofertaEdit.proveedor_id, itemsLimpios, registradoPorEmail)
          .catch((e) => console.error('No se pudo recordar la unidad de compra del proveedor:', e));
        notify(`Oferta actualizada para ${orden.codigo}`, 'success', { link: '#/app/pedidos' });
        onCreated();
        return;
      }

      // 1) Resolver proveedor (existente o crear uno nuevo)
      let provId = proveedorId;
      if (nuevoProveedor) {
        if (!provRazon.trim() || !rifPartes.numero) {
          toast('Razón social y RIF (con número) son obligatorios para el nuevo proveedor', 'error');
          setSubmitting(false);
          return;
        }
        const emailClean = provEmail.trim();
        if (emailClean && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailClean)) {
          toast('El correo del proveedor no tiene un formato válido', 'error');
          setSubmitting(false);
          return;
        }
        const creado = await crearProveedor({
          razon_social: provRazon.trim().toUpperCase(),
          rif: normalizarRif(provRif),
          contacto: null,
          telefono: provTelefono.trim() || null,
          email: emailClean || null,
          direccion: provDireccion.trim().toUpperCase() || null,
          actividad_economica_texto: provActividadTexto.trim().toUpperCase() || null,
          categorias: [],
          origen: provOrigen,
          estado: 'activo',
        });
        provId = creado.id;
        notify(`Proveedor "${creado.razon_social}" registrado`, 'success', { link: '#/app/proveedores' });
      } else if (!provId) {
        toast('Selecciona un proveedor', 'error');
        setSubmitting(false);
        return;
      }

      // 1b) La actividad económica (texto, opcional) queda en la ficha del proveedor ya registrado.
      if (!nuevoProveedor) await guardarActividadTextoEn(provId, actividadTextoGuardada);

      // 2) Subir los adjuntos (fotos/PDF) si los hay
      const adjuntos = pdfFiles.length ? await subirAdjuntosOferta(ordenOfertas, provId, pdfFiles) : [];

      // 3) Crear oferta. Va a la orden que GUARDA las ofertas (la madre, si esta es
      //    una sub-OC): es la misma que lee el panel comparativo. Guardarla en la hija
      //    la dejaba invisible y bloqueaba el reintento.
      await crearOferta({
        orden_id: ordenOfertas,
        proveedor_id: provId,
        items: itemsLimpios,
        precio_total: precioTotal,
        precio_efectivo: precioEfectivo > 0 ? precioEfectivo : null,
        descuento: descuentoObt > 0 ? descuentoObt : null,
        // IVA/IGTF: faltaban en la CREACIÓN (solo se guardaban al editar), por eso una
        // oferta nueva no "tomaba" el IVA y la OC salía sin impuestos. Ahora se persisten.
        iva: ivaMonto > 0 ? ivaMonto : null,
        igtf: igtfMonto > 0 ? igtfMonto : null,
        iva_incluido: ivaAdentro && ivaMonto > 0,
        ajuste: ajusteMonto !== 0 ? ajusteMonto : null,
        ajuste_motivo: ajusteMonto !== 0 ? (ajusteMotivo.trim() || null) : null,
        fecha_entrega_prometida: fechaEntrega || null,
        condiciones_pago: condiciones.trim() || null,
        notas: notas.trim() || null,
        detalle: detalleFinal,
        registrada_por_email: registradoPorEmail,
        pdf_path: adjuntos[0]?.path ?? null,
        pdf_filename: adjuntos[0]?.filename ?? null,
        adjuntos: adjuntos.length ? adjuntos : null,
      });
      recordarPresentaciones(provId, itemsLimpios, registradoPorEmail)
        .catch((e) => console.error('No se pudo recordar la unidad de compra del proveedor:', e));
      notify(`Oferta registrada para ${orden.codigo}`, 'success', { link: '#/app/pedidos' });
      onCreated();
    } catch (e) {
      toast(textoDeError(e, 'Error al registrar'), 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      title={`${isEdit ? 'Editar' : 'Agregar'} oferta · ${orden.codigo}`}
      size="lg"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={submitting}>Cancelar</button>
          <button className="btn btn-primary" onClick={handleSubmit} disabled={submitting}>
            {submitting ? 'Guardando…' : isEdit ? 'Guardar cambios' : 'Registrar oferta'}
          </button>
        </>
      }
    >
      {isEdit ? (
        <div className="form-row">
          <label>Proveedor</label>
          <SearchSelect
            value={proveedorId}
            onChange={setProveedorId}
            options={opcionesProveedorEdit.map((p) => ({ value: p.id, label: `${p.razon_social}${p.rif ? ` (${p.rif})` : ''}` }))}
            placeholder="Buscar proveedor por nombre o RIF…"
            emptyText="Ningún proveedor coincide"
          />
          <small className="hint muted">Podés corregir el proveedor de la oferta. El resto de datos se edita abajo.</small>
          {cambiaProvAceptada && (
            <div style={{ marginTop: '.5rem' }}>
              <label>Motivo del cambio de proveedor *</label>
              <textarea className="textarea" rows={2} value={motivoCambioProv} onChange={(e) => setMotivoCambioProv(e.target.value)}
                placeholder="Por qué se corrige el proveedor de esta oferta" />
              <small className="hint muted">
                Esta oferta ya está aceptada: el proveedor también cambia en su orden y queda en el historial, con este motivo.
                Con la orden pagada o recibida, el cambio no se permite.
              </small>
            </div>
          )}
        </div>
      ) : (
      <div className="form-row">
        <label style={{ display: 'flex', alignItems: 'center', gap: '.5rem', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={nuevoProveedor}
            onChange={(e) => setNuevoProveedor(e.target.checked)}
          />
          <span>Proveedor no registrado (lo creo ahora junto con la oferta)</span>
        </label>
      </div>
      )}

      {isEdit ? null : nuevoProveedor ? (
        <div className="card" style={{ background: 'var(--bg-2)', padding: '1rem', marginBottom: '.75rem' }}>
          <div className="card-title" style={{ marginBottom: '.5rem' }}>
            <span>Datos del nuevo proveedor</span>
          </div>
          <div className="form-grid">
            <div className="form-row">
              <label>Razón social *</label>
              <input className="input" value={provRazon} onChange={(e) => setProvRazon(e.target.value.toUpperCase())} />
            </div>
            <div className="form-row">
              <label>RIF *</label>
              <div style={{ display: 'flex', gap: '.4rem' }}>
                <select
                  className="select"
                  value={rifPartes.letra}
                  onChange={(e) => setProvRif(`${e.target.value}-${rifPartes.numero}`)}
                  style={{ width: 'auto', flex: '0 0 auto' }}
                  aria-label="Tipo de RIF"
                >
                  {PREFIJOS_RIF.map((p) => (
                    <option key={p.letra} value={p.letra}>{p.letra} · {p.desc}</option>
                  ))}
                </select>
                <input
                  className="input mono"
                  value={rifPartes.numero}
                  onChange={(e) => setProvRif(`${rifPartes.letra}-${e.target.value.replace(/\D/g, '').slice(0, 10)}`)}
                  placeholder="40778442"
                  inputMode="numeric"
                  style={{ flex: 1 }}
                />
              </div>
            </div>
          </div>
          <div className="form-grid">
            <div className="form-row">
              <label>Teléfono</label>
              <input
                className="input"
                inputMode="numeric"
                value={provTelefono}
                onChange={(e) => setProvTelefono(e.target.value.replace(/\D/g, '').slice(0, 15))}
                maxLength={15}
                placeholder="Solo dígitos"
              />
            </div>
            <div className="form-row">
              <label>Email</label>
              <input
                className="input"
                type="email"
                value={provEmail}
                onChange={(e) => setProvEmail(e.target.value)}
                placeholder="correo@dominio.com"
              />
            </div>
          </div>
          <div className="form-row">
            <label>Dirección</label>
            <input className="input" value={provDireccion} onChange={(e) => setProvDireccion(e.target.value.toUpperCase())} />
          </div>
          <div className="form-row">
            <label>Actividad económica <span className="muted" style={{ fontWeight: 400 }}>(opcional, texto)</span></label>
            <input className="input" value={provActividadTexto} maxLength={160} onChange={(e) => setProvActividadTexto(e.target.value.toUpperCase())} placeholder="Ej. VENTA AL MAYOR DE VÍVERES" />
            <small className="hint muted">Queda en la ficha del proveedor.</small>
          </div>
          <div className="form-row">
            <label>Origen</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.4rem' }}>
              {([
                { val: 'nacional', txt: '🇻🇪 Nacional' },
                { val: 'internacional', txt: '🌎 Internacional' },
              ] as const).map((o) => {
                const checked = provOrigen === o.val;
                return (
                  <label
                    key={o.val}
                    style={{
                      display: 'flex', alignItems: 'center', gap: '.3rem',
                      padding: '.35rem .65rem',
                      background: checked ? 'var(--brand-soft, rgba(255,138,0,.12))' : 'var(--bg-1)',
                      border: `1px solid ${checked ? 'var(--brand, #ff8a00)' : 'var(--border)'}`,
                      borderRadius: 6, cursor: 'pointer',
                    }}
                  >
                    <input type="checkbox" checked={checked} onChange={() => setProvOrigen(o.val)} />
                    <span style={{ fontSize: '.82rem' }}>{o.txt}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="form-row">
          <label>Proveedor</label>
          {opcionesProveedor.length ? (
            <>
              <SearchSelect
                value={proveedorId}
                onChange={setProveedorId}
                options={opcionesProveedor.map((p) => ({ value: p.id, label: `${p.razon_social} (${p.rif})` }))}
                placeholder="Buscar proveedor por nombre o RIF…"
                emptyText="Ningún proveedor coincide"
              />
              {/* Los que ya ofertaron NO están en la lista. Antes desaparecían sin decir
                  nada y el analista concluía que el proveedor no existía en el sistema. */}
              {avisoOcultos && (
                <p className="hint muted" style={{ margin: '.35rem 0 0', fontSize: '.8rem' }}>
                  ℹ️ {avisoOcultos}
                </p>
              )}
              {statSel && (
                <div className="card" style={{ marginTop: '.4rem', padding: '.45rem .6rem', background: 'var(--bg-1)', fontSize: '.82rem' }}>
                  {statSel.total_evaluaciones > 0 ? (
                    <span>
                      <strong style={{ color: 'var(--warning)' }}>{estrellas(statSel.calidad_avg)}</strong>{' '}
                      <strong>{statSel.calidad_avg.toFixed(1)}/5</strong> calidad ·{' '}
                      {Math.round(statSel.puntualidad_pct * 100)}% puntual ·{' '}
                      <span className="muted">{statSel.total_evaluaciones} evaluación{statSel.total_evaluaciones !== 1 ? 'es' : ''} previa{statSel.total_evaluaciones !== 1 ? 's' : ''}</span>
                    </span>
                  ) : (
                    <span className="muted">Proveedor sin evaluaciones previas (calificación neutra hasta su primer pedido recibido).</span>
                  )}
                </div>
              )}
            </>
          ) : (
            <p className="hint muted" style={{ margin: 0, fontSize: '.85rem' }}>
              No quedan proveedores activos sin oferta. Marca <strong>"Proveedor no registrado"</strong> arriba para crear uno nuevo.
              {avisoOcultos && <><br />ℹ️ {avisoOcultos}</>}
            </p>
          )}
        </div>
      )}

      {(isEdit || !nuevoProveedor) && (
        <div className="form-row">
          <label>Actividad económica del proveedor <span className="muted" style={{ fontWeight: 400 }}>(opcional, texto; queda en su ficha)</span></label>
          <input className="input" value={provActividadTexto} maxLength={160} disabled={!isEdit && !proveedorId}
            onChange={(e) => setProvActividadTexto(e.target.value.toUpperCase())} placeholder="Ej. VENTA AL MAYOR DE VÍVERES" />
          <small className="hint muted">
            {actividadTextoGuardada ? 'Ya está en la ficha del proveedor; solo se cambia si estaba mal.' : 'Si la cargás, queda en la ficha del proveedor para las próximas cotizaciones.'}
          </small>
        </div>
      )}

      <SelectorTasaCotizacion
        tipo={tipoTasa}
        tasaAplicada={tasaAplicada}
        referencias={tasasRef}
        onSelectTipo={seleccionarTipoTasa}
        onChangeTasaAplicada={actualizarTasaAplicada}
        tasaUsdBcv={Number(tasasCot.tasa_usd_bcv) || 0}
        onChangeTasaUsdBcv={actualizarTasaUsdBcvRef}
        totalEnMoneda={monedaCot === 'EUR' ? totalMonedaOriginal : bcvSubtotal}
        totalUsdBcv={monedaCot === 'EUR' ? bcvSubtotal : null}
        notaConversion={monedaCot === 'EUR' && factorEuroAUsdBcv(tasasCot) > 0 ? `USD BCV ${formatearNumeroEs(Number(tasasCot.tasa_usd_bcv) || 0)}` : null}
      />

      {/* Conversor Bs ⇄ $ (tasa BCV) como ayuda para pasar precios de la cotización. */}
      <div className="form-row">
        <label>Conversor Bs ⇄ $ <span className="muted" style={{ fontWeight: 400 }}>(ayuda: pasá un precio de la cotización de bolívares a dólares o al revés)</span></label>
        <ConversorBcv />
      </div>

      <div className="form-row">
        <label>Cotización por ítem <span className="muted" style={{ fontWeight: 400 }}>(precio en {cfgTasa.titulo} y/o en USD efectivo — completá al menos una columna)</span></label>
        <p className="hint muted" style={{ fontSize: '.76rem', marginTop: 0, marginBottom: '.4rem' }}>
          💡 Si el proveedor ofrece el mismo producto en <strong>varias marcas/modelos</strong>, usá <strong>＋ marca</strong> para agregar otra variante con su propio precio.
        </p>
        {conNombreInv && (
          <p className="hint muted" style={{ fontSize: '.76rem', marginTop: 0, marginBottom: '.4rem' }}>
            📦 <strong>Se guarda en inventario como</strong>: el nombre con que cada renglón entra al inventario al recibirlo. Por defecto queda <strong>como viene de la SP</strong>; con <strong>Cambiar</strong> elegís un producto que ya existe o escribís otro nombre. Si el nombre no existe en el inventario se crea su ficha (indicá la categoría). Ninguna ficha existente se renombra.
          </p>
        )}
        <div className="table-wrap">
          <table className="items-table">
            <thead>
              <tr>
                <th rowSpan={2}>SKU</th>
                <th rowSpan={2}>{esServicio ? 'Servicio' : 'Producto'}</th>
                {conNombreInv && <th rowSpan={2} title="El nombre (la ficha) con que este renglón entra al inventario al recibirlo.">Se guarda en inventario como</th>}
                {esServicio && <th rowSpan={2}>Categoría</th>}
                {esServicio && <th rowSpan={2}>Subcategoría</th>}
                <th rowSpan={2} style={{ textAlign: 'center', width: 52 }} title="Producto exento de IVA (Art. 18 Ley del IVA)">Exento</th>
                <th rowSpan={2}>Marca / modelo</th>
                {!esServicio && <th rowSpan={2} title="La medida en que vende este proveedor. El inventario entra en la unidad de uso.">Se compra en</th>}
                <th className="num" rowSpan={2}>Cant.</th>
                <th className="num" colSpan={2} style={{ textAlign: 'center', background: 'rgba(80,140,255,.10)' }}>{cfgTasa.emoji} {cfgTasa.titulo}</th>
                <th className="num" colSpan={2} style={{ textAlign: 'center', background: 'rgba(255,120,120,.10)' }}>Pago en USD</th>
                <th className="num" rowSpan={2}>Diferencia</th>
                <th className="num" rowSpan={2}>Var. %</th>
                <th rowSpan={2}></th>
              </tr>
              <tr>
                <th className="num" style={{ background: 'rgba(80,140,255,.06)' }}>Precio</th>
                <th className="num" style={{ background: 'rgba(80,140,255,.06)' }}>Total</th>
                <th className="num" style={{ background: 'rgba(255,120,120,.06)' }}>Precio</th>
                <th className="num" style={{ background: 'rgba(255,120,120,.06)' }}>Total</th>
              </tr>
            </thead>
            <tbody>
              {items.map((it, idx) => {
                const totBcv = it.cantidad * it.precio;
                const totOriginal = monedaDesdeUsdBcv(totBcv, monedaCot, tasasCot);
                const totBs = bsDesdeUsdBcv(totBcv, tasasCot);
                const totUsd = it.cantidad * (it.precio_usd || 0);
                const dif = totBcv - totUsd;
                const pct = it.precio > 0 ? ((it.precio - (it.precio_usd || 0)) / it.precio) * 100 : 0;
                return (
                  <tr key={it._rid}>
                    <td className="mono">{it._variante ? <span className="muted" title="Variante del mismo producto">↳</span> : skuOGuion(it)}</td>
                    <td>{it._variante ? <span className="muted">{it.nombre}</span> : it.nombre}</td>
                    {conNombreInv && (
                      <td style={{ minWidth: 240 }}>
                        <CeldaNombreInventario
                          item={it}
                          destino={planInv?.destinos[idx]}
                          fichaActual={it.productoId ? catalogoPorId.get(it.productoId) : undefined}
                          parecidos={parecidosInv.get(idx)}
                          opcionesProductos={opcionesProductosInv}
                          opcionesCategorias={opcionesCatInv}
                          unidades={unidadesInv}
                          onChange={(patch) => updateInv(idx, patch)}
                        />
                      </td>
                    )}
                    {esServicio && (
                      <td style={{ fontSize: '.82rem' }}>{it._variante ? '' : (it.servicio_categoria?.trim() || <span className="muted">—</span>)}</td>
                    )}
                    {esServicio && (
                      <td style={{ fontSize: '.82rem' }}>{it._variante ? '' : (it.servicio_tipo?.trim() || <span className="muted">—</span>)}</td>
                    )}
                    <td style={{ textAlign: 'center' }}>
                      <input
                        type="checkbox"
                        checked={!!it.exento}
                        onChange={(e) => updateItemExento(idx, e.target.checked)}
                        title="Marcar como exento de IVA (Art. 18 Ley del IVA)"
                      />
                    </td>
                    <td>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '.2rem' }}>
                        <input className="input" style={{ minWidth: 110 }} placeholder="Marca"
                          value={it.marca ?? ''} onChange={(e) => updateItemCampo(idx, { marca: e.target.value })} />
                        <input className="input" style={{ minWidth: 110, fontSize: '.78rem' }} placeholder="Modelo (opcional)"
                          value={it.modelo ?? ''} onChange={(e) => updateItemCampo(idx, { modelo: e.target.value })} />
                      </div>
                    </td>
                    {!esServicio && (
                      <td style={{ minWidth: 150 }}>
                        <div style={{ display: 'flex', gap: '.25rem', alignItems: 'center' }}>
                          <input className="input" style={{ width: 82, fontSize: '.78rem' }} list="oferta-unidades-compra"
                            placeholder={it.unidad || 'Unidad'} value={it.unidad_compra ?? ''}
                            onChange={(e) => updatePresentacion(idx, { unidad_compra: e.target.value })} />
                          {pideFactor(it.unidad_compra, it.unidad) && (
                            <>
                              <span className="muted" style={{ fontSize: '.72rem' }}>de</span>
                              <input type="number" className="input mono" style={{ width: 58, textAlign: 'right', fontSize: '.78rem' }} min={0} step="any"
                                title={`¿Cuántas ${it.unidad || 'unidades'} trae cada ${normalizarUnidad(it.unidad_compra)}?`}
                                value={it.factor_compra ?? ''} onChange={(e) => updatePresentacion(idx, { factor_compra: e.target.value === '' ? null : Math.max(0, Number(e.target.value) || 0) })} />
                            </>
                          )}
                        </div>
                        <div className="muted" style={{ fontSize: '.7rem', marginTop: '.15rem' }}>
                          {usaUnidadCompra(it)
                            ? <>= {cantidadEnUso(it, it.cantidad)} {it.unidad}{it.precio > 0 ? <> · {money(costoPorUnidadDeUso(it, it.precio))}/{it.unidad}</> : null}</>
                            : <>en {it.unidad || 'unidad de uso'}</>}
                        </div>
                      </td>
                    )}
                    <td className="num">
                      <input type="number" className="input mono" style={{ width: 64, textAlign: 'right' }} min={0} step="any"
                        value={it.cantidad} onChange={(e) => updateItemCampo(idx, { cantidad: Math.max(0, Number(e.target.value) || 0) })} />
                    </td>
                    <td className="num">
                      <input type="text" inputMode="decimal" className="input mono" style={{ width: 95, textAlign: 'right' }}
                        value={it.precioStr} placeholder="0,00" onChange={(e) => updateItemPrecio(idx, e.target.value)} />
                      {tasaAplicada > 0 && parseDecimal(it.precioStr) > 0 && (
                        <div className="muted mono" style={{ fontSize: '.66rem', whiteSpace: 'nowrap' }}>
                          ≈ {formatearBs(calcularMontoBs(parseDecimal(it.precioStr), tasaAplicada))}
                        </div>
                      )}
                    </td>
                    <td className="num mono">
                      {tipoTasa === 'usdt' ? `USDT ${formatearNumeroEs(totOriginal)}` : money(totOriginal, monedaCot)}
                      {monedaCot === 'EUR' && totBcv > 0 ? (
                        <div className="muted" style={{ fontSize: '.68rem', whiteSpace: 'nowrap' }}>
                          {money(totBcv, 'USD')} a BCV · {tasaAplicada > 0 ? formatearBs(calcularMontoBs(totOriginal, tasaAplicada)) : money(totBs, 'Bs')}
                        </div>
                      ) : (
                        tasaAplicada > 0 && totOriginal > 0 && (
                          <div className="muted" style={{ fontSize: '.68rem', whiteSpace: 'nowrap' }}>
                            {formatearBs(calcularMontoBs(totOriginal, tasaAplicada))}
                          </div>
                        )
                      )}
                    </td>
                    <td className="num">
                      <input type="text" inputMode="decimal" className="input mono" style={{ width: 95, textAlign: 'right' }}
                        value={it.precioUsdStr} placeholder="—" onChange={(e) => updateItemPrecioUsd(idx, e.target.value)} />
                    </td>
                    <td className="num mono">{totUsd > 0 ? money(totUsd) : '—'}</td>
                    <td className="num mono" style={{ color: dif > 0 ? 'var(--success)' : undefined }}>{totUsd > 0 ? money(dif) : '—'}</td>
                    <td className="num mono">{it.precio_usd ? `${pct.toFixed(2)}%` : '—'}</td>
                    <td className="num" style={{ whiteSpace: 'nowrap' }}>
                      <button type="button" className="btn btn-sm btn-ghost" style={{ padding: '0 .35rem' }}
                        onClick={() => agregarVariante(idx)} title="Agregar otra marca/modelo de este producto">＋ marca</button>
                      {(it._variante || it._agregado) && (
                        <button type="button" className="btn btn-sm btn-ghost" style={{ padding: '0 .35rem', color: 'var(--danger)' }}
                          onClick={() => quitarItem(idx)} title={it._agregado ? 'Quitar este producto' : 'Quitar esta variante'}>✕</button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={(esServicio ? 8 : 7) + (conNombreInv ? 1 : 0)} className="num" style={{ fontWeight: 700 }}>SUBTOTAL</td>
                <td className="num mono" style={{ fontWeight: 700 }}>
                  {tipoTasa === 'usdt' ? `USDT ${formatearNumeroEs(totalMonedaOriginal)}` : money(totalMonedaOriginal, monedaCot)}
                  {monedaCot === 'EUR' && bcvSubtotal > 0 ? (
                    <div className="muted" style={{ fontSize: '.68rem', whiteSpace: 'nowrap' }}>
                      {money(bcvSubtotal, 'USD')} a BCV · {tasaAplicada > 0 ? formatearBs(calcularMontoBs(totalMonedaOriginal, tasaAplicada)) : money(totalBsBcv, 'Bs')}
                    </div>
                  ) : (
                    tasaAplicada > 0 && totalMonedaOriginal > 0 && (
                      <div className="muted" style={{ fontSize: '.68rem', whiteSpace: 'nowrap' }}>
                        {formatearBs(calcularMontoBs(totalMonedaOriginal, tasaAplicada))}
                      </div>
                    )
                  )}
                </td>
                <td></td>
                <td className="num mono" style={{ fontWeight: 700 }}>{usdTotal > 0 ? money(usdTotal) : '—'}</td>
                <td className="num mono" style={{ fontWeight: 700 }}>{usdTotal > 0 ? money(bcvSubtotal - usdTotal) : '—'}</td>
                <td></td>
                <td></td>
              </tr>
            </tfoot>
          </table>
          <datalist id="oferta-unidades-compra">
            {['BULTO', 'CAJA', 'SACO', 'PAQUETE', 'CUÑETE', 'GALON', 'BIDON', 'TAMBOR', 'ROLLO', 'DOCENA', 'BOBINA', 'RESMA'].map((u) => <option key={u} value={u} />)}
          </datalist>
        </div>
        {!esServicio && items.some((i) => usaUnidadCompra(i)) && (
          <small className="hint muted" style={{ display: 'block', marginTop: '.3rem' }}>
            📦 Cantidad y precio van en la medida del proveedor. Al recibir, el inventario entra en la unidad de uso (ej.: 10 BULTO de 50 = 500 KILOGRAMO, y el costo por kilo es el precio ÷ 50).
          </small>
        )}
        {puedeAgregarProductos && (
          <AgregarProductoCompra
            skusPresentes={skusEnOferta}
            actorEmail={registradoPorEmail}
            onAgregar={agregarProducto}
            hint={ofertaEdit?.estado === 'aceptada'
              ? 'Se suma a la cotización aceptada; al guardar, la OC toma el producto con su precio y sigue esperando la aprobación del Gerente General.'
              : 'Se suma a esta cotización con su cantidad y precio.'}
          />
        )}
      </div>

      {/* Totales BCV/USD/diferencia */}
      <div className="card" style={{ background: 'var(--bg-2)', padding: '.8rem', marginBottom: '.75rem' }}>
        <div className="card-title" style={{ marginBottom: '.5rem' }}><span>💵 Totales</span></div>
        <div className="mono" style={{ fontSize: '.9rem', lineHeight: 1.7 }}>
          {monedaCot === 'EUR' && <div>Total cotización en EUR a BCV: <strong>{bcvSubtotal > 0 ? money(totalMonedaOriginal, 'EUR') : '—'}</strong></div>}
          <div>Total ({cfgTasa.titulo}): <strong>{precioTotal > 0 ? (tipoTasa === 'usdt' ? `USDT ${formatearNumeroEs(precioTotal)}` : money(precioTotal, 'USD')) : '—'}</strong></div>
          {tasaAplicada > 0 && (monedaCot === 'EUR' ? totalMonedaOriginal : precioTotal) > 0 && (
            <div style={{ color: '#f59e0b' }}>
              Conversión a Bolívares ({cfgTasa.badgeCorto} · {formatearBs(tasaAplicada)}):{' '}
              <strong>{formatearBs(calcularMontoBs(monedaCot === 'EUR' ? totalMonedaOriginal : precioTotal, tasaAplicada))}</strong>
            </div>
          )}
          {montoExento > 0 && (
            <div style={{ color: 'var(--text-muted)' }}>
              Monto exento (0% IVA): <strong className="mono">{money(montoExento)}</strong>
              {' · '}Base gravada: <strong className="mono">{money(subtotalGravado)}</strong>
            </div>
          )}
          <div>Total USD: <strong style={{ color: 'var(--success)' }}>{precioEfectivo > 0 ? money(precioEfectivo) : '—'}</strong></div>
          {ahorroEfectivo && (
            <div>Diferencia: <strong>{money(ahorroEfectivo.diferencia)}</strong> <span className="badge success" style={{ marginLeft: '.3rem' }}>−{ahorroEfectivo.pct.toFixed(2)}%</span></div>
          )}
        </div>
        {/* Descuento OBTENIDO (negociado): reduce el monto de la factura. */}
        <div className="form-row" style={{ marginTop: '.6rem' }}>
          <label>Descuento obtenido (opcional)</label>
          <input className="input mono" type="text" inputMode="decimal" value={descuentoStr}
            onChange={(e) => setDescuentoStr(limpiarMontoEs(e.target.value))} placeholder="0,00" style={{ maxWidth: 200 }} />
          <small className="hint muted">
            Descuento negociado que se le resta al monto. Factura a pagar:{' '}
            <strong className="mono" style={{ color: 'var(--primary-3)' }}>{money(facturaNeta)}</strong>
            {descuentoObt > 0 && <> · descuento <strong className="mono">{money(descuentoObt)}</strong></>}
          </small>
        </div>
      </div>

      {/* Impuestos: IVA e IGTF, por % o por monto (sincronizados). Se suman al total a pagar. */}
      <div className="card" style={{ background: 'var(--bg-2)', padding: '.8rem', marginBottom: '.75rem' }}>
        <div className="card-title" style={{ marginBottom: '.5rem' }}>
          <span>🧾 Impuestos <span className="muted" style={{ fontWeight: 400 }}>(IVA se calcula sobre la base gravada neta {money(baseGravadaNeta)}{montoExento > 0 ? ` [excluye ${money(montoExento)} exento]` : ''} y se suma al total, salvo que los precios ya traigan el IVA)</span></span>
        </div>

        {/* IVA */}
        <div className="form-row" style={{ marginBottom: '.5rem' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '.5rem', cursor: 'pointer' }}>
            <input type="checkbox" checked={incluyeIva} onChange={(e) => toggleIva(e.target.checked)} />
            <span>Incluye IVA</span>
          </label>
          {incluyeIva && (
            <div style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap', alignItems: 'center', marginTop: '.35rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <span className="muted" style={{ fontSize: '.72rem' }}>%</span>
                <input className="input mono" type="text" inputMode="decimal" style={{ width: 110, textAlign: 'right' }}
                  value={ivaPctStr} placeholder="16" onChange={(e) => setIvaPct(limpiarMontoEs(e.target.value))} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <span className="muted" style={{ fontSize: '.72rem' }}>Monto</span>
                <input className="input mono" type="text" inputMode="decimal" style={{ width: 140, textAlign: 'right' }}
                  value={ivaMontoStr} placeholder="0,00" onChange={(e) => setIvaMonto(limpiarMontoEs(e.target.value))} />
              </div>
              <span className="muted" style={{ fontSize: '.78rem', alignSelf: 'flex-end', paddingBottom: '.4rem' }}>IVA: <strong className="mono">{money(ivaMonto)}</strong>{ivaIncluido ? ' (ya adentro de los precios)' : ''}</span>
            </div>
          )}
          {incluyeIva && (
            <label style={{ display: 'flex', alignItems: 'flex-start', gap: '.5rem', cursor: 'pointer', marginTop: '.4rem', fontSize: '.85rem' }}>
              <input type="checkbox" checked={ivaIncluido} onChange={(e) => toggleIvaIncluido(e.target.checked)} style={{ marginTop: '.2rem' }} />
              <span>
                Los precios cotizados <strong>ya traen el IVA</strong> (factura de punto de venta).
                <small className="hint muted" style={{ display: 'block' }}>
                  El monto se guarda para la retención y el libro fiscal, pero no se suma otra vez al total. Si cargás el %, el monto se calcula sobre la base sin IVA (factura ÷ (1 + %)), como lo imprime la factura.
                </small>
              </span>
            </label>
          )}
        </div>

        {/* IGTF */}
        <div className="form-row" style={{ marginBottom: '.5rem' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '.5rem', cursor: 'pointer' }}>
            <input type="checkbox" checked={incluyeIgtf} onChange={(e) => toggleIgtf(e.target.checked)} />
            <span>Incluye IGTF</span>
          </label>
          {incluyeIgtf && (
            <div style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap', alignItems: 'center', marginTop: '.35rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <span className="muted" style={{ fontSize: '.72rem' }}>%</span>
                <input className="input mono" type="text" inputMode="decimal" style={{ width: 110, textAlign: 'right' }}
                  value={igtfPctStr} placeholder="3" onChange={(e) => setIgtfPct(limpiarMontoEs(e.target.value))} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <span className="muted" style={{ fontSize: '.72rem' }}>Monto</span>
                <input className="input mono" type="text" inputMode="decimal" style={{ width: 140, textAlign: 'right' }}
                  value={igtfMontoStr} placeholder="0,00" onChange={(e) => setIgtfMonto(limpiarMontoEs(e.target.value))} />
              </div>
              <span className="muted" style={{ fontSize: '.78rem', alignSelf: 'flex-end', paddingBottom: '.4rem' }}>IGTF: <strong className="mono">{money(igtfMonto)}</strong></span>
            </div>
          )}
        </div>

        {/* Ajuste declarado frente a la factura (con signo): lo que ningún renglón explica. */}
        <div className="form-row" style={{ marginBottom: '.5rem' }}>
          <label>Ajuste frente a la factura (opcional, ± con signo)</label>
          <div style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <input className="input mono" type="text" inputMode="decimal" style={{ width: 140, textAlign: 'right' }}
              value={ajusteStr} placeholder="0,00" onChange={(e) => setAjusteStr(limpiarMontoEs(e.target.value, true))} />
            <input className="input" type="text" maxLength={120} style={{ flex: 1, minWidth: 220 }}
              value={ajusteMotivo} placeholder="Motivo (p. ej. redondeo de precios unitarios de la factura N.º …)" onChange={(e) => setAjusteMotivo(e.target.value)} />
          </div>
          <small className="hint muted">Para que la OC dé exactamente lo que dice la factura cuando los precios unitarios redondeados no cierran al céntimo. Se ve en el pie de la OC con su motivo.</small>
        </div>

        <div className="mono" style={{ fontSize: '.95rem', borderTop: '1px solid var(--border)', paddingTop: '.5rem' }}>
          Total a pagar (con impuestos): <strong style={{ color: 'var(--primary-3)' }}>{money(totalConImpuestos)}</strong>
          {tasaAplicada > 0 && totalConImpuestos > 0 && (
            <> · <strong style={{ color: '#f59e0b' }}>{formatearBs(calcularMontoBs(monedaCot === 'EUR' ? monedaDesdeUsdBcv(totalConImpuestos, 'EUR', tasasCot) : totalConImpuestos, tasaAplicada))}</strong></>
          )}
          {(ivaMonto > 0 || igtfMonto > 0 || ajusteMonto !== 0) && (
            <span className="muted" style={{ fontSize: '.78rem' }}> {' '}= {money(facturaNeta)}{ivaMonto > 0 ? (ivaAdentro ? ` (con IVA ${money(ivaMonto)} adentro)` : ` + IVA ${money(ivaMonto)}`) : ''}{igtfMonto > 0 ? ` + IGTF ${money(igtfMonto)}` : ''}{ajusteMonto !== 0 ? ` ${ajusteMonto > 0 ? '+' : '−'} ajuste ${money(Math.abs(ajusteMonto))}` : ''}</span>
          )}
        </div>
      </div>

      <div className="form-grid">
        <div className="form-row">
          <label>Fecha de entrega prometida</label>
          <input type="date" className="input" value={fechaEntrega} onChange={(e) => setFechaEntrega(e.target.value)} />
        </div>
        <div className="form-row">
          <label>Condiciones del Pago *</label>
          <select
            className="select"
            value={condiciones}
            onChange={(e) => {
              const v = e.target.value;
              setCondiciones(v);
              if (v === 'credito' && !detalle.credito) {
                const base = orden.oc_aprobada_en ?? orden.oc_creada_en ?? orden.created_at ?? new Date().toISOString();
                setD({ credito: normalizarCreditoDetalle({ modalidad: 'dias', dias: 15 }, base) });
              }
            }}
            required
          >
            <option value="">— elegir —</option>
            {CONDICIONES_PAGO.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </div>
      </div>

      {condiciones === 'credito' && (
        <CamposCreditoForm
          value={detalle.credito}
          onChange={(credito) => setD({ credito })}
          fechaBaseIso={orden.oc_aprobada_en ?? orden.oc_creada_en ?? orden.created_at}
        />
      )}

      <div className="form-row">
        <label>Notas</label>
        <textarea className="textarea" placeholder="Comentarios sobre la oferta, exclusiones, garantías…" value={notas} onChange={(e) => setNotas(e.target.value)} />
      </div>

      {/* Datos técnicos del producto ofertado (opcionales) */}
      <div className="card" style={{ background: 'var(--bg-2)', padding: '.8rem', marginBottom: '.75rem' }}>
        <div className="card-title" style={{ marginBottom: '.5rem' }}><span>📋 Datos técnicos del producto <span className="muted" style={{ fontWeight: 400 }}>(opcional)</span></span></div>
        <div className="form-grid">
          <div className="form-row"><label>Marca</label><input className="input" value={detalle.marca ?? ''} onChange={(e) => setD({ marca: e.target.value })} /></div>
          <div className="form-row"><label>Modelo</label><input className="input" value={detalle.modelo ?? ''} onChange={(e) => setD({ modelo: e.target.value })} /></div>
          <div className="form-row"><label>Procedencia</label><input className="input" value={detalle.procedencia ?? ''} onChange={(e) => setD({ procedencia: e.target.value })} placeholder="País / origen" /></div>
          <div className="form-row"><label>Materiales</label><input className="input" value={detalle.materiales ?? ''} onChange={(e) => setD({ materiales: e.target.value })} /></div>
          <div className="form-row"><label>Dimensiones</label><input className="input" value={detalle.dimensiones ?? ''} onChange={(e) => setD({ dimensiones: e.target.value })} placeholder="Ej.: 120 × 80 × 40 cm" /></div>
          <div className="form-row"><label>Peso</label><input className="input" value={detalle.peso ?? ''} onChange={(e) => setD({ peso: e.target.value })} placeholder="Ej.: 25 kg" /></div>
          <div className="form-row" style={{ gridColumn: '1 / -1' }}><label>Nivel de calidad</label><input className="input" value={detalle.calidad ?? ''} onChange={(e) => setD({ calidad: e.target.value })} placeholder="Ej.: Industrial / Premium / Estándar" /></div>
        </div>
      </div>

      {/* Costos logísticos: ¿incluidos o por cuenta del comprador? */}
      <div className="card" style={{ background: 'var(--bg-2)', padding: '.8rem', marginBottom: '.75rem' }}>
        <div className="card-title" style={{ marginBottom: '.5rem' }}><span>🚚 Costos logísticos <span className="muted" style={{ fontWeight: 400 }}>(¿incluidos en el precio o por cuenta del comprador?)</span></span></div>
        <div className="form-grid">
          {([
            { k: 'flete', label: 'Flete' },
            { k: 'transporte', label: 'Transporte' },
            { k: 'embalaje', label: 'Embalaje' },
            { k: 'seguros', label: 'Seguros' },
          ] as const).map((c) => (
            <div className="form-row" key={c.k}>
              <label>{c.label}</label>
              <select className="select" value={detalle.logistica?.[c.k] ?? ''} onChange={(e) => setLog(c.k, (e.target.value || null) as CostoLogistico)}>
                <option value="">— sin especificar —</option>
                <option value="incluido">Incluido en el precio</option>
                <option value="por_cuenta">Por cuenta del comprador</option>
              </select>
            </div>
          ))}
        </div>
      </div>

      <div className="form-row">
        <label>Cargue la cotización del proveedor <span className="muted" style={{ fontWeight: 400 }}>(hasta 4 fotos/PDF · opcional)</span></label>
        <input type="file" className="input" accept="application/pdf,image/*" multiple onChange={handleFileChange} />
        {pdfFiles.length > 0 && (
          <div style={{ marginTop: '.35rem', display: 'flex', flexDirection: 'column', gap: '.2rem' }}>
            {pdfFiles.map((f, i) => (
              <div key={`${f.name}-${i}`} className="muted" style={{ fontSize: '.78rem', display: 'flex', alignItems: 'center', gap: '.4rem' }}>
                ✓ {f.name} ({(f.size / 1024).toFixed(0)} KB)
                <button type="button" className="btn btn-sm btn-ghost" style={{ padding: '0 .35rem', color: 'var(--danger)' }}
                  onClick={() => quitarArchivo(i)} title="Quitar este archivo">✕</button>
              </div>
            ))}
          </div>
        )}
        {isEdit && (
          adjuntosExist.length > 0 ? (
            <div style={{ marginTop: '.35rem' }}>
              <div className="muted" style={{ fontSize: '.74rem', marginBottom: '.2rem' }}>📎 Adjuntos actuales (los nuevos se suman; podés quitar los que no quieras):</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '.2rem' }}>
                {adjuntosExist.map((a, i) => (
                  <div key={a.path ?? i} className="muted" style={{ fontSize: '.78rem', display: 'flex', alignItems: 'center', gap: '.4rem' }}>
                    📎 {a.filename ?? 'adjunto'}
                    <button type="button" className="btn btn-sm btn-ghost" style={{ padding: '0 .35rem', color: 'var(--danger)' }}
                      onClick={() => setAdjuntosExist((prev) => prev.filter((_, k) => k !== i))} title="Quitar este adjunto">✕</button>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="muted" style={{ fontSize: '.78rem', marginTop: '.25rem' }}>Sin adjuntos. Cargá las fotos/PDF de la cotización si querés.</div>
          )
        )}
        <div className="muted" style={{ fontSize: '.72rem', marginTop: '.25rem' }}>
          PDF o imágenes · máximo 4 archivos · 10 MB c/u. Podés ir agregando varias fotos de la cotización.
        </div>
      </div>
    </Modal>
  );
}
