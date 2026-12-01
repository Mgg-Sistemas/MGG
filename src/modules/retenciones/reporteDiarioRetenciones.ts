/* ============================================================
   Mineral Group Guayana · Retenciones · Reporte del Día para WhatsApp
   Responde para grupo de WhatsApp:
     - ¿Qué se retuvo? (por impuesto: ISLR, IVA, ISAE)
     - ¿Cuánto? (Bs y USD)
     - ¿Cuántas retenciones se hicieron y quién? (general y por tipo)
     - ¿Cuántos reintegros están pendientes? (cuantitativo)
   Incluye además vistas complementarias (Estatus Consolidado y
   Reintegros Pendientes) para navegar dentro del mismo modal.
   ============================================================ */
import { fechaEnCaracas, formatoFechaCorta } from '@/shared/lib/recordatorioJornada';
import type { RetencionPracticada } from '@/modules/libroFiscal/retencionesFiscal.repository';
import type { EmpresaReceptora } from './empresasReceptoras.repository';
import { esEmpresaGt } from './empresaActual';
import { retenidoBs, rangoDePeriodo, type PeriodoReporte } from './reportesRetenciones';

const fmt2 = (n: number) => n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const bsTxt = (n: number) => `Bs ${fmt2(n)}`;
const usdTxt = (n: number) => `$ ${fmt2(n)}`;

export interface ReintegroPendienteResumen {
  empresaId: string;
  montoBs: number;
  montoUsd: number;
}

export interface EmpresaOpcionDiario {
  id: string;
  nombre: string;
  rif: string;
  retencionesHoyCount: number;
}

export interface ResultadoReporteDiarioRet {
  texto: string;
  totalRetencionesHoy: number;
  totalReintegrosPendientes: number;
}

interface ImpuestoStats {
  count: number;
  bs: number;
  usd: number;
}

function tipoLabel(tipo: string): 'ISLR' | 'IVA' | 'ISAE (Municipal)' {
  const t = tipo.toLowerCase();
  if (t === 'iva') return 'IVA';
  if (t === 'municipal' || t === 'isae') return 'ISAE (Municipal)';
  return 'ISLR';
}

function resolverEmpresaIdRet(r: { empresaId?: string | null }, baseId: string, mapaIds: Set<string>): string {
  const raw = r.empresaId?.trim();
  if (!raw || raw === 'empresa-mgg' || raw === 'mgg' || raw === 'mgg-default' || raw === 'mineral-group' || raw === '1') {
    return baseId;
  }
  return mapaIds.has(raw) ? raw : baseId;
}

function montosDeRetencion(r: RetencionPracticada): { bs: number; usd: number } {
  const mon = String(r.moneda || 'USD').toUpperCase();
  const bs = retenidoBs(r) ?? (mon === 'BS' ? Number(r.montoRetenido) || 0 : 0);
  const usd = mon === 'USD'
    ? Number(r.montoRetenido) || 0
    : (r.tasa && r.tasa > 0 ? (Number(r.montoRetenido) || 0) / r.tasa : 0);
  return { bs, usd };
}

/** Normaliza la lista de empresas incluyendo Mineral Group Guayana si no viniera explícita. */
export function normalizarEmpresasRetencion(
  empresas: readonly EmpresaReceptora[],
  retencionesHoy: readonly RetencionPracticada[],
): { empresasLista: EmpresaOpcionDiario[]; gtId: string } {
  const base: EmpresaReceptora[] = [...empresas];
  let principal = base.find((e) => esEmpresaGt(e)) ?? base[0];
  if (!principal) {
    principal = {
      id: 'empresa-mgg',
      clave: 'mgg',
      nombre: 'Mineral Group Guayana, C.A.',
      nombreCorto: 'MGG',
      rif: 'J-50221930-7',
      colorBadge: '#ff8a00',
      activo: true,
      orden: 0,
      esContribuyenteEspecial: true,
    };
    base.unshift(principal);
  }
  const gtId = principal.id;
  const ids = new Set(base.map((e) => e.id));
  const conteos = new Map<string, number>();
  for (const r of retencionesHoy) {
    const eid = resolverEmpresaIdRet(r, gtId, ids);
    conteos.set(eid, (conteos.get(eid) ?? 0) + 1);
  }

  return {
    gtId,
    empresasLista: base.map((e) => ({
      id: e.id,
      nombre: e.nombre,
      rif: e.rif,
      retencionesHoyCount: conteos.get(e.id) ?? 0,
    })),
  };
}

