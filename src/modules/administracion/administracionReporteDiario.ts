/* ============================================================
   Mineral Group Guayana · Administración · Reporte del Día para WhatsApp
   Consolida actividad real de la jornada (Caracas -04:00) para enviar
   a grupo de WhatsApp (emojis al inicio, sin viñetas •):
     1. Movimientos / Gastos cargados hoy (monto + por categoría).
     2. Documentos creados, renovados o actualizados hoy (por usuario).
     3. Gestiones / Honorarios y envíos a Tesorería del día (por usuario).
   ============================================================ */
import { fechaEnCaracas, formatoFechaCorta } from '@/shared/lib/recordatorioJornada';
import type { Moneda } from './administracionCalculo';
import { resolverActorVisible, type DocumentoEmpresa, type Empresa, type EnvioTesoreria, type Gestion, type Movimiento, type OpcionRef, type Profesional } from './admin.repository';

function convertirAUsd(monto: number, moneda: Moneda, tasa: number): number {
  const m = Number(monto) || 0;
  if (moneda === 'Bs') return tasa > 0 ? m / tasa : 0;
  return m;
}

const num0 = (n: number) => Math.round(n).toLocaleString('es-VE', { maximumFractionDigits: 0 });
const monto2 = (n: number) => n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export interface OpcionesReporteDiarioAdmin {
  fechaVe: string;
  empresas: readonly Empresa[];
  empresasSeleccionadas: ReadonlySet<string>;
  movimientos: readonly Movimiento[];
  categorias: readonly OpcionRef[];
  documentos: readonly DocumentoEmpresa[];
  gestiones: readonly Gestion[];
  envios: readonly EnvioTesoreria[];
  profesionales: readonly Profesional[];
  tasaBcv: number;
  resolverActor?: (actorRaw?: string | null) => string;
}

export interface ResumenActividadEmpresaAdmin {
  clave: string;
  movimientosHoy: number;
  docsActualizadosHoy: number;
  gestionesEnviosHoy: number;
  totalActividad: number;
}

export interface ResultadoReporteDiarioAdmin {
  texto: string;
  totalMovimientosHoy: number;
  totalDocsHoy: number;
  totalGestionesEnviosHoy: number;
  hayActividadHoy: boolean;
}

const ACCION_LABEL: Record<string, string> = {
  creacion: 'Creación',
  renovacion: 'Renovación',
  cambio_status: 'Estado',
  modificacion: 'Edición',
};

function movEsDeFecha(m: Movimiento, fechaVe: string): boolean {
  if (m.estadoPago === 'anulado') return false;
  if (m.createdAt) return fechaEnCaracas(m.createdAt) === fechaVe;
  return (m.fecha ?? '').slice(0, 10) === fechaVe;
}

function gestionEsDeFecha(g: Gestion, fechaVe: string): boolean {
  if (g.estado === 'anulada') return false;
  const createdAt = (g as { createdAt?: string | null }).createdAt;
  if (createdAt) return fechaEnCaracas(createdAt) === fechaVe;
  return (g.fecha ?? '').slice(0, 10) === fechaVe;
}

function envioEsDeFecha(e: EnvioTesoreria, fechaVe: string): boolean {
  if (e.estado === 'reversado') return false;
  return (e.fechaEnvio ?? '').slice(0, 10) === fechaVe;
}

const CARPETA_LABEL: Record<string, string> = {
  permisologia: 'Permisología',
  tributario: 'Tributario / Fiscal',
  legal: 'Legal / Actas',
  laboral: 'Laboral / Parafiscales',
  contratos: 'Contratos',
  operaciones: 'Operaciones',
  otros: 'Otros',
};

function labelCarpeta(raw?: string | null): string {
  const k = (raw ?? '').trim().toLowerCase();
  if (!k) return 'General';
  if (CARPETA_LABEL[k]) return CARPETA_LABEL[k];
  return k.charAt(0).toUpperCase() + k.slice(1);
}

