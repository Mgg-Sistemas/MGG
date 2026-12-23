import { lineasBinanceWhatsapp } from '@/shared/lib/binanceWhatsapp';
/* ============================================================
   Software Product Line (GT + MGG) · Compras y Cuentas Pendientes por Pagar
   Formato institucional de 3 bloques (Excel y PDF) alineado al Drive:
     1. COMPRAS DIRECTAS
     2. ÓRDENES DE COMPRA (OC)
     3. CUENTAS POR PAGAR (CP) Y SERVICIOS

   Incluye todos los campos operativos por fila:
     · # · Código (OC/CS + SP/SS) · Fecha de solicitud · Días de deuda (en CP)
     · Solicitante (Nombre + Unidad) · Proveedor · Finalidad / Detalle · Notas
     · Información CTA (Titular, RIF/CI, Banco, Cuenta / Pago móvil / Zelle / Binance)
     · Moneda de pago (USD / Bs / USDT / BCV) · Estado · Monto ($) · Monto (Bs)
     · Subtotales por bloque y Total General + Fecha/hora de generación y Tasa BCV.
   ============================================================ */
import { BANCOS_VE } from '@/shared/lib/bancos';
import { EMPRESA_NOMBRE, EMPRESA_RIF } from '@/shared/lib/empresa';
import { anchoLogoPdf, dibujarLogoPdf, loadLogoPdfEmpresa } from '@/shared/lib/pdfLogo';
import { pdfSafe } from '@/shared/lib/pdfSafe';
import { previewExcelArchivo, previewPdf } from '@/shared/lib/reportePreview';
import type { Orden, PagoMetodo } from '@/shared/lib/types';
import type { FilaReporteCompras, ResumenReporteCompras } from './comprasMoldeable';
import { agregarFichasComprasPdf, cargarFichasCompras, type FichaCompraReporte } from './fichasComprasReporte';

type Registro = Record<string, unknown>;
type Credito = ResumenReporteCompras['cuentasCredito'][number];
type Origen = 'oc' | 'cd' | 'sd';

export interface FilaBloquePendiente {
  bloque: 'directas' | 'ordenes' | 'cuentas_pagar';
  item: number;
  codigo: string;
  solicitudCodigo: string;
  fechaSolicitud: string;
  diasDeuda: number | null;
  solicitante: string;
  proveedor: string;
  finalidad: string;
  notas: string;
  infoCuenta: string;
  monedaPago: string;
  estado: string;
  montoUsd: number;
  montoBs: number;
}

export type AlcancePendientesBloques = 'todas' | 'compras' | 'servicios';

export interface DatosPendientesBloques {
  generadoEn: string;
  tasaBcv: number;
  alcance?: AlcancePendientesBloques;
  tituloReporte?: string;
  directas: FilaBloquePendiente[];
  ordenes: FilaBloquePendiente[];
  cuentasPagar: FilaBloquePendiente[];
  fichas?: FichaCompraReporte[];
  totales: {
    directasUsd: number;
    directasBs: number;
    ordenesUsd: number;
    ordenesBs: number;
    cuentasPagarUsd: number;
    cuentasPagarBs: number;
    generalUsd: number;
    generalBs: number;
  };
}

const round2 = (n: number) => Math.round(((Number(n) || 0) + Number.EPSILON) * 100) / 100;
const fmtNum = (n: number) => (Number(n) || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtUsd = (n: number) => `$ ${fmtNum(n)}`;
const fmtBs = (n: number) => `Bs ${fmtNum(n)}`;
const fmtTasa = (t: number) => t.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const hoyStr = () => new Date().toISOString().slice(0, 10);

export function ahoraVE(): string {
  return new Date().toLocaleString('es-VE', {
    timeZone: 'America/Caracas',
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: true,
  });
}

function fmtFechaVE(iso?: string | null): string {
  if (!iso) return '';
  const s = String(iso).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split('-');
    return `${d}/${m}/${y}`;
  }
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s;
  return d.toLocaleString('es-VE', {
    timeZone: 'America/Caracas',
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: true,
  });
}