/** Filtra retenciones no anuladas cargadas o actualizadas en la fecha dada (Caracas). */
export function filtrarRetencionesDeJornada(
  retenciones: readonly RetencionPracticada[],
  fechaVe: string,
): RetencionPracticada[] {
  return retenciones.filter((r) => {
    if (r.anulada) return false;
    if (r.direccion !== 'practicada') return false;
    const fAct = r.updatedAt ? fechaEnCaracas(r.updatedAt) : '';
    const fCrea = r.createdAt ? fechaEnCaracas(r.createdAt) : '';
    return fCrea === fechaVe || fAct === fechaVe;
  });
}

function acumularImpuesto(mapa: Map<string, ImpuestoStats>, label: string, bs: number, usd: number) {
  const prev = mapa.get(label) ?? { count: 0, bs: 0, usd: 0 };
  prev.count += 1;
  prev.bs += bs;
  prev.usd += usd;
  mapa.set(label, prev);
}

/** Arma el mensaje diario de WhatsApp para Retenciones (emojis al inicio, sin viñetas •). */
export function armarReporteDiarioRetenciones({
  fechaVe,
  empresas,
  empresasSeleccionadas,
  retenciones,
  reintegrosPendientes,
}: {
  fechaVe: string;
  empresas: readonly EmpresaReceptora[];
  empresasSeleccionadas: ReadonlySet<string>;
  retenciones: readonly RetencionPracticada[];
  reintegrosPendientes: readonly ReintegroPendienteResumen[];
}): ResultadoReporteDiarioRet {
  const deHoy = filtrarRetencionesDeJornada(retenciones, fechaVe);
  const { empresasLista, gtId } = normalizarEmpresasRetencion(empresas, deHoy);
  const idsMapa = new Set(empresasLista.map((e) => e.id));
  const elegidas = empresasLista.filter((e) => empresasSeleccionadas.has(e.id));

  const reintPorEmp = new Map<string, { count: number; bs: number; usd: number }>();
  for (const re of reintegrosPendientes) {
    const eid = resolverEmpresaIdRet({ empresaId: re.empresaId }, gtId, idsMapa);
    const prev = reintPorEmp.get(eid) ?? { count: 0, bs: 0, usd: 0 };
    prev.count += 1;
    prev.bs += re.montoBs;
    prev.usd += re.montoUsd;
    reintPorEmp.set(eid, prev);
  }

  const L: string[] = [];
  L.push('📲 *REPORTE DEL DÍA · RETENCIONES*');
  L.push(`📅 Jornada: *${formatoFechaCorta(fechaVe)}*`);

  if (elegidas.length === 0) {
    L.push('');
    L.push('ℹ️ Selecciona al menos una empresa para generar el reporte.');
    return { texto: L.join('\n'), totalRetencionesHoy: 0, totalReintegrosPendientes: 0 };
  }

  const retsElegidas = deHoy.filter((r) => empresasSeleccionadas.has(resolverEmpresaIdRet(r, gtId, idsMapa)));
  let totalBs = 0;
  let totalUsd = 0;
  const impGlobal = new Map<string, ImpuestoStats>();
  const usuariosGlobal = new Map<string, { total: number; porTipo: Map<string, number> }>();

  for (const r of retsElegidas) {
    const { bs, usd } = montosDeRetencion(r);
    totalBs += bs;
    totalUsd += usd;
    const tLabel = tipoLabel(r.tipo);
    acumularImpuesto(impGlobal, tLabel, bs, usd);

    const quien = r.actorName?.trim() || 'Sistema';
    const u = usuariosGlobal.get(quien) ?? { total: 0, porTipo: new Map<string, number>() };
    u.total += 1;
    u.porTipo.set(tLabel, (u.porTipo.get(tLabel) ?? 0) + 1);
    usuariosGlobal.set(quien, u);
  }

  let totalReintCount = 0;
  let totalReintBs = 0;
  let totalReintUsd = 0;
  for (const e of elegidas) {
    const re = reintPorEmp.get(e.id);
    if (re) {
      totalReintCount += re.count;
      totalReintBs += re.bs;
      totalReintUsd += re.usd;
    }
  }

  if (elegidas.length === 1) {
    L.push(`🏢 Empresa: *${elegidas[0].nombre.toUpperCase()}*`);
    L.push('');
    if (retsElegidas.length === 0) {
      L.push('ℹ️ Sin retenciones cargadas ni actualizadas hoy');
    } else {
      L.push(`🧾 Retenciones hechas hoy: *${retsElegidas.length}*`);
      for (const [k, st] of impGlobal) {
        L.push(`  🔹 ${k}: *${st.count}* · *${bsTxt(st.bs)}* (${usdTxt(st.usd)})`);
      }
      L.push(`💰 Total retenido hoy: *${bsTxt(totalBs)}* · *${usdTxt(totalUsd)}*`);
    }
    L.push(
      totalReintCount > 0
        ? `🔄 Reintegros pendientes: *${totalReintCount}* (*${bsTxt(totalReintBs)}* · *${usdTxt(totalReintUsd)}*)`
        : '✅ Reintegros pendientes: *0*',
    );

    if (usuariosGlobal.size > 0) {
      L.push('');
      L.push('👥 *Quién retuvo hoy*');
      const ordenados = [...usuariosGlobal.entries()].sort((a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0], 'es'));
      for (const [nombre, info] of ordenados) {
        const tipos = [...info.porTipo.entries()].map(([t, c]) => `${t}: ${c}`).join(', ');
        L.push(`👤 ${nombre}: *${info.total} ${info.total === 1 ? 'retención' : 'retenciones'}* (${tipos})`);
      }
    }

    return {
      texto: L.join('\n'),
      totalRetencionesHoy: retsElegidas.length,
      totalReintegrosPendientes: totalReintCount,
    };
  }

  L.push('');
  const alcanceLabel = elegidas.length === empresasLista.length && elegidas.length > 2
    ? `Todas · ${elegidas.length} empresas`
    : `${elegidas.length} empresas seleccionadas`;
  L.push(`📊 *Resumen general (${alcanceLabel})*`);
  if (retsElegidas.length === 0) {
    L.push('ℹ️ Sin retenciones cargadas ni actualizadas hoy');
  } else {
    L.push(`🧾 Retenciones hechas hoy: *${retsElegidas.length}*`);
    for (const [k, st] of impGlobal) {
      L.push(`  🔹 ${k}: *${st.count}* · *${bsTxt(st.bs)}* (${usdTxt(st.usd)})`);
    }
    L.push(`💰 Total retenido hoy: *${bsTxt(totalBs)}* · *${usdTxt(totalUsd)}*`);
  }
  L.push(
    totalReintCount > 0
      ? `🔄 Reintegros pendientes totales: *${totalReintCount}* (*${bsTxt(totalReintBs)}* · *${usdTxt(totalReintUsd)}*)`
      : '✅ Reintegros pendientes totales: *0*',
  );

  if (usuariosGlobal.size > 0) {
    L.push('');
    L.push('👥 *Quién retuvo hoy*');
    const ordenados = [...usuariosGlobal.entries()].sort((a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0], 'es'));
    for (const [nombre, info] of ordenados) {
      const tipos = [...info.porTipo.entries()].map(([t, c]) => `${t}: ${c}`).join(', ');
      L.push(`👤 ${nombre}: *${info.total} ${info.total === 1 ? 'retención' : 'retenciones'}* (${tipos})`);
    }
  }

  let empresasEnCero = 0;
  for (const emp of elegidas) {
    const retsEmp = retsElegidas.filter((r) => resolverEmpresaIdRet(r, gtId, idsMapa) === emp.id);
    const reEmp = reintPorEmp.get(emp.id) ?? { count: 0, bs: 0, usd: 0 };
    if (retsEmp.length === 0 && reEmp.count === 0) {
      empresasEnCero += 1;
      continue;
    }

    L.push('');
    L.push(`🏢 *${emp.nombre.toUpperCase()}*`);
    if (retsEmp.length === 0) {
      L.push('ℹ️ Sin retenciones cargadas hoy');
    } else {
      let eBs = 0;
      let eUsd = 0;
      const eImp = new Map<string, ImpuestoStats>();
      const eUsers = new Map<string, number>();
      for (const r of retsEmp) {
        const { bs, usd } = montosDeRetencion(r);
        eBs += bs;
        eUsd += usd;
        acumularImpuesto(eImp, tipoLabel(r.tipo), bs, usd);
        const q = r.actorName?.trim() || 'Sistema';
        eUsers.set(q, (eUsers.get(q) ?? 0) + 1);
      }
      L.push(`✅ Hoy: *${retsEmp.length} ${retsEmp.length === 1 ? 'retención' : 'retenciones'}* · *${bsTxt(eBs)}* (${usdTxt(eUsd)})`);
      const detalleImp = [...eImp.entries()].map(([t, s]) => `${t} (${s.count}): *${bsTxt(s.bs)}*`).join(' | ');
      if (detalleImp) L.push(`  🔹 ${detalleImp}`);
      const detalleUsers = [...eUsers.entries()].map(([u, c]) => `${u} (${c})`).join(', ');
      if (detalleUsers) L.push(`👤 Quién cargó: ${detalleUsers}`);
    }
    L.push(
      reEmp.count > 0
        ? `🔄 Reintegros pendientes: *${reEmp.count}* (*${bsTxt(reEmp.bs)}*)`
        : '✅ Reintegros pendientes: *0*',
    );
  }

  if (empresasEnCero > 0 && elegidas.length > empresasEnCero) {
    L.push('');
    L.push(`ℹ️ Sin movimiento hoy ni reintegros pendientes: *${empresasEnCero} ${empresasEnCero === 1 ? 'empresa' : 'empresas'}*`);
  }

  return {
    texto: L.join('\n'),
    totalRetencionesHoy: retsElegidas.length,
    totalReintegrosPendientes: totalReintCount,
  };
}

