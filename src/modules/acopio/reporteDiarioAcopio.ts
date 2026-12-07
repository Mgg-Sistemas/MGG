/* ============================================================
   Mineral Group Guayana · Centros de Costo (Acopio) · Reporte del Día (WhatsApp)
   Consolida actividad diaria (Caracas -04:00) contemplando múltiples
   centros de acopio (La Esperanza, Global Mineral TIN, Peramanal,
   La Esmeralda Alí, Los Pijiguaos) y el Reporte Preliminar de Centros.
   ============================================================ */
import { fechaEnCaracas, formatoFechaCorta } from '@/shared/lib/recordatorioJornada';
import type { AliadoMovimiento, CajaMovimiento, RecepcionAcopio } from '@/shared/lib/types';
import { resolverActorVisible } from '@/modules/administracion/admin.repository';
import { grupoLabel } from './caja.repository';
import type { SectorResumen, TotalesResumen } from './resumenSemanal.repository';

const fmt2 = (n: number) => n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmt0 = (n: number) => Math.round(n).toLocaleString('es-VE', { maximumFractionDigits: 0 });
const kg = (n: number) => `${fmt2(n)} kg`;
const usd = (n: number) => `$ ${fmt2(n)}`;
const numV = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export interface CentroAcopioDef {
  id: string;
  label: string;
}

export const CENTROS_ACOPIO_MGG: readonly CentroAcopioDef[] = [
  { id: 'LA ESPERANZA', label: 'La Esperanza' },
  { id: 'GLOBAL MINERAL TIN', label: 'Global Mineral TIN' },
  { id: 'PERAMANAL ENDER MEJIAS', label: 'Peramanal (Ender)' },
  { id: 'LA ESMERALDA ALI', label: 'La Esmeralda (Alí)' },
  { id: 'LOS PIJIGUAOS', label: 'Los Pijiguaos' },
];

export interface SaldosCentroAcopio {
  saldoUsd: number;
  saldoKg: number;
  tasa: number;
  kgRecibidos?: number;
}

export interface DatosCentroAcopioDiario {
  centro: string;
  label?: string;
  movimientosCaja: readonly CajaMovimiento[];
  recepciones: readonly RecepcionAcopio[];
  movimientosAliados?: readonly AliadoMovimiento[];
  nombresAliados?: ReadonlyMap<string, string>;
  saldosActuales: SaldosCentroAcopio;
}

export interface OpcionesReporteDiarioAcopioMgg {
  fechaVe: string;
  centros: readonly DatosCentroAcopioDiario[];
  centrosSeleccionados: ReadonlySet<string>;
  resolverActor?: (raw?: string | null) => string;
}

export interface ResumenActividadCentro {
  centro: string;
  movimientosHoy: number;
  recepcionesHoy: number;
  aliadosHoy: number;
  totalActividad: number;
}

export interface ResultadoReporteDiarioAcopioMgg {
  texto: string;
  movimientosHoy: number;
  recepcionesHoy: number;
  aliadosHoy: number;
  hayActividadHoy: boolean;
}

function actorVisible(actorName?: string | null, createdBy?: string | null, resolver?: (raw?: string | null) => string): string {
  const n = actorName?.trim();
  if (n && n.toLowerCase() !== 'sistema') return n;
  const c = createdBy?.trim();
  if (c && c.toLowerCase() !== 'sistema') {
    if (resolver) {
      const r = resolver(c);
      if (r && r.trim() && r.trim() !== '—') return r.trim();
    }
    return resolverActorVisible(c).nombre;
  }
  return 'Sistema';
}

export function esDeFechaCaracas(fechaVe: string, ...timestamps: (string | null | undefined)[]): boolean {
  return timestamps.some((ts) => (ts ? fechaEnCaracas(ts) === fechaVe : false));
}

function categoriaDeMov(m: CajaMovimiento): string {
  const g = m.clasif_grupo ? grupoLabel(m.clasif_grupo) : '';
  const v = m.clasif_valor?.trim() || m.costo_clasificacion?.trim() || '';
  if (g && g !== '—' && v) return `${g} › ${v}`;
  if (g && g !== '—') return g;
  if (v) return v;
  return 'Sin categoría';
}

function montoPrincipalMov(m: CajaMovimiento): number {
  return (
    numV(m.usd_entregado)
    + numV(m.facturados)
    + numV(m.gastos)
    + numV(m.nominas)
    + numV(m.traslado)
    + numV(m.compra_material)
  );
}

