/* ============================================================
   MGG · Retenciones · Devoluciones Pendientes (Reintegros Post-Pago)

   Módulo dedicado al seguimiento y cobranza de retenciones emitidas
   sobre compras u órdenes que ya fueron canceladas al 100% al proveedor.
   El proveedor debe reembolsar el monto retenido a banco o caja.
   ============================================================ */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { cargarConciliacion } from '@/modules/conciliacion/conciliacion.repository';
import { armarFilaEntrada, ordenLlevaRetencion, reintegroDeOrden } from '@/modules/conciliacion/conciliacionEntradas';
import type { Orden } from '@/shared/lib/types';
import { listRetenciones, type RetencionPracticada } from '@/modules/libroFiscal/retencionesFiscal.repository';
import { Modal } from '@/shared/ui/Modal';
import { toast } from '@/shared/ui/Toast';
import { esIdEmpresaPrincipal, ID_EMPRESA_PRINCIPAL } from './empresaActual';

const fmtMonto = (n: number) => n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const usd = (n: number | null) => (n == null ? '—' : `$ ${fmtMonto(n)}`);
const bs = (n: number | null) => (n == null ? '—' : `Bs ${fmtMonto(n)}`);

export interface ReintegroEsperandoOrden {
  id: string;
  ordenId: string;
  codigoOc: string | null;
  proveedor: string;
  fechaReintegro: string | null;
  moneda: string;
  montoBs: number;
  montoUsd: number | null;
  montoRetenidoBs: number;
  montoRetenidoUsd: number | null;
  tipoRetencion: string;
  facturas: string[];
  estado: 'esperando_reintegro' | 'reintegrado';
  referencia: string | null;
  cuentaBanco: string | null;
  empresaId: string;
}

/** Determina si una orden corresponde a retención post-pago sujeta a reintegro del proveedor.
 *  Las retenciones `antes` / `antes_de_pagar` ya fueron descontadas por Tesorería al pagar y NO generan reintegro. */
export function esOrdenReintegroPostPago(
  o: Partial<Pick<Orden, 'retencion_momento' | 'retencion_modo' | 'historial'>> | null | undefined,
): boolean {
  if (!o) return false;
  if (reintegroDeOrden(o.historial)) return true;
  if (o.retencion_momento === 'antes' || o.retencion_momento === 'antes_de_pagar') return false;
  return (
    o.retencion_momento === 'despues'
    || o.retencion_momento === 'despues_de_pagar'
    || o.retencion_modo === 'completo_reembolso'
  );
}

/** Carga órdenes con retención post-pago desde Conciliación de Entradas de MGG. */
export async function cargarOrdenesEsperandoReintegro(): Promise<ReintegroEsperandoOrden[]> {
  const datos = await cargarConciliacion().catch(() => null);
  if (!datos) return [];
  const out: ReintegroEsperandoOrden[] = [];
  let item = 1;
  for (const f of datos.filas) {
    const o = datos.ordenes.get(f.id);
    if (!o) continue;
    if (!(f.retencion.lleva || ordenLlevaRetencion(o))) continue;
    if (!esOrdenReintegroPostPago(o)) continue;
    const tasaEfectiva = f.tasa ?? datos.tasaHoy ?? null;
    const fila = armarFilaEntrada(o, f.proveedor, tasaEfectiva, item++, datos.fiscalesPorOrden.get(o.id) ?? [], f.facturas);
    const empRaw = (o as unknown as { empresa_id?: string | null }).empresa_id;
    const empresaId = empRaw?.trim() || ID_EMPRESA_PRINCIPAL;
    const reint = fila.reintegro;
    const fechaBase =
      (reint?.fechaReintegro && /^\d{4}-\d{2}-\d{2}/.test(reint.fechaReintegro) ? reint.fechaReintegro.slice(0, 10) : null) ||
      (o.retencion_finalizada_en ? o.retencion_finalizada_en.slice(0, 10) : null) ||
      (o.created_at ? o.created_at.slice(0, 10) : null);
    out.push({
      id: `espera-${o.id}`,
      ordenId: o.id,
      codigoOc: o.oc_codigo ?? o.codigo,
      proveedor: f.proveedor,
      fechaReintegro: fechaBase,
      moneda: 'Bs',
      montoBs: Number(fila.montoRetencionBs ?? 0) || 0,
      montoUsd: fila.montoRetencionUsd != null ? Number(fila.montoRetencionUsd) : null,
      montoRetenidoBs: Number(fila.montoRetencionBs ?? 0) || 0,
      montoRetenidoUsd: fila.montoRetencionUsd != null ? Number(fila.montoRetencionUsd) : null,
      tipoRetencion: fila.tiposRetencion.join(' + ') || 'Retención',
      facturas: fila.facturaNumero ? [fila.facturaNumero] : [],
      estado: fila.tieneReintegro || fila.estadoReintegro === 'reintegrada' ? 'reintegrado' : 'esperando_reintegro',
      referencia: reint?.referencia ?? null,
      cuentaBanco: reint?.banco ?? null,
      empresaId,
    });
  }
  return out;
}

export interface ReintegroPersistido {
  id: string;
  ordenId?: string | null;
  codigoOc?: string | null;
  fechaReintegro: string;
  referencia: string;
  cuentaBanco: string;
  montoBs: number;
  nota?: string | null;
  registradoEn: string;
}