/** Versión WhatsApp del Estatus Consolidado del mes actual (para navegar dentro del modal). */
export function armarEstatusConsolidadoWhatsappRetenciones({
  fechaVe,
  empresas,
  empresasSeleccionadas,
  retenciones,
  reintegrosPendientes,
  periodo = 'mes_actual',
}: {
  fechaVe: string;
  empresas: readonly EmpresaReceptora[];
  empresasSeleccionadas: ReadonlySet<string>;
  retenciones: readonly RetencionPracticada[];
  reintegrosPendientes: readonly ReintegroPendienteResumen[];
  periodo?: PeriodoReporte;
}): string {
  const rango = rangoDePeriodo(periodo, fechaEnCaracas(new Date()));
  const { empresasLista, gtId } = normalizarEmpresasRetencion(empresas, []);
  const idsMapa = new Set(empresasLista.map((e) => e.id));
  const elegidas = empresasLista.filter((e) => empresasSeleccionadas.has(e.id));

  const enPeriodo = retenciones.filter((r) => {
    if (r.anulada || r.direccion !== 'practicada') return false;
    if (!rango) return true;
    const f = r.facturaFecha || r.fecha || '';
    return f >= rango.desde && f <= rango.hasta;
  });

  const L: string[] = [];
  L.push('📊 *ESTATUS CONSOLIDADO · RETENCIONES (MES EN CURSO)*');
  L.push(`📅 Corte: *${formatoFechaCorta(fechaVe)}*${rango ? ` (del ${formatoFechaCorta(rango.desde)} al ${formatoFechaCorta(rango.hasta)})` : ''}`);

  if (elegidas.length === 0) {
    L.push('');
    L.push('ℹ️ Selecciona al menos una empresa.');
    return L.join('\n');
  }

  for (const emp of elegidas) {
    const lista = enPeriodo.filter((r) => resolverEmpresaIdRet(r, gtId, idsMapa) === emp.id);
    const reCount = reintegrosPendientes.filter((re) => resolverEmpresaIdRet({ empresaId: re.empresaId }, gtId, idsMapa) === emp.id);
    const reBs = reCount.reduce((a, x) => a + x.montoBs, 0);

    let bs = 0;
    let declaradas = 0;
    const porImp = new Map<string, number>();
    for (const r of lista) {
      const m = montosDeRetencion(r);
      bs += m.bs;
      if (r.estado === 'declarada') declaradas += 1;
      const t = tipoLabel(r.tipo);
      porImp.set(t, (porImp.get(t) ?? 0) + 1);
    }

    L.push('');
    L.push(`🏢 *${emp.nombre.toUpperCase()}*`);
    if (lista.length === 0) {
      L.push('ℹ️ Sin retenciones registradas en el mes');
    } else {
      const desglose = [...porImp.entries()].map(([k, v]) => `${k}: ${v}`).join(' · ');
      L.push(`🧾 Total mes: *${lista.length}* (${desglose}) · *${bsTxt(bs)}*`);
      L.push(`📌 Estatus: *${declaradas}* declaradas | *${lista.length - declaradas}* por declarar`);
    }
    if (reCount.length > 0) {
      L.push(`🔄 Reintegros pendientes: *${reCount.length}* (*${bsTxt(reBs)}*)`);
    }
  }

  return L.join('\n');
}

