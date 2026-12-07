import { Fragment, useEffect, useState, useMemo } from 'react';
import { EmptyState } from '@/shared/ui/EmptyState';
import { ConfirmDialog } from '@/shared/ui/Modal';
import { toast } from '@/shared/ui/Toast';
import { notify } from '@/shared/lib/notify';
import { date, money, moneyUnit } from '@/shared/lib/format';
import type {
  OfertaProveedor,
  Orden,
  Proveedor,
} from '@/shared/lib/types';
import { listOfertasDeOrdenes, aceptarOferta as aceptarOfertaRepo, revertirAceptacion, actualizarOferta, getPdfOfertaSignedUrl, descuentoEfectivo, eliminarOferta, comparativaPorProducto, adjuntosDeOferta, subirAdjuntosOferta } from './ofertas.repository';
import { listSubOcs, getOrdenById } from './pedidos.repository';
import { getStatsForProveedores, type ProveedorStats } from './evaluaciones.repository';
import { scoreOfertas, montoFinalOferta, type ScoredOferta } from './score';
import { ivaContraOferta } from './cuadreOc';
import { aprobarOrdenConOferta, fijarDestinoEntregaOc, sincronizarOrdenConOfertaAceptada } from './pedidos.repository';
import type { DestinoEntregaOc } from './AceptarOfertaModal';
import { skusSinCotizar, recortarOfertaAHija } from './subOc';
import { AgregarOfertaModal } from './AgregarOfertaModal';
import { esOfertaAceptadaDeEstaOc, esSubOrden, ordenDeOfertas, ordenesConOfertasDe, unificarPorProveedor } from './ordenDeOfertas';
import { AceptarOfertaModal } from './AceptarOfertaModal';
import { ImagenesSolicitud } from './ImagenesSolicitud';
import type { ItemOrden } from '@/shared/lib/types';
import { bsDesdeUsdBcv, monedaDesdeUsdBcv } from './cotizacionMoneda';
import { calcularMontoBs, formatearBs, resumenTasaGuardada } from './tasaCotizacion';

interface Props {
  orden: Orden;
  proveedorMap: Map<string, Proveedor>;
  canDecidir: boolean;            // solo el jefe (admin): aceptar oferta = aprobar
  canCrearOferta?: boolean;       // admin o analista: cargar ofertas de proveedores
  actorEmail: string;
  reloadKey?: number;
  onAccepted: () => void;
  onAddOferta: () => void;
  /** Abre el detalle de otra orden (se usa para saltar a la OP madre desde una sub-OC). */
  onAbrirOrden?: (ordenId: string) => void;
}