function truncarTexto(txt: string, max = 42): string {
  const clean = txt.trim().replace(/\s+/g, ' ');
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

interface EventoDocHoy {
  docId: string;
  docNombre: string;
  carpeta: string;
  empresaClave: string;
  accion: string;
  actor: string;
}

function extraerEventosDocDeFecha(docs: readonly DocumentoEmpresa[], fechaVe: string): EventoDocHoy[] {
  const out: EventoDocHoy[] = [];
  for (const d of docs) {
    const carpeta = labelCarpeta(d.carpeta);
    let tuvoEventoHistorial = false;
    for (const h of d.historial ?? []) {
      const f = h.fecha ? fechaEnCaracas(h.fecha) : '';
      if (f === fechaVe) {
        tuvoEventoHistorial = true;
        out.push({
          docId: d.id,
          docNombre: d.nombre,
          carpeta,
          empresaClave: d.empresaClave,
          accion: h.accion || 'modificacion',
          actor: h.actor || 'Sistema',
        });
      }
    }
    if (!tuvoEventoHistorial) {
      const fUpd = d.updatedAt ? fechaEnCaracas(d.updatedAt) : '';
      const fCre = d.createdAt ? fechaEnCaracas(d.createdAt) : '';
      if (fCre === fechaVe) {
        out.push({ docId: d.id, docNombre: d.nombre, carpeta, empresaClave: d.empresaClave, accion: 'creacion', actor: 'Sistema' });
      } else if (fUpd === fechaVe) {
        out.push({ docId: d.id, docNombre: d.nombre, carpeta, empresaClave: d.empresaClave, accion: 'modificacion', actor: 'Sistema' });
      }
    }
  }
  return out;
}

/** Calcula qué empresas tuvieron actividad en la jornada para premarcar checkboxes. */
export function actividadPorEmpresaAdmin({
  fechaVe,
  empresas,
  movimientos,
  documentos,
  gestiones,
  envios,
}: {
  fechaVe: string;
  empresas: readonly Empresa[];
  movimientos: readonly Movimiento[];
  documentos: readonly DocumentoEmpresa[];
  gestiones: readonly Gestion[];
  envios: readonly EnvioTesoreria[];
}): ResumenActividadEmpresaAdmin[] {
  const movsHoy = movimientos.filter((m) => movEsDeFecha(m, fechaVe));
  const eventosDoc = extraerEventosDocDeFecha(documentos, fechaVe);
  const gestHoy = gestiones.filter((g) => gestionEsDeFecha(g, fechaVe));
  const envHoy = envios.filter((e) => envioEsDeFecha(e, fechaVe));

  return empresas.filter((e) => e.activa).map((emp) => {
    const mCount = movsHoy.filter((m) => m.empresaClave === emp.clave).length;
    const dCount = new Set(eventosDoc.filter((ev) => ev.empresaClave === emp.clave).map((ev) => ev.docId)).size;
    const gCount = gestHoy.filter((g) => g.empresaClave === emp.clave).length
      + envHoy.filter((e) => e.empresaClave === emp.clave).length;
    return {
      clave: emp.clave,
      movimientosHoy: mCount,
      docsActualizadosHoy: dCount,
      gestionesEnviosHoy: gCount,
      totalActividad: mCount + dCount + gCount,
    };
  });
}

function nombreActorLimpio(raw: string | null | undefined, resolver?: (a?: string | null) => string): string {
  const r = raw?.trim();
  if (!r || r.toLowerCase() === 'sistema') return 'Sistema';
  if (resolver) {
    const res = resolver(r);
    if (res && res.trim() && res.trim() !== '—') return res.trim();
  }
  return resolverActorVisible(r).nombre;
}

/** Genera el mensaje diario de Administración para grupo de WhatsApp (emojis al inicio, sin •). */
export function armarReporteDiarioAdmin(o: OpcionesReporteDiarioAdmin): ResultadoReporteDiarioAdmin {
  const empActivas = o.empresas.filter((e) => e.activa);
  const elegidas = empActivas.filter((e) => o.empresasSeleccionadas.has(e.clave));
  const clavesSet = new Set(elegidas.map((e) => e.clave));
  const catNombre = new Map(o.categorias.map((c) => [c.id, c.nombre]));
  const empNombreMap = new Map(o.empresas.map((e) => [e.clave, e.nombre]));
  const profNombre = new Map(o.profesionales.map((p) => [p.id, p.nombre]));
  const gestionMap = new Map(o.gestiones.map((g) => [g.id, g]));

  const L: string[] = [];
  L.push('📲 *REPORTE DEL DÍA · ADMINISTRACIÓN*');
  L.push(`📅 Jornada: *${formatoFechaCorta(o.fechaVe)}*`);

  if (elegidas.length === 0) {
    L.push('');
    L.push('ℹ️ Selecciona al menos una empresa para generar el reporte.');
    return { texto: L.join('\n'), totalMovimientosHoy: 0, totalDocsHoy: 0, totalGestionesEnviosHoy: 0, hayActividadHoy: false };
  }

  if (elegidas.length === empActivas.length && elegidas.length > 2) {
    L.push(`🏢 Alcance: *Todas las empresas (${elegidas.length})*`);
  } else if (elegidas.length > 2) {
    L.push(`🏢 Alcance: *${elegidas.length} empresas seleccionadas*`);
  } else {
    L.push(`🏢 Empresas: *${elegidas.map((e) => e.nombre).join(', ')}*`);
  }

  // 1. Movimientos / Gastos cargados hoy
  const movsHoy = o.movimientos.filter((m) => clavesSet.has(m.empresaClave) && movEsDeFecha(m, o.fechaVe));
  // 2. Documentos actualizados hoy
  const eventosDocs = extraerEventosDocDeFecha(o.documentos.filter((d) => clavesSet.has(d.empresaClave)), o.fechaVe);
  const docsUnicos = new Set(eventosDocs.map((e) => e.docId)).size;
  // 3. Gestiones / Honorarios / Envíos a Tesorería hoy
  const gestHoy = o.gestiones.filter((g) => clavesSet.has(g.empresaClave) && gestionEsDeFecha(g, o.fechaVe));
  const envHoy = o.envios.filter((e) => clavesSet.has(e.empresaClave) && envioEsDeFecha(e, o.fechaVe));

  const totalGestEnv = gestHoy.length + envHoy.length;
  const hayActividad = movsHoy.length > 0 || docsUnicos > 0 || totalGestEnv > 0;

  if (!hayActividad) {
    L.push('');
    L.push('ℹ️ Sin cargas ni actualizaciones registradas hoy');
    return {
      texto: L.join('\n'),
      totalMovimientosHoy: 0,
      totalDocsHoy: 0,
      totalGestionesEnviosHoy: 0,
      hayActividadHoy: false,
    };
  }

  // Sección 1: Movimientos / Gastos
  if (movsHoy.length > 0) {
    let totalUsdEquiv = 0;
    let totalBs = 0;
    let totalUsdDirecto = 0;
    const porCat = new Map<string, { count: number; equivUsd: number }>();

    for (const m of movsHoy) {
      const tasa = m.tasaRef && m.tasaRef > 0 ? m.tasaRef : o.tasaBcv;
      const eq = convertirAUsd(m.monto, m.moneda as Moneda, tasa);
      totalUsdEquiv += eq;
      if (m.moneda === 'Bs') totalBs += m.monto;
      else totalUsdDirecto += m.monto;

      const cat = m.categoriaGastoId ? (catNombre.get(m.categoriaGastoId) ?? 'Sin categoría') : 'Sin categoría';
      const prev = porCat.get(cat) ?? { count: 0, equivUsd: 0 };
      prev.count += 1;
      prev.equivUsd += eq;
      porCat.set(cat, prev);
    }

    L.push('');
    L.push(`💸 *Movimientos / Gastos cargados hoy (${movsHoy.length})*`);
    L.push(`💰 Total cargado: *$ ${monto2(totalUsdEquiv)}* (${num0(totalBs)} Bs · $ ${monto2(totalUsdDirecto)})`);
    L.push('📂 Por categoría:');
    const catsOrd = [...porCat.entries()].sort((a, b) => b[1].equivUsd - a[1].equivUsd || a[0].localeCompare(b[0], 'es'));
    for (const [cat, info] of catsOrd) {
      L.push(`  🔹 ${cat} (${info.count}): *$ ${monto2(info.equivUsd)}*`);
    }
  }

  // Sección 2: Documentos actualizados hoy
  if (docsUnicos > 0) {
    let creaciones = 0;
    let renovaciones = 0;
    let cambiosEstado = 0;
    let ediciones = 0;

    interface EmpresaDocResumen {
      count: number;
      carpetas: Map<string, number>;
      nombres: string[];
    }
    const porActorEmp = new Map<string, {
      total: number;
      acciones: Map<string, number>;
      porEmpresa: Map<string, EmpresaDocResumen>;
    }>();

    for (const ev of eventosDocs) {
      if (ev.accion === 'creacion') creaciones += 1;
      else if (ev.accion === 'renovacion') renovaciones += 1;
      else if (ev.accion === 'cambio_status') cambiosEstado += 1;
      else ediciones += 1;

      const actor = nombreActorLimpio(ev.actor, o.resolverActor);
      let st = porActorEmp.get(actor);
      if (!st) {
        st = { total: 0, acciones: new Map(), porEmpresa: new Map() };
        porActorEmp.set(actor, st);
      }
      st.total += 1;
      const accTxt = ACCION_LABEL[ev.accion] ?? 'Actualización';
      st.acciones.set(accTxt, (st.acciones.get(accTxt) ?? 0) + 1);

      const empNombre = empNombreMap.get(ev.empresaClave) || ev.empresaClave;
      let empSt = st.porEmpresa.get(empNombre);
      if (!empSt) {
        empSt = { count: 0, carpetas: new Map(), nombres: [] };
        st.porEmpresa.set(empNombre, empSt);
      }
      empSt.count += 1;
      empSt.carpetas.set(ev.carpeta, (empSt.carpetas.get(ev.carpeta) ?? 0) + 1);
      if (!empSt.nombres.includes(ev.docNombre)) empSt.nombres.push(ev.docNombre);
    }

    L.push(`📁 *Documentos actualizados hoy (${docsUnicos})*`);
    const partesAccion: string[] = [];
    if (creaciones > 0) partesAccion.push(`📝 Creaciones: *${creaciones}*`);
    if (renovaciones > 0) partesAccion.push(`🔄 Renovaciones: *${renovaciones}*`);
    if (cambiosEstado > 0) partesAccion.push(`🏷️ Estado: *${cambiosEstado}*`);
    if (ediciones > 0) partesAccion.push(`✏️ Ediciones: *${ediciones}*`);
    if (partesAccion.length > 0) L.push(partesAccion.join(' | '));
    L.push('👥 *Quién actualizó:*');

    const actoresOrd = [...porActorEmp.entries()].sort((a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0], 'es'));
    for (const [actor, info] of actoresOrd) {
      const accResumen = [...info.acciones.entries()].map(([a, c]) => `${c} ${a.toLowerCase()}`).join(', ');
      L.push(`👤 *${actor}* — *${info.total}* (${accResumen})`);
      const empsOrd = [...info.porEmpresa.entries()].sort((a, b) => b[1].count - a[1].count);
      for (const [empNom, empInfo] of empsOrd) {
        const carps = [...empInfo.carpetas.entries()]
          .sort((a, b) => b[1] - a[1])
          .map(([c, n]) => `${c} (${n})`)
          .join(', ');
        L.push(`  🏢 ${empNom} (*${empInfo.count}*): ${carps}`);
        if (empInfo.count <= 4) {
          for (const nom of empInfo.nombres.slice(0, 2)) {
            L.push(`    🔹 _${truncarTexto(nom)}_`);
          }
          if (empInfo.nombres.length > 2) {
            L.push(`    🔹 _+${empInfo.nombres.length - 2} documento(s) más_`);
          }
        }
      }
    }
  }

  // Sección 3: Gestiones / Honorarios / Envíos a Tesorería
  if (totalGestEnv > 0) {
    let totalEnvUsd = 0;
    const porEnvioActor = new Map<string, { count: number; conceptos: string[] }>();
    for (const e of envHoy) {
      totalEnvUsd += convertirAUsd(e.monto, e.moneda, o.tasaBcv);
      const actor = nombreActorLimpio(e.enviadoPor, o.resolverActor);
      const g = gestionMap.get(e.gestionId);
      const prof = g?.profesionalId ? profNombre.get(g.profesionalId) : null;
      const desc = prof ? `${g?.concepto || 'Honorarios'} (${prof})` : (g?.concepto || 'Envío a Tesorería');
      const prev = porEnvioActor.get(actor) ?? { count: 0, conceptos: [] };
      prev.count += 1;
      if (!prev.conceptos.includes(desc)) prev.conceptos.push(desc);
      porEnvioActor.set(actor, prev);
    }
    const gestNuevasSinEnvio = gestHoy.filter((g) => !envHoy.some((e) => e.gestionId === g.id));
    for (const g of gestNuevasSinEnvio) {
      totalEnvUsd += convertirAUsd(g.costoTotal, g.moneda, g.tasaRef && g.tasaRef > 0 ? g.tasaRef : o.tasaBcv);
    }

    L.push('');
    L.push(`💼 *Gestiones y Honorarios del día (${gestNuevasSinEnvio.length} nuevas · ${envHoy.length} envíos a Tesorería)*`);
    L.push(`💵 Total gestionado/enviado: *$ ${monto2(totalEnvUsd)}*`);
    if (porEnvioActor.size > 0) {
      const envOrd = [...porEnvioActor.entries()].sort((a, b) => b[1].count - a[1].count);
      for (const [actor, info] of envOrd) {
        L.push(`👤 Quién envió: ${actor} (${info.count} ${info.count === 1 ? 'envío' : 'envíos'} · ${info.conceptos.slice(0, 3).join(', ')})`);
      }
    }
  }

  return {
    texto: L.join('\n'),
    totalMovimientosHoy: movsHoy.length,
    totalDocsHoy: docsUnicos,
    totalGestionesEnviosHoy: totalGestEnv,
    hayActividadHoy: true,
  };
}