/** Calcula actividad del día por centro para premarcar checkboxes. */
export function actividadPorCentroAcopio(
  fechaVe: string,
  centros: readonly DatosCentroAcopioDiario[],
): ResumenActividadCentro[] {
  return centros.map((c) => {
    const movs = c.movimientosCaja.filter((m) => esDeFechaCaracas(fechaVe, m.created_at, m.updated_at)).length;
    const recs = c.recepciones.filter((r) => esDeFechaCaracas(fechaVe, r.created_at, r.updated_at, r.cerrada_en, r.anulada_en)).length;
    const alis = (c.movimientosAliados ?? []).filter((a) => a.fecha === fechaVe || esDeFechaCaracas(fechaVe, a.created_at, a.updated_at)).length;
    return {
      centro: c.centro,
      movimientosHoy: movs,
      recepcionesHoy: recs,
      aliadosHoy: alis,
      totalActividad: movs + recs + alis,
    };
  });
}

function nombreCentroLegible(centro: string, customLabel?: string): string {
  if (customLabel?.trim()) return customLabel.trim();
  const found = CENTROS_ACOPIO_MGG.find((c) => c.id.toUpperCase() === centro.trim().toUpperCase());
  return found ? found.label : centro;
}

/** Genera el mensaje diario de WhatsApp para Centros de Costo (1 o múltiples centros). */
export function armarReporteDiarioAcopioMgg(o: OpcionesReporteDiarioAcopioMgg): ResultadoReporteDiarioAcopioMgg {
  const elegidos = o.centros.filter((c) => o.centrosSeleccionados.has(c.centro));

  const L: string[] = [];
  function agregarDetalleAliados(filas: AliadoMovimiento[], nombres?: ReadonlyMap<string, string>) {
    if (!nombres?.size) return;
    const grupos = new Map<string, AliadoMovimiento[]>();
    for (const fila of filas) {
      const grupo = grupos.get(fila.aliado_id) ?? [];
      grupo.push(fila);
      grupos.set(fila.aliado_id, grupo);
    }
    for (const [id, grupo] of grupos) {
      L.push('', `🔹 *${nombres.get(id) ?? 'Aliado'}* · ${grupo.length} ${grupo.length === 1 ? 'movimiento' : 'movimientos'}`);
      for (const m of grupo) {
        const entregado = numV(m.usd_entregado);
        const cerrados = numV(m.kg_cerrados);
        const recibidos = numV(m.kg_recibidos);
        const gastos = numV(m.gastos);
        L.push('', `▪ ${m.descripcion?.trim() || 'Movimiento'}`);
        if (entregado !== 0) L.push(`  💵 Entregado *${usd(entregado)}*`);
        if (cerrados !== 0) L.push(`  ⚖ Cerrados *${kg(cerrados)}*`);
        if (recibidos !== 0) L.push(`  📦 Recibidos por MGG *${kg(recibidos)}*`);
        if (gastos !== 0) L.push(`  💸 Gastos *${usd(gastos)}*`);
      }
    }
  }
  L.push('📲 *REPORTE DEL DÍA · CENTROS DE COSTO (ACOPIO)*');
  L.push(`📅 Jornada: *${formatoFechaCorta(o.fechaVe)}*`);

  if (elegidos.length === 0) {
    L.push('');
    L.push('ℹ️ Selecciona al menos un centro de costo para generar el reporte.');
    return { texto: L.join('\n'), movimientosHoy: 0, recepcionesHoy: 0, aliadosHoy: 0, hayActividadHoy: false };
  }

  let totalMovsHoy = 0;
  let totalRecsHoy = 0;
  let totalAlisHoy = 0;

  let globEntradas = 0;
  let globFacturados = 0;
  let globGastos = 0;
  let globNominas = 0;
  let globTraslado = 0;
  let globCompraMat = 0;
  let globCompraKg = 0;
  let globKgCerrados = 0;
  let globKgRecibidos = 0;

  const usersGlobal = new Map<string, number>();

  interface CentroCalculado {
    centro: string;
    label: string;
    movsHoy: CajaMovimiento[];
    recsHoy: RecepcionAcopio[];
    alisHoy: AliadoMovimiento[];
    nombresAliados?: ReadonlyMap<string, string>;
    saldos: SaldosCentroAcopio;
    entradas: number;
    facturados: number;
    gastos: number;
    nominas: number;
    traslado: number;
    compraMat: number;
    compraKg: number;
    kgCerrados: number;
    kgRecibidos: number;
    porCat: Map<string, { count: number; usd: number; kg: number }>;
    porUser: Map<string, number>;
    hayActividad: boolean;
  }

  const calculados: CentroCalculado[] = elegidos.map((c) => {
    const movsHoy = c.movimientosCaja.filter((m) => esDeFechaCaracas(o.fechaVe, m.created_at, m.updated_at));
    const recsHoy = c.recepciones.filter((r) => esDeFechaCaracas(o.fechaVe, r.created_at, r.updated_at, r.cerrada_en, r.anulada_en));
    const alisHoy = (c.movimientosAliados ?? []).filter((a) => a.fecha === o.fechaVe || esDeFechaCaracas(o.fechaVe, a.created_at, a.updated_at));

    let entradas = 0;
    let facturados = 0;
    let gastos = 0;
    let nominas = 0;
    let traslado = 0;
    let compraMat = 0;
    let compraKg = 0;
    let kgCerrados = 0;
    let kgRecibidos = 0;

    const porCat = new Map<string, { count: number; usd: number; kg: number }>();
    const porUser = new Map<string, number>();

    for (const m of movsHoy) {
      entradas += numV(m.usd_entregado);
      facturados += numV(m.facturados);
      gastos += numV(m.gastos);
      nominas += numV(m.nominas);
      traslado += numV(m.traslado);
      compraMat += numV(m.compra_material);
      compraKg += numV(m.compra_material_kg);
      kgCerrados += numV(m.kg_cerrados);
      kgRecibidos += numV(m.kg_recibidos);

      const cat = categoriaDeMov(m);
      const prevCat = porCat.get(cat) ?? { count: 0, usd: 0, kg: 0 };
      prevCat.count += 1;
      prevCat.usd += montoPrincipalMov(m);
      prevCat.kg += numV(m.kg_cerrados) + numV(m.compra_material_kg) + numV(m.kg_recibidos);
      porCat.set(cat, prevCat);

      const q = actorVisible(m.actor_name, m.created_by, o.resolverActor);
      porUser.set(q, (porUser.get(q) ?? 0) + 1);
      usersGlobal.set(q, (usersGlobal.get(q) ?? 0) + 1);
    }

    for (const r of recsHoy) {
      const q = actorVisible(r.actor_name, r.cerrada_por || r.created_by, o.resolverActor);
      porUser.set(q, (porUser.get(q) ?? 0) + 1);
      usersGlobal.set(q, (usersGlobal.get(q) ?? 0) + 1);
    }

    for (const a of alisHoy) {
      const q = actorVisible(a.actor_name, a.created_by, o.resolverActor);
      porUser.set(q, (porUser.get(q) ?? 0) + 1);
      usersGlobal.set(q, (usersGlobal.get(q) ?? 0) + 1);
    }

    totalMovsHoy += movsHoy.length;
    totalRecsHoy += recsHoy.length;
    totalAlisHoy += alisHoy.length;

    globEntradas += entradas;
    globFacturados += facturados;
    globGastos += gastos;
    globNominas += nominas;
    globTraslado += traslado;
    globCompraMat += compraMat;
    globCompraKg += compraKg;
    globKgCerrados += kgCerrados;
    globKgRecibidos += kgRecibidos;

    return {
      centro: c.centro,
      label: nombreCentroLegible(c.centro, c.label),
      movsHoy,
      recsHoy,
      alisHoy,
      nombresAliados: c.nombresAliados,
      saldos: c.saldosActuales,
      entradas,
      facturados,
      gastos,
      nominas,
      traslado,
      compraMat,
      compraKg,
      kgCerrados,
      kgRecibidos,
      porCat,
      porUser,
      hayActividad: movsHoy.length > 0 || recsHoy.length > 0 || alisHoy.length > 0,
    };
  });

  const hayActividad = totalMovsHoy > 0 || totalRecsHoy > 0 || totalAlisHoy > 0;

  // Caso 1: un solo centro seleccionado (formato directo sin duplicar resumen)
  if (calculados.length === 1) {
    const c = calculados[0];
    L.push(`🏭 Centro: *${c.label.toUpperCase()}*`);

    if (!c.hayActividad) {
      L.push('');
      L.push('ℹ️ Sin cargas ni actualizaciones registradas hoy');
    } else {
      if (c.movsHoy.length > 0) {
        L.push('');
        L.push(`💰 *Movimientos de Caja cargados hoy (${c.movsHoy.length})*`);
        if (c.entradas !== 0) L.push(`💵 Entradas (USD entregados): *${usd(c.entradas)}*`);
        if (c.facturados !== 0) L.push(`🧾 Facturado: *${usd(c.facturados)}*`);
        if (c.kgCerrados !== 0) L.push(`⚖ Cerrados: *${kg(c.kgCerrados)}*`);
        if (c.compraMat !== 0) L.push(`🪨 Compra de material: *${usd(c.compraMat)}*`);
        if (c.compraKg !== 0) L.push(`🪨 Material comprado: *${kg(c.compraKg)}*`);
        if (c.kgRecibidos !== 0) L.push(`📦 Recibidos por MGG: *${kg(c.kgRecibidos)}*`);
        if (c.gastos !== 0) L.push(`💸 Gastos de caja: *${usd(c.gastos)}*`);
        if (c.nominas !== 0) L.push(`👷 Nómina: *${usd(c.nominas)}*`);
        if (c.traslado !== 0) L.push(`🚚 Traspaso: *${usd(c.traslado)}*`);
        L.push('', '📂 *Por categoría*');
        const catsOrd = [...c.porCat.entries()].sort((a, b) => b[1].usd - a[1].usd || b[1].count - a[1].count);
        for (const [cat, info] of catsOrd) {
          const kgTxt = info.kg !== 0 ? ` · ${kg(info.kg)}` : '';
          L.push(`  🔹 ${cat}: *${usd(info.usd)}*${kgTxt} (${info.count})`);
        }
        L.push('', '📋 *Detalle de los movimientos*');
        for (const m of c.movsHoy) {
          const valores: ReadonlyArray<readonly [string, number, (n: number) => string]> = [
            ['💵 Entregado', numV(m.usd_entregado), usd],
            ['⚖ Cerrados', numV(m.kg_cerrados), kg],
            ['🪨 Compra de material', numV(m.compra_material), usd],
            ['🪨 Material comprado', numV(m.compra_material_kg), kg],
            ['📦 Recibidos por MGG', numV(m.kg_recibidos), kg],
            ['🧾 Facturado', numV(m.facturados), usd],
            ['💸 Gastos', numV(m.gastos), usd],
            ['👷 Nómina', numV(m.nominas), usd],
            ['🚚 Traspaso', numV(m.traslado), usd],
          ];
          L.push('', `▪ ${m.descripcion?.trim() || 'Movimiento de caja'}`);
          for (const [etiqueta, valor, formato] of valores) {
            if (valor !== 0) L.push(`  ${etiqueta} *${formato(valor)}*`);
          }
        }
      }

      if (c.recsHoy.length > 0) {
        L.push('');
        L.push(`🪨 *Recepciones de Mineral hoy (${c.recsHoy.length})*`);
        for (const r of c.recsHoy) {
          const icon = r.estado === 'cerrada' ? '✅' : r.estado === 'anulada' ? '❌' : '🟡';
          const estTxt = r.estado === 'cerrada' ? 'Cerrada' : r.estado === 'anulada' ? 'Anulada' : 'Abierta';
          const kgRec = numV(r.mov_cantidad) > 0
            ? numV(r.mov_cantidad)
            : (r.lotes ?? []).reduce((a, l) => a + numV(l.peso_recepcionado_kg || l.peso_neto_kg), 0);
          const quien = actorVisible(r.actor_name, r.cerrada_por || r.created_by, o.resolverActor);
          L.push('', `${icon} *${r.numero}* (${estTxt})${kgRec > 0 ? `: *${kg(kgRec)}*` : ''}`);
          L.push(`  👤 Cargó/Cerró *${quien}*`);
        }
      }

      if (c.alisHoy.length > 0) {
        const aliKgC = c.alisHoy.reduce((a, x) => a + numV(x.kg_cerrados), 0);
        const aliKgR = c.alisHoy.reduce((a, x) => a + numV(x.kg_recibidos), 0);
        const aliUsd = c.alisHoy.reduce((a, x) => a + numV(x.usd_entregado), 0);
        L.push('');
        L.push(`🤝 *Movimientos de aliados · ${c.alisHoy.length}*`);
        if (aliUsd !== 0) L.push(`💵 Total entregado *${usd(aliUsd)}*`);
        if (aliKgC !== 0) L.push(`⚖ Total cerrado *${kg(aliKgC)}*`);
        if (aliKgR !== 0) L.push(`📦 Total recibido por MGG *${kg(aliKgR)}*`);
        agregarDetalleAliados(c.alisHoy, c.nombresAliados);
      }

      if (c.porUser.size > 0) {
        const usersTxt = [...c.porUser.entries()].sort((a, b) => b[1] - a[1]).map(([u, cnt]) => `${u} (${cnt})`).join(', ');
        L.push('', `👥 Quién cargó *${usersTxt}*`);
      }
    }

    L.push('');
    L.push('📌 *Saldos actuales*');
    L.push(`💼 Saldo de caja: *${usd(c.saldos.saldoUsd)}*`);
    L.push(`⚖ Saldo de casiterita: *${kg(c.saldos.saldoKg)}*`);
    if (c.saldos.kgRecibidos != null) L.push(`📦 Recibido por MGG: *${kg(c.saldos.kgRecibidos)}*`);
    L.push(`📈 Tasa actual: *${usd(c.saldos.tasa)}/kg*`);

    return {
      texto: L.join('\n'),
      movimientosHoy: totalMovsHoy,
      recepcionesHoy: totalRecsHoy,
      aliadosHoy: totalAlisHoy,
      hayActividadHoy: hayActividad,
    };
  }

  // Caso 2: múltiples centros seleccionados (consolidado + detalle limpio solo de los activos)
  const alcanceLabel = calculados.length === o.centros.length
    ? `Todos · ${calculados.length} centros`
    : `${calculados.length} centros seleccionados`;
  L.push(`🏭 Alcance: *${alcanceLabel}*`);

  if (!hayActividad) {
    L.push('');
    L.push('ℹ️ Sin cargas ni actualizaciones registradas hoy en los centros seleccionados');
  } else {
    L.push('');
    L.push('📊 *Resumen consolidado del día*');
    if (totalMovsHoy > 0) L.push(`💰 Movimientos de Caja: *${totalMovsHoy}*`);
    if (globEntradas > 0) L.push(`💵 Entradas (USD entregados): *${usd(globEntradas)}*`);
    if (globFacturados > 0 || globKgCerrados > 0) {
      L.push(`🧾 Facturado: *${usd(globFacturados)}*${globKgCerrados > 0 ? ` (${fmt0(globKgCerrados)} Kg cerrados)` : ''}`);
    }
    if (globCompraMat > 0 || globCompraKg > 0) {
      L.push(`🪨 Compra de material: *${usd(globCompraMat)}*${globCompraKg > 0 ? ` (${fmt0(globCompraKg)} Kg)` : ''}`);
    }
    if (globKgRecibidos > 0) L.push(`📦 Kg recibidos por MGG: *${fmt0(globKgRecibidos)} Kg*`);
    if (globGastos > 0 || globNominas > 0 || globTraslado > 0) {
      L.push(`💸 Gastos Caja: *${usd(globGastos)}* | 👷 Nómina: *${usd(globNominas)}* | 🚚 Traspaso: *${usd(globTraslado)}*`);
    }
    if (totalRecsHoy > 0) L.push(`🪨 Recepciones de mineral hoy: *${totalRecsHoy}*`);
    if (totalAlisHoy > 0) L.push(`🤝 Movimientos en Aliados / Oro: *${totalAlisHoy}*`);

    if (usersGlobal.size > 0) {
      const usersOrd = [...usersGlobal.entries()].sort((a, b) => b[1] - a[1]).map(([u, cnt]) => `${u} (${cnt})`).join(', ');
      L.push(`👥 Quién cargó hoy: ${usersOrd}`);
    }

    let centrosSinActividad = 0;
    for (const c of calculados) {
      if (!c.hayActividad) {
        centrosSinActividad += 1;
        continue;
      }
      L.push('');
      L.push(`🏭 *${c.label.toUpperCase()}*`);
      if (c.movsHoy.length > 0) {
        const partes: string[] = [];
        if (c.entradas > 0) partes.push(`Entradas *${usd(c.entradas)}*`);
        if (c.facturados > 0) partes.push(`Fact. *${usd(c.facturados)}*`);
        if (c.compraMat > 0) partes.push(`Compra mat. *${usd(c.compraMat)}*`);
        if (c.gastos + c.nominas > 0) partes.push(`Gastos/Nóm. *${usd(c.gastos + c.nominas)}*`);
        if (c.traslado > 0) partes.push(`Traspaso *${usd(c.traslado)}*`);
        L.push(`  🔹 Caja (${c.movsHoy.length}): ${partes.join(' · ') || 'Movimientos registrados'}`);
        const topCats = [...c.porCat.entries()]
          .sort((a, b) => b[1].usd - a[1].usd)
          .slice(0, 3)
          .map(([cat, info]) => `${cat} (${info.count}): *${usd(info.usd)}*`)
          .join(' | ');
        if (topCats) L.push(`  📂 ${topCats}`);
      }
      if (c.recsHoy.length > 0) {
        const kgRecs = c.recsHoy.reduce((acc, r) => acc + (numV(r.mov_cantidad) || (r.lotes ?? []).reduce((s, l) => s + numV(l.peso_recepcionado_kg || l.peso_neto_kg), 0)), 0);
        L.push(`  🪨 Recepciones (${c.recsHoy.length})${kgRecs > 0 ? `: *${fmt0(kgRecs)} Kg*` : ''}`);
      }
      if (c.alisHoy.length > 0) {
        L.push('', `🤝 *Movimientos de aliados · ${c.alisHoy.length}*`);
        agregarDetalleAliados(c.alisHoy, c.nombresAliados);
      }
      if (c.porUser.size > 0) {
        const uTxt = [...c.porUser.entries()].sort((a, b) => b[1] - a[1]).map(([u, cnt]) => `${u} (${cnt})`).join(', ');
        L.push('', `👤 Cargó *${uTxt}*`);
      }
    }

    if (centrosSinActividad > 0) {
      L.push('');
      L.push(`ℹ️ Sin cargas registradas hoy: *${centrosSinActividad} ${centrosSinActividad === 1 ? 'centro' : 'centros'}*`);
    }
  }

  L.push('');
  L.push('📌 *Saldos vigentes por centro*');
  for (const c of calculados) {
    L.push('', `🔹 *${c.label}*`);
    L.push(`💼 Saldo de caja: *${usd(c.saldos.saldoUsd)}*`);
    L.push(`⚖ Saldo de casiterita: *${kg(c.saldos.saldoKg)}*`);
    if (c.saldos.kgRecibidos != null) L.push(`📦 Recibido por MGG: *${kg(c.saldos.kgRecibidos)}*`);
    L.push(`📈 Tasa actual: *${usd(c.saldos.tasa)}/kg*`);
  }

  return {
    texto: L.join('\n'),
    movimientosHoy: totalMovsHoy,
    recepcionesHoy: totalRecsHoy,
    aliadosHoy: totalAlisHoy,
    hayActividadHoy: hayActividad,
  };
}