export function calcularDiasDeuda(fechaIso?: string | null, hoyMs = Date.now()): number | null {
  if (!fechaIso) return null;
  const s = String(fechaIso).trim();
  const base = /^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T12:00:00Z` : s;
  const t = new Date(base).getTime();
  if (!Number.isFinite(t)) return null;
  const diff = Math.floor((hoyMs - t) / 86_400_000);
  return Math.max(0, diff);
}

function nombreBanco(codigo?: string | null): string {
  const c = String(codigo ?? '').trim();
  if (!c) return '';
  const b = BANCOS_VE.find((x) => x.codigo === c);
  return b ? `${b.nombre} (${b.codigo})` : c;
}

function docIdentidad(valor?: string | null, rifProv?: string | null): string {
  const raw = String(valor ?? '').trim() || String(rifProv ?? '').trim();
  if (!raw) return '';
  const clean = raw.toUpperCase().replace(/[\s.]/g, '');
  const m = /^([VEJGPC])?-?(\d+)-?(\d)?$/.exec(clean);
  if (!m) return raw;
  const dig = m[2] + (m[3] ?? '');
  const letra = m[1] ?? (dig.length <= 8 ? 'V' : 'J');
  if (dig.length === 9) return `RIF ${letra}-${dig.slice(0, 8)}-${dig.slice(8)}`;
  if (letra === 'V' || letra === 'E') return `CI ${letra}-${dig}`;
  if (letra === 'P') return `P-${dig}`;
  return `RIF ${letra}-${dig}`;
}

export function formatearInfoCuenta(metodos: PagoMetodo[] | null | undefined, rifProv?: string | null): string {
  const lista = metodos ?? [];
  if (!lista.length) return '';
  return lista.map((m) => {
    const d = (m.datos ?? {}) as Record<string, string>;
    const partes: string[] = [];
    if (m.metodo === 'transferencia') {
      if (d.cuenta) partes.push(d.cuenta.trim());
      if (d.nombre) partes.push(d.nombre.trim());
      const doc = docIdentidad(d.ci, rifProv);
      if (doc) partes.push(doc);
      if (d.banco) partes.push(nombreBanco(d.banco));
    } else if (m.metodo === 'pago_movil') {
      partes.push('Pago móvil');
      if (d.banco) partes.push(nombreBanco(d.banco));
      const doc = docIdentidad(d.ci_rif, rifProv);
      if (doc) partes.push(doc);
      if (d.telefono) partes.push(d.telefono.trim());
    } else if (m.metodo === 'zelle') {
      partes.push('Zelle');
      if (d.nombre) partes.push(d.nombre.trim());
      if (d.email) partes.push(d.email.trim());
    } else if (m.metodo === 'binance_usdt') {
      partes.push('Binance/USDT');
      partes.push(...lineasBinanceWhatsapp(d, false));
    } else {
      partes.push(m.metodo.replaceAll('_', ' '));
    }
    return partes.filter(Boolean).join(' · ');
  }).filter(Boolean).join(' / ');
}

export function resolverMonedaPago(
  metodos: PagoMetodo[] | null | undefined,
  monedaOrden?: string | null,
  pagoEnDivisa?: boolean | null,
): string {
  const lista = metodos ?? [];
  if (lista.length) {
    const mons = Array.from(new Set(lista.map((m) => {
      if (m.metodo === 'binance_usdt') return 'USDT';
      if (m.metodo === 'pago_movil' || m.metodo === 'transferencia') return String(m.moneda || 'Bs').toUpperCase() === 'BS' ? 'Bs (BCV)' : String(m.moneda || 'Bs');
      if (m.metodo === 'zelle' || m.metodo === 'divisas_efectivo') return 'USD';
      return String(m.moneda || monedaOrden || 'USD');
    })));
    return mons.join(' / ');
  }
  if (pagoEnDivisa) return 'USD (Divisa)';
  const m = String(monedaOrden ?? 'USD').trim().toUpperCase();
  if (m === 'BS') return 'Bs';
  return m || 'USD';
}

function extraerReferencia(id: string): { origen: Origen; uuid: string } | null {
  const m = /^(?:cred-)?(oc|oci|cd|sd)-([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})(?:-\d+)?$/i.exec(id);
  if (!m) return null;
  return { origen: (m[1] === 'oci' ? 'oc' : m[1]) as Origen, uuid: m[2] };
}

async function buscarLotes<T>(tabla: string, campo: string, valores: string[], columnas = '*'): Promise<T[]> {
  const unicos = [...new Set(valores.filter(Boolean))];
  if (!unicos.length) return [];
  const { supabase } = await import('@/shared/lib/supabase');
  const out: T[] = [];
  for (let i = 0; i < unicos.length; i += 30) {
    const { data, error } = await supabase.from(tabla).select(columnas).in(campo, unicos.slice(i, i + 30));
    if (error) continue;
    out.push(...((data ?? []) as unknown as T[]));
  }
  return out;
}

export function armarBloquesPendientesPuro(
  filas: readonly FilaReporteCompras[],
  creditos: readonly Credito[],
  tasaBcv: number,
  extras?: {
    ordenesMap?: Map<string, Orden>;
    directasMap?: Map<string, Registro>;
    serviciosMap?: Map<string, Registro>;
    proveedoresMap?: Map<string, { razon_social: string; rif?: string | null }>;
    padresCodigoMap?: Map<string, string>;
    hoyMs?: number;
  },
): DatosPendientesBloques {
  const tasa = Number(tasaBcv) || 0;
  const hoyMs = extras?.hoyMs ?? Date.now();
  const ordenesMap = extras?.ordenesMap ?? new Map<string, Orden>();
  const directasMap = extras?.directasMap ?? new Map<string, Registro>();
  const serviciosMap = extras?.serviciosMap ?? new Map<string, Registro>();
  const proveedoresMap = extras?.proveedoresMap ?? new Map<string, { razon_social: string; rif?: string | null }>();
  const padresCodigoMap = extras?.padresCodigoMap ?? new Map<string, string>();
  const credIds = new Set(creditos.map((c) => c.id.replace(/^cred-/, '')));

  // Unificar filas pendientes sin duplicados por ID base
  const unicasMap = new Map<string, FilaReporteCompras>();
  for (const f of filas) {
    const baseId = f.id.replace(/^cred-/, '').replace(/-\d+$/, '');
    if (!unicasMap.has(baseId)) unicasMap.set(baseId, f);
  }
  for (const c of creditos) {
    const baseId = c.id.replace(/^cred-/, '');
    if (!unicasMap.has(baseId)) {
      unicasMap.set(baseId, {
        id: c.id,
        ambito: 'creditos',
        tipo_compra: c.tipo === 'OS' ? 'servicio' : 'orden',
        fecha: c.fecha,
        codigo: c.codigo,
        departamento: c.departamento,
        proveedor: c.proveedor,
        estado: 'cuenta_abierta',
        estado_rotulo: 'Cuenta abierta (Crédito)',
        clase_estado: 'pendiente',
        categoria: '',
        categoria_gasto: null,
        nombre_item: '',
        cantidad: null,
        moneda_original: 'USD',
        monto_original: c.saldo_usd,
        monto_usd: c.total_usd,
        monto_bs: c.saldo_bs,
        pagado_usd: c.abonado_usd,
        pagado_bs: 0,
      });
    }
  }

  const directas: FilaBloquePendiente[] = [];
  const ordenes: FilaBloquePendiente[] = [];
  const cuentasPagar: FilaBloquePendiente[] = [];

  const ordenadas = [...unicasMap.values()].sort((a, b) =>
    (a.fecha || '').localeCompare(b.fecha || '') || a.codigo.localeCompare(b.codigo, 'es', { numeric: true }),
  );

  for (const f of ordenadas) {
    const baseId = f.id.replace(/^cred-/, '').replace(/-\d+$/, '');
    const ref = extraerReferencia(f.id);
    const o = ref?.origen === 'oc' ? ordenesMap.get(ref.uuid) : undefined;
    const cd = ref?.origen === 'cd' ? directasMap.get(ref.uuid) : undefined;
    const sd = ref?.origen === 'sd' ? serviciosMap.get(ref.uuid) : undefined;
    const oRec = (o ?? {}) as unknown as Registro;
    const provObj = o?.proveedor_id ? proveedoresMap.get(o.proveedor_id) : undefined;

    const esCredito = f.ambito === 'creditos' || credIds.has(baseId) || f.estado === 'cuenta_abierta' || String(oRec.condiciones_pago ?? '').toLowerCase().includes('cr');
    const esServicio = f.tipo_compra === 'servicio' || /^CS-|^OS-|^SD-/i.test(f.codigo);
    const esDirecta = f.tipo_compra === 'directa';

    const saldoCalc = round2(Math.max(0, (Number(f.monto_usd) || 0) - (Number(f.pagado_usd) || 0)));
    const importeUsd = f.anticipo_pendiente && f.anticipo_usd != null
      ? round2(Math.min(saldoCalc > 0 ? saldoCalc : Number(f.monto_usd) || 0, Math.max(0, Number(f.anticipo_usd) || 0)))
      : (saldoCalc > 0 ? saldoCalc : round2(Number(f.monto_usd) || 0));
    const importeBs = tasa > 0 ? round2(importeUsd * tasa) : round2(Number(f.monto_bs) || 0);

    const padreId = String(oRec.orden_padre_id ?? '').trim();
    const solCod = (padreId && padresCodigoMap.get(padreId)) || (o?.oc_codigo && o.codigo && o.codigo !== o.oc_codigo ? o.codigo : '');
    const fechaRaw = (o?.created_at ?? cd?.created_at ?? sd?.created_at ?? f.fecha) as string | undefined;
    const metodos = (o?.metodo_pago ?? cd?.metodo_pago ?? sd?.metodo_pago ?? []) as PagoMetodo[];
    const infoCuenta = formatearInfoCuenta(metodos, provObj?.rif);
    const monedaPago = resolverMonedaPago(
      metodos,
      String(oRec.total_moneda ?? oRec.moneda ?? cd?.moneda ?? sd?.moneda ?? f.moneda_original ?? 'USD'),
      Boolean(oRec.pago_en_divisa),
    );
    const retMomento = String(oRec.retencion_momento ?? '');
    const retNota = retMomento === 'antes_de_pagar' || retMomento === 'antes' ? 'Pago restando retenciones' : '';

    const solicitante = [
      String(f.solicitante_nombre || oRec.solicitante_persona || o?.solicitante || cd?.solicitante || sd?.solicitante_persona || '').trim(),
      String(f.departamento || o?.unidad_solicitante || '').trim(),
    ].filter((v, i, arr) => v && v !== '—' && (i === 0 || v.toUpperCase() !== arr[0].toUpperCase())).join(' · ');

    const finalidad = String(o?.finalidad || o?.motivo || f.finalidad_servicio || cd?.finalidad || sd?.finalidad || '').trim();
    const notas = [
      String(o?.notas || f.nota_oc || cd?.nota || sd?.nota || '').trim(),
      f.anticipo_pendiente || '',
      retNota,
    ].filter(Boolean).join(' · ');

    const bloque: FilaBloquePendiente['bloque'] = esDirecta
      ? 'directas'
      : (esCredito || esServicio ? 'cuentas_pagar' : 'ordenes');

    const filaOut: FilaBloquePendiente = {
      bloque,
      item: 0,
      codigo: f.codigo,
      solicitudCodigo: solCod,
      fechaSolicitud: fmtFechaVE(fechaRaw),
      diasDeuda: bloque === 'cuentas_pagar' ? calcularDiasDeuda(fechaRaw, hoyMs) : null,
      solicitante: solicitante || '—',
      proveedor: (provObj?.razon_social || f.proveedor || 'Sin proveedor registrado').trim(),
      finalidad: finalidad || '—',
      notas: notas || '—',
      infoCuenta: infoCuenta || '—',
      monedaPago,
      estado: f.estado_rotulo || f.estado || 'Pendiente',
      montoUsd: importeUsd,
      montoBs: importeBs,
    };

    if (bloque === 'directas') {
      filaOut.item = directas.length + 1;
      directas.push(filaOut);
    } else if (bloque === 'ordenes') {
      filaOut.item = ordenes.length + 1;
      ordenes.push(filaOut);
    } else {
      filaOut.item = cuentasPagar.length + 1;
      cuentasPagar.push(filaOut);
    }
  }

  const sumUsd = (arr: FilaBloquePendiente[]) => round2(arr.reduce((a, x) => a + x.montoUsd, 0));
  const sumBs = (arr: FilaBloquePendiente[]) => round2(arr.reduce((a, x) => a + x.montoBs, 0));

  const directasUsd = sumUsd(directas);
  const directasBs = sumBs(directas);
  const ordenesUsd = sumUsd(ordenes);
  const ordenesBs = sumBs(ordenes);
  const cuentasPagarUsd = sumUsd(cuentasPagar);
  const cuentasPagarBs = sumBs(cuentasPagar);

  return {
    generadoEn: ahoraVE(),
    tasaBcv: tasa,
    directas,
    ordenes,
    cuentasPagar,
    totales: {
      directasUsd,
      directasBs,
      ordenesUsd,
      ordenesBs,
      cuentasPagarUsd,
      cuentasPagarBs,
      generalUsd: round2(directasUsd + ordenesUsd + cuentasPagarUsd),
      generalBs: round2(directasBs + ordenesBs + cuentasPagarBs),
    },
  };
}

export async function cargarDatosPendientesBloques(
  filas: readonly FilaReporteCompras[],
  creditos: readonly Credito[],
  tasaBcv: number,
  opts?: { alcance?: AlcancePendientesBloques; incluirFichas?: boolean },
): Promise<DatosPendientesBloques> {
  const alcance: AlcancePendientesBloques = opts?.alcance ?? 'todas';
  const filasAlcance = alcance === 'compras'
    ? filas.filter((f) => f.tipo_compra !== 'servicio' && !/^CS-|^OS-|^SD-/i.test(f.codigo))
    : alcance === 'servicios'
      ? filas.filter((f) => f.tipo_compra === 'servicio' || /^CS-|^OS-|^SD-/i.test(f.codigo))
      : filas;
  const creditosAlcance = alcance === 'compras'
    ? creditos.filter((c) => c.tipo !== 'OS')
    : alcance === 'servicios'
      ? creditos.filter((c) => c.tipo === 'OS')
      : creditos;

  const refs = [...filasAlcance.map((f) => f.id), ...creditosAlcance.map((c) => c.id)]
    .map(extraerReferencia)
    .filter((r): r is { origen: Origen; uuid: string } => Boolean(r));
  const idsPor = (o: Origen) => refs.filter((r) => r.origen === o).map((r) => r.uuid);

  const [ordenes, directas, servicios] = await Promise.all([
    buscarLotes<Orden>('ordenes', 'id', idsPor('oc')),
    buscarLotes<Registro>('compras_directas', 'id', idsPor('cd')),
    buscarLotes<Registro>('servicios_directos', 'id', idsPor('sd')),
  ]);

  const padreIds = ordenes
    .map((o) => String((o as unknown as Registro).orden_padre_id ?? ''))
    .filter(Boolean);
  const provIds = ordenes.map((o) => o.proveedor_id).filter((v): v is string => Boolean(v));

  const [padres, proveedores] = await Promise.all([
    buscarLotes<{ id: string; codigo: string }>('ordenes', 'id', padreIds, 'id,codigo'),
    buscarLotes<{ id: string; razon_social: string; rif?: string | null }>('proveedores', 'id', provIds, 'id,razon_social,rif'),
  ]);

  const base = armarBloquesPendientesPuro(filasAlcance, creditosAlcance, tasaBcv, {
    ordenesMap: new Map(ordenes.map((o) => [o.id, o])),
    directasMap: new Map(directas.map((r) => [String(r.id), r])),
    serviciosMap: new Map(servicios.map((r) => [String(r.id), r])),
    proveedoresMap: new Map(proveedores.map((p) => [p.id, p])),
    padresCodigoMap: new Map(padres.map((p) => [p.id, p.codigo])),
  });

  const tituloReporte = alcance === 'compras'
    ? 'PENDIENTES POR PAGAR · SOLO COMPRAS'
    : alcance === 'servicios'
      ? 'PENDIENTES POR PAGAR · SOLO SERVICIOS'
      : 'COMPRAS Y CUENTAS PENDIENTES POR PAGAR';

  let fichas: FichaCompraReporte[] = [];
  if (opts?.incluirFichas) {
    const idsFichas = Array.from(new Set([
      ...filasAlcance.map((f) => f.id),
      ...creditosAlcance.map((c) => c.id.replace(/^cred-/, '')),
    ]));
    if (idsFichas.length) {
      try {
        fichas = await cargarFichasCompras(idsFichas, [...creditosAlcance], {
          solicitud: (o) => String((o as unknown as Registro).orden_padre_id || o.id),
          fuentesOfertas: (o) => Array.from(new Set([o.id, String((o as unknown as Registro).orden_padre_id || '')].filter(Boolean))),
          ofertaElegida: (o, ofs) =>
            ofs.find((x) => x.estado === 'aceptada' && (!o.proveedor_id || x.proveedor_id === o.proveedor_id))
            ?? ofs.find((x) => x.estado === 'aceptada')
            ?? ofs.find((x) => Boolean(o.proveedor_id) && x.proveedor_id === o.proveedor_id)
            ?? null,
          abonosServiciosPorId: true,
          tasaBcv,
        });
      } catch {
        fichas = [];
      }
    }
  }

  return { ...base, alcance, tituloReporte, fichas };
}

/* ============================================================
   1. EXCEL (ExcelJS) — Formato Drive de 3 bloques
   ============================================================ */
export async function construirPendientesBloquesExcel(datos: DatosPendientesBloques): Promise<ArrayBuffer> {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  wb.creator = EMPRESA_NOMBRE;
  wb.created = new Date();

  const ws = wb.addWorksheet('Pendientes por Pagar', {
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    views: [{ showGridLines: true }],
  });

  ws.columns = [
    { width: 6 },  // A: #
    { width: 18 }, // B: CÓDIGO
    { width: 18 }, // C: FECHA DE SOLICITUD
    { width: 12 }, // D: DÍAS DE DEUDA
    { width: 24 }, // E: SOLICITANTE
    { width: 28 }, // F: PROVEEDOR
    { width: 30 }, // G: FINALIDAD / DETALLE
    { width: 34 }, // H: NOTAS
    { width: 30 }, // I: INFORMACIÓN CTA
    { width: 14 }, // J: MONEDA DE PAGO
    { width: 18 }, // K: ESTADO
    { width: 15 }, // L: MONTO ($)
    { width: 18 }, // M: MONTO (Bs)
  ];

  // Encabezado corporativo estilo Drive
  ws.mergeCells('A1:M1');
  ws.getCell('A1').value = `${EMPRESA_NOMBRE}  ·  RIF ${EMPRESA_RIF}`;
  ws.getCell('A1').font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FFFF8A00' } };

  ws.mergeCells('A2:M2');
  ws.getCell('A2').value = datos.tituloReporte || 'COMPRAS Y CUENTAS PENDIENTES POR PAGAR';
  ws.getCell('A2').font = { name: 'Arial', size: 12, bold: true, color: { argb: 'FF1E293B' } };

  ws.mergeCells('A3:F3');
  ws.getCell('A3').value = `Tasa BCV del día: ${datos.tasaBcv > 0 ? `Bs ${fmtTasa(datos.tasaBcv)} / $` : 'No registrada'}`;
  ws.getCell('A3').font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FF475569' } };

  ws.mergeCells('G3:M3');
  ws.getCell('G3').value = `Fecha y hora de generación: ${datos.generadoEn}`;
  ws.getCell('G3').font = { name: 'Arial', size: 9, italic: true, color: { argb: 'FF475569' } };
  ws.getCell('G3').alignment = { horizontal: 'right' };

  let row = 5;

  const escribirBloque = (
    titulo: string,
    filas: FilaBloquePendiente[],
    subtotalLabel: string,
    subUsd: number,
    subBs: number,
    colorHeader: string,
    mostrarDias: boolean,
  ) => {
    ws.mergeCells(row, 1, row, 13);
    const tCell = ws.getCell(row, 1);
    tCell.value = titulo;
    tCell.font = { name: 'Arial', size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } };
    tCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: colorHeader } };
    ws.getRow(row).height = 22;
    row++;

    const headers = [
      '#', 'CÓDIGO (OC / SP)', 'FECHA DE SOLICITUD', mostrarDias ? 'DÍAS DE DEUDA' : 'REFERENCIA SP',
      'SOLICITANTE', 'PROVEEDOR', 'FINALIDAD / DETALLE', 'NOTAS',
      'INFORMACIÓN CTA', 'MONEDA DE PAGO', 'ESTADO', 'MONTO ($)', 'MONTO (Bs)',
    ];
    const hr = ws.getRow(row);
    hr.height = 22;
    headers.forEach((h, i) => {
      const c = hr.getCell(i + 1);
      c.value = h;
      c.font = { name: 'Arial', size: 8.5, bold: true, color: { argb: 'FF1E293B' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
      c.alignment = { horizontal: i >= 11 ? 'right' : i === 0 || i === 3 || i === 9 ? 'center' : 'left', vertical: 'middle', wrapText: true };
    });
    row++;

    if (!filas.length) {
      ws.mergeCells(row, 1, row, 13);
      ws.getCell(row, 1).value = 'Sin registros pendientes en este bloque.';
      ws.getCell(row, 1).font = { name: 'Arial', size: 8.5, italic: true, color: { argb: 'FF94A3B8' } };
      row++;
    } else {
      filas.forEach((f, idx) => {
        const r = ws.getRow(row++);
        const codTxt = f.solicitudCodigo ? `${f.codigo} (${f.solicitudCodigo})` : f.codigo;
        const vals: (string | number)[] = [
          f.item,
          codTxt,
          f.fechaSolicitud || '—',
          mostrarDias ? (f.diasDeuda != null ? `${f.diasDeuda} d` : '—') : (f.solicitudCodigo || '—'),
          f.solicitante,
          f.proveedor,
          f.finalidad,
          f.notas,
          f.infoCuenta,
          f.monedaPago,
          f.estado,
          f.montoUsd,
          f.montoBs,
        ];
        vals.forEach((v, ci) => {
          const c = r.getCell(ci + 1);
          c.value = v;
          c.font = { name: 'Arial', size: 8.5, bold: ci === 1 || ci === 11, color: { argb: 'FF1E293B' } };
          c.alignment = { horizontal: ci >= 11 ? 'right' : ci === 0 || ci === 3 || ci === 9 ? 'center' : 'left', vertical: 'middle', wrapText: true };
          if (ci === 11) c.numFmt = '"$"#,##0.00';
          if (ci === 12) c.numFmt = '"Bs "#,##0.00';
          if (idx % 2 === 1) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAF6F0' } };
        });
      });
    }

    const sr = ws.getRow(row++);
    sr.height = 20;
    ws.mergeCells(row - 1, 1, row - 1, 11);
    sr.getCell(1).value = `${subtotalLabel} (${filas.length})`;
    sr.getCell(1).alignment = { horizontal: 'right', vertical: 'middle' };
    sr.getCell(12).value = subUsd;
    sr.getCell(12).numFmt = '"$"#,##0.00';
    sr.getCell(13).value = subBs;
    sr.getCell(13).numFmt = '"Bs "#,##0.00';
    for (let k = 1; k <= 13; k++) {
      sr.getCell(k).font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FF1E293B' } };
      sr.getCell(k).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    }
    row += 1;
  };

  const bloquesExcel: Array<{
    titulo: string;
    filas: FilaBloquePendiente[];
    subLabel: string;
    subUsd: number;
    subBs: number;
    color: string;
    mostrarDias: boolean;
  }> = [
    { titulo: 'COMPRAS DIRECTAS', filas: datos.directas, subLabel: 'SUBTOTAL COMPRAS DIRECTAS', subUsd: datos.totales.directasUsd, subBs: datos.totales.directasBs, color: 'FF334155', mostrarDias: false },
    { titulo: 'ÓRDENES DE COMPRA (OC)', filas: datos.ordenes, subLabel: 'SUBTOTAL ÓRDENES DE COMPRA', subUsd: datos.totales.ordenesUsd, subBs: datos.totales.ordenesBs, color: 'FFFF8A00', mostrarDias: false },
    { titulo: 'CUENTAS POR PAGAR (CP) Y SERVICIOS', filas: datos.cuentasPagar, subLabel: 'SUBTOTAL CUENTAS POR PAGAR Y SERVICIOS', subUsd: datos.totales.cuentasPagarUsd, subBs: datos.totales.cuentasPagarBs, color: 'FFB91C1C', mostrarDias: true },
  ].filter((b) => b.filas.length > 0);

  bloquesExcel.forEach((b, idx) => {
    escribirBloque(`${idx + 1}. ${b.titulo}`, b.filas, b.subLabel, b.subUsd, b.subBs, b.color, b.mostrarDias);
  });

  // Total general
  const gr = ws.getRow(row);
  gr.height = 24;
  ws.mergeCells(row, 1, row, 11);
  gr.getCell(1).value = 'TOTAL GENERAL PENDIENTE POR PAGAR';
  gr.getCell(1).alignment = { horizontal: 'right', vertical: 'middle' };
  gr.getCell(12).value = datos.totales.generalUsd;
  gr.getCell(12).numFmt = '"$"#,##0.00';
  gr.getCell(13).value = datos.totales.generalBs;
  gr.getCell(13).numFmt = '"Bs "#,##0.00';
  for (let k = 1; k <= 13; k++) {
    gr.getCell(k).font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF15803D' } };
    gr.getCell(k).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0FDF4' } };
  }

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

export async function descargarPendientesBloquesExcel(datos: DatosPendientesBloques): Promise<void> {
  const bytes = await construirPendientesBloquesExcel(datos);
  await previewExcelArchivo(bytes, `compras-pendientes-por-pagar-${hoyStr()}.xlsx`);
}

/* ============================================================
   2. PDF (jsPDF + autotable) — Formato Drive de 3 bloques (apaisado)
   ============================================================ */
export async function construirPendientesBloquesPdf(datos: DatosPendientesBloques) {
  const [{ jsPDF }, { default: autoTable }, logo] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
    loadLogoPdfEmpresa().catch(() => null),
  ]);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'letter' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const M = 22;
  const uw = pageW - M * 2;
  const NARANJA: [number, number, number] = [255, 138, 0];
  const PIZARRA: [number, number, number] = [30, 41, 59];
  const GRIS: [number, number, number] = [100, 116, 139];
  const BORDE: [number, number, number] = [203, 213, 225];

  const encabezado = () => {
    const caja = 32;
    if (logo) dibujarLogoPdf(doc, logo, M, M - 4, caja);
    const x = logo ? M + anchoLogoPdf(caja) + 10 : M;
    doc.setFont('helvetica', 'bold').setFontSize(12).setTextColor(...PIZARRA);
    doc.text(pdfSafe(EMPRESA_NOMBRE), x, M + 9);
    doc.setFont('helvetica', 'normal').setFontSize(7.8).setTextColor(...GRIS);
    doc.text(pdfSafe(`RIF: ${EMPRESA_RIF} · Compras y Cuentas Pendientes por Pagar`), x, M + 20);

    doc.setFont('helvetica', 'bold').setFontSize(10).setTextColor(...NARANJA);
    doc.text(pdfSafe(datos.tituloReporte || 'COMPRAS Y CUENTAS PENDIENTES POR PAGAR'), pageW - M, M + 9, { align: 'right' });
    doc.setFont('helvetica', 'normal').setFontSize(7.6).setTextColor(...GRIS);
    doc.text(
      pdfSafe(`Generado: ${datos.generadoEn}${datos.tasaBcv > 0 ? `  ·  Tasa BCV: Bs ${fmtTasa(datos.tasaBcv)}/$` : ''}`),
      pageW - M, M + 20, { align: 'right' },
    );
    doc.setDrawColor(...NARANJA).setLineWidth(1.4).line(M, M + 29, pageW - M, M + 29);
  };

  encabezado();
  let y = M + 38;

  // Bloques activos (no se muestran bloques sin registros)
  const bloquesPdfBase: Array<{
    titulo: string;
    kpiTitulo: string;
    filas: FilaBloquePendiente[];
    subLabel: string;
    subUsd: number;
    subBs: number;
    kpiUnidad: string;
    color: [number, number, number];
    mostrarDias: boolean;
  }> = [
    { titulo: 'COMPRAS DIRECTAS', kpiTitulo: 'COMPRAS DIRECTAS', filas: datos.directas, subLabel: 'SUBTOTAL COMPRAS DIRECTAS', subUsd: datos.totales.directasUsd, subBs: datos.totales.directasBs, kpiUnidad: 'reg.', color: [51, 65, 85], mostrarDias: false },
    { titulo: 'ÓRDENES DE COMPRA (OC)', kpiTitulo: 'ÓRDENES DE COMPRA', filas: datos.ordenes, subLabel: 'SUBTOTAL ÓRDENES DE COMPRA', subUsd: datos.totales.ordenesUsd, subBs: datos.totales.ordenesBs, kpiUnidad: 'OC', color: NARANJA, mostrarDias: false },
    { titulo: 'CUENTAS POR PAGAR (CP) Y SERVICIOS', kpiTitulo: 'CUENTAS POR PAGAR / SERV.', filas: datos.cuentasPagar, subLabel: 'SUBTOTAL CUENTAS POR PAGAR Y SERVICIOS', subUsd: datos.totales.cuentasPagarUsd, subBs: datos.totales.cuentasPagarBs, kpiUnidad: 'CP/CS', color: [185, 28, 28], mostrarDias: true },
  ];
  const bloquesPdf = bloquesPdfBase.filter((b) => b.filas.length > 0);

  // KPIs solo de los bloques con registros + Total General
  const kpis: [string, string, string, [number, number, number]][] = [
    ...bloquesPdf.map((b, idx): [string, string, string, [number, number, number]] => [
      `${idx + 1}. ${b.kpiTitulo}`,
      fmtUsd(b.subUsd),
      `${b.filas.length} ${b.kpiUnidad} · ${fmtBs(b.subBs)}`,
      b.color,
    ]),
    ['TOTAL PENDIENTE POR PAGAR', fmtUsd(datos.totales.generalUsd), `${datos.directas.length + datos.ordenes.length + datos.cuentasPagar.length} op. · ${fmtBs(datos.totales.generalBs)}`, [21, 128, 61]],
  ];
  const kw = (uw - 8 * Math.max(0, kpis.length - 1)) / Math.max(1, kpis.length);
  kpis.forEach(([lbl, val, sub, accent], i) => {
    const kx = M + i * (kw + 8);
    doc.setFillColor(250, 247, 245).setDrawColor(...BORDE).setLineWidth(0.5);
    doc.roundedRect(kx, y, kw, 40, 4, 4, 'FD');
    doc.setFillColor(...accent).rect(kx + 2, y, kw - 4, 2.5, 'F');
    doc.setFont('helvetica', 'bold').setFontSize(6.8).setTextColor(...GRIS);
    doc.text(pdfSafe(lbl), kx + 7, y + 12);
    doc.setFont('helvetica', 'bold').setFontSize(10.5).setTextColor(...PIZARRA);
    doc.text(pdfSafe(val), kx + 7, y + 25);
    doc.setFont('helvetica', 'normal').setFontSize(6.8).setTextColor(...GRIS);
    doc.text(pdfSafe(sub), kx + 7, y + 35);
  });
  y += 50;

  const renderBloque = (
    titulo: string,
    filas: FilaBloquePendiente[],
    subLabel: string,
    subUsd: number,
    subBs: number,
    colorHead: [number, number, number],
    mostrarDias: boolean,
  ) => {
    if (y > pageH - 85) { doc.addPage(); encabezado(); y = M + 40; }
    doc.setFillColor(...colorHead).rect(M, y, 3.5, 13, 'F');
    doc.setFont('helvetica', 'bold').setFontSize(9).setTextColor(...PIZARRA);
    doc.text(pdfSafe(`${titulo} (${filas.length})`), M + 8, y + 10);
    y += 17;

    const head = [[
      '#', 'Código (OC / SP)', 'Fecha sol.', ...(mostrarDias ? ['Días'] : []),
      'Solicitante', 'Proveedor', 'Finalidad / Notas', 'Información CTA', 'Moneda', 'Estado', 'Monto ($)', 'Monto (Bs)',
    ]];
    const body: Array<Array<string | { content: string; colSpan?: number; styles?: Record<string, unknown> }>> = filas.length
      ? filas.map((f) => [
          String(f.item),
          pdfSafe(f.solicitudCodigo ? `${f.codigo}\n${f.solicitudCodigo}` : f.codigo),
          pdfSafe(f.fechaSolicitud || '—'),
          ...(mostrarDias ? [f.diasDeuda != null ? `${f.diasDeuda}d` : '—'] : []),
          pdfSafe(f.solicitante),
          pdfSafe(f.proveedor),
          pdfSafe([f.finalidad !== '—' ? f.finalidad : '', f.notas !== '—' ? f.notas : ''].filter(Boolean).join(' · ') || '—'),
          pdfSafe(f.infoCuenta),
          pdfSafe(f.monedaPago),
          pdfSafe(f.estado),
          fmtUsd(f.montoUsd),
          fmtBs(f.montoBs),
        ])
      : [[{ content: 'Sin registros pendientes en este bloque.', colSpan: head[0].length, styles: { halign: 'center', fontStyle: 'italic', textColor: GRIS } }]];

    const colSpanSub = head[0].length - 2;
    body.push([
      { content: pdfSafe(`${subLabel} (${filas.length})`), colSpan: colSpanSub, styles: { fillColor: [241, 245, 249], fontStyle: 'bold', halign: 'right' } },
      { content: fmtUsd(subUsd), styles: { fillColor: [241, 245, 249], fontStyle: 'bold', halign: 'right' } },
      { content: fmtBs(subBs), styles: { fillColor: [241, 245, 249], fontStyle: 'bold', halign: 'right' } },
    ]);

    autoTable(doc, {
      startY: y,
      margin: { top: M + 38, left: M, right: M, bottom: 26 },
      head,
      body,
      theme: 'grid',
      styles: { fontSize: 6.4, cellPadding: 2.5, textColor: PIZARRA, lineColor: BORDE, lineWidth: 0.25, overflow: 'linebreak', valign: 'middle' },
      headStyles: { fillColor: colorHead, textColor: 255, fontStyle: 'bold', fontSize: 6.6 },
      alternateRowStyles: { fillColor: [250, 246, 240] },
      columnStyles: {
        0: { cellWidth: 18, halign: 'center' },
        1: { cellWidth: 58, fontStyle: 'bold' },
        2: { cellWidth: 46, halign: 'center' },
        ...(mostrarDias ? { 3: { cellWidth: 26, halign: 'center', fontStyle: 'bold' } } : {}),
        [head[0].length - 4]: { cellWidth: 42, halign: 'center' },
        [head[0].length - 3]: { cellWidth: 48, halign: 'center' },
        [head[0].length - 2]: { cellWidth: 52, halign: 'right', fontStyle: 'bold' },
        [head[0].length - 1]: { cellWidth: 62, halign: 'right' },
      },
      didDrawPage: () => encabezado(),
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 12;
  };

  bloquesPdf.forEach((b, idx) => {
    renderBloque(`${idx + 1}. ${b.titulo}`, b.filas, b.subLabel, b.subUsd, b.subBs, b.color, b.mostrarDias);
  });

  if (y > pageH - 45) { doc.addPage(); encabezado(); y = M + 40; }
  doc.setFillColor(240, 253, 244).setDrawColor(21, 128, 61).setLineWidth(0.8);
  doc.roundedRect(M, y, uw, 24, 3, 3, 'FD');
  doc.setFont('helvetica', 'bold').setFontSize(9.5).setTextColor(21, 128, 61);
  doc.text('TOTAL GENERAL PENDIENTE POR PAGAR', M + 10, y + 15.5);
  doc.text(pdfSafe(`${fmtUsd(datos.totales.generalUsd)}   ·   ${fmtBs(datos.totales.generalBs)}`), pageW - M - 10, y + 15.5, { align: 'right' });

  // Fichas completas estilo WhatsApp versión larga (todas las cotizaciones, ítems y cuál escogió el analista)
  if (datos.fichas?.length) {
    agregarFichasComprasPdf(
      doc,
      autoTable,
      datos.fichas,
      M,
      { nombre: EMPRESA_NOMBRE, rif: EMPRESA_RIF },
      { NARANJA, VERDE: [21, 128, 61], TINTA: PIZARRA, BORDE },
      logo ? { ancho: anchoLogoPdf(32), dibujar: (lx, ly) => dibujarLogoPdf(doc, logo, lx, ly, 32) } : undefined,
      y + 30,
    );
  }

  const pags = doc.getNumberOfPages();
  for (let p = 1; p <= pags; p++) {
    doc.setPage(p);
    doc.setDrawColor(...BORDE).setLineWidth(0.4).line(M, pageH - 18, pageW - M, pageH - 18);
    doc.setFont('helvetica', 'normal').setFontSize(7).setTextColor(...GRIS);
    doc.text(pdfSafe(`${EMPRESA_NOMBRE} · Compras y Cuentas Pendientes por Pagar`), M, pageH - 8);
    doc.text(`Página ${p} / ${pags}`, pageW - M, pageH - 8, { align: 'right' });
  }
  return doc;
}

export async function mostrarPendientesBloquesPdf(datos: DatosPendientesBloques): Promise<void> {
  const doc = await construirPendientesBloquesPdf(datos);
  previewPdf(doc, `compras-pendientes-por-pagar-${hoyStr()}.pdf`);
}

/* ============================================================
   3. CSV (UTF-8 BOM, blindado contra formula injection)
   ============================================================ */
export function construirPendientesBloquesCsv(datos: DatosPendientesBloques): string {
  const esc = (v: unknown) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return (s.includes(';') || s.includes('"') || s.includes('\n')) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = [
    'Bloque', '#', 'Código', 'Solicitud (SP/SS)', 'Fecha de solicitud', 'Días de deuda',
    'Solicitante', 'Proveedor', 'Finalidad / Detalle', 'Notas', 'Información CTA',
    'Moneda de pago', 'Estado', 'Monto ($)', 'Monto (Bs)',
  ];
  const bloques: [string, FilaBloquePendiente[]][] = [
    ['1. COMPRAS DIRECTAS', datos.directas],
    ['2. ÓRDENES DE COMPRA (OC)', datos.ordenes],
    ['3. CUENTAS POR PAGAR (CP) Y SERVICIOS', datos.cuentasPagar],
  ];
  const lineas = [header.map(esc).join(';')];
  for (const [tit, arr] of bloques) {
    for (const f of arr) {
      lineas.push([
        esc(tit), String(f.item), esc(f.codigo), esc(f.solicitudCodigo), esc(f.fechaSolicitud),
        f.diasDeuda != null ? String(f.diasDeuda) : '',
        esc(f.solicitante), esc(f.proveedor), esc(f.finalidad), esc(f.notas), esc(f.infoCuenta),
        esc(f.monedaPago), esc(f.estado),
        String(f.montoUsd).replace('.', ','), String(f.montoBs).replace('.', ','),
      ].join(';'));
    }
  }
  return '\uFEFF' + lineas.join('\r\n');
}

export function descargarPendientesBloquesCsv(datos: DatosPendientesBloques): void {
  const csv = construirPendientesBloquesCsv(datos);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `compras-pendientes-por-pagar-${hoyStr()}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