export function OfertasComparativa({
  orden,
  proveedorMap,
  canDecidir,
  canCrearOferta,
  actorEmail,
  reloadKey,
  onAccepted,
  onAddOferta,
  onAbrirOrden,
}: Props) {
  // Moneda de la ORDEN: los precios «BCV» de las ofertas están en ella (antes siempre se rotulaban en $).
  const mo = orden.moneda === 'Bs' ? 'Bs' : 'USD';
  const [ofertas, setOfertas] = useState<OfertaProveedor[]>([]);
  const [stats, setStats] = useState<Map<string, ProveedorStats>>(new Map());
  const [loading, setLoading] = useState(true);
  const [confirmando, setConfirmando] = useState<ScoredOferta | null>(null);
  const [eliminando, setEliminando] = useState<OfertaProveedor | null>(null);
  const [editando, setEditando] = useState<OfertaProveedor | null>(null);
  const [expandido, setExpandido] = useState<Set<string>>(new Set());
  const [bump, setBump] = useState(0);
  // SKUs ya asignados a una sub-OC (multiproveedor): se ocultan de las ofertas restantes,
  // así el detalle solo muestra los productos que quedan pendientes por asignar.
  const [lockedSkus, setLockedSkus] = useState<Set<string>>(new Set());
  // En una orden HIJA: ítems de la OP madre que quedaron SIN asignar a ningún proveedor.
  const [pendientesMadre, setPendientesMadre] = useState<ItemOrden[]>([]);
  // Oferta aceptada → sub-OC creada por ese proveedor (cuántos ítems tomó + su código),
  // para mostrar "Aceptada · orden de N ítem(s)" en la comparativa.
  const [subOcPorProv, setSubOcPorProv] = useState<Map<string, { items: number; codigo: string }>>(new Map());
  // Proveedores con otra sub-OC VIVA (para no dejar que una hija re-elija la oferta de un hermano).
  const [provOcupados, setProvOcupados] = useState<Set<string>>(new Set());
  // SKUs que ya compra OTRA sub-OC viva (no esta): al elegir una oferta salen en gris y no se
  // pueden marcar, para no pagar dos veces el mismo producto.
  const [skusAjenos, setSkusAjenos] = useState<Set<string>>(new Set());

  /* La OC congela los impuestos de su oferta al crearse. Si después se edita la
     oferta, `resincronizarOcDesdeOferta` solo re-sincroniza mientras la orden
     está en «OC creada»: más adelante NO se toca sola, a propósito, porque el
     monto ya está en la cola de Tesorería. El problema era que tampoco avisaba.
     En una sub-OC la oferta cotiza más productos, así que se compara contra el
     recorte prorrateado, no contra la oferta entera.

     Va ACÁ ARRIBA, con el resto de los hooks, y no abajo junto a donde se usa:
     más abajo hay dos `return` tempranos (cargando y sin ofertas). Un hook
     después de un return se ejecuta en unos renders y en otros no, y React corta
     con el error #310 — «se renderizaron más hooks que en el render anterior».
     Eso dejaba la pantalla en «Esta pantalla falló» apenas terminaban de cargar
     las ofertas. */
  const desfaseImpuestos = useMemo(() => {
    if (!orden.proveedor_id) return null;
    const aceptada = ofertas.find((x) => x.estado === 'aceptada' && x.proveedor_id === orden.proveedor_id);
    if (!aceptada) return null;
    const parte = orden.parent_orden_id
      ? recortarOfertaAHija(aceptada, (orden.items ?? []).map((it) => it.sku))
      : aceptada;
    return ivaContraOferta(orden, parte);
  }, [orden, ofertas]);

  const [syncingImpuestos, setSyncingImpuestos] = useState(false);

  // Oferta «Aceptada» con la orden todavía en «aprobada» (sin sub-OC que la explique):
  // la OC no llegó a crearse. Se ofrece liberar la oferta para volver a elegirla.
  const [liberando, setLiberando] = useState(false);
  async function handleLiberarAceptada(ofertaId: string) {
    setLiberando(true);
    try {
      await revertirAceptacion(ofertaId);
      toast('La oferta volvió a quedar pendiente: elegila de nuevo para crear la OC', 'success');
      onAccepted();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo liberar la oferta', 'error');
    } finally {
      setLiberando(false);
    }
  }
  async function handleSincronizarImpuestos() {
    setSyncingImpuestos(true);
    try {
      await sincronizarOrdenConOfertaAceptada(orden.id, actorEmail);
      toast('IVA y total de la orden sincronizados con la cotización aceptada', 'success');
      onAccepted();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo sincronizar', 'error');
    } finally {
      setSyncingImpuestos(false);
    }
  }

  const toggleExpand = (id: string) => setExpandido((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  // Lista de proveedores (para mostrar el nombre fijo al editar una oferta).
  const proveedores = Array.from(proveedorMap.values());
  // Orden HIJA (sub-OC multiproveedor): las ofertas viven en la orden PADRE. En la hija se
  // muestran TODAS las ofertas del padre (como una orden normal, con la elegida marcada) y un
  // aviso de los artículos que quedaron pendientes por asignar a otro proveedor.
  const esHija = esSubOrden(orden);
  // El código de la OP madre = el de la hija sin el sufijo «-N» (ej. SP-2026-0064-1 → SP-2026-0064).
  const codigoMadre = esHija ? orden.codigo.replace(/-\d+$/, '') : orden.codigo;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    // Una hija lee las ofertas de su PADRE; una orden normal, las suyas. La regla
    // vive en `ordenDeOfertas`: guardar y excluir tienen que resolver lo mismo.
    const madreId = ordenDeOfertas(orden);
    // Se miran los DOS lugares: las ofertas que quedaron guardadas en la hija
    // mientras guardar y leer discrepaban siguen ahí, y aparecen sin moverlas.
    listOfertasDeOrdenes(ordenesConOfertasDe(orden))
      .then(async (todas) => {
        if (cancelled) return;
        const rows = unificarPorProveedor(todas, madreId);
        setOfertas(rows);
        const pids = Array.from(new Set(rows.map((r) => r.proveedor_id)));
        // Sub-OC del padre (para saber qué ítems ya se asignaron) y, en una hija, la OP madre
        // (para listar lo que quedó pendiente). En orden normal, las sub-OC son las suyas.
        const [s, hijas, madre] = await Promise.all([
          getStatsForProveedores(pids),
          listSubOcs(madreId),
          esHija ? getOrdenById(madreId) : Promise.resolve(null),
        ]);
        if (cancelled) return;
        setStats(s);
        // Ítems ya cubiertos por una sub-OC: en el PADRE se ocultan del detalle de las ofertas
        // restantes; en una HIJA NO se filtra el detalle (se ven las ofertas completas).
        const locked = new Set<string>();
        for (const h of hijas) for (const it of (h.items ?? [])) if (it.sku) locked.add(it.sku);
        setLockedSkus(esHija ? new Set() : locked);
        // Lo que ya compran las OTRAS sub-OC vivas (excluye la propia): en el modal de elección
        // sale en gris. Las muertas no cuentan: sus ítems volvieron a quedar libres.
        const ajenos = new Set<string>();
        for (const h of hijas) {
          if (h.id === orden.id) continue;
          if (['cancelada', 'anulada', 'rechazada', 'desistida_proveedor', 'reasignada'].includes(h.estado)) continue;
          for (const it of (h.items ?? [])) if (it.sku) ajenos.add(it.sku);
        }
        setSkusAjenos(ajenos);
        // Sub-OC por proveedor: cuántos ítems tomó cada uno (suma si tiene varias) + su código.
        const subMap = new Map<string, { items: number; codigo: string }>();
        for (const h of hijas) {
          if (!h.proveedor_id) continue;
          const prev = subMap.get(h.proveedor_id);
          subMap.set(h.proveedor_id, {
            items: (prev?.items ?? 0) + (h.items ?? []).length,
            codigo: prev?.codigo || (h.oc_codigo ?? h.codigo),
          });
        }
        setSubOcPorProv(subMap);
        // Proveedores que YA tiene otra hija viva: una hija sin proveedor no puede re-elegir
        // la oferta de esos (compraría dos veces lo mismo). Canceladas/anuladas no cuentan.
        setProvOcupados(new Set(
          hijas
            .filter((h) => h.proveedor_id && h.id !== orden.id && !['cancelada', 'anulada'].includes(h.estado))
            .map((h) => h.proveedor_id as string),
        ));
        // Artículos de la OP madre que no quedaron en ninguna sub-OC = pendientes por asignar.
        setPendientesMadre(esHija && madre ? (madre.items ?? []).filter((it) => !locked.has(it.sku)) : []);
      })
      .catch((e: unknown) => {
        if (!cancelled) toast(e instanceof Error ? e.message : 'Error al cargar ofertas', 'error');
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [orden.id, reloadKey, bump]);

  const scored = scoreOfertas(ofertas, stats);

  async function confirmarEliminar(of: OfertaProveedor) {
    try {
      await eliminarOferta(of.id);
      setOfertas((prev) => prev.filter((o) => o.id !== of.id));
      toast('Oferta eliminada', 'success');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo eliminar la oferta', 'error');
    } finally {
      setEliminando(null);
    }
  }

  async function abrirPdf(path: string) {
    try {
      const url = await getPdfOfertaSignedUrl(path);
      window.open(url, '_blank', 'noopener');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo abrir el PDF', 'error');
    }
  }
  // Imágenes de referencia de la SOLICITUD (SP): conviven con las fotos de las ofertas, no se borran.
  const imagenesSp = orden.imagenes?.length ? orden.imagenes : (orden.imagen_path ? [{ path: orden.imagen_path, filename: 'imagen.jpg' }] : []);

  /**
   * Confirma la oferta con la(s) marca(s) elegida(s) en el modal: si un producto
   * venía en varias marcas, `itemsElegidos` trae solo la marca escogida por producto.
   * Se persisten en la oferta (items + totales recalculados) para que la OC y el
   * ahorro por efectivo cuadren, y luego se acepta y se crea la OC.
   */
  async function confirmarAceptacion(
    s: ScoredOferta,
    itemsElegidos: ItemOrden[],
    bcvTotal: number,
    usdTotal: number,
    motivo: string,
    adjuntosFiles: File[],
    modalidadPago: 'usd' | 'bs' = 'usd',
    destino: DestinoEntregaOc | null = null,
  ) {
    if (!itemsElegidos.some((it) => (Number(it.precio) || 0) > 0 || (Number(it.precio_usd) || 0) > 0)) {
      toast('Cargá al menos un precio: las marcas elegidas están en $0.', 'error');
      return;
    }
    try {
      // Adjuntos de la observación (imágenes/PDF): se suben al bucket de ofertas.
      const motivoAdjuntos = adjuntosFiles.length
        ? await subirAdjuntosOferta(orden.id, s.oferta.proveedor_id, adjuntosFiles)
        : [];
      // Monto final según modalidad elegida por el analista
      const montoFinal = modalidadPago === 'usd'
        ? (usdTotal > 0 ? usdTotal : bcvTotal)
        : (bcvTotal > 0 ? bcvTotal : usdTotal);
      const efectivo = modalidadPago === 'usd' && usdTotal > 0 ? usdTotal : null;
      // Colapso de MARCAS: si un producto venía cotizado en varias marcas, la oferta se
      // queda con la elegida. OJO: solo se colapsan las marcas de los productos que se
      // COMPRAN; los demás renglones de la oferta se conservan intactos. Antes se
      // guardaba `itemsElegidos` tal cual, así que los productos que no se compraban
      // (ya tomados por otra sub-OC, o destildados) se BORRABAN de la oferta y se perdía
      // esa cotización para siempre (SP-2026-0123: FILTROS JK quedó con 2 de 4 ítems).
      const elegidoPorSku = new Map(itemsElegidos.map((it) => [it.sku, it]));
      const skusResueltos = new Set<string>();
      const itemsOferta: ItemOrden[] = [];
      for (const it of s.oferta.items ?? []) {
        const elegido = elegidoPorSku.get(it.sku);
        if (!elegido) { itemsOferta.push(it); continue; }   // no se compra: se conserva igual
        if (skusResueltos.has(it.sku)) continue;            // variante descartada del producto comprado
        skusResueltos.add(it.sku);
        itemsOferta.push(elegido);
      }
      // Solo se reescribe si de verdad se colapsó alguna marca (cambió la cantidad de renglones).
      if (itemsOferta.length !== (s.oferta.items ?? []).length) {
        const totalOferta = itemsOferta.reduce((a, it) => a + (Number(it.cantidad) || 0) * (Number(it.precio) || 0), 0);
        await actualizarOferta(s.oferta.id, {
          items: itemsOferta,
          precio_total: Math.round(totalOferta * 100) / 100,
          precio_efectivo: efectivo,
        });
      }
      // Sub-OC (hija): los productos que el analista DESTILDÓ no se le compran a este
      // proveedor, así que salen de la sub-OC y vuelven a quedar pendientes en la madre
      // (desde ahí se le asignan a otro). La sub-OC queda solo con lo tildado.
      const skusElegidos = new Set(itemsElegidos.map((it) => it.sku));
      const ordenParaOc = orden.parent_orden_id
        ? { ...orden, items: orden.items.filter((it) => skusElegidos.has(it.sku)) }
        : orden;
      // La oferta tiene que cotizar todo lo que SÍ se le compra. Se valida ANTES de
      // aceptarla: si el repositorio rechazara después, la oferta ya habría cambiado de
      // estado y no habría forma de volver atrás.
      if (ordenParaOc.parent_orden_id) {
        if (!ordenParaOc.items.length) {
          toast('Tildá al menos un producto de esta sub-OC para comprarle a este proveedor.', 'error');
          return;
        }
        const faltan = skusSinCotizar(ordenParaOc.items, itemsElegidos);
        if (faltan.length) {
          const nombres = faltan.map((sku) => orden.items.find((it) => it.sku === sku)?.nombre ?? sku);
          toast(`Esta oferta no cotiza ${nombres.join(', ')}. Elegí otra oferta o cargá esos precios primero.`, 'error');
          return;
        }
      }
      // 05-11-2026: a dónde se entrega (el almacén que recibe; el delivery lo ve como dirección de recepción).
      if (destino) await fijarDestinoEntregaOc(orden, destino, actorEmail);
      await aceptarOfertaRepo(s.oferta.id, actorEmail, s.score.total);
      try {
        await aprobarOrdenConOferta(
          ordenParaOc,
          s.oferta.proveedor_id,
          itemsElegidos,
          montoFinal,
          s.score.total,
          actorEmail,
          motivo || null,
          motivoAdjuntos.length ? motivoAdjuntos : null,
          modalidadPago,
          s.oferta.id,
        );
      } catch (e) {
        // Son dos escrituras: si la OC no se pudo crear, la oferta no puede quedar
        // «Aceptada» con la orden todavía en «aprobada» (pasó el 27/10/2026 con
        // SP-2026-0216: la comparativa mostraba la elegida y el pie ofrecía repartir
        // entre proveedores). Se deshace la elección y se avisa el error de verdad.
        await revertirAceptacion(s.oferta.id).catch(() => undefined);
        throw new Error(`No se pudo crear la OC, la oferta volvió a quedar pendiente. ${e instanceof Error ? e.message : ''}`.trim());
      }
      notify(`Oferta elegida · ${modalidadPago === 'usd' ? 'pago en $ (divisa)' : 'pago en Bs (BCV)'} · pendiente por aprobación`, 'success', { link: '#/app/pedidos' });
      onAccepted();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'No se pudo elegir la oferta', 'error');
    } finally {
      setConfirmando(null);
    }
  }

  // Las ofertas se cargan/eligen sobre la OP ya APROBADA (etapa Orden de Compra).
  const enEtapaOc = orden.estado === 'aprobada' || orden.estado === 'desistida_proveedor';
  // Cotizaciones: mínimo 1 para poder elegir, máximo 6 para cargar.
  const MIN_OFERTAS = 1, MAX_OFERTAS = 6;
  const minOk = ofertas.length >= MIN_OFERTAS;
  const puedeDecidir = canDecidir && enEtapaOc && minOk;
  const puedeAgregar = (canCrearOferta ?? canDecidir) && enEtapaOc && ofertas.length < MAX_OFERTAS;

  const headLine = (
    <div className="card-title" style={{ marginBottom: '.5rem' }}>
      <span>Ofertas y comparativa</span>
      <span style={{ display: 'flex', gap: '.5rem', alignItems: 'center' }}>
        <span className="muted mono">{scored.length}/{MAX_OFERTAS} oferta(s)</span>
        {puedeAgregar && (
          <button className="btn btn-sm btn-ghost" onClick={onAddOferta}>+ Agregar oferta</button>
        )}
      </span>
    </div>
  );

  if (loading) {
    return (
      <div className="card" style={{ marginTop: '1rem' }}>
        {headLine}
        <p className="hint muted" style={{ margin: 0 }}>Cargando ofertas…</p>
      </div>
    );
  }

  if (!ofertas.length) {
    return (
      <div className="card" style={{ marginTop: '1rem' }}>
        {headLine}
        <EmptyState message="Aún no hay ofertas registradas para esta orden." icon="◇" />
      </div>
    );
  }

  return (
    <div className="card" style={{ marginTop: '1rem' }}>
      {headLine}
      {desfaseImpuestos && (
        <div className="card" style={{ margin: '0 0 .6rem', padding: '.6rem .9rem', background: 'var(--bg-1)', borderColor: 'var(--warning)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '.5rem' }}>
            <div style={{ fontWeight: 600, color: 'var(--warning)', display: 'flex', alignItems: 'center', gap: '.4rem' }}>
              ⚠ Los impuestos de esta OC no coinciden con su oferta aceptada
            </div>
            {canDecidir && (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={syncingImpuestos}
                onClick={handleSincronizarImpuestos}
              >
                {syncingImpuestos ? 'Sincronizando…' : '⚡ Sincronizar IVA y total ahora'}
              </button>
            )}
          </div>
          <div className="hint muted" style={{ fontSize: '.82rem', marginTop: '.25rem' }}>
            La OC arrastra IVA <strong className="mono">{money(desfaseImpuestos.ivaOrden, mo)}</strong>
            {desfaseImpuestos.igtfOrden > 0 && <> e IGTF <strong className="mono">{money(desfaseImpuestos.igtfOrden, mo)}</strong></>}
            {' y la oferta dice '}
            <strong className="mono" style={{ color: 'var(--success)' }}>{money(desfaseImpuestos.ivaOferta, mo)}</strong>
            {desfaseImpuestos.igtfOferta > 0 && <> e <strong className="mono">{money(desfaseImpuestos.igtfOferta, mo)}</strong></>}
            {': la orden difiere por '}
            <strong className="mono" style={{ color: 'var(--warning)' }}>
              {money(Math.abs(desfaseImpuestos.diferencia), mo)}
            </strong>
            {desfaseImpuestos.diferencia > 0 ? ' de más.' : ' de menos.'}
          </div>
        </div>
      )}
      {esHija && (
        <div className="card" style={{ margin: '0 0 .6rem', padding: '.5rem .8rem', background: 'var(--bg-1)', borderColor: 'var(--warning)' }}>
          <div style={{ fontWeight: 600 }}>🧩 Compra multiproveedor — esta es una sub-orden de <span className="mono">{codigoMadre}</span>.</div>
          {pendientesMadre.length > 0 ? (
            <>
              <div className="hint muted" style={{ fontSize: '.82rem', marginTop: '.2rem' }}>Quedaron <strong>{pendientesMadre.length}</strong> artículo(s) pendiente(s) por asignar a otro proveedor:</div>
              <ul style={{ margin: '.25rem 0 0', paddingLeft: '1.1rem', fontSize: '.8rem' }}>
                {pendientesMadre.map((it) => (
                  <li key={it.sku}>{it.nombre}{it.cantidad ? <span className="muted"> · {it.cantidad} {it.unidad ?? ''}</span> : null}</li>
                ))}
              </ul>
              {/* Los pendientes se asignan DESDE LA MADRE (el asignador vive ahí). Sin este
                  salto había que buscar la OP a mano y parecía que no se podían comprar. */}
              {onAbrirOrden && orden.parent_orden_id && (
                <button
                  className="btn btn-sm btn-primary"
                  style={{ marginTop: '.5rem' }}
                  onClick={() => onAbrirOrden(orden.parent_orden_id as string)}
                  title="Abre la OP madre, donde se reparten los productos que faltan entre los demás proveedores"
                >🧩 Ir a {codigoMadre} y asignar lo que falta</button>
              )}
            </>
          ) : (
            <div className="hint muted" style={{ fontSize: '.82rem', marginTop: '.2rem' }}>Todos los artículos de la OP quedaron asignados a algún proveedor.</div>
          )}
        </div>
      )}
      {imagenesSp.length > 0 && (
        <div className="card" style={{ margin: '0 0 .6rem', padding: '.45rem .7rem', background: 'var(--bg-1)', display: 'flex', alignItems: 'center', gap: '.6rem', flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 600 }}>📷 Imágenes de referencia de la solicitud (SP)</span>
          <ImagenesSolicitud imagenes={imagenesSp} />
          <span className="muted" style={{ fontSize: '.74rem' }}>Convive con las fotos de cada oferta (columna PDF/foto) — no se reemplaza.</span>
        </div>
      )}
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Proveedor</th>
              <th className="num">Precio total<div className="muted" style={{ fontWeight: 400, fontSize: '.7rem' }}>BCV · efectivo</div></th>
              <th>Entrega prom.</th>
              <th className="num">Puntualidad</th>
              <th className="num">Calidad</th>
              <th className="num">Cumpl.</th>
              <th className="num">Score</th>
              <th>PDF</th>
              <th>Estado</th>
            </tr>
          </thead>
          <tbody>
            {scored.map((s) => {
              const prov = proveedorMap.get(s.oferta.proveedor_id);
              const recomendada = s.recomendada && s.oferta.estado === 'pendiente';
              // 23/11/2026: en un reparto hay una oferta «aceptada» por OC hija. Marcar como
              // escogida la de ESTA OC (la misma regla del WhatsApp) deja ver las N cotizaciones
              // sin que todas aparezcan como la elegida.
              const aceptada = esOfertaAceptadaDeEstaOc(s.oferta, orden);
              const aceptadaOtraOc = esHija && s.oferta.estado === 'aceptada' && !aceptada;
              // Una hija SIN proveedor (reabierta, o creada por el reparto sin adjudicar) puede
              // volver a elegir CUALQUIER oferta ya decidida de la madre —'aceptada' o
              // 'descartada'— mientras ninguna hermana viva tenga ese proveedor.
              // La 'descartada' es clave: al aceptar una oferta se cerraban todas las demás, así
              // que los ítems que quedaban sin proveedor se topaban con puras ofertas en rojo y
              // no había con qué comprarlos (caso SP-2026-0123).
              const decidida = aceptada || s.oferta.estado === 'descartada';
              const reelegible = esHija && !orden.proveedor_id && decidida && !provOcupados.has(s.oferta.proveedor_id);
              const seleccionable = (s.oferta.estado === 'pendiente' || reelegible) && puedeDecidir;
              const rowBg = recomendada
                ? 'var(--grad-primary-soft)'
                : aceptada
                  ? 'rgba(41,192,129,0.08)'
                  : undefined;
              return (
                <Fragment key={s.oferta.id}>
                  <tr
                    className="row-selectable"
                    onClick={() => toggleExpand(s.oferta.id)}
                    title="Clic para ver el detalle por producto (Bs · USD)"
                    style={{
                      background: rowBg,
                      cursor: 'pointer',
                      borderBottom: seleccionable ? 'none' : undefined,
                    }}
                  >
                    <td>
                      <div>
                        <strong>{prov?.razon_social ?? '—'}</strong>{' '}
                        {recomendada && <span className="badge primary" style={{ marginLeft: '.4rem' }}>★ Recomendada</span>}
                        {aceptada && (
                          <span
                            className="badge success"
                            style={{ marginLeft: '.4rem' }}
                            title={orden.pago_en_divisa ? 'Aceptada para pagar en Divisa ($)' : 'Aceptada para pagar en Bs a tasa BCV'}
                          >
                            Aceptada · {orden.pago_en_divisa ? '💵 Pago en $' : '🏦 Pago en Bs'}
                          </span>
                        )}
                      </div>
                      <div style={{ marginTop: '.2rem', display: 'flex', gap: '.25rem', flexWrap: 'wrap', alignItems: 'center' }}>
                        {s.mejorPrecio && <span className="badge info">Mejor precio</span>}
                        {s.masPuntual && <span className="badge info">Más puntual</span>}
                        {s.mejorCalidad && <span className="badge info">Mejor calidad</span>}
                        <span className="muted" style={{ fontSize: '.74rem' }}>
                          {expandido.has(s.oferta.id) ? '▾ Detalle por producto' : '▸ Clic para ver detalle por producto'}
                        </span>
                      </div>
                    </td>
                    <td className="num mono">
                      {(() => {
                        // El PRECIO TOTAL mostrado es el MONTO FINAL: base − descuento
                        // negociado + IVA + IGTF. Es el mismo número por el que ordena el
                        // score y el que va a quedar en la OC. Antes no restaba el
                        // descuento y la comparativa decía una cosa y la OC otra.
                        const iva = Number(s.oferta.iva) || 0;
                        const igtf = Number(s.oferta.igtf) || 0;
                        const { base, descuento, impuestos, ajuste, final } = montoFinalOferta(s.oferta);
                        const incl = !!s.oferta.iva_incluido && iva > 0;
                        const efe = Number(s.oferta.precio_efectivo) || 0;
                        const ahorro = descuentoEfectivo(s.oferta.precio_total, s.oferta.precio_efectivo);
                        const cotizacion = s.oferta.detalle?.cotizacion;
                        const esEur = cotizacion?.moneda === 'EUR';
                        const totalEur = esEur ? monedaDesdeUsdBcv(final, 'EUR', cotizacion!) : 0;
                        const totalBs = esEur ? bsDesdeUsdBcv(final, cotizacion!) : 0;
                        const resumenTasa = resumenTasaGuardada({
                          metadata: cotizacion?.tipo_tasa ? {
                            tipo: cotizacion.tipo_tasa,
                            tasa_aplicada: Number(cotizacion.tasa_aplicada) || 0,
                            tasa_usd_bcv: cotizacion.tasa_usd_bcv,
                            tasa_eur_bcv: cotizacion.tasa_eur_bcv,
                            tasa_usdt: cotizacion.tasa_usdt,
                          } : null,
                          monedaLegado: cotizacion?.moneda,
                          tasaUsdBcv: cotizacion?.tasa_usd_bcv,
                          tasaEurBcv: cotizacion?.tasa_eur_bcv,
                        });
                        const totalBsTasa = !esEur && resumenTasa && resumenTasa.tasaAplicada > 0 && final > 0
                          ? calcularMontoBs(final, resumenTasa.tasaAplicada)
                          : 0;
                        const desglose = (impuestos > 0 || descuento > 0 || incl || ajuste !== 0);
                        return (
                          <>
                            <strong>{money(final, mo)}</strong>
                            {esEur ? (
                              <div className="muted" style={{ fontSize: '.72rem', marginTop: '.1rem', whiteSpace: 'nowrap' }}>
                                Cotización <strong>💶 EUR BCV</strong>: {money(totalEur, 'EUR')} ·{' '}
                                <span style={{ color: '#f59e0b' }}>
                                  {resumenTasa && resumenTasa.tasaAplicada > 0
                                    ? formatearBs(calcularMontoBs(totalEur, resumenTasa.tasaAplicada))
                                    : money(totalBs, 'Bs')}
                                </span>
                              </div>
                            ) : resumenTasa ? (
                              <div className="muted" style={{ fontSize: '.72rem', marginTop: '.1rem', whiteSpace: 'nowrap' }}>
                                {resumenTasa.emoji} <strong>{resumenTasa.badgeCorto}</strong>
                                {resumenTasa.tasaAplicada > 0 && <> ({formatearBs(resumenTasa.tasaAplicada)})</>}
                                {totalBsTasa > 0 && <> · <span style={{ color: '#f59e0b', fontWeight: 600 }}>≈ {formatearBs(totalBsTasa)}</span></>}
                              </div>
                            ) : null}
                            {desglose && (
                              <div className="muted" style={{ fontSize: '.7rem', marginTop: '.1rem', whiteSpace: 'nowrap' }}>
                                base {money(base, mo)}{descuento > 0 ? ` · desc. ${money(descuento, mo)}` : ''}{iva > 0 ? (incl ? ` · IVA incl. ${money(iva, mo)}` : ` · IVA ${money(iva, mo)}`) : ''}{igtf > 0 ? ` · IGTF ${money(igtf, mo)}` : ''}{ajuste !== 0 ? ` · ajuste ${money(ajuste)}` : ''}
                              </div>
                            )}
                            {ahorro && (
                              <div style={{ fontSize: '.75rem', marginTop: '.15rem', whiteSpace: 'nowrap' }}>
                                <span style={{ color: 'var(--success)' }}>Divisa: {money(efe, 'USD')}</span>{' '}
                                <span className="badge success" title={`Ahorro ${money(ahorro.diferencia, mo)} (${money(s.oferta.precio_total, mo)} BCV − ${money(efe)} efectivo)`}>−{money(ahorro.diferencia, mo)} ({ahorro.pct.toFixed(2)}%)</span>
                              </div>
                            )}
                            {aceptada && (
                              <div style={{ marginTop: '.25rem' }}>
                                {orden.modalidad_pago === 'usd' || orden.pago_en_divisa ? (
                                  <span className="badge success" style={{ fontSize: '.7rem', padding: '.1rem .35rem' }} title="El analista eligió pagar en $ (divisa/efectivo)">
                                    ✓ Opción elegida: Pago en $ (Divisa)
                                  </span>
                                ) : orden.modalidad_pago === 'bs' ? (
                                  <span className="badge" style={{ fontSize: '.7rem', padding: '.1rem .35rem', background: 'rgba(59,130,246,.15)', color: 'var(--primary)' }} title="El analista eligió pagar en Bs al cambio (tasa BCV)">
                                    ✓ Opción elegida: Pago en Bs al cambio (BCV)
                                  </span>
                                ) : null}
                              </div>
                            )}
                          </>
                        );
                      })()}
                    </td>
                    <td className="muted" style={{ fontSize: '.85rem' }}>{date(s.oferta.fecha_entrega_prometida)}</td>
                    <td className="num mono">{(s.score.puntualidad * 100).toFixed(0)}%</td>
                    <td className="num mono">{(s.stats.calidad_avg).toFixed(1)} / 5</td>
                    <td className="num mono">{(s.score.cumplimiento * 100).toFixed(0)}%</td>
                    <td className="num mono"><strong>{(s.score.total * 100).toFixed(0)}</strong></td>
                    <td>
                      {(() => {
                        const adj = adjuntosDeOferta(s.oferta);
                        if (!adj.length) return <span className="muted" style={{ fontSize: '.78rem' }}>—</span>;
                        return (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '.2rem', alignItems: 'flex-start' }}>
                            {adj.map((a, i) => (
                              <button
                                key={a.path}
                                className="btn btn-sm btn-ghost"
                                style={{ padding: '0 .35rem' }}
                                onClick={(e) => { e.stopPropagation(); abrirPdf(a.path); }}
                                title={a.filename}
                              >
                                📎 {adj.length > 1 ? `Ver ${i + 1}` : 'Ver'}
                              </button>
                            ))}
                          </div>
                        );
                      })()}
                    </td>
                    <td>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '.35rem' }}>
                        {s.oferta.estado === 'pendiente' && <span className="badge warning">Pendiente</span>}
                        {(aceptada || aceptadaOtraOc) && (() => {
                          const sub = subOcPorProv.get(s.oferta.proveedor_id);
                          return (
                            <span style={{ display: 'inline-flex', flexDirection: 'column', gap: '.15rem', alignItems: 'flex-start' }}>
                              <span
                                className={aceptada ? 'badge success' : 'badge'}
                                title={aceptada ? 'Cotización elegida para esta OC' : 'Esta cotización se eligió para otra OC de la misma solicitud'}
                              >
                                {aceptada ? 'Aceptada' : 'Aceptada en otra OC'}
                              </span>
                              {sub && (
                                <span className="muted" style={{ fontSize: '.7rem', whiteSpace: 'nowrap' }}>
                                  orden de {sub.items} ítem(s){sub.codigo ? ` · ${sub.codigo}` : ''}
                                </span>
                              )}
                            </span>
                          );
                        })()}
                        {s.oferta.estado === 'descartada' && <span className="badge danger">Descartada</span>}
                        {/* Editar (precios por producto, condición, datos…): disponible en CUALQUIER
                            estado (también aceptada/descartada) y TAMBIÉN en sub-órdenes (hijas): la
                            oferta vive en el padre, así que se edita la misma oferta desde donde se abra.
                            actualizarOferta no cambia el estado, así que una aceptada sigue aceptada. */}
                        {canCrearOferta && (
                          <button
                            className="btn btn-sm btn-ghost"
                            title="Editar esta oferta (precios por producto, condición, datos…)"
                            style={{ padding: '0 .35rem' }}
                            onClick={(e) => { e.stopPropagation(); setEditando(s.oferta); }}
                          >✎</button>
                        )}
                        {/* Eliminar solo mientras esté pendiente (una aceptada ya definió la compra). */}
                        {!esHija && canCrearOferta && s.oferta.estado === 'pendiente' && (
                          <button
                            className="btn btn-sm btn-ghost"
                            title="Eliminar esta oferta"
                            style={{ padding: '0 .35rem', color: 'var(--danger)' }}
                            onClick={(e) => { e.stopPropagation(); setEliminando(s.oferta); }}
                          >🗑</button>
                        )}
                      </span>
                    </td>
                  </tr>
                  {(() => {
                    const d = s.oferta.detalle;
                    if (!d) return null;
                    const tecn = ([
                      ['Marca', d.marca], ['Modelo', d.modelo], ['Procedencia', d.procedencia],
                      ['Materiales', d.materiales], ['Dimensiones', d.dimensiones], ['Peso', d.peso], ['Calidad', d.calidad],
                    ] as [string, string | null | undefined][]).filter(([, v]) => v && String(v).trim());
                    const labLog = (v?: string | null) => v === 'incluido' ? 'incluido' : v === 'por_cuenta' ? 'por cuenta del comprador' : null;
                    const log = ([
                      ['Flete', d.logistica?.flete], ['Transporte', d.logistica?.transporte],
                      ['Embalaje', d.logistica?.embalaje], ['Seguros', d.logistica?.seguros],
                    ] as [string, string | null | undefined][]).map(([k, v]) => [k, labLog(v)] as const).filter(([, v]) => v);
                    if (!tecn.length && !log.length) return null;
                    return (
                      <tr>
                        <td colSpan={9} style={{ paddingTop: 0, paddingBottom: '.5rem', fontSize: '.78rem' }}>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.3rem .6rem' }}>
                            {tecn.map(([k, v]) => <span key={k} className="muted"><strong>{k}:</strong> {v}</span>)}
                            {log.map(([k, v]) => <span key={k} className="muted">🚚 <strong>{k}:</strong> {v}</span>)}
                          </div>
                        </td>
                      </tr>
                    );
                  })()}
                  {expandido.has(s.oferta.id) && (() => {
                    // En el PADRE ocultamos del detalle los productos ya asignados a otra sub-OC;
                    // en una HIJA (lockedSkus vacío) se muestra la oferta completa.
                    const itemsPend = lockedSkus.size ? s.oferta.items.filter((it) => !lockedSkus.has(it.sku)) : s.oferta.items;
                    const filas = comparativaPorProducto(itemsPend);
                    const totBcv = filas.reduce((a, f) => a + f.totalBcv, 0);
                    const totUsd = filas.reduce((a, f) => a + f.totalUsd, 0);
                    const hayUsd = filas.some((f) => f.precioUsd > 0);
                    if (!filas.length) {
                      return (
                        <tr>
                          <td colSpan={9} style={{ padding: '.3rem .6rem .7rem' }}>
                            <p className="hint muted" style={{ margin: 0, fontSize: '.8rem' }}>Todos los productos de esta oferta ya fueron asignados a un proveedor.</p>
                          </td>
                        </tr>
                      );
                    }
                    return (
                      <tr>
                        <td colSpan={9} style={{ padding: '.3rem .6rem .7rem' }}>
                          <div className="table-wrap">
                            <table className="table" style={{ fontSize: '.8rem', margin: 0 }}>
                              <thead>
                                <tr>
                                  <th>Producto</th>
                                  <th>Marca / modelo</th>
                                  <th className="num">Cant.</th>
                                  <th className="num" style={{ background: 'rgba(80,140,255,.10)' }}>Precio BCV</th>
                                  <th className="num" style={{ background: 'rgba(80,140,255,.10)' }}>Total BCV</th>
                                  <th className="num" style={{ background: 'rgba(255,120,120,.10)' }}>Precio USD</th>
                                  <th className="num" style={{ background: 'rgba(255,120,120,.10)' }}>Total USD</th>
                                  <th className="num">Diferencia</th>
                                  <th className="num">Var. %</th>
                                </tr>
                              </thead>
                              <tbody>
                                {filas.map((f, fi) => (
                                  <tr key={`${f.sku}-${fi}`}>
                                    <td>{f.nombre}</td>
                                    <td>{[f.marca, f.modelo].filter(Boolean).join(' · ') || <span className="muted">—</span>}</td>
                                    <td className="num mono">{f.precioPorUso != null ? f.cantidadTexto : f.cantidad}</td>
                                    <td className="num mono">
                                      {moneyUnit(f.precioBcv, mo)}
                                      {/* Precio por unidad de uso: compara proveedores que venden en medidas distintas. */}
                                      {f.precioPorUso != null && <div className="muted" style={{ fontSize: '.7rem' }}>≈ {money(f.precioPorUso, mo)}/{f.unidadUso || 'und'}</div>}
                                    </td>
                                    <td className="num mono">{money(f.totalBcv, mo)}</td>
                                    <td className="num mono">{f.precioUsd > 0 ? moneyUnit(f.precioUsd) : '—'}</td>
                                    <td className="num mono">{f.precioUsd > 0 ? money(f.totalUsd) : '—'}</td>
                                    <td className="num mono" style={{ color: f.diferencia > 0 ? 'var(--success)' : undefined }}>{hayUsd ? money(f.diferencia) : '—'}</td>
                                    <td className="num mono">{f.precioUsd > 0 ? `${f.pct.toFixed(2)}%` : '—'}</td>
                                  </tr>
                                ))}
                              </tbody>
                              <tfoot>
                                <tr style={{ fontWeight: 700 }}>
                                  <td colSpan={4} className="num">TOTAL</td>
                                  <td className="num mono">{money(totBcv, mo)}</td>
                                  <td></td>
                                  <td className="num mono">{hayUsd ? money(totUsd) : '—'}</td>
                                  <td className="num mono">{hayUsd ? money(totBcv - totUsd) : '—'}</td>
                                  <td></td>
                                </tr>
                              </tfoot>
                            </table>
                          </div>
                        </td>
                      </tr>
                    );
                  })()}
                  {seleccionable && (
                    <tr
                      className="row-selectable"
                      onClick={() => setConfirmando(s)}
                      style={{ background: rowBg, cursor: 'pointer' }}
                    >
                      <td colSpan={9} style={{ textAlign: 'right', paddingTop: 0, paddingBottom: '.6rem' }}>
                        <button
                          className={recomendada ? 'btn btn-sm btn-primary' : 'btn btn-sm btn-ghost'}
                          onClick={(e) => { e.stopPropagation(); setConfirmando(s); }}
                        >
                          {recomendada ? '★ Aceptar oferta recomendada' : 'Aceptar esta oferta'}
                        </button>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {enEtapaOc && !esHija && canDecidir && ofertas.filter((x) => x.estado === 'aceptada' && !subOcPorProv.has(x.proveedor_id)).map((x) => (
        <div key={`huerfana-${x.id}`} className="hint" style={{ marginTop: '.6rem', fontSize: '.82rem', color: 'var(--warning, #f5a524)', display: 'flex', gap: '.6rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <span>
            ⚠ La oferta de <strong>{proveedorMap.get(x.proveedor_id)?.razon_social ?? 'este proveedor'}</strong> figura aceptada, pero la OC no llegó a crearse: la orden sigue en «aprobada».
          </span>
          <button type="button" className="btn btn-ghost btn-sm" disabled={liberando} onClick={() => handleLiberarAceptada(x.id)}
            title="Vuelve la oferta a pendiente (y las que descartó esa elección) para elegirla de nuevo y crear la OC">
            ↩ Liberar y volver a elegir
          </button>
        </div>
      ))}
      {enEtapaOc && canDecidir && !minOk && (
        <p className="hint muted" style={{ marginTop: '.6rem', fontSize: '.82rem' }}>
          Cargá al menos {MIN_OFERTAS} cotizaciones (máximo {MAX_OFERTAS}) para poder elegir la oferta ganadora.
        </p>
      )}
      {enEtapaOc && !canDecidir && (
        <p className="hint muted" style={{ marginTop: '.6rem', fontSize: '.82rem' }}>
          La oferta del proveedor
        </p>
      )}

      {eliminando && (
        <ConfirmDialog
          title="Eliminar oferta"
          message={`¿Eliminar la oferta de ${proveedorMap.get(eliminando.proveedor_id)?.razon_social ?? 'este proveedor'} (${money(eliminando.precio_total, mo)})? Se quita de la comparativa.`}
          confirmText="Eliminar"
          danger
          onConfirm={() => confirmarEliminar(eliminando)}
          onCancel={() => setEliminando(null)}
        />
      )}
      {editando && (
        <AgregarOfertaModal
          orden={orden}
          proveedores={proveedores}
          proveedoresYaOfertados={new Set()}
          registradoPorEmail={actorEmail}
          ofertaEdit={editando}
          onClose={() => setEditando(null)}
          onCreated={() => { setEditando(null); setBump((b) => b + 1); }}
        />
      )}
      {confirmando && (
        <AceptarOfertaModal
          oferta={confirmando.oferta}
          proveedorNombre={proveedorMap.get(confirmando.oferta.proveedor_id)?.razon_social ?? 'este proveedor'}
          moneda={orden.moneda}
          skusBloqueados={skusAjenos}
          destinoInicial={orden.almacen_destino || orden.sede_destino}
          onConfirm={(items, bcv, usd, motivo, files, mod, dest) => confirmarAceptacion(confirmando, items, bcv, usd, motivo, files, mod, dest)}
          onCancel={() => setConfirmando(null)}
        />
      )}
    </div>
  );
}