/** Versión WhatsApp del Reporte Preliminar de Centros de Acopios (para navegar dentro del modal). */
export function armarResumenPreliminarWhatsapp({
  titulo,
  fecha,
  sectores,
  totales,
}: {
  titulo: string;
  fecha: string;
  sectores: readonly SectorResumen[];
  totales: TotalesResumen;
}): string {
  const L: string[] = [];
  L.push(`📅 *${(titulo || 'REPORTE PRELIMINAR DE CENTROS DE ACOPIOS').toUpperCase()}*`);
  L.push(`🗓️ Fecha de corte: *${formatoFechaCorta(fecha)}*`);
  L.push('');
  L.push('📊 *Totales generales*');
  L.push(`⚖️ Kg disponibles acopiados: *${fmt0(totales.kg_disponible)} Kg*`);
  L.push(`📦 Kg por cobrar: *${fmt0(totales.kg_cobrar)} Kg*`);
  L.push(`🏢 Acopiado por MGG: *${fmt0(totales.kg_acopiado_mgg)} Kg*`);
  if (totales.kg_resguardos_gt > 0) L.push(`🛡️ Resguardos GT: *${fmt0(totales.kg_resguardos_gt)} Kg*`);
  L.push(`💵 Saldo en caja ($ USD): *${usd(totales.saldo_usd)}*`);

  for (const s of sectores) {
    const disp = s.centros.reduce((a, c) => a + numV(c.kg_disponible), 0);
    const cob = s.centros.reduce((a, c) => a + numV(c.kg_cobrar), 0);
    L.push('');
    L.push(`🔹 *${s.nombre}* (${s.centros.length} centros)`);
    L.push(`  ⚖️ Disp.: *${fmt0(disp)} Kg* | Por cobrar: *${fmt0(cob)} Kg* | Caja: *${usd(numV(s.saldo_usd))}* | Prom.: *${usd(numV(s.precio_prom))}/Kg*`);
  }

  return L.join('\n');
}