/** Versión WhatsApp dedicada a Reintegros Pendientes (cuantitativa por empresa). */
export function armarReintegrosPendientesWhatsapp({
  fechaVe,
  empresas,
  empresasSeleccionadas,
  reintegrosPendientes,
}: {
  fechaVe: string;
  empresas: readonly EmpresaReceptora[];
  empresasSeleccionadas: ReadonlySet<string>;
  reintegrosPendientes: readonly ReintegroPendienteResumen[];
}): string {
  const { empresasLista, gtId } = normalizarEmpresasRetencion(empresas, []);
  const idsMapa = new Set(empresasLista.map((e) => e.id));
  const elegidas = empresasLista.filter((e) => empresasSeleccionadas.has(e.id));

  const filtrados = reintegrosPendientes.filter((re) =>
    empresasSeleccionadas.has(resolverEmpresaIdRet({ empresaId: re.empresaId }, gtId, idsMapa)),
  );
  const totBs = filtrados.reduce((a, x) => a + x.montoBs, 0);
  const totUsd = filtrados.reduce((a, x) => a + x.montoUsd, 0);

  const L: string[] = [];
  L.push('🔄 *REPORTE DE REINTEGROS PENDIENTES*');
  L.push(`📅 Corte: *${formatoFechaCorta(fechaVe)}*`);
  L.push('');
  L.push(`📊 Total pendiente general: *${filtrados.length}* reintegro(s)`);
  L.push(`💰 Monto total por cobrar: *${bsTxt(totBs)}* · *${usdTxt(totUsd)}*`);

  for (const emp of elegidas) {
    const deEmp = filtrados.filter((re) => resolverEmpresaIdRet({ empresaId: re.empresaId }, gtId, idsMapa) === emp.id);
    if (deEmp.length === 0) continue;
    const eBs = deEmp.reduce((a, x) => a + x.montoBs, 0);
    const eUsd = deEmp.reduce((a, x) => a + x.montoUsd, 0);
    L.push('');
    L.push(`🏢 *${emp.nombre.toUpperCase()}*`);
    L.push(`🔄 Pendientes: *${deEmp.length}* · *${bsTxt(eBs)}* (${usdTxt(eUsd)})`);
  }

  if (filtrados.length === 0) {
    L.push('');
    L.push('✅ No hay reintegros pendientes en las empresas seleccionadas.');
  }

  return L.join('\n');
}