export interface ReintegroManual {
  id: string;
  empresaId: string | null;
  ordenId?: string | null;
  codigoOc?: string | null;
  numeroComprobante?: string | null;
  proveedor: string;
  proveedorRif?: string | null;
  proveedorTelefono?: string | null;
  facturas: string[];
  fechaEmision: string;
  fechaReintegro?: string | null;
  moneda: string;
  montoBs: number;
  montoUsd?: number | null;
  tipoRetencion: string;
  estado: 'esperando_reintegro' | 'reintegrado';
  referencia?: string | null;
  cuentaBanco?: string | null;
  nota?: string | null;
  registradoEn: string;
  registradoPor?: string | null;
}

const CLAVE_LOCAL_REINTEGROS = 'mgg.retenciones.reintegros';
const CLAVE_REINTEGROS_MANUALES = 'mgg.retenciones.pendientes_reintegro';

export function leerReintegrosLocales(): ReintegroPersistido[] {
  try {
    const raw = localStorage.getItem(CLAVE_LOCAL_REINTEGROS);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function guardarReintegrosLocales(items: ReintegroPersistido[]) {
  try {
    localStorage.setItem(CLAVE_LOCAL_REINTEGROS, JSON.stringify(items));
  } catch {
    // best-effort
  }
}

export function leerReintegrosManuales(): ReintegroManual[] {
  try {
    const raw = localStorage.getItem(CLAVE_REINTEGROS_MANUALES);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function guardarReintegrosManuales(items: ReintegroManual[]): void {
  try {
    localStorage.setItem(CLAVE_REINTEGROS_MANUALES, JSON.stringify(items));
  } catch {
    // best-effort
  }
}

export function registrarReintegroManual(
  item: Omit<ReintegroManual, 'id' | 'registradoEn' | 'estado'> & { id?: string; estado?: 'esperando_reintegro' | 'reintegrado' },
): ReintegroManual {
  const items = leerReintegrosManuales();
  const nuevo: ReintegroManual = {
    ...item,
    id: item.id || `reint-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    estado: item.estado || 'esperando_reintegro',
    registradoEn: new Date().toISOString(),
  };
  items.unshift(nuevo);
  guardarReintegrosManuales(items);
  return nuevo;
}

/**
 * Calcula con rigor matemático los días transcurridos entre la fecha de emisión y hoy.
 * Valida estrictamente formato ISO AAAA-MM-DD y rango 2020..2050 para evitar años irreales.
 */
export function calcularDiasEspera(fechaStr?: string | null): number {
  if (!fechaStr || typeof fechaStr !== 'string') return 0;
  const limpio = fechaStr.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(limpio)) return 0;
  const anio = parseInt(limpio.slice(0, 4), 10);
  if (anio < 2020 || anio > 2050) return 0;
  const fechaMs = new Date(limpio + 'T12:00:00Z').getTime();
  if (isNaN(fechaMs)) return 0;
  const hoyMs = Date.now();
  if (fechaMs > hoyMs) return 0;
  return Math.floor((hoyMs - fechaMs) / 86400000);
}

export interface ReintegroItemFila {
  id: string;
  ordenId?: string | null;
  codigoOc?: string | null;
  numeroComprobante?: string | null;
  proveedor: string;
  proveedorRif?: string | null;
  proveedorTelefono?: string | null;
  facturas: string[];
  fechaEmision: string;
  fechaReintegro?: string | null;
  moneda: string;
  montoBs: number;
  montoUsd?: number | null;
  tipoRetencion: string;
  estado: 'esperando_reintegro' | 'reintegrado';
  referencia?: string | null;
  cuentaBanco?: string | null;
  diasEspera: number;
  empresaId?: string | null;
}

export interface ReintegrosPendientesViewProps {
  empresaId?: string | null;
  empresaNombre?: string;
  canWrite: boolean;
  actorName?: string | null;
}

const CUENTAS_RECEPTORAS = [
  'Banco Digital de los Trabajadores (BDT) - Cuenta Corriente',
  'Banesco Banco Universal - Cuenta Corriente',
  'Banco de Venezuela (BDV) - Cuenta Corriente',
  'Banco Mercantil - Cuenta Corriente',
  'Bancamiga - Cuenta Corriente',
  'Caja Principal / Efectivo',
  'Otra Cuenta Bancaria',
];

export interface ReintegroPendienteResumen {
  empresaId: string;
  montoBs: number;
  montoUsd: number;
}

/** Carga el resumen cuantitativo de todos los reintegros aún en estado 'esperando_reintegro'
 *  combinando órdenes de Conciliación (MGG) y registros manuales (multi-empresa). */
export async function cargarResumenReintegrosPendientes(): Promise<ReintegroPendienteResumen[]> {
  const locales = leerReintegrosLocales();
  const localesSet = new Set<string>();
  for (const loc of locales) {
    if (loc.ordenId) localesSet.add(`id:${loc.ordenId}`);
    if (loc.codigoOc) localesSet.add(`oc:${loc.codigoOc.trim().toUpperCase()}`);
    localesSet.add(loc.id);
  }

  const ordenesEspera = await cargarOrdenesEsperandoReintegro().catch(() => [] as ReintegroEsperandoOrden[]);
  const out: ReintegroPendienteResumen[] = [];

  for (const oe of ordenesEspera) {
    const claveId = oe.ordenId ? `id:${oe.ordenId}` : '';
    const claveOc = oe.codigoOc ? `oc:${oe.codigoOc.trim().toUpperCase()}` : '';
    const yaReintegrado = Boolean(
      (claveId && localesSet.has(claveId))
      || (claveOc && localesSet.has(claveOc))
      || localesSet.has(oe.id)
      || oe.estado === 'reintegrado',
    );
    if (yaReintegrado) continue;
    out.push({
      empresaId: esIdEmpresaPrincipal(oe.empresaId) ? ID_EMPRESA_PRINCIPAL : oe.empresaId,
      montoBs: Number(oe.montoRetenidoBs ?? oe.montoBs ?? 0) || 0,
      montoUsd: Number(oe.montoRetenidoUsd ?? oe.montoUsd ?? 0) || 0,
    });
  }

  for (const m of leerReintegrosManuales()) {
    if (m.estado !== 'esperando_reintegro') continue;
    const emp = esIdEmpresaPrincipal(m.empresaId) ? ID_EMPRESA_PRINCIPAL : (m.empresaId || ID_EMPRESA_PRINCIPAL);
    out.push({
      empresaId: emp,
      montoBs: Number(m.montoBs ?? 0) || 0,
      montoUsd: Number(m.montoUsd ?? 0) || 0,
    });
  }

  return out;
}

export function ReintegrosPendientesView({
  empresaId,
  empresaNombre,
  canWrite,
}: ReintegrosPendientesViewProps) {
  const [cargando, setCargando] = useState(true);
  const [filas, setFilas] = useState<ReintegroItemFila[]>([]);
  const [busqueda, setBusqueda] = useState('');
  const [filtroEstado, setFiltroEstado] = useState<'esperando_reintegro' | 'reintegrado' | 'todas'>('esperando_reintegro');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');

  // Modal para registrar reintegro
  const [modalItem, setModalItem] = useState<ReintegroItemFila | null>(null);
  const [regFecha, setRegFecha] = useState(new Date().toISOString().slice(0, 10));
  const [regCuenta, setRegCuenta] = useState(CUENTAS_RECEPTORAS[0]);
  const [regRef, setRegRef] = useState('');
  const [regMontoBs, setRegMontoBs] = useState('');
  const [regNota, setRegNota] = useState('');
  const [guardando, setGuardando] = useState(false);

  const esPrincipal = esIdEmpresaPrincipal(empresaId);

  const cargarDatos = useCallback(async () => {
    setCargando(true);
    try {
      const locales = leerReintegrosLocales();
      const localesMap = new Map<string, ReintegroPersistido>();
      for (const loc of locales) {
        if (loc.ordenId) localesMap.set(`id:${loc.ordenId}`, loc);
        if (loc.codigoOc) localesMap.set(`oc:${loc.codigoOc.trim().toUpperCase()}`, loc);
        localesMap.set(loc.id, loc);
      }

      // 1. Órdenes con retención 'despues_de_pagar' (empresa anfitriona MGG)
      const ordenesEspera = esPrincipal
        ? await cargarOrdenesEsperandoReintegro().catch(() => [] as ReintegroEsperandoOrden[])
        : [];

      // 2. Comprobantes emitidos en libro fiscal practicado (agrupando múltiples tributos por OC)
      const libroRet = await listRetenciones({ direccion: 'practicada' }).catch(() => [] as RetencionPracticada[]);
      const retPorOrdenId = new Map<string, {
        primera: RetencionPracticada;
        comprobantes: string[];
        facturas: string[];
        tipos: string[];
        montoBs: number;
        montoUsd: number;
      }>();
      for (const r of libroRet) {
        if (!r.docId || r.anulada) continue;
        const cur = retPorOrdenId.get(r.docId) ?? {
          primera: r,
          comprobantes: [],
          facturas: [],
          tipos: [],
          montoBs: 0,
          montoUsd: 0,
        };
        if (r.numeroComprobante && !cur.comprobantes.includes(r.numeroComprobante)) cur.comprobantes.push(r.numeroComprobante);
        if (r.facturaNumero && !cur.facturas.includes(r.facturaNumero)) cur.facturas.push(r.facturaNumero);
        const tipoUp = r.tipo.toUpperCase();
        if (!cur.tipos.includes(tipoUp)) cur.tipos.push(tipoUp);
        const bsFila = r.montoBs != null && r.montoBs > 0
          ? r.montoBs
          : (r.moneda === 'Bs' ? r.montoRetenido : (r.tasa && r.tasa > 0 ? Math.round(r.montoRetenido * r.tasa * 100) / 100 : 0));
        const usdFila = r.moneda === 'USD'
          ? r.montoRetenido
          : (r.tasa && r.tasa > 0 ? Math.round((bsFila / r.tasa) * 100) / 100 : 0);
        cur.montoBs = Math.round((cur.montoBs + bsFila) * 100) / 100;
        cur.montoUsd = Math.round((cur.montoUsd + usdFila) * 100) / 100;
        retPorOrdenId.set(r.docId, cur);
      }

      const resultado: ReintegroItemFila[] = [];

      // Procesar órdenes de MGG (cuando la empresa activa es MGG)
      if (esPrincipal) {
        for (const oe of ordenesEspera) {
          const claveId = oe.ordenId ? `id:${oe.ordenId}` : '';
          const claveOc = oe.codigoOc ? `oc:${oe.codigoOc.trim().toUpperCase()}` : '';
          const loc = (claveId && localesMap.get(claveId)) || (claveOc && localesMap.get(claveOc)) || localesMap.get(oe.id);

          const retInfo = oe.ordenId ? retPorOrdenId.get(oe.ordenId) : undefined;
          const retAsoc = retInfo?.primera ?? null;
          const fechaValida = (oe.fechaReintegro && /^\d{4}-\d{2}-\d{2}$/.test(oe.fechaReintegro.slice(0, 10)))
            ? oe.fechaReintegro.slice(0, 10)
            : (retAsoc?.fecha && /^\d{4}-\d{2}-\d{2}$/.test(retAsoc.fecha.slice(0, 10)))
            ? retAsoc.fecha.slice(0, 10)
            : (retAsoc?.facturaFecha && /^\d{4}-\d{2}-\d{2}$/.test(retAsoc.facturaFecha.slice(0, 10)))
            ? retAsoc.facturaFecha.slice(0, 10)
            : null;

          const diasEspera = calcularDiasEspera(fechaValida);
          const esReintegrado = !!loc || oe.estado === 'reintegrado';
          const baseMontoBs = (oe.montoRetenidoBs || oe.montoBs) > 0
            ? (oe.montoRetenidoBs || oe.montoBs)
            : (retInfo?.montoBs ?? 0);
          const baseMontoUsd = (oe.montoRetenidoUsd ?? oe.montoUsd ?? 0) > 0
            ? (oe.montoRetenidoUsd ?? oe.montoUsd ?? null)
            : (retInfo && retInfo.montoUsd > 0 ? retInfo.montoUsd : null);

          resultado.push({
            id: oe.id,
            ordenId: oe.ordenId,
            codigoOc: oe.codigoOc,
            numeroComprobante: retInfo?.comprobantes.join(', ') || null,
            proveedor: oe.proveedor,
            proveedorRif: retAsoc?.contraparteRif ?? null,
            proveedorTelefono: null,
            facturas: retInfo?.facturas.length ? retInfo.facturas : oe.facturas,
            fechaEmision: fechaValida || '—',
            fechaReintegro: loc?.fechaReintegro ?? oe.fechaReintegro ?? null,
            moneda: oe.moneda || 'Bs',
            montoBs: loc?.montoBs ?? baseMontoBs,
            montoUsd: baseMontoUsd,
            tipoRetencion: oe.tipoRetencion && oe.tipoRetencion !== 'RETENCIÓN'
              ? oe.tipoRetencion
              : (retInfo?.tipos.join(' + ') || 'Retención'),
            estado: esReintegrado ? 'reintegrado' : 'esperando_reintegro',
            referencia: loc?.referencia ?? oe.referencia ?? null,
            cuentaBanco: loc?.cuentaBanco ?? oe.cuentaBanco ?? null,
            diasEspera,
            empresaId: ID_EMPRESA_PRINCIPAL,
          });
        }
      }

      // 3. Reintegros registrados para la empresa activa
      const manuales = leerReintegrosManuales().filter((m) => {
        if (esPrincipal) {
          return esIdEmpresaPrincipal(m.empresaId);
        }
        return m.empresaId === empresaId;
      });

      for (const m of manuales) {
        resultado.push({
          id: m.id,
          ordenId: m.ordenId,
          codigoOc: m.codigoOc,
          numeroComprobante: m.numeroComprobante,
          proveedor: m.proveedor,
          proveedorRif: m.proveedorRif,
          proveedorTelefono: m.proveedorTelefono,
          facturas: m.facturas,
          fechaEmision: m.fechaEmision || '—',
          fechaReintegro: m.fechaReintegro,
          moneda: m.moneda || 'Bs',
          montoBs: m.montoBs,
          montoUsd: m.montoUsd,
          tipoRetencion: m.tipoRetencion || 'Retención',
          estado: m.estado,
          referencia: m.referencia,
          cuentaBanco: m.cuentaBanco,
          diasEspera: calcularDiasEspera(m.fechaEmision),
          empresaId: m.empresaId,
        });
      }

      setFilas(resultado);
    } catch (e) {
      console.error('Error al cargar reintegros pendientes:', e);
      toast('Error al consultar reintegros de proveedores', 'error');
    } finally {
      setCargando(false);
    }
  }, [esPrincipal, empresaId]);

  useEffect(() => {
    void cargarDatos();
  }, [cargarDatos]);

  // Filtrado por empresa actual + filtros de cabecera
  const filtradas = useMemo(() => {
    return filas.filter((f) => {
      if (esPrincipal) {
        if (f.empresaId && !esIdEmpresaPrincipal(f.empresaId)) {
          return false;
        }
      } else {
        if (f.empresaId !== empresaId) {
          return false;
        }
      }

      if (filtroEstado !== 'todas' && f.estado !== filtroEstado) {
        return false;
      }

      if (desde && f.fechaEmision && f.fechaEmision < desde) return false;
      if (hasta && f.fechaEmision && f.fechaEmision > hasta) return false;

      if (busqueda.trim()) {
        const q = busqueda.trim().toLowerCase();
        const enOc = (f.codigoOc ?? '').toLowerCase().includes(q);
        const enComp = (f.numeroComprobante ?? '').toLowerCase().includes(q);
        const enProv = f.proveedor.toLowerCase().includes(q);
        const enRif = (f.proveedorRif ?? '').toLowerCase().includes(q);
        const enFact = f.facturas.some((x) => x.toLowerCase().includes(q));
        const enRef = (f.referencia ?? '').toLowerCase().includes(q);
        if (!enOc && !enComp && !enProv && !enRif && !enFact && !enRef) return false;
      }

      return true;
    });
  }, [filas, esPrincipal, empresaId, filtroEstado, desde, hasta, busqueda]);

  const kpis = useMemo(() => {
    const pendientes = filtradas.filter((f) => f.estado === 'esperando_reintegro');
    const reintegradas = filtradas.filter((f) => f.estado === 'reintegrado');

    const totalBsPendiente = pendientes.reduce((acc, f) => acc + (f.montoBs || 0), 0);
    const totalUsdPendiente = pendientes.reduce((acc, f) => acc + (f.montoUsd || 0), 0);

    const totalBsCobrado = reintegradas.reduce((acc, f) => acc + (f.montoBs || 0), 0);
    const totalUsdCobrado = reintegradas.reduce((acc, f) => acc + (f.montoUsd || 0), 0);

    const promedioDias = pendientes.length
      ? Math.round(pendientes.reduce((acc, f) => acc + f.diasEspera, 0) / pendientes.length)
      : 0;

    return {
      pendientesCount: pendientes.length,
      totalBsPendiente,
      totalUsdPendiente,
      reintegradasCount: reintegradas.length,
      totalBsCobrado,
      totalUsdCobrado,
      promedioDias,
    };
  }, [filtradas]);

  const abrirModal = (item: ReintegroItemFila) => {
    setModalItem(item);
    setRegFecha(item.fechaReintegro || new Date().toISOString().slice(0, 10));
    setRegCuenta(item.cuentaBanco || CUENTAS_RECEPTORAS[0]);
    setRegRef(item.referencia || '');
    setRegMontoBs(String(item.montoBs));
    setRegNota('');
  };

  const handleGuardarReintegro = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalItem) return;

    const monto = parseFloat(regMontoBs.replace(/\./g, '').replace(',', '.'));
    if (isNaN(monto) || monto <= 0) {
      toast('Ingresa un monto válido para el reintegro', 'error');
      return;
    }
    if (!regRef.trim()) {
      toast('Ingresa el número de referencia bancaria o recibo', 'error');
      return;
    }

    setGuardando(true);
    try {
      if (modalItem.id.startsWith('reint-')) {
        const items = leerReintegrosManuales();
        const idx = items.findIndex((x) => x.id === modalItem.id);
        if (idx !== -1) {
          items[idx].estado = 'reintegrado';
          items[idx].fechaReintegro = regFecha;
          items[idx].referencia = regRef.trim();
          items[idx].cuentaBanco = regCuenta;
          items[idx].nota = regNota.trim() || null;
          items[idx].montoBs = monto;
          guardarReintegrosManuales(items);
        }
      } else {
        const nuevoReintegro: ReintegroPersistido = {
          id: modalItem.id,
          ordenId: modalItem.ordenId,
          codigoOc: modalItem.codigoOc,
          fechaReintegro: regFecha,
          referencia: regRef.trim(),
          cuentaBanco: regCuenta,
          montoBs: monto,
          nota: regNota.trim() || null,
          registradoEn: new Date().toISOString(),
        };

        const existentes = leerReintegrosLocales().filter((x) => x.id !== modalItem.id && x.codigoOc !== modalItem.codigoOc);
        existentes.unshift(nuevoReintegro);
        guardarReintegrosLocales(existentes);
      }

      toast(`✅ Reintegro de ${modalItem.proveedor} registrado con éxito (${bs(monto)})`, 'success');
      setModalItem(null);
      await cargarDatos();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Error al guardar el reintegro', 'error');
    } finally {
      setGuardando(false);
    }
  };

  const copiarMensajeCobro = (item: ReintegroItemFila) => {
    const ordenDoc = item.codigoOc
      ? `orden *${item.codigoOc}*`
      : item.numeroComprobante
      ? `retención con comprobante *N° ${item.numeroComprobante}*`
      : `factura ${item.facturas.join(', ') || 'de compra'}`;

    const txt = [
      `*🔔 AVISO DE REINTEGRO PENDIENTE · ${empresaNombre || 'MINERAL GROUP GUAYANA'}*`,
      `Estimado proveedor *${item.proveedor}*,`,
      `Le informamos que tenemos pendiente el reembolso de la retención correspondiente a la ${ordenDoc}${item.facturas.length && item.codigoOc ? ` (Factura ${item.facturas.join(', ')})` : ''}.`,
      item.numeroComprobante && item.codigoOc ? `Comprobante de retención emitido: *N° ${item.numeroComprobante}*` : '',
      `*Monto por reintegrar:* ${bs(item.montoBs)}${item.montoUsd ? ` (${usd(item.montoUsd)})` : ''}`,
      `Días transcurridos: *${item.diasEspera} día(s)*`,
      `Favor realizar el reintegro a nuestras cuentas autorizadas y remitir el soporte correspondiente.`,
    ].filter(Boolean).join('\n');

    navigator.clipboard.writeText(txt).then(() => {
      toast('📋 Mensaje de cobranza copiado al portapapeles para WhatsApp o correo.', 'success');
    }).catch(() => {
      toast('No se pudo copiar el texto', 'error');
    });
  };

  return (
    <div style={{ display: 'grid', gap: '1rem' }}>
      {/* ── Banner explicativo normativo / operativo ── */}
      <div
        style={{
          display: 'flex',
          gap: '.85rem',
          alignItems: 'flex-start',
          padding: '1rem 1.25rem',
          borderRadius: '10px',
          background: 'rgba(245, 158, 11, 0.07)',
          border: '1.5px solid rgba(245, 158, 11, 0.35)',
        }}
      >
        <div style={{ fontSize: '1.4rem', lineHeight: 1 }}>⚠️</div>
        <div>
          <div style={{ fontWeight: 700, fontSize: '.92rem', color: '#fbbf24', marginBottom: '.25rem' }}>
            Devoluciones pendientes de proveedores (Reintegros post-pago)
          </div>
          <div style={{ fontSize: '.82rem', color: '#cbd5e1', lineHeight: 1.45 }}>
            Retenciones emitidas después de haber pagado la orden de compra al 100%. El proveedor debe reembolsar el monto retenido en banco o caja. Al recibir los fondos, pulse <strong>«Registrar reintegro»</strong> para cuadrar el libro fiscal y conciliación bancaria.
          </div>
        </div>
      </div>

      {/* ── KPI Cards de Gestión ── */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '.75rem',
        }}
      >
        <div className="card" style={{ padding: '.85rem 1rem', borderLeft: '4px solid #f59e0b' }}>
          <div className="muted" style={{ fontSize: '.76rem', fontWeight: 600, textTransform: 'uppercase' }}>
            Por Recuperar (Pendientes)
          </div>
          <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#f59e0b', marginTop: '.2rem' }}>
            {bs(kpis.totalBsPendiente)}
          </div>
          <div style={{ fontSize: '.74rem', color: '#94a3b8', marginTop: '.15rem' }}>
            {kpis.pendientesCount} comprobante(s) en espera {kpis.totalUsdPendiente > 0 && `· ${usd(kpis.totalUsdPendiente)}`}
          </div>
        </div>

        <div className="card" style={{ padding: '.85rem 1rem', borderLeft: '4px solid #22c55e' }}>
          <div className="muted" style={{ fontSize: '.76rem', fontWeight: 600, textTransform: 'uppercase' }}>
            Reintegrados (Cobrados)
          </div>
          <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#22c55e', marginTop: '.2rem' }}>
            {bs(kpis.totalBsCobrado)}
          </div>
          <div style={{ fontSize: '.74rem', color: '#94a3b8', marginTop: '.15rem' }}>
            {kpis.reintegradasCount} reembolso(s) confirmados en banco
          </div>
        </div>

        <div className="card" style={{ padding: '.85rem 1rem', borderLeft: '4px solid #38bdf8' }}>
          <div className="muted" style={{ fontSize: '.76rem', fontWeight: 600, textTransform: 'uppercase' }}>
            Tiempo Promedio en Espera
          </div>
          <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#38bdf8', marginTop: '.2rem' }}>
            {kpis.promedioDias} {kpis.promedioDias === 1 ? 'día' : 'días'}
          </div>
          <div style={{ fontSize: '.74rem', color: '#94a3b8', marginTop: '.15rem' }}>
            Desde la emisión de la orden o comprobante
          </div>
        </div>
      </div>

      {/* ── Barra de filtros y búsqueda ── */}
      <div
        className="card"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '.75rem',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '.75rem 1rem',
        }}
      >
        <div style={{ display: 'flex', gap: '.6rem', alignItems: 'center', flexWrap: 'wrap', flex: '1 1 360px' }}>
          <div style={{ position: 'relative', flex: '1 1 240px', minWidth: '220px', maxWidth: '420px' }}>
            <input
              className="input"
              style={{ width: '100%', paddingRight: busqueda ? '2rem' : undefined }}
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar por OC, comprobante, proveedor o factura…"
            />
            {busqueda && (
              <button
                type="button"
                onClick={() => setBusqueda('')}
                aria-label="Limpiar búsqueda"
                title="Limpiar búsqueda"
                style={{
                  position: 'absolute',
                  right: '8px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  fontSize: '.9rem',
                  padding: '2px 6px',
                }}
              >
                ✕
              </button>
            )}
          </div>

          <div className="view-toggle" style={{ margin: 0, flexShrink: 0 }}>
            <button
              type="button"
              className={filtroEstado === 'esperando_reintegro' ? 'active' : ''}
              onClick={() => setFiltroEstado('esperando_reintegro')}
            >
              Pendientes ({kpis.pendientesCount})
            </button>
            <button
              type="button"
              className={filtroEstado === 'reintegrado' ? 'active' : ''}
              onClick={() => setFiltroEstado('reintegrado')}
            >
              Reintegrados ({kpis.reintegradasCount})
            </button>
            <button
              type="button"
              className={filtroEstado === 'todas' ? 'active' : ''}
              onClick={() => setFiltroEstado('todas')}
            >
              Todos ({filas.length})
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', flexShrink: 0 }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '.45rem',
              background: 'rgba(255, 255, 255, 0.04)',
              border: '1px solid var(--border)',
              borderRadius: '8px',
              padding: '.35rem .65rem',
            }}
          >
            <span style={{ fontSize: '.78rem', color: 'var(--text-muted)', fontWeight: 600, whiteSpace: 'nowrap' }}>
              📅 Emisión:
            </span>
            <input
              type="date"
              className="input sm"
              style={{
                width: '135px',
                padding: '.25rem .45rem',
                fontSize: '.8rem',
                border: '1px solid rgba(255, 255, 255, 0.12)',
                background: 'rgba(0, 0, 0, 0.35)',
                colorScheme: 'dark',
              }}
              value={desde}
              onChange={(e) => setDesde(e.target.value)}
              title="Fecha desde"
              aria-label="Fecha desde"
            />
            <span style={{ fontSize: '.78rem', color: 'var(--text-muted)' }}>al</span>
            <input
              type="date"
              className="input sm"
              style={{
                width: '135px',
                padding: '.25rem .45rem',
                fontSize: '.8rem',
                border: '1px solid rgba(255, 255, 255, 0.12)',
                background: 'rgba(0, 0, 0, 0.35)',
                colorScheme: 'dark',
              }}
              value={hasta}
              onChange={(e) => setHasta(e.target.value)}
              title="Fecha hasta"
              aria-label="Fecha hasta"
            />
            {(desde || hasta) && (
              <button
                type="button"
                className="btn btn-xs btn-ghost"
                onClick={() => { setDesde(''); setHasta(''); }}
                title="Limpiar rango de fechas"
                style={{ padding: '2px 6px', fontSize: '.72rem', color: 'var(--text-muted)', marginLeft: '.2rem' }}
              >
                ✕
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ── Tabla de Reintegros ── */}
      {cargando ? (
        <div className="card text-center" style={{ padding: '2.5rem' }}>
          <p className="muted">Consultando reintegros de retenciones post-pago…</p>
        </div>
      ) : filtradas.length === 0 ? (
        <div
          className="card text-center"
          style={{
            padding: '3rem 1.5rem',
            border: '1.5px dashed var(--border)',
            background: 'rgba(255, 255, 255, 0.01)',
          }}
        >
          <div style={{ fontSize: '2.5rem', marginBottom: '.6rem' }}>✅</div>
          <div style={{ fontWeight: 700, fontSize: '1rem', color: '#f8fafc' }}>
            No hay reintegros {filtroEstado === 'esperando_reintegro' ? 'pendientes de cobro' : 'para mostrar'}
          </div>
          <p className="muted" style={{ maxWidth: '420px', margin: '.4rem auto 0', fontSize: '.82rem' }}>
            {filtroEstado === 'esperando_reintegro'
              ? 'Todos los proveedores con retenciones emitidas post-pago han devuelto los importes correspondientes.'
              : 'No se encontraron registros con los filtros seleccionados.'}
          </p>
        </div>
      ) : (
        <div className="table-responsive card" style={{ padding: 0, overflow: 'hidden' }}>
          <table className="table" style={{ margin: 0, width: '100%', fontSize: '.82rem' }}>
            <thead style={{ background: 'rgba(255, 255, 255, 0.03)', borderBottom: '1px solid var(--border)' }}>
              <tr>
                <th style={{ padding: '.65rem .85rem' }}>Comprobante / OC</th>
                <th style={{ padding: '.65rem .85rem' }}>Proveedor / Contacto</th>
                <th style={{ padding: '.65rem .85rem' }}>Factura</th>
                <th style={{ padding: '.65rem .85rem' }}>Emisión</th>
                <th style={{ padding: '.65rem .85rem', textAlign: 'right' }}>Por Reintegrar</th>
                <th style={{ padding: '.65rem .85rem', textAlign: 'center' }}>Espera</th>
                <th style={{ padding: '.65rem .85rem', textAlign: 'center' }}>Estatus</th>
                <th style={{ padding: '.65rem .85rem', textAlign: 'right' }}>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {filtradas.map((item) => {
                const esPendiente = item.estado === 'esperando_reintegro';
                const badgeColor = item.diasEspera >= 15 ? '#ef4444' : item.diasEspera >= 7 ? '#f59e0b' : '#22c55e';
                const badgeBg = item.diasEspera >= 15 ? 'rgba(239, 68, 68, 0.15)' : item.diasEspera >= 7 ? 'rgba(245, 158, 11, 0.15)' : 'rgba(34, 197, 94, 0.15)';

                return (
                  <tr key={item.id} style={{ borderBottom: '1px solid var(--border)', background: !esPendiente ? 'rgba(34, 197, 94, 0.02)' : 'transparent' }}>
                    <td style={{ padding: '.65rem .85rem', verticalAlign: 'middle' }}>
                      <div className="mono font-semibold" style={{ color: 'var(--text)' }}>
                        {item.codigoOc || 'S/N'}
                      </div>
                      {item.numeroComprobante && (
                        <div style={{ fontSize: '.72rem', color: '#94a3b8' }}>
                          Comp: <span className="mono">{item.numeroComprobante}</span>
                        </div>
                      )}
                    </td>

                    <td style={{ padding: '.65rem .85rem', verticalAlign: 'middle' }}>
                      <div style={{ fontWeight: 600, color: '#f8fafc' }}>{item.proveedor}</div>
                      {item.proveedorRif && (
                        <div className="muted mono" style={{ fontSize: '.74rem' }}>{item.proveedorRif}</div>
                      )}
                    </td>

                    <td style={{ padding: '.65rem .85rem', verticalAlign: 'middle' }}>
                      {item.facturas.length ? (
                        item.facturas.map((fc) => (
                          <span key={fc} className="mono" style={{ fontSize: '.76rem', background: 'rgba(255,255,255,0.04)', padding: '2px 5px', borderRadius: '4px', marginRight: '4px' }}>
                            {fc}
                          </span>
                        ))
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>

                    <td style={{ padding: '.65rem .85rem', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                      <span className="muted">{item.fechaEmision}</span>
                    </td>

                    <td style={{ padding: '.65rem .85rem', textAlign: 'right', verticalAlign: 'middle' }}>
                      <div style={{ fontWeight: 700, color: esPendiente ? '#f59e0b' : '#22c55e', fontSize: '.9rem' }}>
                        {bs(item.montoBs)}
                      </div>
                      {item.montoUsd != null && item.montoUsd > 0 && (
                        <div style={{ fontSize: '.72rem', color: '#94a3b8' }}>
                          {usd(item.montoUsd)}
                        </div>
                      )}
                      {item.montoBs === 0 && !(item.montoUsd && item.montoUsd > 0) && (
                        <div style={{ fontSize: '.7rem', color: '#94a3b8' }}>
                          Sin monto cargado en OC / Libro
                        </div>
                      )}
                    </td>

                    <td style={{ padding: '.65rem .85rem', textAlign: 'center', verticalAlign: 'middle' }}>
                      {esPendiente ? (
                        <span
                          style={{
                            fontSize: '.72rem',
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: '999px',
                            color: badgeColor,
                            background: badgeBg,
                            border: `1px solid ${badgeColor}`,
                          }}
                        >
                          {item.diasEspera} {item.diasEspera === 1 ? 'día' : 'días'}
                        </span>
                      ) : (
                        <span className="muted" style={{ fontSize: '.74rem' }}>—</span>
                      )}
                    </td>

                    <td style={{ padding: '.65rem .85rem', textAlign: 'center', verticalAlign: 'middle' }}>
                      {esPendiente ? (
                        <span style={{ fontSize: '.74rem', color: '#f59e0b', background: 'rgba(245, 158, 11, 0.1)', padding: '2px 8px', borderRadius: '4px', fontWeight: 600 }}>
                          Esperando
                        </span>
                      ) : (
                        <div>
                          <span style={{ fontSize: '.74rem', color: '#22c55e', background: 'rgba(34, 197, 94, 0.1)', padding: '2px 8px', borderRadius: '4px', fontWeight: 600 }}>
                            Reintegrado
                          </span>
                          {item.referencia && (
                            <div style={{ fontSize: '.68rem', color: '#94a3b8', marginTop: '.2rem' }}>
                              Ref: <span className="mono">{item.referencia}</span>
                            </div>
                          )}
                        </div>
                      )}
                    </td>

                    <td style={{ padding: '.65rem .85rem', textAlign: 'right', verticalAlign: 'middle' }}>
                      <div style={{ display: 'flex', gap: '.35rem', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                        {canWrite && esPendiente && (
                          <button
                            type="button"
                            className="btn btn-xs btn-primary"
                            onClick={() => abrirModal(item)}
                            title="Registrar devolución bancaria o en caja"
                          >
                            ✏️ Registrar reintegro
                          </button>
                        )}

                        <button
                          type="button"
                          className="btn btn-xs btn-ghost"
                          onClick={() => copiarMensajeCobro(item)}
                          title="Copiar texto de reclamo para WhatsApp / Correo"
                        >
                          💬 Cobro
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* ── Modal para Registrar Reintegro ── */}
      {modalItem && (
        <Modal
          title="Registrar Reintegro de Proveedor"
          onClose={() => setModalItem(null)}
        >
          <form onSubmit={handleGuardarReintegro} style={{ display: 'grid', gap: '.85rem' }}>
            <div
              style={{
                background: 'rgba(34, 197, 94, 0.08)',
                border: '1px solid rgba(34, 197, 94, 0.3)',
                padding: '.8rem',
                borderRadius: '8px',
                fontSize: '.82rem',
              }}
            >
              <div style={{ fontWeight: 700, color: '#22c55e', marginBottom: '.2rem' }}>
                Ingreso por devolución de retención post-pago
              </div>
              <div className="muted" style={{ lineHeight: 1.4 }}>
                El proveedor <strong>{modalItem.proveedor}</strong> reembolsa los fondos correspondientes a la retención de la orden <strong>{modalItem.codigoOc || 'S/N'}</strong>.
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '.6rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '.8rem', fontWeight: 600, marginBottom: '.2rem' }}>
                  Cuenta Receptora *
                </label>
                <select
                  className="input"
                  style={{ width: '100%' }}
                  value={regCuenta}
                  onChange={(e) => setRegCuenta(e.target.value)}
                  required
                >
                  {CUENTAS_RECEPTORAS.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '.8rem', fontWeight: 600, marginBottom: '.2rem' }}>
                  Monto Reintegrado (Bs) *
                </label>
                <input
                  className="input mono"
                  type="number"
                  step="0.01"
                  min="0.01"
                  style={{ width: '100%' }}
                  value={regMontoBs}
                  onChange={(e) => setRegMontoBs(e.target.value)}
                  required
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '.6rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '.8rem', fontWeight: 600, marginBottom: '.2rem' }}>
                  Fecha del Reintegro *
                </label>
                <input
                  className="input"
                  type="date"
                  style={{ width: '100%' }}
                  value={regFecha}
                  onChange={(e) => setRegFecha(e.target.value)}
                  required
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '.8rem', fontWeight: 600, marginBottom: '.2rem' }}>
                  N° Referencia Bancaria / Recibo *
                </label>
                <input
                  className="input mono"
                  type="text"
                  style={{ width: '100%' }}
                  value={regRef}
                  onChange={(e) => setRegRef(e.target.value)}
                  placeholder="Ej. REF-09823412"
                  required
                />
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '.8rem', fontWeight: 600, marginBottom: '.2rem' }}>
                Nota u Observación (opcional)
              </label>
              <textarea
                className="input"
                style={{ width: '100%', minHeight: '60px' }}
                value={regNota}
                onChange={(e) => setRegNota(e.target.value)}
                placeholder="Detalle adicional del reintegro o comprobante de depósito…"
              />
            </div>

            <div style={{ display: 'flex', gap: '.5rem', justifyContent: 'flex-end', marginTop: '.5rem' }}>
              <button
                type="button"
                className="btn"
                onClick={() => setModalItem(null)}
                disabled={guardando}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={guardando}
              >
                {guardando ? 'Guardando…' : 'Confirmar Reintegro'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
